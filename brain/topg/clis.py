"""공식 프로그램 내려받기 (Docker 없는 판: Mac·Windows).

Claude Code(Anthropic)와 Antigravity(Google)는 재배포 허락이 없어 앱에 넣지 않음. 처음 쓸 때 각 회사 공식 경로에서, 그 회사 설치
스크립트와 같은 방법(목록에 적힌 체크섬 확인)으로 받아 설치 폴더의 tools/ 에 둠. 앱을 새 판으로 바꿔도 받은 것을 그대로 씀.
Codex는 Apache-2.0이라 앱에 들어 있음. 앱보다 새 판이 나오면 tools/codex/ 에 받아 그것을 씀.

새 모델은 이 프로그램들의 새 판이 알려 줌: 셋 다 update()로 새 판을 받아 두고(stage), 아무도 답하고 있지 않을 때 두뇌가 바꿈(swap).
바꾼 판이 이상하면 이전 판으로 되돌리고(rollback) 그 판은 다시 받지 않음. 두뇌의 app.cli_upkeep()이 부름.

  python3 -m topg.clis ensure claude agy    bin/claude·bin/agy 가 tools/ 에 없을 때 부름. 받는 동안 진행을 stderr로 보여 줌
  python3 -m topg.clis update claude        새 판이 있으면 받아서 준비만 해 둠 (쓰는 판은 그대로). 결과를 JSON 한 줄로 stdout에
여럿이 동시에 불러도 한 번만 받음 (잠금 파일). 받다가 끊기면 이어서 받음.
"""
import hashlib, json, os, platform, re, shutil, ssl, subprocess, sys, tarfile, time, urllib.request
from pathlib import Path

from topg import winos

NATIVE = os.environ.get("RISE_NATIVE") == "1"
DIR = Path(os.environ.get("RISE_HOME") or Path.home()) / "tools"
CC = "https://downloads.claude.ai/claude-code-releases"   # https://claude.ai/install.sh 의 DOWNLOAD_BASE_URL
AGY_INSTALL = "https://antigravity.google/cli/install.sh"   # 여기 적힌 DOWNLOAD_BASE_URL 에서 목록을 받음
CODEX = "https://api.github.com/repos/openai/codex/releases/latest"   # 파일마다 sha256이 적혀 있음
NAMES = {"claude": "Claude Code", "agy": "Antigravity", "codex": "Codex"}
FIRST = ("claude", "agy")   # 앱에 없어서 처음 쓸 때 받는 것
BUNDLED = Path(sys.executable).resolve().parent.parent.parent / "bin/codex-bin"   # Mac: runtime/python/bin/python3.12 → runtime/bin
if winos.WIN:
    BUNDLED = winos.RUNTIME / "bin/codex.exe"
UA = {"User-Agent": "TOP-G-installer"}


def path(name):
    if name == "codex":   # 옆에 두고 함께 쓰는 프로그램이 있어 폴더째로
        return DIR / "codex" / ("codex.exe" if winos.WIN else "codex")
    return DIR / (name + ".exe" if winos.WIN else name)


def spot(name):
    """바꿔 끼우는 것: 파일 하나, Codex는 폴더."""
    return DIR / "codex" if name == "codex" else path(name)


def running(name):
    """지금 쓰는 실행 파일. Codex는 받은 새 판이 없으면 앱에 든 것."""
    return BUNDLED if name == "codex" and not path(name).exists() else path(name)


def ready(name):
    """이 프로그램을 바로 쓸 수 있는지. Docker 판(RISE)은 이미지 안에 있으므로 늘 참."""
    return not NATIVE or os.access(path(name), os.X_OK)


def _ctx():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def _get(url, timeout=30):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout, context=_ctx()) as r:
        return r.read()


def _arch():
    return {"arm64": "arm64", "x86_64": "x64", "AMD64": "x64"}.get(platform.machine(), platform.machine())


def number(v):
    """판 번호를 견줄 수 있게: "2.1.356 (Claude Code)" → (2, 1, 356). 못 읽으면 ()."""
    m = re.search(r"\d+(?:\.\d+)+", v or "")
    return tuple(int(x) for x in m.group(0).split(".")) if m else ()


