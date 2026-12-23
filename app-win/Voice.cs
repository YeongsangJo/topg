// 음성: 단축키(기본 Ctrl+Alt+Space)로 듣기 → 이 PC의 Whisper가 받아쓰기 → RISE에 묻기, 답은 Windows 목소리로.
// 받아쓰기 엔진(whisper.cpp + large-v3-turbo 모델, 약 600MB)은 처음 말할 때 한 번 %LOCALAPPDATA%\TOP G\whisper 에 받음
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Speech.Synthesis;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using static TopG.Native;

namespace TopG
{
    /// 마이크 녹음 (16kHz 모노 16비트). 소리 크기를 계속 알려 줌
    sealed class Recorder
    {
        const int Rate = 16000, Chunk = 1600, Count = 24;  // 50ms 조각 24개를 돌려 씀
        IntPtr h;
        readonly List<IntPtr> hdrs = new List<IntPtr>(), bufs = new List<IntPtr>();
        readonly MemoryStream pcm = new MemoryStream();
        Thread loop;
        volatile bool running;
        int next;
        public volatile float Level;  // 0~1 (화면 파형)
        public float Loudest = -160;  // 가장 큰 소리(dB). 말이 없으면 Whisper가 말을 지어내서 걸러냄
        static readonly int HdrSize = Marshal.SizeOf(typeof(WAVEHDR));
        static readonly int FlagsAt = (int)Marshal.OffsetOf(typeof(WAVEHDR), "dwFlags");

        public bool Start()
        {
            var fmt = new WAVEFORMATEX { wFormatTag = 1, nChannels = 1, nSamplesPerSec = Rate, nAvgBytesPerSec = Rate * 2, nBlockAlign = 2, wBitsPerSample = 16 };
            if (waveInOpen(out h, -1, ref fmt, IntPtr.Zero, IntPtr.Zero, 0) != 0) { h = IntPtr.Zero; return false; }
            for (int i = 0; i < Count; i++)
            {
                var buf = Marshal.AllocHGlobal(Chunk);
                var hdr = Marshal.AllocHGlobal(HdrSize);
                Marshal.StructureToPtr(new WAVEHDR { lpData = buf, dwBufferLength = Chunk }, hdr, false);
                bufs.Add(buf); hdrs.Add(hdr);
                if (waveInPrepareHeader(h, hdr, HdrSize) != 0 || waveInAddBuffer(h, hdr, HdrSize) != 0) { Stop(); return false; }  // 한 칸이라도 안 되면 녹음이 조용히 멈춤
            }
            if (waveInStart(h) != 0) { Stop(); return false; }
            running = true;
            loop = new Thread(Loop) { IsBackground = true };
            loop.Start();
            return true;
        }

        bool Take(bool requeue)
        {
            var hdr = hdrs[next];
            var w = (WAVEHDR)Marshal.PtrToStructure(hdr, typeof(WAVEHDR));
            if ((w.dwFlags & WHDR_DONE) == 0) return false;
            int n = (int)w.dwBytesRecorded;
            if (n > 0)
            {
                var data = new byte[n];
                Marshal.Copy(w.lpData, data, 0, n);
                pcm.Write(data, 0, n);
                double sum = 0; int peak = 0;
                for (int i = 0; i + 1 < n; i += 2) { int s = (short)(data[i] | data[i + 1] << 8); sum += (double)s * s; peak = Math.Max(peak, Math.Abs(s)); }
                double rms = Math.Sqrt(sum / Math.Max(1, n / 2));
                float avgDb = (float)(20 * Math.Log10(Math.Max(rms, 1) / 32768.0)), peakDb = (float)(20 * Math.Log10(Math.Max(peak, 1) / 32768.0));
                Loudest = Math.Max(Loudest, peakDb);
                Level = Math.Max(0, (avgDb + 50) / 50);
            }
            Marshal.WriteInt32(hdr, FlagsAt, (int)(w.dwFlags & ~WHDR_DONE));
            if (requeue) waveInAddBuffer(h, hdr, HdrSize);
            next = (next + 1) % Count;
            return true;
        }

        void Loop()
        {
            while (running)
            {
                bool any = false;
                lock (pcm) while (running && Take(true)) any = true;
                if (!any) Thread.Sleep(15);
            }
        }

