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


async def fake_run(history, session=None, conv="", voice=False, model="", who=None, log=True, effort="", take=None, extra="", folder="", look=False, steps=40):
    """SAY[역할] = 차례로 할 말. 글 앞의 "tool:이름 "은 도구를 쓴 것, "write:글 "은 파일을 고친 것. "HALF"는 일하다 만 것 (멈출 때까지 기다림),
    "LIMIT"는 일하다 오류로 끝난 것."""
    text = history[-1]["content"]
    job = SESS.get(session) or next(v for k, v in JOBS.items() if f"You are " in text and k in text.split("\nThe team")[0])
    SEEN.append({"job": job, "look": look, "prompt": text, "resumed": bool(session), "conv": conv, "effort": effort, "folder": folder, "steps": steps, "session": session})
    LIVE_NOW[0] += 1; PEAK[0] = max(PEAK[0], LIVE_NOW[0])
    try:
        await asyncio.sleep(0.05)
        sid = session or str(uuid.uuid4()); SESS[sid] = job
        yield {"type": "session", "id": sid}   # 진짜처럼 시작하자마자
        lines = SAY[job]; say = lines.pop(0) if len(lines) > 1 else lines[0]
        if say == "HANG":
            await asyncio.sleep(60)
        if say in ("HALF", "LIMIT"):
            yield {"type": "thinking", "v": "hm"}; yield {"type": "text", "v": "First I look"}
            yield {"type": "tool", "id": "h1", "name": "Bash", "args": '{"command": "npm test"}'}; yield {"type": "tool_result", "id": "h1", "v": "3 failed", "error": False}
            yield {"type": "text", "v": "Now I fix"}
            if say == "LIMIT":
                yield {"type": "error", "v": "usage limit"}; yield {"type": "final", "v": "Now I fix"}; return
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
    c = room(verifier=False); assert (await go(c))["loop"]["result"] == "reviewed"
    c = room(verifier=False, reviewers=0); assert (await go(c))["loop"]["result"] == "coded"
    c = room(code=["Done, I changed everything"]); m = await go(c); assert "review" not in jobs() and "No file in the project" in SEEN[-1]["prompt"], jobs()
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


async def until(ok, what=""):
    for _ in range(500):
        if ok():
            return
        await asyncio.sleep(0.01)
    raise AssertionError(f"오지 않음: {what} {jobs()}")


async def stop(c):
    c.task.cancel(); await asyncio.gather(c.task, return_exceptions=True); await asyncio.sleep(0.02)


async def on(c, text=""):
    """이어서 하기 (text: 버튼 대신 입력창에 친 말)."""
    SEEN.clear(); chats.start(c, text, False) if text else chats.go_on(c)
    await asyncio.wait_for(asyncio.shield(c.task), 20)
    return c.messages[-1]


def reopened(c):
    """앱을 껐다 켬: 저장된 파일에서 다시 읽음."""
    del chats.CHATS[c.id]; chats.load_all(); return chats.CHATS[c.id]


async def test_continue():
    """어느 단계에서 멈춰도: 하던 것이 기록에 남고, 그 단계가 표시되고, 이어서 하면 바로 그 단계부터 (끝난 단계는 다시 하지 않음)."""
    fine = {"lead": ["B\nVERDICT: CODE", "Report"], "code": ["write:new x"], "review": ["ok\nVERDICT: OK"], "verify": ["tool:Bash ran\nVERDICT: PASS"]}
    after = {"lead": ["lead", "code", "review", "verify", "lead"], "code": ["code", "review", "verify", "lead"], "review": ["review", "verify", "lead"], "verify": ["verify", "lead"]}
    for step in after:
        for again in ("button", "typed", "restart"):
            c = room(**{**fine, step: ["HALF"] + fine[step]}); chats.start(c, "Change it", False)
            await until(lambda: step in jobs() and (len(SAY["review"]) == 1 if step == "review" else any(e.get("v") == "Now I fix" for e in c.events)), step)
            assert c.detail()["at"] == {"step": step, "round": 0 if step == "lead" else 1, "rounds": 3} and [m["role"] for m in c.detail()["messages"]] == ["user"]
            half = SEEN[-1]; await asyncio.sleep(0.05); await stop(c)
            if step != "review":   # 검토는 끝난 것만 보여 줌
                m = c.messages[-1]
                assert m["job"] == step and m["cut"] == "stopped" and m["content"] == "Now I fix" and m["thinking"] == "hm", m
                assert m["tools"] == [{"id": "h1", "name": "Bash", "args": '{"command": "npm test"}', "out": "3 failed", "say": "First I look", "err": False}], m["tools"]
            c = reopened(c) if again == "restart" else c
            d = c.detail(); assert d["at"]["step"] == step and not d["running"] and chats.unfinished(c), "멈춘 단계가 칠해지지 않음"
            m = await on(c, "Continue." if again == "typed" else "")
            assert jobs() == after[step], (step, again, jobs())
            assert m["loop"] == {"result": "pass", "rounds": 1} and "at" not in c.detail() and not c.at, m
            first = SEEN[0]
            assert first["session"] in SESS and first["resumed"] and "You were stopped" in first["prompt"] and "go on from exactly there" in first["prompt"], first["prompt"]
            assert (F / "a.py").read_text() == "new\n" and not (chats.DATA / f"{c.id}.live").exists()
    # 세션을 이을 수 없으면 (GPT·Gemini, 지워진 세션) 어디까지 했는지를 글로
    c = room(code=["HALF", "write:new x"]); chats.start(c, "Change it", False)
    await until(lambda: any(e.get("v") == "Now I fix" for e in c.events)); await stop(c); SESS.clear(); await on(c)
    p = SEEN[0]["prompt"]; assert not SEEN[0]["resumed"] and "- Bash npm test" in p and "Change it" in p and "Brief" in p, p


