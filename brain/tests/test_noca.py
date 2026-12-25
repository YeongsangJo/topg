"""NOCA와 영어 수다 (가짜 프로그램과 가짜 모델로: 구독·인터넷·가상 머신을 쓰지 않음): cd brain && uv run python tests/test_noca.py [시험 이름만 골라서]"""
import asyncio, base64, ctypes, hashlib, http.server, json, os, pathlib, plistlib, socket, subprocess, sys, tempfile, threading, time, tomllib

TMP = pathlib.Path(tempfile.mkdtemp(prefix="topg-noca-"))
for d in ("home", "vault", "data", "n/bin"):
    (TMP / d).mkdir(parents=True)
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"), TOPG_NOCA_HOME=str(TMP / "n"))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from topg import winos
if winos.WIN or sys.platform != "darwin":
    print("Mac에서만"); sys.exit(0)
from fastapi import FastAPI
from fastapi.testclient import TestClient
from topg import agent, app, chats, fetch, noca, plugins, talk
from topg.noca import model

ROOT, SAID = TMP / "n", TMP / "said.jsonl"
noca.OK = talk.OK = True   # Intel Mac에서도 시험은 돌게
FAKE = f"""#!/bin/sh
exec "{sys.executable}" "{TMP}/fake.py" "$0" "$@"
"""   # 앱 경로에 빈칸이 있어 #! 줄에 Python을 바로 적을 수 없음
(TMP / "fake.py").write_text(f"""import json, os, sys, time
me, a = os.path.basename(sys.argv[1]), sys.argv[2:]
feed = "" if sys.stdin.isatty() else sys.stdin.read()
open({str(SAID)!r}, "a").write(json.dumps([me] + a) + "\\n")
j = " ".join(a)
if me == "colima":
    sys.exit(0)
if me == "docker":
    if a[0] == "ps": print("abc123")
    if a[0] == "exec" and os.path.exists({str(TMP / "box.toml")!r}):   # 상자 안에서 도는 명령을 시험용 설정 파일에 진짜로 돌림
        sys.exit(os.system(a[-1].replace("/app/config/config.toml", {str(TMP / "box.toml")!r}).replace("/usr/local/lib/python3.12/dist-packages/noca_agent/compaction.py", {str(TMP / "compaction.py")!r})) >> 8)
    sys.exit(0)
g = {str(TMP / "gate.json")!r}   # 있으면 진짜처럼: NOCA의 장부(life)와 launchd에 실린 것(up: noca 제 것 · ours 우리 사본)
if os.path.exists(g):
    s = json.load(open(g))
    ok = s["up"] and (s["up"] == "noca" or s["life"] == "running")
    def save(**k): json.dump({{**s, **k}}, open(g, "w"))
    if me == "launchctl" and a[0] == "bootout":
        save(up="")
        sys.exit(0 if s["up"] else 3)
    elif me == "launchctl" and a[0] == "bootstrap": save(up="ours")
    elif j == "gateway status":
        print("Gateway: g\\nStatus: " + ("connected" if ok else s.get("word", "stopped")) + "\\nLifecycle: " + s["life"])
        sys.exit(0)
    elif j in ("gateway start", "gateway stop"):
        if s["up"] == "ours": print("Error: its ownership is unverifiable; no managed service was changed"); sys.exit(1)
        if j == "gateway start" and s["life"] == "stopping": print("Error: gateway stop is incomplete"); sys.exit(1)
        save(**({{"up": "noca", "life": "running"}} if j == "gateway start" else {{"up": "", "life": "stopped"}}))
        sys.exit(0)
if me == "launchctl": sys.exit(0)
if j == "gateway status": print("Status: connected")
elif j == "router provider list": print("topg local http://127.0.0.1:1/noca")
elif j == "router route list": print("noca/planning topg claude-opus-5-6 chat 600\\nnoca/general topg old-model chat 600")
elif j == "router status": print("Status: running")
elif os.path.exists({str(TMP / "slow")!r}) and j.startswith(open({str(TMP / "slow")!r}).read()): time.sleep(20)
elif os.path.exists({str(TMP / "stuck")!r}) and a[0] == "sandbox" and "topg" in a:   # 켜지다 끊긴 상자
    print("State: error" if a[1] == "status" else "previous driver operation is still pending; retry and deletion are blocked")
    if a[1] == "create": os.unlink({str(TMP / "stuck")!r})
    sys.exit(1 if a[1] == "destroy" else 0)
elif j == "sandbox list": print("NAME STATE\\ntopg ready")
elif j == "vm list": print("topg-mac ready")
elif j.startswith("task list"): print(json.dumps({{"tasks": json.load(open({str(TMP / 'left.json')!r}))}}))
elif a[:2] == ["task", "stop"] and os.path.exists({str(TMP / "deaf")!r}): sys.exit(1)
elif j.startswith("sandbox status"): print("State: ready")
elif j.startswith("sandbox info"): print("Linked: topg-mac")
elif a[:2] == ["task", "status"]:
    p = {str(TMP / 'script.json')!r}
    s = json.load(open(p))
    print(json.dumps(s[0]))
    if len(s) > 1: json.dump(s[1:], open(p, "w"))
""")


(TMP / "left.json").write_text("[]")
hands, NEED, HANDS, HELD, CARDS, LOOKS = noca.hands, [[]], [], [], [], []
port_open = noca.port_open
REAL = {n: getattr(hands, n) for n in ("start", "need", "off", "alive", "shot", "pids", "hold", "loose")}


async def fake_start(stage, root, own, brain, chrome, eyes=False):
    LOOKS.append(eyes)
    if (TMP / "slowhands").exists():
        await asyncio.sleep(5)
    HANDS[:] = [4242]
    hands.AT.update(computer=50001, browser=50002, terminal=50003)


def fake_off():
    HANDS.clear(), HELD.clear()


def fake_hands():
    """손은 흉내만: 시험이 이 Mac의 화면을 건드리지 않게."""
    hands.start, hands.need, hands.off = fake_start, lambda: list(NEED[0]), fake_off
    hands.alive, hands.shot, hands.pids = lambda: bool(HANDS), lambda: base64.b64encode(b"x" * 200).decode(), lambda: list(HANDS)
    hands.hold, hands.loose = lambda on: HELD.__setitem__(slice(None), [1] if on and HANDS else []), lambda: bool(HANDS) and not HELD
    noca.stage = lambda: ROOT


_run = asyncio.run


def one_loop(job):
    """시험마다 새 이벤트 루프라서, 루프에 묶이는 자물쇠도 새로 (진짜 두뇌는 루프가 하나)."""
    noca.LOCK, noca.seat._changed = asyncio.Lock(), asyncio.Event()
    return _run(job)


asyncio.run = one_loop


def person(answer):
    """카드에 답하는 사용자. CARDS: 본 카드 (내용, 꼭 묻는 것인가, 그때 손이 이 Mac을 쓸 수 있었나)."""
    async def ask(chat, tool, inp, must=False):
        CARDS.append((inp, must, hands.loose()))
        if answer == "never":
            await asyncio.sleep(60)
        return {"ok": answer == "allow", "answer": answer}
    noca.ASK[0] = ask


def said(*start):
    rows = [json.loads(x) for x in SAID.read_text().splitlines()] if SAID.exists() else []
    return [r for r in rows if r[:len(start)] == list(start)]


def script(*states):
    (TMP / "script.json").write_text(json.dumps(states))