        /// 녹음을 끝내고 WAV 파일 내용을 돌려줌
        public byte[] Stop()
        {
            running = false;
            loop?.Join(500);
            if (h != IntPtr.Zero)
            {
                waveInReset(h);  // 남은 조각을 모두 '끝남'으로
                lock (pcm) for (int i = 0; i < Count && Take(false); i++) { }
                foreach (var hdr in hdrs) waveInUnprepareHeader(h, hdr, HdrSize);
                waveInClose(h);
                h = IntPtr.Zero;
            }
            foreach (var p in hdrs.Concat(bufs)) Marshal.FreeHGlobal(p);
            hdrs.Clear(); bufs.Clear();
            var body = pcm.ToArray();
            var wav = new MemoryStream();
            var bw = new BinaryWriter(wav);
            bw.Write(Encoding.ASCII.GetBytes("RIFF")); bw.Write(36 + body.Length); bw.Write(Encoding.ASCII.GetBytes("WAVEfmt "));
            bw.Write(16); bw.Write((short)1); bw.Write((short)1); bw.Write(Rate); bw.Write(Rate * 2); bw.Write((short)2); bw.Write((short)16);
            bw.Write(Encoding.ASCII.GetBytes("data")); bw.Write(body.Length); bw.Write(body);
            bw.Flush();
            return wav.ToArray();
        }
    }

    /// 받아쓰기 엔진: whisper.cpp의 whisper-server를 이 PC(127.0.0.1:8178)에서 돌림
    static class Whisper
    {
        // 판이 바뀌면 파일 구성이 달라질 수 있어 확인한 판으로 고정 (Release\whisper-server.exe)
        const string BinUrl = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip";
        const string ModelUrl = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin";
        const string VadUrl = "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin";
        public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TOP G", "whisper");
        static string Model => Path.Combine(Dir, "ggml-large-v3-turbo-q5_0.bin");
        static string Vad => Path.Combine(Dir, "ggml-silero-v5.1.2.bin");
        static string Server => Directory.Exists(Dir) ? Directory.EnumerateFiles(Dir, "whisper-server.exe", SearchOption.AllDirectories).FirstOrDefault() : null;
        public static bool Ready => Server != null && File.Exists(Model);
        static Task<bool> preparing;
        static Process proc;
        public static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromMinutes(5) };  // 느린 PC는 긴 녹음을 받아쓰는 데 1분이 넘기도 함
        [DllImport("kernel32.dll")] static extern uint SetErrorMode(uint mode);
        public static string Failure;  // 마지막으로 못 한 까닭 (화면에 보여 줌)

        public static Task<bool> Prepare(Action<int> progress)
        {
            lock (typeof(Whisper))
            {
                if (Ready)
                {
                    // 말소리 구간 모델만 전에 못 받았으면 뒤에서 다시 받음 (없으면 조용할 때 말을 지어냄). 받아쓰기는 기다리지 않음
                    if (!File.Exists(Vad) && (preparing == null || preparing.IsCompleted)) preparing = Task.Run(() => Download(null));
                    return Task.FromResult(true);
                }
                if (preparing == null || preparing.IsCompleted) preparing = Task.Run(() => Download(progress));
                return preparing;
            }
        }

