"""Windows에서 켜진 TOP G를 점검 (앱이 켠 두뇌에 붙음): runtime\\python\\python.exe smoke_win.py <TOP G 폴더> <포트>. AI 로그인·사용 없음."""
import json, os, subprocess, sys, time, urllib.request
from pathlib import Path

home, port = Path(sys.argv[1]), int(sys.argv[2])
rt = Path(sys.executable).resolve().parent.parent
own, vault = home / "home", home / "vault"
os.environ.update(HOME=str(own), USERPROFILE=str(own), TEMP=str(home / "tmp"), TMP=str(home / "tmp"), HOST_HOME=str(Path(os.environ["USERPROFILE"])),
                  HOST_DESKTOP=str(Path(os.environ["USERPROFILE"]) / "Desktop"), RISE_HOME=str(home), RISE_DATA=str(home / "data"), RISE_VAULT=str(vault),
                  RISE_NATIVE="1", RISE_BRAND="TOP G", RISE_HOST_OS="windows", RISE_SKILLS=str(rt.parent / "program/skills"), PYTHONUTF8="1",
                  RISE_BRAIN_PORT=str(port), RISE_PORT=str(port), CODEX_HOME=str(own / ".codex"),
                  PATH=os.pathsep.join([str(home / "tools"), str(rt / "bin"), str(rt / "git/cmd"), str(rt / "node"), os.environ["PATH"]]))
bad = []


def check(name, fn):
    t = time.time()
    try:
        r = fn()
        print(f"ok   {name} ({time.time() - t:.1f}s) {str(r or '')[:140]}", flush=True)
    except Exception as e:
        bad.append(name)
        print(f"FAIL {name}: {type(e).__name__}: {str(e)[:600]}", flush=True)


