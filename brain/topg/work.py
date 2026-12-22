"""코딩 대화의 작업 폴더: 무엇이 바뀌었는지, 되돌리기, 커밋·푸시. 어느 두뇌(Claude·GPT·Gemini)가 고쳤든, 명령으로 고쳤든 같음.

스냅샷: 차례를 시작할 때마다 폴더의 지금 모습을 따로 둔 저장소(RISE_DATA/snapshots/<폴더>)에 찍어 둠. 사용자의 .git 은 건드리지 않고,
git 을 안 쓰는 폴더에서도 됨. 폴더의 .gitignore 에 적힌 것과 node_modules 같은 것은 찍지 않음 (되돌리기에도 안 들어감).
되돌리기: 그때와 달라진 파일만 바꾸고, 그 뒤에 생긴 파일은 지우지 않고 TOP G 휴지통으로 옮김. 되돌리기 전 모습도 찍어 두어 다시 되돌릴 수 있음.
"""
import hashlib, os, re, shutil, subprocess, threading, time
from pathlib import Path

from topg import agent, winos

ROOT = Path(os.environ.get("RISE_DATA", "/tmp/rise-data")) / "snapshots"
SKIP = ("node_modules/", ".venv/", "venv/", "__pycache__/", ".DS_Store", ".next/", ".turbo/", ".gradle/", "DerivedData/", "Pods/", ".tox/", ".mypy_cache/",
        ".pytest_cache/", "target/debug/", "target/release/", "*.pyc")
MAX_FILES, MAX_BYTES, MAX_DIFF = 20_000, 600_000_000, 400_000
LOCKS: dict = {}
SHA = re.compile(r"^[0-9a-f]{40}$")


class Trouble(Exception):
    """화면에 보여 줄 까닭 (짧은 이름표: 화면이 자기 언어로 바꿈)."""


def _lock(folder):
    return LOCKS.setdefault(folder, threading.RLock())


def git(args, cwd, env=None, timeout=60, ok=(0,), data=None):
    """git 한 번. 못 띄우거나 실패하면 Trouble. 묻는 창은 띄우지 않음."""
    try:
        r = subprocess.run(winos.argv(["git", *args]), cwd=cwd, env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_OPTIONAL_LOCKS": "0", "LC_ALL": "C", **(env or {})},
                           stdin=subprocess.DEVNULL if data is None else None, input=data, capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Trouble("시간이 너무 오래 걸림") from None
    except OSError:
        raise Trouble("git 없음") from None
    if r.returncode == 127 or b"git is not installed" in r.stderr:
        raise Trouble("git 없음")
    if r.returncode not in ok:
        raise Trouble((r.stderr or r.stdout).decode("utf-8", "replace").strip()[-600:] or f"git {args[0]} 실패")
    return r.stdout


def usable(folder):
    """작업 폴더로 다뤄도 되는지: 홈·바탕화면·디스크 전체는 너무 넓어서 찍지 않음."""
    p = Path(folder).resolve()
    if p in (Path(agent.HOME).resolve(), Path(agent.DESKTOP).resolve()) or len(p.parts) < 3 or Path(agent.HOME).resolve().is_relative_to(p):
        raise Trouble("폴더가 너무 넓음")
    return p


# ---------- 스냅샷 ----------
def _store(folder):
    p = usable(folder)
    d = ROOT / hashlib.sha256(str(p).encode()).hexdigest()[:24]
    if not (d / "HEAD").exists():
        d.mkdir(parents=True, exist_ok=True)
        git(["init", "-q", "--bare", str(d)], str(p))
        for k, v in (("core.bare", "false"), ("core.autocrlf", "false"), ("core.safecrlf", "false"), ("core.quotepath", "false"), ("gc.auto", "0"),
                     ("core.hooksPath", str(d / "no-hooks")), ("core.fsmonitor", "false"), ("user.name", "TOP G"), ("user.email", "topg@localhost")):
            git(["config", k, v], str(p), {"GIT_DIR": str(d)})
        (d / "info").mkdir(exist_ok=True)
        (d / "info/exclude").write_text("\n".join(SKIP) + "\n", encoding="utf-8")
        (d / "folder.txt").write_text(str(p), encoding="utf-8")
    # 사용자·시스템 설정은 읽지 않음: 거기 적힌 필터나 훅이 돌지 않게 (폴더의 .gitattributes 필터도 여기 설정에 없으니 돌지 않음)
    return str(p), {"GIT_DIR": str(d), "GIT_WORK_TREE": str(p), "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1", "GIT_INDEX_FILE": str(d / "index")}


def _names(out):
    return [x for x in out.decode("utf-8", "surrogateescape").split("\0") if x]


def snap(folder):
    """지금 모습을 찍고 그 번호(커밋)를 돌려줌. 앞과 같으면 앞의 번호."""
    with _lock(folder):
        p, env = _store(folder)
        fresh = _names(git(["ls-files", "-z", "-o", "-m", "--exclude-standard"], p, env))
        if len(fresh) > MAX_FILES:
            raise Trouble("파일이 너무 많음")
        big, total = [], 0
        for f in fresh:
            try:
                n = os.lstat(os.path.join(p, f)).st_size
            except OSError:
                continue
            if n > 50_000_000:
                big.append(f)   # 영상·모델 파일 등: 찍지 않음
            else:
                total += n
        if total > MAX_BYTES:
            raise Trouble("파일이 너무 큼")
        git(["add", "-A", "--ignore-errors", "--", ".", *[f":(exclude,literal){f}" for f in big[:200]]], p, env, timeout=120, ok=(0, 1))
        tree = git(["write-tree"], p, env).decode().strip()
        last = git(["rev-parse", "-q", "--verify", "refs/heads/topg"], p, env, ok=(0, 1)).decode().strip()
        if last and git(["rev-parse", f"{last}^{{tree}}"], p, env).decode().strip() == tree:
            return last
        c = git(["commit-tree", tree, *(["-p", last] if last else []), "-m", time.strftime("%Y-%m-%d %H:%M:%S")], p, env).decode().strip()
        git(["update-ref", "refs/heads/topg", c], p, env)
        return c


def _has(p, env, sha):
    return bool(SHA.match(sha or "")) and subprocess.run(winos.argv(["git", "cat-file", "-e", f"{sha}^{{commit}}"]), cwd=p, env={**os.environ, **env},
                                                        stdin=subprocess.DEVNULL, capture_output=True).returncode == 0


def _stat(p, env, args):
    """git diff 결과 → [{path, status(A·M·D), add, del, bin}]"""
    base = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "-z"]
    st = _names(git([*base, "--name-status", *args], p, env))
    out = {st[i + 1]: {"path": st[i + 1], "status": st[i][:1], "add": 0, "del": 0} for i in range(0, len(st) - 1, 2)}
    for row in _names(git([*base, "--numstat", *args], p, env)):
        a, d, f = row.split("\t", 2)
        if f in out:
            out[f].update({"add": int(a), "del": int(d)} if a != "-" else {"bin": True})
    return list(out.values())