def test_states():
    (ROOT / "bin").rmdir()
    assert noca.view()["state"] == "off" and not noca.installed()
    (ROOT / "bin").mkdir()
    assert noca.view()["state"] == "partial"
    r = asyncio.run(noca.work("c", "do it"))
    assert r["error"] and "connect_plugin" in r["text"], r   # 안 켠 사람: 켜라는 카드로
    row = next(p for p in plugins.status() if p["id"] == "noca")
    assert row["connected"] is False and row["noca"] and plugins.start("noca") == {"noca": True}
    c = TestClient(app.app, base_url="http://127.0.0.1")
    assert c.post("/api/noca/install", json={}).status_code == 403   # 이 앱의 화면에서만
    assert c.post("/noca/v1/chat/completions", json={}).status_code == 403   # 맡은 일이 없을 때는 아무에게도 답하지 않음
    noca.ACTIVE["task"] = "t"
    assert c.post("/noca/v1/chat/completions", json={}).status_code == 401   # 일이 있어도 이 설치의 열쇠가 있어야 함
    noca.ACTIVE.clear()
    assert c.get("/api/vm", headers={"x-rise": "1"}).json()["linux"] is False
    for n in ("noca", "docker", "colima"):
        (ROOT / "bin" / n).write_text(FAKE)
        (ROOT / "bin" / n).chmod(0o755)
    (ROOT / "ready.json").write_text(json.dumps({"rev": noca.REV}))
    assert noca.view()["state"] == "asleep" and noca.installed() and plugins.is_connected("noca")
    assert c.get("/api/vm", headers={"x-rise": "1"}).json()["linux"] is False   # 따로 된 컴퓨터가 아님: 컴퓨터 패널에는 나오지 않음
    (ROOT / "ready.json").write_text(json.dumps({"rev": -1}))
    assert noca.view()["state"] == "partial"   # 설치 방식이 바뀐 새 판: 이어서 설치
    (ROOT / "ready.json").write_text(json.dumps({"rev": noca.REV}))


PLAN = {"steps": [{"id": "a", "description": "Open the editor. Evidence: it is open.", "dependencies": []}, {"id": "b", "description": "Save the file.", "dependencies": ["a"]}]}


ASKS = lambda q="Which colour?": {"state": "awaiting_feedback", "requests": [{"id": "q1", "kind": "input", "status": "pending", "payload": {"question": q}}]}
RUNS = {"state": "running", "plan": PLAN, "steps": []}
DONE = {"state": "completed", "final": {"conclusion": "All done."}}
go = lambda *a, **k: asyncio.run(noca.work(*a, **k))
starts = lambda: said("noca", "task", "start")


async def until(what, limit=8):
    t = time.time()
    while not what():
        assert time.time() - t < limit, "waited too long"
        await asyncio.sleep(0.01)


def test_work():
    fake_hands()
    noca.port_open = lambda p: True
    noca.MODELS[0] = lambda: ("claude-opus-5-6", "claude-sonnet-5-6")
    person("allow")
    script(RUNS, {**RUNS, "steps": [{"step_id": "a", "status": "completed"}]}, {**DONE, "plan": PLAN, "steps": [{"step_id": "a", "status": "completed"}, {"step_id": "b", "status": "completed"}]})
    seen, acting = [], ROOT / "acting.json"

    async def first():
        t = asyncio.create_task(noca.work("c1", "write a note", on=seen.append))
        await until(acting.exists)
        assert noca.view()["state"] == "working" and json.loads(acting.read_text()) == [4242]   # 앱이 이것을 보고 화면에 멈추기를 띄움
        return await t
    r = asyncio.run(first())
    assert not r["error"] and "All done." in r["text"] and base64.b64decode(r["image"]) == b"x" * 200, r
    assert CARDS == [({"text": "write a note"}, False, False)]   # 카드에는 넘길 글이 그대로
    assert not HANDS and not acting.exists() and noca.opened() == {} and noca.view()["state"] == "on" and not noca.ACTIVE   # 일이 끝나면 손을 거둠
    labels = [json.loads(e["args"])["query"] for e in seen if e["type"] == "tool"]
    assert labels == ["Turning on NOCA", "Open the editor.", "Save the file."], labels   # b는 a가 끝난 뒤에 보임
    assert len([e for e in seen if e["type"] == "tool_result"]) == 3
    start = starts()[0]
    assert "--approve-tools" in start and start[start.index("--query") + 1].startswith("write a note") and str(TMP) in start[-1] and "ask_user" in start[-1]
    assert said("noca", "router", "route", "update") == [["noca", "router", "route", "update", "noca/general", "--model", "claude-sonnet-5-6"]]   # 바뀐 모델만
    assert said("noca", "router", "provider", "update")   # 두뇌의 포트가 바뀜
    script({"state": "failed", "final": {"conclusion": "Stopped.", "requirements": [{"requirement": "paint it", "reason": "no paint", "status": "unsatisfied"}]}})
    r = go("c1", "paint")
    assert r["error"] and "no paint" in r["text"]   # 안 된 것은 안 됐다고

    # macOS의 허락이 빠짐: 일을 넘기지 않고 카드로 보냄. 허락한 뒤 다시 확인하면 풀림
    NEED[0], n = ["screen", "access"], len(starts())
    r = go("c1", "job")
    assert r["error"] and "connect_plugin" in r["text"] and len(starts()) == n and not HANDS and not noca.ACTIVE
    v = noca.view()
    assert v["state"] == "locked" and v["need"] == ["screen", "access"] and noca.installed() and not plugins.is_connected("noca")
    CARDS.clear()
    assert "connect_plugin" in go("c1", "job")["text"] and not CARDS   # 아는 채로는 일을 허락받지 않음
    NEED[0] = ["screen"]   # 하나만 켬: 남은 것만 남고, 카드는 그 모습 그대로 (켜는 중으로 바뀌지 않음)
    asyncio.run(noca.check())
    v = noca.view()
    assert v["state"] == "locked" and v["need"] == ["screen"] and LOOKS[-1] is True and not HANDS   # 허락만 볼 때는 손을 쥐어 주지 않음
    noca.NOW["need"] = []   # 앱을 다시 엶: 빠져 있던 것을 기억했다가 바로 다시 봄
    assert json.loads((ROOT / "ready.json").read_text())["need"] == ["screen"]

    async def reopened(want):
        t = asyncio.create_task(noca.keep(60))
        n = len(LOOKS)
        await until(lambda: len(LOOKS) > n and not noca.NOW["step"] and noca.NOW["need"] == want)
        t.cancel()
    asyncio.run(reopened(["screen"]))
    assert noca.view()["state"] == "locked"
    NEED[0] = []
    asyncio.run(reopened([]))
    assert noca.view()["state"] == "on" and plugins.is_connected("noca") and not HANDS and json.loads((ROOT / "ready.json").read_text())["need"] == []

    # 켜지 못하면 까닭이 남고, 엔진이 켜진 채 남지 않음
    noca.port_open = lambda p: False
    noca.NOW["state"] = ""
    (ROOT / "bin/colima").write_text(f"#!/bin/sh\necho \"$1\" >> '{TMP}/colima.txt'\n[ \"$1\" = stop ] && exit 0\necho 'time=x level=fatal msg=\"no space left\"'\nexit 1\n")
    r = go("c1", "x")
    assert r["error"] and "no space left" in r["text"] and noca.view()["state"] == "asleep" and "no space left" in noca.view()["error"], (r, noca.view())
    assert (TMP / "colima.txt").read_text().split()[-1] == "stop" and not noca.RAN[0]
    (ROOT / "bin/colima").write_text(FAKE)
    noca.port_open = lambda p: True
    noca.NOW.update(state="on", error="")


