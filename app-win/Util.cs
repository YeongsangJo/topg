// 설정 저장(%APPDATA%\TOP G\app.json), JSON, 두뇌 주소, 앱 글자 (한국어/영어)
using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Web.Script.Serialization;

namespace TopG
{
    static class Json
    {
        static readonly JavaScriptSerializer S = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        public static Dictionary<string, object> Obj(string s) { try { return S.Deserialize<Dictionary<string, object>>(s) ?? new Dictionary<string, object>(); } catch { return new Dictionary<string, object>(); } }
        public static object Any(string s) { try { return S.DeserializeObject(s); } catch { return null; } }
        public static string Str(object o) => S.Serialize(o);
        public static string Get(this Dictionary<string, object> d, string k, string dflt = "") => d != null && d.TryGetValue(k, out var v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : dflt;
        public static bool Bool(this Dictionary<string, object> d, string k) => d != null && d.TryGetValue(k, out var v) && v is bool b && b;
        public static int Int(this Dictionary<string, object> d, string k, int dflt) { var s = d.Get(k); return int.TryParse(s, out var n) ? n : (double.TryParse(s, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var f) ? (int)f : dflt); }
        public static Dictionary<string, object> Sub(this Dictionary<string, object> d, string k) => d != null && d.TryGetValue(k, out var v) ? v as Dictionary<string, object> ?? new Dictionary<string, object>() : new Dictionary<string, object>();
        public static List<string> List(this Dictionary<string, object> d, string k)
        {
            var r = new List<string>();
            if (d != null && d.TryGetValue(k, out var v) && v is System.Collections.IEnumerable e && !(v is string))
                foreach (var x in e) r.Add(Convert.ToString(x, System.Globalization.CultureInfo.InvariantCulture));
            return r;
        }
    }

    /// 앱 설정: 설치 프로그램이 riseURL·riseDir를 적고, 앱이 언어·테마·단축키·확대·패널 폭·창 위치를 기억
    static class Config
    {
        public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "TOP G");
        static readonly string FilePath = Path.Combine(Dir, "app.json");
        static Dictionary<string, object> data = Load();

        static Dictionary<string, object> Load()
        {
            try { return File.Exists(FilePath) ? Json.Obj(File.ReadAllText(FilePath, Encoding.UTF8)) : new Dictionary<string, object>(); }
            catch { return new Dictionary<string, object>(); }
        }

        static readonly object gate = new object(), fileGate = new object();  // 화면 스레드와 백그라운드 작업이 함께 읽고 씀
        public static string Get(string k, string dflt = "") { lock (gate) return data.Get(k, dflt); }
        public static double Num(string k, double dflt) => double.TryParse(Get(k), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v) ? v : dflt;
        public static void Set(string k, object v)
        {
            string text;
            lock (gate) { data[k] = v; text = Json.Str(data); }
            lock (fileGate) try { Directory.CreateDirectory(Dir); File.WriteAllText(FilePath, text, new UTF8Encoding(false)); } catch { }
        }

