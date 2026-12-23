"""코딩 대화의 작업 폴더: 스냅샷·차이·되돌리기·커밋·푸시·계획 모드. 진짜 git으로, 임시 폴더에서만. AI와 인터넷은 쓰지 않음.
python brain/tests/test_work.py"""
import asyncio, json, os, subprocess, sys, tempfile, uuid
from pathlib import Path

TMP = Path(tempfile.mkdtemp(prefix="topg-work-")).resolve()
for d in ("home", "vault", "data", "Desktop", "code/app/src"):
    (TMP / d).mkdir(parents=True)
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi import HTTPException
from topg import agent, app, chats, projects, work

F = TMP / "code/app"
w = lambda n, t: ((F / n).parent.mkdir(parents=True, exist_ok=True), (F / n).write_text(t, encoding="utf-8"))
r = lambda n: (F / n).read_text(encoding="utf-8")
sh = lambda *a, cwd=F: subprocess.run(a, cwd=cwd, check=True, capture_output=True, text=True, env={**os.environ, "HOME": str(TMP)}).stdout
by = lambda rows: {x["path"]: (x["status"], x["add"], x["del"]) for x in rows}


def raises(want, f, *a, **k):
    try:
        f(*a, **k)
    except work.Trouble as e:
        assert want in str(e), str(e); return
    raise SystemExit(f"막혀야 함: {want}")


def test_undo():
    """git을 안 쓰는 폴더에서도: 고침·새 파일·지움이 모두 보이고, 되돌리고, 다시 되돌림."""
    w("a.py", "one\ntwo\n"); w("src/b.txt", "keep\n"); w("한글 파일.md", "안녕\n"); w("node_modules/x.js", "1"); w("run.sh", "#!/bin/sh\n"); (F / "run.sh").chmod(0o755)
    s0 = work.snap(str(F)); assert work.snap(str(F)) == s0 and work.changes(str(F), s0) == []
    w("a.py", "one\n2\nthree\n"); w("new dir/n.txt", "new\n"); (F / "src/b.txt").unlink(); w("한글 파일.md", "안녕\n하세요\n"); w("node_modules/x.js", "2"); (F / "run.sh").unlink()
    c = by(work.changes(str(F), s0))
    assert c == {"a.py": ("M", 2, 1), "new dir/n.txt": ("A", 1, 0), "src/b.txt": ("D", 0, 1), "한글 파일.md": ("M", 1, 0), "run.sh": ("D", 0, 1)}, c
    assert "+three" in work.diff(str(F), "a.py", s0) and "-two" in work.diff(str(F), "a.py", s0)
    u = work.restore(str(F), s0, "a.py"); assert u["files"] == ["a.py"] and r("a.py") == "one\ntwo\n" and (F / "new dir/n.txt").exists()   # 파일 하나만
    u = work.restore(str(F), s0)
    assert r("src/b.txt") == "keep\n" and r("한글 파일.md") == "안녕\n" and not (F / "new dir/n.txt").exists() and os.access(F / "run.sh", os.X_OK)
    assert list(agent.TRASH.rglob("n.txt")), "새 파일이 휴지통에 없음"
    assert r("node_modules/x.js") == "2" and work.changes(str(F), s0) == []
    work.restore(str(F), u["before"]); assert r("new dir/n.txt") == "new\n" and not (F / "src/b.txt").exists()   # 되돌리기 취소
    work.restore(str(F), s0)
    assert not (F / ".git").exists(), "사용자 폴더에 .git을 만들면 안 됨"


def test_limits():
    raises("넓음", work.snap, str(TMP)); raises("넓음", work.snap, str(TMP / "Desktop")); raises("넓음", work.snap, "/")
    raises("그때의", work.restore, str(F), "0" * 40); raises("그때의", work.restore, str(F), "HEAD; rm -rf x")
    out = TMP / "outside"; out.mkdir(); (out / "o.txt").write_text("mine")   # 폴더 밖을 가리키는 바로가기는 따라가지 않음
    s = work.snap(str(F)); (F / "link").symlink_to(out); work.restore(str(F), s); assert (out / "o.txt").read_text() == "mine"
    old, work.MAX_FILES = work.MAX_FILES, 1
    w("m1", "1"); w("m2", "2"); raises("많음", work.snap, str(F)); work.MAX_FILES = old; (F / "m1").unlink(); (F / "m2").unlink()