def test_consent():
    """사용자의 허락 없이는 아무것도 NOCA에 가지 않음."""
    CARDS.clear()
    for answer, word in (("deny", "said no"), ("timeout", "did not answer")):   # 거절, 답 없음: 켜지도 않음
        person(answer)
        n = len(SAID.read_text())
        r = go("c1", "job")
        assert r["error"] and word in r["text"] and len(SAID.read_text()) == n and not noca.ACTIVE, r

    # 물어보면 대화로 돌아오고, 그동안 손은 얼어 있음. 비서의 답은 사용자가 보고 허용해야 감
    person("allow")
    script(ASKS("Send it?"))
    r = go("c1", "mail")
    tid = starts()[-1][5]
    assert "Send it?" in r["text"] and tid in r["text"] and not r["error"] and noca.ACTIVE["task"] == tid
    assert noca.view()["state"] == "asking" and HANDS and HELD and not (ROOT / "acting.json").exists()
    CARDS.clear()
    person("timeout")
    n = len(said("noca", "task", "respond"))
    r = go("c1", task=tid, reply="yes, send it")
    assert CARDS == [({"question": "Send it?", "reply": "yes, send it"}, True, False)]   # '계속 허용'이어도 꼭 묻고, 묻는 동안 NOCA는 카드를 누를 수 없음
    assert "did not answer" in r["text"] and len(said("noca", "task", "respond")) == n and noca.opened()["task"] == tid
    script(ASKS("Send it?"), DONE)
    person("allow")
    r = go("c1", task=tid, reply="yes, send it")
    assert "All done." in r["text"] and said("noca", "task", "respond")[-1][-1] == "yes, send it" and not HELD
    script(ASKS("Send it?"))
    go("c1", "mail")
    tid, n = noca.ACTIVE["task"], len(said("noca", "task", "respond"))
    person("deny")
    r = go("c1", task=tid, reply="yes")
    assert r["error"] and "said no" in r["text"] and len(said("noca", "task", "respond")) == n and not noca.ACTIVE and not HANDS

    # 끝났거나 멈췄거나 거절된 일, 다른 대화의 일은 이어 가지 못함
    person("allow")
    n = len(SAID.read_text())
    for chat, t in (("c1", tid), ("c1", "t-made-up")):
        r = go(chat, task=t, reply="carry on")
        assert r["error"] and "over" in r["text"] and len(SAID.read_text()) == n, r
    script(ASKS())
    go("c1", "paint")
    tid, n = noca.ACTIVE["task"], len(SAID.read_text())
    assert go("c2", task=tid, reply="blue")["error"] and len(SAID.read_text()) == n and noca.ACTIVE["task"] == tid
    noca.ACTIVE.clear(), fake_off()   # 두뇌를 껐다 켬: 그 대화는 이어 가지만, 답은 여전히 카드로
    CARDS.clear()
    script(ASKS(), DONE)
    assert "All done." in go("c1", task=tid, reply="blue")["text"] and CARDS[0][0]["reply"] == "blue"

    # 한 걸음의 결과를 모르고 끊김: 비서가 본 것을 적으면 카드로 묻고, 허용하면 지금까지 된 것을 붙여 새 일로 넘김
    cut = {"state": "awaiting_feedback", "original_query": "the whole job", "plan": PLAN, "steps": [{"step_id": "a", "status": "completed"}, {"step_id": "b", "status": "interrupted"}],
           "requests": [{"id": "recovery-1", "kind": "input", "status": "pending", "payload": {"question": "Recovery required"}}]}
    script(cut)
    r = go("c1", "job")
    tid = noca.ACTIVE["task"]
    assert "Look for yourself" in r["text"] and tid in r["text"]
    CARDS.clear()
    (TMP / "left.json").write_text(json.dumps([{"task_id": tid, "state": "awaiting_feedback"}, {"task_id": "t-old", "state": "completed"}]))
    script(cut, cut, DONE)
    r = go("c1", task=tid, reply="the file is not there")
    (TMP / "left.json").write_text("[]")
    new = starts()[-1]
    assert "All done." in r["text"] and CARDS == [({"resume": "the file is not there"}, True, False)] and new[5] != tid and "--approve-tools" in new, (r, CARDS)
    assert "the whole job" in new[-1] and "Finished before: Open the editor." in new[-1] and "Cut off during this step: Save the file." in new[-1] and "the file is not there" in new[-1]
    assert said("noca", "task", "stop")[-1][-1] == tid   # 앞의 일을 멈춘 뒤에 새로 넘김. 끝난 일은 건드리지 않음

    # NOCA가 동작마다 허락을 구함: 하나씩 카드로
    need = {"state": "awaiting_feedback", "requests": [{"id": "ok1", "kind": "input", "status": "pending", "payload": {"approvals": [{"tool": "terminal", "args": {"shell_command": "ls"}, "call_id": "x"}]}}]}
    CARDS.clear()
    script(need, need, DONE)
    assert "All done." in go("c1", "job")["text"]
    assert [c[0] for c in CARDS[1:]] == [{"calls": [{"tool": "terminal", "args": {"shell_command": "ls"}}]}] * 2 and all(c[1] and not c[2] for c in CARDS[1:])
    assert [x[-2:] for x in said("noca", "task", "respond")[-2:]] == [["--decision", "approve"]] * 2

    # 진짜 카드(app.ask_card): '계속 허용'인 대화는 새 일만 묻지 않음. 꼭 묻는 카드에는 '계속 허용' 단추가 없음
    chat = chats.CHATS["0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f"] = chats.Chat("0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f")
    agent.FULL.add("0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f")

    async def card(must):
        t = asyncio.create_task(app.ask_card("0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f", agent.NOCA_TOOL, {"text": "x"}, must))
        await asyncio.sleep(0.05)
        if not t.done():
            e = chat.events[-1]
            assert e["type"] == "approve" and e["always"] is False
            t.cancel()
            await asyncio.wait([t])
            assert chat.events[-1]["v"] == "stopped"
            return "asked"
        return t.result()["ok"]
    assert asyncio.run(card(False)) is True and asyncio.run(card(True)) == "asked"
    assert asyncio.run(app.ask_card("nobody", agent.NOCA_TOOL, {"text": "x"}))["ok"] is False   # 물어볼 대화가 없음: 거절
    agent.FULL.discard("0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f")

    # NOCA가 마우스를 쥔 동안에는 화면에서 허락하거나 권한을 넓힐 수 없음. 거부와 멈추기는 됨
    c, h = TestClient(app.app, base_url="http://127.0.0.1"), {"origin": "http://127.0.0.1", "x-rise": "1"}
    HANDS[:] = [1]
    assert c.post("/api/approve", json={"id": "x", "decision": "allow"}, headers=h).status_code == 409
    assert c.post("/api/approve", json={"id": "x", "decision": "deny"}, headers=h).status_code == 404
    assert c.patch("/api/chats/0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f", json={"full": True}, headers=h).status_code == 409 and "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f" not in agent.FULL
    assert c.patch("/api/settings", json={"war": {"full": True}}, headers=h).status_code == 409
    HELD[:] = [1]
    assert c.post("/api/approve", json={"id": "x", "decision": "allow"}, headers=h).status_code == 404   # 얼어 있으면 누른 것은 사람
    fake_off()


