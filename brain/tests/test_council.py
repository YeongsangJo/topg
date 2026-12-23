"""Council (가짜 모델로, 구독을 쓰지 않음): cd brain && uv run python tests/test_council.py"""
import asyncio, json, os, pathlib, stat, sys, tempfile, time, uuid

TMP = pathlib.Path(tempfile.mkdtemp(prefix="topg-council-"))
BIN = TMP / "bin"
BIN.mkdir()
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"),
                  PATH=f"{BIN}:{os.environ['PATH']}")
(TMP / "home").mkdir()
(TMP / "vault").mkdir()
# 가짜 codex: 받은 인자를 적고, 진짜(0.179)와 같은 JSON 줄을 냄
(BIN / "codex").write_text(f"""#!{sys.executable}
import json, os, sys, time
a = sys.argv[1:]
said = sys.stdin.buffer.read().decode("utf-8") if a[-1] == "-" else a[-1]   # Windows에서는 글을 표준 입력으로 받음
open({str(TMP / 'codex.jsonl')!r}, "a").write(json.dumps({{"args": a, "look": os.environ.get("RISE_LOOK"), "stdin": len(said) if a[-1] == "-" else 0}}) + "\\n")
def out(d): print(json.dumps(d), flush=True)
print("WARNING: not json")
out({{"type": "item.started", "item": {{"id": "i1", "type": "command_execution", "command": "ls"}}}})
out({{"type": "item.completed", "item": {{"id": "i1", "type": "command_execution", "aggregated_output": "x" * 200000, "exit_code": 0}}}})
out({{"type": "item.completed", "item": {{"id": "i2", "type": "web_search", "query": "launch"}}}})
if "FAIL" in said:
    out({{"type": "turn.failed", "error": {{"message": "no quota"}}}}); sys.exit(1)
out({{"type": "turn.completed", "usage": {{"input_tokens": 10, "output_tokens": 3}}}})
open(a[a.index("-o") + 1], "w").write("gpt answer")
""")
(BIN / "codex").chmod(0o755)
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from topg import agent, app, chats, council, winos
if winos.WIN:   # sh 스크립트를 못 띄우는 Windows: 가짜 codex를 Python으로 부름
    winos.argv = lambda cmd, real=winos.argv: [sys.executable, str(BIN / "codex"), *cmd[1:]] if cmd[0] == "codex" else real(cmd)

OPUS = "claude-opus-5-5"
SEEN, BEHAVE, ASKS = [], {}, {"reply": "COMPLETE"}


async def fake_run(history, session=None, conv="", voice=False, model="", who=None, log=True, effort="", take=None, extra="", folder="", look=False):
    text = history[-1]["content"]
    kind = "sum" if text.startswith("# Council summary") else "pane"
    SEEN.append({"kind": kind, "prompt": text, "effort": effort, "look": look, "conv": conv, "t": time.monotonic(), "model": model})
    how = BEHAVE.get(effort if kind == "pane" else "sum", {})
    yield {"type": "text", "v": "thinking aloud"}
    yield {"type": "tool", "id": "t1", "name": "Read", "args": "{}"}
    yield {"type": "tool_result", "id": "t1", "v": "ok", "error": False}
    for c in f"{kind} {effort}":
        yield {"type": "text", "v": c}
    await asyncio.sleep(how.get("sleep", 0.2))
    if how.get("fail"):
        raise RuntimeError("boom")
    yield {"type": "usage", "v": {"in": 5, "out": 2}}
    yield {"type": "final", "v": f"{kind} {effort}"}


async def fake_ask(prompt, model="", effort="", timeout=0):
    SEEN.append({"kind": "check", "prompt": prompt})
    if ASKS.get("sleep"):
        await asyncio.sleep(ASKS["sleep"])
    return ASKS["reply"]


async def fake_fit(m, e):
    return m, e

real_fit = chats.fit   # test_efforts가 진짜를 봄
agent.run, agent.ask, chats.fit, chats.connected = fake_run, fake_ask, fake_fit, lambda: ["claude", "gpt"]
chats.main_brain = lambda: (OPUS, "medium")
agent.log_turn = lambda q, a: LOGGED.append(q)
LOGGED = []


