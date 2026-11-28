// 단축키 표: Mac 앱 메뉴의 ⌘ 키를 Windows의 Ctrl로. 키 값은 Windows 가상 키 코드 + Shift·Ctrl·Alt 비트 (WinForms Keys와 같은 값)
// Windows 없이도 검사할 수 있게 화면 코드와 떼어 둠: app-win/test 에서 dotnet run
namespace TopG
{
    static class Keymap
    {
        public const int Shift = 0x10000, Ctrl = 0x20000, Alt = 0x40000;

        /// 누른 키 → 할 일 이름 (없으면 null: 그 화면이 그대로 받음).
        /// where: main(대화 화면) · browser(패널의 브라우저: 나머지 키는 그 웹페이지 몫) · terminal(패널의 터미널: Ctrl 키는 셸 몫)
        public static string Action(int k, string where)
        {
            int key = k & 0xFFFF;
            bool ctrl = (k & Ctrl) != 0, shift = (k & Shift) != 0, alt = (k & Alt) != 0, onlyCtrl = ctrl && !shift && !alt;
            if (ctrl && !alt && key == 0x09) return shift ? "prevTab" : "nextTab";                 // Ctrl+Tab · Ctrl+Shift+Tab
            if (where == "terminal") return null;
            if (onlyCtrl && key == 'J') return "panel";                                             // 오른쪽 패널 열고 닫기
            if (onlyCtrl && key == 'T') return "newBrowserTab";
            if (where == "browser") return onlyCtrl && key == 'L' ? "address" : null;
            if (onlyCtrl && key == 0xBC) return "settings";                                         // Ctrl+,
            if (onlyCtrl && key == 0xDB || alt && !ctrl && !shift && key == 0x25) return "back";    // Ctrl+[ · Alt+←
            if (onlyCtrl && key == 0xDD || alt && !ctrl && !shift && key == 0x27) return "forward"; // Ctrl+] · Alt+→
            if (onlyCtrl && key == 'B') return "sidebar";
            if (onlyCtrl && key == 'K') return "search";
            if (ctrl && shift && !alt && key == 'O') return "newChat";
            if (ctrl && alt && !shift && key == 0x26) return "prevChat";                            // Ctrl+Alt+↑
            if (ctrl && alt && !shift && key == 0x28) return "nextChat";                            // Ctrl+Alt+↓
            if (ctrl && alt && !shift && key == 'O') return "obsidian";
            if (ctrl && !alt && (key == 0xBB || key == 0x6B)) return "zoomIn";                      // Ctrl+= (Ctrl++)·숫자판 +
            if (ctrl && !alt && (key == 0xBD || key == 0x6D)) return "zoomOut";                     // Ctrl+- ·숫자판 -
            if (onlyCtrl && (key == '0' || key == 0x60)) return "zoomReset";                        // Ctrl+0
            if (key == 0x74 && !ctrl && !alt || onlyCtrl && key == 'R') return "reload";            // F5 · Ctrl+R
            return null;
        }
    }
}