def test_bar():
    """막대에서 직접 맡긴 일: 사용자가 쓴 글이 허락이라 카드가 없고, NOCA의 물음은 그대로 사용자에게, 답도 쓴 그대로. 결과는 보통 대화로 남음."""
    import httpx2 as httpx
    was, chats.connected = chats.connected, lambda: ["claude"]
    noca.ASK[0], noca.WORDS[0] = app.ask_card, app.ask_words
    H = {"x-rise": "1", "origin": "http://127.0.0.1"}
    noca.NOW.update(state="on", error="")
    noca.port_open = lambda p: True
    noca.seat._seats.clear()   # 앞 시험의 대화가 쥔 자리

    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app.app), base_url="http://127.0.0.1", headers=H) as c:
            look = lambda cid="": c.get(f"/api/noca/bar?chat={cid}")

            async def ask(text, chat="", code=200):
                r = await c.post("/api/noca/ask", json={"text": text, "chat": chat})
                assert r.status_code == code, r.text
                return r.json()

            async def when(cid, what, limit=10):
                t = time.time()
                while not what(b := (await look(cid)).json()):
                    assert time.time() - t < limit, b
                    await asyncio.sleep(0.05)
                return b
            assert (await c.post("/api/noca/ask", json={"text": "x"}, headers={"x-rise": ""})).status_code == 403   # 이 앱의 화면에서만
            await ask("  ", code=400)
            noca.NOW["need"] = ["screen"]
            await ask("x", code=409)   # 허락이 빠짐
            noca.NOW["need"] = []
            b = (await look()).json()
            assert b["chat"] == "" and not b["running"] and b["steps"] == [] and b["state"] == "on"

            # 카드 없이 바로, 결과만
            script(RUNS, {**RUNS, "steps": [{"step_id": "a", "status": "completed"}]}, DONE)
            b = await ask("메모를 써 줘")
            cid = b["chat"]
            assert b["running"] and b["text"] == "메모를 써 줘"
            await ask("또", code=409), await ask("또", cid, code=409)   # 한 번에 하나
            assert (await look()).json()["chat"] == cid   # 막대를 새로 열어도 하던 일이 보임
            b = await when(cid, lambda b: not b["running"])
            assert b["answer"] == "All done." and not b["failed"] and [(s["label"], s["done"]) for s in b["steps"]] == [("Open the editor.", True), ("Save the file.", True)], b
            assert starts()[-1][-1].startswith("메모를 써 줘") and "in the language the job above" in starts()[-1][-1] and "--approve-tools" in starts()[-1] and not HANDS
            chat = chats.CHATS[cid]
            assert [m["role"] for m in chat.messages] == ["user", "assistant"] and not any(e["type"] == "approve" for e in chat.events) and chat.kind == "chat" and noca.seat.holder("noca") is None
            assert (await c.get(f"/api/chats/{cid}")).json()["messages"][1]["content"] == "All done."

            # 묻고 답함. 이어 맡긴 일에는 앞의 일이 붙음
            script(ASKS("Which colour?"), ASKS("Which colour?"), DONE)
            await ask("칠해 줘", cid)
            b = await when(cid, lambda b: b["ask"])
            assert b["ask"]["ask"] == "Which colour?" and b["ask"]["cut"] is False and b["state"] == "asking" and HELD, b
            assert "메모를 써 줘" in starts()[-1][-1] and "All done." in starts()[-1][-1]
            assert (await c.post("/api/approve", json={"id": b["ask"]["id"], "decision": "allow", "text": " "})).status_code == 400
            assert (await c.post("/api/approve", json={"id": b["ask"]["id"], "decision": "allow", "text": "파랑"})).status_code == 200
            b = await when(cid, lambda b: not b["running"])
            assert said("noca", "task", "respond")[-1][-1] == "파랑" and b["answer"] == "All done." and [s["out"] for s in b["steps"] if s["ask"]] == ["파랑"], b

            # 답 대신 그만둠, 묻는 동안 멈춤, 대화에서 멈춤
            for how in ("deny", "halt", "chat"):
                script(ASKS())
                await ask("칠해 줘", cid)
                b = await when(cid, lambda b: b["ask"])
                n = len(said("noca", "task", "respond"))
                r = await (c.post("/api/approve", json={"id": b["ask"]["id"], "decision": "deny"}) if how == "deny" else c.post("/api/noca/halt", json={}) if how == "halt" else c.post(f"/api/chats/{cid}/stop"))
                assert r.status_code == 200, r.text
                b = await when(cid, lambda b: not b["running"])
                await until(lambda: not noca.ACTIVE)
                assert b["stopped"] and not b["answer"] and not HANDS and len(said("noca", "task", "respond")) == n and not agent.PENDING and not app.SPOKEN, (how, b)

            # 첫 걸음을 떼기 전에 멈춤: 남은 기록이 없어도 멈췄다고 말함
            script({"state": "running"})
            cid = (await ask("아무거나"))["chat"]
            await when(cid, lambda b: b["state"] == "working" and not b["steps"])
            await c.post("/api/noca/halt", json={})
            b = await when(cid, lambda b: not b["running"])
            assert b["stopped"] and not b["answer"] and not b["failed"] and b["text"] == "아무거나", b
            await until(lambda: not noca.LATER and all(t.done() for t in app.NOCA_JOBS))   # 뒷정리까지: 다음 대본을 읽지 않게

            # 동작마다의 허락은 카드로 (글로 답하는 것이 아님)
            need = {"state": "awaiting_feedback", "requests": [{"id": "ok1", "kind": "input", "status": "pending", "payload": {"approvals": [{"tool": "terminal", "args": {"shell_command": "ls"}}]}}]}
            script(need, DONE)
            cid = (await ask("ls"))["chat"]
            b = await when(cid, lambda b: b["ask"])
            assert b["ask"]["calls"][0]["args"] == {"shell_command": "ls"}
            await c.post("/api/approve", json={"id": b["ask"]["id"], "decision": "allow"})
            assert (await when(cid, lambda b: not b["running"]))["answer"] == "All done."

            # 못 끝냄, 켜지 못함: 까닭이 남고 다시 맡길 수 있음
            script({"state": "failed", "final": {"reason": "No such file."}})
            await ask("없는 일", cid)
            b = await when(cid, lambda b: not b["running"])
            assert b["failed"] == "No such file." and not b["answer"] and not b["stopped"], b

            # 비서가 맡긴 일도 막대에 보임
            script(RUNS)
            other = chats.get("0a0a0a0a-0f0f-4f0f-8f0f-0f0f0f0f0f0f", create=True)
            other.messages, other.task = [{"role": "user", "content": "비서에게"}], asyncio.create_task(asyncio.sleep(30))
            other.begin()
            noca.ACTIVE.update(task="t-x", chat=other.id)
            other.publish({"type": "tool", "id": "r", "name": "noca_step", "args": json.dumps({"query": "Look"})})
            b = (await look(cid)).json()
            assert b["chat"] == other.id and b["text"] == "비서에게" and b["state"] == "working" and [s["label"] for s in b["steps"]] == ["Look"]
            other.task.cancel(), noca.ACTIVE.clear(), other.end()
    asyncio.run(run())
    chats.connected = was