def room(*efforts, gpt=False):
    SEEN.clear(); BEHAVE.clear(); LOGGED.clear(); ASKS.clear(); ASKS["reply"] = "COMPLETE"
    c = chats.get(str(uuid.uuid4()), create=True)
    c.kind, c.title = "council", "Council"
    c.agents = council.number(chats.make_agents([{"model": OPUS, "effort": e} for e in efforts] + ([{"model": "gpt-6", "effort": "high"}] if gpt else [])))
    return c


def panes(c):
    return [m for m in c.messages if m["role"] == "agent"]


async def test_parallel():
    c = room("low", "high", "max", gpt=True)
    assert [a["name"] for a in c.agents] == ["Claude Opus 5.5 (1)", "Claude Opus 5.5 (2)", "Claude Opus 5.5 (3)", "gpt-6"], c.agents
    chats.start(c, "Launch?", False)
    task = c.task
    await task
    ps = [s for s in SEEN if s["kind"] == "pane"]
    assert max(s["t"] for s in ps) - min(s["t"] for s in ps) < 0.15, "동시에 시작"
    assert [s["effort"] for s in ps] == ["low", "high", "max"] and all(s["look"] for s in SEEN if s["kind"] != "check")
    assert len({s["conv"] for s in ps}) == 3 and all("pane" not in s["prompt"] for s in ps), "서로의 답을 못 봄"
    assert [m["role"] for m in c.messages] == ["user", "agent", "agent", "agent", "agent", "assistant"]
    assert [m["content"] for m in panes(c)] == ["pane low", "pane high", "pane max", "gpt answer"]
    assert [m["effort"] for m in panes(c)] == ["low", "high", "max", "high"] and panes(c)[3]["tokens"] == {"in": 10, "out": 3, "cached": 0}
    s = next(x for x in SEEN if x["kind"] == "sum")["prompt"]
    assert all(m["content"] in s for m in panes(c)) and c.messages[-1]["checked"] and LOGGED == ["[Council] Launch?"]
    assert c.title == "Launch?"
    ev = [e for e in c.events if e["type"] == "pane" and e["id"] == c.agents[0]["id"]]
    assert ev[0]["e"]["type"] == "start" and ev[-1]["e"] == {"type": "end", "state": "done", "secs": 0}
    assert len([e for e in ev if e["e"]["type"] == "text"]) <= 3, "글 조각을 모아 보냄"
    names = [e["e"].get("name") for e in c.events if e["type"] == "pane" and e["id"] == c.agents[3]["id"] and e["e"]["type"] == "tool"]
    assert names == ["Bash", "WebSearch"], names
    cx = json.loads((TMP / "codex.jsonl").read_text().splitlines()[-1])
    assert "--json" in cx["args"] and cx["args"][cx["args"].index("-s") + 1] == "read-only" and cx["look"] == "1"
    assert any("RISE_LOOK" in a for a in cx["args"]) and 'model_reasoning_effort="high"' in cx["args"]
    # 다음 질문: 자기 답과 정리만 기억
    chats.start(c, "Why?", False)
    await c.task
    p = [x for x in SEEN if x["kind"] == "pane"][3]["prompt"]
    assert "pane low" in p and "sum medium" in p and "pane high" not in p and "gpt answer" not in p
    json.loads((chats.DATA / f"{c.id}.json").read_text())


async def test_full_text():
    c = room("low")
    long = "가" * 60000 + "END"
    old = agent.run
    async def run(h, *a, **k):
        SEEN.append({"kind": "sum" if h[-1]["content"].startswith("# Council summary") else "pane", "prompt": h[-1]["content"]})
        yield {"type": "final", "v": long}
    agent.run = run
    chats.start(c, "q", False)
    await c.task
    agent.run = old
    assert long in next(x for x in SEEN if x["kind"] == "sum")["prompt"] and long in next(x for x in SEEN if x["kind"] == "check")["prompt"]
    # 긴 글은 Codex에 표준 입력으로 (명령 한 줄에 다 들어가지 않음)
    text, err = await chats.cli_ask("gpt", long, "gpt-6", "low", look=True)
    assert (text, err) == ("gpt answer", False) and json.loads((TMP / "codex.jsonl").read_text().splitlines()[-1])["stdin"] == len(long)


