// 창 오른쪽 패널: 탭 여러 개 (브라우저·터미널). Mac 앱의 Panel·Browser·Term과 같은 일을 함
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace TopG
{
    static class Theme
    {
        public static bool Dark;
        public static Color Bg => Dark ? Color.FromArgb(33, 33, 33) : Color.White;
        public static Color Bar => Dark ? Color.FromArgb(24, 24, 24) : Color.FromArgb(249, 249, 249);
        public static Color Fg => Dark ? Color.FromArgb(236, 236, 236) : Color.FromArgb(13, 13, 13);
        public static Color Mute => Dark ? Color.FromArgb(155, 155, 155) : Color.FromArgb(120, 120, 120);
        public static Color Line => Dark ? Color.FromArgb(58, 58, 58) : Color.FromArgb(229, 229, 229);
        public static Color Sel => Dark ? Color.FromArgb(48, 48, 48) : Color.FromArgb(236, 236, 236);
        public static Font UI = new Font("Segoe UI", 9f);
        /// 화면 배율(125%·150%…)에 맞춘 픽셀
        public static int Px(int v) => (int)Math.Round(v * Native.Scale);
    }

    /// 납작한 아이콘 버튼 (글자 하나)
    sealed class FlatBtn : Label
    {
        readonly ToolTip tt = new ToolTip();
        readonly string tip;
        public FlatBtn(string glyph, string tip, Action click)
        {
            this.tip = tip;
            Text = glyph; AutoSize = false; Size = new Size(Theme.Px(30), Theme.Px(28)); TextAlign = ContentAlignment.MiddleCenter;
            Font = new Font("Segoe UI Symbol", 11f); Cursor = Cursors.Hand; Margin = new Padding(1, Theme.Px(6), 1, 0);
            ForeColor = Theme.Mute;
            Relabel();
            MouseEnter += (s, e) => BackColor = Theme.Sel; MouseLeave += (s, e) => BackColor = Color.Transparent;
            Click += (s, e) => click();
        }
        public void Relabel() => tt.SetToolTip(this, Tr.T(tip));
    }

    abstract class PanelTab : UserControl
    {
        public string Kind;
        /// 패널 안 화면(WebView2)이 준비되면: 창이 단축키(Ctrl+J·Ctrl+Tab 등)를 붙임
        public static Action<WebView2, string> Hook;
        public readonly Panel Head = new Panel { Height = Theme.Px(28), Width = Theme.Px(180), Margin = new Padding(0, Theme.Px(6), Theme.Px(4), 0), Cursor = Cursors.Hand };
        public readonly Label HeadText = new Label { AutoEllipsis = true, Location = new Point(Theme.Px(10), Theme.Px(6)), Size = new Size(Theme.Px(140), Theme.Px(16)), Font = Theme.UI };
        public readonly Label HeadX = new Label { Text = "×", Location = new Point(Theme.Px(156), Theme.Px(4)), Size = new Size(Theme.Px(18), Theme.Px(18)), TextAlign = ContentAlignment.MiddleCenter, Cursor = Cursors.Hand };
        public string Title { get => HeadText.Text; set => HeadText.Text = value; }
        protected PanelTab() { Head.Controls.Add(HeadText); Head.Controls.Add(HeadX); Dock = DockStyle.Fill; }
        public abstract void Shown2();
        public virtual void Close() { }
    }

    sealed class BrowserTab : PanelTab
    {
        public readonly WebView2 Web = new WebView2 { Dock = DockStyle.Fill };
        readonly TextBox field = new TextBox { BorderStyle = BorderStyle.FixedSingle, Font = new Font("Segoe UI", 10f) };
        readonly FlatBtn back, forward;
        readonly TableLayoutPanel bar;
        FlatBtn[] buttons;
        bool loading, started;
        readonly ConcurrentDictionary<string, TaskCompletionSource<(bool, string)>> calls = new ConcurrentDictionary<string, TaskCompletionSource<(bool, string)>>();
        public Action<string> OnNewTab;
        Uri pending;

        public BrowserTab(CoreWebView2Environment env, Uri load)
        {
            Kind = "browser";
            pending = load;
            started = load != null;
            back = new FlatBtn("←", "뒤로", () => { if (Web.CoreWebView2?.CanGoBack == true) Web.CoreWebView2.GoBack(); });
            forward = new FlatBtn("→", "앞으로", () => { if (Web.CoreWebView2?.CanGoForward == true) Web.CoreWebView2.GoForward(); });
            var reload = new FlatBtn("⟳", "새로고침", () => Web.CoreWebView2?.Reload());
            var outside = new FlatBtn("↗", "기본 브라우저에서 열기", () => { if (Web.Source != null) Shell.Open(Web.Source.ToString()); });
            bar = new TableLayoutPanel { Dock = DockStyle.Top, Height = Theme.Px(40), ColumnCount = 5, BackColor = Theme.Bar, Padding = new Padding(Theme.Px(6), 0, Theme.Px(6), 0) };
            for (int i = 0; i < 5; i++) bar.ColumnStyles.Add(i == 3 ? new ColumnStyle(SizeType.Percent, 100) : new ColumnStyle(SizeType.Absolute, Theme.Px(32)));
            field.Anchor = AnchorStyles.Left | AnchorStyles.Right; field.Margin = new Padding(Theme.Px(4), Theme.Px(8), Theme.Px(4), 0);
            field.HandleCreated += (s, e) => Cue();
            buttons = new[] { back, forward, reload, outside };
            bar.Controls.Add(back, 0, 0); bar.Controls.Add(forward, 1, 0); bar.Controls.Add(reload, 2, 0); bar.Controls.Add(field, 3, 0); bar.Controls.Add(outside, 4, 0);
            field.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; Open(field.Text); Web.Focus(); } };
            Controls.Add(Web); Controls.Add(bar);
            Title = Tr.T("새 탭");
            Init(env);
        }

        [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
        static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, string l);
        void Cue() => SendMessage(field.Handle, 0x1501, (IntPtr)1, Tr.T("주소 또는 검색어"));  // EM_SETCUEBANNER: 빈 칸 안내 글
        public void Relabel() { foreach (var b in buttons) b.Relabel(); if (field.IsHandleCreated) Cue(); }
        public void Recolor() { bar.BackColor = Theme.Bar; field.BackColor = Theme.Bg; field.ForeColor = Theme.Fg; }
        public void FocusAddress() { field.Focus(); field.SelectAll(); }

        async void Init(CoreWebView2Environment env)
        {
            try { await Web.EnsureCoreWebView2Async(env); } catch { return; }
            var c = Web.CoreWebView2;
            if (c == null) return;  // 준비되는 사이 탭이 닫힘
            Hook?.Invoke(Web, Kind);
            c.NavigationStarting += (s, e) => loading = true;
            c.NavigationCompleted += (s, e) => loading = false;
            c.SourceChanged += (s, e) => field.Text = c.Source;
            c.DocumentTitleChanged += (s, e) => { if (!string.IsNullOrEmpty(c.DocumentTitle)) Title = c.DocumentTitle; };
            c.HistoryChanged += (s, e) => { back.ForeColor = c.CanGoBack ? Theme.Fg : Theme.Line; forward.ForeColor = c.CanGoForward ? Theme.Fg : Theme.Line; };
            c.NewWindowRequested += (s, e) => { e.Handled = true; OnNewTab?.Invoke(e.Uri); };  // 새 창으로 여는 링크는 새 탭으로
            if (Kind == "browser") { c.Settings.IsPasswordAutosaveEnabled = true; c.Settings.IsGeneralAutofillEnabled = true; }  // 진짜 브라우저처럼: 로그인 저장·자동 입력 (확인 창·내려받기·찾기·확대는 WebView2 기본)
            c.WebMessageReceived += (s, e) =>
            {
                var d = Json.Obj(e.WebMessageAsJson);
                var id = d.Get("__rise");
                if (id != "" && calls.TryRemove(id, out var t)) t.TrySetResult((d.Bool("ok"), d.Get("v")));
            };
            if (pending != null) c.Navigate(pending.ToString());
        }

        public override void Shown2() { if (!started) { started = true; Open("https://www.google.com"); } }

        public static string Url(string text)
        {
            var t = (text ?? "").Trim();
            if (t == "") return null;
            if (t.StartsWith("http://") || t.StartsWith("https://") || t.StartsWith("file://")) return t;
            if (t.Contains(".") && !t.Contains(" ")) return "https://" + t;
            return "https://www.google.com/search?q=" + Uri.EscapeDataString(t);
        }

        public void Open(string text)
        {
            started = true;
            var u = Url(text);
            if (u == null) return;
            if (Web.CoreWebView2 != null) Web.CoreWebView2.Navigate(u); else pending = new Uri(u);
        }

        // ---------- AI의 조작 (Mac 앱과 같은 동작: open·read·click·type·press·scroll·back·screenshot) ----------
        static readonly string Tools = File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "pagetools.js"));

        async Task<string> Js(string call, Dictionary<string, object> args = null)
        {
            for (int i = 0; i < 100 && Web.CoreWebView2 == null; i++) await Task.Delay(100);
            var id = Guid.NewGuid().ToString("N");
            var tcs = new TaskCompletionSource<(bool, string)>();
            calls[id] = tcs;
            var vars = string.Join("", (args ?? new Dictionary<string, object>()).Select(kv => $"const {kv.Key} = {Json.Str(kv.Value)};\n"));
            var script = "(async () => {\n" + Tools + "\n" + vars + call + "\n})().then(v => window.chrome.webview.postMessage({__rise:" + Json.Str(id)
                + ", ok:true, v:String(v)}), e => window.chrome.webview.postMessage({__rise:" + Json.Str(id) + ", ok:false, v:String(e && e.message || e)}));";
            await Web.CoreWebView2.ExecuteScriptAsync(script);
            var done = await Task.WhenAny(tcs.Task, Task.Delay(30000));
            calls.TryRemove(id, out _);
            if (done != tcs.Task) throw new Exception("페이지가 30초 동안 답하지 않았어요");
            var (ok, v) = tcs.Task.Result;
            if (!ok) throw new Exception(v);
            return v;
        }

        async Task Settle(double first = 0.4)
        {
            await Task.Delay((int)(first * 1000));
            for (double w = 0; loading && w < 15; w += 0.2) await Task.Delay(200);
            await Task.Delay(300);
        }

        string Here => $"지금: {Web.CoreWebView2?.DocumentTitle} ({(Web.Source?.ToString() ?? "빈 페이지")})";

        public async Task<(string, string)> Perform(Dictionary<string, object> a)
        {
            int id = a.Int("id", -1);
            switch (a.Get("action"))
            {
                case "open":
                    if (Url(a.Get("url")) == null) throw new Exception("url이 필요해요");
                    Open(a.Get("url")); await Settle(0.6);
                    return (await Js("return R.read()"), null);
                case "read": return (await Js("return R.read()"), null);
                case "click":
                    { var r = await Js("return await R.click(id)", new Dictionary<string, object> { ["id"] = id }); await Settle(0.8); return (r + "\n" + Here, null); }
                case "type":
                    {
                        bool submit = a.Bool("submit");
                        var r = await Js("return await R.type(id, text, submit)", new Dictionary<string, object> { ["id"] = id, ["text"] = a.Get("text"), ["submit"] = submit });
                        if (submit) await Settle(0.8);
                        return (r + "\n" + Here, null);
                    }
                case "press":
                    { var r = await Js("return await R.press(key)", new Dictionary<string, object> { ["key"] = a.Get("key", "Enter") }); await Settle(0.6); return (r + "\n" + Here, null); }
                case "scroll": return (await Js("return await R.scroll(dy)", new Dictionary<string, object> { ["dy"] = a.Int("dy", 600) }), null);
                case "back":
                    if (Web.CoreWebView2?.CanGoBack != true) throw new Exception("뒤로 갈 페이지가 없어요");
                    Web.CoreWebView2.GoBack(); await Settle();
                    return ("뒤로 갔어요. " + Here, null);
                case "screenshot": return ("화면을 찍었어요. " + Here, await Shot());
                default: throw new Exception("모르는 동작이에요");
            }
        }

        async Task<string> Shot()
        {
            using (var ms = new MemoryStream())
            {
                await Web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg, ms);
                ms.Position = 0;
                using (var img = Image.FromStream(ms)) return Imaging.Jpeg(img, 1280);
            }
        }
    }

    sealed class TermTab : PanelTab
    {
        public readonly WebView2 Web = new WebView2 { Dock = DockStyle.Fill };
        ConPty pty;
        short cols = 80, rows = 24;
        bool failed;  // 셸을 못 열었으면 키를 누를 때마다 다시 열지 않음 (화면 크기가 바뀌거나 새로 그려질 때만 다시)

        public readonly string Folder;

        public TermTab(CoreWebView2Environment env, int n, string folder = "")
        {
            Kind = "terminal";
            Folder = folder ?? "";
            Title = Folder != "" ? System.IO.Path.GetFileName(Folder.TrimEnd('/', '\\')) : Tr.T("터미널") + (n > 1 ? " " + n : "");
            Controls.Add(Web);
            Init(env);
        }

        async void Init(CoreWebView2Environment env)
        {
            try { await Web.EnsureCoreWebView2Async(env); } catch { return; }
            var c = Web.CoreWebView2;
            if (c == null) return;  // 준비되는 사이 탭이 닫힘
            Hook?.Invoke(Web, Kind);
            c.PermissionRequested += (s, e) => { if (e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead) e.State = CoreWebView2PermissionState.Allow; };  // 오른쪽 클릭 붙여넣기
            c.SetVirtualHostNameToFolderMapping("topg.app", AppDomain.CurrentDomain.BaseDirectory, CoreWebView2HostResourceAccessKind.Allow);
            c.WebMessageReceived += (s, e) =>
            {
                var d = Json.Obj(e.WebMessageAsJson);
                switch (d.Get("kind"))
                {
                    case "ready": case "resize":
                        cols = (short)d.Int("cols", 80); rows = (short)d.Int("rows", 24);
                        failed = false;
                        if (pty?.Running == true) pty.Resize(cols, rows); else Start();
                        break;
                    case "input":
                        if (pty?.Running != true) { if (!failed) Start(); return; }
                        pty.Write(d.Get("data"));
                        break;
                }
            };
            c.Navigate("https://topg.app/term/term.html");
        }

        void Start()
        {
            pty?.Dispose();
            pty = new ConPty();
            pty.Output += bytes => Write(Convert.ToBase64String(bytes));
            pty.Exited += () => Write(Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes("\r\n\u001b[2m" + Tr.T("[셸 종료됨. 아무 키나 누르면 새 셸 열기]") + "\u001b[0m\r\n")));
            try { pty.Start(cols, rows, Folder); }
            catch (Exception ex) { failed = true; Write(Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(ex.Message + "\r\n"))); }
        }

        void Write(string b64)
        {
            if (IsDisposed) return;
            try { BeginInvoke((Action)(() => Web.CoreWebView2?.ExecuteScriptAsync("termWrite('" + b64 + "')"))); } catch { }
        }

        public override void Shown2() { Web.Focus(); Web.CoreWebView2?.ExecuteScriptAsync("window.termFocus && termFocus()"); }
        public override void Close() { pty?.Dispose(); }
    }

    /// 패널: 탭 줄(+ 와 ×) 아래에 지금 탭
    sealed class PanelHost : UserControl
    {
        readonly FlowLayoutPanel strip = new FlowLayoutPanel { Dock = DockStyle.Fill, WrapContents = false, AutoScroll = false, Padding = new Padding(6, 0, 0, 0) };
        readonly Panel body = new Panel { Dock = DockStyle.Fill };
        readonly FlatBtn add, close;
        readonly CoreWebView2Environment env;
        public readonly List<PanelTab> Tabs = new List<PanelTab>();
        public PanelTab Current;
        int terms;
        public Action OnChanged, OnEmpty;
        public string Tab => Current?.Kind ?? "browser";

        public PanelHost(CoreWebView2Environment env, Action closePanel)
        {
            this.env = env;
            add = new FlatBtn("+", "새 탭", () =>
            {
                var m = new ContextMenuStrip();
                m.Items.Add(Tr.T("새 브라우저 탭"), null, (s, e) => NewTab("browser"));
                m.Items.Add(Tr.T("새 터미널"), null, (s, e) => NewTab("terminal"));
                m.Show(add, new Point(0, add.Height));
            });
            close = new FlatBtn("×", "패널 닫기", closePanel);
            var head = new Panel { Dock = DockStyle.Top, Height = Theme.Px(40) };
            close.Dock = DockStyle.Right;
            head.Controls.Add(strip); head.Controls.Add(close);
            add.Margin = new Padding(Theme.Px(2), Theme.Px(6), 0, 0);
            strip.Controls.Add(add);
            var line = new Panel { Dock = DockStyle.Top, Height = 1 };
            Controls.Add(body); Controls.Add(line); Controls.Add(head);
            line.Tag = "line";
            Recolor();
        }

        public void Recolor()
        {
            BackColor = Theme.Bar; body.BackColor = Theme.Bg;
            foreach (Control c in Controls) if ((c.Tag as string) == "line") c.BackColor = Theme.Line;
            foreach (var t in Tabs) { t.Head.BackColor = t == Current ? Theme.Sel : Theme.Bar; t.HeadText.ForeColor = Theme.Fg; t.HeadX.ForeColor = Theme.Mute; (t as BrowserTab)?.Recolor(); }
            add.ForeColor = close.ForeColor = Theme.Mute;
        }

        public void Relabel()
        {
            add.Relabel(); close.Relabel();
            foreach (var t in Tabs) (t as BrowserTab)?.Relabel();
        }

        /// AI의 브라우저 조작: 보고 있는 브라우저 탭, 없으면 마지막 브라우저 탭, 그것도 없으면 새로
        public BrowserTab Browser
        {
            get
            {
                var t = Current as BrowserTab ?? Tabs.OfType<BrowserTab>().LastOrDefault() ?? (BrowserTab)NewTab("browser");
                if (t != Current) Show(t);
                return t;
            }
        }

        /// 코딩 대화의 터미널: 그 프로젝트 폴더에서 연 터미널이 있으면 그것, 없으면 거기서 새로
        public void Terminal(string folder)
        {
            foreach (var x in Tabs) if (x is TermTab tt && tt.Folder == folder) { Show(x); return; }
            NewTab("terminal", null, folder);
        }

        public PanelTab NewTab(string kind, string load = null, string folder = "")
        {
            PanelTab t;
            if (kind == "terminal") t = new TermTab(env, ++terms, folder);
            else { var b = new BrowserTab(env, load != null ? new Uri(load) : null); b.OnNewTab = u => NewTab("browser", u); t = b; }
            t.Head.Click += (s, e) => Show(t); t.HeadText.Click += (s, e) => Show(t);
            t.HeadX.Click += (s, e) => CloseTab(t);
            strip.Controls.Add(t.Head);
            strip.Controls.SetChildIndex(add, strip.Controls.Count - 1);  // + 는 마지막 탭 바로 뒤
            body.Controls.Add(t);
            Tabs.Add(t);
            Show(t);
            return t;
        }

        public void Show(PanelTab t)
        {
            Current = t;
            foreach (var x in Tabs) x.Visible = x == t;
            Recolor();
            t.Shown2();
            OnChanged?.Invoke();
        }

        public void Select(string kind)
        {
            if (Current?.Kind == kind) { Show(Current); return; }
            var t = Tabs.LastOrDefault(x => x.Kind == kind);
            if (t != null) Show(t); else NewTab(kind);
        }

        void CloseTab(PanelTab t)
        {
            t.Close();
            strip.Controls.Remove(t.Head);
            body.Controls.Remove(t);
            Tabs.Remove(t);
            t.Dispose();
            if (Tabs.Count == 0) { Current = null; OnEmpty?.Invoke(); }
            else if (Current == t) Show(Tabs.Last());
        }

        public void Step(int d)
        {
            if (Current == null || Tabs.Count < 2) return;
            int i = Tabs.IndexOf(Current);
            Show(Tabs[(i + d + Tabs.Count) % Tabs.Count]);
        }

        public void StopAll() { foreach (var t in Tabs) t.Close(); }
    }
}