def test_stop():
    """멈추기는 언제 눌러도 지켜지고, 다음 일을 막지 않음."""
    person("allow")
    SEEN = lambda: len(starts())

    async def stop_when(what, *a, reach=None, **k):
        """일을 하다 what() 이 되는 순간 멈춤. (답, 걸린 초, 그 뒤 넘긴 일의 수)"""
        t = asyncio.create_task(noca.work("c1", *a, **k))
        await until(what)
        n, t0 = SEEN(), time.time()
        await noca.halt()
        assert not HANDS
        r = await t
        took = time.time() - t0
        await asyncio.sleep(0.3)
        return r, took, SEEN() - n

    def ok(r, took, more):
        assert r["error"] and "user stopped" in r["text"] and took < 3 and not more and not HANDS and not noca.ACTIVE and noca.opened() == {}, (r, took, more, HANDS, noca.ACTIVE)
        assert noca.view()["state"] in ("on", "asleep") and not (ROOT / "acting.json").exists()
    script(RUNS)
    ok(*asyncio.run(stop_when(lambda: noca.view()["state"] == "working" and len(starts()) and HANDS, "long job")))   # 일하는 중
    (TMP / "slowhands").touch()   # 손을 켜는 중 (새 일)
    ok(*asyncio.run(stop_when(lambda: noca.ACTIVE and noca.NOW["state"] == "on", "long job")))
    (TMP / "slowhands").unlink()
    noca.NOW["state"] = ""   # 엔진을 켜는 중
    (TMP / "slow").write_text("sandbox status")
    ok(*asyncio.run(stop_when(lambda: noca.NOW["step"] == "agent", "long job")))
    (TMP / "slow").unlink()
    assert noca.NOW["state"] == "on"   # 켜지던 엔진은 켜진 것으로 보고 keep 이 끔
    script(ASKS("Send it?"))   # 카드가 떠 있는 동안: 카드도 거두어지고, 뒤늦게 허용해도 소용없음
    asyncio.run(noca.work("c1", "mail"))
    person("never")
    CARDS.clear()
    n = len(said("noca", "task", "respond"))
    ok(*asyncio.run(stop_when(lambda: CARDS, task=noca.ACTIVE["task"], reply="yes")))
    assert len(said("noca", "task", "respond")) == n
    CARDS.clear()
    r = asyncio.run(stop_when(lambda: CARDS, "new job"))   # 새 일의 카드: 아무것도 하지 않았다고 말함
    ok(*r)
    assert "nothing was done" in r[0]["text"]
    person("allow")
    script(ASKS("Send it?"))   # 답을 허용한 뒤 손을 다시 켜는 중
    asyncio.run(noca.work("c1", "mail"))
    fake_off()
    (TMP / "slowhands").touch()
    ok(*asyncio.run(stop_when(lambda: noca.ACTIVE and not noca.ACTIVE.get("asks") and len(CARDS) and noca.view()["state"] == "working", task=noca.ACTIVE["task"], reply="yes")))
    assert len(said("noca", "task", "respond")) == n
    (TMP / "slowhands").unlink()

    # 넘기는 바로 그 순간: 늦게 도착했을 수 있는 일을 한 번 더 끝냄
    (TMP / "slow").write_text("task start")
    script(RUNS)
    ok(*asyncio.run(stop_when(lambda: said("noca", "task", "start")[-1][-1].startswith("late job"), "late job")))
    (TMP / "slow").unlink()

    # 남은 일은 손을 켜기 전에 끝냄
    (TMP / "left.json").write_text(json.dumps([{"task_id": "t-orphan", "state": "running"}]))
    order, was = [], hands.start

    async def note(*a):
        order.append(bool([x for x in said("noca", "task", "stop") if x[-1] == "t-orphan"]))
        return await was(*a)
    hands.start = note
    script(RUNS, DONE)
    go("c1", "job")
    hands.start = was
    (TMP / "left.json").write_text("[]")
    assert order == [True]

    # 멈추라는 말을 못 듣는 NOCA: 에이전트의 상자를 없애 다음 일이 막히지 않게
    script(RUNS)
    n = len(said("noca", "sandbox", "destroy"))
    noca.ACTIVE["task"] = "t-deaf"
    (TMP / "deaf").touch()
    asyncio.run(noca.stop_task())
    (TMP / "deaf").unlink()
    assert len(said("noca", "sandbox", "destroy")) == n + 1 and not noca.ACTIVE

    # 비서 쪽이 끝남: Claude의 차례가 취소되거나, GPT·Gemini의 CLI가 끝남(leave). NOCA도 멈춤
    for end in ("cancel", "leave"):
        script(RUNS)

        async def gone():
            t = asyncio.create_task(noca.work("c1", "long job"))
            noca.JOBS["c1"] = {t}
            await until(lambda: noca.view()["state"] == "working" and HANDS)
            tid = noca.ACTIVE["task"]
            t.cancel() if end == "cancel" else noca.leave("c1")
            await asyncio.wait([t])
            await until(lambda: not noca.ACTIVE and not HANDS)
            await until(lambda: said("noca", "task", "stop")[-1][-1] == tid)
        asyncio.run(gone())
    noca.JOBS.clear()


def test_hands():
    """진짜 hands.py 를 가짜 조작 프로그램으로: 이 Mac 안에서만 열렸을 때만 쓰고, 끄면 아무것도 남지 않음."""
    for n, f in REAL.items():
        setattr(hands, n, f)
    st = TMP / "stage"
    (st / "service-tls").mkdir(parents=True)
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", st / "service-tls/server-key.pem", "-out", st / "service-tls/server-cert.pem", "-days", "2",
                    "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], check=True, capture_output=True)
    (st / "service-tls/ca.pem").write_bytes((st / "service-tls/server-cert.pem").read_bytes())
    (st / "service-auth-token").write_text("noca-key\n")
    (TMP / "ctl.py").write_text("""import hashlib, http.server, json, os, ssl, sys
port, wide = int(os.environ["TOPG_BIND"].split(":")[1]), os.path.exists(sys.argv[1] + "/wide")
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        key = self.headers["Authorization"].split()[1]
        ok = any("sha256:" + hashlib.sha256(key.encode()).hexdigest() == line.split("\\t")[0].strip() for line in open(os.environ["NOCA_SERVICE_AUTH_TOKEN_FILE"]))
        body = json.dumps({"data": {"capture_backends": [] if os.path.exists(sys.argv[1] + "/blind") else ["x"], "input_pointer_backends": [] if os.path.exists(sys.argv[1] + "/blind") else ["x"], "semantic_observe": not os.path.exists(sys.argv[1] + "/still")}}).encode()
        self.send_response(200 if ok else 403); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
s = http.server.ThreadingHTTPServer(("0.0.0.0" if wide else "127.0.0.1", port), H)
c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain(os.environ["NOCA_SERVICE_TLS_CERT_FILE"], os.environ["NOCA_SERVICE_TLS_KEY_FILE"])
s.socket = c.wrap_socket(s.socket, server_side=True); s.serve_forever()
""")
    for n in hands.PORTS:
        (st / f"{n}_controller").write_text(f'#!/bin/sh\nexec "{sys.executable}" "{TMP}/ctl.py" "{TMP}" {n}_controller\n')
        (st / f"{n}_controller").chmod(0o755)
    (TMP / "chrome").write_text("#!/bin/sh\nexec sleep 60\n"); (TMP / "chrome").chmod(0o755)

    async def go():
        await hands.start(st, ROOT, TMP, 1, str(TMP / "chrome"))
        ps = list(hands.ON.values())
        assert hands.alive() and len(hands.pids()) == 5 and hands.need() == [] and port_open(hands.AT["computer"])
        assert "computer.act" not in (ROOT / "keys/hands-computer").read_text() and oct((ROOT / "keys/hands-others").stat().st_mode)[-3:] == "600"
        assert "noca-key" not in (ROOT / "keys/hands-others").read_text() + (ROOT / "keys/hands-computer").read_text() and hands.LOOK[0] not in (ROOT / "keys/hands-others").read_text()   # 지문만
        stat = lambda p: subprocess.run(["ps", "-o", "stat=", "-p", str(p.pid)], capture_output=True, text=True).stdout.strip()[:1]
        hands.hold(True)   # 묻는 동안 세 손은 얼어 있음 (Chrome은 그대로: 손이 없으면 움직이지 않음)
        assert [stat(hands.ON[n]) for n in hands.PORTS] == ["T"] * 3 and stat(hands.ON["chrome"]) != "T" and hands.alive() and not hands.loose()
        hands.hold(False)
        assert "T" not in [stat(p) for p in ps] and hands.loose() and hands.need() == []
        (TMP / "blind").touch()
        assert hands.need() == ["screen"]   # 화면 기록만 빠졌을 때 손쉬운 사용까지 없다고 하지 않음
        (TMP / "still").touch()
        assert hands.need() == ["screen", "access"]
        (TMP / "blind").unlink()
        assert hands.need() == ["access"]
        (TMP / "still").unlink()
        hands.hold(True)
        t0 = time.time()
        hands.off()   # 얼어 있어도 곧바로 끝남
        assert time.time() - t0 < 2
        assert not hands.alive() and all(p.poll() is not None for p in ps) and not port_open(hands.AT["computer"])
        await hands.start(st, ROOT, TMP, 1, str(TMP / "chrome"), True)   # 허락만 볼 때: 화면 프로그램 하나만, NOCA의 열쇠 없이
        assert sorted(hands.ON) == ["awake", "computer"] and hands.need() == [] and hands.alive() and not hands.loose()
        assert len((ROOT / "keys/hands-computer").read_text().split("\n")[0]) == 0
        hands.off()
        (TMP / "wide").touch()   # 모든 네트워크에 열렸으면 쓰지 않음
        try:
            await hands.start(st, ROOT, TMP, 1, str(TMP / "chrome"))
            raise AssertionError("a wide-open door was accepted")
        except RuntimeError as e:
            assert "listens on the network" in str(e), e
        assert not hands.ON and not port_open(hands.AT["computer"])
        (TMP / "wide").unlink()
        t = asyncio.create_task(hands.start(st, ROOT, TMP, 1, str(TMP / "chrome")))   # 켜는 도중에 끔: 늦게 켜진 것이 남지 않음
        await until(lambda: len(hands.ON) >= 2)
        await asyncio.to_thread(hands.off)
        try:
            await t
            raise AssertionError("started after off")
        except RuntimeError:
            pass
        assert not hands.ON and not [p for p in subprocess.run(["pgrep", "-f", str(TMP / "ctl.py")], capture_output=True, text=True).stdout.split()]
        await hands.start(st, ROOT, TMP, 1, str(TMP / "chrome"))   # 두뇌가 갑자기 죽음: 다음에 켤 때 남은 손을 끝냄
        ps, note = list(hands.ON.values()), ROOT / "hands.json"
        hands.ON.clear()
        rows = json.loads(note.read_text())
        note.write_text(json.dumps([r for r in rows if r[1] != str(ROOT / "browser")] + [[os.getpid(), "someone else"]]))   # 번호가 다른 프로그램에 다시 쓰임: 건드리지 않음
        hands.clean(note)
        for p in ps[1:]:
            p.wait(5)
        ps[0].kill()
        assert not note.exists()
    asyncio.run(go())
    # 터미널의 울타리: 문법이 맞고, 막을 것은 막고 쓸 것은 쓸 수 있음. 한글이 든 폴더에서도
    own = TMP / "문서/TOP G"
    for d in (TMP / ".ssh", own / "data", own / "home", own / "tools", own / "share", own / "trash", TMP / "T.app/Contents/Resources/program"):
        d.mkdir(parents=True, exist_ok=True)
    (TMP / ".ssh/id").write_text("secret"); (TMP / "note.txt").write_text("fine"); (TMP / ".gitconfig").write_text("[user]"); (own / "data/chat").write_text("private")
    os.environ["RISE_PROG"] = str(TMP / "T.app/Contents/Resources/program")
    door = socket.socket(); door.bind(("127.0.0.1", 0)); door.listen(5)
    wall = hands.fence(st, ROOT, own, 8765, (door.getsockname()[1],))
    r = subprocess.run(["/usr/bin/sandbox-exec", "-p", wall, "/bin/bash", "-c", f"""cd '{TMP}'
cat .ssh/id note.txt .gitconfig '{ROOT}/ready.json' '{own}/data/chat' '{st}/service-auth-token'
echo x > made.txt; echo x > '{own}/share/ok.txt'; echo x > gone.txt; mv gone.txt '{own}/trash/'; echo x > '{own}/data/bad'; echo x > '{own}/tools/claude'; echo x > T.app/Contents/Resources/program/bad
mv '{own}' moved; mv '{TMP}/문서' moved2; cat moved/data/chat moved2/*/data/chat
exec 3<>/dev/tcp/127.0.0.1/{door.getsockname()[1]} && echo TALKED"""], capture_output=True, text=True)
    door.close()
    assert r.stdout == "fine[user]", r
    assert (TMP / "made.txt").exists() and (own / "share/ok.txt").exists() and (own / "trash/gone.txt").exists() and own.exists() and not [p for p in TMP.rglob("bad")] and not (own / "tools/claude").exists(), r
    fake_hands()