async def test_failures():
    c = room("low", "high", gpt=True)
    BEHAVE["high"] = {"fail": True}
    chats.start(c, "FAIL please", False)   # 가짜 codex도 실패
    await c.task
    assert [m["state"] for m in panes(c)] == ["done", "error", "error"]
    assert "boom" in panes(c)[1]["error"] and "no quota" in panes(c)[2]["error"] and panes(c)[1]["content"] != ""
    s = next(x for x in SEEN if x["kind"] == "sum")["prompt"]
    assert "Claude Opus 5.5 (2), gpt-6" in s and "pane high" not in s
    c = room("low")
    BEHAVE["low"] = {"fail": True}
    chats.start(c, "q", False)
    await c.task
    assert [m["role"] for m in c.messages] == ["user", "agent"] and not [x for x in SEEN if x["kind"] == "sum"]
    BEHAVE.clear()
    await app.chat_retry(c.id)
    await c.task
    assert [m["role"] for m in c.messages] == ["user", "agent", "assistant"] and panes(c)[0]["state"] == "done"


async def test_stop_and_wrap():
    c = room("low", "high")
    BEHAVE["high"] = {"sleep": 30}
    chats.start(c, "q", False)
    assert not council.wrap_up(c), "끝난 답이 없으면 안 됨"
    await asyncio.sleep(0.5)
    c.agents = c.agents[:1]   # 답하는 중에 멤버를 바꿔도 이번 질문은 그대로
    assert council.wrap_up(c)
    await asyncio.wait_for(c.task, 3)
    assert [m["state"] for m in panes(c)] == ["done", "skipped"] and c.messages[-1]["role"] == "assistant"
    c = room("low", "high")
    BEHAVE["high"] = {"sleep": 30}
    chats.start(c, "q", False)
    await asyncio.sleep(0.5)
    await app.chat_stop(c.id)
    await asyncio.wait_for(asyncio.gather(c.task, return_exceptions=True), 3)
    assert [m["state"] for m in panes(c)] == ["done", "stopped"] and panes(c)[1]["content"] == "pane high" and not c.running
    assert c.events[-1]["type"] == "done" and not council.wrap_up(c)
    # 대조하는 중에 멈춰도 정리는 남음
    c = room("low")
    ASKS["sleep"] = 30
    chats.start(c, "q", False)
    await asyncio.sleep(1)
    c.task.cancel()
    await asyncio.gather(c.task, return_exceptions=True)
    assert c.messages[-1]["content"] == "sum medium" and c.messages[-1]["checked"] is False


async def test_continue():
    """멈춘 뒤 이어서 하기: 답을 마친 멤버는 다시 묻지 않고, 못 마친 멤버만. 정리하다 멈췄으면 정리만."""
    c = room("low", "high"); BEHAVE["high"] = {"sleep": 30}
    chats.start(c, "q", False); await asyncio.sleep(0.5); await app.chat_stop(c.id); await asyncio.gather(c.task, return_exceptions=True)
    assert [(m["state"], bool(m["tools"])) for m in panes(c)] == [("done", True), ("stopped", True)] and chats.unfinished(c), panes(c)
    BEHAVE.clear(); SEEN.clear(); await app.chat_continue(c.id); d = c.detail(); assert [m["role"] for m in d["messages"]] == ["user"]; await c.task
    assert [x["effort"] for x in SEEN if x["kind"] == "pane"] == ["high"] and [m["role"] for m in c.messages] == ["user", "agent", "agent", "assistant"], SEEN
    ev = [e["e"] for e in c.events if e["type"] == "pane" and e["id"] == c.agents[0]["id"]]
    assert ev[0]["type"] == "start" and ev[-1] == {"type": "end", "state": "done", "secs": 0} and any(e.get("v") == "pane low" for e in ev), "끝난 답이 화면에서 사라짐"
    assert not chats.unfinished(c) and not (chats.DATA / f"{c.id}.live").exists()
    c = room("low"); BEHAVE["sum"] = {"sleep": 30}
    chats.start(c, "q", False); await asyncio.sleep(0.6); await app.chat_stop(c.id); await asyncio.gather(c.task, return_exceptions=True)
    m = c.messages[-1]; assert m["cut"] == "stopped" and m["role"] == "assistant" and m["content"] == "sum medium", m
    BEHAVE.clear(); SEEN.clear(); await app.chat_continue(c.id); await c.task
    assert [x["kind"] for x in SEEN] == ["sum", "check"] and [m["role"] for m in c.messages] == ["user", "agent", "assistant"] and "cut" not in c.messages[-1]


