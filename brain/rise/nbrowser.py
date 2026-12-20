"""Docker 없는 판의 웹 브라우저 (Mac·Windows). 에이전트 컴퓨터(리눅스 화면)가 없으니, 이 컴퓨터에 있는 Chrome을 전용 프로필로 따로 띄움:
사용자가 평소 쓰는 Chrome의 창·로그인·기록과 섞이지 않음. Chrome이 없으면 Edge·Brave·Chromium, 그것도 없으면 Chrome for Testing을 한 번 내려받음.
  - 에이전트가 쓸 때: 창 없이 뜸. agent-browser 가 이 컴퓨터 안에서만 열리는 조작 포트로 붙음 (vmrun.py)
  - 사이트 로그인(X·Reddit 등) 때: 창이 보이게 떠서 사용자가 직접 로그인. 로그인이 확인되면 창을 닫음 → 다음부터는 창 없이
  - 연결됐는지는 쿠키 이름만 봄 (값은 읽지 않음). 표는 desktop/logins.py 와 같음
프로필은 앱 전용 홈 안(~/<앱>/home/.browser)이라 에이전트의 파일 도구로는 읽지 못함 (agent.SECRET)."""
import json, os, re, shutil, signal, socket, sqlite3, subprocess, sys, tempfile, time, urllib.parse, urllib.request
from pathlib import Path

from rise import winos

