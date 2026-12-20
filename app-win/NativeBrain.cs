// 두뇌를 앱이 직접 켜고 끔 (Docker·WSL 없음). 실행 환경은 앱 폴더의 runtime\, 두뇌 코드는 program\ 에 들어 있음.
// Mac 앱의 startNativeBrain 과 같은 일: 로그인·세션은 TOP G 폴더의 전용 홈(home\)에만 두고, 사용자의 환경 변수(API 키 등)는 넘기지 않음.
// 두뇌와 그 자식(Claude Code·Codex·전용 브라우저)은 Job 하나에 묶음: 앱이 갑자기 죽어도 Windows가 모두 끔
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace TopG
{
    static class NativeBrain
    {
        static readonly string App = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        public static string Runtime => Path.Combine(App, "runtime");
        public static string Program => Path.Combine(App, "program");
        static string Python => Path.Combine(Runtime, @"python\python.exe");
        public static bool Installed => File.Exists(Python) && File.Exists(Path.Combine(Program, @"brain\rise\app.py")) && File.Exists(Path.Combine(Runtime, @"git\bin\bash.exe"));

        static readonly object gate = new object();
        static Process proc;
        static IntPtr job = IntPtr.Zero;
        static StreamWriter log;
        static readonly Queue<string> tail = new Queue<string>();
        static volatile bool closing;

        public static bool Running { get { lock (gate) { try { return proc != null && !proc.HasExited; } catch { return false; } } } }
        public static string LastLog { get { lock (tail) return string.Join(" ", tail.Reverse().Take(2).Reverse()); } }

        static bool PortFree(int port)
        {
            try { var l = new TcpListener(IPAddress.Loopback, port) { ExclusiveAddressUse = true }; l.Start(); l.Stop(); return true; }
            catch (SocketException) { return false; }
        }

        /// 쓸 포트: 지난번 포트가 비었으면 그대로, 예전 Docker 판의 TOP G가 잡고 있으면 그것을 멈추고, 다른 프로그램이면 다음 빈 포트
        static int PickPort()
        {
            int port = Uri.TryCreate(Config.RiseURL, UriKind.Absolute, out var u) ? u.Port : 8765;
            if (!PortFree(port)) OldDocker.Stop();
            for (int i = 0; i < 100 && !PortFree(port); i++) port++;
            Config.Set("riseURL", "http://127.0.0.1:" + port);
            return port;
        }

        /// 전용 홈의 스킬 폴더 → 앱 안의 스킬 (정션: 관리자 권한이 필요 없음). 앱을 새 판으로 바꿔도 따라가게 켤 때마다 새로 이음
        static void LinkSkills(string link)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(link));
                if (Directory.Exists(link))
                {
                    if ((File.GetAttributes(link) & FileAttributes.ReparsePoint) == 0) return;   // 진짜 폴더는 건드리지 않음
                    Directory.Delete(link, false);   // 이음만 지움 (안의 파일은 그대로)
                }
                using (var p = Process.Start(new ProcessStartInfo("cmd.exe", $"/c mklink /J \"{link}\" \"{Path.Combine(Program, "skills")}\"") { UseShellExecute = false, CreateNoWindow = true }))
                    p.WaitForExit(10000);
            }
            catch (Exception e) { TopG.Program.Log(e); }
        }

        /// 두뇌 켜기. 이미 켜져 있으면 아무 일도 안 함
        public static void Start(string home, string vault, string obsidianId)
        {
            lock (gate)
            {
                if (closing || Running) return;
                CloseJob();
                var own = Path.Combine(home, "home");
                foreach (var d in new[] { "data", "trash", "connect", "share", "tmp", "tools", @"home\.claude", @"home\.codex", @"home\.config\gh", @"home\AppData\Roaming", @"home\AppData\Local" })
                    Directory.CreateDirectory(Path.Combine(home, d));
                Directory.CreateDirectory(vault);
                LinkSkills(Path.Combine(own, @".claude\skills"));
                LinkSkills(Path.Combine(own, @".agents\skills"));
                var port = PickPort().ToString();

                var psi = new ProcessStartInfo(Python, $"-m uvicorn rise.app:app --host 127.0.0.1 --port {port} --timeout-graceful-shutdown 3")
                {
                    UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = home,
                    RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true,
                    StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
                };
                var keep = new[] { "SystemRoot", "windir", "SystemDrive", "ComSpec", "PATHEXT", "OS", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "ProgramData",
                                   "CommonProgramFiles", "CommonProgramFiles(x86)", "CommonProgramW6432", "ALLUSERSPROFILE", "PUBLIC", "NUMBER_OF_PROCESSORS",
                                   "PROCESSOR_ARCHITECTURE", "PROCESSOR_IDENTIFIER", "USERNAME", "USERDOMAIN", "COMPUTERNAME", "SESSIONNAME", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY" }
                    .Select(k => (k, v: Environment.GetEnvironmentVariable(k))).Where(x => !string.IsNullOrEmpty(x.v)).ToList();
                var env = psi.EnvironmentVariables;
                env.Clear();
                foreach (var (k, v) in keep) env[k] = v;
                var win = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
                var sys = Path.Combine(win, "System32");
                env["PATH"] = string.Join(";", Path.Combine(home, "tools"), Path.Combine(Runtime, "bin"), Path.Combine(Runtime, @"git\cmd"), Path.Combine(Runtime, "node"),
                                          sys, win, Path.Combine(sys, "Wbem"), Path.Combine(sys, @"WindowsPowerShell\v1.0"),
                                          Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"LibreOffice\program"));   // 깔려 있으면 문서 스킬이 씀
                env["HOME"] = env["USERPROFILE"] = own;
                env["HOMEDRIVE"] = Path.GetPathRoot(own).TrimEnd('\\');
                env["HOMEPATH"] = own.Substring(Path.GetPathRoot(own).Length - 1);
                env["APPDATA"] = Path.Combine(own, @"AppData\Roaming");
                env["LOCALAPPDATA"] = Path.Combine(own, @"AppData\Local");
                env["TEMP"] = env["TMP"] = Path.Combine(home, "tmp");
                env["CODEX_HOME"] = Path.Combine(own, ".codex");
                env["GH_CONFIG_DIR"] = Path.Combine(own, @".config\gh");
                env["CLAUDE_CODE_GIT_BASH_PATH"] = Path.Combine(Runtime, @"git\bin\bash.exe");
                env["HOST_HOME"] = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                env["HOST_DESKTOP"] = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                env["RISE_HOME"] = home;
                env["RISE_DATA"] = Path.Combine(home, "data");
                env["RISE_VAULT"] = env["RISE_HOST_VAULT"] = vault;
                env["RISE_PROG"] = Program;
                env["RISE_SKILLS"] = Path.Combine(Program, "skills");
                env["RISE_NATIVE"] = "1";
                env["RISE_HOST_OS"] = "windows";
                env["RISE_BRAND"] = Tr.APP;
                env["RISE_LANG"] = "en";
                env["RISE_PORT"] = env["RISE_BRAIN_PORT"] = port;
                env["RISE_OBSIDIAN_ID"] = obsidianId ?? "";
                env["LANG"] = "C.UTF-8";
                env["TERM"] = "dumb";
                env["PYTHONUTF8"] = "1";
                env["PYTHONDONTWRITEBYTECODE"] = "1";

                OpenLog(Path.Combine(home, "brain.log"));
                job = MakeJob();
                var p = new Process { StartInfo = psi };
                p.OutputDataReceived += (s, e) => Note(e.Data);
                p.ErrorDataReceived += (s, e) => Note(e.Data);
                p.Start();
                if (job != IntPtr.Zero && !AssignProcessToJobObject(job, p.Handle)) TopG.Program.Log(new InvalidOperationException("job " + Marshal.GetLastWin32Error()));
                p.StandardInput.Close();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                proc = p;
            }
        }

        /// 두뇌 끄기: 스스로 정리하고 끝나게 한 뒤(전용 브라우저의 쿠키 저장) 남은 것은 Job째로 끔. 끝날 때까지 기다림 (길어야 8초쯤)
        public static void Stop(bool final = false)
        {
            if (final) closing = true;
            lock (gate)
            {
                if (Running)
                {
                    try
                    {
                        var req = new HttpRequestMessage(HttpMethod.Post, Config.RiseURL + "/api/quit");
                        req.Headers.Add("X-Rise", "1");
                        using (var cts = new CancellationTokenSource(2000))
                            System.Threading.Tasks.Task.Run(() => Brain.Http.SendAsync(req, cts.Token)).Wait(2500);
                        proc.WaitForExit(6000);
                    }
                    catch { }
                    try { if (!proc.HasExited) proc.Kill(); } catch { }
                }
                CloseJob();
                try { proc?.Dispose(); } catch { }
                proc = null;
                lock (tail) { try { log?.Dispose(); } catch { } log = null; }
            }
            Thread.Sleep(300);   // 파일 잠금이 풀릴 틈 (폴더를 옮기거나 지울 때)
        }

        static void OpenLog(string path)
        {
            lock (tail)
            {
                try { log?.Dispose(); } catch { }
                log = null;
                tail.Clear();
                try
                {
                    var f = new FileInfo(path);
                    log = new StreamWriter(new FileStream(path, f.Exists && f.Length > 5000000 ? FileMode.Create : FileMode.Append, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete), new UTF8Encoding(false)) { AutoFlush = true };
                }
                catch { }
            }
        }

        static void Note(string line)
        {
            if (string.IsNullOrWhiteSpace(line)) return;
            lock (tail)
            {
                tail.Enqueue(line.Trim());
                while (tail.Count > 20) tail.Dequeue();
                try { log?.WriteLine(line); } catch { }
            }
        }

        // ---------- Job: 앱이 사라지면 안의 프로세스를 모두 끔 ----------
        [StructLayout(LayoutKind.Sequential)]
        struct BASIC_LIMIT { public long a, b; public uint LimitFlags; public UIntPtr c, d; public uint e; public UIntPtr f; public uint g, h; }
        [StructLayout(LayoutKind.Sequential)]
        struct IO_COUNTERS { public ulong a, b, c, d, e, f; }
        [StructLayout(LayoutKind.Sequential)]
        struct EXTENDED_LIMIT { public BASIC_LIMIT Basic; public IO_COUNTERS Io; public UIntPtr a, b, c, d; }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr sa, string name);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int cls, ref EXTENDED_LIMIT info, int size);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);

        static IntPtr MakeJob()
        {
            var j = CreateJobObject(IntPtr.Zero, null);
            var info = new EXTENDED_LIMIT();
            info.Basic.LimitFlags = 0x2000;   // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if (j != IntPtr.Zero && SetInformationJobObject(j, 9, ref info, Marshal.SizeOf(typeof(EXTENDED_LIMIT)))) return j;
            if (j != IntPtr.Zero) CloseHandle(j);
            return IntPtr.Zero;
        }

        static void CloseJob() { if (job != IntPtr.Zero) { CloseHandle(job); job = IntPtr.Zero; } }
    }

    /// 예전 Docker 판이 남긴 것만 다룸 (멈추기·지우기). Docker가 없거나 꺼져 있으면 아무 일도 안 함. Docker를 켜거나 깔지 않음
    static class OldDocker
    {
        static string Cli => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Docker\Docker\resources\bin\docker.exe");
        static bool Run(string args, int ms)
        {
            if (!File.Exists(Cli)) return false;
            try
            {
                using (var p = Process.Start(new ProcessStartInfo(Cli, args) { UseShellExecute = false, CreateNoWindow = true }))
                {
                    if (p.WaitForExit(ms)) return p.ExitCode == 0;
                    try { p.Kill(); } catch { }
                }
            }
            catch { }
            return false;
        }
        public static void Stop() => Run("stop -t 2 topg topg-desktop topg-gate", 20000);
        public static void Remove()
        {
            if (!Run("info", 10000)) return;
            Run("rm -f topg topg-desktop topg-gate", 60000);
            Run("rmi topg-rise topg-desktop topg-gate", 120000);
        }
    }
}
