// AI의 PC 조작: 두뇌가 보낸 명령(Mac의 Peekaboo와 같은 모양)을 이 Windows PC에서 실행. 화면을 바꾸는 명령은 채팅에서 승인된 뒤에만 옴
// see · click · type · press · scroll · drag · move · app(list/switch/launch/quit/hide) · window(list/focus/restore/minimize/maximize/close/move/resize)
// · menu(list/click) · space · open · sleep · --help
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;
using static TopG.Native;

namespace TopG
{
    static class Imaging
    {
        /// 긴 쪽이 max를 넘지 않게 줄여 JPEG base64로
        public static string Jpeg(Image img, int max)
        {
            double s = Math.Min(1.0, (double)max / Math.Max(img.Width, img.Height));
            using (var bmp = new Bitmap(Math.Max(1, (int)(img.Width * s)), Math.Max(1, (int)(img.Height * s))))
            using (var g = Graphics.FromImage(bmp))
            using (var ms = new MemoryStream())
            {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g.DrawImage(img, 0, 0, bmp.Width, bmp.Height);
                var enc = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
                var p = new EncoderParameters(1);
                p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 75L);
                bmp.Save(ms, enc, p);
                return Convert.ToBase64String(ms.ToArray());
            }
        }
    }

    static class Shell
    {
        public static bool Open(string target) { try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); return true; } catch { return false; } }
    }

    static class PcControl
    {
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr h, int x, int y, int w, int hgt, bool repaint);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
        [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr p, uint access, out IntPtr token);
        [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr token, int cls, out int info, int len, out int ret);

        sealed class Win { public IntPtr H; public string Proc = "", Desc = "", Title = ""; public int Pid; public string Name => Desc != "" ? Desc : Proc; }

        public static IntPtr Self = IntPtr.Zero;  // TOP G 창 (보는 대상에서 뺌)
        static readonly object gate = new object();  // 한 번에 명령 하나
        // 마지막 see: 요소 번호 → 화면 점, 스크린샷 점 → 화면 점(원점·배율), 그 창
        static readonly Dictionary<string, Point> ids = new Dictionary<string, Point>(StringComparer.OrdinalIgnoreCase);
        static Point origin = Point.Empty;
        static double scale = 1;
        static IntPtr lastWin = IntPtr.Zero;

        // 흔히 부르는 이름 → 실행 파일(프로세스) 이름
        static readonly Dictionary<string, string> Alias = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["chrome"] = "chrome", ["google chrome"] = "chrome", ["크롬"] = "chrome", ["edge"] = "msedge", ["microsoft edge"] = "msedge", ["엣지"] = "msedge",
            ["firefox"] = "firefox", ["whale"] = "whale", ["naver whale"] = "whale", ["웨일"] = "whale", ["brave"] = "brave",
            ["file explorer"] = "explorer", ["explorer"] = "explorer", ["finder"] = "explorer", ["파일 탐색기"] = "explorer", ["탐색기"] = "explorer",
            ["word"] = "winword", ["microsoft word"] = "winword", ["excel"] = "excel", ["microsoft excel"] = "excel", ["powerpoint"] = "powerpnt",
            ["outlook"] = "outlook", ["notepad"] = "notepad", ["메모장"] = "notepad", ["paint"] = "mspaint", ["그림판"] = "mspaint",
            ["calculator"] = "calculatorapp", ["계산기"] = "calculatorapp", ["settings"] = "systemsettings", ["설정"] = "systemsettings",
            ["terminal"] = "windowsterminal", ["windows terminal"] = "windowsterminal", ["터미널"] = "windowsterminal", ["cmd"] = "cmd", ["powershell"] = "powershell",
            ["vs code"] = "code", ["vscode"] = "code", ["visual studio code"] = "code", ["kakaotalk"] = "kakaotalk", ["카카오톡"] = "kakaotalk",
            ["teams"] = "ms-teams", ["microsoft teams"] = "ms-teams", ["slack"] = "slack", ["discord"] = "discord", ["spotify"] = "spotify",
            ["obsidian"] = "obsidian", ["notion"] = "notion", ["zoom"] = "zoom", ["telegram"] = "telegram", ["photos"] = "photos", ["사진"] = "photos",
        };
        // 바로 실행되는 명령 (App Paths·시스템). 나머지는 시작 메뉴에서 찾음
        static readonly Dictionary<string, string> Exe = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["chrome"] = "chrome", ["msedge"] = "msedge", ["firefox"] = "firefox", ["explorer"] = "explorer", ["winword"] = "winword", ["excel"] = "excel",
            ["powerpnt"] = "powerpnt", ["outlook"] = "outlook", ["notepad"] = "notepad", ["mspaint"] = "mspaint", ["calculatorapp"] = "calc",
            ["systemsettings"] = "ms-settings:", ["windowsterminal"] = "wt", ["cmd"] = "cmd", ["powershell"] = "powershell", ["photos"] = "ms-photos:",
        };
        static readonly HashSet<string> Browsers = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "chrome", "msedge", "firefox", "whale", "brave" };

        public static (string text, string image, bool error) Run(List<string> args)
        {
            lock (gate)
            {
                var a = args.Where(x => x != "--json" && x != "-j" && x != "--foreground" && x != "--verify" && x != "--no-auto-focus").ToList();
                var notes = new StringBuilder();
                try
                {
                    if (a.Count == 0 || a.Contains("--help") || a.Contains("-h") || a[0] == "learn" || a[0] == "help") return (Help, null, false);
                    string img = null, text;
                    switch (a[0])
                    {
                        case "see": case "image": (text, img) = See(a, a[0] == "see", notes); break;
                        case "click": text = ClickCmd(a, notes); break;
                        case "type": text = TypeCmd(a, notes); break;
                        case "press": case "hotkey": text = PressCmd(a, notes); break;
                        case "scroll": text = ScrollCmd(a, notes); break;
                        case "drag": case "swipe": text = DragCmd(a, notes); break;
                        case "move":
                            {
                                var p = Where(a, "--to") ?? Where(a, "--at") ?? Where(a, "--coords") ?? Where(a, "--on") ?? throw new Exception("--to x,y 또는 --on 번호가 필요해요");
                                SetCursorPos(p.X, p.Y); text = "포인터를 옮겼어요"; break;
                            }
                        case "app": text = AppCmd(a, notes); break;
                        case "window": text = WindowCmd(a, notes); break;
                        case "menu": text = MenuCmd(a, notes); break;
                        case "space": text = SpaceCmd(a, notes); break;
                        case "list":
                            text = a.Count > 1 && a[1].StartsWith("win") ? WindowCmd(new List<string> { "window", "list" }.Concat(a.Skip(2)).ToList(), notes)
                                : AppCmd(new List<string> { "app", "list" }, notes);
                            break;
                        case "open":
                            {
                                var target = Positional(a, 1) ?? throw new Exception("열 주소나 파일이 필요해요");
                                if (Val(a, "--app") != null) Launch(Val(a, "--app"), target); else if (!Shell.Open(target)) throw new Exception($"'{target}'을(를) 열지 못했어요");
                                Thread.Sleep(800); text = $"{target} 열었어요"; break;
                            }
                        case "sleep": { int ms = int.TryParse(Positional(a, 1), out var n) ? n : 1000; Thread.Sleep(Math.Max(0, Math.Min(ms, 10000))); text = $"{ms}ms 기다렸어요"; break; }
                        case "permissions": text = "Windows에서는 따로 켤 권한이 없어요. 바로 쓸 수 있어요."; break;
                        default: throw new Exception($"'{a[0]}'는 Windows에서 없는 명령이에요. [\"--help\"]로 쓸 수 있는 명령을 보세요.");
                    }
                    if (a[0] != "see" && a[0] != "image" && a[0] != "sleep") Thread.Sleep(350);  // 화면이 바뀔 틈
                    return (text + notes + "\n[" + Tr.APP + "] 지금 맨 앞 앱: " + Front(), img, false);
                }
                catch (Exception ex) { return ("오류: " + ex.Message + notes + "\n[" + Tr.APP + "] 지금 맨 앞 앱: " + Front(), null, true); }
            }
        }

        // ---------- 인자 ----------
        static readonly HashSet<string> Switches = new HashSet<string> { "--double", "--right", "--clear", "--to-current", "--press-return", "--return", "--all", "--force", "--screen" };
        static string Val(List<string> a, string flag) { int i = a.IndexOf(flag); return i >= 0 && i + 1 < a.Count ? a[i + 1] : null; }
        static string Positional(List<string> a, int from) => Positionals(a, from).FirstOrDefault();
        static List<string> Positionals(List<string> a, int from)
        {
            var r = new List<string>();
            for (int i = from; i < a.Count; i++) { if (a[i].StartsWith("--")) { if (!Switches.Contains(a[i])) i++; continue; } r.Add(a[i]); }
            return r;
        }
        static string Norm(string s) => (s ?? "").Trim().ToLowerInvariant().Replace(" ", "").Replace(".exe", "");

        // ---------- 창 찾기 ----------
        static readonly Dictionary<int, (string proc, string desc)> procCache = new Dictionary<int, (string, string)>();
        static (string, string) ProcOf(int pid)
        {
            if (procCache.TryGetValue(pid, out var c)) return c;
            string proc = "", desc = "";
            try
            {
                using (var p = Process.GetProcessById(pid))
                {
                    proc = p.ProcessName;
                    try { desc = (p.MainModule?.FileVersionInfo?.FileDescription ?? "").Trim(); } catch { }  // 관리자 앱 등은 못 읽음
                }
            }
            catch { }
            if (desc.Equals(proc, StringComparison.OrdinalIgnoreCase)) desc = "";
            if (procCache.Count > 500) procCache.Clear();
            return procCache[pid] = (proc, desc);
        }

        static readonly HashSet<string> Hidden = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        { "TextInputHost", "ShellExperienceHost", "SearchHost", "SearchApp", "StartMenuExperienceHost", "LockApp", "SystemSettingsBroker" };

        static List<Win> Windows()
        {
            var list = new List<Win>();
            EnumWindows((h, l) =>
            {
                if (h == Self || !IsWindowVisible(h) || Cloaked(h) || GetWindow(h, GW_OWNER) != IntPtr.Zero) return true;
                int ex = GetWindowLong(h, GWL_EXSTYLE);
                if ((ex & WS_EX_TOOLWINDOW) != 0) return true;
                var title = Title(h);
                if (string.IsNullOrWhiteSpace(title) || title == "Program Manager") return true;
                var r = Bounds(h);
                if (!IsIconic(h) && (r.Width < 40 || r.Height < 30)) return true;
                GetWindowThreadProcessId(h, out uint pid);
                var (proc, desc) = ProcOf((int)pid);
                if (proc.Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase))
                {   // 스토어 앱(계산기·설정 등)은 겉 창 안에 진짜 앱이 있음
                    uint inner = 0;
                    EnumChildWindows(h, (ch, _) => { GetWindowThreadProcessId(ch, out uint p2); if (p2 != pid) { inner = p2; return false; } return true; }, IntPtr.Zero);
                    if (inner != 0) { (proc, desc) = ProcOf((int)inner); pid = inner; }
                }
                if (Hidden.Contains(proc)) return true;
                list.Add(new Win { H = h, Proc = proc, Desc = desc, Title = title, Pid = (int)pid });
                return true;
            }, IntPtr.Zero);
            return list;  // 맨 위 창부터
        }

        static Win Find(string app, string title = null)
        {
            var ws = Windows();
            bool T(Win w) => title == null || w.Title.IndexOf(title, StringComparison.OrdinalIgnoreCase) >= 0;
            if (string.IsNullOrWhiteSpace(app)) return title == null ? null : ws.FirstOrDefault(T);
            var key = Norm(app);
            var want = Alias.TryGetValue(app.Trim(), out var p) ? p : key;
            return ws.FirstOrDefault(w => T(w) && Norm(w.Proc) == want)
                ?? ws.FirstOrDefault(w => T(w) && (Norm(w.Desc) == key || Norm(w.Proc) == key))
                ?? ws.FirstOrDefault(w => T(w) && (Norm(w.Proc).Contains(key) || Norm(w.Desc).Contains(key)))
                ?? ws.FirstOrDefault(w => T(w) && Norm(w.Title).Contains(key));
        }

        static Win Wrap(IntPtr h)
        {
            GetWindowThreadProcessId(h, out uint pid);
            var (proc, desc) = ProcOf((int)pid);
            return new Win { H = h, Proc = proc, Desc = desc, Title = Title(h), Pid = (int)pid };
        }

        /// --app(와 --window-title)로 고른 창. 없으면 마지막 see의 창. focus면 앞으로 가져옴
        static Win Target(List<string> a, bool focus, StringBuilder notes)
        {
            var app = Val(a, "--app") ?? Val(a, "--application");
            var title = Val(a, "--window-title");
            Win w;
            if (app != null || title != null)
                w = Find(app, title) ?? throw new Exception($"'{app ?? title}' 창을 찾지 못했어요. [\"app\",\"list\"]로 열린 앱을 보고, 꺼져 있으면 [\"app\",\"launch\",\"{app ?? title}\"]");
            else if (lastWin != IntPtr.Zero && IsWindow(lastWin)) w = Wrap(lastWin);
            else return null;
            if (focus) Bring(w, notes);
            return w;
        }

        static IntPtr Root(IntPtr h) => h == IntPtr.Zero ? h : GetAncestor(h, 2);  // GA_ROOT

        /// 그 창(또는 그 앱의 대화상자)이 지금 맨 앞인가
        static bool InFront(Win w)
        {
            var fg = GetForegroundWindow();
            if (fg == IntPtr.Zero) return false;
            if (Root(fg) == w.H || GetAncestor(fg, 3) == w.H) return true;  // 3 = GA_ROOTOWNER: 그 창이 띄운 대화상자
            GetWindowThreadProcessId(fg, out uint pid);
            return pid == (uint)w.Pid;
        }

        static void Bring(Win w, StringBuilder notes)
        {
            if (!InFront(w))
            {
                Native.Focus(w.H);
                Thread.Sleep(200);
                if (!InFront(w)) { ShowWindow(w.H, SW_MINIMIZE); ShowWindow(w.H, SW_RESTORE); Native.Focus(w.H); Thread.Sleep(250); }  // Windows가 막을 때 쓰는 방법
                if (!InFront(w)) notes.Append("\n주의: 이 창이 맨 앞으로 오지 않았을 수 있어요. see로 확인하고, 안 되면 사용자에게 그 창을 한 번 눌러 달라고 하세요.");
            }
            if (Elevated(w.Pid) && !Elevated(Process.GetCurrentProcess().Id))
                notes.Append("\n주의: 이 앱은 관리자 권한으로 실행 중이라 Windows가 클릭·입력을 막아요. 사용자에게 직접 해 달라고 하거나, 그 앱을 일반 권한으로 다시 열어 달라고 하세요.");
        }

        static bool Elevated(int pid)
        {
            var p = OpenProcess(0x1000, false, pid);  // PROCESS_QUERY_LIMITED_INFORMATION
            if (p == IntPtr.Zero) return false;
            try
            {
                if (!OpenProcessToken(p, 0x8, out var tok)) return false;  // TOKEN_QUERY
                try { return GetTokenInformation(tok, 20, out int v, 4, out _) && v != 0; }  // TokenElevation
                finally { CloseHandle(tok); }
            }
            finally { CloseHandle(p); }
        }

        static string Front()
        {
            var h = Root(GetForegroundWindow());
            if (h == IntPtr.Zero) return "(없음)";
            if (h == Self) return Tr.APP;
            var w = Windows().FirstOrDefault(x => x.H == h) ?? Wrap(h);
            return $"{w.Name} ({w.Title})";
        }

        // ---------- see: 스크린샷 + 누를 수 있는 요소 번호 ----------
        static (string, string) See(List<string> a, bool withElements, StringBuilder notes)
        {
            bool screen = Val(a, "--mode") == "screen" || a.Contains("--screen");
            Win w = null;
            if (!screen) w = Val(a, "--app") != null || Val(a, "--window-title") != null ? Target(a, false, notes) : Windows().FirstOrDefault();
            Rectangle area;
            Bitmap shot;
            IntPtr elementsOf;
            if (w == null)
            {
                area = System.Windows.Forms.Screen.PrimaryScreen.Bounds;
                shot = Grab(area);
                var fg = Root(GetForegroundWindow());
                elementsOf = fg != Self && fg != IntPtr.Zero ? fg : (Windows().FirstOrDefault()?.H ?? IntPtr.Zero);
            }
            else
            {
                if (IsIconic(w.H)) { ShowWindow(w.H, SW_SHOWNOACTIVATE); Thread.Sleep(350); }  // 최소화돼 있으면 앞으로 가져오지 않고 펼치기만
                var r = Bounds(w.H);
                area = new Rectangle(r.Left, r.Top, Math.Max(1, r.Width), Math.Max(1, r.Height));
                var pt = Task.Run(() => Print(w.H, area));
                shot = (pt.Wait(5000) ? pt.Result : null) ?? Grab(area);  // 찍는 사이 앱이 멈추면 PrintWindow가 안 돌아옴 → 5초 뒤 화면에서 찍음
                elementsOf = w.H;
            }
            ids.Clear();
            origin = area.Location;
            scale = Math.Min(1.0, 1280.0 / Math.Max(area.Width, area.Height));
            lastWin = elementsOf;
            var sb = new StringBuilder();
            sb.AppendLine(w == null ? "화면 전체" + (elementsOf != IntPtr.Zero ? $" (요소는 맨 앞 창: {Wrap(elementsOf).Name})" : "") : $"앱: {w.Name} · 창: {w.Title}");
            sb.AppendLine($"스크린샷 {(int)(area.Width * scale)}×{(int)(area.Height * scale)}. --at x,y 는 이 스크린샷 위의 점");
            if (withElements)
            {
                var els = Elements(elementsOf, area, out bool more);
                if (els.Count == 0) sb.AppendLine("이 창은 요소 목록을 주지 않아요. 스크린샷을 보고 --at x,y 로 누르세요.");
                else
                {
                    sb.AppendLine($"요소 {els.Count}개 (click --on 번호):");
                    foreach (var e in els) sb.AppendLine(e);
                    if (more) sb.AppendLine("…요소가 더 있어요. 스크롤하거나 --window-title로 창을 좁혀 다시 see 하세요.");
                }
            }
            string img;
            using (shot) img = Imaging.Jpeg(shot, 1280);
            return (sb.ToString().TrimEnd(), img);
        }

        static Bitmap Grab(Rectangle area)
        {
            var b = new Bitmap(area.Width, area.Height);
            using (var g = Graphics.FromImage(b)) g.CopyFromScreen(area.Location, Point.Empty, area.Size);
            return b;
        }

        /// 다른 창에 가려져 있어도 그 창만 찍음. 못 찍으면(검은 화면) null → 화면에서 찍음
        static Bitmap Print(IntPtr h, Rectangle area)
        {
            try
            {
                if (IsHungAppWindow(h)) return null;  // 응답 없는 앱에 PrintWindow를 보내면 기다리다 멈춤 → 화면에서 찍음
                GetWindowRect(h, out var full);
                if (full.Width <= 0 || full.Height <= 0) return null;
                using (var whole = new Bitmap(full.Width, full.Height))
                {
                    bool ok;
                    using (var g = Graphics.FromImage(whole)) { var hdc = g.GetHdc(); ok = PrintWindow(h, hdc, 2); g.ReleaseHdc(hdc); }  // PW_RENDERFULLCONTENT
                    if (!ok) return null;
                    var crop = Rectangle.Intersect(new Rectangle(area.Left - full.Left, area.Top - full.Top, area.Width, area.Height), new Rectangle(0, 0, whole.Width, whole.Height));
                    if (crop.Width < 2 || crop.Height < 2) return null;
                    var shot = whole.Clone(crop, PixelFormat.Format32bppArgb);
                    int dark = 0, n = 0;
                    for (int y = 1; y < 10; y++) for (int x = 1; x < 10; x++) { var c = shot.GetPixel(shot.Width * x / 10, shot.Height * y / 10); n++; if (c.R + c.G + c.B < 12) dark++; }
                    if (dark == n) { shot.Dispose(); return null; }
                    return shot;
                }
            }
            catch { return null; }
        }

        static readonly ControlType[] Clickable = { ControlType.Button, ControlType.SplitButton, ControlType.Edit, ControlType.ComboBox, ControlType.Hyperlink,
            ControlType.MenuItem, ControlType.CheckBox, ControlType.RadioButton, ControlType.ListItem, ControlType.TabItem, ControlType.TreeItem, ControlType.DataItem };

        static List<string> Elements(IntPtr h, Rectangle area, out bool more)
        {
            more = false;
            if (h == IntPtr.Zero) return new List<string>();
            var lines = new List<string>();
            var found = new Dictionary<string, Point>();
            bool truncated = false;
            Point o = origin; double sc = scale;
            int token = 0;  // 시간을 넘긴 앞 시도가 늦게 끝나도 결과를 섞지 않게
            for (int attempt = 0; attempt < 2 && lines.Count < 3; attempt++)
            {
                if (attempt == 1) Thread.Sleep(600);  // Chrome·Edge는 처음 물으면 목록을 늦게 채움
                int my;
                lock (lines) { my = ++token; lines.Clear(); found.Clear(); }
                var job = Task.Run(() =>
                {
                    var cr = new CacheRequest { TreeScope = TreeScope.Element, AutomationElementMode = AutomationElementMode.None };
                    foreach (var prop in new AutomationProperty[] { AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.BoundingRectangleProperty,
                        AutomationElement.IsOffscreenProperty, AutomationElement.IsEnabledProperty, AutomationElement.IsPasswordProperty, ValuePattern.ValueProperty, AutomationElement.HelpTextProperty })
                        cr.Add(prop);
                    AutomationElementCollection all;
                    using (cr.Activate())
                    {
                        var root = AutomationElement.FromHandle(h);
                        var cond = new OrCondition(Clickable.Select(t => (Condition)new PropertyCondition(AutomationElement.ControlTypeProperty, t)).ToArray());
                        all = root.FindAll(TreeScope.Descendants, cond);
                    }
                    var n = new Dictionary<char, int>();
                    var seen = new HashSet<string>();
                    var rows = new List<string>();
                    var map = new Dictionary<string, Point>();
                    bool cut = false;
                    foreach (AutomationElement el in all)
                    {
                        if (rows.Count >= 250) { cut = true; break; }
                        try
                        {
                            var c = el.Cached;
                            var b = c.BoundingRectangle;
                            if (c.IsOffscreen || b.IsEmpty || b.Width < 3 || b.Height < 3) continue;
                            var mid = new Point((int)(b.X + b.Width / 2), (int)(b.Y + b.Height / 2));
                            if (!area.Contains(mid)) continue;
                            var name = (c.Name ?? "").Replace("\r", " ").Replace("\n", " ").Trim();
                            if (name == "") name = (c.HelpText ?? "").Trim();
                            var t = c.ControlType;
                            if (!seen.Add($"{mid.X},{mid.Y},{name}")) continue;  // 같은 자리 같은 이름이 겹쳐 나오는 것
                            char k = t == ControlType.Button || t == ControlType.SplitButton ? 'B' : t == ControlType.Edit || t == ControlType.ComboBox ? 'T'
                                : t == ControlType.Hyperlink ? 'L' : t == ControlType.MenuItem ? 'M' : t == ControlType.CheckBox || t == ControlType.RadioButton ? 'C' : 'E';
                            if (name == "" && k != 'T') continue;  // 이름 없는 버튼·항목은 누를 근거가 없음 (입력칸은 남김)
                            n[k] = (n.TryGetValue(k, out var v) ? v : 0) + 1;
                            var id = k.ToString() + n[k];
                            map[id] = mid;
                            if (name.Length > 70) name = name.Substring(0, 70) + "…";
                            string extra = "";
                            if (k == 'T' && !c.IsPassword && el.GetCachedPropertyValue(ValuePattern.ValueProperty) is string s && s != "")
                                extra = $" 값=\"{(s.Length > 50 ? s.Substring(0, 50) + "…" : s)}\"";
                            if (c.IsPassword) extra += " (비밀번호 칸: 사용자에게 맡김)";
                            if (!c.IsEnabled) extra += " (꺼짐)";
                            var sx = (int)((mid.X - o.X) * sc); var sy = (int)((mid.Y - o.Y) * sc);
                            rows.Add($"{id} {t.ProgrammaticName.Replace("ControlType.", "")} \"{name}\"{extra} @ {sx},{sy}");
                        }
                        catch { }
                    }
                    lock (lines) { if (my != token) return; lines.AddRange(rows); foreach (var kv in map) found[kv.Key] = kv.Value; if (cut) truncated = true; }
                });
                try { if (!job.Wait(9000)) truncated = true; } catch { }  // 아주 큰 앱은 9초까지만
            }
            lock (lines) { token++; foreach (var kv in found) ids[kv.Key] = kv.Value; more = truncated; return new List<string>(lines); }
        }

        static Point? Where(List<string> a, string flag)
        {
            var v = Val(a, flag);
            return v == null ? (Point?)null : Spot(v);
        }

        static Point Spot(string v)
        {
            if (ids.TryGetValue(v.Trim(), out var p)) return p;
            var parts = v.Split(',');
            if (parts.Length == 2 && double.TryParse(parts[0].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var x)
                && double.TryParse(parts[1].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var y))
                return new Point(origin.X + (int)Math.Round(x / scale), origin.Y + (int)Math.Round(y / scale));
            throw new Exception(ids.Count == 0 ? $"'{v}'를 모르겠어요. 먼저 see로 요소 번호를 받으세요." : $"'{v}'는 마지막 see에 없는 번호예요. see를 다시 하세요.");
        }

        // ---------- 조작 ----------
        static string ClickCmd(List<string> a, StringBuilder notes)
        {
            var on = Val(a, "--on") ?? Val(a, "--id") ?? Val(a, "--element") ?? Positional(a, 1);
            var at = Val(a, "--at") ?? Val(a, "--coords");
            if (on == null && at == null) throw new Exception("--on 번호(see의 B3 같은) 또는 --at x,y 가 필요해요");
            var p = Spot(on ?? at);  // 앞으로 가져오기 전에 확인 (틀린 번호면 화면을 건드리지 않음)
            Target(a, true, notes);
            bool dbl = a.Contains("--double"), right = a.Contains("--right");
            Native.Click(p.X, p.Y, right, dbl ? 2 : 1);
            return $"{on ?? at} {(right ? "오른쪽 " : "")}{(dbl ? "두 번 " : "")}눌렀어요";
        }

        static string TypeCmd(List<string> a, StringBuilder notes)
        {
            var text = Val(a, "--text") ?? string.Join(" ", Positionals(a, 1));
            if (text == "" && !a.Contains("--clear")) throw new Exception("입력할 글자가 필요해요");
            var on = Val(a, "--on");
            var p = on != null ? Spot(on) : (Point?)null;
            Target(a, true, notes);
            if (p != null) { Native.Click(p.Value.X, p.Value.Y); Thread.Sleep(150); }
            if (a.Contains("--clear")) { Combo(new ushort[] { 0x11 }, 0x41); Tap(0x08); }
            Native.TypeText(text);  // 글자 그대로 (C:\Users\nick 같은 경로의 \n·\t 를 Enter·Tab으로 바꾸지 않음. 진짜 줄바꿈은 Enter로 들어감)
            if (a.Contains("--press-return") || a.Contains("--return")) Tap(0x0D);
            return $"\"{(text.Length > 80 ? text.Substring(0, 80) + "…" : text)}\" 입력했어요";
        }

        static readonly Dictionary<string, ushort> Vk = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase)
        {
            ["enter"] = 0x0D, ["return"] = 0x0D, ["esc"] = 0x1B, ["escape"] = 0x1B, ["tab"] = 0x09, ["space"] = 0x20, ["delete"] = 0x08, ["backspace"] = 0x08,
            ["forward_delete"] = 0x2E, ["forwarddelete"] = 0x2E, ["del"] = 0x2E, ["up"] = 0x26, ["down"] = 0x28, ["left"] = 0x25, ["right"] = 0x27,
            ["arrow_up"] = 0x26, ["arrow_down"] = 0x28, ["arrow_left"] = 0x25, ["arrow_right"] = 0x27, ["home"] = 0x24, ["end"] = 0x23,
            ["pageup"] = 0x21, ["page_up"] = 0x21, ["pagedown"] = 0x22, ["page_down"] = 0x22, ["insert"] = 0x2D, ["printscreen"] = 0x2C,
            ["win"] = 0x5B, ["windows"] = 0x5B, ["capslock"] = 0x14, ["hangul"] = 0x15, ["한영"] = 0x15, ["hanja"] = 0x19,
            [","] = 0xBC, ["comma"] = 0xBC, ["."] = 0xBE, ["period"] = 0xBE, ["/"] = 0xBF, ["slash"] = 0xBF, [";"] = 0xBA, ["-"] = 0xBD, ["minus"] = 0xBD,
            ["="] = 0xBB, ["equal"] = 0xBB, ["plus"] = 0xBB, ["["] = 0xDB, ["]"] = 0xDD, ["`"] = 0xC0, ["'"] = 0xDE, ["\\"] = 0xDC,
        };
        static readonly Dictionary<string, ushort> Mods = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase)
        { ["ctrl"] = 0x11, ["control"] = 0x11, ["cmd"] = 0x11, ["command"] = 0x11, ["meta"] = 0x11, ["alt"] = 0x12, ["option"] = 0x12, ["opt"] = 0x12, ["shift"] = 0x10, ["win"] = 0x5B, ["super"] = 0x5B, ["fn"] = 0 };

        static ushort KeyOf(string k)
        {
            if (Vk.TryGetValue(k, out var v)) return v;
            if (k.Length == 1 && char.IsLetterOrDigit(k[0]) && k[0] < 128) return (ushort)char.ToUpperInvariant(k[0]);
            if (k.Length >= 2 && (k[0] == 'f' || k[0] == 'F') && int.TryParse(k.Substring(1), out var f) && f >= 1 && f <= 24) return (ushort)(0x6F + f);
            throw new Exception($"'{k}' 키를 모르겠어요. [\"press\",\"--help\"]로 키 이름을 보세요.");
        }

        static string PressCmd(List<string> a, StringBuilder notes)
        {
            var keys = Positionals(a, 1);
            if (Val(a, "--keys") != null) keys.Add(Val(a, "--keys"));
            if (keys.Count == 0) throw new Exception("누를 키가 필요해요 (예: ctrl+t)");
            int count = Math.Max(1, Math.Min(50, int.TryParse(Val(a, "--count") ?? Val(a, "--repeat"), out var c) ? c : 1));
            var plan = keys.Select(combo =>
            {
                var parts = combo.Length == 1 ? new List<string> { combo } : combo.Split(combo.Contains("+") ? '+' : ',').Select(x => x.Trim()).Where(x => x != "").ToList();
                if (parts.Count == 0) throw new Exception($"'{combo}' 키를 모르겠어요");
                var mods = parts.Take(parts.Count - 1).Select(m => Mods.TryGetValue(m, out var v) ? v : throw new Exception($"'{m}'는 조합 키가 아니에요 (ctrl·alt·shift·win)")).Where(m => m != 0).ToArray();
                return (mods, key: KeyOf(parts.Last()));
            }).ToList();  // 모르는 키가 있으면 아무것도 누르기 전에 멈춤
            Target(a, true, notes);
            for (int i = 0; i < count; i++)
                foreach (var (mods, key) in plan) { Combo(mods, key); Thread.Sleep(70); }
            return string.Join(", ", keys) + (count > 1 ? $" ×{count}" : "") + " 눌렀어요";
        }

        static string ScrollCmd(List<string> a, StringBuilder notes)
        {
            var dir = (Val(a, "--direction") ?? Positional(a, 1) ?? "down").ToLowerInvariant();
            if (dir != "up" && dir != "down" && dir != "left" && dir != "right") throw new Exception("--direction 은 up·down·left·right 중 하나예요");
            int amount = Math.Max(1, Math.Min(50, int.TryParse(Val(a, "--amount"), out var n) ? n : 3));
            var on = Where(a, "--on") ?? Where(a, "--at");
            var w = Target(a, true, notes);
            Point p = on ?? (w != null ? Center(Bounds(w.H)) : new Point(GetSystemMetrics(0) / 2, GetSystemMetrics(1) / 2));
            bool horizontal = dir == "left" || dir == "right";
            Native.Wheel(p.X, p.Y, (dir == "up" || dir == "right" ? 1 : -1) * amount, horizontal);
            return $"{dir} 쪽으로 {amount}칸 스크롤했어요";
        }

        static Point Center(RECT r) => new Point(r.Left + r.Width / 2, r.Top + r.Height / 2);

        static string DragCmd(List<string> a, StringBuilder notes)
        {
            var from = Where(a, "--from") ?? throw new Exception("--from (번호나 x,y)이 필요해요");
            var to = Where(a, "--to") ?? throw new Exception("--to (번호나 x,y)가 필요해요");
            Target(a, true, notes);
            Native.Drag(from.X, from.Y, to.X, to.Y);
            return "끌어서 옮겼어요";
        }

        // ---------- 앱 ----------
        static string AppCmd(List<string> a, StringBuilder notes)
        {
            var sub = a.Count > 1 ? a[1] : "list";
            string Name() => Val(a, "--to") ?? Val(a, "--app") ?? Val(a, "--name") ?? Positional(a, 2) ?? throw new Exception("앱 이름이 필요해요");
            switch (sub)
            {
                case "list":
                    return "열린 앱 (창 제목):\n" + string.Join("\n", Windows().GroupBy(w => w.Proc, StringComparer.OrdinalIgnoreCase)
                        .Select(g => $"- {g.First().Name}{(g.First().Desc != "" ? $" [{g.Key}]" : "")}: {string.Join(" | ", g.Select(w => w.Title).Take(4))}"));
                case "switch": case "focus": case "activate": case "unhide":
                    {
                        var name = Name();
                        var w = Find(name) ?? throw new Exception($"'{name}' 창이 없어요. 꺼져 있으면 [\"app\",\"launch\",\"{name}\"]");
                        if (IsIconic(w.H)) ShowWindow(w.H, SW_RESTORE);
                        Bring(w, notes);
                        return $"{w.Name}을(를) 앞으로 가져왔어요";
                    }
                case "launch": case "relaunch": case "open":
                    {
                        var name = Name();
                        var url = Val(a, "--open") ?? Val(a, "--url");
                        var existing = Find(name);
                        if (existing != null && url == null) { if (IsIconic(existing.H)) ShowWindow(existing.H, SW_RESTORE); Bring(existing, notes); return $"{existing.Name}은(는) 이미 열려 있어서 앞으로 가져왔어요"; }
                        var before = new HashSet<IntPtr>(Windows().Select(w => w.H));
                        Launch(name, url);
                        for (int i = 0; i < 40; i++)
                        {
                            Thread.Sleep(300);
                            var fresh = Windows().FirstOrDefault(x => !before.Contains(x.H));
                            var w = (existing == null ? Find(name) : null) ?? fresh;
                            if (w != null) { Thread.Sleep(400); Bring(w, notes); return $"{w.Name}을(를) 열었어요" + (url != null ? $" ({url})" : ""); }
                        }
                        if (existing != null) { Bring(existing, notes); return $"{existing.Name}에서 {url}을(를) 열었어요. see로 확인하세요."; }
                        return $"{name}을(를) 여는 중이에요. 창이 뜨면 see로 확인하세요.";
                    }
                case "quit": case "close":
                    {
                        var name = Name();
                        var f = Find(name) ?? throw new Exception($"'{name}' 창이 없어요");
                        var ws = Windows().Where(w => w.Pid == f.Pid).ToList();
                        foreach (var w in ws) PostMessage(w.H, 0x10, IntPtr.Zero, IntPtr.Zero);  // WM_CLOSE: 저장 안 한 게 있으면 앱이 물어봄
                        return $"{f.Name}에 닫으라고 했어요 (저장할 게 있으면 앱이 물어봐요)";
                    }
                case "hide": case "minimize":
                    {
                        var name = Name();
                        var f = Find(name) ?? throw new Exception($"'{name}' 창이 없어요");
                        foreach (var x in Windows().Where(x => x.Pid == f.Pid)) ShowWindow(x.H, SW_MINIMIZE);
                        return $"{f.Name}을(를) 내렸어요";
                    }
                default: throw new Exception($"app {sub}는 Windows에서 없어요 (list · switch · launch · quit · hide)");
            }
        }

        static List<(string name, string id)> startApps;
        static DateTime startAppsAt;
        /// 시작 메뉴의 모든 앱(스토어 앱 포함) 이름과 실행 id
        static List<(string name, string id)> StartApps()
        {
            if (startApps != null && startApps.Count > 0 && (DateTime.Now - startAppsAt).TotalMinutes < 5) return startApps;
            var list = new List<(string, string)>();
            try
            {
                var psi = new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -Command \"[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ForEach-Object { $_.Name + [char]9 + $_.AppID }\"")
                { UseShellExecute = false, RedirectStandardOutput = true, CreateNoWindow = true, StandardOutputEncoding = Encoding.UTF8 };
                using (var p = Process.Start(psi))
                {
                    var read = p.StandardOutput.ReadToEndAsync();
                    if (!p.WaitForExit(15000)) try { p.Kill(); } catch { }  // 멈춘 PowerShell 때문에 PC 조작이 다 막히지 않게
                    var outText = read.Wait(3000) ? read.Result : "";
                    foreach (var line in outText.Split('\n'))
                    {
                        var t = line.TrimEnd('\r').Split('\t');
                        if (t.Length == 2 && t[0].Trim() != "") list.Add((t[0].Trim(), t[1].Trim()));
                    }
                }
            }
            catch { }
            startAppsAt = DateTime.Now;
            return startApps = list;
        }

        static void Launch(string name, string url)
        {
            var key = Alias.TryGetValue(name.Trim(), out var p) ? p : Norm(name);
            if (Exe.TryGetValue(key, out var exe) || Browsers.Contains(key))
            {
                exe = exe ?? key;
                try
                {
                    bool browser = Browsers.Contains(key);
                    Process.Start(new ProcessStartInfo(exe, url != null && browser ? "\"" + url + "\"" : "") { UseShellExecute = true });
                    if (url != null && !browser) { Thread.Sleep(800); Shell.Open(url); }
                    return;
                }
                catch { }
            }
            var apps = StartApps();
            var n = Norm(name);
            var hit = apps.FirstOrDefault(x => Norm(x.name) == n);
            if (hit.id == null) hit = apps.FirstOrDefault(x => Norm(x.name).StartsWith(n));
            if (hit.id == null) hit = apps.FirstOrDefault(x => Norm(x.name).Contains(n) || Norm(x.id).Contains(n) || (key != n && Norm(x.id).Contains(key)));
            if (hit.id != null)
            {
                Process.Start(new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + hit.id) { UseShellExecute = true });
                if (url != null) { Thread.Sleep(1500); Shell.Open(url); }
                return;
            }
            try { Process.Start(new ProcessStartInfo(name, url ?? "") { UseShellExecute = true }); return; } catch { }
            if (url != null) { if (!Shell.Open(url)) throw new Exception($"'{url}'을(를) 열지 못했어요"); return; }
            var close = apps.Where(x => Norm(x.name).Contains(n.Length > 2 ? n.Substring(0, 3) : n)).Select(x => x.name).Take(8).ToList();
            throw new Exception($"'{name}' 앱을 찾지 못했어요." + (close.Count > 0 ? " 시작 메뉴에 있는 비슷한 이름: " + string.Join(", ", close) : " 시작 메뉴에 보이는 이름으로 다시 해 보세요."));
        }

        // ---------- 창 ----------
        static string WindowCmd(List<string> a, StringBuilder notes)
        {
            var sub = a.Count > 1 ? a[1] : "list";
            var app = Val(a, "--app");
            Win Need() => Target(a, false, notes) ?? throw new Exception("--app (와 --window-title)이 필요해요");
            switch (sub)
            {
                case "list":
                    {
                        var f = app != null ? Find(app) : null;
                        var ws = Windows().Where(w => app == null || (f != null && w.Pid == f.Pid) || Norm(w.Proc).Contains(Norm(app)) || Norm(w.Title).Contains(Norm(app)));
                        var lines = ws.Select(w => { var r = Bounds(w.H); return $"- {w.Name}: \"{w.Title}\" {r.Width}×{r.Height} @ {r.Left},{r.Top}{(IsIconic(w.H) ? " (최소화)" : "")}"; }).ToList();
                        return lines.Count == 0 ? (app == null ? "열린 창이 없어요" : $"'{app}' 창이 없어요") : string.Join("\n", lines);
                    }
                case "focus": case "restore": case "raise": case "unminimize":
                    { var w = Need(); if (IsIconic(w.H)) ShowWindow(w.H, SW_RESTORE); Bring(w, notes); return $"\"{w.Title}\" 창을 앞으로 가져왔어요"; }
                case "minimize": { var w = Need(); ShowWindow(w.H, SW_MINIMIZE); return "최소화했어요"; }
                case "maximize": { var w = Need(); ShowWindow(w.H, 3); Bring(w, notes); return "최대화했어요"; }
                case "close": { var w = Need(); PostMessage(w.H, 0x10, IntPtr.Zero, IntPtr.Zero); return $"\"{w.Title}\" 창에 닫으라고 했어요"; }
                case "move": case "resize": case "set-bounds":
                    {
                        var w = Need();
                        if (IsIconic(w.H) || IsZoomed(w.H)) ShowWindow(w.H, SW_RESTORE);
                        GetWindowRect(w.H, out var full);
                        var r = Bounds(w.H);  // 보이는 테두리 (Windows 10/11 창에는 바깥에 보이지 않는 테두리가 있음)
                        int x = int.TryParse(Val(a, "--x"), out var vx) ? vx : r.Left, y = int.TryParse(Val(a, "--y"), out var vy) ? vy : r.Top;
                        int wd = int.TryParse(Val(a, "--width"), out var vw) ? vw : r.Width, ht = int.TryParse(Val(a, "--height"), out var vh) ? vh : r.Height;
                        int dl = r.Left - full.Left, dt = r.Top - full.Top, dw = full.Width - r.Width, dh = full.Height - r.Height;
                        MoveWindow(w.H, x - dl, y - dt, Math.Max(200, wd) + dw, Math.Max(120, ht) + dh, true);
                        return $"창을 {x},{y} · {wd}×{ht}로 옮겼어요 (화면 점 기준)";
                    }
                default: throw new Exception($"window {sub}는 Windows에서 없어요 (list · focus · restore · minimize · maximize · close · move · resize)");
            }
        }

        static string SpaceCmd(List<string> a, StringBuilder notes)
        {
            var sub = a.Count > 1 ? a[1] : "list";
            if (sub == "list") return "Windows의 가상 데스크톱은 따로 다루지 않아요. app list에는 지금 데스크톱의 창이 나와요. 다른 데스크톱에 있는 앱은 [\"app\",\"launch\",이름]으로 열면 그쪽으로 넘어가요.";
            var w = Target(a, false, notes);
            if (w == null) return "다른 데스크톱에 있는 앱은 [\"app\",\"launch\",이름]으로 열면 그쪽으로 넘어가요.";
            Bring(w, notes);
            return $"\"{w.Title}\" 창을 가져왔어요";
        }

        // ---------- 메뉴 (메뉴 막대가 있는 앱) ----------
        static AutomationElement ByName(AutomationElement scope, string name)
        {
            var type = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem);
            var exact = scope.FindFirst(TreeScope.Descendants, new AndCondition(type, new PropertyCondition(AutomationElement.NameProperty, name, PropertyConditionFlags.IgnoreCase)));
            if (exact != null) return exact;
            var n = Norm(name).Replace("&", "");
            foreach (AutomationElement e in scope.FindAll(TreeScope.Descendants, type))
            {
                var en = Norm(e.Current.Name).Replace("&", "");
                if (en == n || en.StartsWith(n)) return e;  // "Save As..."·"저장(S)" 같은 꼬리
            }
            return null;
        }

        static string MenuCmd(List<string> a, StringBuilder notes)
        {
            bool click = a.Count > 1 && a[1] == "click";
            var w = Target(a, click, notes) ?? throw new Exception("--app 이 필요해요");
            var root = AutomationElement.FromHandle(w.H);
            var bar = root.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuBar));
            if (!click)
            {
                if (bar == null) return "이 앱은 메뉴 막대가 없어요 (리본·버튼을 씀). see로 버튼을 찾으세요.";
                var items = bar.FindAll(TreeScope.Children, Condition.TrueCondition).Cast<AutomationElement>().Select(e => e.Current.Name).Where(s => s != "").ToList();
                return "메뉴: " + string.Join(" · ", items) + "\n하위 항목은 [\"menu\",\"click\",\"--app\",\"" + (Val(a, "--app") ?? w.Proc) + "\",\"--path\",\"" + (items.FirstOrDefault() ?? "File") + " > …\"]";
            }
            var path = (Val(a, "--path") ?? Val(a, "--item") ?? "").Split('>').Select(s => s.Trim()).Where(s => s != "").ToList();
            if (path.Count == 0) throw new Exception("--path \"File > Save\" 이 필요해요");
            AutomationElement scope = bar ?? root;
            for (int i = 0; i < path.Count; i++)
            {
                var name = path[i];
                bool last = i == path.Count - 1;
                var el = ByName(scope, name) ?? ByName(AutomationElement.FromHandle(w.H), name);
                if (el == null)
                {   // 펼친 메뉴는 따로 뜬 창(Win32 팝업)에 있음
                    foreach (AutomationElement pop in AutomationElement.RootElement.FindAll(TreeScope.Children, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Menu)))
                        if ((el = ByName(pop, name)) != null) break;
                }
                if (el == null) throw new Exception($"'{name}' 메뉴를 찾지 못했어요. [\"menu\",\"list\",\"--app\",\"{Val(a, "--app") ?? w.Proc}\"]로 이름을 보세요.");
                bool done = false;
                try
                {
                    if (!last && el.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out var ec)) { ((ExpandCollapsePattern)ec).Expand(); done = true; }
                    else if (el.TryGetCurrentPattern(InvokePattern.Pattern, out var iv)) { ((InvokePattern)iv).Invoke(); done = true; }
                    else if (el.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out var ec2)) { ((ExpandCollapsePattern)ec2).Expand(); done = true; }
                }
                catch { }
                if (!done)
                {
                    var b = el.Current.BoundingRectangle;
                    if (b.IsEmpty) throw new Exception($"'{name}' 메뉴를 누르지 못했어요");
                    Native.Click((int)(b.X + b.Width / 2), (int)(b.Y + b.Height / 2));
                }
                Thread.Sleep(350);
                scope = el;
            }
            return string.Join(" > ", path) + " 눌렀어요";
        }

        public const string Help = @"이 PC는 Windows예요. Mac의 Peekaboo와 같은 모양의 명령을 TOP G가 Windows에서 실행해요 (인자에 'peekaboo'는 빼고).
