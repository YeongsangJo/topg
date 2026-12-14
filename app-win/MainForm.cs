// TOP G 창: Docker 안의 두뇌 화면(WebView2) + 오른쪽 패널(브라우저·터미널). Mac 앱과 같은 일을 함:
// 승인 알림, AI의 PC 조작·인앱 브라우저 실행, 음성, 테마·언어, 확대, 단축키, 두뇌가 꺼져 있으면 Docker 깨우기, Obsidian 열기
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using static TopG.Native;

namespace TopG
{
    sealed class MainForm : Form
    {
        [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);   // ES_CONTINUOUS | ES_SYSTEM_REQUIRED
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
        readonly SplitContainer split = new SplitContainer { Dock = DockStyle.Fill, FixedPanel = FixedPanel.Panel2, Panel2Collapsed = true };
        readonly NotifyIcon tray = new NotifyIcon();
        readonly Hud hud = new Hud();
        readonly EventWaitHandle showSignal;
        CoreWebView2Environment env;
        PanelHost panel;
        Voice voice;
        volatile bool waking;
        bool placing;
        int? widenedFrom;
        string shimId;
        Keys lastKey; int lastKeyAt;
        bool PanelOpen => !split.Panel2Collapsed;
        static string RiseURL => Config.RiseURL;
        /// 두뇌 화면의 주소인가: 앞 글자가 아니라 프로토콜·컴퓨터·포트가 모두 같아야 함 (http://127.0.0.1:8765.evil.com 같은 흉내를 막음)
        static bool IsBrain(string u) => Uri.TryCreate(u, UriKind.Absolute, out var a) && Uri.TryCreate(RiseURL, UriKind.Absolute, out var b)
            && a.UserInfo == "" && Uri.Compare(a, b, UriComponents.SchemeAndServer, UriFormat.SafeUnescaped, StringComparison.OrdinalIgnoreCase) == 0;