async def test_crash():
    """답하는 중에 앱이 갑자기 꺼짐: 멤버마다 거기까지의 답이 남음."""
    c = room("low", "high"); BEHAVE["high"] = {"sleep": 30}
    chats.start(c, "q", False); await asyncio.sleep(0.5)
    f = chats.DATA / f"{c.id}.live"; kept, log = (chats.DATA / f"{c.id}.json").read_text(), f.read_text()
    await app.chat_stop(c.id); await asyncio.gather(c.task, return_exceptions=True)
    (chats.DATA / f"{c.id}.json").write_text(kept); f.write_text(log); del chats.CHATS[c.id]; chats.load_all(); c = chats.CHATS[c.id]
    assert [(m["state"], m["content"], m["tools"][0]["say"]) for m in panes(c)] == [("done", "pane low", "thinking aloud"), ("stopped", "pane high", "thinking aloud")], panes(c)
    assert not f.exists()


async def test_war():
    """War Room: 멈춘 멤버부터 이어서. 앞에서 말한 멤버는 다시 부르지 않고, 오류 난 멤버의 까닭은 기록에 남음."""
    c = room("low", "high", "max"); c.kind = "war"; BEHAVE["high"] = {"sleep": 30}
    real, chats.moderate = chats.moderate, lambda chat, goal: asyncio.sleep(0, (True, ""))
    try:
        chats.start(c, "goal", False); await asyncio.sleep(0.6); await app.chat_stop(c.id); await asyncio.gather(c.task, return_exceptions=True)
        assert [(m["content"], m.get("cut")) for m in panes(c)] == [("pane low", None), ("pane high", "stopped")], panes(c)
        BEHAVE.clear(); BEHAVE["max"] = {"fail": True}; SEEN.clear(); await app.chat_continue(c.id); await c.task
        assert [x["effort"] for x in SEEN] == ["high", "max", "medium"] and "The user's goal for this discussion: goal" in SEEN[0]["prompt"], SEEN
        assert panes(c)[-1]["error"] == "RuntimeError: boom" and panes(c)[-1]["cut"] == "error" and c.messages[-1]["role"] == "assistant" and not chats.unfinished(c), panes(c)[-1]
        await app.chat_retry(c.id); await asyncio.sleep(0.05); assert [m["content"] for m in c.messages] == ["goal"], "다시 시도가 '이어서' 줄을 새 질문으로 봄"
        await c.task
    finally:
        chats.moderate = real


async def test_check():
    c = room("low")
    ASKS["reply"] = "### Also\n- one more"
    chats.start(c, "q", False)
    await c.task
    assert c.messages[-1]["content"] == "sum medium\n\n### Also\n- one more" and c.messages[-1]["checked"]
    c = room("low")
    ASKS["reply"] = ""
    chats.start(c, "q", False)
    await c.task
    assert c.messages[-1]["content"] == "sum medium" and c.messages[-1]["checked"] is False


