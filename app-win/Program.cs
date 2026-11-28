// TOP G Windows 앱 시작: 한 번에 하나만 (두 번째로 켜면 열린 창을 앞으로), topg:// 주소(Slack 로그인)는 두뇌로 넘김
using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace TopG
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            Native.DpiAware();
            var link = args.FirstOrDefault(a => a.StartsWith("topg:", StringComparison.OrdinalIgnoreCase));
            if (link != null) Callback(link);
            using (var one = new Mutex(true, @"Local\TOPG.app", out bool first))
            using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\TOPG.show"))
            {
                if (!first) { show.Set(); return; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.ThreadException += (s, e) => Log(e.Exception);
                AppDomain.CurrentDomain.UnhandledException += (s, e) => Log(e.ExceptionObject as Exception);
                string ver = null;
                try { ver = CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch { }
                if (string.IsNullOrEmpty(ver))
                {   // Windows 10/11에는 보통 있음. 없으면 Microsoft 설치 페이지로
                    MessageBox.Show(Tr.T("TOP G를 열려면 Microsoft Edge WebView2 런타임이 필요해요. 설치 페이지를 열어요."), Tr.APP, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    Shell.Open("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
                    return;
                }
                Application.Run(new MainForm(show));
            }
        }

        /// topg://slack?code=…&state=… : Slack은 127.0.0.1 주소를 받지 않아서 앱 주소로 받고 두뇌의 로그인 마무리 주소로 그대로 넘김
        static void Callback(string link)
        {
            int q = link.IndexOf('?');
            if (q < 0) return;
            try { Brain.Http.GetAsync(Config.RiseURL + "/api/plugins/callback?" + link.Substring(q + 1)).Wait(15000); } catch { }
        }

        public static void Log(Exception ex)
        {
            if (ex == null) return;
            try
            {
                var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TOP G");
                Directory.CreateDirectory(dir);
                File.AppendAllText(Path.Combine(dir, "error.log"), $"{DateTime.Now:s} {ex}\n\n");
            }
            catch { }
        }
    }
}