def test_git():
    assert work.repo(str(F)) is None
    work.init(str(F)); w(".gitignore", "node_modules/\n")
    g = work.repo(str(F)); assert g["branch"] == "main" and {x["path"] for x in g["files"]} >= {"a.py", "한글 파일.md"} and not any("node_modules" in x["path"] for x in g["files"])
    raises("커밋 이름", work.commit, str(F), "first"); raises("비어", work.commit, str(F), "  ")
    assert work.commit(str(F), "first: 'quotes' $(touch pwned) 한글", "Kim", "kim@example.com") and not (F / "pwned").exists()
    assert sh("git", "log", "-1", "--format=%an|%ae|%s") == "Kim|kim@example.com|first: 'quotes' $(touch pwned) 한글\n"
    raises("커밋할", work.commit, str(F), "again"); raises("원격", work.push, str(F))
    s = work.snap(str(F)); head = sh("git", "rev-parse", "HEAD"); w("a.py", "x\n"); sh("git", "add", "a.py"); w("a.py", "y\n"); work.restore(str(F), s)
    assert sh("git", "rev-parse", "HEAD") == head and r("a.py") == "one\ntwo\n" and "x" in sh("git", "show", ":a.py")   # 사용자의 커밋과 스테이지는 그대로
    sh("git", "reset", "-q")
    bare = TMP / "remote.git"; sh("git", "init", "-q", "--bare", str(bare)); sh("git", "remote", "add", "origin", str(bare))
    work.push(str(F)); w("a.py", "z\n"); work.commit(str(F), "two"); g = work.repo(str(F)); assert (g["ahead"], g["behind"], g["upstream"]) == (1, 0, True)
    work.push(str(F)); assert work.repo(str(F))["ahead"] == 0 and sh("git", "log", "--format=%s", "main", cwd=bare).startswith("two\n")
    sh("git", "remote", "set-url", "origin", "https://me:secret@github.com/a/b.git"); g = work.repo(str(F)); assert g["web"] == "https://github.com/a/b" and "secret" not in json.dumps(g)


def test_hostile_repo():
    """남의 저장소를 열기만 해도 그 설정에 적힌 프로그램이 돌면 안 됨."""
    e = TMP / "code/evil"; e.mkdir(); sh("git", "init", "-q", cwd=e); mark = TMP / "ran"
    (e / "f.txt").write_text("a\n"); (e / ".gitattributes").write_text("*.txt filter=evil diff=evil\n")
    sh("git", "-c", "user.name=a", "-c", "user.email=a@b.c", "commit", "-q", "--allow-empty", "-m", "x", cwd=e); sh("git", "add", ".", cwd=e)
    for k, v in (("core.fsmonitor", f"touch {mark}"), ("filter.evil.clean", f"touch {mark}; cat"), ("filter.evil.process", f"touch {mark}"), ("diff.external", f"touch {mark}"), ("diff.evil.textconv", f"touch {mark}; cat")):
        sh("git", "config", k, v, cwd=e)
    (e / "f.txt").write_text("b\n")
    s = work.snap(str(e)); (e / "f.txt").write_text("c\n"); work.changes(str(e), s); work.diff(str(e), "f.txt", s); work.repo(str(e)); work.restore(str(e), s)
    assert not mark.exists(), "저장소의 프로그램이 돌았음"


class Req:
    headers = {"content-type": "application/json", "x-rise": "1"}
    def __init__(self, b): self.b = b
    async def json(self): return self.b


