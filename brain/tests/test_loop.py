"""코딩 루프 (loop.py): 지휘 → 코딩 → 검토 → 검증. 가짜 모델로, 진짜 폴더와 진짜 git 스냅샷에서. 구독을 쓰지 않음.
python brain/tests/test_loop.py"""
import asyncio, json, os, sys, tempfile, uuid
from pathlib import Path

TMP = Path(tempfile.mkdtemp(prefix="topg-loop-")).resolve()
for d in ("home", "vault", "data", "Desktop", "code/app"):
    (TMP / d).mkdir(parents=True)
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from topg import agent, app, chats, loop, projects

OPUS, F = "claude-opus-5-5", TMP / "code/app"
SAY, SEEN, LIVE_NOW, PEAK = {}, [], [0], [0]
JOBS = {"the conductor": "lead", "the coder": "code", "a reviewer": "review", "the verifier": "verify"}
SESS = {}


async def fake_run(history, session=None, conv="", voice=False, model="", who=None, log=True, effort="", take=None, extra="", folder="", look=False):
    """SAY[역할] = 차례로 할 말. 글 앞의 "tool:이름 "은 도구를 쓴 것, "write:글 "은 파일을 고친 것."""
    text = history[-1]["content"]
    job = SESS.get(session) or next(v for k, v in JOBS.items() if f"You are " in text and k in text.split("\nThe team")[0])
    SEEN.append({"job": job, "look": look, "prompt": text, "resumed": bool(session), "conv": conv, "effort": effort, "folder": folder})
    LIVE_NOW[0] += 1; PEAK[0] = max(PEAK[0], LIVE_NOW[0])
    try:
        await asyncio.sleep(0.05)
        lines = SAY[job]; say = lines.pop(0) if len(lines) > 1 else lines[0]
        if say == "HANG":
            await asyncio.sleep(60)
        if say == "BOOM":
            yield {"type": "error", "v": "no quota"}; yield {"type": "final", "v": ""}; return
        if say.startswith("write:"):
            w, say = say[6:].split(" ", 1); assert not look, "읽기만 하는 멤버가 고침"
            (Path(folder) / "a.py").write_text(w + "\n")
            yield {"type": "tool", "id": "w", "name": "Edit", "args": "{}"}; yield {"type": "tool_result", "id": "w", "v": "ok", "error": False}
        if say.startswith("tool:"):
            n, say = say[5:].split(" ", 1)
            yield {"type": "tool", "id": "t", "name": n, "args": "{}"}; yield {"type": "tool_result", "id": "t", "v": "ok", "error": False}
            if take:
                take()
        yield {"type": "text", "v": say}
        yield {"type": "usage", "v": {"in": 10, "out": 1, "cached": 5}}
        sid = session or str(uuid.uuid4()); SESS[sid] = job
        yield {"type": "session", "id": sid}
        yield {"type": "final", "v": say}
    finally:
        LIVE_NOW[0] -= 1


async def fake_fit(m, e):
    return m, e

agent.run, agent.has_session, chats.fit, chats.connected = fake_run, lambda s: s in SESS, fake_fit, lambda: ["claude", "gpt"]
chats.main_brain = lambda: (OPUS, "medium")
agent.log_turn = lambda q, a: None
P = projects.create("app", "", str(F))


def room(reviewers=1, verifier=True, rounds=3, **say):
    SEEN.clear(); SESS.clear(); PEAK[0] = 0; (F / "a.py").write_text("old\n")
    SAY.clear(); SAY.update({"lead": ["Brief\nVERDICT: CODE", "Report"], "code": ["write:new Changed a.py"], "review": ["fine\nVERDICT: OK"],
                             "verify": ["tool:Bash ran it\n**VERDICT: PASS**"]}, **say)
    c = chats.get(str(uuid.uuid4()), create=True)
    c.kind, c.project, c.rounds = "code", P, rounds
    c.agents = [a for r in ["code"] + ["review"] * reviewers + ["verify"] * verifier for a in loop.one_of({"model": OPUS, "effort": "low"}, r)]
    return c


async def go(c, text="Change it"):
    chats.start(c, text, False)
    await asyncio.wait_for(asyncio.shield(c.task), 20)
    return c.messages[-1]

jobs = lambda: [s["job"] for s in SEEN]


