// Windows 시스템 함수 (화면 조작·단축키·녹음·터미널). 모두 Windows 10 1809 이상에 기본으로 있는 것만 씀
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace TopG
{
    static class Native
    {
        // ---------- 창 ----------
        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int max);
        [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
        [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);
        [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int index);
        [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdc, uint flags);
        [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
        [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] public static extern bool FlashWindowEx(ref FLASHWINFO f);
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out RECT r, int size);
        [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hWnd, int attr, ref int value, int size);
        [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetInt(IntPtr hWnd, int attr, out int v, int size);
        [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc cb, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder s, int max);
        public const int SW_RESTORE = 9, SW_SHOW = 5, SW_SHOWNOACTIVATE = 4, SW_MINIMIZE = 6, GW_OWNER = 4, GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, WS_EX_NOACTIVATE = 0x08000000;

        /// 다른 가상 데스크톱에 있거나 잠든 스토어 앱처럼 화면에 안 보이는 창
        public static bool Cloaked(IntPtr h) => DwmGetInt(h, 14, out var v, 4) == 0 && v != 0;  // DWMWA_CLOAKED
        public static string ClassOf(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }

        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; public int Width => Right - Left; public int Height => Bottom - Top; }
        [StructLayout(LayoutKind.Sequential)]
        public struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags; public uint uCount; public uint dwTimeout; }

        /// 창의 실제 보이는 테두리 (그림자 제외). 안 되면 GetWindowRect
        public static RECT Bounds(IntPtr h)
        {
            if (DwmGetWindowAttribute(h, 9, out var r, Marshal.SizeOf(typeof(RECT))) == 0 && r.Width > 0) return r;  // DWMWA_EXTENDED_FRAME_BOUNDS
            GetWindowRect(h, out r);
            return r;
        }

        public static string Title(IntPtr h)
        {
            int n = GetWindowTextLength(h);
            var sb = new StringBuilder(n + 1);
            GetWindowText(h, sb, sb.Capacity);
            return sb.ToString();
        }

        /// 다른 앱 창을 앞으로. Windows가 막으면 입력을 잠깐 이어 붙이고, 그래도 안 되면 Alt를 한 번 눌러서
        public static void Focus(IntPtr h)
        {
            if (IsIconic(h)) ShowWindow(h, SW_RESTORE);
            if (SetForegroundWindow(h) && GetForegroundWindow() == h) return;
            var fg = GetForegroundWindow();
            uint me = GetCurrentThreadId(), fgThread = GetWindowThreadProcessId(fg, out _), target = GetWindowThreadProcessId(h, out _);
            if (fgThread != me) AttachThreadInput(me, fgThread, true);
            if (target != me && target != fgThread) AttachThreadInput(me, target, true);
            BringWindowToTop(h);
            SetForegroundWindow(h);
            ShowWindow(h, SW_SHOW);
            if (fgThread != me) AttachThreadInput(me, fgThread, false);
            if (target != me && target != fgThread) AttachThreadInput(me, target, false);
            if (GetForegroundWindow() == h) return;
            keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
            SetForegroundWindow(h);
        }

        // ---------- 입력 ----------
        [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
        [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
        [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);

        [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion u; }
        [StructLayout(LayoutKind.Explicit)] public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx, dy; public int mouseData; public uint dwFlags, time; public IntPtr extra; }
        [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr extra; }
        public const uint INPUT_MOUSE = 0, INPUT_KEYBOARD = 1, KEYEVENTF_KEYUP = 2, KEYEVENTF_UNICODE = 4, KEYEVENTF_EXTENDED = 1;
        public const uint MOUSE_LEFTDOWN = 2, MOUSE_LEFTUP = 4, MOUSE_RIGHTDOWN = 8, MOUSE_RIGHTUP = 0x10, MOUSE_WHEEL = 0x800, MOUSE_HWHEEL = 0x1000;

        static void Send(params INPUT[] i)
        {   // 0 = Windows가 막음 (관리자 권한 앱·잠금 화면). 조용히 '했어요'라고 하지 않게 알림
            if (SendInput((uint)i.Length, i, Marshal.SizeOf(typeof(INPUT))) == 0)
                throw new InvalidOperationException("Windows가 입력을 막았어요. 관리자 권한으로 실행 중인 앱이거나 잠금 화면일 수 있어요. 사용자에게 직접 해 달라고 하세요.");
        }
        static INPUT Mouse(uint flags, int data = 0) => new INPUT { type = INPUT_MOUSE, u = new InputUnion { mi = new MOUSEINPUT { dwFlags = flags, mouseData = data } } };
        public static INPUT Key(ushort vk, bool up, uint extra = 0) => new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = (up ? KEYEVENTF_KEYUP : 0) | extra } } };

        public static void Click(int x, int y, bool right = false, int count = 1)
        {
            SetCursorPos(x, y);
            System.Threading.Thread.Sleep(60);
            for (int i = 0; i < count; i++)
            {
                Send(Mouse(right ? MOUSE_RIGHTDOWN : MOUSE_LEFTDOWN), Mouse(right ? MOUSE_RIGHTUP : MOUSE_LEFTUP));
                System.Threading.Thread.Sleep(40);
            }
        }

        public static void Drag(int x1, int y1, int x2, int y2)
        {
            SetCursorPos(x1, y1); System.Threading.Thread.Sleep(80);
            Send(Mouse(MOUSE_LEFTDOWN)); System.Threading.Thread.Sleep(80);
            for (int i = 1; i <= 12; i++) { SetCursorPos(x1 + (x2 - x1) * i / 12, y1 + (y2 - y1) * i / 12); System.Threading.Thread.Sleep(20); }
            Send(Mouse(MOUSE_LEFTUP));
        }

        public static void Wheel(int x, int y, int clicks, bool horizontal)
        {
            SetCursorPos(x, y);
            System.Threading.Thread.Sleep(40);
            for (int i = 0; i < Math.Abs(clicks); i++) { Send(Mouse(horizontal ? MOUSE_HWHEEL : MOUSE_WHEEL, 120 * Math.Sign(clicks))); System.Threading.Thread.Sleep(15); }
        }

        /// 글자를 그대로 입력 (한글 포함, 입력기와 상관없이)
        public static void TypeText(string text)
        {
            foreach (char c in text.Replace("\r\n", "\n"))
            {
                if (c == '\n') { Tap(0x0D); continue; }
                if (c == '\t') { Tap(0x09); continue; }
                Send(new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wScan = c, dwFlags = KEYEVENTF_UNICODE } } },
                     new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wScan = c, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP } } });
                System.Threading.Thread.Sleep(8);
            }
        }

        static readonly ushort[] Extended = { 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B };  // 화살표·Home·End 등
        public static void Tap(ushort vk) => Combo(new ushort[0], vk);
        public static void Combo(ushort[] mods, ushort vk)
        {
            uint ext = Array.IndexOf(Extended, vk) >= 0 ? KEYEVENTF_EXTENDED : 0;
            var list = new System.Collections.Generic.List<INPUT>();
            foreach (var m in mods) list.Add(Key(m, false));
            list.Add(Key(vk, false, ext)); list.Add(Key(vk, true, ext));
            for (int i = mods.Length - 1; i >= 0; i--) list.Add(Key(mods[i], true));
            Send(list.ToArray());
            System.Threading.Thread.Sleep(30);
        }

        // ---------- 전역 단축키 ----------
        [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        public const uint MOD_ALT = 1, MOD_CONTROL = 2, MOD_SHIFT = 4, MOD_NOREPEAT = 0x4000;
        public const int WM_HOTKEY = 0x0312;

        // ---------- DPI: 화면 조작 좌표가 실제 화면 점과 맞게 ----------
        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern uint GetDpiForSystem();
        public static void DpiAware() { try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); } catch { SetProcessDPIAware(); } }
        public static float Scale { get { try { return GetDpiForSystem() / 96f; } catch { return 1f; } } }

        // ---------- 녹음 (waveIn: 16kHz 모노 16비트) ----------
        [StructLayout(LayoutKind.Sequential)]
        public struct WAVEFORMATEX { public ushort wFormatTag, nChannels; public uint nSamplesPerSec, nAvgBytesPerSec; public ushort nBlockAlign, wBitsPerSample, cbSize; }
        [StructLayout(LayoutKind.Sequential)]
        public struct WAVEHDR { public IntPtr lpData; public uint dwBufferLength, dwBytesRecorded; public IntPtr dwUser; public uint dwFlags, dwLoops; public IntPtr lpNext, reserved; }
        [DllImport("winmm.dll")] public static extern int waveInOpen(out IntPtr h, int dev, ref WAVEFORMATEX fmt, IntPtr cb, IntPtr inst, int flags);
        [DllImport("winmm.dll")] public static extern int waveInPrepareHeader(IntPtr h, IntPtr hdr, int size);
        [DllImport("winmm.dll")] public static extern int waveInUnprepareHeader(IntPtr h, IntPtr hdr, int size);
        [DllImport("winmm.dll")] public static extern int waveInAddBuffer(IntPtr h, IntPtr hdr, int size);
        [DllImport("winmm.dll")] public static extern int waveInStart(IntPtr h);
        [DllImport("winmm.dll")] public static extern int waveInReset(IntPtr h);
        [DllImport("winmm.dll")] public static extern int waveInClose(IntPtr h);
        public const uint WHDR_DONE = 1;

        // ---------- 터미널 (ConPTY) ----------
        [StructLayout(LayoutKind.Sequential)] public struct COORD { public short X, Y; }
        [DllImport("kernel32.dll", SetLastError = true)] public static extern int CreatePseudoConsole(COORD size, IntPtr input, IntPtr output, uint flags, out IntPtr hpc);
        [DllImport("kernel32.dll")] public static extern int ResizePseudoConsole(IntPtr hpc, COORD size);
        [DllImport("kernel32.dll")] public static extern void ClosePseudoConsole(IntPtr hpc);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CreatePipe(out IntPtr read, out IntPtr write, IntPtr attrs, int size);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attr, IntPtr value, IntPtr size, IntPtr prev, IntPtr retSize);
        [DllImport("kernel32.dll")] public static extern void DeleteProcThreadAttributeList(IntPtr list);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern bool CreateProcess(string app, string cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref STARTUPINFOEX si, out PROCESS_INFORMATION pi);
        [DllImport("kernel32.dll")] public static extern bool TerminateProcess(IntPtr h, uint code);
        [DllImport("kernel32.dll")] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct STARTUPINFO { public int cb; public string lpReserved, lpDesktop, lpTitle; public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags; public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError; }
        [StructLayout(LayoutKind.Sequential)] public struct STARTUPINFOEX { public STARTUPINFO StartupInfo; public IntPtr lpAttributeList; }
        [StructLayout(LayoutKind.Sequential)] public struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
        public const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000, CREATE_UNICODE_ENVIRONMENT = 0x400;
        public static readonly IntPtr PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE = new IntPtr(0x00020016);
    }
}