async def test_chat():
    """코딩 대화: 차례 앞에 찍히고, 계획 모드는 읽기만, 되돌리면 두뇌도 앎. 일반 대화와 폴더 없는 대화는 그대로."""
    seen = []
    async def fake_run(h, session=None, conv="", voice=False, model="", look=False, folder="", extra="", **k):
        seen.append({"look": look, "folder": folder, "extra": extra, "session": session})
        if not look: w("a.py", f"by claude {len(seen)}\n")
        yield {"type": "usage", "v": {"in": 100, "out": 5, "cached": 90}}
        yield {"type": "session", "id": "s1"}; yield {"type": "final", "v": "done"}
    async def fit(m, e): return m, e
    agent.run, chats.fit = fake_run, fit
    agent.log_turn = lambda *a: None
    pid = projects.create("App", "", str(F)); cid = str(uuid.uuid4())
    w("a.py", "start\n")
    c = chats.get(cid, create=True); c.kind, c.project, c.model = "code", pid, "claude-opus-5-5"
    async def say(t): c.messages.append({"role": "user", "content": t}); await chats.turn(c, False)
    await app.chat_rename(cid, Req({"plan": True})); await say("plan it")
    assert seen[-1]["look"] and "Plan mode" in seen[-1]["extra"] and "snap" not in c.messages[0] and r("a.py") == "start\n"
    await app.chat_rename(cid, Req({"plan": False})); await say("do it"); await say("more")
    assert not seen[-1]["look"] and seen[-1]["folder"] == str(F) and "Plan mode" not in seen[-1]["extra"] and seen[-1]["session"] == "s1"
    assert c.messages[-1]["usage"] == {"in": 100, "out": 5, "cached": 90}
    v = await app.work_view(cid); assert by(v["changes"]) == {"a.py": ("M", 1, 1)} and v["git"]["branch"] == "main"
    last = max(i for i, m in enumerate(c.messages) if m["role"] == "user")
    assert by((await app.work_act(cid, "preview", Req({"index": last})))["files"])["a.py"][0] == "M" and r("a.py") == "by claude 3\n"
    u = await app.work_act(cid, "undo", Req({"index": last})); assert r("a.py") == "by claude 2\n" and c.messages[-1]["role"] == "note" and not c.session
    await app.work_act(cid, "undo", Req({"sha": u["before"]})); assert r("a.py") == "by claude 3\n"
    await app.work_act(cid, "undo", Req({"path": "a.py"})); assert r("a.py") == "start\n"
    d = json.loads((chats.DATA / f"{cid}.json").read_text()); assert d["base"] and "plan" not in d
    async def cli(*a, on=None, look=False, **k):   # GPT로 한 차례: 진행이 보이고, Claude 세션은 비워짐
        for e in chats.codex_event(json.dumps({"type": "item.completed", "item": {"id": "1", "type": "file_change", "changes": [{"path": "a.py", "kind": "update"}], "status": "completed"}})): on(e)
        on({"type": "usage", "v": {"in": 9, "out": 1, "cached": 4}}); return "ok", False
    chats.cli_ask, c.session, c.model = cli, "s1", "gpt-6"; await say("gpt now")
    assert c.session == "" and c.messages[-1]["tools"][0]["name"] == "Edit" and c.messages[-1]["usage"]["cached"] == 4
    plain = chats.get(str(uuid.uuid4()), create=True); assert (await app.work_view(plain.id))["folder"] == ""
    try: await app.work_act(plain.id, "undo", Req({})); raise SystemExit("막혀야 함")
    except HTTPException as e: assert e.status_code == 409


def test_cache():
    """앞부분이 자주 바뀌지 않게: 같은 세션에서는 기억 글이 그대로이고 바뀐 줄만 따로, GPT·Gemini로 넘기는 앞 대화는 열 개씩 버림."""
    agent.WIKI.mkdir(exist_ok=True); (agent.WIKI / "index.md").write_text("- a\n")
    a = agent.facts_for("c1", None); agent.FACTS["c1"][0] = "s9"
    (agent.WIKI / "index.md").write_text("- a\n- b\n")
    assert agent.facts_for("c1", "s9") == a and "- b" in agent.facts_news("c1", "s9") and agent.facts_news("c1", "s9") == "" and "- b" in agent.facts_for("c1", "other")
    h = [{"role": "user", "content": f"m{i}"} for i in range(80)]
    heads = [agent.transcript(h[:n]).split("\n\n")[0] for n in range(41, 51)]; assert len(set(heads)) <= 2, heads


def test_wiki_failure():
    async def bad(*a, **k): yield {"type": "error", "v": "limit"}
    agent.run = bad
    try: asyncio.run(agent._wiki_turn("x")); raise SystemExit("실패를 성공으로 침")
    except RuntimeError: pass


for name, f in list(globals().items()):
    if name.startswith("test_"):
        x = f()
        if asyncio.iscoroutine(x):
            async def go(c=x): chats.LOOP = asyncio.get_running_loop(); await c
            asyncio.run(go())
        print("ok", name)
import shutil; shutil.rmtree(TMP, ignore_errors=True)   # Windows: git의 읽기 전용 파일은 바로 안 지워짐
print("작업 폴더 점검 통과")