def get(path, data=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}/{path}", data, {"X-Rise": "1", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def sh(cmd, want, timeout=180):
    p = subprocess.run([str(rt / "git/bin/bash.exe"), "-c", cmd], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    out = p.stdout + p.stderr
    assert want in out, f"exit {p.returncode}: {out[-500:]}"
    return want


def info():
    d = json.loads(get("api/info"))
    assert d["native"] is True, d
    return d["vaultHost"]


def files():
    d = json.loads(get("api/fs/list"))
    assert "\\" not in d["path"] and not any(x["name"] == "AppData" for x in d["items"]), d["path"]
    return d["path"]


def login(bid, want):
    """로그인 창이 ConPTY로 열리고 공식 프로그램의 글이 오는지 (로그인은 하지 않음)."""
    from websockets.sync.client import connect
    got = b""
    with connect(f"ws://127.0.0.1:{port}/api/brains/{bid}/login", origin=f"http://127.0.0.1:{port}", max_size=None) as ws:
        ws.send(json.dumps({"cols": 100, "rows": 30}))
        end = time.time() + 400
        while time.time() < end and not any(w in got.lower() for w in want):
            try:
                got += ws.recv(timeout=60)
            except Exception as e:
                raise AssertionError(f"{type(e).__name__} {got[-400:]!r}")
    assert any(w in got.lower() for w in want), got[-400:]
    return got[-60:]


def browser():
    from topg import nbrowser
    nbrowser.ensure(url="https://example.com")
    try:
        assert nbrowser.up() and nbrowser.proc(), "not up"
        assert set(nbrowser.logins()) == set(nbrowser.SITES)
        os.environ["RISE_CHAT"] = "smoke"
        return sh("agent-browser open https://example.com && agent-browser snapshot", "Example Domain")
    finally:
        nbrowser.stop()
        subprocess.run(["taskkill", "/IM", "agent-browser-bin.exe", "/F", "/T"], capture_output=True)   # 이 점검이 앱 밖에서 켠 것 (앱이 켠 것은 앱과 같이 꺼짐)
        assert not nbrowser.proc(), "still running"


def guard():
    from topg import agent
    for p in (own / ".claude/.credentials.json", agent.HOME / "AppData/Local/x", agent.HOME / ".ssh/id"):
        assert agent.RULES.secret(str(p), str(vault)), p
        assert agent.readguard.check(f"cat '{p.as_posix()}'", str(vault), agent.RULES) == "secret", p
    assert agent.readonly(f"cat '{vault.as_posix()}/wiki/index.md'") and not agent.RULES.secret(str(agent.DESKTOP / "a.txt"), str(vault))


def codex_sandbox():
    p = subprocess.run([str(rt / "bin/codex.exe"), "--version"], capture_output=True, text=True, timeout=60)
    assert p.returncode == 0, p.stderr
    return p.stdout.strip()


def codex_config():
    """로그인 없이: 우리가 주는 설정(샌드박스 등)을 Codex가 받는지, 그 샌드박스에서 명령이 도는지."""
    from topg import winos
    base = winos.argv(["codex", "-c", 'windows.sandbox="unelevated"'])
    p = subprocess.run([*base, "login", "status"], capture_output=True, text=True, timeout=60)
    assert "not logged in" in (p.stdout + p.stderr).lower(), p.stdout + p.stderr
    p = subprocess.run([*base, "sandbox", "cmd", "/c", "echo", "sandboxed"], capture_output=True, text=True, timeout=120, cwd=vault)
    assert "sandboxed" in p.stdout, f"exit {p.returncode}: {(p.stdout + p.stderr)[-500:]}"


def claude_turn():
    """로그인 없이 대화 한 번: 긴 지침(4만 자)을 넘겨 Claude Code가 켜지고 '로그인 필요'까지 오는지."""
    import asyncio
    from topg import agent

    async def go():
        out = []
        try:
            async for e in agent.run([{"role": "user", "content": "hi"}], None, "", False, log=False, extra="x" * 40000):
                out.append(e)
        except Exception as e:
            out.append({"type": "error", "v": str(e)})
        return out
    out = asyncio.run(asyncio.wait_for(go(), 120))
    text = json.dumps(out, ensure_ascii=False)
    assert "로그인" in text or "Not logged in" in text or "/login" in text, text[-600:]
    assert not list((home / "data/prompts").glob("*")), "prompt file left behind"


def clis():
    from topg import clis, winos
    clis.ensure("claude"); clis.ensure("agy")
    return [subprocess.run(winos.argv([n, "--version"]), capture_output=True, text=True, timeout=90, check=True).stdout.strip() for n in ("claude", "agy")]


(vault / "wiki").mkdir(parents=True, exist_ok=True)
(vault / "wiki/김민수.md").write_text("# 김민수\n- 3월에 부산으로 이사함\n", encoding="utf-8")
check("api/info", info)
for u in ("api/settings", "api/brains", "api/plugins", "api/storage", "api/projects", ""):
    check("/" + u, lambda u=u: len(get(u)))
check("skills", lambda: (lambda n: n if n > 40 else 1 / 0)(len(json.loads(get("api/skills")))))
check("files panel", files)
check("file guard", guard)
check("vault git log", lambda: subprocess.run([str(rt / "git/cmd/git.exe"), "-c", "safe.directory=*", "-C", str(vault), "status", "--short"], check=True, capture_output=True) and "")
for cmd, want in (('rise-recall "민수가 이사한 곳"', "김민수.md"), ("git --version", "git version"), ("node --version", "v22"), ("npm --version", "."), ("npx --version", "."),
                  ("gh --version", "gh version"), ("rg --version", "ripgrep 14"), ("ffmpeg -version", "ffmpeg version"), ("markitdown --help", "usage"), ("agent-reach --help", "agent-reach channels"),
                  ("sherlock --version", "0.16.2"), ("rise-changes", "#"), ("rise-stocks AAPL", '"daily"'), ("python3 -c 'import mujoco, numpy, docx, pptx, openpyxl, matplotlib; print(1234)'", "1234"),
                  ("find . -maxdepth 1 | head -2; grep -c x /dev/null", "0")):
    check(cmd[:40], lambda c=cmd, w=want: sh(c, w))
check("codex", codex_sandbox)
check("official downloads (claude, agy)", clis)
check("codex settings and sandbox", codex_config)
check("claude turn with long instructions", claude_turn)
check("sign-in terminal: ChatGPT", lambda: login("gpt", (b"auth.openai.com", b"localhost:1455")))
check("sign-in terminal: Claude", lambda: login("claude", (b"claude.ai", b"claude.com", b"anthropic.com", b"browser")))
check("private browser", browser)
print("FAILED: " + ", ".join(bad) if bad else "ALL OK")
sys.exit(bool(bad))
