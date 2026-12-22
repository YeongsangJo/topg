"""Mac 가상 머신 조작 (Mac 전용, 선택 기능): 이 Mac에서 lume로 띄운 macOS 가상 머신을 VNC로 보고 조작.
가상 머신을 띄운 쪽(Mac 앱이나 macvm/start.sh)이 POST /api/vm/mac 로 포트와 화면 비밀번호를 알려 주면 그때부터 쓸 수 있음.
VNC 클라이언트는 vncdotool (lume가 쓰는 것과 같음: 다른 클라이언트는 Apple의 VNC 서버를 죽이는 것을 확인)."""
import io, json, os, socket, threading, time
from pathlib import Path

STORE = Path.home() / ".rise-macvm.json"   # {port, pw}: 두뇌를 다시 켜도 이어 쓰게
HOST = "127.0.0.1" if os.environ.get("RISE_NATIVE") == "1" else "host.docker.internal"   # Docker 없는 판은 같은 컴퓨터
W, H = 1280, 800                            # 모델이 쓰는 좌표. 실제 화면은 더 촘촘해서(레티나) 비율로 바꿔 보냄
LOCK = threading.Lock()
KEYS = {"return": "enter", "enter": "enter", "escape": "esc", "esc": "esc", "backspace": "bsp", "delete": "del", "tab": "tab",
        "space": "space", "cmd": "alt", "command": "alt", "super": "alt", "meta": "alt", "alt": "lmeta", "option": "lmeta",   # 이 VNC 서버에서는 Alt 키심이 Command (확인함). Option은 Meta로 보냄 (미확인)
        "ctrl": "ctrl", "control": "ctrl", "shift": "shift", "left": "left", "right": "right", "up": "up", "down": "down",
        "page_up": "pgup", "pageup": "pgup", "page_down": "pgdn", "pagedown": "pgdn", "home": "home", "end": "end"}


def conf():
    try:
        return json.loads(STORE.read_text())
    except (OSError, ValueError):
        return {}


def register(port, password):
    with os.fdopen(os.open(STORE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:   # 처음부터 나만 읽게
        f.write(json.dumps({"port": int(port), "pw": str(password)}))
    os.chmod(STORE, 0o600)


def forget():
    STORE.unlink(missing_ok=True)


def up():
    """가상 머신이 켜져 있나 (쓸 때 확인)."""
    c = conf()
    if not c:
        return False
    try:
        socket.create_connection((HOST, c["port"]), 0.5).close()
        return True
    except OSError:
        return False


SIZE = [None]   # 실제 화면 크기 (픽셀). 좌표 비율 계산용


def _connect():
    from vncdotool import api
    c = conf()
    if not c:
        raise RuntimeError("the Mac virtual machine is not running")
    cl = api.connect(f"{HOST}::{c['port']}", password=c["pw"])
    cl.timeout = 20
    return cl


def _capture():
    """화면 한 장. 늘 새 연결에서 한 번만 받음 (같은 연결에서 화면을 두 번째로 달라고 하면 이 서버가 답을 안 줄 때가 있음)."""
    cl = _connect()
    try:
        cl.refreshScreen()
        img = cl.screen.convert("RGB")
    finally:
        cl.disconnect()
    SIZE[0] = img.size
    return img


def act(a):
    """computer 도구의 한 동작을 Mac 가상 머신에서 하고, 그 뒤의 화면(PNG, 1280x800)을 돌려줌."""
    from PIL import Image
    with LOCK:
        kind = a.get("action")
        if kind != "screenshot":
            if not SIZE[0]:
                _capture()
            sx, sy = SIZE[0][0] / W, SIZE[0][1] / H
            at = lambda kx, ky: (int(int(a[kx]) * sx), int(int(a[ky]) * sy))
            if kind == "type" and not str(a.get("text", "")).isascii():
                raise ValueError("typing on the Mac takes ASCII only; for other text use the Linux computer")
            if kind not in ("click", "double_click", "right_click", "move", "drag", "type", "key", "scroll"):
                raise ValueError("not available on the Mac: use the keyboard and mouse there (for example key cmd+space, type the app name, key Return)")
            cl = _connect()
            try:
                if kind in ("click", "double_click", "right_click", "move"):
                    cl.mouseMove(*at("x", "y"))
                    time.sleep(0.15)
                    if kind == "right_click":
                        cl.mousePress(3)
                    elif kind != "move":
                        cl.mousePress(1)
                        if kind == "double_click":
                            time.sleep(0.08)
                            cl.mousePress(1)
                elif kind == "drag":
                    cl.mouseMove(*at("x", "y"))
                    cl.mouseDown(1)
                    cl.mouseDrag(*at("x2", "y2"), step=24)
                    cl.mouseUp(1)
                elif kind == "type":
                    for ch in str(a.get("text", "")):
                        cl.keyPress("enter" if ch == "\n" else "tab" if ch == "\t" else "space" if ch == " " else ch)
                        time.sleep(0.02)
                elif kind == "key":
                    keys = [KEYS.get(k.lower(), k if len(k) == 1 else k.lower()) for k in str(a.get("key", "")).replace("+", " ").split()]
                    for k in keys:
                        cl.keyDown(k)
                        time.sleep(0.03)
                    for k in reversed(keys):
                        cl.keyUp(k)
                else:
                    dy = int(a.get("dy", 0))
                    for _ in range(min(abs(dy), 50)):
                        cl.mousePress(5 if dy > 0 else 4)
                time.sleep(0.25)  # 보낸 것이 나간 뒤에 끊음
            finally:
                cl.disconnect()
            time.sleep(0.8)
        out = io.BytesIO()
        _capture().resize((W, H), Image.LANCZOS).save(out, "PNG")
        return out.getvalue()


# 새로 설치한 macOS(26.6.2, 1280x800)의 로그인 뒤 첫 설정 화면을 넘기는 순서 (macvm/start.sh 가 처음 한 번 부름).
# 업데이트 → Apple 계정 건너뛰기(다른 로그인 방법 → 나중에 → 건너뛰기) → 분석(보내지 않음, 기본값 그대로) → FileVault 나중에 → 시작.
# 첫 설정 화면은 가운데 흰 카드: 그 카드가 사라지면 끝 (macOS 자동 설치는 start.sh 가 뒤에서 끔)
FIRST_RUN = [(1035, 728, 3), (272, 728, 1), (300, 729, 2), (713, 529, 4), (1035, 728, 6), (855, 728, 2), (713, 479, 6), (640, 652, 6)]


def setup_card():
    """첫 설정 카드(또는 그 위의 안내 창)가 떠 있나: 화면 위쪽 가운데가 흰색·회색이면 카드, 바탕화면이면 하늘색."""
    img = _capture()
    w, h = img.size
    r, g, b = img.getpixel((int(640 * w / W), int(45 * h / H)))[:3]
    return min(r, g, b) > 170 and max(r, g, b) - min(r, g, b) < 12


def first_run():
    """첫 설정 화면이 떠 있으면 순서대로 눌러 넘김. 끝나고 바탕화면이면 True."""
    if not setup_card():
        return True
    for x, y, wait in FIRST_RUN:
        act({"action": "click", "x": x, "y": y})
        time.sleep(wait)
    return not setup_card()