WIN = winos.WIN
OK = os.environ.get("RISE_NATIVE") == "1" and sys.platform in ("darwin", "win32")
HOME = Path(os.environ.get("HOME") or Path.home())
PROFILE = HOME / ".browser"
PENDING = HOME / ".browser-pending"    # 사용자가 로그인하려고 창을 띄운 사이트들 (한 줄에 하나)
PORT = int(os.environ.get("RISE_BROWSER_PORT") or int(os.environ.get("RISE_BRAIN_PORT") or os.environ.get("RISE_PORT") or 8765) + 1000)
SOCK = os.path.join(tempfile.gettempdir(), f"rise-ab-{PORT}") if WIN else f"/tmp/rise-ab-{os.getuid()}-{PORT}"   # agent-browser 의 소켓 폴더 (경로가 103바이트를 넘으면 안 돼서 짧은 곳에)
TABS = Path(SOCK, "tabs")              # 대화마다 자기 탭을 열었다는 표시 (vmrun.py). 브라우저를 새로 띄우면 비움
SITES = {  # 사이트: (쿠키가 붙는 주소 끝, 로그인하면 생기는 쿠키 이름)
    "x": ("x.com", "auth_token"), "reddit": ("reddit.com", "reddit_session"), "linkedin": ("linkedin.com", "li_at"),
    "instagram": ("instagram.com", "sessionid"), "facebook": ("facebook.com", "c_user"),
}
APPS = ("Google Chrome.app/Contents/MacOS/Google Chrome", "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "Brave Browser.app/Contents/MacOS/Brave Browser", "Chromium.app/Contents/MacOS/Chromium")


def find():
    """쓸 브라우저의 실행 파일. 없으면 ''."""
    real = Path(os.environ.get("HOST_HOME") or HOME)
    if WIN:
        for rel in (r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe", r"BraveSoftware\Brave-Browser\Application\brave.exe"):
            for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"), str(real / "AppData/Local")):
                if base and os.path.isfile(os.path.join(base, rel)):
                    return os.path.join(base, rel)
        got = sorted((HOME / ".agent-browser").glob("browsers/**/chrome.exe"), reverse=True)
        return str(got[0]) if got else ""
    for rel in APPS:
        for base in (Path("/Applications"), real / "Applications"):
            if os.access(base / rel, os.X_OK):
                return str(base / rel)
    got = sorted((HOME / ".agent-browser").glob("browsers/**/Contents/MacOS/Google Chrome for Testing"), reverse=True)
    return str(got[0]) if got else ""


def install():
    """브라우저가 하나도 없는 Mac: agent-browser 가 Chrome for Testing 을 앱 전용 홈에 내려받음 (한 번, 약 170MB)."""
    tool = shutil.which("agent-browser-bin")
    if tool:
        subprocess.run([tool, "install"], stdin=subprocess.DEVNULL, capture_output=True, timeout=900,
                       env=os.environ | {"AGENT_BROWSER_NO_VERSION_CHECK": "1"})
    return find()


def up():
    try:
        socket.create_connection(("127.0.0.1", PORT), 1).close()
        return True
    except OSError:
        return False


def proc():
    """떠 있는 전용 브라우저의 (pid, 명령줄). 없으면 None. 프로필 경로로 찾으므로 사용자의 Chrome은 걸리지 않음."""
    mark = f"--user-data-dir={PROFILE}"
    if WIN:
        import psutil
        for p in psutil.process_iter(["pid", "name", "cmdline"]):
            args = p.info["cmdline"] or []
            if mark in args and not any(a.startswith("--type=") for a in args):
                return p.info["pid"], " ".join(args)
        return None
    out = subprocess.run(["ps", "-axww", "-o", "pid=,command="], capture_output=True, text=True).stdout
    for line in out.splitlines():
        pid, _, cmd = line.strip().partition(" ")
        if mark in cmd and "--type=" not in cmd and pid.isdigit():
            return int(pid), cmd
    return None


def cdp(method):
    """전용 브라우저에 조작 명령 하나 (Windows: 정상 종료, 쿠키 이름 보기)."""
    from websockets.sync.client import connect
    with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version", timeout=3) as r:
        url = json.load(r)["webSocketDebuggerUrl"]
    with connect(url, open_timeout=3, close_timeout=1, max_size=None) as ws:
        ws.send(json.dumps({"id": 1, "method": method}))
        while True:
            m = json.loads(ws.recv(timeout=5))
            if m.get("id") == 1:
                return m.get("result") or {}


def win_stop():
    if not proc():
        return
    try:
        cdp("Browser.close")   # 정상 종료: 쿠키를 디스크에 쓰고 꺼짐
    except Exception:
        pass
    for _ in range(50):
        if not proc():
            return
        time.sleep(0.1)
    if p := proc():
        subprocess.run(["taskkill", "/PID", str(p[0]), "/T", "/F"], stdin=subprocess.DEVNULL, capture_output=True)


def stop():
    """전용 브라우저를 닫음 (정상 종료: 쿠키를 디스크에 쓰고 꺼짐)."""
    if WIN:
        return win_stop()
    for sig in (signal.SIGTERM, signal.SIGKILL):
        p = proc()
        if not p:
            return
        try:
            os.kill(p[0], sig)
        except OSError:
            return
        for _ in range(50):
            if not proc():
                return
            time.sleep(0.1)


def _agent(exe):
    """창 없이 뜬 Chrome은 자기를 HeadlessChrome이라고 밝혀 사이트가 막음: 같은 판의 보통 Chrome 이름으로."""
    if WIN:   # chrome.exe 는 --version 을 찍지 않고 창을 엶: 옆에 있는 판 번호 폴더를 봄
        v = max((d.name for d in Path(exe).parent.iterdir() if re.fullmatch(r"\d+(\.\d+){3}", d.name)), key=lambda n: [int(x) for x in n.split(".")], default="140")
        return f"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v.split('.')[0]}.0.0.0 Safari/537.36"
    try:
        v = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        v = ""
    major = (re.search(r"(\d+)\.\d+\.\d+", v) or [0, "140"])[1]
    return f"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{major}.0.0.0 Safari/537.36"


def launch(headed=False, url=""):
    exe = find() or install()
    if not exe:
        raise RuntimeError("Chrome이 필요해요")
    PROFILE.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(TABS, ignore_errors=True)
    # --use-mock-keychain: 키체인 허용 창이 뜨지 않음 (쿠키는 이 Mac 계정만 읽는 전용 홈 안에 있음)
    flags = [f"--user-data-dir={PROFILE}", f"--remote-debugging-port={PORT}", "--no-first-run", "--no-default-browser-check",
             "--use-mock-keychain", "--disable-session-crashed-bubble", "--hide-crash-restore-bubble"]
    if headed and WIN:
        cmd = [exe, *flags, url or "about:blank"]
    elif headed:  # 보통 앱처럼 열어야 창이 앞에 나옴
        cmd = ["/usr/bin/open", "-n", "-a", str(Path(exe).parents[2]), "--args", *flags, url or "about:blank"]
    else:
        cmd = [exe, *flags, "--headless=new", "--window-size=1440,900", f"--user-agent={_agent(exe)}", url or "about:blank"]
    subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(80):
        if up():
            return
        time.sleep(0.25)
    raise RuntimeError("브라우저가 켜지지 않아요")


def ensure(headed=False, url=""):
    """전용 브라우저가 떠 있게 함. headed=True 면 창이 보이게 (창 없이 떠 있었으면 닫고 다시), url 이 있으면 그 주소를 새 탭으로."""
    HOME.mkdir(parents=True, exist_ok=True)
    with open(HOME / ".browser.lock", "w") as lock:   # 두 대화가 동시에 띄우지 않게
        winos.lock(lock)
        p = proc()
        if p and up():
            if headed and "--headless" in p[1]:
                stop()
                return launch(True, url)
            if url and headed and WIN:   # 떠 있는 창에 새 탭으로 열리고 앞으로 나옴
                subprocess.Popen([find(), f"--user-data-dir={PROFILE}", url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            elif url:
                req = urllib.request.Request(f"http://127.0.0.1:{PORT}/json/new?{urllib.parse.quote(url, safe=':/?&=%#')}", method="PUT")
                urllib.request.urlopen(req, timeout=5).close()
                if headed:
                    subprocess.run(["/usr/bin/open", "-a", str(Path(find() or "/").parents[2])], capture_output=True)   # 창을 앞으로
            return
        if p:
            stop()   # 떠 있는데 조작 포트가 안 열림: 다시 띄움
        launch(headed, url)


def _rows(sql, args=()):
    db = next((d for d in (PROFILE / "Default" / "Cookies", PROFILE / "Default" / "Network" / "Cookies") if d.is_file()), None)
    if not db:
        return []
    with tempfile.TemporaryDirectory() as d:   # 브라우저가 쓰는 중이어도 읽히게 사본으로
        try:
            shutil.copy(db, Path(d, "c"))
        except OSError:
            return []
        con = sqlite3.connect(Path(d, "c"))
        try:
            return con.execute(sql, args).fetchall()
        except sqlite3.Error:
            return []
        finally:
            con.close()


def want(name):
    """사용자가 이 사이트에 로그인하려고 창을 띄움: 로그인이 확인되면 창을 닫으려고 적어 둠."""
    names = set(PENDING.read_text().split()) if PENDING.is_file() else set()
    PENDING.write_text("\n".join(sorted(names | {name})))


def logins():
    """{"x": True, "reddit": False, ...}. 로그인하려던 사이트가 다 연결됐으면 보이던 창을 닫음."""
    if WIN and up():   # 켜진 Chrome은 쿠키 파일을 잠가 둠: 브라우저에 물어 이름만 봄
        try:
            have = [(c["name"], c["domain"].lstrip(".")) for c in cdp("Storage.getCookies").get("cookies", [])]
        except Exception:
            have = []
        return _settle({n: any(k == cookie and (d == host or d.endswith("." + host)) for k, d in have) for n, (host, cookie) in SITES.items()})
    now = (int(time.time()) + 11644473600) * 1000000   # Chromium 시각 (1601년부터 마이크로초)
    out = {}
    for name, (host, cookie) in SITES.items():
        r = _rows("select expires_utc from cookies where name = ? and (host_key = ? or host_key like ?)", (cookie, host, "%." + host))
        out[name] = any(e == 0 or e > now for (e,) in r)
    return _settle(out)


def _settle(out):
    """로그인하려던 사이트가 다 연결됐으면 보이던 창을 닫음."""
    if PENDING.is_file():
        pend = set(PENDING.read_text().split()) & set(SITES)
        if all(out[n] for n in pend):
            PENDING.unlink(missing_ok=True)
            p = proc()
            if pend and p and "--headless" not in p[1]:
                stop()
    return out


def forget(name):
    """그 사이트의 쿠키를 지움 (브라우저를 닫고 지움. 다시 열지는 않음)."""
    host, _ = SITES[name]
    stop()
    for db in (PROFILE / "Default" / "Cookies", PROFILE / "Default" / "Network" / "Cookies"):
        if db.is_file():
            con = sqlite3.connect(db)
            con.execute("delete from cookies where host_key = ? or host_key like ?", (host, "%." + host))
            con.commit()
            con.close()


if __name__ == "__main__":
    print(json.dumps(logins()))
