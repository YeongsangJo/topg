"""NOCA의 손: 사용자의 이 Mac을 조작하는 NVIDIA의 프로그램 셋(화면·브라우저·터미널)을 켜고 끔.

NOCA가 원래 하는 대로 launchd에 맡기지 않고 두뇌가 직접 켬:
  권한   macOS는 화면 기록·손쉬운 사용을 "누가 켰는가"로 봄. TOP G가 켜면 TOP G에 준 허락이 그대로 통하고, 숨은 폴더의 프로그램을 사용자가 목록에서 찾아 켤 일이 없음
  문     그 프로그램들은 모든 네트워크에 문을 엶(0.0.0.0). loop.c 를 끼워 이 Mac 안에서만, 빈 포트로 엶. 그렇게 안 열렸으면 쓰지 않고 끔
  멈춤   일이 있을 때만 켜져 있고, 멈추면 바로 끝냄: 엔진 속 에이전트가 무엇을 하려 하든 손이 없음. 사용자에게 묻는 동안에는 얼려 둠(hold):
         NOCA가 자기에게 온 허락 카드를 스스로 누를 수 없게
터미널은 울타리 안에서 돎: 숨은 설정 폴더(~/.ssh 등)·~/Library·TOP G의 로그인과 대화를 못 보고, TOP G의 프로그램을 못 고치고, 두뇌와 다른 두 손에 말을 걸지 못함.
화면 조작에는 그런 울타리가 없음: 사용자가 화면에서 할 수 있는 것은 NOCA도 할 수 있음."""
import asyncio, base64, contextlib, hashlib, json, os, re, secrets, signal, socket, ssl, subprocess, threading, time, urllib.error, urllib.request
from pathlib import Path

HOST = Path(os.environ.get("HOST_HOME") or Path.home())   # 사용자의 진짜 홈
LIB = Path(__file__).parent / "loop.dylib"                # app/build.sh 가 loop.c 로 만듦
PORTS = {"computer": 8000, "browser": 8001, "terminal": 8002}   # NOCA가 부르는 번호. 엔진 안에서 아래 AT의 진짜 포트로 이어 줌
ON = {}      # 이름 → Popen
AT = {}      # 이름 → 이 Mac에서 연 포트
LOOK = [""]  # 화면을 보기만 하는 열쇠 (두뇌가 씀)
GRANT = [""] # NOCA에게 준 열쇠의 범위. 비면 모두 (시험에서만 좁힘)
CHROME = []  # Chrome에 더 줄 값 (시험에서만)
HELD = [False]             # 사용자에게 묻는 동안 얼려 둠
EYES = [False]             # 허락만 보려고 화면 프로그램 하나만 켬. NOCA의 열쇠를 주지 않아 아무도 움직이지 못함
TIMES = [0]                # off() 할 때마다 하나씩 늚: 켜는 도중에 끄라고 했으면 켜던 쪽이 알아채고 그만둠
GUARD = threading.Lock()   # ON 과 TIMES 는 두 스레드(켜기·끄기)가 같이 봄


def clean(note):
    """지난번에 두뇌가 갑자기 죽어 남은 손을 끝냄. note: 켤 때 적어 둔 파일."""
    with contextlib.suppress(OSError, ValueError):
        for pid, mark in json.loads(note.read_text()):
            cmd = subprocess.run(["ps", "-o", "command=", "-p", str(pid)], capture_output=True, text=True).stdout
            if mark in cmd:   # 번호가 다른 프로그램에 다시 쓰였으면 건드리지 않음
                with contextlib.suppress(OSError):
                    os.killpg(pid, signal.SIGTERM)
                    os.killpg(pid, signal.SIGCONT)
        note.unlink()


def fence(stage, root, own, brain, shut=()):
    """터미널의 울타리 (macOS sandbox). 허용이 기본이고, 비서의 도구가 못 보는 곳(agent.SECRET)을 여기서도 막음.
    TOP G 폴더와 앱에는 쓰지도 옮기지도 못함: 두뇌가 울타리 밖에서 그 안의 프로그램을 돌리고, 폴더 이름을 바꾸면 아래의 막은 자리가 어긋남.
    shut: 말을 걸지 못할 이 Mac의 포트 (다른 두 손과 Chrome)."""
    h, stage, root, own = (os.path.realpath(p) for p in (HOST, stage, root, own))
    q = lambda v: json.dumps(v, ensure_ascii=False)
    app = next((str(p) for p in Path(os.path.realpath(os.environ.get("RISE_PROG") or "/")).parents if p.suffix == ".app"), "")
    over = [str(p) for p in Path(own).parents if str(p).startswith(h + "/")]   # TOP G를 담은 폴더들 (이름을 바꾸거나 옮기지 못하게)
    ports = " ".join(f'(remote ip "localhost:{n}")' for n in (brain, *shut))
    return f"""(version 1)(allow default)
(deny file-read-data file-write* (regex #"^{re.escape(h)}/\\.[^/]+") (subpath {q(h + '/Library')}) (subpath {q(root)}) (subpath {q(own + '/home')}) (subpath {q(own + '/data')}))
(deny file-write* (subpath {q(own)}) {" ".join(f"(literal {q(p)})" for p in over)} {f"(subpath {q(app)})" if app else ""})
(allow file-write* (subpath {q(own + '/share')}) (subpath {q(own + '/trash')}))
(allow file-read-data (literal {q(h + '/.gitconfig')}) (literal {q(h + '/.CFUserTextEncoding')}) (literal {q(root + '/keys/hands-others')}) (subpath {q(stage)}))
(deny file-read-data (literal {q(stage + '/service-auth-token')}))
(allow file-write* (subpath {q(stage + '/logs')}))
(deny network-outbound {ports} (remote unix-socket (subpath {q(root)})))"""


