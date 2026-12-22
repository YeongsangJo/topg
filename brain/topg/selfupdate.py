"""TOP G 새 판으로 바꾸기 (설정 › 정보의 [업데이트]).

GitHub Releases의 최신 판을 보고, 사용자가 누르면 받아서 (GitHub이 적어 둔 sha256과 같을 때만) 푼 뒤, 그 안의 설치 스크립트에 맡김:
터미널 한 줄 설치와 같은 스크립트라 대화·기억·로그인은 그대로이고, 앱을 닫고 바꾼 다음 다시 엶.
설치 폴더(~/Applications/TOP G.app, %LOCALAPPDATA%\\Programs\\TOP G)에서 도는 앱만 스스로 바꿈. 다른 곳에서 돌면 (개발 중 등) 알려 주기만 함.
"""
import json, os, plistlib, shutil, subprocess, sys, threading, time
from pathlib import Path

from topg import clis, winos
from topg.version import VERSION

REPO = "YeongsangJo/topg"
LATEST = f"https://api.github.com/repos/{REPO}/releases/latest"
PAGE = f"https://github.com/{REPO}/releases/latest"
ASSET = "TOP-G-Windows.zip" if winos.WIN else "TOP-G-Mac-AppleSilicon.zip"
BUNDLE = "local.rise.friends"
ROOT = Path(os.environ.get("RISE_HOME") or Path.home())
DIR = ROOT / "tools" / "app-update"
MARK = ROOT / "data" / "update.json"   # {"from", "to", "seen"}: 다시 열렸을 때 "업데이트됐어요"를 한 번 보여 줌
REAL_HOME = Path(os.environ.get("HOST_HOME") or Path.home())

# state: "" 아직 안 봄 · checking · latest · available · downloading · unpacking · installing · error
NOW = {"state": "", "latest": "", "size": 0, "done": 0, "error": "", "at": 0.0, "notes": ""}
FOUND = {}   # 받을 것 {"ver", "url", "sha", "size"}
BUSY = threading.Lock()


def app_path():
    """지금 도는 앱의 자리. 앱에서 도는 것이 아니면 None."""
    exe = Path(sys.executable).resolve()
    if winos.WIN:
        return exe.parents[2] if len(exe.parents) > 2 and (exe.parents[2] / "TOP G.exe").exists() else None
    return next((p for p in exe.parents if p.suffix == ".app"), None)


def install_path():
    if winos.WIN:
        return REAL_HOME / "AppData/Local/Programs/TOP G"
    return REAL_HOME / "Applications/TOP G.app"


def can_install():
    a = app_path()
    try:
        return bool(a) and a.resolve() == install_path().resolve()
    except OSError:
        return False


def check():
    """최신 판을 봄. 받지는 않음."""
    if not BUSY.acquire(blocking=False):
        return
    try:
        NOW.update(state="checking", error="")
        d = json.loads(clis._get(LATEST))
        ver = ".".join(map(str, clis.number(d.get("tag_name"))))
        a = next((x for x in d.get("assets", []) if x["name"] == ASSET), {})
        FOUND.clear()
        if not ver:
            raise RuntimeError("no version")
        if clis.number(ver) > clis.number(VERSION):
            sha = (a.get("digest") or "").removeprefix("sha256:")
            if len(sha) != 64 or not a.get("browser_download_url", "").startswith(f"https://github.com/{REPO}/"):
                raise RuntimeError("the release has no checked download yet")
            FOUND.update(ver=ver, url=a["browser_download_url"], sha=sha, size=int(a.get("size") or 0))
            NOW.update(state="available", latest=ver, size=FOUND["size"], notes=str(d.get("body") or "")[:4000])
        else:
            NOW.update(state="latest", latest=VERSION, size=0, notes="")
        NOW["at"] = time.time()
    except Exception as e:
        NOW.update(state="error", error=str(e)[:200])
    finally:
        BUSY.release()


def _unpack(zip_path, out):
    """푼 폴더에서 설치 스크립트의 자리. 받은 것이 정말 그 판의 TOP G인지 봄."""
    if winos.WIN:
        tar = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32/tar.exe"
        subprocess.run([str(tar), "-xf", str(zip_path), "-C", str(out)], check=True, stdin=subprocess.DEVNULL, capture_output=True)
        s = next((p for p in out.glob("TOP G-Windows/TOP G/install/windows.ps1")), None)
        if not s or not (s.parent.parent / "windows-app/TOP G.exe").exists():
            raise RuntimeError("the download has no installer")
        return s
    subprocess.run(["/usr/bin/ditto", "-x", "-k", str(zip_path), str(out)], check=True, stdin=subprocess.DEVNULL, capture_output=True)
    s, app = out / "TOP G-Mac/install.sh", out / "TOP G-Mac/TOP G.app"
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    if not s.exists() or info.get("CFBundleIdentifier") != BUNDLE or info.get("CFBundleShortVersionString") != FOUND["ver"]:
        raise RuntimeError("the download is not that version of TOP G")
    if subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(app)], stdin=subprocess.DEVNULL, capture_output=True).returncode:
        raise RuntimeError("the app in the download is damaged")
    return s


