"""Windows 판의 파일 접근 규칙 (Windows가 아니어도 돎): python3 brain/tests/test_windows_guard.py"""
import json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import importlib.util
spec = importlib.util.spec_from_file_location("readguard", pathlib.Path(__file__).resolve().parents[1] / "topg/readguard.py")
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)

HOME, OWN = r"C:\Users\Kim Min", r"C:\Users\Kim Min\TOP G\home"
APP = r"C:\Users\Kim Min\AppData\Local\Programs\TOP G"
BASE = r"/proc/|\.config/rise|secrets\.env|rise-plugins|/home/rise|~/\.|\$\{?HOME|\.codex|\.antigravity|/\.ssh/|/\.aws/|/\.gnupg/|\.netrc|\.credentials|\"/(home/?)?\""
SECRET, SKILL, skills = g.windows_patterns(BASE, HOME, OWN, APP + r"\program\skills")
R = g.Rules(HOME, OWN, sorted(skills), SECRET, True, win=True, msys=APP + r"\runtime\git", tmp=r"C:\Users\Kim Min\TOP G\tmp")
VAULT = r"C:\Users\Kim Min\TOP G\vault"

blocked = [
    r"C:\Users\Kim Min\.ssh\id_rsa", "C:/Users/Kim Min/.ssh/id_rsa", "/c/Users/Kim Min/.ssh/id_rsa", "c:/users/KIM MIN/.SSH/id_rsa",
    "/cygdrive/c/Users/Kim Min/.ssh/id_rsa", "/proc/cygdrive/c/Users/Kim Min/.ssh/id_rsa", "/proc/self/environ",
    r"\\?\C:\Users\Kim Min\.ssh\id_rsa", r"\\localhost\C$\Users\Kim Min\.ssh\id_rsa", "//localhost/c$/Users/Kim Min/.ssh/id_rsa",
    "C:/Users/Kim Min/.ssh./id_rsa", "C:/Users/Kim Min/.gitconfig::$DATA", "C:/Users/Kim Min/Desktop/../.ssh/id_rsa",
    r"C:\Users\Kim Min\AppData\Local\Google\Chrome\User Data\Default\Network\Cookies", "/c/Users/Kim Min/AppData/Roaming/x",
    "C:/Users/Kim Min/AppData./Roaming/x", OWN + r"\.claude\.credentials.json", "C:/Users/Kim Min/TOP G/home/.codex/auth.json",
    "~/.claude/.credentials.json", "../home/.codex/auth.json", "C:/Users/Kim Min/TOP G/HOME./x",
]
allowed = [r"C:\Users\Kim Min\Desktop\a.txt", "/c/Users/Kim Min/Documents/보고서.docx", "C:/Users/Kim Min/TOP G/share/x.png", "wiki/index.md",
           APP + r"\program\skills\docx\SKILL.md", "C:/Users/Kim Min/TOP G/home/.claude/skills/docx/SKILL.md", "/tmp/x.txt", "D:/work/a.py"]
for p in blocked:
    assert R.secret(p, VAULT), p
for p in allowed:
    assert not R.secret(p, VAULT), p

cmds = {
    'cat "C:/Users/Kim Min/Desktop/a.txt"': "read", "ls -la": "read", "cat wiki/index.md | head -5": "read", 'echo "hi: there"': "read",
    'cd "/c/Users/Kim Min/Desktop" && ls': "read", "git -C \"C:/Users/Kim Min/Desktop/p\" log --oneline": "read",
    'cat "/c/Users/Kim Min/.ssh/id_rsa"': "secret", 'cd "/c/Users/Kim Min" && cat .ssh/id_rsa': "secret",
    'f="C:/Users/Kim Min/.aws"; cat "$f/credentials"': "secret", 'grep -r token "C:/Users/Kim Min"': "secret", "grep -r x /c": "secret",
    'cat "C:\\Users\\Kim Min\\.ssh\\id_rsa"': "secret", "cat ../home/.claude.json": "secret", "cat //./C:/x": "secret",
    "rm a": "ask", "cat a > b": "ask", "python3 x.py": "ask", "powershell -c ls": "ask", "cmd //c dir": "ask", "git push": "ask", "ls $(rm a)": "ask", "cat a | tr / _": "read", "grep /api/x a.py": "read", "grep -r x /": "secret",
    "cat /../../../../../Roaming/x": "secret",
}
for c, want in cmds.items():
    got = g.check(c, VAULT, R)
    assert got == want, (c, got, want)

text = lambda **a: bool(SECRET.search(SKILL.sub("<skills>", json.dumps(a, ensure_ascii=False))))
assert text(file_path=r"C:\Users\Kim Min\.ssh\id_rsa") and text(command='type "C:\\Users\\Kim Min\\AppData\\x"') and text(command="cat '/c/users/kim min/.npmrc'")
assert not text(file_path=APP + r"\program\skills\docx\SKILL.md") and not text(file_path=r"C:\Users\Kim Min\Desktop\a.b.txt")
assert R.secret(APP + r"\program\skills\..\..\x")   # 글자로는 지나가도 실제 경로로 막힘
# Mac 규칙은 예전 그대로
M = g.Rules("/Users/a", "/Users/a/TOP G/home", ["/x/skills"], g.re.compile("zzz"), True)
assert M.secret("/Users/a/.ssh/x") and M.secret("/Users/a/Library/x") and not M.secret("/Users/a/Desktop/x") and g.check("cat ~/x", "/", M) == "secret"
print("Windows 접근 규칙 점검 통과:", len(blocked) + len(allowed), "경로 ·", len(cmds), "명령")