def free():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def call(name, path, timeout=15):
    """손에게 묻기 (보기만). (상태 번호, 답)."""
    c = ssl.create_default_context(cafile=str(AT["ca"]))
    r = urllib.request.Request(f"https://localhost:{AT[name]}{path}", headers={"Authorization": f"Bearer {LOOK[0]}"})
    try:
        with urllib.request.urlopen(r, timeout=timeout, context=c) as x:
            return x.status, x.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except (OSError, ValueError):
        return 0, b""


def alive():
    return bool(ON) and all(p.poll() is None for p in ON.values())


def pids():
    """손의 프로세스 묶음 번호들 (앱이 "NOCA가 누른 것"과 사람이 누른 것을 가리고, 멈출 때 바로 끝냄)."""
    return [p.pid for p in list(ON.values()) if p.poll() is None]


def loose():
    """지금 이 Mac을 쓸 수 있는가 (켜져 있고, 얼려 두거나 보기만 하는 것이 아님)."""
    return alive() and not HELD[0] and not EYES[0]


def hold(on):
    """사용자에게 묻는 동안 세 손을 얼림 / 녹임. 터미널에서 돌던 것도 같이 멈춤."""
    with GUARD:
        HELD[0] = on and bool(ON)
        for n in PORTS:
            if n in ON and ON[n].poll() is None:
                with contextlib.suppress(OSError):
                    os.killpg(ON[n].pid, signal.SIGSTOP if on else signal.SIGCONT)