- 보기: [""see"",""--app"",""Chrome""] → 그 창 스크린샷 + 요소 번호와 스크린샷 위 위치.
  번호: B 버튼 · T 입력칸 · L 링크 · M 메뉴 · C 체크/선택 · E 목록·탭·표 항목. --window-title로 창을 고름.
  [""see"",""--mode"",""screen""]은 화면 전체(요소는 맨 앞 창). --app 없이 see는 맨 위 창. 다른 창에 가려져 있어도 찍혀요.
- 앱: [""app"",""list""], [""app"",""switch"",""--to"",""Chrome""], [""app"",""launch"",""Chrome"",""--open"",""https://...""] (시작 메뉴의 모든 앱, 한글 이름도 됨),
  [""app"",""quit"",""--app"",""Notepad""] (저장할 게 있으면 앱이 물어봄), [""app"",""hide"",""--app"",""X""]
- 창: [""window"",""list"",""--app"",""Chrome""], [""window"",""focus"",""--app"",""Chrome"",""--window-title"",""Gmail""], restore · minimize · maximize · close,
  [""window"",""move"",""--app"",""X"",""--x"",""0"",""--y"",""0"",""--width"",""1200"",""--height"",""800""]
- 누르기: [""click"",""--on"",""B3"",""--app"",""Chrome""] 또는 [""click"",""--at"",""120,40"",""--app"",""Chrome""] (x,y는 마지막 see 스크린샷의 점). --double · --right.
  --app을 빼면 마지막 see의 창에서 눌러요.
- 입력: [""type"",""hello"",""--app"",""Notepad""] (\n은 Enter). --on T1 은 그 칸을 먼저 누름, --clear 는 먼저 지움, --press-return 은 끝에 Enter.
- 키: [""press"",""ctrl+t"",""--app"",""Chrome""], 여러 개: [""press"",""ctrl+a"",""delete""], 반복: --count 3.
  조합은 + 로 (cmd·command도 ctrl로 받음). enter esc tab space delete(=Backspace) forward_delete up down left right home end pageup pagedown f1~f12 win hangul(한/영)
- 스크롤: [""scroll"",""--direction"",""down"",""--amount"",""5"",""--app"",""Chrome""] (--on B3 으로 그 자리에서). 끌기: [""drag"",""--from"",""B1"",""--to"",""300,200""]
- 메뉴: [""menu"",""list"",""--app"",""Notepad""], [""menu"",""click"",""--app"",""Notepad"",""--path"",""File > Save""] (메뉴 막대가 있는 앱만, 화면에 보이는 이름 그대로)
- 그 밖: [""open"",""https://...""] (기본 브라우저), [""sleep"",""1000""]
보고(see) → 조작 → 다시 보고. 매번 끝에 지금 맨 앞 앱이 붙어요. 관리자 권한으로 실행 중인 앱은 Windows가 조작을 막아요.";
    }
}