def changes(folder, since):
    """since 때와 지금의 차이 (이 대화가 시작된 뒤 바뀐 것)."""
    now = snap(folder)
    p, env = _store(folder)
    return _stat(p, env, [since, now]) if _has(p, env, since) and since != now else []


def diff(folder, path, since):
    """파일 하나의 차이 (unified). 화면이 줄마다 색을 입힘."""
    p, env = _store(folder)
    if not _has(p, env, since):
        raise Trouble("그때의 모습이 없음")
    now = snap(folder)
    return git(["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--no-color", since, now, "--", f":(literal){path}"], p, env)[:MAX_DIFF].decode("utf-8", "replace")


def ahead(folder, sha):
    """sha로 되돌리면 달라질 파일들 (되돌리기 전에 보여 줌)."""
    now = snap(folder)
    p, env = _store(folder)
    if not _has(p, env, sha):
        raise Trouble("그때의 모습이 없음")
    return _stat(p, env, [now, sha])


def restore(folder, sha, only=None):
    """sha 때의 모습으로. only: 그 파일만. 되돌리기 전에 찍은 번호와 바꾼 파일들을 돌려줌."""
    with _lock(folder):
        p, env = _store(folder)
        if not _has(p, env, sha):
            raise Trouble("그때의 모습이 없음")
        before = snap(folder)
        todo = [c for c in _stat(p, env, [before, sha]) if only is None or c["path"] == only]
        trash = agent.TRASH / time.strftime("%Y-%m-%d") / ("undo-" + time.strftime("%H%M%S"))
        done = []
        for c in todo:
            f = Path(p) / c["path"]
            if not f.parent.resolve().is_relative_to(p):   # 폴더 밖을 가리키는 바로가기로는 쓰지 않음
                continue
            if c["status"] == "D":   # 그때는 없던 파일: 휴지통으로
                if f.exists() or f.is_symlink():
                    to = trash / c["path"]
                    to.parent.mkdir(parents=True, exist_ok=True)
                    shutil.move(str(f), str(to))
            else:
                git(["checkout", "-q", "--force", sha, "--", f":(literal){c['path']}"], p, env)
            done.append(c["path"])
        after = snap(folder)
        return {"before": before, "after": after, "files": done}