async def test_look():
    ok = lambda t, **i: agent.look_ok(t, i, str(TMP / "vault"))
    for t, i in (("Read", {}), ("WebSearch", {}), ("Bash", {"command": "ls"}), ("mcp__mac__google", {"method": "GET"})):
        assert await ok(t, **i), t
    for t, i in (("Write", {"file_path": str(TMP / "vault/wiki/a.md")}), ("Edit", {}), ("Bash", {"command": "rm a"}), ("Bash", {"command": "echo a > b"}),
                 ("mcp__mac__google", {"method": "POST"}), ("mcp__mac__schedule_task", {}), ("mcp__mac__call_user", {}), ("mcp__mac__peekaboo", {}),
                 ("mcp__notion__notion-create-pages", {}), ("NotebookEdit", {}), ("SomethingNew", {})):
        assert not await ok(t, **i), t
    r = await app.ask_card("x-pane", "mcp__notion__notion-create-pages", {})   # 멤버 이름은 대화가 아님: 물어볼 곳이 없어 거절
    assert not r["ok"]


class Req:
    headers = {"content-type": "application/json", "x-rise": "1"}
    def __init__(self, b): self.b = b
    async def json(self): return self.b


async def test_members():
    c = await app.council_create(cid := str(uuid.uuid4()))
    assert c["kind"] == "council" and c["agents"]
    a = (await app.chat_rename(cid, Req({"agents": [{"model": OPUS, "effort": "low"}, {"model": OPUS, "effort": "high"}]})))["agents"]
    assert [(x["name"], x["effort"]) for x in a] == [("Claude Opus 5.5 (1)", "low"), ("Claude Opus 5.5 (2)", "high")]
    b = (await app.chat_rename(cid, Req({"agents": [{"id": a[0]["id"], "model": OPUS, "effort": "max"}, {"id": a[1]["id"]}], "full": True})))
    assert [(x["id"], x["effort"]) for x in b["agents"]] == [(a[0]["id"], "max"), (a[1]["id"], "high")] and not b["full"]
    d = (await app.chat_rename(cid, Req({"agents": [{"id": a[0]["id"], "model": "gpt-6", "effort": "low", "name": "GPT-6"}, {"id": a[1]["id"]}]})))["agents"]
    assert [(x["name"], x["provider"]) for x in d] == [("GPT-6", "gpt"), ("Claude Opus 5.5", "claude")], d
    assert len((await app.chat_rename(cid, Req({"agents": [{"model": OPUS}] * 12})))["agents"]) == 8


async def test_efforts():
    """effort를 안 받는 모델(Haiku 4.5)에는 effort를 붙이지 않고, 계정 목록이 새로 알려 준 effort는 받음."""
    H, old = "claude-haiku-4-5", dict(chats.LISTS)
    old_models, old_on = app.brain_models, chats.connected
    chats.LISTS.update(claude=[{"model": OPUS, "efforts": ["low", "medium", "high"]}, {"model": H, "efforts": []}],
                       gpt=[{"model": "gpt-9", "supportedReasoningEfforts": ["low", "persistent"], "defaultReasoningEffort": "low"}])
    async def lists(b, fresh=False):
        return chats.LISTS[b]
    app.brain_models, chats.connected = lists, lambda: ["claude", "gpt"]
    try:
        assert await real_fit(H, "high") == (H, "") and await real_fit(OPUS, "high") == (OPUS, "high")
        assert await real_fit("gpt-9", "persistent") == ("gpt-9", "persistent")
        a = chats.make_agents([{"model": H, "effort": "max"}, {"model": "gpt-9", "effort": "persistent"}, {"model": OPUS, "effort": 'x"y'}])
        assert [x["effort"] for x in a] == ["", "persistent", "medium"], a
        chats.LISTS["claude"] = [{"model": OPUS, "efforts": []}, {"model": H, "efforts": []}]   # 아무 모델도 안 알려 줌: 모르는 것
        assert not chats.no_effort(H) and await real_fit(H, "high") == (H, "high")
    finally:
        chats.LISTS.update(old)
        app.brain_models, chats.connected = old_models, old_on


async def main():
    chats.LOOP = asyncio.get_running_loop()
    for name, f in list(globals().items()):
        if name.startswith("test_"):
            await f()
            print("ok", name)

asyncio.run(main())
import shutil
shutil.rmtree(TMP)
print("council 점검 통과")
