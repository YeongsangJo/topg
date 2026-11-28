// 화면 위에 뜨는 작은 창: 듣는 중 → 받아쓰는 중 → 받아쓴 말 → 말하는 중. 다른 앱(전체 화면 포함) 위에도 뜨고, 눌리지 않음
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace TopG
{
    sealed class Hud : Form
    {
        static readonly Font LabelFont = new Font("Segoe UI Semibold", 11f);
        readonly float[] levels = new float[30];
        string text = "";
        Font font = LabelFont;   // 긴 글은 자르지 않고 글자를 줄여서 한 줄에
        int token;

        public Hud()
        {
            FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual;
            Size = new Size(Theme.Px(420), Theme.Px(100)); BackColor = Color.FromArgb(30, 30, 32); Opacity = 0.94; DoubleBuffered = true;
            for (int i = 0; i < levels.Length; i++) levels[i] = 0.06f;
            using (var path = Round(new Rectangle(Point.Empty, Size), Theme.Px(24))) Region = new Region(path);
            CreateHandle();  // 다른 스레드에서 BeginInvoke 할 수 있게 (보이지는 않음)
        }

        protected override bool ShowWithoutActivation => true;
        protected override CreateParams CreateParams
        {
            get { var cp = base.CreateParams; cp.ExStyle |= 0x08 | 0x20 | 0x80 | 0x08000000; return cp; }  // 맨 위 · 클릭 통과 · 작업 표시줄에 안 보임 · 포커스 안 가져감
        }

        static GraphicsPath Round(Rectangle r, int radius)
        {
            var p = new GraphicsPath();
            int d = radius * 2;
            p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        public void Say(string t)
        {
            token++;
            text = t;
            if (font != LabelFont) font.Dispose();
            font = LabelFont;
            int room = Width - Theme.Px(40);
            for (float pt = LabelFont.SizeInPoints; pt > 7f && TextRenderer.MeasureText(text, font).Width > room; )
            {
                pt -= 0.5f;
                if (font != LabelFont) font.Dispose();
                font = new Font(LabelFont.FontFamily, pt, LabelFont.Style);
            }
            if (!Visible)
            {
                var wa = Screen.PrimaryScreen.WorkingArea;
                Location = new Point(wa.Left + (wa.Width - Width) / 2, wa.Top + Theme.Px(30));
                Show();
            }
            Invalidate();
        }

        public void HideAfter(double seconds = 0)
        {
            int t = token;
            if (seconds <= 0) { Hide(); return; }
            Task.Delay(TimeSpan.FromSeconds(seconds)).ContinueWith(_ => { try { BeginInvoke((Action)(() => { if (token == t) Hide(); })); } catch { } });
        }

        public void Push(float v)
        {
            Array.Copy(levels, 1, levels, 0, levels.Length - 1);
            levels[levels.Length - 1] = Math.Max(0.06f, Math.Min(1f, v));
            if (Visible) Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            float left = Theme.Px(30), top = Theme.Px(14), width = Width - 2 * left, height = Theme.Px(40);
            float w = width / levels.Length;
            using (var b = new SolidBrush(Color.FromArgb(235, 255, 255, 255)))
                for (int i = 0; i < levels.Length; i++)
                {
                    float h = Math.Max(Theme.Px(4), levels[i] * height);
                    var r = new RectangleF(left + i * w + w * 0.22f, top + (height - h) / 2, w * 0.56f, h);
                    using (var path = new GraphicsPath())
                    {
                        float rad = Math.Min(r.Width, r.Height);
                        path.AddArc(r.X, r.Y, rad, rad, 180, 180); path.AddArc(r.X, r.Bottom - rad, rad, rad, 0, 180); path.CloseFigure();
                        g.FillPath(b, path);
                    }
                }
            TextRenderer.DrawText(g, text, font, new Rectangle(Theme.Px(20), Theme.Px(62), Width - Theme.Px(40), Theme.Px(28)),
                Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
        }
    }
}
