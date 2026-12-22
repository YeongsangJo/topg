"""새 판으로 바꾸기: 세 회사 프로그램(받기·확인값·바꾸기·되돌리기)과 TOP G 자신. 인터넷과 진짜 앱은 쓰지 않음.
python brain/tests/test_update.py"""
import asyncio, hashlib, io, json, os, re, stat, sys, tarfile, tempfile
from pathlib import Path

TMP = Path(tempfile.mkdtemp(prefix="topg-update-"))
for d in ("home", "vault", "data", "tools"):
    (TMP / d).mkdir()
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"))
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "brain"))
from topg import agent, app, chats, clis, selfupdate, winos
from topg.version import VERSION

if winos.WIN:
    print("Mac에서만 (가짜 프로그램이 sh 스크립트)"); sys.exit(0)


def prog(ver, ok=True):
    return f"#!/bin/sh\necho '{ver} (fake)'\nexit {0 if ok else 1}\n".encode()


def put(p, ver):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(prog(ver)); p.chmod(0o755)


FILES = {}
class Resp(io.BytesIO):
    status = 200
    def __init__(self, b): super().__init__(b); self.headers = {"Content-Length": str(len(b))}
def fake_open(req, timeout=0, context=None):
    return Resp(FILES[req if isinstance(req, str) else req.full_url])
clis.urllib.request.urlopen = fake_open
sha = lambda b: hashlib.sha256(b).hexdigest()


def offer_claude(ver, body=None, bad_sum=False):
    b = body or prog(ver)
    FILES[f"{clis.CC}/latest"] = ver.encode()
    plat = f"darwin-{clis._arch()}"
    FILES[f"{clis.CC}/{ver}/manifest.json"] = json.dumps({"platforms": {plat: {"checksum": "0" * 64 if bad_sum else sha(b), "size": len(b), "binary": "claude"}}}).encode()
    FILES[f"{clis.CC}/{ver}/{plat}/claude"] = b


def offer_codex(ver):
    arch = {"arm64": "aarch64", "x64": "x86_64"}[clis._arch()]
    assets = []
    for n in ("codex", "codex-code-mode-host"):
        f, buf, b = f"{n}-{arch}-apple-darwin", io.BytesIO(), prog(ver)
        with tarfile.open(fileobj=buf, mode="w:gz") as t:
            i = tarfile.TarInfo(f); i.size = len(b); i.mode = 0o755; t.addfile(i, io.BytesIO(b))
        url = f"https://github.com/openai/codex/releases/download/x/{f}.tar.gz"
        FILES[url] = buf.getvalue()
        assets.append({"name": f + ".tar.gz", "browser_download_url": url, "digest": "sha256:" + sha(buf.getvalue()), "size": len(buf.getvalue())})
    FILES[clis.CODEX] = json.dumps({"tag_name": f"rust-v{ver}", "assets": assets}).encode()


def test_claude():
    assert clis.update("claude") == {"now": "", "new": ""}   # 아직 안 받은 사람: 받지 않음
    put(clis.path("claude"), "2.1.9")
    offer_claude("2.1.9"); assert clis.update("claude")["new"] == ""
    offer_claude("2.1.10"); r = clis.update("claude")   # 글자가 아니라 숫자로 견줌 (10 > 9)
    assert r == {"now": "2.1.9", "new": "2.1.10"} and clis.version_of(clis.path("claude")) == "2.1.9"   # 받아만 둠
    assert clis.swap("claude") and clis.version_of(clis.path("claude")) == "2.1.10"
    clis.rollback("claude", "2.1.10")
    assert clis.version_of(clis.path("claude")) == "2.1.9" and clis.update("claude")["new"] == ""   # 문제가 있던 판은 다시 안 받음
    offer_claude("2.1.11", bad_sum=True)
    try:
        clis.update("claude"); raise SystemExit("확인값이 다른 것을 받음")
    except RuntimeError as e:
        assert "checksum" in str(e) and not clis.staged("claude").exists()
    offer_claude("2.1.12", body=prog("2.1.12", ok=False))   # 안 켜지는 판
    try:
        clis.update("claude"); raise SystemExit("안 켜지는 판을 받음")
    except RuntimeError as e:
        assert "did not start" in str(e)
    assert clis.version_of(clis.path("claude")) == "2.1.9" and not list(clis.DIR.glob(".claude.new*"))


