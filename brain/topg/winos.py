"""Windows에서 Docker 없이 도는 판에만 필요한 것: 명령 이름 → 실행 파일, 파일 잠금, 로그인 터미널(ConPTY), 경로 모양.
Mac·Linux에서는 argv()가 받은 그대로 돌려주고 lock()은 fcntl을 씀 (예전과 같음)."""
import os, re, sys, time
from pathlib import Path

WIN = sys.platform == "win32"
RUNTIME = Path(sys.executable).resolve().parent.parent if WIN else None   # 앱 폴더\runtime (python\python.exe 의 위)
HERE = Path(__file__).resolve().parent


def argv(cmd):
    """Windows는 확장자 없는 sh 스크립트(bin/codex 등)를 바로 못 띄움: 이름을 실행 파일로 바꿈. 모르는 이름은 그대로."""
    if not WIN:
        return list(cmd)
    name, rest, py = cmd[0], list(cmd[1:]), sys.executable
    tools = Path(os.environ.get("RISE_HOME") or Path.home()) / "tools"
    head = {
        "python3": [py], "python": [py],
        "codex": [str(next((p for p in (tools / "codex/codex.exe", RUNTIME / "bin/codex.exe") if p.exists()), RUNTIME / "bin/codex.exe")), "-c", 'cli_auth_credentials_store="file"'],   # 로그인은 파일로 (앱 전용 홈 안)
        "claude": [str(tools / "claude.exe")], "agy": [str(tools / "agy.exe")],
        "git": [str(RUNTIME / "git/cmd/git.exe")],
        "markitdown": [py, "-m", "markitdown"],
        "agent-browser": [py, str(HERE / "vmrun.py"), "agent-browser"],
    }.get(name)
    return (head or [name]) + rest


def login_argv(cmd):
    """로그인 창에서 부를 명령: Claude Code·Antigravity는 없으면 먼저 받고(진행이 그 창에 보임) 이어서 로그인."""
    if WIN and cmd[0] in ("claude", "agy"):
        return [sys.executable, "-m", "topg.clis", "run", *cmd]
    return argv(cmd)


def lock(f, wait=True):
    """열린 파일 f 를 이 프로세스만 쓰게 잠금 (파일을 닫으면 풀림). wait=False 면 이미 잠겨 있을 때 BlockingIOError."""
    if not WIN:
        import fcntl
        return fcntl.flock(f, fcntl.LOCK_EX | (0 if wait else fcntl.LOCK_NB))
    import msvcrt
    while True:
        try:
            f.seek(0)
            return msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            if not wait:
                raise BlockingIOError from None
            time.sleep(0.1)


def slash(text, *bases):
    """프롬프트 속 이 컴퓨터의 경로를 C:/… 모양으로: 에이전트가 bash에 그대로 써도 \\ 가 사라지지 않게."""
    if WIN:
        for b in sorted({str(b) for b in bases}, key=len, reverse=True):
            text = text.replace(b, b.replace("\\", "/"))
    return text


def shown(p):
    """화면·저장 파일에 넣는 경로 글자. Windows는 C:/… (화면이 / 로 나눔)."""
    return Path(p).as_posix() if WIN else str(p)


def hidden(p):
    """Windows의 숨김 속성 (AppData, 옛 이름 바로가기 등)."""
    try:
        return WIN and bool(os.stat(p, follow_symlinks=False).st_file_attributes & 2)
    except OSError:
        return False


def from_docker(folder, home, desktop):
    """예전 Docker 판이 저장한 프로젝트 폴더(/host/…)를 이 컴퓨터의 경로로."""
    m = re.match(r"/host(?:/(.*))?$", folder or "")
    if not WIN or not m:
        return folder
    rel = m.group(1) or ""
    if rel == "Desktop" or rel.startswith("Desktop/"):
        return shown(Path(desktop) / rel[8:])
    return shown(Path(home) / rel)


class Terminal:
    """로그인 화면용 의사 콘솔(ConPTY). read()는 스레드에서 부름: 끝나면 빈 글."""
    def __init__(self, cmd, cols=100, rows=30):
        from winpty import PtyProcess
        self.p = PtyProcess.spawn(cmd, dimensions=(rows, cols), env={**os.environ, "TERM": "xterm-256color"})

    def read(self):
        try:
            return self.p.read(65536).encode("utf-8", "replace")
        except (EOFError, OSError):
            return b""

    def write(self, text):
        self.p.write(text)

    def resize(self, cols, rows):
        self.p.setwinsize(rows, cols)

    def close(self):
        import subprocess   # 로그인 프로그램은 받기 프로그램(python)의 자식일 수 있음: 가지까지 같이 끔
        if self.p.isalive():
            subprocess.run(["taskkill", "/PID", str(self.p.pid), "/T", "/F"], stdin=subprocess.DEVNULL, capture_output=True)
        try:
            self.p.close(force=True)
        except Exception:
            pass