# ---------- 사용자의 git ----------
def _safe(p):
    """남의 저장소를 볼 때: 저장소 설정에 적힌 프로그램(필터·fsmonitor·외부 diff)이 돌지 않게 끔."""
    out = ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false"]
    try:
        rows = git(["config", "--local", "--name-only", "--get-regexp", r"^filter\."], p, ok=(0, 1)).decode("utf-8", "replace").split("\n")
    except Trouble:
        rows = []
    for name in {r.rsplit(".", 1)[0] for r in rows if r.count(".") >= 2}:
        out += ["-c", f"{name}.clean=", "-c", f"{name}.smudge=", "-c", f"{name}.process=", "-c", f"{name}.required=false"]
    return out


REAL = {"HOME": str(agent.HOME)}   # 커밋·푸시는 사용자의 git 설정과 열쇠로 (두뇌의 전용 홈에는 없음)
if winos.WIN:
    REAL["USERPROFILE"] = str(agent.HOME)


def repo(folder):
    """{"root", "branch", "remote", "ahead", "behind", "files": [{path, status}]} 또는 None (git 저장소가 아님)."""
    p = str(usable(folder))
    env = {"GIT_CEILING_DIRECTORIES": str(agent.HOME)}
    try:
        root = git(["rev-parse", "--show-toplevel"], p, env).decode("utf-8", "replace").strip()
    except Trouble as e:
        if str(e) == "git 없음":
            raise
        return None
    s = _safe(p)
    rows = git([*s, "status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all", "--no-renames"], p, env).decode("utf-8", "surrogateescape").split("\0")
    out = {"root": root, "branch": "", "remote": "", "web": "", "ahead": 0, "behind": 0, "upstream": False, "files": []}
    for r in rows:
        if r.startswith("# branch.head "):
            out["branch"] = r[14:]
        elif r.startswith("# branch.ab "):
            a, b = r[12:].split()
            out.update(ahead=int(a), behind=-int(b), upstream=True)
        elif r[:2] in ("1 ", "u "):
            f = r.split(" ", 8 if r[0] == "1" else 10)
            out["files"].append({"path": f[-1], "status": "D" if "D" in f[1] else "A" if "A" in f[1] else "M"})
        elif r.startswith("? "):
            out["files"].append({"path": r[2:], "status": "A"})
    try:
        url = git([*s, "remote", "get-url", "origin"], p, env).decode("utf-8", "replace").strip()
        out["remote"] = re.sub(r"//[^/@]*@", "//", url)   # 주소에 박힌 비밀번호는 화면에 보내지 않음
        m = re.search(r"github\.com[:/]([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", url)
        if m:
            out["web"] = f"https://github.com/{m[1]}/{m[2]}"
    except Trouble:
        pass
    return out


def init(folder):
    p = str(usable(folder))
    if repo(folder):
        raise Trouble("이미 git 저장소")
    git(["init", "-q", "-b", "main"], p, REAL)


def commit(folder, message, name="", email=""):
    """지금 바뀐 것 모두를 커밋. 이름·이메일은 사용자의 git 설정에서, 없으면 화면에서 받은 것을 이 저장소에만 적음."""
    message = message.strip()
    if not message:
        raise Trouble("커밋 메시지가 비어 있음")
    with _lock(folder):
        r = repo(folder)
        if not r:
            raise Trouble("git 저장소가 아님")
        if not r["files"]:
            raise Trouble("커밋할 것이 없음")
        p = r["root"]
        if name.strip() and re.fullmatch(r"[^@\s]+@[^@\s]+", email.strip()):
            git(["config", "--local", "user.name", name.strip()], p, REAL)
            git(["config", "--local", "user.email", email.strip()], p, REAL)
        if not all(git(["config", k], p, REAL, ok=(0, 1)).strip() for k in ("user.name", "user.email")):
            raise Trouble("커밋 이름 필요")
        git(["add", "-A"], p, REAL)
        git(["commit", "-q", "-F", "-"], p, REAL, timeout=300, data=message.encode("utf-8"))
        return git(["rev-parse", "--short", "HEAD"], p, REAL).decode().strip()


def push(folder):
    r = repo(folder)
    if not r:
        raise Trouble("git 저장소가 아님")
    if not r["remote"]:
        raise Trouble("원격 저장소가 없음")
    if r["branch"] == "(detached)":
        raise Trouble("브랜치가 없음")
    env = {**REAL, "GIT_ASKPASS": "/usr/bin/false" if not winos.WIN else "", "GIT_SSH_COMMAND": "ssh -oBatchMode=yes"}
    git(["push", *([] if r["upstream"] else ["-u"]), "origin", f"HEAD:refs/heads/{r['branch']}"], r["root"], env, timeout=300)


def drop(folder):
    """설정 › 데이터에서 스냅샷을 지울 때 등: 그 폴더의 스냅샷 저장소만 (사용자의 파일은 그대로)."""
    d = ROOT / hashlib.sha256(str(Path(folder).resolve()).encode()).hexdigest()[:24]
    shutil.rmtree(d, ignore_errors=True)