async def test_pass():
    c = room(reviewers=3); m = await go(c)
    assert jobs() == ["lead", "code", "review", "review", "review", "verify", "lead"], jobs()
    assert m["role"] == "assistant" and m["loop"] == {"result": "pass", "rounds": 1} and m["content"] == "Report" and m["usage"]["in"] == 70, m
    assert PEAK[0] == 3, "검토가 동시에 돌지 않음"
    assert [s["look"] for s in SEEN] == [True, False, True, True, True, False, True], "고칠 수 있는 것은 코딩(과 돌려 보는 검증)만"
    assert all("+new" in s["prompt"] and "-old" in s["prompt"] for s in SEEN if s["job"] == "review"), "검토에게 진짜 차이를 보여 줌"
    assert len({s["conv"] for s in SEEN if s["job"] == "review"}) == 3 and "passed" in SEEN[-1]["prompt"] and "a.py" in SEEN[-1]["prompt"]
    a = [x for x in c.messages if x["role"] == "agent"]
    assert [x["job"] for x in a] == ["lead", "code", "review", "review", "review", "verify"] and not any("VERDICT" in x["content"] for x in c.messages)
    assert a[-1]["verdict"] == "PASS" and c.session == "" and c.messages[0]["snap"]
    assert SEEN[-1]["resumed"] and "The user's request" not in SEEN[-1]["prompt"], "이어 말하는 멤버에게 앞 글을 또 보냄"


async def test_loop_back():
    """검토가 고치라 하면 검증 전에 다시 코딩, 검증이 떨어지면 다시 코딩, 그다음 통과."""
    c = room(lead=["B\nVERDICT: CODE", "fix 1\nVERDICT: CODE", "fix 2\nVERDICT: CODE", "Report"], code=["write:one x", "write:two x", "write:three x"],
             review=["bad\nVERDICT: FIX", "ok\nVERDICT: OK"], verify=["tool:Bash no\nVERDICT: FAIL", "tool:Bash yes\nVERDICT: PASS"])
    m = await go(c)
    assert jobs() == ["lead", "code", "review", "lead", "code", "review", "verify", "lead", "code", "review", "verify", "lead"], jobs()
    assert m["loop"] == {"result": "pass", "rounds": 3} and (F / "a.py").read_text() == "three\n"
    second = [s for s in SEEN if s["job"] == "code"][1]
    assert "fix 1" in second["prompt"] and "bad" in second["prompt"] and second["resumed"] and "Change it" not in second["prompt"]


async def test_never_passes():
    c = room(rounds=2, lead=["B\nVERDICT: CODE", "again\nVERDICT: CODE", "All done and passed!"], review=["bad\nVERDICT: FIX"], verify=["tool:Bash no\nVERDICT: FAIL"], code=["write:1 x", "write:2 x"])
    m = await go(c)
    assert m["loop"] == {"result": "fail", "rounds": 2} and jobs() == ["lead", "code", "review", "lead", "code", "review", "verify", "lead"], (m, jobs())
    assert "did NOT pass" in SEEN[-1]["prompt"]


async def test_honest():
    c = room(verify=["Looks right to me\nVERDICT: PASS"]); assert (await go(c))["loop"]["result"] == "unsure", "아무것도 안 돌리고 통과"
    c = room(verify=["tool:Bash hm"]); assert (await go(c))["loop"]["result"] == "unsure", "판정 없는 것을 통과로 침"
    c = room(verify=["BOOM"]); m = await go(c); assert m["loop"]["result"] == "unsure" and m["content"] == "Report"
    assert sum(e["type"] == "error" for e in c.events) == 1, "오류가 두 번 보임"
    c = room(verifier=False); assert (await go(c))["loop"]["result"] == "reviewed"
    c = room(verifier=False, reviewers=0); assert (await go(c))["loop"]["result"] == "coded"
    c = room(verifier=False, review=["BOOM"]); assert (await go(c))["loop"]["result"] == "coded", "못 받은 검토를 검토로 침"
    c = room(code=["Done, I changed everything"]); m = await go(c); assert "review" not in jobs() and "No file in the project" in SEEN[-1]["prompt"], jobs()
    c = room(code=["BOOM"]); m = await go(c); assert m["loop"]["result"] == "fail" and jobs() == ["lead", "code", "lead"]
    c = room(lead=["B\nVERDICT: CODE", "BOOM"]); m = await go(c); assert m["loop"]["result"] == "pass" and m["content"] == "Changed a.py", m