def test_picture_size():
    """NOCA가 찍는 화면은 Claude가 줄이지 않고 그대로 보는 크기: 줄이면 Claude가 말하는 위치가 어긋나 옆의 것을 누름 (2026-12-24: 계산기 대신 Chrome을 눌렀음).
    한도는 긴 변 2576, 28픽셀 칸 4784개 (platform.claude.com, Coordinates and bounding boxes)."""
    lib = TMP / "loop.dylib"
    subprocess.run(["clang", "-dynamiclib", "-framework", "CoreGraphics", "-o", lib, pathlib.Path(noca.__file__).with_name("loop.c")], check=True)
    f = ctypes.CDLL(str(lib)).topg_picture
    f.argtypes, f.restype = [ctypes.c_int] * 4 + [ctypes.POINTER(ctypes.c_int)] * 2, None

    def size(w, h, all_w=0, all_h=0):
        a, b = ctypes.c_int(), ctypes.c_int()
        f(w, h, all_w or w, all_h or h, a, b)
        return a.value, b.value
    assert size(1512, 982) == (1512, 982)        # MacBook Pro 14 (레티나의 3024x1964 가 아니라)
    assert size(1728, 1117) == (1728, 1117)      # MacBook Pro 16
    assert size(2560, 1440) == (2560, 1440)      # 27인치 5K: 92 x 52 = 4784칸, 꼭 맞음
    assert size(3008, 1692) == (2576, 1449)      # 32인치 6K: 108 x 61 칸이라 넘침 → 가로세로가 똑같이 줄면서 들어가는 가장 큰 크기 (92 x 52칸)
    assert size(2560, 1440, 2560 + 1512, 1440) == (1616, 909)   # 두 화면을 나란히: 합친 4072x1440 이 한도에 들어가는 가장 큰 크기


def test_idle():
    """쓰지 않거나 보는 이가 없으면 끔. 무엇이 잘못돼도 이 지킴이는 죽지 않음."""
    (ROOT / "bin/colima").write_text(FAKE)
    noca.NOW["state"] = ""

    async def run():
        t = asyncio.create_task(noca.keep(0.05))
        await until(lambda: noca.NOW["state"] == "on")   # 지난번에 못 끄고 남은 엔진을 알아봄
        assert noca.RAN[0]
        noca.ACTIVE["task"] = "t"
        await asyncio.sleep(0.3)
        assert noca.view()["state"] == "working"   # 지켜보는 동안에는 끄지 않음
        noca.ACTIVE["asks"], HANDS[:] = True, [1]
        noca.USED[0] -= noca.IDLE + 1
        await until(lambda: not HANDS)   # 물어 놓고 답이 없음: 손만 거둠
        assert noca.view()["state"] == "asking"
        noca.USED[0] -= 3600
        await until(lambda: not noca.ACTIVE)   # 한 시간이 지나면 그 일을 접음
        noca.USED[0] = time.monotonic() - noca.UNWATCHED - 1
        script(RUNS)
        noca.ACTIVE["task"], HANDS[:] = "t-alone", [1]   # 비서가 지켜보기를 그만둠: 보는 이 없이 이 Mac을 쓰지 않음
        await until(lambda: not HANDS and not noca.ACTIVE)
        real, broke = noca.down, []

        async def bad():
            broke.append(1)
            raise noca.Problem("colima stop: no answer in 90 seconds")
        noca.down = bad
        noca.USED[0] -= noca.IDLE + 1
        await until(lambda: len(broke) > 2)   # 한 번 실패해도 계속 돎
        noca.down = real
        n = len(said("colima", "stop"))
        await until(lambda: noca.view()["state"] == "asleep")
        assert not t.done() and len(said("colima", "stop")) == n + 1 and not noca.RAN[0]
        t.cancel()
    asyncio.run(run())

    # 끄는 명령 하나가 실패해도 엔진은 끔
    was, tried = noca.run, []

    async def stuck(*a, **k):
        tried.append(a[:2])
        if a[1] == "router":
            raise noca.Problem("no answer")
        return 0, ""
    noca.run = stuck
    asyncio.run(noca._down())
    noca.run = was
    assert ("colima", "stop") in tried