def _fetch():
    """받아서 해시를 확인함. 끊기면 받은 데까지 이어서."""
    import hashlib, urllib.request
    z = DIR / f"{FOUND['ver']}.zip"
    for attempt in range(4):
        have = z.stat().st_size if z.exists() else 0
        if have >= FOUND["size"] > 0:
            break
        req = urllib.request.Request(FOUND["url"], headers={**clis.UA, **({"Range": f"bytes={have}-"} if have else {})})
        try:
            with urllib.request.urlopen(req, timeout=60, context=clis._ctx()) as r:
                if have and r.status != 206:
                    have = 0
                with open(z, "ab" if have else "wb") as f:
                    NOW["done"] = have
                    while chunk := r.read(1 << 20):
                        f.write(chunk)
                        NOW["done"] += len(chunk)
        except OSError as e:
            if attempt == 3:
                raise RuntimeError(f"download failed ({e})") from None
            time.sleep(2 + attempt * 3)
    h = hashlib.sha256()
    with open(z, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    if h.hexdigest() != FOUND["sha"]:
        z.unlink(missing_ok=True)
        raise RuntimeError("the download did not match the official checksum and was deleted")
    return z


def _hand_over(script):
    """설치 스크립트를 앱과 따로 돌게 띄움: 스크립트가 앱(과 이 두뇌)을 닫기 때문."""
    log = ROOT / "update.log"
    if winos.WIN:   # 두뇌와 그 자식은 앱이 닫히면 Windows가 함께 끔 (Job). WMI가 대신 띄운 프로세스는 그 밖에 있음
        real = {"USERPROFILE": str(REAL_HOME), "LOCALAPPDATA": str(REAL_HOME / "AppData/Local"), "APPDATA": str(REAL_HOME / "AppData/Roaming")}
        run = DIR / "run.ps1"
        q = lambda v: "'" + str(v).replace("'", "''") + "'"
        run.write_text("\n".join([f"$env:{k} = {q(v)}" for k, v in real.items()] + [f"$env:RISE_DIR = {q(ROOT)}", "$env:TOPG_PICKED = '1'",
                                  "$env:TEMP = $env:TMP = Join-Path $env:LOCALAPPDATA 'Temp'", f"& {q(script)} *> {q(log)}"]), encoding="utf-8-sig")
        cmd = f'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{run}"'
        subprocess.run(["powershell", "-NoProfile", "-Command",
                        f"$r = Invoke-CimMethod Win32_Process -MethodName Create -Arguments @{{CommandLine = {q(cmd)}}}; exit $r.ReturnValue"],
                       check=True, stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
        return
    env = {"HOME": str(REAL_HOME), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "LANG": "en_US.UTF-8", "TMPDIR": os.environ.get("TMPDIR", "/tmp"),
           "USER": os.environ.get("USER", "")}
    with open(log, "ab") as f:
        subprocess.Popen(["/bin/bash", str(script)], cwd="/", env=env, stdin=subprocess.DEVNULL, stdout=f, stderr=f, start_new_session=True)


def install():
    """받고, 확인하고, 설치 스크립트에 넘김. 스레드에서 부름."""
    if not can_install() or not BUSY.acquire(blocking=False):
        return
    try:
        if not FOUND:
            return
        DIR.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(DIR).free < 4 * 10 ** 9:
            raise RuntimeError("less than 4 GB of disk space is free")
        for p in DIR.iterdir():   # 다른 판의 남은 것
            if p.name != f"{FOUND['ver']}.zip":
                clis._drop(p)
        NOW.update(state="downloading", done=0, error="")
        z = _fetch()
        NOW["state"] = "unpacking"
        out = DIR / "new"
        out.mkdir()
        script = _unpack(z, out)
        z.unlink()
        MARK.parent.mkdir(parents=True, exist_ok=True)
        MARK.write_text(json.dumps({"from": VERSION, "to": FOUND["ver"], "seen": False}))
        NOW["state"] = "installing"
        _hand_over(script)
    except Exception as e:
        NOW.update(state="error", error=str(e)[:200])
    finally:
        BUSY.release()


def tidy():
    """켤 때: 업데이트하고 남은 파일을 지움. 바뀌지 않았으면 (설치가 실패) 표시도 지움."""
    try:
        m = json.loads(MARK.read_text())
        if m.get("to") != VERSION:
            MARK.unlink(missing_ok=True)
            NOW.update(state="error", error=f"the update to {m.get('to')} did not finish")
    except (OSError, ValueError):
        pass
    if DIR.exists():
        clis._drop(DIR)


def updated_from():
    """방금 새 판으로 바뀌어 열렸으면 이전 판 번호 (한 번 볼 때까지)."""
    try:
        m = json.loads(MARK.read_text())
        return m["from"] if m.get("to") == VERSION and not m.get("seen") else ""
    except (OSError, ValueError, KeyError):
        return ""


def seen():
    MARK.unlink(missing_ok=True)


def view():
    return {**NOW, "version": VERSION, "canInstall": can_install(), "updatedFrom": updated_from(), "page": PAGE}