async def test_error_waits():
    """오류로 끝난 단계: 까닭과 한 데까지 남기고 그 단계에서 기다림. 건너뛰고 끝난 척하지 않음."""
    for step, left in (("code", ["code", "review", "verify", "lead"]), ("verify", ["verify", "lead"]), ("review", ["review", "verify", "lead"])):
        good = {"code": "write:new x", "verify": "tool:Bash y\nVERDICT: PASS", "review": "ok\nVERDICT: OK"}[step]
        c = room(**{step: ["LIMIT", good]}); m = await go(c)
        assert m["job"] == step and m["error"] == "usage limit" and sum(e["type"] == "error" for e in c.events) == 1 and c.detail()["at"]["step"] == step, (step, m)
        assert step == "review" or (m["cut"] == "error" and m["tools"][0]["out"] == "3 failed"), m
        assert (await on(c))["loop"]["result"] == "pass" and jobs() == left, jobs()
    c = room(reviewers=3, review=["ok\nVERDICT: OK", "BOOM", "ok\nVERDICT: OK"]); assert (await go(c))["loop"]["result"] == "pass", "검토 하나가 못 해도 나머지로"


async def test_reviewers_continue():
    """검토 셋 중 하나만 끝났을 때 멈춤: 이어서 하면 못 끝낸 둘만."""
    c = room(reviewers=3, review=["bad\nVERDICT: FIX", "HANG", "HANG", "ok\nVERDICT: OK"], lead=["B\nVERDICT: CODE", "again\nVERDICT: CODE", "Report"], code=["write:one x", "write:two x"])
    chats.start(c, "x", False); await until(lambda: any(m.get("job") == "review" for m in c.messages) and len(SAY["review"]) == 1); await stop(c)   # 둘이 멈춰 있기 시작한 뒤에 (느린 PC에서는 아직 시작 전일 수 있음)
    m = await on(c); assert jobs()[:4] == ["review", "review", "lead", "code"] and m["loop"] == {"result": "pass", "rounds": 2}, (jobs(), m)


async def test_new_words():
    """멈춘 뒤에 다른 말을 하면: 물음이면 답만 하고 일은 그대로 멈춰 있음, 이으라는 말이면 그 자리에서, 새 일이면 새로."""
    c = room(code=["HALF", "write:new x"], lead=["B\nVERDICT: CODE", "Not yet: half done.\nVERDICT: ANSWER", "Going on.\nVERDICT: CONTINUE", "Report"])
    chats.start(c, "Change it", False); await until(lambda: any(e.get("v") == "Now I fix" for e in c.events)); await stop(c)
    m = await on(c, "Did you finish?"); assert jobs() == ["lead"] and m["content"] == "Not yet: half done." and c.detail()["at"]["step"] == "code", m
    m = await on(c, "ok then finish it, but in blue"); assert jobs() == ["lead", "code", "review", "verify", "lead"] and "in blue" in SEEN[1]["prompt"] and SEEN[1]["resumed"], jobs()
    assert m["loop"]["result"] == "pass" and not c.at
    c = room(code=["HALF", "write:new x"]); SAY["lead"] = ["B\nVERDICT: CODE", "B2\nVERDICT: CODE", "Report"]
    chats.start(c, "Change it", False); await until(lambda: any(e.get("v") == "Now I fix" for e in c.events)); await stop(c)
    m = await on(c, "Forget that, make a cart"); assert jobs() == ["lead", "code", "review", "verify", "lead"] and not SEEN[1]["resumed"] and "make a cart" in SEEN[1]["prompt"], jobs()
    assert not c.at and all(loop.GO_ON.fullmatch(x) for x in ("계속", "계속해줘", "이어서 해 주세요", "계속 진행해", "Continue", "please go on!", "continúa", "続けて"))
    assert not any(loop.GO_ON.fullmatch(x) for x in ("계속 이상해", "continue with the red one", "이어폰", "did you finish?", ""))