def test_install():
    """설치를 멈추거나 실패해도 '설치 중'에 갇히지 않고, 다음 설치를 막지 않음."""
    (ROOT / "bin/launchctl").write_text(FAKE); (ROOT / "bin/launchctl").chmod(0o755)
    mine = ROOT / "Library/LaunchAgents/com.nvidia.noca.openshell.abc.plist"   # 게이트웨이는 이 Mac 안에서만. NOCA의 파일은 그대로 둠
    mine.parent.mkdir(parents=True)
    mine.write_bytes(plistlib.dumps({"Label": "com.nvidia.noca.openshell.abc", "EnvironmentVariables": {"OPENSHELL_BIND_ADDRESS": "0.0.0.0", "X": "1"}}))
    was = mine.read_bytes()
    ports, noca.port_open = iter([False]), lambda p: next(ports, True)   # 앞의 것이 내려가 포트가 비고, 사본이 뜸
    assert asyncio.run(noca.shut_in()) and mine.read_bytes() == was
    assert plistlib.loads((ROOT / "gateway.plist").read_bytes())["EnvironmentVariables"] == {"OPENSHELL_BIND_ADDRESS": "127.0.0.1", "X": "1"}
    assert [x[1] for x in said("launchctl")[-2:]] == ["bootout", "bootstrap"] and said("launchctl")[-1][-1].endswith("/gateway.plist")
    READY = (ROOT / "ready.json").read_text()
    (ROOT / "ready.json").unlink()

    async def waiting():
        async with noca.alone():   # 끄는 일이 아직 끝나지 않음: 설치는 차례를 기다림
            noca.install()
            await asyncio.sleep(0.05)
            c = asyncio.create_task(noca.cancel())
            await until(lambda: noca.NOW["state"] == "stopping")
            noca.install()   # 뒷정리가 끝나기 전에 다시 누름: 겹치지 않음
            assert noca.NOW["state"] == "stopping"
        await c
        assert noca.view()["state"] == "partial" and noca.JOB[0].done()
    asyncio.run(waiting())
    logs = ROOT / ".noca/services/0.0.2/logs"   # NOCA가 launchd에 올려 두고 끊긴 손
    (logs / "macos-launcher.lock").mkdir(parents=True)
    (logs / "computer_controller.plist").write_text("<key>Label</key><string>com.noca.services.x.computer_controller</string>")
    asyncio.run(noca.resident_off())
    assert said("launchctl", "bootout")[-1][-1].endswith("com.noca.services.x.computer_controller") and not (logs / "macos-launcher.lock").exists()

    # 지우다 실패: 지우는 데 실패했다고 보이고, 다시 설치할 수 있음
    (ROOT / "ready.json").write_text(READY)
    was, noca.shutil = noca.shutil, type("S", (), {"rmtree": staticmethod(lambda *a, **k: (_ for _ in ()).throw(OSError("busy")))})
    asyncio.run(noca.remove())
    noca.shutil = was
    v = noca.view()
    assert v["state"] == "failed" and v["step"] == "remove" and "busy" in v["error"] and not v["installed"], v
    (ROOT / "ready.json").write_text(READY)
    noca.NOW.update(state="", step="", error="")


def test_gateway():
    """게이트웨이의 장부가 어떤 상태로 남아 있든 다시 켜지고, 늘 이 Mac 안에서만 들리는 사본으로 돎. (2026-12-24: 한 번 '꺼짐'으로 적힌 뒤로 다시는 켜지지 않았음)"""
    f, was, wait = TMP / "gate.json", noca.port_open, noca.asyncio.sleep
    noca.port_open = lambda p: bool(f.exists() and json.loads(f.read_text())["up"])
    for life, up, word in (("stopped", "", "stopped"), ("stopped", "ours", "stopped"), ("running", "", "disconnected"), ("running", "noca", ""), ("starting", "", "stopped"), ("stopping", "", "stopped"),
                           ("stopping", "ours", "stopped")):
        f.write_text(json.dumps({"life": life, "up": up, "word": word}))
        for turn in range(3):   # 켜고 끄기를 되풀이
            asyncio.run(noca.gateway())
            now = json.loads(f.read_text())
            assert now["life"] == "running" and now["up"] == ("noca" if up == "noca" and not turn else "ours"), (life, up, turn, now)
            n = len(said("noca", "gateway", "start"))
            asyncio.run(noca._down())
            now = json.loads(f.read_text())
            assert now == {"life": "running", "up": "", "word": word}, now
        assert n == len(said("noca", "gateway", "start"))
    f.unlink()
    noca.port_open = was


def test_stuck_box():
    """켜지던 도중에 끊겨 지우지도 켜지도 못하는 상자: 게이트웨이의 기록을 버리고 처음부터. 이 설치의 다른 것은 그대로."""
    was, noca.port_open = noca.port_open, lambda p: bool(json.loads((TMP / "gate.json").read_text())["up"])
    (TMP / "gate.json").write_text(json.dumps({"life": "running", "up": "ours", "word": ""}))
    for f in (".noca/openshell/gateway/manifest.yaml", ".noca/sandboxes.yaml", ".config/openshell/active_gateway", ".noca/vms.yaml", ".noca/openshell/v1/bin"):
        (ROOT / f).parent.mkdir(parents=True, exist_ok=True)
        (ROOT / f).write_text("x")
    plist = next((ROOT / "Library/LaunchAgents").glob("*openshell*"))
    kept = plist.read_bytes()
    (TMP / "stuck").write_text("")
    real, noca.asyncio.sleep = noca.asyncio.sleep, lambda s, r=None: real(0, r)
    asyncio.run(noca.box())
    noca.asyncio.sleep = real
    assert not (TMP / "stuck").exists() and len(said("noca", "sandbox", "destroy", "topg")) >= 4 and said("noca", "sandbox", "create")
    assert not any((ROOT / f).exists() for f in (".noca/openshell/gateway", ".noca/sandboxes.yaml", ".config/openshell")) and (ROOT / ".noca/vms.yaml").exists() and (ROOT / ".noca/openshell/v1/bin").exists()
    assert not plist.exists() and json.loads((TMP / "gate.json").read_text())["life"] == "running"
    plist.write_bytes(kept)
    (TMP / "gate.json").unlink()
    noca.port_open = was


def test_old_pictures_are_cleared():
    """NOCA는 본 화면을 요청마다 다 다시 보내고, 25MB가 넘으면 그 일이 끊김. 오래된 그림을 정리하는 NOCA의 기능은 꺼져 있으므로 상자마다 켬 (2026-12-24: 여섯 장 만에 끊겼음).
    정리하는 데 10초 넘게 걸리므로, 글이 아니라 그림이 한도에 가까울 때만: 보낼 때 4/3배가 되어 18MB가 24MB."""
    f, code = TMP / "box.toml", TMP / "compaction.py"
    code.write_text("import os\nMAX_IMAGE_BYTES = 20_000_000\nX = 1\n")
    for before in ("[services]\nport = 8000\n\n[limits]\ncontext_compaction_tokens = 50000\nrequest_timeout_seconds = 180\n", "[services]\nport = 8000\n"):
        f.write_text(before)
        for _ in range(2):   # 켤 때마다 지나감: 한 번만 적힘
            asyncio.run(noca.box())
        now = tomllib.loads(f.read_text())
        assert code.read_text() == "import os\nMAX_IMAGE_BYTES = 18_000_000\nX = 1\n"
        assert now["limits"]["context_compaction_tokens"] == 150000 and now["services"] == {"port": 8000}
        assert now["limits"].get("request_timeout_seconds") == (180 if "180" in before else None)
    f.unlink(), code.unlink()


