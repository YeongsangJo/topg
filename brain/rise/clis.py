"""공식 프로그램 내려받기 (Docker 없는 판: Mac·Windows).

Claude Code(Anthropic)와 Antigravity(Google)는 재배포 허락이 없어 앱에 넣지 않음. 처음 쓸 때 각 회사 공식 경로에서, 그 회사 설치
스크립트와 같은 방법(목록에 적힌 체크섬 확인)으로 받아 설치 폴더의 tools/ 에 둠. 앱을 새 판으로 바꿔도 받은 것을 그대로 씀.
Codex는 Apache-2.0이라 앱에 들어 있음.

  python3 -m rise.clis ensure claude agy    bin/claude·bin/agy 가 tools/ 에 없을 때 부름. 받는 동안 진행을 stderr로 보여 줌
여럿이 동시에 불러도 한 번만 받음 (잠금 파일). 받다가 끊기면 이어서 받음.
"""
import hashlib, json, os, platform, re, ssl, subprocess, sys, tarfile, time, urllib.request
from pathlib import Path

from rise import winos

NATIVE = os.environ.get("RISE_NATIVE") == "1"
DIR = Path(os.environ.get("RISE_HOME") or Path.home()) / "tools"
CC = "https://downloads.claude.ai/claude-code-releases"   # https://claude.ai/install.sh 의 DOWNLOAD_BASE_URL
AGY_INSTALL = "https://antigravity.google/cli/install.sh"   # 여기 적힌 DOWNLOAD_BASE_URL 에서 목록을 받음
NAMES = {"claude": "Claude Code", "agy": "Antigravity"}
UA = {"User-Agent": "TOP-G-installer"}


def path(name):
    return DIR / (name + ".exe" if winos.WIN else name)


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


def _claude_source():
    """(주소, 해시 이름, 해시, 크기, 판). 판은 두뇌의 Agent SDK가 기대하는 판 (SDK에 들어 있던 것과 같음)."""
    try:
        from claude_agent_sdk._cli_version import __cli_version__ as ver
    except ImportError:
        ver = _get(f"{CC}/latest").decode().strip()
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


def _say(msg, end="\n"):
    sys.stderr.write(msg + end)
    sys.stderr.flush()


def _bar(name, done, total):
    mb = done / 1e6
    if total:
        _say(f"\r{NAMES[name]}: {int(done * 100 / total):3d}%  ({mb:.0f} / {total / 1e6:.0f} MB)   ", end="")
    else:
        _say(f"\r{NAMES[name]}: {mb:.0f} MB   ", end="")


def _download(name):
    url, algo, want, size, ver = (_claude_source if name == "claude" else _agy_source)()
    _say(f"{NAMES[name]} {ver}: downloading from {'Anthropic' if name == 'claude' else 'Google'} (first use only)")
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
    out = DIR / f".{name}.new"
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
    out.replace(path(name))
    prog.unlink(missing_ok=True)
    _say(f"{NAMES[name]}: ready")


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
    if argv[:1] == ["run"] and argv[1:2] and argv[1] in NAMES:   # 없으면 받고 그 프로그램을 돌림 (Windows의 bin/claude·bin/agy, 로그인 창)
        if code := main(["ensure", argv[1]]):
            return code
        return subprocess.call([str(path(argv[1])), *argv[2:]])
    if len(argv) < 2 or argv[0] != "ensure" or any(n not in NAMES for n in argv[1:]):
        _say("usage: python3 -m rise.clis ensure claude|agy …")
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