def test_codex():
    clis.BUNDLED = TMP / "app/codex-bin"
    put(clis.BUNDLED, "0.5.0")
    offer_codex("0.6.0"); assert clis.update("codex") == {"now": "0.5.0", "new": "0.6.0"}
    clis.swap("codex"); clis.settle("codex", "0.6.0")
    assert clis.running("codex") == clis.path("codex") and clis.version_of(clis.running("codex")) == "0.6.0"
    assert (clis.DIR / "codex/codex-code-mode-host").stat().st_mode & stat.S_IXUSR
    put(clis.BUNDLED, "0.7.0"); offer_codex("0.7.0")   # 새 TOP G에 더 새 판이 들어 있음 → 그것을 씀
    assert clis.update("codex") == {"now": "0.7.0", "new": ""} and clis.running("codex") == clis.BUNDLED


async def test_brain():
    """두뇌가 부를 때: 답하는 동안에는 안 바꾸고, 모델이 안 나오면 되돌리고, 나오면 새 모델이 기본이 됨."""
    offer_claude("2.2.0")
    async def fake_exec(*a, **k):
        r = await asyncio.to_thread(clis.update, a[-1])
        class P:
            async def communicate(self): return json.dumps(r).encode(), b""
        return P()
    real, asyncio.create_subprocess_exec = asyncio.create_subprocess_exec, fake_exec
    async def yes(b): return {"loggedIn": True}
    app.brain_status = yes
    old = [{"model": "claude-opus-5-5", "efforts": ["low"], "isDefault": True}]
    new = [{"model": "claude-opus-9", "efforts": ["low"], "isDefault": True}, {"model": "claude-haiku-9-1", "efforts": []}, {"model": "claude-haiku-5-5", "efforts": []}]
    async def models(): return MODELS[0]
    MODELS = [old]
    app.claude_models = models
    await app.brain_models("claude", True)
    assert chats.default_of("claude") == "claude-opus-5-5"
    from types import SimpleNamespace
    c = chats.CHATS["x"] = SimpleNamespace(running=True)
    job = asyncio.create_task(app.cli_update("claude")); await asyncio.sleep(1.5)
    assert app.CLI_NOW["claude"]["state"] == "waiting" and clis.version_of(clis.path("claude")) == "2.1.9"
    MODELS[0] = []   # 새 판이 모델을 못 알려 줌
    c.running = False; await job
    assert clis.version_of(clis.path("claude")) == "2.1.9" and "is back" in app.CLI_NOW["claude"]["error"], app.CLI_NOW
    assert chats.LISTS["claude"] == old   # 화면의 목록도 비지 않음
    offer_claude("2.3.0"); MODELS[0] = new
    await app.cli_update("claude")
    assert clis.version_of(clis.path("claude")) == "2.3.0" and app.CLI_NOW["claude"] | {"at": 0} == {"state": "", "version": "2.3.0", "new": "", "error": "", "at": 0}
    assert chats.default_of("claude") == agent.BEST["main"] == "claude-opus-9" and agent.BEST["haiku"] == "claude-haiku-9-1"
    MODELS[0] = []; await app.brain_models("claude", True); assert chats.LISTS["claude"] == new   # 잠깐 실패해도 목록은 그대로
    asyncio.create_subprocess_exec = real; chats.CHATS.pop("x")


def test_ultracode():
    ok = [m for m in ("claude-opus-5-5", "claude-opus-5-6", "claude-opus-6", "claude-sonnet-5-6", "claude-fable-5-2", "claude-opus-5", "claude-opus-4-8", "claude-haiku-5-5", "claude-haiku-4-5-20251001") if agent.ultracode_ok(m)]
    assert ok == ["claude-opus-5-5", "claude-opus-5-6", "claude-opus-6", "claude-sonnet-5-6", "claude-fable-5-2"], ok