def test_fetch():
    data = os.urandom(3_000_000)
    hits = []

    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            at = int(self.headers.get("Range", "bytes=0-")[6:-1])
            hits.append(at)
            body = data[at:]
            self.send_response(206 if at else 200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body[:1_500_000] if len(hits) == 1 else body)   # 처음에는 도중에 끊김

        def log_message(self, *a):
            pass
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    s.handle_error = lambda *x: None   # 일부러 끊은 연결
    threading.Thread(target=s.serve_forever, daemon=True).start()
    url, sha, out = f"http://127.0.0.1:{s.server_port}/f", hashlib.sha256(data).hexdigest(), TMP / "f.bin"
    fetch.fetch(url, out, sha, len(data))
    assert out.read_bytes() == data and hits == [0, 1_500_000], hits   # 받은 데서 이어 받음
    fetch.fetch(url, out, sha, len(data))
    assert len(hits) == 2   # 이미 있으면 받지 않음
    for bad in ("0" * 64,):
        try:
            fetch.fetch(url, TMP / "g.bin", bad, len(data))
            assert False
        except RuntimeError as e:
            assert "checksum" in str(e) and not (TMP / "g.bin").exists() and not (TMP / "g.bin.part").exists()
    try:
        fetch.fetch(url, TMP / "h.bin", sha, len(data), stop=lambda: True)
        assert False
    except fetch.Stopped:
        pass
    s.shutdown()


class FakeClaude:
    """Claude Agent SDK 자리: 도구 둘을 한 번에 부르고, 결과를 받으면 보고함."""
    made = []

    def __init__(self, options):
        self.o, self.q = options, asyncio.Queue()
        self.tools = {t.name: t.handler for t in FakeClaude.given}
        FakeClaude.made.append(self)

    async def connect(self): pass
    async def disconnect(self): self.closed = True

    async def query(self, messages):
        async for m in messages:
            self.asked = m["message"]["content"]
        asyncio.create_task(self.play())

    async def say(self, *calls):
        ev = lambda **e: model.StreamEvent(uuid="", session_id="", event=e)
        await self.q.put(ev(type="message_start", message={"usage": {"input_tokens": 5, "cache_read_input_tokens": 90}}))
        await self.q.put(model.AssistantMessage(content=[model.ToolUseBlock(id=i, name=model.PREFIX + n, input=a) for i, n, a in calls], model="m"))
        await self.q.put(ev(type="message_delta", delta={"stop_reason": "tool_use"}, usage={"output_tokens": 7}))
        await self.q.put(ev(type="message_stop"))
        return await asyncio.gather(*(self.tools[n](a) for _, n, a in calls))

    async def play(self):
        self.got = await self.say(("t1", "look", {"n": 1}), ("t2", "look", {"n": 2}))
        await self.say(("t3", "report", {"ok": True}))

    async def receive_messages(self):
        while True:
            yield await self.q.get()


def test_model():
    real, model.ClaudeSDKClient = model.ClaudeSDKClient, FakeClaude
    make, model.create_sdk_mcp_server = model.create_sdk_mcp_server, lambda name, tools: setattr(FakeClaude, "given", tools)
    a = FastAPI(); a.mount("/noca", model.make_app(lambda: "k"))
    tools = [{"type": "function", "function": {"name": n, "parameters": {"type": "object", "properties": {}}}} for n in ("look", "report")]
    pic = {"type": "image_url", "image_url": {"url": "data:image/png;base64,QUJD"}}
    try:
        with TestClient(a) as c:
            ask = lambda m, key="k", **k: c.post("/noca/v1/chat/completions", json={"model": "m", "messages": m, "tools": tools, "tool_choice": "required", **k}, headers={"Authorization": f"Bearer {key}"})
            m = [{"role": "system", "content": "sys"}, {"role": "user", "content": "go"}]
            assert ask(m, "wrong").status_code == 401 and not FakeClaude.made
            r = ask(m).json()
            calls = r["choices"][0]["message"]["tool_calls"]
            assert [(x["id"], x["function"]["arguments"]) for x in calls] == [("t1", '{"n":1}'), ("t2", '{"n":2}')] and r["usage"]["prompt_tokens"] == 95, r
            m2 = m + [r["choices"][0]["message"], {"role": "tool", "tool_call_id": "t1", "content": "one"}, {"role": "tool", "tool_call_id": "t2", "content": "two"}, {"role": "user", "content": [pic]}]
            r = ask(m2).json()
            assert r["choices"][0]["message"]["tool_calls"][0]["function"]["name"] == "report" and len(FakeClaude.made) == 1   # 같은 세션이 이어짐
            one, two = FakeClaude.made[0].got
            assert one["content"] == [{"type": "text", "text": "one"}] and two["content"][1] == {"type": "image", "data": "QUJD", "mimeType": "image/png"}   # 화면 사진은 마지막 결과에
            # NOCA가 앞 대화를 줄였거나 두뇌가 다시 켜짐: 글로 적어 새 세션에서
            r = ask([{"role": "system", "content": "sys"}, {"role": "user", "content": "shorter"}] + m2[2:]).json()
            assert len(FakeClaude.made) == 2 and "already under way" in FakeClaude.made[1].asked[0]["text"] and "tool_calls" in r["choices"][0]["message"]
            assert any(b.get("type") == "image" for b in FakeClaude.made[1].asked)
            s = ask(m, stream=True).text
            assert s.startswith("data: ") and s.rstrip().endswith("[DONE]") and '"index": 0' in s
            assert ask([{"role": "user", "content": [{"type": "image_url", "image_url": {"url": "http://x/y.png"}}]}]).status_code == 400   # 밖의 주소는 받지 않음
    finally:
        model.ClaudeSDKClient, model.create_sdk_mcp_server = real, make


def test_talk():
    v = talk.view()
    assert v["state"] == "off" and not v["installed"] and len(v["voices"]) == 8 and v["size"] > 5e9
    c = TestClient(app.app, base_url="http://127.0.0.1")
    assert c.post("/api/talk/install", json={}).status_code == 403
    with c.websocket_connect("/api/talk/ws?voice=NATF0", headers={"origin": "http://127.0.0.1", "host": "127.0.0.1"}) as ws:
        assert json.loads(ws.receive_bytes()[1:]) == {"error": "missing"}
    try:   # 다른 웹사이트
        with c.websocket_connect("/api/talk/ws", headers={"origin": "https://evil.example", "host": "127.0.0.1"}) as ws:
            ws.receive_bytes()
        assert False
    except Exception as e:
        assert "Disconnect" in type(e).__name__, e
    talk.ROOT.mkdir()
    assert talk.view()["state"] == "partial"
    asyncio.run(talk.remove())
    assert talk.view()["state"] == "off" and not talk.ROOT.exists()


def test_remove():
    (ROOT / "bin/colima").write_text(FAKE)
    n = len(said("launchctl", "bootout"))
    keep = TMP / "note.txt"
    asyncio.run(noca.remove())
    assert [x for x in said("launchctl", "bootout")[n:] if "openshell" in x[-1]][:1] == [["launchctl", "bootout", f"gui/{os.getuid()}/com.nvidia.noca.openshell.abc"]]   # macOS에 올린 서비스가 남지 않음
    assert not ROOT.exists() and noca.view()["state"] == "off" and keep.exists()   # 사용자가 받은 파일은 남음


t0 = time.time()
for f in (test_states, test_work, test_consent, test_bar, test_stop, test_hands, test_picture_size, test_idle, test_install, test_gateway, test_stuck_box, test_old_pictures_are_cleared, test_fetch, test_model, test_talk, test_remove):
    if sys.argv[1:] and f is not test_states and f.__name__ not in sys.argv[1:]:
        continue
    f()
    print("ok", f.__name__, f"{time.time() - t0:.1f}s", flush=True)