        public MainForm(EventWaitHandle showSignal)
        {
            this.showSignal = showSignal;
            Text = Tr.APP;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { Icon = SystemIcons.Application; }
            MinimumSize = new Size(Theme.Px(420), Theme.Px(480));
            StartPosition = FormStartPosition.Manual;
            PlaceWindow();
            Microsoft.Win32.SystemEvents.DisplaySettingsChanged += (s, e) => { try { if (IsHandleCreated && !IsDisposed) BeginInvoke((Action)KeepOnScreen); } catch { } };   // 모니터를 빼거나 해상도가 바뀌면 창을 화면 안으로
            Theme.Dark = IsDark(Config.Get("theme", "light"));
            BackColor = split.BackColor = Theme.Bg;
            web.DefaultBackgroundColor = Theme.Bg;
            split.SplitterWidth = Theme.Px(5);
            split.Panel1.Controls.Add(web);
            split.Paint += (s, e) =>
            {   // 경계선은 가는 선 하나 (잡는 곳은 조금 넓게)
                if (!PanelOpen) return;
                var r = split.SplitterRectangle;
                using (var b = new SolidBrush(Theme.Line)) e.Graphics.FillRectangle(b, r.X + r.Width / 2, 0, 1, split.Height);
            };
            split.SplitterMoved += (s, e) => { if (!placing && PanelOpen) Config.Set("panelWidth", split.Width - split.SplitterDistance - split.SplitterWidth); };
            Controls.Add(split);
            tray.Icon = Icon;
            tray.Text = Tr.APP;
            tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) ShowMain(); };
            tray.BalloonTipClicked += (s, e) => ShowMain();
            BuildTrayMenu();
            tray.Visible = true;
        }

        // ---------- 창 위치·크기 (다음에 켜도 그대로, 화면 밖으로 나가지 않게) ----------
        void PlaceWindow()
        {
            var p = Config.Get("win").Split(',');
            Rectangle r;
            if (p.Length == 4 && p.All(x => int.TryParse(x, out _))) r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
            else
            {
                var wa = Screen.PrimaryScreen.WorkingArea;
                int w = Math.Min(Theme.Px(900), wa.Width), h = Math.Min(Theme.Px(760), wa.Height);
                r = new Rectangle(wa.Left + (wa.Width - w) / 2, wa.Top + (wa.Height - h) / 2, w, h);
            }
            var scr = Screen.FromRectangle(r).WorkingArea;
            r.Width = Math.Min(Math.Max(r.Width, MinimumSize.Width), scr.Width);
            r.Height = Math.Min(Math.Max(r.Height, MinimumSize.Height), scr.Height);
            r.X = Math.Max(scr.Left, Math.Min(r.X, scr.Right - r.Width));
            r.Y = Math.Max(scr.Top, Math.Min(r.Y, scr.Bottom - r.Height));
            Bounds = r;
            if (Config.Get("max") == "1") WindowState = FormWindowState.Maximized;
        }

        void KeepOnScreen()
        {
            if (WindowState != FormWindowState.Normal) return;
            var r = Bounds;
            var scr = Screen.FromRectangle(r).WorkingArea;
            r.Width = Math.Min(r.Width, scr.Width);
            r.Height = Math.Min(r.Height, scr.Height);
            r.X = Math.Max(scr.Left, Math.Min(r.X, scr.Right - r.Width));
            r.Y = Math.Max(scr.Top, Math.Min(r.Y, scr.Bottom - r.Height));
            if (r != Bounds) Bounds = r;
        }

        void SaveWindow()
        {
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            if (r.Width <= 0) return;
            Config.Set("win", $"{r.X},{r.Y},{widenedFrom ?? r.Width},{r.Height}");  // 패널 때문에 넓힌 폭은 기억하지 않음
            Config.Set("max", WindowState == FormWindowState.Maximized ? "1" : "0");
        }

        void BuildTrayMenu()
        {
            var m = new ContextMenuStrip();
            m.Items.Add(Tr.T("열기"), null, (s, e) => ShowMain());
            m.Items.Add(Tr.T("끝내기"), null, (s, e) => Quit());
            var old = tray.ContextMenuStrip;
            tray.ContextMenuStrip = m;
            old?.Dispose();
        }

        public void ShowMain()
        {
            if (!Visible) Show();
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
            Native.Focus(Handle);
        }

        void Quit() => Close();

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            PcControl.Self = Handle;
            ApplyTheme(Config.Get("theme", "light"), save: false);
            voice = new Voice(Handle, hud, Js, () => ActiveForm == this);
            if (!voice.Register()) Notify(Tr.APP, Tr.T("음성 단축키를 다른 프로그램이 쓰고 있어요. 설정 › 음성에서 다른 키를 고르세요."));
            new Thread(() => { try { while (showSignal.WaitOne()) BeginInvoke((Action)ShowMain); } catch { } }) { IsBackground = true }.Start();  // 두 번째로 켜면 이 창을 앞으로
            InitWeb();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            SaveWindow();
            voice?.Dispose();
            panel?.StopAll();
            tray.Visible = false;
            tray.Dispose();
            StopBrain();   // 창을 닫으면 앱도 두뇌도 끔. 다음에 열면 깨우기가 다시 켬
            base.OnFormClosing(e);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_HOTKEY) voice?.Hotkey((int)m.WParam);
            else if (m.Msg == 0x001A && Config.Get("theme", "light") == "system") BeginInvoke((Action)(() => ApplyTheme("system", save: false)));  // WM_SETTINGCHANGE: Windows 테마가 바뀜
            base.WndProc(ref m);
        }

        // ---------- 두뇌 화면 ----------
        string Shim() =>
            "window.riseOS = 'win';\n" +
            $"window.riseHotkey = {Json.Str(Voice.Label)};\n" +
            $"window.riseHotkeys = {Json.Str(Voice.Keys.Select(k => k.label).ToArray())};\n" +
            // 화면은 Mac 앱과 같은 통로(window.webkit.messageHandlers.rise)로 앱에 말함 → WebView2 통로로 이어 줌
            "if (window.chrome && window.chrome.webview && !window.webkit) window.webkit = { messageHandlers: { rise: { postMessage: m => window.chrome.webview.postMessage(m) } } };\n";

        async void InitWeb()
        {
            try
            {
                var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TOP G", "WebView2");
                env = await CoreWebView2Environment.CreateAsync(null, data, new CoreWebView2EnvironmentOptions());
                await web.EnsureCoreWebView2Async(env);
            }
            catch (Exception ex)
            {
                Program.Log(ex);
                MessageBox.Show(Tr.T("화면 열기 실패") + "\n\n" + ex.Message, Tr.APP, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            var c = web.CoreWebView2;
            c.Settings.IsStatusBarEnabled = false;
            c.Settings.AreDevToolsEnabled = false;
            c.Settings.IsPasswordAutosaveEnabled = false;
            c.Settings.IsGeneralAutofillEnabled = false;
            ApplyTheme(Config.Get("theme", "light"), save: false);
            var z = Config.Num("zoom", 1);
            if (z >= 0.6 && z <= 2) web.ZoomFactor = z;
            web.ZoomFactorChanged += (s, e) => Config.Set("zoom", Math.Round(web.ZoomFactor, 2));  // Ctrl+휠로 바꿔도 기억
            shimId = await c.AddScriptToExecuteOnDocumentCreatedAsync(Shim());
            c.WebMessageReceived += OnMessage;
            c.NavigationStarting += (s, e) =>
            {   // 두뇌 화면 밖의 주소는 기본 브라우저로 (로그인·답 속 링크)
                var u = e.Uri ?? "";
                if (IsBrain(u) || u.StartsWith("data:") || u.StartsWith("about:")) return;
                e.Cancel = true;
                Shell.Open(u);
            };
            c.NewWindowRequested += (s, e) => { e.Handled = true; Shell.Open(e.Uri); };
            c.NavigationCompleted += (s, e) =>
            {
                if (e.IsSuccess) { if (web.Source != null && IsBrain(web.Source.ToString())) waking = false; return; }
                if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Wake();
            };
            HookKeys(web, "main");
            panel = new PanelHost(env, ClosePanel) { Dock = DockStyle.Fill };
            panel.OnChanged = PanelChanged;
            panel.OnEmpty = ClosePanel;
            PanelTab.Hook = HookKeys;
            split.Panel2.Controls.Add(panel);
            c.Navigate(RiseURL);
        }

        void Js(string script)
        {
            if (IsDisposed) return;
            if (InvokeRequired) { try { BeginInvoke((Action)(() => Js(script))); } catch { } return; }
            try { _ = web.CoreWebView2?.ExecuteScriptAsync(script); } catch { }
        }

        /// 두뇌가 꺼져 있으면: Docker를 켜고 TOP G 컨테이너를 시작함. 사용자가 할 일(Docker의 동의·업데이트·다시 시작)이 있으면
        /// Docker 창을 알아서 앞으로 띄우고, 지금 어디까지 왔는지 한 줄로 보여 줌. 될 때까지 계속 시도
        volatile string wakeMsg = "RISE를 깨우는 중…", wakeBtn, wakeErr;
        void Wake()
        {
            if (!waking) { waking = true; Task.Run(StartDocker); }
            DrawWake();
        }

        void DrawWake()
        {
            if (IsDisposed) return;
            if (InvokeRequired) { try { BeginInvoke((Action)DrawWake); } catch { } return; }
            string bg = Theme.Dark ? "#0c0a09" : "#ffffff", fg = Theme.Dark ? "#e7e5e4" : "#1c1917";
            string H(string x) => System.Net.WebUtility.HtmlEncode(x);
            var ask = wakeBtn == "restart" ? $"if(confirm('{H(Tr.T("지금 컴퓨터를 다시 시작할까요?"))}'))" : "";   // 다시 시작은 한 번 더 묻고
            var btn = wakeBtn == null ? "" : $"<button onclick=\"{ask}chrome.webview.postMessage({{kind:'wake',act:'{wakeBtn}'}})\" style=\"margin-top:14px;padding:7px 16px;border-radius:999px;border:1px solid #a8a29e66;background:transparent;color:{fg};font:inherit;cursor:pointer\">{H(Tr.T(WakeLabels[wakeBtn]))}</button>";
            var err = string.IsNullOrEmpty(wakeErr) ? "" : $"<small style=\"margin-top:10px;max-width:80vw;font-size:12px;opacity:.7;overflow-wrap:anywhere\">{H(wakeErr)}</small>";
            try
            {
                web.CoreWebView2?.NavigateToString($"<html><body style=\"margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;font:15px 'Segoe UI',sans-serif;background:{bg};color:#a8a29e;text-align:center\">"
                    + $"<div>{H(Tr.T(wakeMsg))}</div>{btn}{err}</body></html>");
            }
            catch { }
        }

        static readonly Dictionary<string, string> WakeLabels = new Dictionary<string, string> { ["docker"] = "Docker 열기", ["setup"] = "설치", ["restart"] = "다시 시작" };

        void SetWake(string msg, string btn = null, string err = null)
        {
            if (msg == wakeMsg && btn == wakeBtn && err == wakeErr) return;
            wakeMsg = msg; wakeBtn = btn; wakeErr = err;
            DrawWake();
        }

        static string DockerDesktop => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Docker\Docker\Docker Desktop.exe");
        static string DockerCli { get { var d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Docker\Docker\resources\bin\docker.exe"); return File.Exists(d) ? d : "docker"; } }

        /// Docker 창을 앞으로 (켜져 있으면 다시 실행하면 창이 열림). 동의·업데이트·다시 시작 같은 Docker의 물음이 거기 떠 있음
        static void ShowDocker()
        {
            try { if (File.Exists(DockerDesktop)) Process.Start(DockerDesktop); } catch { }
            for (int i = 0; i < 10; i++)
            {
                Thread.Sleep(500);
                try
                {
                    var h = Process.GetProcessesByName("Docker Desktop").Select(p => p.MainWindowHandle).FirstOrDefault(x => x != IntPtr.Zero);
                    if (h != IntPtr.Zero) { Native.Focus(h); return; }
                }
                catch { }   // 보는 사이에 Docker 프로세스가 끝남
            }
        }

        void WakeAction(string act)
        {
            if (act == "docker") Task.Run(ShowDocker);
            else if (act == "restart") { try { Process.Start(new ProcessStartInfo("shutdown", "/r /t 0") { UseShellExecute = false, CreateNoWindow = true }); } catch { } }
            else if (act == "setup")
            {   // 설치를 다시 돌림 (Docker 설치 포함, 끝나면 앱을 다시 엶). 설치 파일이 없으면 Docker 내려받기 페이지
                var ps1 = Path.Combine(Config.RiseDir, "install", "windows.ps1");
                try
                {
                    if (File.Exists(ps1)) Process.Start(new ProcessStartInfo("powershell.exe", $"-NoProfile -NoExit -ExecutionPolicy Bypass -File \"{ps1}\"") { UseShellExecute = true, WorkingDirectory = Config.RiseDir });
                    else Shell.Open("https://www.docker.com/products/docker-desktop/");
                }
                catch { }
            }
        }

        void StartDocker()
        {
            var since = DateTime.Now;
            bool shown = false;
            while (waking && !IsDisposed)
            {
                try { if (WakeStep(since, ref shown)) return; }
                catch (Exception e) { SetWake("두뇌 켜기 실패. 다시 시도하는 중…", null, e.Message); Thread.Sleep(5000); }   // 뭐가 터져도 멈추지 않고 다시
            }
        }

        /// 깨우기 한 바퀴. 두뇌가 답해서 화면을 열었으면 true
        /// 내 폴더 전부를 두뇌에 연결 (읽기 전용): 사용자 폴더의 보이는 폴더마다 한 줄씩 compose.override.yaml 에 적음.
        /// 켤 때마다 새로 만들어서, 새 폴더가 생기면 다음에 켤 때 연결됨. 빼는 것: 숨김·시스템 폴더(AppData 등: 로그인 정보),
        /// .으로 시작하는 폴더, 브라우저 프로필 폴더(이름에 profile), 옛 이름 바로가기, Desktop(compose.yaml이 이미 연결).
        /// 두뇌 안에서는 /host/<폴더 이름> 으로 보임 (HOST_HOME=/host)
        static void WriteMounts()
        {
            try
            {
                var path = Path.Combine(Config.RiseDir, "compose.override.yaml");
                var old = File.Exists(path) ? File.ReadAllLines(path) : new string[0];
                var pi = Array.FindIndex(old, l => l.Contains("ports: !override"));   // 설치 프로그램이 적어 둔 포트 설정은 그대로 둠
                var lines = new List<string> { "# TOP G 앱이 만든 파일. 손으로 고치지 말 것 (켤 때마다 새로 씀)", "services:", "  rise:" };
                if (pi >= 0) { lines.Add(old[pi]); if (pi + 1 < old.Length) lines.Add(old[pi + 1]); }
                lines.Add("    volumes:");
                var head = lines.Count;
                var home = new DirectoryInfo(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
                // 코딩 프로젝트로 고른 폴더는 쓰기 가능 (두뇌에서 /host/<폴더>/… 로 보이는 것). Mac의 mounts.sh와 같은 일
                var rwDirs = new List<(string, string)>();
                var pj = Path.Combine(Config.RiseDir, "data", "projects");
                if (Directory.Exists(pj))
                    foreach (var f in Directory.GetFiles(pj, "*.json"))
                    {
                        var m = System.Text.RegularExpressions.Regex.Match(File.ReadAllText(f), "\"folder\": \"(/host/[^\"/][^\"]*)\"");
                        if (!m.Success || m.Groups[1].Value.Contains("/.") || m.Groups[1].Value.Contains("..") || m.Groups[1].Value.StartsWith("/host/Desktop")) continue;
                        var inBrain = m.Groups[1].Value;
                        var hostDir = Path.Combine(home.FullName, inBrain.Substring(6).Replace('/', Path.DirectorySeparatorChar));
                        if (Directory.Exists(hostDir) && !rwDirs.Exists(x => x.Item2 == inBrain)) rwDirs.Add((hostDir, inBrain));
                    }
                foreach (var d in home.GetDirectories())
                {
                    if ((d.Attributes & (FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint)) != 0) continue;
                    if (d.Name.StartsWith(".") || d.Name == "Desktop" || d.Name.IndexOf("profile", StringComparison.OrdinalIgnoreCase) >= 0 || d.Name.Contains(":")) continue;
                    if (string.Equals(d.FullName.TrimEnd('\\'), (Config.RiseDir ?? "").TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) continue;   // 설치 폴더 자체는 연결하지 않음: secrets.env·설정 파일이 두뇌에 보이지 않게
                    if (rwDirs.Exists(x => x.Item2 == "/host/" + d.Name)) continue;   // 통째로 프로젝트 폴더: 쓰기 가능으로 따로 (같은 곳을 두 번 연결하면 안 켜짐)
                    var esc = new Func<string, string>(t => t.Replace("'", "''").Replace("$", "$$"));   // YAML 작은따옴표, compose는 $를 변수로 읽음
                    lines.Add($"      - '{esc(d.FullName)}:/host/{esc(d.Name)}:ro'");
                }
                foreach (var (hostDir, inBrain) in rwDirs)
                    lines.Add($"      - '{hostDir.Replace("'", "''").Replace("$", "$$")}:{inBrain.Replace("'", "''").Replace("$", "$$")}'");
                if (lines.Count == head) lines.RemoveAt(head - 1);   // 연결할 폴더가 없으면 volumes 줄도 뺌
                // 설치 폴더를 연결된 폴더 안(문서·바탕화면 등)으로 옮겼으면 그 자리를 빈 폴더로 덮음: secrets.env·.env가 두뇌에 보이지 않게
                var desk = Environment.GetFolderPath(Environment.SpecialFolder.Desktop).TrimEnd('\\');
                var rd = Full(Config.RiseDir);
                var seen = Inside(rd, desk) ? "/host/Desktop" + rd.Substring(desk.Length).Replace('\\', '/')
                         : Inside(rd, home.FullName) && Path.GetDirectoryName(rd).TrimEnd('\\') != home.FullName.TrimEnd('\\') ? "/host" + rd.Substring(home.FullName.TrimEnd('\\').Length).Replace('\\', '/') : "";
                if (seen != "") { lines.Add("    tmpfs:"); lines.Add($"      - '{seen.Replace("'", "''").Replace("$", "$$")}:ro,size=1k'"); }
                if (lines.Count == 3) { if (File.Exists(path)) File.Delete(path); return; }   // 적을 것이 없음
                File.WriteAllText(path, string.Join("\n", lines) + "\n", new System.Text.UTF8Encoding(false));
            }
            catch { }   // 못 만들어도 두뇌는 켜짐 (바탕화면만 보임)
        }

        bool WakeStep(DateTime since, ref bool shown)
        {
            {
                if (Brain.GetText("api/settings") != null)
                {   // 두뇌가 답함 → 화면을 엶 (못 열면 다시 Wake가 이 일을 시작)
                    waking = false; wakeMsg = "RISE를 깨우는 중…"; wakeBtn = wakeErr = null;
                    try { BeginInvoke((Action)(() => web.CoreWebView2?.Navigate(RiseURL))); } catch { }
                    return true;
                }
                if (placeMoving != "") { Thread.Sleep(2000); return false; }   // TOP G 폴더·기억을 옮기는 중: 옛 자리로 두뇌를 켜지 않음 (끝나면 옮긴 쪽이 켬)
                if (!File.Exists(DockerDesktop)) { SetWake("Docker가 설치되어 있지 않음", "setup"); Thread.Sleep(5000); return false; }
                try { if (Process.GetProcessesByName("Docker Desktop").Length == 0) Process.Start(DockerDesktop); } catch { }
                if (Run(DockerCli, "info", 30000, out _) != 0)
                {
                    var wait = (DateTime.Now - since).TotalSeconds;
                    if (wait > 180) SetWake("Docker가 켜지지 않음", "restart");   // 3분이 넘으면: 보통 WSL을 처음 켜서 컴퓨터를 다시 시작해야 하는 경우
                    else SetWake("Docker를 켜는 중…", wait > 90 ? "docker" : null);
                    if (!shown && wait > 90) { shown = true; ShowDocker(); }   // 보통은 1분 안에 켜짐. 1분 반이 지나도 안 되면 Docker가 뭔가 묻고 있을 수 있어 그 창을 앞으로
                    Thread.Sleep(3000);
                    return false;
                }
                SetWake("두뇌를 켜는 중… (처음엔 몇 분 걸림)");
                WriteMounts();
                if (Run(DockerCli, $"compose --project-directory \"{Config.RiseDir}\" up -d", 30 * 60000, out var err) != 0)
                {   // 처음이면 두뇌를 만드는 것까지 해서 오래 걸림. 실패하면 마지막 오류 줄을 보이고 잠시 뒤 다시
                    SetWake("두뇌 켜기 실패. 다시 시도하는 중…", null, err.Trim().Split('\n').LastOrDefault()?.Trim());
                    Thread.Sleep(10000);
                    return false;
                }
                for (int i = 0; i < 60 && Brain.GetText("api/settings") == null; i++) Thread.Sleep(2000);   // 켜진 뒤 두뇌가 답하기까지
                if (Brain.GetText("api/settings") == null)
                {   // 켜졌는데 2분째 답이 없음: 두뇌가 죽고 있는 것. 기록 끝줄을 보여 줌
                    Run(DockerCli, $"compose --project-directory \"{Config.RiseDir}\" logs --tail 5 rise", 30000, out var log);
                    SetWake("두뇌 켜기 실패. 다시 시도하는 중…", null, log.Trim().Split('\n').LastOrDefault()?.Trim());
                }
                return false;
            }
        }

        static int Run(string exe, string args, int timeoutMs, out string err)
        {
            err = "";
            try
            {
                var sb = new System.Text.StringBuilder();
                using (var p = Process.Start(new ProcessStartInfo(exe, args) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true }))
                {
                    p.OutputDataReceived += (s, e) => { if (e.Data != null) lock (sb) sb.AppendLine(e.Data); };
                    p.ErrorDataReceived += (s, e) => { if (e.Data != null) lock (sb) sb.AppendLine(e.Data); };
                    p.BeginOutputReadLine(); p.BeginErrorReadLine();
                    if (!p.WaitForExit(timeoutMs)) { try { p.Kill(); } catch { } return -1; }
                    p.WaitForExit();
                    lock (sb) err = sb.ToString();
                    return p.ExitCode;
                }
            }
            catch (Exception e) { err = e.Message; return -1; }
        }

        /// 두뇌 컨테이너 끄기. 기다리지 않음: 창은 바로 닫히고 끄기는 뒤에서 마저 됨
        static void StopBrain()
        {
            try { Process.Start(new ProcessStartInfo(DockerCli, $"compose --project-directory \"{Config.RiseDir}\" stop") { UseShellExecute = false, CreateNoWindow = true })?.Dispose(); } catch { }
        }

        // ---------- 화면 → 앱 ----------
        void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            var d = Json.Obj(e.WebMessageAsJson);
            if (!IsBrain(e.Source))
            {   // 두뇌 화면이 보낸 것만. 예외: 앱이 직접 그린 깨우기 화면의 버튼
                if (d.Get("kind") == "wake" && !(e.Source ?? "").StartsWith("http", StringComparison.OrdinalIgnoreCase)) WakeAction(d.Get("act"));
                return;
            }
            var id = d.Get("id");
            switch (d.Get("kind"))
            {
                case "mac":
                    {
                        var args = d.List("args");
                        Task.Run(() =>
                        {
                            (string text, string image, bool error) r;
                            try { r = PcControl.Run(args); }
                            catch (Exception ex) { r = ("오류: " + ex.Message, null, true); }
                            Result(id, r.text, r.image, r.error);  // 무슨 일이 있어도 두뇌에 답함 (안 하면 2분 기다림)
                        });
                        break;
                    }
                case "browser": RunBrowser(id, d.Sub("args")); break;
                case "codex": Result(id, "Windows 앱은 War Room의 GPT를 이 PC에서 직접 돌리지 않아요. 두뇌의 GPT를 쓰세요.", null, true); break;
                case "usage": CodexUsage(); break;
                case "codexModels": break;
                case "keepAwake":  // 설정 › 일반 › 실행 중 절전 모드 방지: 답하는 동안 PC가 잠들지 않게
                    SetThreadExecutionState(d.Bool("on") ? 0x80000001u : 0x80000000u); break;
                case "lang": ApplyLang(d.Get("value", "en")); break;
                case "theme": ApplyTheme(d.Get("value", "system")); break;
                case "hotkey": SetHotkey(d.Int("index", 0)); break;
                case "panel": TogglePanel(d.Get("tab", "browser")); break;
                case "obsidian": OpenObsidian(d.Get("path")); break;
                case "reveal":   // 설정 › 데이터의 저장 위치: 폴더만 파일 탐색기로 엶 (프로그램·파일은 실행하지 않음)
                    { var dir = d.Get("path"); if (Path.IsPathRooted(dir) && Directory.Exists(dir)) Process.Start("explorer.exe", "\"" + dir + "\""); }
                    break;
                case "speak": voice.Speak(d.Get("text")); break;
                case "call": Ring(d.Get("text")); break;
                case "myPhone": Js("window.riseMyPhone && riseMyPhone('', false)"); break;  // Windows에는 '내 연락처 카드'가 없음
                case "macPerm": Js("window.riseMacPerm && riseMacPerm(true)"); break;      // Windows는 따로 켤 권한이 없음
                case "vm":   // 에이전트 컴퓨터(Linux) 켜기·끄기: desktop 컨테이너만. Mac 가상 머신은 Mac 전용
                    {
                        var start = d.Get("action") == "start";
                        Js("window.riseVmPower && riseVmPower({target: 'linux', ack: true})");   // 받았음
                        Task.Run(() =>
                        {
                            var up = Run(DockerCli, "info", 30000, out _) == 0;
                            if (!up && start)   // Docker가 꺼져 있음: Docker부터 켜고 3분까지 기다림 (사용자가 따로 켜지 않아도)
                            {
                                try { if (File.Exists(DockerDesktop) && Process.GetProcessesByName("Docker Desktop").Length == 0) Process.Start(DockerDesktop); } catch { }
                                for (int i = 0; i < 60 && !up; i++) { Thread.Sleep(3000); up = Run(DockerCli, "info", 30000, out _) == 0; }
                            }
                            var ok = !up && !start   // 끄려는데 Docker가 꺼져 있음: 이미 꺼진 것
                                || Run(DockerCli, $"compose --project-directory \"{Config.RiseDir}\" {(start ? "up -d" : "stop")} desktop", 10 * 60000, out _) == 0;
                            Js($"window.riseVmPower && riseVmPower({{target: 'linux', on: {((start == ok) ? "true" : "false")}{(ok ? "" : ", error: 'fail'")}}})");
                        });
                    }
                    break;
                case "pickFolder":   // 프로젝트 폴더 고르기: 파일 탐색기 창 (새 폴더도 만듦). 두뇌에서 보이는 경로로 바꿔 돌려줌
                    BeginInvoke((Action)(() =>
                    {
                        string picked = "";
                        using (var dlg = new FolderBrowserDialog { ShowNewFolderButton = true, SelectedPath = Environment.GetFolderPath(Environment.SpecialFolder.Desktop) })
                            if (dlg.ShowDialog(this) == DialogResult.OK) picked = dlg.SelectedPath;
                        var desk = Environment.GetFolderPath(Environment.SpecialFolder.Desktop).TrimEnd('\\');
                        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile).TrimEnd('\\');
                        string inBrain = "";
                        if (picked.Equals(desk, StringComparison.OrdinalIgnoreCase) || picked.StartsWith(desk + "\\", StringComparison.OrdinalIgnoreCase))
                            inBrain = "/host/Desktop" + picked.Substring(desk.Length).Replace('\\', '/');
                        else if (picked.StartsWith(home + "\\", StringComparison.OrdinalIgnoreCase))
                            inBrain = "/host" + picked.Substring(home.Length).Replace('\\', '/');
                        else if (picked != "") Js("window.riseToast && riseToast(" + Json.Str("홈 폴더 안의 폴더를 골라 주세요") + ")");
                        Js("window.riseFolderPicked && riseFolderPicked(" + Json.Str(inBrain) + ")");
                    }));
                    break;
                case "remount":   // 코딩 프로젝트 폴더를 골랐음: 그 폴더를 쓰기 가능으로 연결해 두뇌를 다시 켬
                    Task.Run(() => { WriteMounts(); Run(DockerCli, $"compose --project-directory \"{Config.RiseDir}\" up -d", 10 * 60000, out _); });
                    break;
                case "voice":
                    switch (d.Get("action"))
                    {
                        case "start": voice.StartListening(true); break;
                        case "done": voice.Done(); break;
                        default: voice.StopListening(false); break;
                    }
                    break;
                case "uninstall": Uninstall(d.Get("action", "status"), d.Get("data") == "True" || d.Get("data") == "true"); break;   // 설정 › 데이터 › TOP G 삭제
                case "place": Place(d.Get("action", "status")); break;   // 처음 안내: TOP G 폴더·Obsidian vault 위치 보기·바꾸기
                case "macvm": case "cookies": case "logins": case "panelClose": break;   // Mac 앱만 하는 일: Windows에서는 아무 일도 안 함 (빈 알림을 띄우지 않음)
                default: if (d.Get("title", "") != "" || d.Get("body", "") != "") Notify(d.Get("title", Tr.APP), d.Get("body")); break;   // 모르는 종류에 내용이 없으면 알림을 띄우지 않음
            }
        }

        // ---------- TOP G 삭제 (설정 › 데이터) ----------
        // status: 지울 크기를 알림 → riseUninstall({app, data}). run: 두뇌를 내리고(컨테이너·TOP G 이미지) 휴지통으로 옮긴 뒤 앱을 닫음.
        // 늘 지움: 앱(%LOCALAPPDATA%\Programs\TOP G), 화면 저장소·받아쓰기 엔진(%LOCALAPPDATA%\TOP G), 바로가기, topg:// 주소 연결.
        // data 이면 TOP G 폴더(대화·로그인·기억), Docker 볼륨(컴퓨터 패널의 디스크), 앱 설정(%APPDATA%\TOP G)도.
        // 사용자가 TOP G 밖에 고른 Obsidian vault는 남김 (Mac 앱과 같음). 켜진 앱 파일은 지울 수 없어서 앱이 닫힌 뒤 PowerShell이 마저 지움
        static volatile bool uninstalling;
        static string LocalApp => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TOP G");
        static string ProgramDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "TOP G");
        static string ConfigDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "TOP G");

        static long DirBytes(string dir)
        {
            long n = 0;
            try
            {
                var di = new DirectoryInfo(dir);
                if (!di.Exists) return 0;
                foreach (var f in di.EnumerateFiles()) try { n += f.Length; } catch { }
                foreach (var d in di.EnumerateDirectories())
                    if ((d.Attributes & FileAttributes.ReparsePoint) == 0) n += DirBytes(d.FullName);   // 바로가기 폴더는 따라가지 않음
            }
            catch { }
            return n;
        }

        void Uninstall(string action, bool data)
        {
            if (action == "status")
            {
                Task.Run(() => Js("window.riseUninstall && riseUninstall({app: " + (DirBytes(ProgramDir) + DirBytes(LocalApp)) + ", data: " + DirBytes(Config.RiseDir) + "})"));
                return;
            }
            if (action != "run" || uninstalling) return;
            if (placeMoving != "") { Js("window.riseUninstall && riseUninstall({error: " + Json.Str(Tr.T("옮기는 중")) + "})"); return; }
            uninstalling = true;
            var home = Full(Config.RiseDir);
            var vault = VaultDir();
            Task.Run(() =>
            {
                var failed = new List<string>();
                // 두뇌·컴퓨터 패널 컨테이너와 TOP G가 만든 이미지 (data 이면 볼륨도). Docker가 꺼져 있으면 건너뜀
                if (File.Exists(Path.Combine(home, "compose.yaml")) && Run(DockerCli, "info", 30000, out _) == 0)
                    if (Run(DockerCli, $"compose --project-directory \"{home}\" down --rmi all{(data ? " -v" : "")}", 10 * 60000, out var e) != 0)
                        failed.Add("Docker: " + e.Trim().Split('\n').LastOrDefault());
                foreach (var p in Process.GetProcessesByName("whisper-server"))
                    try { if ((p.MainModule?.FileName ?? "").StartsWith(LocalApp, StringComparison.OrdinalIgnoreCase)) p.Kill(); } catch { }
                if (data && Directory.Exists(home)) try { Recycle(home); } catch (Exception ex) { failed.Add(home + ": " + ex.Message); }
                foreach (var dir in new[] { Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Windows\Start Menu\Programs") })
                {
                    var lnk = Path.Combine(dir, "TOP G.lnk");
                    try { if (File.Exists(lnk)) Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(lnk, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin); } catch { }
                }
                try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\topg", false); } catch { }
                if (data && Inside(vault, home)) ForgetObsidianVault(vault);
                if (failed.Count > 0)
                {   // 남은 것이 있음: 앱은 그대로 두고 화면에 알림 (다시 누르면 이어서 지움)
                    uninstalling = false;
                    Js("window.riseUninstall && riseUninstall({error: " + Json.Str(Tr.T("지우지 못함: ") + string.Join(", ", failed)) + "})");
                    return;
                }
                // 앱이 닫힌 뒤 앱 폴더·화면 저장소(·설정)를 휴지통으로: 켜진 앱 파일과 WebView2 저장소는 잠겨 있음
                var dirs = new List<string> { ProgramDir, LocalApp };
                if (data) dirs.Add(ConfigDir);
                string Q(string x) => "'" + x.Replace("'", "''") + "'";
                var ps = "$ErrorActionPreference='SilentlyContinue'; Wait-Process -Id " + Process.GetCurrentProcess().Id + " -Timeout 60; Start-Sleep 2; "
                       + "Add-Type -AssemblyName Microsoft.VisualBasic; foreach ($d in @(" + string.Join(",", dirs.Select(Q)) + ")) { if (Test-Path -LiteralPath $d) { "
                       + "[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($d, 'OnlyErrorDialogs', 'SendToRecycleBin') } }";
                var enc = Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(ps));
                try { Process.Start(new ProcessStartInfo("powershell.exe", "-NoProfile -WindowStyle Hidden -EncodedCommand " + enc) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() })?.Dispose(); } catch { }
                BeginInvoke((Action)(() =>
                {
                    MessageBox.Show(this, Tr.T("휴지통으로 옮김"), Tr.T("TOP G 삭제됨"), MessageBoxButtons.OK, MessageBoxIcon.Information);
                    Close();
                }));
            });
        }

        /// Obsidian 목록에서 지운 vault 자리를 뺌 (Obsidian이 켜져 있으면 건드리지 않음: 켜진 Obsidian이 자기 목록으로 다시 씀)
        static void ForgetObsidianVault(string path)
        {
            if (Process.GetProcessesByName("Obsidian").Length > 0) return;
            var conf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "obsidian", "obsidian.json");
            try
            {
                if (!File.Exists(conf)) return;
                var root = Json.Obj(File.ReadAllText(conf));
                var v = root.Sub("vaults");
                var gone = v.Where(kv => SamePath((kv.Value as Dictionary<string, object>)?.Get("path") ?? "", path)).Select(kv => kv.Key).ToList();
                if (gone.Count == 0) return;
                foreach (var k in gone) v.Remove(k);
                root["vaults"] = v;
                File.WriteAllText(conf, Json.Str(root), new System.Text.UTF8Encoding(false));
            }
            catch { }
        }

        // ---------- 저장 위치 (처음 안내의 place 단계) ----------
        // 화면이 묻고(status) 바꾸라고(home·vault) 하면 폴더 고르기 창을 띄우고, 두뇌를 멈춰 옮긴 뒤 다시 켬.
        // 답은 늘 risePlace({home, vault, user, moving?, error?}). Mac 앱과 같은 일 (기억 폴더는 .env의 RISE_VAULT_DIR로 연결)
        static volatile string placeMoving = "";   // 옮기는 중인 것 (home·vault)
        static string UserHome => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile).TrimEnd('\\');
        static string Full(string p) { try { return Path.GetFullPath(p).TrimEnd('\\'); } catch { return p ?? ""; } }
        static bool SamePath(string a, string b) => string.Equals(Full(a), Full(b), StringComparison.OrdinalIgnoreCase);
        static bool Inside(string p, string dir) => Full(p).StartsWith(Full(dir) + "\\", StringComparison.OrdinalIgnoreCase);
        static bool EmptyDir(string p) { try { return !Directory.Exists(p) || !Directory.EnumerateFileSystemEntries(p).Any(e => !Path.GetFileName(e).Equals("desktop.ini", StringComparison.OrdinalIgnoreCase)); } catch { return false; } }

        /// 설치 폴더의 .env 한 줄 읽기·바꾸기 (다른 줄은 그대로, BOM 없이: Docker가 첫 줄을 못 읽음)
        static string EnvGet(string dir, string key)
        {
            try { foreach (var l in File.ReadAllLines(Path.Combine(dir, ".env"))) if (l.StartsWith(key + "=")) return l.Substring(key.Length + 1).Trim(); } catch { }
            return "";
        }
        static void EnvSet(string dir, string key, string value)
        {
            var f = Path.Combine(dir, ".env");
            var lines = File.Exists(f) ? File.ReadAllLines(f).ToList() : new List<string>();
            var i = lines.FindIndex(l => l.StartsWith(key + "="));
            if (value == null) { if (i >= 0) lines.RemoveAt(i); }
            else if (i >= 0) lines[i] = key + "=" + value; else lines.Add(key + "=" + value);
            File.WriteAllText(f, string.Join("\n", lines) + "\n", new System.Text.UTF8Encoding(false));
        }
        static string VaultDir() { var v = EnvGet(Config.RiseDir, "RISE_VAULT_DIR"); return v != "" ? Full(v) : Full(Path.Combine(Config.RiseDir, "vault")); }

        void PlaceReply(string extra = "") =>
            Js("window.risePlace && risePlace({home: " + Json.Str(Full(Config.RiseDir)) + ", vault: " + Json.Str(VaultDir()) + ", user: " + Json.Str(UserHome) + extra + "})");

        void Place(string action)
        {
            if (action != "home" && action != "vault" || placeMoving != "") { PlaceReply(placeMoving != "" ? ", moving: " + Json.Str(placeMoving) : ""); return; }
            BeginInvoke((Action)(() =>
            {
                string picked = "";
                using (var dlg = new FolderBrowserDialog { ShowNewFolderButton = true, Description = action == "home" ? Tr.APP : "Obsidian vault",
                                                           SelectedPath = Path.GetDirectoryName(action == "home" ? Full(Config.RiseDir) : VaultDir()) ?? UserHome })
                    if (dlg.ShowDialog(this) == DialogResult.OK) picked = dlg.SelectedPath;
                if (picked == "") { PlaceReply(); return; }
                if (action == "home") MoveHome(picked); else MoveVault(picked);
            }));
        }

        /// 고른 폴더가 쓸 수 있는 곳인지. 안 되면 화면에 보일 까닭
        static string PlaceProblem(string dest, string from)
        {
            if (Path.GetPathRoot(dest) == dest || SamePath(dest, UserHome) || Inside(dest, from) || Inside(from, dest)) return Tr.T("이 폴더는 고를 수 없음");
            try
            {
                var at = Directory.Exists(dest) ? dest : Path.GetDirectoryName(dest);
                var probe = Path.Combine(at, ".topg-write-" + Guid.NewGuid().ToString("N"));
                File.WriteAllText(probe, ""); File.Delete(probe);
            }
            catch { return Tr.T("여기에 쓸 수 없음"); }
            return null;
        }

        /// TOP G 폴더 옮기기: 고른 폴더 안에 'TOP G' 폴더로 (이미 이름이 TOP G인 빈 폴더를 골랐으면 거기로). 대화·설정·기억이 같이 감
        void MoveHome(string picked)
        {
            var old = Full(Config.RiseDir);
            var dest = Full(picked);
            if (!(Path.GetFileName(dest).Equals(Tr.APP, StringComparison.OrdinalIgnoreCase) && EmptyDir(dest))) dest = Path.Combine(dest, Tr.APP);
            if (SamePath(dest, old)) { PlaceReply(); return; }
            var why = PlaceProblem(dest, old);
            if (why == null && !EmptyDir(dest)) why = Tr.T("같은 이름의 폴더가 이미 있음");
            if (why != null) { PlaceReply(", error: " + Json.Str(why)); return; }
            placeMoving = "home";
            PlaceReply(", moving: 'home'");
            Task.Run(() =>
            {
                string err = "";
                try
                {
                    if (Run(DockerCli, $"compose --project-directory \"{old}\" stop", 5 * 60000, out var e) != 0) throw new Exception(e.Trim().Split('\n').LastOrDefault());
                    Relocate(old, dest);
                    Config.Set("riseDir", dest);
                    var vd = EnvGet(dest, "RISE_VAULT_DIR");
                    if (vd != "" && Inside(vd, old)) EnvSet(dest, "RISE_VAULT_DIR", dest + Full(vd).Substring(old.Length));
                    EnvSet(dest, "RISE_HOST_VAULT", VaultDir());   // 두뇌가 화면에 보이는 기억 위치
                    if (EnvGet(dest, "RISE_OBSIDIAN_ID") != "") EnvSet(dest, "RISE_OBSIDIAN_ID", "");   // Obsidian 목록의 옛 자리: Obsidian 버튼이 새 자리를 다시 등록
                }
                catch (Exception x) { err = x.Message; }
                RestartAfterPlace(err);
            });
        }

        /// Obsidian vault 옮기기: 지금 기억을 고른 폴더에 합침 (같은 이름의 파일은 고른 폴더 것을 둠). 기본 자리(TOP G\vault)였으면 옛 것은 휴지통으로
        void MoveVault(string picked)
        {
            var home = Full(Config.RiseDir);
            var inside = Path.Combine(home, "vault");
            var old = VaultDir();
            var dest = Full(picked);
            if (SamePath(dest, old)) { PlaceReply(); return; }
            var why = PlaceProblem(dest, old);
            if (why == null && (SamePath(dest, home) || Inside(dest, home) && !SamePath(dest, inside))) why = Tr.T("이 폴더는 고를 수 없음");   // 설정·대화가 있는 곳
            if (why != null) { PlaceReply(", error: " + Json.Str(why)); return; }
            placeMoving = "vault";
            PlaceReply(", moving: 'vault'");
            Task.Run(() =>
            {
                string err = "";
                try
                {
                    if (Run(DockerCli, $"compose --project-directory \"{home}\" stop rise", 5 * 60000, out var e) != 0) throw new Exception(e.Trim().Split('\n').LastOrDefault());
                    Merge(old, dest);
                    if (SamePath(old, inside)) Recycle(old);   // 사용자가 고른 다른 vault였으면 그대로 둠
                    EnvSet(home, "RISE_VAULT_DIR", SamePath(dest, inside) ? null : dest);
                    EnvSet(home, "RISE_HOST_VAULT", VaultDir());
                    EnvSet(home, "RISE_OBSIDIAN_ID", "");
                }
                catch (Exception x) { err = x.Message; }
                RestartAfterPlace(err);
            });
        }

        /// 같은 드라이브면 이름만 바꿈. 다른 드라이브면 복사한 뒤 옛 것을 휴지통으로 (복사가 실패하면 복사본을 휴지통으로, 옛 것은 그대로)
        static void Relocate(string old, string dest)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(dest));
            if (Directory.Exists(dest)) Directory.Delete(dest, true);   // 위에서 비어 있는 것만 통과시킴
            if (string.Equals(Path.GetPathRoot(old), Path.GetPathRoot(dest), StringComparison.OrdinalIgnoreCase)) { Directory.Move(old, dest); return; }
            try { Merge(old, dest); }
            catch { try { Recycle(dest); } catch { } throw; }
            Recycle(old);
        }

        /// 폴더 합치기: 없는 것만 복사 (같은 이름의 파일은 받는 쪽 것을 둠, 폴더는 안으로 들어가 합침)
        static void Merge(string src, string dst)
        {
            Directory.CreateDirectory(dst);
            foreach (var f in Directory.GetFiles(src))
            {
                var d = Path.Combine(dst, Path.GetFileName(f));
                if (!File.Exists(d) && !Directory.Exists(d)) File.Copy(f, d);
            }
            foreach (var sub in Directory.GetDirectories(src))
            {
                if ((new DirectoryInfo(sub).Attributes & FileAttributes.ReparsePoint) != 0) continue;   // 바로가기 폴더는 따라가지 않음
                var d = Path.Combine(dst, Path.GetFileName(sub));
                if (!File.Exists(d)) Merge(sub, d);
            }
        }

        static void Recycle(string dir) =>
            Microsoft.VisualBasic.FileIO.FileSystem.DeleteDirectory(dir, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);

        /// 옮긴 뒤(또는 실패한 뒤) 두뇌를 새 자리에서 다시 켜고, 답할 때 화면에 알림
        void RestartAfterPlace(string err)
        {
            placeMoving = "";
            WriteMounts();
            Run(DockerCli, $"compose --project-directory \"{Config.RiseDir}\" up -d", 10 * 60000, out _);
            for (int i = 0; i < 60 && Brain.GetText("api/settings") == null; i++) Thread.Sleep(2000);
            PlaceReply(err == "" ? "" : ", error: " + Json.Str(Tr.T("옮기지 못함: ") + err));
        }

        static void Result(string id, string text, string image, bool error) =>
            Brain.Post("api/mac-result", new Dictionary<string, object>
            { ["id"] = id, ["text"] = text != null && text.Length > 50000 ? text.Substring(0, 50000) : text ?? "", ["image"] = image, ["error"] = error });

        /// AI의 인앱 브라우저 조작: 패널을 열어 사용자가 보게 하고, 결과를 두뇌로
        async void RunBrowser(string id, Dictionary<string, object> args)
        {
            string text, image = null;
            bool failed = false;
            try
            {
                ShowPanel("browser");
                (text, image) = await panel.Browser.Perform(args);
            }
            catch (Exception ex) { text = "브라우저 오류: " + ex.Message; failed = true; }
            Result(id, text, image, failed);
        }

        async void CodexUsage()
        {
            var j = await Task.Run(() => Brain.GetText("api/codex-usage"));
            Js("window.riseCodexUsage && riseCodexUsage(" + (string.IsNullOrWhiteSpace(j) ? "null" : j) + ")");
        }

        void Notify(string title, string body)
        {
            try { tray.ShowBalloonTip(6000, string.IsNullOrWhiteSpace(title) ? Tr.APP : title, string.IsNullOrWhiteSpace(body) ? Tr.APP : body, ToolTipIcon.None); } catch { }
            Flash();
        }

        void Flash()
        {
            if (ActiveForm == this) return;
            var f = new FLASHWINFO { cbSize = (uint)Marshal.SizeOf(typeof(FLASHWINFO)), hwnd = Handle, dwFlags = 3 | 12, uCount = 0, dwTimeout = 0 };  // 작업 표시줄 단추가 깜박임 (창을 볼 때까지)
            FlashWindowEx(ref f);
        }

        /// 비서의 전화(TOP G 앱으로): 세 번 울리고, 앞으로 나와 할 말을 소리로
        void Ring(string text)
        {
            for (int i = 0; i < 3; i++) Task.Delay(i * 1300).ContinueWith(_ => System.Media.SystemSounds.Exclamation.Play());
            Flash();
            ShowMain();
            Task.Delay(4000).ContinueWith(_ => BeginInvoke((Action)(() => voice.Speak(text))));
        }

        // ---------- 테마·언어·단축키·확대 ----------
        static bool IsDark(string v)
        {
            if (v == "dark") return true;
            if (v != "system") return false;
            try { return Convert.ToInt32(Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")?.GetValue("AppsUseLightTheme") ?? 1) == 0; }
            catch { return false; }
        }

        void ApplyTheme(string v, bool save = true)
        {
            if (save) Config.Set("theme", v);
            Theme.Dark = IsDark(v);
            BackColor = split.BackColor = Theme.Bg;
            web.DefaultBackgroundColor = Theme.Bg;
            split.Invalidate();
            panel?.Recolor();
            int on = Theme.Dark ? 1 : 0;
            if (DwmSetWindowAttribute(Handle, 20, ref on, 4) != 0) DwmSetWindowAttribute(Handle, 19, ref on, 4);  // 제목 표시줄도 어둡게/밝게
            int caption = Theme.Bg.R | Theme.Bg.G << 8 | Theme.Bg.B << 16;
            DwmSetWindowAttribute(Handle, 35, ref caption, 4);  // Windows 11: 제목 표시줄을 화면 색으로
            if (web.CoreWebView2 != null)
                web.CoreWebView2.Profile.PreferredColorScheme = v == "dark" ? CoreWebView2PreferredColorScheme.Dark
                    : v == "light" ? CoreWebView2PreferredColorScheme.Light : CoreWebView2PreferredColorScheme.Auto;
        }

        void ApplyLang(string v)
        {
            Config.Set("lang", v == "ko" ? "ko" : "en");   // 앱 메뉴는 한국어·영어만: 다른 언어는 영어로
            panel?.Relabel();
            BuildTrayMenu();
        }

        async void SetHotkey(int i)
        {
            if (!voice.SetKey(i)) Notify(Tr.APP, Tr.T("음성 단축키를 다른 프로그램이 쓰고 있어요. 설정 › 음성에서 다른 키를 고르세요."));
            var c = web.CoreWebView2;
            if (c == null) return;
            if (shimId != null) c.RemoveScriptToExecuteOnDocumentCreated(shimId);
            shimId = await c.AddScriptToExecuteOnDocumentCreatedAsync(Shim());
            Js($"window.riseHotkey = {Json.Str(Voice.Label)}; window.riseHotkeyChanged && riseHotkeyChanged({Json.Str(Voice.Label)})");
        }

        void SetZoom(double z)
        {
            web.ZoomFactor = Math.Min(2, Math.Max(0.6, Math.Round(z * 10) / 10));
            Config.Set("zoom", web.ZoomFactor);
        }

        void Reload() => web.CoreWebView2?.Navigate(RiseURL);
        void Key(string k) => Js($"window.riseKey && riseKey('{k}')");

        // ---------- 단축키 (Mac 앱 메뉴의 ⌘ 키를 Ctrl로) ----------
        void HookKeys(WebView2 w, string where)
        {
            // WebView2 안에서 누른 Ctrl·Alt 키: 창이 먼저 받아서 처리 (못 찾으면 ProcessCmdKey로만 받음)
            var ctl = typeof(WebView2).GetField("_coreWebView2Controller", BindingFlags.NonPublic | BindingFlags.Instance)?.GetValue(w) as CoreWebView2Controller;
            if (ctl == null) { Program.Log(new InvalidOperationException("WebView2 controller field missing: shortcuts use ProcessCmdKey only")); return; }
            ctl.AcceleratorKeyPressed += (s, e) =>
            {
                if (e.KeyEventKind != CoreWebView2KeyEventKind.KeyDown && e.KeyEventKind != CoreWebView2KeyEventKind.SystemKeyDown) return;
                if (e.Handled && !Recent((Keys)e.VirtualKey | ModifierKeys)) return;
                if (Shortcut((Keys)e.VirtualKey | ModifierKeys, where)) e.Handled = true;
            };
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            var where = panel != null && panel.ContainsFocus ? panel.Tab : "main";
            return Shortcut(keyData, where) || base.ProcessCmdKey(ref msg, keyData);
        }

        bool Recent(Keys k) => k == lastKey && unchecked(Environment.TickCount - lastKeyAt) < 120;

        /// 단축키 하나. 같은 키가 두 길(ProcessCmdKey·WebView2)로 한 번에 오면 한 번만 처리
        bool Shortcut(Keys k, string where)
        {
            if (Recent(k)) return true;
            Action a;
            switch (Keymap.Action((int)k, where))  // 표는 Keymap.cs (Windows 없이 검사함)
            {
                case "prevTab": a = () => { if (PanelOpen) panel.Step(-1); }; break;
                case "nextTab": a = () => { if (PanelOpen) panel.Step(1); }; break;
                case "panel": a = () => { if (PanelOpen) ClosePanel(); else ShowPanel(panel.Tab); }; break;  // 마지막에 본 탭으로
                case "newBrowserTab": a = () => { ShowPanel("browser"); panel.NewTab("browser"); }; break;
                case "address": a = () => (panel.Current as BrowserTab)?.FocusAddress(); break;
                case "obsidian": a = () => OpenObsidian(""); break;
                case "zoomIn": a = () => SetZoom(web.ZoomFactor + 0.1); break;
                case "zoomOut": a = () => SetZoom(web.ZoomFactor - 0.1); break;
                case "zoomReset": a = () => SetZoom(1); break;
                case "reload": a = Reload; break;
                case null: return false;
                case var page: a = () => Key(page); break;  // settings·back·forward·sidebar·search·newChat·prevChat·nextChat: 화면의 riseKey
            }
            lastKey = k; lastKeyAt = Environment.TickCount;
            BeginInvoke(a);  // 키 처리 중에 화면을 바꾸지 않게 바로 다음에
            return true;
        }

        // ---------- 오른쪽 패널 (브라우저 / 터미널) ----------
        void ShowPanel(string tab)
        {
            if (panel == null) return;
            if (!PanelOpen)
            {
                int w = (int)Config.Num("panelWidth", Theme.Px(560));
                if (WindowState == FormWindowState.Normal && Width < Theme.Px(720) + w)
                {   // 대화 쪽이 너무 좁아지지 않게 창을 넓힘 (화면 밖으로는 안 나감)
                    var wa = Screen.FromControl(this).WorkingArea;
                    widenedFrom = widenedFrom ?? Width;
                    int nw = Math.Min(Theme.Px(720) + w, wa.Width), x = Left;
                    if (x + nw > wa.Right) x = Math.Max(wa.Left, wa.Right - nw);
                    SetBounds(x, Top, nw, Height);
                }
                placing = true;
                split.Panel2Collapsed = false;
                try { split.Panel1MinSize = Theme.Px(360); split.Panel2MinSize = Theme.Px(300); } catch { }
                int room = split.Width - split.SplitterWidth;
                try { split.SplitterDistance = Math.Max(Math.Min(Theme.Px(360), room / 2), room - Math.Min(w, room - Math.Min(Theme.Px(360), room / 2))); } catch { }
                placing = false;
                split.Invalidate();
            }
            panel.Select(tab);
            if (tab == "terminal") panel.Current?.Shown2();
            PanelChanged();
        }

        void ClosePanel()
        {
            if (!PanelOpen) return;
            split.Panel2Collapsed = true;
            if (widenedFrom != null && WindowState == FormWindowState.Normal) Width = widenedFrom.Value;
            widenedFrom = null;
            web.Focus();
            Js("window.risePanel && risePanel('', false)");
        }

        void TogglePanel(string tab)
        {
            if (PanelOpen && panel.Tab == tab) ClosePanel(); else ShowPanel(tab);
        }

        void PanelChanged() => Js($"window.risePanel && risePanel('{panel?.Tab ?? "browser"}', {(PanelOpen ? "true" : "false")})");

        // ---------- Obsidian: TOP G의 기억(보관함)을 Obsidian 그래프로 ----------
        // Obsidian은 링크만으로는 새 보관함을 등록하지 않아서, 처음 한 번 Obsidian 목록(obsidian.json)에 넣음.
        // Obsidian이 켜져 있으면 끌 때 목록을 다시 써서 지워지므로, 그때만 잠깐 껐다가 다시 켬
        async void OpenObsidian(string path)
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                var info = Json.Obj(await Task.Run(() => Brain.GetText("api/info")) ?? "");
                path = info.Get("vaultHost", info.Get("vault"));
            }
            string vault;
            try { vault = Path.GetFullPath(path).TrimEnd('\\'); } catch { vault = ""; }
            if (vault == "" || !Directory.Exists(vault)) vault = VaultDir();  // 예전 설치: 두뇌가 이 PC의 경로를 모름 (처음 안내에서 고른 vault면 그 자리)
            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            bool installed = File.Exists(Path.Combine(local, @"Programs\Obsidian\Obsidian.exe"))
                || File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Obsidian\Obsidian.exe"))
                || Registry.ClassesRoot.OpenSubKey("obsidian") != null;
            if (!installed) { Shell.Open("https://obsidian.md/download"); return; }
            var conf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "obsidian", "obsidian.json");
            Dictionary<string, object> ReadConf() { try { return File.Exists(conf) ? Json.Obj(File.ReadAllText(conf)) : new Dictionary<string, object>(); } catch { return new Dictionary<string, object>(); } }
            string IdOf(Dictionary<string, object> vaults) => vaults.FirstOrDefault(kv =>
                string.Equals(((kv.Value as Dictionary<string, object>)?.Get("path") ?? "").TrimEnd('\\'), vault, StringComparison.OrdinalIgnoreCase)).Key;   // 목록이 깨져 있어도 앱이 꺼지지 않게
            var known = IdOf(ReadConf().Sub("vaults"));
            if (known != null) { Shell.Open("obsidian://open?vault=" + known); return; }
            var id = await Task.Run(() =>
            {
                var running = Process.GetProcessesByName("Obsidian");
                foreach (var p in running) try { p.CloseMainWindow(); } catch { }
                for (int i = 0; i < 50 && running.Any(p => { try { return !p.HasExited; } catch { return false; } }); i++) Thread.Sleep(200);
                foreach (var p in running) try { if (!p.HasExited) p.Kill(); } catch { }
                var root = ReadConf();
                var v = root.Sub("vaults");
                var newId = IdOf(v) ?? Guid.NewGuid().ToString("N").Substring(0, 16);
                try { if (File.Exists(conf)) File.Copy(conf, conf + ".rise-backup", true); } catch { }  // 처음 등록 전 원래 목록
                v[newId] = new Dictionary<string, object> { ["path"] = vault, ["ts"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(), ["open"] = true };
                root["vaults"] = v;
                try { Directory.CreateDirectory(Path.GetDirectoryName(conf)); File.WriteAllText(conf, Json.Str(root), new System.Text.UTF8Encoding(false)); } catch { }
                return newId;
            });
            Shell.Open("obsidian://open?vault=" + id);
        }
    }
}