def _start(stage, root, own, brain, chrome, eyes=False):
    off()
    mine, some = TIMES[0], ["computer"] if eyes else list(PORTS)
    EYES[0] = eyes
    keys, logs, look = root / "keys", stage / "logs", secrets.token_hex(24)
    keys.mkdir(exist_ok=True), logs.mkdir(exist_ok=True)
    # NOCA의 열쇠에, 이번에만 쓰는 두뇌의 열쇠를 더함. 화면 프로그램에서는 보기만 됨 (범위를 적는 것은 화면 프로그램만 앎).
    # 지문(sha256)으로 적음: 터미널이 이 파일을 읽어도 다른 손의 열쇠는 알 수 없음
    raw = (stage / "service-auth-token").read_text().strip()
    own_key, mark = (k if k.startswith("sha256:") else "sha256:" + hashlib.sha256(k.encode()).hexdigest() for k in (raw, look))
    for name, text in (("computer", f"{'' if eyes else own_key + GRANT[0]}\n{mark}\tcomputer.observe.visual,computer.observe.semantic\n"), ("others", f"{own_key}\n{mark}\n")):
        with os.fdopen(os.open(keys / f"hands-{name}", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            f.write(text)
    LOOK[0] = look
    AT.update({n: free() for n in PORTS}, web=free(), ca=stage / "service-tls/ca.pem")
    env = {"HOME": str(HOST), "USER": os.environ.get("USER", ""), "LOGNAME": os.environ.get("USER", ""), "LANG": "en_US.UTF-8", "TMPDIR": os.environ.get("TMPDIR", "/tmp"),
           "TERMINAL_WORKING_DIRECTORY": str(HOST),   # 프로그램 자신은 cwd 에 logs/ 를 만들어서 설치 폴더에서 돎
           "PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin", "NOCA_SERVICE_TLS_CERT_FILE": str(stage / "service-tls/server-cert.pem"), "NOCA_SERVICE_TLS_KEY_FILE": str(stage / "service-tls/server-key.pem")}
    # 브라우저: 이 Mac의 Chrome을 NOCA만의 프로필로. NOCA에게 켜게 하면 Chrome의 안전장치를 끄고 띄우므로(--no-sandbox) 여기서 켜 두고 붙게 함.
    # 창은 NOCA가 쓸 때 처음 뜸 (--no-startup-window). 받은 파일은 다운로드 폴더로
    web = {"BROWSER_CDP_URL": f"http://127.0.0.1:{AT['web']}", "BROWSER_DISABLE_SECURITY": "false", "BROWSER_BYPASS_CSP": "false", "NOCA_BROWSER_ROOT": str(root / "browser"),
           "BROWSER_USER_DATA_DIR": str(root / "browser"), "BROWSER_DOWNLOADS_PATH": str(HOST / "Downloads")}

    def go(name, cmd, e=env):
        with GUARD, open(logs / f"topg-{name}.log", "wb") as log:
            if TIMES[0] != mine:
                raise RuntimeError("stopped while starting")
            ON[name] = subprocess.Popen(cmd, env=e, cwd=stage, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        if not eyes:
            go("chrome", [chrome, f"--user-data-dir={root / 'browser'}", f"--remote-debugging-port={AT['web']}", "--no-first-run", "--no-default-browser-check", "--use-mock-keychain",
                          "--disable-session-crashed-bubble", "--hide-crash-restore-bubble", "--no-startup-window",
                          f"--host-resolver-rules=MAP *:{brain} ~NOTFOUND", *CHROME])   # TOP G 자신의 주소는 못 엶 (어떻게 적든. 2026-12-24 확인)
        for n, p in ((n, PORTS[n]) for n in some):
            exe = stage / f"{n}_controller"
            wall = ["/usr/bin/sandbox-exec", "-p", fence(stage, root, own, brain, (AT["computer"], AT["browser"], AT["web"], 8080, 8090))] if n == "terminal" else []
            go(n, [*wall, "/usr/bin/env", f"DYLD_INSERT_LIBRARIES={LIB}", f"TOPG_BIND={p}:{AT[n]}", str(exe)], env | {"NOCA_SERVICE_AUTH_TOKEN_FILE": str(keys / ("hands-computer" if n == "computer" else "hands-others"))} | (web if n == "browser" else {}))
        go("awake", ["/usr/bin/caffeinate", "-d", "-i", "-w", str(ON["computer"].pid)])   # 일하는 동안 화면이 꺼지거나 잠기지 않게
        (root / "hands.json").write_text(json.dumps([[p.pid, {"chrome": str(root / "browser"), "awake": "caffeinate"}.get(n, f"{n}_controller")] for n, p in ON.items()]))
        end = time.monotonic() + 45
        while not all(call(n, "/health/live" if n == "computer" else "/health", 3)[0] == 200 for n in some):
            if time.monotonic() > end or not alive() or TIMES[0] != mine:
                raise RuntimeError("The programs that control this Mac did not start")
            time.sleep(0.3)
        seen = subprocess.run(["/usr/sbin/lsof", "-nP", "-a", "-iTCP", "-sTCP:LISTEN", "-g", ",".join(map(str, pids())), "-Fn"], capture_output=True, text=True).stdout
        at = {x[1:] for x in seen.splitlines() if x.startswith("n")}
        if out := [x for x in at if not x.startswith(("127.0.0.1:", "[::1]:"))]:
            raise RuntimeError(f"A control program listens on the network ({out[0]})")   # 다른 기기에 열린 채로는 쓰지 않음
        if not at >= {f"127.0.0.1:{AT[n]}" for n in some}:
            raise RuntimeError("Could not check who can reach the control programs")   # 확인하지 못했으면 열려 있는 것으로 봄
        if TIMES[0] != mine:
            raise RuntimeError("stopped while starting")
    except BaseException:
        off()
        raise


def need():
    """macOS의 허락 가운데 빠진 것: screen(화면 기록) · access(손쉬운 사용)."""
    see, ax = (json.loads(b or b"{}").get("data") or {} for _, b in (call("computer", "/screenshot/capabilities"), call("computer", "/accessibility/capabilities")))
    eyes = bool(see.get("capture_backends"))   # 화면이 안 보이면 프로그램은 마우스도 안 된다고 함: 그때는 손쉬운 사용만 따로 물은 답을 봄
    return [n for n, ok in (("screen", eyes), ("access", ax.get("semantic_observe") and (see.get("input_pointer_backends") or not eyes))) if not ok]


async def start(stage, root, own, brain, chrome, eyes=False):
    await asyncio.to_thread(_start, stage, root, own, brain, chrome, eyes)


def off():
    """손을 바로 거둠. 화면 프로그램은 끝나면서 누르고 있던 마우스 단추와 키를 놓음."""
    with GUARD:
        TIMES[0] += 1
        HELD[0] = EYES[0] = False
        ps = list(ON.values())
        ON.clear()
    for sig, wait in ((signal.SIGTERM, 4), (signal.SIGKILL, 2)):
        for p in ps:
            if p.poll() is None:
                with contextlib.suppress(OSError):
                    os.killpg(p.pid, sig)
                    os.killpg(p.pid, signal.SIGCONT)   # 얼려 둔 것은 녹아야 끝남
        end = time.monotonic() + wait
        for p in ps:
            with contextlib.suppress(subprocess.TimeoutExpired):
                p.wait(max(0.05, end - time.monotonic()))


def shot():
    """지금 화면 (줄인 JPEG, base64). 못 찍으면 ''."""
    if not alive():
        return ""
    code, b = call("computer", "/screenshot/?media_type=image/jpeg&model_width=1280")
    if code != 200:
        return ""

    def find(v):
        if isinstance(v, dict):
            if v.get("base64") or v.get("artifact_id"):
                return v
            v = list(v.values())
        return next((x for x in map(find, v) if x), None) if isinstance(v, list) else None
    img = find(json.loads(b)) or {}
    raw = img.get("base64") or base64.b64encode(call("computer", f"/artifacts/{img.get('artifact_id')}")[1]).decode()
    return raw if raw.startswith("/9j/") else ""