        public static string RiseURL => Get("riseURL", "http://127.0.0.1:8765").TrimEnd('/');
        public static string RiseDir => Get("riseDir", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "TOP G"));
        public static string Lang => Get("lang", "en");   // 기본은 영어 (화면에서 바꾸면 그걸 따름)
    }

    static class Brain
    {
        public static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
        public static void Post(string path, object body)
        {
            try { Http.PostAsync(Config.RiseURL + "/" + path, new StringContent(Json.Str(body), Encoding.UTF8, "application/json")); } catch { }
        }
        public static string GetText(string path) { try { return Http.GetStringAsync(Config.RiseURL + "/" + path).Result; } catch { return null; } }
    }

    /// 앱 자체 글자 (화면 글자는 두뇌의 index.html이 바꿈). 'RISE'는 보이는 이름(TOP G)으로
    static class Tr
    {
        public const string APP = "TOP G";
        static readonly Dictionary<string, string> En = new Dictionary<string, string> {
            ["뒤로"] = "Back", ["앞으로"] = "Forward", ["새로고침"] = "Reload", ["기본 브라우저에서 열기"] = "Open in default browser",
            ["주소 또는 검색어"] = "Address or search", ["패널 닫기"] = "Close panel", ["새 탭"] = "New tab", ["탭 닫기"] = "Close tab",
            ["새 브라우저 탭"] = "New browser tab", ["새 터미널"] = "New terminal", ["터미널"] = "Terminal", ["브라우저"] = "Browser",
            ["RISE를 깨우는 중…"] = "Waking RISE…", ["Docker를 켜는 중…"] = "Starting Docker…", ["Docker 열기"] = "Open Docker",
            ["Docker가 설치되어 있지 않음"] = "Docker isn't installed", ["설치"] = "Install", ["Docker가 켜지지 않음"] = "Docker won't start",
            ["다시 시작"] = "Restart PC", ["지금 컴퓨터를 다시 시작할까요?"] = "Restart this PC now?", ["두뇌를 켜는 중… (처음엔 몇 분 걸림)"] = "Starting the brain… (a few minutes the first time)",
            ["두뇌 켜기 실패. 다시 시도하는 중…"] = "Couldn't start the brain. Trying again…",
            ["듣는 중… 다시 누르거나 Enter로 보내기 · esc 취소"] = "Listening… press again or Enter to send · esc to cancel",
            ["내려받기가 중간에 끊김"] = "Download was cut off", ["엔진이 멈춤"] = "Engine crashed", ["셸 열기 실패"] = "Couldn't start the shell",
            ["Microsoft Visual C++ 재배포 패키지가 필요함. TOP G Setup을 한 번 더 실행하세요"] = "Needs the Microsoft Visual C++ Redistributable. Run TOP G Setup once more",
            ["음성 엔진 파일이 손상됨. %LOCALAPPDATA%\\TOP G\\whisper 폴더를 지우고 다시 누르세요"] = "Voice engine files are damaged. Delete the %LOCALAPPDATA%\\TOP G\\whisper folder and press again",
            ["이 Windows에서는 터미널을 열 수 없음 (Windows 10 1809 이상 필요)"] = "This Windows can't open a terminal (needs Windows 10 1809 or later)",
            ["받아쓰는 중…"] = "Transcribing…", ["받아쓰기 실패"] = "Couldn't transcribe",
            ["음성 준비 중…"] = "Getting voice ready…", ["(처음 한 번, 약 600MB)"] = "(first time, about 600MB)",
            ["음성 엔진 내려받기 실패. 인터넷을 확인하고 다시 누르세요"] = "Couldn't get the voice engine. Check the internet and try again",
            ["마이크 열기 실패. Windows 설정 › 개인 정보 › 마이크에서 데스크톱 앱 접근을 켜세요"] = "Couldn't open the microphone. Turn on desktop app access in Windows Settings › Privacy › Microphone",
            ["열기"] = "Open", ["끝내기"] = "Quit",
            ["[셸 종료됨. 아무 키나 누르면 새 셸 열기]"] = "[Shell exited. Press any key to start a new one]",
            ["TOP G를 열려면 Microsoft Edge WebView2 런타임이 필요해요. 설치 페이지를 열어요."] = "TOP G needs the Microsoft Edge WebView2 Runtime. Opening the download page.",
            ["음성 단축키를 다른 프로그램이 쓰고 있어요. 설정 › 음성에서 다른 키를 고르세요."] = "Another program is using the voice shortcut. Pick a different one in Settings › Voice.",
            ["화면 열기 실패"] = "Couldn't open the window", ["승인 요청"] = "Approval needed",
            ["TOP G 삭제됨"] = "TOP G deleted", ["휴지통으로 옮김"] = "Moved to the Recycle Bin", ["지우지 못함: "] = "Couldn't delete: ", ["옮기는 중"] = "Moving",
            ["옮기지 못함: "] = "Couldn't move: ", ["같은 이름의 폴더가 이미 있음"] = "A folder with that name already exists",
            ["이 폴더는 고를 수 없음"] = "This folder can't be used", ["여기에 쓸 수 없음"] = "Can't write here",
        };
        public static string T(string s) => (Config.Lang == "en" && En.TryGetValue(s, out var e) ? e : s).Replace("RISE", APP);
    }
}