async def test_until_done():
    """바퀴 수를 정하지 않음(0): 다섯 바퀴를 넘어도 통과할 때까지. 확인 못 함은 끝이 아님. 아무것도 못 바꾸면 멈춤."""
    code, verify = [f"write:{i} x" for i in range(9)], ["tool:Bash no\nVERDICT: FAIL"] * 6 + ["hm\nVERDICT: UNSURE", "tool:Bash yes\nVERDICT: PASS"]
    c = room(rounds=0, code=code, verify=verify, lead=["B\nVERDICT: CODE"] + ["again\nVERDICT: CODE"] * 7 + ["Report"]); m = await go(c)
    assert m["loop"] == {"result": "pass", "rounds": 8} and [e["rounds"] for e in c.events if e["type"] == "loop"][0] == 0, m
    assert "until the goal is reached" in SEEN[4]["prompt"] and all(s["steps"] is None for s in SEEN), "코딩 멤버에게 걸음 수 한도가 있음"
    c = room(rounds=0, code=["write:same x"], verify=["tool:Bash no\nVERDICT: FAIL"], lead=["B\nVERDICT: CODE"] + ["again\nVERDICT: CODE"] * 3 + ["Stuck"]); m = await go(c)
    assert m["loop"] == {"result": "ask", "rounds": 4} and "changed nothing" in SEEN[-1]["prompt"], m
    c = room(rounds=0, reviewers=0, verifier=False, code=["write:1 x", "write:2 x"], lead=["B\nVERDICT: CODE", "more\nVERDICT: CODE", "there\nVERDICT: DONE", "Report"]); m = await go(c)
    assert m["loop"] == {"result": "coded", "rounds": 2} and jobs() == ["lead", "code", "lead", "code", "lead", "lead"], (m, jobs())
    c = room(rounds=0, verify=["tool:Bash no\nVERDICT: FAIL"], lead=["B\nVERDICT: CODE", "Need a key\nVERDICT: STOP", "Report"]); assert (await go(c))["loop"]["result"] == "ask"


async def test_crash():
    """앱이 갑자기 꺼짐 (정리할 틈도 없이): 적어 둔 진행에서 되살림."""
    c = room(code=["HALF", "write:new x"]); chats.start(c, "Change it", False); await until(lambda: any(e.get("v") == "Now I fix" for e in c.events))
    kept, log = (chats.DATA / f"{c.id}.json").read_text(), (chats.DATA / f"{c.id}.live").read_text()
    await stop(c); (chats.DATA / f"{c.id}.json").write_text(kept); (chats.DATA / f"{c.id}.live").write_text(log + '{"type": "te')
    c = reopened(c); m = c.messages[-1]
    assert m["cut"] == "closed" and m["job"] == "code" and m["content"] == "Now I fix" and m["tools"][0]["say"] == "First I look" and c.detail()["at"]["step"] == "code", m
    assert (await on(c))["loop"]["result"] == "pass" and jobs() == ["code", "review", "verify", "lead"]


async def test_alone():
    """역할을 나누지 않은 대화: 멈추면 한 데까지 남고, 이어서 하기는 같은 세션에서. 오류의 까닭도 기록에 남음."""
    c = room(); c.agents, c.kind = [], "chat"; SAY["lead"] = ["HALF", "Done"]
    real, agent.run = agent.run, lambda h, s=None, *a, **k: fake_run([{"role": "user", "content": "You are the conductor\nThe team"}] if not s else h, s, *a, **k)
    try:
        chats.start(c, "Do it", False); await until(lambda: any(e.get("v") == "Now I fix" for e in c.events)); await stop(c)
        m = c.messages[-1]; assert m["role"] == "assistant" and m["cut"] == "stopped" and m["tools"][0]["say"] == "First I look" and c.session, m
        assert "- Bash npm test" in agent.transcript(c.messages + [{"role": "user", "content": "go"}]) and "First I look" not in m["content"]
        m = await on(c); assert m["content"] == "Done" and SEEN[0]["session"] == c.session and c.messages[-2]["go"] and SEEN[0]["steps"] == agent.STEPS
        SAY["lead"] = ["BOOM"]; chats.start(c, "More", False); await asyncio.gather(c.task)
        assert reopened(c).messages[-1] == {"role": "assistant", "content": "", "error": "no quota", "cut": "error"}
    finally:
        agent.run = real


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
    loop.change(d, {"rounds": 0}); assert d.rounds == 0 == loop.saved_rounds() == loop.chat_rounds(d), "목표를 이룰 때까지"
    loop.change(d, {"rounds": -3}); assert d.rounds == 1; loop.change(d, {"rounds": loop.TOP})
    d.save(); assert json.loads((chats.DATA / f"{d.id}.json").read_text())["rounds"] == loop.TOP
    assert loop.verdict("a VERDICT: PASS b\nVERDICT: FAIL\nx\n> **VERDICT: PASS**", "PASS", "FAIL")[1] == "PASS" and loop.verdict("VERDICT: MAYBE", "PASS")[1] == ""
    assert loop.verdict("Fine. `VERDICT: ANSWER`", "ANSWER") == ("Fine.", "ANSWER") and loop.verdict("I end with VERDICT: PASS when it works", "PASS")[1] == ""


async def main():
    await test_pass(); await test_loop_back(); await test_never_passes(); await test_honest(); await test_stops(); await test_heard()
    for f in (test_continue, test_error_waits, test_reviewers_continue, test_new_words, test_until_done, test_crash, test_alone):
        await f(); print("ok", f.__name__)

test_setup(); asyncio.run(main())
print("코딩 루프 점검 통과")