        static async Task<bool> Download(Action<int> progress)
        {
            try
            {
                Directory.CreateDirectory(Dir);
                var http = new HttpClient { Timeout = TimeSpan.FromMinutes(60) };
                long total = 0, done = 0;
                var parts = new List<(string url, string path, long size)>();
                if (Server == null) parts.Add((BinUrl, Path.Combine(Dir, "bin.zip"), 8_200_000));
                if (!File.Exists(Model)) parts.Add((ModelUrl, Model, 574_041_195));
                if (!File.Exists(Vad)) parts.Add((VadUrl, Vad, 885_098));
                total = parts.Sum(p => p.size);
                int last = -1;
                foreach (var (url, path, size) in parts)
                {
                    var tmp = path + ".part";
                    using (var res = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead))
                    {
                        res.EnsureSuccessStatusCode();
                        using (var src = await res.Content.ReadAsStreamAsync())
                        using (var dst = File.Create(tmp))
                        {
                            var buf = new byte[1 << 16];
                            int n;
                            while ((n = await src.ReadAsync(buf, 0, buf.Length)) > 0)
                            {
                                await dst.WriteAsync(buf, 0, n);
                                done += n;
                                int pct = (int)Math.Min(99, done * 100 / Math.Max(1, total));
                                if (pct != last) { last = pct; progress?.Invoke(pct); }
                            }
                            if (res.Content.Headers.ContentLength is long want && dst.Length != want) throw new IOException(Tr.T("내려받기가 중간에 끊김"));  // 잘린 파일이 남지 않게
                        }
                    }
                    if (File.Exists(path)) File.Delete(path);
                    File.Move(tmp, path);
                    if (path.EndsWith(".zip"))
                    {
                        var into = Path.Combine(Dir, "bin");
                        if (Directory.Exists(into)) Directory.Delete(into, true);
                        ZipFile.ExtractToDirectory(path, into);
                        File.Delete(path);
                    }
                }
                Failure = null;
                return Ready;
            }
            catch (Exception ex) { Failure = ex.Message; return false; }
        }

        public static void Start()
        {
            if (proc != null && !proc.HasExited) return;
            var exe = Server;
            if (exe == null || !File.Exists(Model)) return;
            var args = $"-m \"{Model}\" --host 127.0.0.1 --port 8178 -l auto -sns -t {Math.Max(2, Math.Min(8, Environment.ProcessorCount))}"   // 언어는 말을 듣고 스스로 앎
                + (File.Exists(Vad) ? $" --vad -vm \"{Vad}\"" : "");
            uint old = SetErrorMode(0x0001 | 0x8000);  // 필요한 파일이 없을 때 Windows 오류 창 대신 조용히 끝나게 (자식에게 이어짐)
            try
            {
                proc = Process.Start(new ProcessStartInfo(exe, args) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetDirectoryName(exe),
                    RedirectStandardError = true, RedirectStandardOutput = true });
                SetErrorMode(old);
                var log = new StringBuilder();
                proc.ErrorDataReceived += (s, e) => { if (e.Data != null && log.Length < 4000) log.AppendLine(e.Data); };
                proc.OutputDataReceived += (s, e) => { };
                proc.BeginErrorReadLine(); proc.BeginOutputReadLine();
                proc.EnableRaisingEvents = true;
                var me = proc;
                proc.Exited += (s, e) =>
                {
                    int code = me.ExitCode;
                    if (code == 0) return;
                    Failure = code == -1073741515 ? Tr.T("Microsoft Visual C++ 재배포 패키지가 필요함. TOP G Setup을 한 번 더 실행하세요")  // DLL 없음
                        : code == -1073741701 ? Tr.T("음성 엔진 파일이 손상됨. %LOCALAPPDATA%\\TOP G\\whisper 폴더를 지우고 다시 누르세요")  // 잘못된 실행 파일
                        : Tr.T("엔진이 멈춤") + " (" + code + ")";
                };
            }
            catch (Exception ex) { SetErrorMode(old); Failure = ex.Message; }
        }

        public static bool Running => proc != null && !proc.HasExited;
        public static void Stop() { try { if (Running) proc.Kill(); } catch { } }
    }

    /// 단축키·녹음·받아쓰기·말하기를 묶음. 화면(창)과는 콜백으로 이야기함
    sealed class Voice : IDisposable
    {
        public static readonly (string label, uint mods, uint vk)[] Keys =
        {
            ("Ctrl+Alt+Space", MOD_CONTROL | MOD_ALT, 0x20), ("Shift+Alt+Space", MOD_SHIFT | MOD_ALT, 0x20),
            ("Alt+R", MOD_ALT, 0x52), ("Ctrl+Shift+Space", MOD_CONTROL | MOD_SHIFT, 0x20),
        };
        public static int Index => Math.Max(0, Math.Min(Keys.Length - 1, (int)Config.Num("hotkey", 0)));
        public static string Label => Keys[Index].label;

        readonly IntPtr owner;
        readonly Action<string> js;          // 화면에 자바스크립트
        readonly Func<bool> appInFront;      // TOP G 창을 보고 있나
        readonly Hud hud;
        readonly SpeechSynthesizer speech = new SpeechSynthesizer();
        readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 33 };
        Recorder rec;
        DateTime started, pressedAt;
        bool fromApp, sendAfter, speaking, keysGrabbed;
        double phase;
        System.Windows.Forms.Timer release;

        public Voice(IntPtr owner, Hud hud, Action<string> js, Func<bool> appInFront)
        {
            this.owner = owner; this.hud = hud; this.js = js; this.appInFront = appInFront;
            speech.SpeakCompleted += (s, e) => { speaking = false; hud.HideAfter(0.4); };
            tick.Tick += (s, e) => Tick();
            tick.Start();
        }

        /// 전역 단축키 등록. 다른 프로그램이 이미 쓰면 false
        public bool Register()
        {
            UnregisterHotKey(owner, 1);
            var k = Keys[Index];
            return RegisterHotKey(owner, 1, k.mods | MOD_NOREPEAT, k.vk);
        }

        public bool SetKey(int i)
        {
            Config.Set("hotkey", Math.Max(0, Math.Min(Keys.Length - 1, i)));
            return Register();
        }

        void Status(string text, double hideAfter = 0)
        {
            if (appInFront()) { hud.Hide(); return; }  // TOP G 창을 보고 있으면 입력창 표시로 충분
            hud.Say(Tr.T(text));
            if (hideAfter > 0) hud.HideAfter(hideAfter);
        }

        void State(string s) => js($"window.riseVoiceState && window.riseVoiceState('{s}')");

        /// WM_HOTKEY: 1 = 음성 단축키, 2 = esc(취소), 3 = Enter(보내기)
        public void Hotkey(int id)
        {
            if (id == 2) { StopListening(false); hud.Hide(); return; }
            if (id == 3) { sendAfter = true; StopListening(true); return; }
            if (id != 1) return;
            if (rec == null)
            {
                StartListening(false);
                pressedAt = DateTime.Now;
                WatchRelease();
            }
            else StopListening(true);
        }

        /// 단축키를 길게 눌렀다 떼면 바로 보냄 (Windows 단축키는 뗀 것을 알려 주지 않아 키 상태를 봄)
        void WatchRelease()
        {
            release?.Stop();
            var vk = (int)Keys[Index].vk;
            release = new System.Windows.Forms.Timer { Interval = 40 };
            release.Tick += (s, e) =>
            {
                if ((GetAsyncKeyState(vk) & 0x8000) != 0) return;
                release.Stop();
                if (rec != null && !fromApp && (DateTime.Now - pressedAt).TotalSeconds > 0.6) StopListening(true);
            };
            release.Start();
        }

        public void StartListening(bool fromApp)
        {
            if (rec != null) return;
            this.fromApp = fromApp;
            speech.SpeakAsyncCancelAll();
            if (Whisper.Ready) { Whisper.Start(); Whisper.Prepare(null); }
            rec = new Recorder();
            if (!rec.Start())
            {
                rec = null;
                State("idle");
                hud.Say(Tr.T("마이크 열기 실패. Windows 설정 › 개인 정보 › 마이크에서 데스크톱 앱 접근을 켜세요"));  // 창을 보고 있어도 알려 줌
                hud.HideAfter(6);
                return;
            }
            started = DateTime.Now;
            System.Media.SystemSounds.Asterisk.Play();
            if (!fromApp) Status("듣는 중… 다시 누르거나 Enter로 보내기 · esc 취소");
            sendAfter = false;
            GrabKeys(true);
            State("listening");
        }

        void GrabKeys(bool on)  // 듣는 동안만 esc(취소)·Enter(보내기)를 잡음 (다른 앱을 보고 있어도)
        {
            if (on && !keysGrabbed) { RegisterHotKey(owner, 2, 0, 0x1B); RegisterHotKey(owner, 3, 0, 0x0D); keysGrabbed = true; }
            else if (!on && keysGrabbed) { UnregisterHotKey(owner, 2); UnregisterHotKey(owner, 3); keysGrabbed = false; }
        }

        /// 화면의 보내기 모양 버튼: 받아쓰고 바로 보냄
        public void Done() { sendAfter = true; StopListening(true); }

        public void StopListening(bool transcribe)
        {
            GrabKeys(false);
            if (rec == null) return;
            var r = rec;
            rec = null;
            var wav = r.Stop();
            double secs = (DateTime.Now - started).TotalSeconds;
            if (transcribe && secs > 0.4 && r.Loudest >= -40)  // PC 마이크는 소리가 작게 잡히는 것이 많아 Mac(-32)보다 너그럽게. 말이 없던 녹음은 받아쓴 뒤 걸러짐
            {
                State("transcribing");
                if (!fromApp) Status("받아쓰는 중…");
                Transcribe(wav, fromApp, sendAfter);
            }
            else { State("idle"); hud.Hide(); }  // 말이 없었거나 실수로 짧게 누른 것: 아무 일도 안 함
        }

        async void Transcribe(byte[] wav, bool fromApp, bool sendAfter)
        {
            try { await TranscribeCore(wav, fromApp, sendAfter); }
            catch (Exception ex) { Program.Log(ex); try { State("idle"); Status("받아쓰기 실패", 4); } catch { } }   // 뜻밖의 오류로 앱이 꺼지지 않게
        }

        async Task TranscribeCore(byte[] wav, bool fromApp, bool sendAfter)
        {
            if (!Whisper.Ready)
            {
                hud.Say(Tr.T("음성 준비 중…") + " " + Tr.T("(처음 한 번, 약 600MB)"));
                var ok = await Whisper.Prepare(p => hud.BeginInvoke((Action)(() => hud.Say(Tr.T("음성 준비 중…") + $" {p}% " + Tr.T("(처음 한 번, 약 600MB)")))));
                if (!ok && !Whisper.Ready)   // 말소리 구간 모델만 못 받았으면 그대로 받아씀
                {
                    State("idle");
                    hud.Say(Tr.T("음성 엔진 내려받기 실패. 인터넷을 확인하고 다시 누르세요")); hud.HideAfter(5);
                    return;
                }
                if (!fromApp) Status("받아쓰는 중…"); else hud.Hide();
            }
            Whisper.Start();
            var heard = await Listen(wav, "auto");
            string text = heard?.Get("text", null);
            if (text != null && Again(heard.Get("language", ""), text, wav.Length / 32000.0) is string lang)
                text = (await Listen(wav, lang))?.Get("text", null) ?? text;
            State("idle");
            if (text == null)
            {
                Status(Whisper.Failure != null ? Tr.T("받아쓰기 실패") + " · " + Whisper.Failure : "받아쓰기 실패", 4);
                return;
            }
            // Whisper는 조각마다 줄을 바꿔 돌려줌. 조각은 단어 중간에서도 끊기므로 줄바꿈 없이 이어 붙임
            text = Regex.Replace(text.Replace("\n", "").Replace("\r", ""), " {2,}", " ");
            text = Regex.Replace(text, @"(.{4,80}?)(?:\s*\1){4,}", "$1").Trim();   // 같은 말을 끝없이 되풀이해 적은 것은 한 번만
            if (text == "" || text.StartsWith("[") || text.StartsWith("(") || MadeUp(text)) { hud.Hide(); return; }
            var q = Json.Str(text);
            if (fromApp) js($"window.riseDictation && window.riseDictation({q}, {(sendAfter ? "true" : "false")})");  // 마이크 버튼: 입력창에 넣음 (Enter로 끝냈으면 바로 보냄)
            else { Status("“" + text + "”", 4); js($"window.riseVoice && window.riseVoice({q})"); }  // 단축키: 바로 묻고, 답을 소리로
        }

        /// 받아쓰기 한 번. 엔진이 켜지는 중이면 0.5초마다 다시 (최대 45초: 모델을 읽는 데 걸림). 못 하면 null
        static async Task<Dictionary<string, object>> Listen(byte[] wav, string lang)
        {
            for (int attempt = 0; attempt < 90; attempt++)
            {
                try
                {
                    using (var form = new MultipartFormDataContent())
                    {
                        form.Add(new StringContent("verbose_json"), "response_format");
                        form.Add(new StringContent("true"), "no_language_probabilities");
                        form.Add(new StringContent("0.0"), "temperature");
                        form.Add(new StringContent(lang), "language");
                        var file = new ByteArrayContent(wav);
                        file.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("audio/wav");
                        form.Add(file, "file", "voice.wav");
                        var res = await Whisper.Http.PostAsync("http://127.0.0.1:8178/inference", form);
                        return Json.Obj(await res.Content.ReadAsStringAsync());
                    }
                }
                catch (HttpRequestException)  // 아직 켜지는 중 (연결 거부)
                {
                    if (!Whisper.Running && attempt > 4) return null;
                    await Task.Delay(500);
                }
                catch { return null; }  // 시간 초과 등: 다시 보내지 않음
            }
            return null;
        }

        /// 짧은 말은 엉뚱한 언어로 듣기도 함 ("아 네"를 일본어로). 짧은데 이 사람이 쓸 만한 언어(Windows · 키보드 · 화면 언어, 한국어, 영어)가
        /// 아니면 Windows 언어로 한 번 더. 긴 말은 어느 언어든 맞게 들음
        static string Again(string heard, string text, double seconds)
        {
            if (heard == "" || seconds >= 5 || !Regex.IsMatch(text, @"\p{L}")) return null;
            try
            {
                var spoken = new List<string> { System.Globalization.CultureInfo.InstalledUICulture.TwoLetterISOLanguageName, System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName };
                foreach (System.Windows.Forms.InputLanguage l in System.Windows.Forms.InputLanguage.InstalledInputLanguages) spoken.Add(l.Culture.TwoLetterISOLanguageName);
                spoken.AddRange(new[] { Config.Get("screenLang", "en"), "ko", "en" });
                return spoken.Any(l => new System.Globalization.CultureInfo(l).EnglishName.ToLowerInvariant() == heard) ? null : spoken[0];
            }
            catch (ArgumentException) { return null; }   // 모르는 언어 이름
        }

        static readonly HashSet<string> Invented = new HashSet<string> { "thank you", "thanks", "thank you for watching", "thanks for watching", "you", "bye",
            "감사합니다", "시청해 주셔서 감사합니다", "시청해주셔서 감사합니다", "구독과 좋아요 부탁드립니다", "mbc 뉴스" };

        /// Whisper가 조용한 녹음에서 자주 지어내는 말. 글자·숫자가 하나도 없으면("-", "...", "♪") 말이 없었던 것
        public static bool MadeUp(string text)
        {
            if (!Regex.IsMatch(text, @"[\p{L}\p{N}]")) return true;
            var t = Regex.Replace(text.ToLowerInvariant(), @"^[\p{P}\s]+|[\p{P}\s]+$", "");
            return Invented.Contains(t);
        }

        /// 답을 소리로 (Windows에 있는 목소리. 한국어 글이면 한국어 목소리)
        public void Speak(string text)
        {
            var clean = Regex.Replace(Regex.Replace(text ?? "", @"https?://\S+", ""), @"[*`#>|_\[\]]", "").Trim();
            if (clean == "") { hud.Hide(); return; }
            var lang = Regex.IsMatch(clean, @"\p{IsHangulSyllables}") ? "ko-KR" : "en-US";
            try
            {
                var voice = speech.GetInstalledVoices().Where(v => v.Enabled && v.VoiceInfo.Culture.Name.Equals(lang, StringComparison.OrdinalIgnoreCase)).Select(v => v.VoiceInfo.Name).FirstOrDefault();
                if (voice != null) speech.SelectVoice(voice);
                speech.SpeakAsyncCancelAll();
                speaking = true;
                speech.SpeakAsync(clean);
                Status(clean.Length > 60 ? clean.Substring(0, 60) : clean);
            }
            catch { speaking = false; }
        }

        /// 파형: 듣는 중에는 실제 소리 크기, 받아쓰는·말하는 중에는 잔잔한 물결
        void Tick()
        {
            if (!hud.Visible && rec == null) return;
            if (rec != null)
            {
                float v = rec.Level;
                hud.Push(v);
                js($"window.riseVoiceLevel && window.riseVoiceLevel({v.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture)})");
            }
            else
            {
                phase += speaking ? 0.5 : 0.3;
                hud.Push((float)((speaking ? 0.35 : 0.22) + (speaking ? 0.3 : 0.16) * Math.Sin(phase)));
            }
        }

        public void Dispose()
        {
            tick.Stop();
            GrabKeys(false);
            UnregisterHotKey(owner, 1);
            try { rec?.Stop(); } catch { }
            speech.Dispose();
            Whisper.Stop();
        }
    }
}