def test_swap():
    """설치 스크립트가 앱 → 두뇌 → 스크립트로, 곧 업데이트 버튼으로 돌 때: 자기를 띄운 옛 앱과 두뇌를 닫고 새 앱을 엶 (1.0.9에서 옛 앱이 남았음)."""
    if sys.platform != "darwin":
        return
    import shutil, signal, subprocess, time
    h = Path(tempfile.mkdtemp(prefix="topg-swap-")).resolve(); old, new = h / "Applications/TOP G.app/Contents", h / "dl/TOP G-Mac/TOP G.app/Contents"
    script = h / "dl/TOP G-Mac/install.sh"
    for c, v in ((old, "old"), (new, "new")):
        (c / "MacOS").mkdir(parents=True); (c / "Resources/runtime/bin").mkdir(parents=True); (c / "Resources/marker").write_text(v); (c / "Resources/runtime/VERSIONS").write_text("")
        (c / "MacOS/TOPG").write_text(f"#!/bin/bash\n'{c}/Resources/runtime/bin/brain' & wait; while :; do sleep 0.2; done\n")
        (c / "Resources/runtime/bin/brain").write_text(   # 두뇌는 살아 있는 채로 스크립트의 부모가 됨 (selfupdate._install 과 같게)
            f"#!{sys.executable}\nimport os, subprocess, time\nif not os.path.exists('{h}/go'):\n    open('{h}/go', 'w').close()\n"
            f"    subprocess.Popen(['/bin/bash', '{script}'], start_new_session=True, stdin=subprocess.DEVNULL, stdout=open('{h}/log', 'w'), stderr=subprocess.STDOUT)\n"
            "while True:\n    time.sleep(0.2)\n")
        for f in (c / "MacOS/TOPG", c / "Resources/runtime/bin/brain"):
            f.chmod(0o755)
    shutil.copy(Path(__file__).resolve().parents[2] / "install/install.sh", script)
    (h / "bin").mkdir(); (h / "bin/open").write_text(f"#!/bin/sh\necho \"$1\" >> '{h}/opened'\n"); (h / "bin/open").chmod(0o755)
    p = subprocess.Popen([str(old / "MacOS/TOPG")], env={"HOME": str(h), "PATH": f"{h}/bin:/usr/bin:/bin:/usr/sbin:/sbin"}, start_new_session=True)
    alive = lambda: subprocess.run(["/usr/bin/pgrep", "-f", f"{h}/Applications/TOP G.app"], capture_output=True, text=True).stdout.split()
    try:
        end = time.time() + 20
        while time.time() < end and not (h / "opened").exists():
            time.sleep(0.2); p.poll()
        p.poll()
        assert (h / "opened").exists(), (h / "log").read_text() if (h / "log").exists() else "설치가 안 돎"
        assert (old / "Resources/marker").read_text() == "new" and not alive(), ("옛 앱이나 두뇌가 남음", alive())
    finally:
        for x in alive():
            os.kill(int(x), signal.SIGKILL)
        shutil.rmtree(h, ignore_errors=True)


def test_self():
    plist, proj = (ROOT / "app/Info.plist").read_text(), (ROOT / "app-win/TOPG.csproj").read_text()
    assert plist.count(f"<string>{VERSION}</string>") == 2 and f"<Version>{VERSION}</Version>" in proj, "판 번호가 서로 다름"
    rel = lambda v, **k: FILES.__setitem__(selfupdate.LATEST, json.dumps({"tag_name": v, "body": "- new", "assets": [{"name": selfupdate.ASSET, "size": 3, "digest": "sha256:" + "a" * 64,
          "browser_download_url": f"https://github.com/{selfupdate.REPO}/releases/download/{v}/{selfupdate.ASSET}", **k}]}).encode())
    rel("v" + VERSION); selfupdate.check(); assert selfupdate.view()["state"] == "latest"
    rel("v0.9.99"); selfupdate.check(); assert selfupdate.view()["state"] == "latest"
    rel("v99.0.1"); selfupdate.check(); v = selfupdate.view(); assert v["state"] == "available" and v["latest"] == "99.0.1" and not v["canInstall"]
    rel("v99.0.1", browser_download_url="https://evil.example/x.zip"); selfupdate.check(); assert selfupdate.view()["state"] == "error"
    rel("v99.0.1", digest=None); selfupdate.check(); assert selfupdate.view()["state"] == "error"
    selfupdate.MARK.parent.mkdir(exist_ok=True)
    selfupdate.MARK.write_text(json.dumps({"from": "0.0.1", "to": VERSION})); selfupdate.tidy(); assert selfupdate.updated_from() == "0.0.1"
    selfupdate.seen(); assert selfupdate.updated_from() == ""
    selfupdate.MARK.write_text(json.dumps({"from": VERSION, "to": "99.0.1"})); selfupdate.tidy(); assert selfupdate.view()["state"] == "error" and not selfupdate.MARK.exists()


async def main():
    chats.LOOP = asyncio.get_running_loop()
    for name, f in list(globals().items()):
        if name.startswith("test_"):
            r = f()
            if asyncio.iscoroutine(r): await r
            print("ok", name)
asyncio.run(main())
import shutil; shutil.rmtree(TMP)
print("업데이트 점검 통과")