def version_of(exe):
    """그 실행 파일이 스스로 말하는 판. 못 띄우면 ""."""
    try:
        r = subprocess.run([str(exe), "--version"], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return ""
    return ".".join(map(str, number(r.stdout))) if r.returncode == 0 else ""


def _claude_source():
    """(주소, 해시 이름, 해시, 크기, 판). 최신 판: 새 모델은 새 판만 앎. 최신 판 번호를 못 받으면 Agent SDK가 기대하는 판."""
    try:
        ver = _get(f"{CC}/latest").decode().strip()
    except OSError:
        from claude_agent_sdk._cli_version import __cli_version__ as ver
    if not re.fullmatch(r"[0-9][0-9A-Za-z.\-+]*", ver):
        raise RuntimeError("bad version")
    plat = f"{'win32' if winos.WIN else 'darwin'}-{_arch()}"
    p = json.loads(_get(f"{CC}/{ver}/manifest.json"))["platforms"][plat]
    if not re.fullmatch(r"[a-f0-9]{64}", p.get("checksum", "")):
        raise RuntimeError("no checksum in manifest")
    return f"{CC}/{ver}/{plat}/{p.get('binary') or 'claude'}", "sha256", p["checksum"], int(p.get("size") or 0), ver


def _agy_source():
    m = re.search(r'^DOWNLOAD_BASE_URL="?([^"\s]+)"?\s*$', _get(AGY_INSTALL).decode(), re.M)
    if not m or not m.group(1).startswith("https://"):
        raise RuntimeError("install script changed")
    arch = {"arm64": "arm64", "x64": "amd64"}[_arch()]
    man = json.loads(_get(f"{m.group(1)}/manifests/{'windows' if winos.WIN else 'darwin'}_{arch}.json"))
    if not man.get("url", "").startswith("https://") or not re.fullmatch(r"[a-f0-9]{128}", man.get("sha512", "")):
        raise RuntimeError("bad manifest")
    return man["url"], "sha512", man["sha512"], 0, man.get("version", "")


def _codex_source():
    """Codex는 파일이 여럿: [(이름, 주소, sha256, 크기)], 판. 앱을 만들 때(runtime/build-*.sh) 넣는 것과 같은 파일들."""
    d = json.loads(_get(CODEX))
    arch = {"arm64": "aarch64", "x64": "x86_64"}[_arch()]
    tail = f"-{arch}-pc-windows-msvc.exe" if winos.WIN else f"-{arch}-apple-darwin"
    if winos.WIN:
        tail = "-x86_64-pc-windows-msvc.exe"
    names = ["codex", "codex-code-mode-host"] + (["codex-command-runner", "codex-windows-sandbox-setup"] if winos.WIN else [])
    have, out = {a["name"]: a for a in d.get("assets", [])}, []
    for n in names:
        a = have.get(f"{n}{tail}.tar.gz") or {}
        m = re.fullmatch(r"sha256:([a-f0-9]{64})", a.get("digest") or "")
        if not m or not a.get("browser_download_url", "").startswith("https://github.com/openai/codex/"):
            raise RuntimeError(f"no checksum for {n}")
        out.append((n + tail, a["browser_download_url"], m.group(1), int(a.get("size") or 0)))
    ver = ".".join(map(str, number(d.get("tag_name"))))
    if not ver:
        raise RuntimeError("bad version")
    return out, ver


def _say(msg, end="\n"):
    sys.stderr.write(msg + end)
    sys.stderr.flush()


def _bar(name, done, total):
    mb = done / 1e6
    if total:
        _say(f"\r{NAMES[name]}: {int(done * 100 / total):3d}%  ({mb:.0f} / {total / 1e6:.0f} MB)   ", end="")
    else:
        _say(f"\r{NAMES[name]}: {mb:.0f} MB   ", end="")


def _fetch(name, url, algo, want, size):
    """주소의 파일을 받아 해시를 확인하고 그 자리(.name.part)를 돌려줌."""
    part, prog = DIR / f".{name}.part", DIR / f".{name}.progress"
    for attempt in range(4):   # 끊기면 받은 데까지 이어서 (서버가 이어 받기를 안 하면 처음부터)
        have = part.stat().st_size if part.exists() else 0
        req = urllib.request.Request(url, headers={**UA, **({"Range": f"bytes={have}-"} if have else {})})
        try:
            with urllib.request.urlopen(req, timeout=60, context=_ctx()) as r:
                if have and r.status != 206:
                    have = 0
                total = have + int(r.headers.get("Content-Length") or 0) or size
                last = 0.0
                with open(part, "ab" if have else "wb") as f:
                    done = have
                    while chunk := r.read(1 << 20):
                        f.write(chunk)
                        done += len(chunk)
                        if time.time() - last > 0.3:
                            last = time.time()
                            _bar(name, done, total)
                            prog.write_text(json.dumps({"done": done, "total": total}))
                _bar(name, done, total)
                _say("")
            break
        except OSError as e:
            if attempt == 3:
                raise RuntimeError(f"download failed ({e})") from None
            _say(f"\nconnection lost, retrying ({attempt + 1}/3)…")
            time.sleep(2 + attempt * 3)
    h = hashlib.new(algo)
    with open(part, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    if h.hexdigest() != want:
        part.unlink(missing_ok=True)
        raise RuntimeError("checksum did not match the official list; the file was deleted")
    return part


def _download(name, out=None):
    """claude·agy의 최신 판을 받아 out에 (기본: 바로 쓰는 자리)."""
    src = (_claude_source if name == "claude" else _agy_source)()
    url, ver = src[0], src[4]
    _say(f"{NAMES[name]} {ver}: downloading from {'Anthropic' if name == 'claude' else 'Google'}" + ("" if out else " (first use only)"))
    part, final = _fetch(name, *src[:4]), out
    out = DIR / f".{name}.new{'.exe' if winos.WIN else ''}"
    if url.split("?")[0].endswith(".tar.gz"):   # Antigravity는 tar.gz 안에 antigravity 하나 (공식 설치 스크립트와 같은 판단)
        with tarfile.open(part) as t:
            m = t.getmember("antigravity")
            if not m.isfile():
                raise RuntimeError("unexpected archive")
            with t.extractfile(m) as src, open(out, "wb") as dst:
                while chunk := src.read(1 << 20):
                    dst.write(chunk)
        part.unlink()
    else:
        part.replace(out)
    out.chmod(0o755)
    if final is None:
        out.replace(path(name))
    (DIR / f".{name}.progress").unlink(missing_ok=True)
    _say(f"{NAMES[name]}: ready")
    return out


# ---------- 새 판으로 바꾸기 ----------
STATE = DIR / "versions.json"   # {이름: {"bad": 문제가 있던 판, "at": 마지막으로 확인한 때, "ver": 지금 판}}


def state():
    try:
        d = json.loads(STATE.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def note(name, **kv):
    d = state()
    d[name] = {**(d.get(name) or {}), **kv}
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(d), encoding="utf-8")
    tmp.replace(STATE)


def staged(name):
    return DIR / (".codex.new" if name == "codex" else f".{name}.new{'.exe' if winos.WIN else ''}")


def _drop(p):
    if p.is_dir():
        shutil.rmtree(p, ignore_errors=True)
    else:
        p.unlink(missing_ok=True)


def _stage_codex(files):
    out = staged("codex")
    _drop(out)
    out.mkdir(parents=True)
    for n, url, sha, size in files:
        part = _fetch("codex", url, "sha256", sha, size)
        with tarfile.open(part) as t:
            m = t.getmember(n)
            if not m.isfile():
                raise RuntimeError("unexpected archive")
            exe = out / re.sub(r"-(aarch64|x86_64)-(apple-darwin|pc-windows-msvc)", "", n)
            with t.extractfile(m) as src, open(exe, "wb") as dst:
                shutil.copyfileobj(src, dst, 1 << 20)
        exe.chmod(0o755)
        part.unlink()
    (DIR / ".codex.progress").unlink(missing_ok=True)


def update(name):
    """새 판이 있으면 받아서 staged()에 준비함. 쓰는 판은 건드리지 않음.
    돌려주는 것: {"now": 지금 판, "new": 준비한 판 또는 ""}. 처음부터 없는 프로그램은 받지 않음 (로그인할 때 받음)."""
    if not running(name).exists():
        return {"now": "", "new": ""}
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / f".{name}.lock", "w") as lock:
        try:
            winos.lock(lock, wait=False)
        except BlockingIOError:   # 받는 중
            return {"now": version_of(running(name)), "new": ""}
        now = version_of(running(name))
        if name == "codex" and path(name).exists() and number(version_of(BUNDLED)) >= number(now):   # 새 TOP G에 더 새 판이 들어 있음
            _drop(spot(name))
            now = version_of(BUNDLED)
        src = {"claude": _claude_source, "agy": _agy_source, "codex": _codex_source}[name]()
        new = ".".join(map(str, number(src[-1])))
        note(name, at=time.time(), ver=now)
        if not new or number(new) <= number(now) or (state().get(name) or {}).get("bad") == new:
            return {"now": now, "new": ""}
        exe = staged(name) / path("codex").name if name == "codex" else staged(name)
        if version_of(exe) != new:   # 지난번에 받아 두고 아직 못 바꾼 것이면 다시 받지 않음
            _drop(staged(name))
            (DIR / f".{name}.part").unlink(missing_ok=True)   # 다른 판을 받다 만 조각에 이어 받지 않게
            _stage_codex(src[0]) if name == "codex" else _download(name, staged(name))
            if version_of(exe) != new:
                _drop(staged(name))
                note(name, bad=new)
                raise RuntimeError(f"{NAMES[name]} {new} did not start")
        return {"now": now, "new": new}


def swap(name):
    """준비한 판으로 바꿈. 이전 판은 .old로 남김. Windows에서 아직 도는 중이라 못 바꾸면 OSError (이전 판 그대로)."""
    new, cur, old = staged(name), spot(name), DIR / f".{name}.old"
    if not new.exists():
        return False
    _drop(old)
    if cur.exists():
        cur.replace(old)
    try:
        new.replace(cur)
    except OSError:
        if old.exists():
            old.replace(cur)
        raise
    return True


def rollback(name, ver):
    """바꾼 판이 이상함: 이전 판으로 (Codex는 앱에 든 판으로 돌아갈 수도 있음). 그 판은 다시 받지 않음."""
    old, cur = DIR / f".{name}.old", spot(name)
    if old.exists() or name == "codex":
        _drop(cur)
        if old.exists():
            old.replace(cur)
    note(name, bad=ver)


def settle(name, ver):
    """바꾼 판이 잘 됨: 이전 판을 지움."""
    _drop(DIR / f".{name}.old")
    note(name, ver=ver)


def ensure(name):
    """없으면 받음. 다른 곳에서 받는 중이면 그 진행을 보여 주며 기다림. 실패하면 RuntimeError."""
    if ready(name):
        return
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / f".{name}.lock", "w") as lock:
        try:
            winos.lock(lock, wait=False)
        except BlockingIOError:   # 다른 창·두뇌가 받는 중
            _say(f"{NAMES[name]}: downloading…")
            while True:
                try:
                    winos.lock(lock, wait=False)
                    break
                except BlockingIOError:
                    try:
                        p = json.loads((DIR / f".{name}.progress").read_text())
                        _bar(name, p["done"], p["total"])
                    except (OSError, ValueError, KeyError):
                        pass
                    time.sleep(0.5)
            _say("")
        if not ready(name):
            _download(name)


def main(argv):
    if argv[:1] == ["run"] and argv[1:2] and argv[1] in FIRST:   # 없으면 받고 그 프로그램을 돌림 (Windows의 bin/claude·bin/agy, 로그인 창)
        if code := main(["ensure", argv[1]]):
            return code
        return subprocess.call([str(path(argv[1])), *argv[2:]])
    if argv[:1] == ["update"] and len(argv) == 2 and argv[1] in NAMES:
        try:
            print(json.dumps(update(argv[1])))
            return 0
        except Exception as e:
            print(json.dumps({"error": str(e)[:300]}))
            return 1
    if len(argv) < 2 or argv[0] != "ensure" or any(n not in FIRST for n in argv[1:]):
        _say("usage: python3 -m topg.clis ensure claude|agy … | update claude|agy|codex")
        return 2
    for n in argv[1:]:
        try:
            ensure(n)
        except Exception as e:   # 인터넷·서버 문제: 무엇이 안 됐는지만 알리고 끝냄 (다음에 부르면 다시 받음)
            _say(f"\nCould not download {NAMES[n]}: {e}. Check the internet connection, then try again.")
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