async def test_stops():
    c = room(lead=["It is a cart.\nVERDICT: ANSWER"]); m = await go(c, "What is this?")
    assert jobs() == ["lead"] and m == {**m, "role": "assistant", "content": "It is a cart."} and "loop" not in m and [x["role"] for x in c.messages] == ["user", "assistant"]
    c = room(lead=["1. plan\nVERDICT: CODE"]); c.plan = True; m = await go(c); assert jobs() == ["lead"] and m["content"] == "1. plan" and (F / "a.py").read_text() == "old\n"
    c = room(lead=["B\nVERDICT: CODE", "Which one?\nVERDICT: STOP", "Report"], review=["bad\nVERDICT: FIX"]); assert (await go(c))["loop"] == {"result": "ask", "rounds": 1}
    c = room(lead=["No rg here, so I cannot brief the coder."]); await go(c); assert jobs()[:2] == ["lead", "code"], "판정 없는 말을 답으로 침"
    c = room(lead=["VERDICT: ANSWER", "A cart."]); m = await go(c); assert jobs() == ["lead", "lead"] and m["content"] == "A cart." and len(c.messages) == 2, c.messages
    c = room(lead=["BOOM"]); await go(c); assert jobs() == ["lead"] and c.messages[-1]["error"] == "no quota"
    c = room(reviewers=2, review=["HANG"]); chats.start(c, "x", False)
    while "review" not in jobs():
        await asyncio.sleep(0.02)
    await asyncio.sleep(0.1); c.task.cancel(); await asyncio.sleep(0.1)
    assert not c.running and LIVE_NOW[0] == 0 and any(e["type"] == "stopped" for e in c.events), "멈춰도 검토가 남아 돎"


async def test_heard():
    c = room(code=["tool:Bash write"]); chats.start(c, "x", False)
    while "code" not in jobs():
        await asyncio.sleep(0.01)
    chats.inject(c, "Also keep it blue"); await asyncio.wait_for(asyncio.shield(c.task), 20)
    assert "Also keep it blue" in next(s for s in SEEN if s["job"] == "verify")["prompt"] and [m["role"] for m in c.messages].count("user") == 2


def test_setup():
    c = chats.get(str(uuid.uuid4()), create=True); c.kind = "code"
    loop.change(c, {"loop": True}); r = [(a["role"], a["provider"]) for a in c.agents]
    assert r == [("code", "claude"), ("review", "gpt"), ("verify", "claude")], r
    ids = {a["role"]: a["id"] for a in c.agents}
    loop.change(c, {"agents": [{"id": ids["code"], "model": "claude-sonnet-5-5", "effort": "high"}, {"id": ids["review"]}, {"model": OPUS, "role": "review"}], "rounds": 99})
    assert [(a["role"], a["model"]) for a in c.agents][0] == ("code", "claude-sonnet-5-5") and c.agents[0]["id"] == ids["code"] and len(c.agents) == 3 and c.rounds == loop.TOP
    loop.change(c, {"agents": [{"model": OPUS, "role": "verify"}] * 2 + [{"model": OPUS, "role": "review"}] * 5 + [{"model": OPUS, "role": "boss"}, "junk"]})
    assert [a["role"] for a in c.agents] == ["code", "review", "review", "review", "verify"], c.agents
    loop.change(c, {"loop": False}); assert c.agents == []
    d = chats.get(str(uuid.uuid4()), create=True); d.kind = "code"; loop.change(d, {"loop": True})
    assert len(d.agents) == 5 and loop.saved_rounds() == loop.TOP, "지난 구성을 기억하지 않음"
    old = chats.get(str(uuid.uuid4()), create=True); old.kind, old.agents = "code", chats.make_agents([OPUS, "gpt-6"])   # 1.0.8에서 부른 에이전트
    assert [a["role"] for a in old.detail()["agents"]] == ["code", "review", "review"]
    d.save(); assert json.loads((chats.DATA / f"{d.id}.json").read_text())["rounds"] == loop.TOP
    assert loop.verdict("a VERDICT: PASS b\nVERDICT: FAIL\nx\n> **VERDICT: PASS**", "PASS", "FAIL")[1] == "PASS" and loop.verdict("VERDICT: MAYBE", "PASS")[1] == ""
    assert loop.verdict("Fine. `VERDICT: ANSWER`", "ANSWER") == ("Fine.", "ANSWER") and loop.verdict("I end with VERDICT: PASS when it works", "PASS")[1] == ""


async def main():
    await test_pass(); await test_loop_back(); await test_never_passes(); await test_honest(); await test_stops(); await test_heard()

test_setup(); asyncio.run(main())
print("코딩 루프 점검 통과")
