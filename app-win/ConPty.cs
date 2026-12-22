// 오른쪽 패널의 터미널: PowerShell을 ConPTY(Windows 의사 콘솔)로 열고 xterm.js 화면과 바이트를 주고받음
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using static TopG.Native;

namespace TopG
{
    sealed class ConPty : IDisposable
    {
        IntPtr hpc = IntPtr.Zero, attrList = IntPtr.Zero;
        PROCESS_INFORMATION pi;
        FileStream input, output;
        public event Action<byte[]> Output;
        public event Action Exited;
        volatile bool running;  // 화면 스레드가 읽고, 셸을 지켜보는 스레드가 씀
        public bool Running { get => running; private set => running = value; }

        public void Start(short cols, short rows, string folder = "")
        {
            if (!CreatePipe(out var inRead, out var inWrite, IntPtr.Zero, 0) || !CreatePipe(out var outRead, out var outWrite, IntPtr.Zero, 0))
                throw new InvalidOperationException("pipe");
            if (CreatePseudoConsole(new COORD { X = Math.Max((short)20, cols), Y = Math.Max((short)5, rows) }, inRead, outWrite, 0, out hpc) != 0)
                throw new InvalidOperationException(Tr.T("이 Windows에서는 터미널을 열 수 없음 (Windows 10 1809 이상 필요)"));
            CloseHandle(inRead); CloseHandle(outWrite);  // 의사 콘솔이 가졌으니 우리 쪽은 닫음
            input = new FileStream(new SafeFileHandle(inWrite, true), FileAccess.Write);
            output = new FileStream(new SafeFileHandle(outRead, true), FileAccess.Read);

            var size = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
            attrList = Marshal.AllocHGlobal(size);
            if (!InitializeProcThreadAttributeList(attrList, 1, 0, ref size)) throw new InvalidOperationException("attr");
            if (!UpdateProcThreadAttribute(attrList, 0, PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, hpc, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero))
                throw new InvalidOperationException("attr2");
            var si = new STARTUPINFOEX { lpAttributeList = attrList };
            si.StartupInfo.cb = Marshal.SizeOf(typeof(STARTUPINFOEX));
            string home = Directory.Exists(folder) ? Path.GetFullPath(folder) : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);   // 코딩 대화에서 열면 그 프로젝트 폴더에서 시작
            string shell = Environment.ExpandEnvironmentVariables(@"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe");
            string pwsh = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"PowerShell\7\pwsh.exe");
            if (File.Exists(pwsh)) shell = pwsh;  // PowerShell 7이 있으면 그것으로
            if (!CreateProcess(null, "\"" + shell + "\" -NoLogo", IntPtr.Zero, IntPtr.Zero, false, EXTENDED_STARTUPINFO_PRESENT, IntPtr.Zero, home, ref si, out pi))
                throw new InvalidOperationException(Tr.T("셸 열기 실패"));
            Running = true;
            new Thread(ReadLoop) { IsBackground = true }.Start();
            new Thread(() => { WaitForSingleObject(pi.hProcess, 0xFFFFFFFF); Running = false; Exited?.Invoke(); }) { IsBackground = true }.Start();
        }

        void ReadLoop()
        {
            var buf = new byte[65536];
            try
            {
                int n;
                while ((n = output.Read(buf, 0, buf.Length)) > 0)
                {
                    var chunk = new byte[n];
                    Array.Copy(buf, chunk, n);
                    Output?.Invoke(chunk);
                }
            }
            catch { }
        }

        public void Write(string s)
        {
            if (!Running) return;
            try { var b = Encoding.UTF8.GetBytes(s); input.Write(b, 0, b.Length); input.Flush(); } catch { }
        }

        public void Resize(short cols, short rows)
        {
            if (hpc != IntPtr.Zero) ResizePseudoConsole(hpc, new COORD { X = Math.Max((short)20, cols), Y = Math.Max((short)5, rows) });
        }

        public void Dispose()
        {
            Running = false;
            try { if (pi.hProcess != IntPtr.Zero) TerminateProcess(pi.hProcess, 0); } catch { }
            if (hpc != IntPtr.Zero) { var h = hpc; hpc = IntPtr.Zero; System.Threading.Tasks.Task.Run(() => ClosePseudoConsole(h)); }  // 닫는 데 걸리는 동안 창이 멈추지 않게
            try { input?.Dispose(); output?.Dispose(); } catch { }
            if (attrList != IntPtr.Zero) { DeleteProcThreadAttributeList(attrList); Marshal.FreeHGlobal(attrList); attrList = IntPtr.Zero; }
            if (pi.hProcess != IntPtr.Zero) { CloseHandle(pi.hProcess); CloseHandle(pi.hThread); pi = default; }
        }
    }
}
