// 설정 › 단축키에 보이는 Windows 단축키가 모두 맞는 일을 하는지, 터미널·브라우저 패널에서는 그 화면 몫인지 확인
using System;
using TopG;

static class Program
{
    const int S = Keymap.Shift, C = Keymap.Ctrl, A = Keymap.Alt;
    static int bad;

    static void Is(string label, int key, string where, string want)
    {
        var got = Keymap.Action(key, where);
        bool ok = got == want;
        if (!ok) bad++;
        Console.WriteLine($"{(ok ? "OK " : "BAD")} {label,-26} [{where,-8}] → {got ?? "(그 화면 몫)"}{(ok ? "" : $"  (기대: {want ?? "(그 화면 몫)"})")}");
    }

    static int Main()
    {
        // 설정 › 단축키 목록 (Windows 표시) 그대로
        Is("Ctrl+B 목록", C | 'B', "main", "sidebar");
        Is("Ctrl+K 채팅 검색", C | 'K', "main", "search");
        Is("Ctrl+Shift+O 새 대화", C | S | 'O', "main", "newChat");
        Is("Ctrl+J 오른쪽 패널", C | 'J', "main", "panel");
        Is("Ctrl+Alt+↑ 이전 대화", C | A | 0x26, "main", "prevChat");
        Is("Ctrl+Alt+↓ 다음 대화", C | A | 0x28, "main", "nextChat");
        Is("Ctrl+Shift+Tab 이전 탭", C | S | 0x09, "main", "prevTab");
        Is("Ctrl+Tab 다음 탭", C | 0x09, "main", "nextTab");
        Is("Ctrl+= 확대", C | 0xBB, "main", "zoomIn");
        Is("Ctrl+Shift+= (+) 확대", C | S | 0xBB, "main", "zoomIn");
        Is("숫자판 Ctrl++ 확대", C | 0x6B, "main", "zoomIn");
        Is("Ctrl+- 축소", C | 0xBD, "main", "zoomOut");
        Is("Ctrl+0 실제 크기", C | '0', "main", "zoomReset");
        Is("Ctrl+, 설정", C | 0xBC, "main", "settings");
        // 머리 버튼 말풍선에 보이는 것
        Is("Ctrl+[ 뒤로", C | 0xDB, "main", "back");
        Is("Ctrl+] 앞으로", C | 0xDD, "main", "forward");
        Is("Alt+← 뒤로", A | 0x25, "main", "back");
        Is("Alt+→ 앞으로", A | 0x27, "main", "forward");
        // 앱 메뉴에 있던 것 (Mac 앱과 같게)
        Is("Ctrl+T 새 브라우저 탭", C | 'T', "main", "newBrowserTab");
        Is("Ctrl+Alt+O Obsidian", C | A | 'O', "main", "obsidian");
        Is("F5 새로고침", 0x74, "main", "reload");
        Is("Ctrl+R 새로고침", C | 'R', "main", "reload");
        // 입력 중에 쓰는 키는 건드리지 않음
        Is("Ctrl+C 복사", C | 'C', "main", null);
        Is("Ctrl+V 붙여넣기", C | 'V', "main", null);
        Is("Ctrl+A 전체 선택", C | 'A', "main", null);
        Is("Ctrl+Z 되돌리기", C | 'Z', "main", null);
        Is("Shift+Enter 줄 바꿈", S | 0x0D, "main", null);
        Is("Alt+Shift+← (선택)", A | S | 0x25, "main", null);
        Is("Ctrl+Alt+Space (음성: 전역)", C | A | 0x20, "main", null);
        // 패널의 브라우저: 패널 키와 주소창만, 나머지는 그 웹페이지 몫
        Is("Ctrl+J (브라우저)", C | 'J', "browser", "panel");
        Is("Ctrl+T (브라우저)", C | 'T', "browser", "newBrowserTab");
        Is("Ctrl+L 주소창 (브라우저)", C | 'L', "browser", "address");
        Is("Ctrl+Tab (브라우저)", C | 0x09, "browser", "nextTab");
        Is("Ctrl+B (브라우저)", C | 'B', "browser", null);
        Is("Alt+← (브라우저 자체 뒤로)", A | 0x25, "browser", null);
        Is("F5 (브라우저 자체 새로고침)", 0x74, "browser", null);
        Is("Ctrl+K (브라우저)", C | 'K', "browser", null);
        // 패널의 터미널: 탭 넘기기만, Ctrl 키는 셸 몫
        Is("Ctrl+Tab (터미널)", C | 0x09, "terminal", "nextTab");
        Is("Ctrl+Shift+Tab (터미널)", C | S | 0x09, "terminal", "prevTab");
        Is("Ctrl+C (터미널)", C | 'C', "terminal", null);
        Is("Ctrl+J (터미널)", C | 'J', "terminal", null);
        Is("Ctrl+R (터미널)", C | 'R', "terminal", null);
        Is("Ctrl+L (터미널)", C | 'L', "terminal", null);
        Console.WriteLine(bad == 0 ? "\n단축키 모두 맞음" : $"\n틀린 단축키 {bad}개");
        return bad == 0 ? 0 : 1;
    }
}
