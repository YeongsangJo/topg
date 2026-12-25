"""NOCA's model endpoint with a fake Claude program (no subscription, no internet): cd brain && uv run python tests/test_noca_model.py"""
import asyncio, atexit, json, os, pathlib, shutil, sys, tempfile

TMP = pathlib.Path(tempfile.mkdtemp(prefix="topg-noca-model-"))
atexit.register(shutil.rmtree, TMP, True)
for d in ("home", "vault", "data", "n"):
    (TMP / d).mkdir(parents=True)
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"), TOPG_NOCA_HOME=str(TMP / "n"))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from claude_agent_sdk.types import AssistantMessage, ResultMessage, StreamEvent, ToolUseBlock
from topg.noca import model

PREFIX = model.PREFIX
SYS, USER = {"role": "system", "content": "sys"}, {"role": "user", "content": "go"}
LOOK = {"type": "function", "function": {"name": "look", "parameters": {"type": "object", "properties": {"n": {"type": "integer", "maximum": 5}}, "required": ["n"]}}}
REPORT = {"type": "function", "function": {"name": "report", "parameters": {"type": "object", "properties": {}}}}


def body(*messages):
    return {"model": "claude-haiku-5-5", "messages": list(messages), "tools": [LOOK, REPORT]}


def answered(msg):
    return {"role": "assistant", "content": msg["content"], "tool_calls": msg["tool_calls"]}


def result(call, text):
    return {"role": "tool", "tool_call_id": call, "content": text}


class Fake:
    """Stands in for ClaudeSDKClient. plays[i] scripts the i-th session; say() emits one API message the way the program does."""
    made, plays, given = [], [], []

    def __init__(self, options):
        self.o, self.q, self.closed, self.asked, self.task = options, asyncio.Queue(), False, None, None
        self.handlers = {t.name: t.handler for t in Fake.given}
        Fake.made.append(self)

    async def connect(self): pass

    async def disconnect(self):
        self.closed = True
        if self.task:
            self.task.cancel()

    async def query(self, messages):
        async for m in messages:
            self.asked = m["message"]["content"]
        self.task = asyncio.create_task(Fake.plays[len(Fake.made) - 1](self))

    async def receive_messages(self):
        while (m := await self.q.get()) is not None:
            yield m

    async def say(self, text="", calls=(), stop="tool_use"):
        """calls: (id, name, args, waits). waits=False means the SDK rejects the call, so no handler runs. Returns the handler tasks."""
        ev = lambda **e: StreamEvent(uuid="", session_id="", event=e)
        await self.q.put(ev(type="message_start", message={"usage": {"input_tokens": 5, "cache_read_input_tokens": 90}}))
        if text:
            await self.q.put(ev(type="content_block_delta", delta={"type": "text_delta", "text": text}))
        await self.q.put(AssistantMessage(content=[ToolUseBlock(id=i, name=PREFIX + n, input=a) for i, n, a, _ in calls], model="m"))
        await self.q.put(ev(type="message_delta", delta={"stop_reason": stop}, usage={"output_tokens": 7}))
        await self.q.put(ev(type="message_stop"))
        return [asyncio.ensure_future(self.handlers[n](a)) for i, n, a, waits in calls if waits]

    async def done(self, error=None):
        await self.q.put(ResultMessage(subtype="error" if error else "success", duration_ms=1, duration_api_ms=1, is_error=bool(error), num_turns=1, session_id="s", result=error))


async def idle(f):
    await asyncio.Event().wait()


async def post(app, req, gone=None, timeout=5):
    """Call the ASGI app the way uvicorn does. gone: seconds after which NOCA hangs up."""
    inbox, sent = asyncio.Queue(), []
    inbox.put_nowait({"type": "http.request", "body": json.dumps(req).encode(), "more_body": False})
    if gone:
        asyncio.get_running_loop().call_later(gone, inbox.put_nowait, {"type": "http.disconnect"})

    async def send(m):
        sent.append(m)
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "http", "path": "/v1/chat/completions",
             "raw_path": b"/v1/chat/completions", "query_string": b"", "root_path": "", "client": ("127.0.0.1", 1), "server": ("127.0.0.1", 80),
             "headers": [(b"authorization", b"Bearer k"), (b"content-type", b"application/json")]}
    await asyncio.wait_for(app(scope, inbox.get, send), timeout)
    status = next((m["status"] for m in sent if m["type"] == "http.response.start"), None)
    data = b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    return status, (json.loads(data) if data else None)


def new_app(open=lambda: True):
    return model.make_app(lambda: "k", str(TMP), open)


async def test_bad_call_is_not_returned():
    async def play(f):
        await f.say("oops", [("bad", "look", {"n": 9}, False)])          # the SDK rejects it; Claude corrects itself
        tasks = await f.say("fixed", [("ok", "look", {"n": 2}, True)])
        await asyncio.gather(*tasks)
        await f.say("done", stop="end_turn")
        await f.done()
    Fake.plays = [play]
    app = new_app()
    st, r = await post(app, body(SYS, USER))
    msg = r["choices"][0]["message"]
    assert st == 200 and [(c["id"], c["function"]["arguments"]) for c in msg["tool_calls"]] == [("ok", '{"n":2}')], r
    assert msg["content"] == "fixed" and r["choices"][0]["finish_reason"] == "tool_calls", r   # the text of the rejected message is not joined
    env = Fake.made[0].o.env
    assert env["DISABLE_COMPACT"] == "1" and env["CLAUDE_CODE_DISABLE_AUTO_MEMORY"] == "1" and env["CLAUDE_CODE_DISABLE_CLAUDE_MDS"] == "1"   # point 6
    assert Fake.made[0].o.setting_sources == [] and int(env["MCP_TOOL_TIMEOUT"]) > model.IDLE * 1000   # point 3
    st, r = await post(app, body(SYS, USER, answered(msg), result("ok", "two")))
    assert st == 200 and r["choices"][0]["message"]["content"] == "done" and len(Fake.made) == 1, r   # the same session goes on


async def test_cut_off_turn_with_a_call():
    async def play(f):
        tasks = await f.say("partial", [("t9", "look", {"n": 1}, True)], stop="max_tokens")
        await asyncio.gather(*tasks)
        await f.done()
    Fake.plays = [play]
    st, r = await post(new_app(), body(SYS, USER))   # hangs on the old code: a finished call in a max_tokens turn never ended the turn
    msg = r["choices"][0]["message"]
    assert st == 200 and [c["id"] for c in msg["tool_calls"]] == ["t9"] and r["choices"][0]["finish_reason"] == "tool_calls", r


async def test_dead_program_is_not_reused():
    async def first(f):
        await f.say("", [("t1", "look", {"n": 1}, True)])
        f.q.put_nowait(None)                                                # the program ends while NOCA has not answered
    async def second(f):
        await f.say("fresh", stop="end_turn")
        await f.done()
    Fake.plays = [first, second]
    app = new_app()
    st, r = await post(app, body(SYS, USER))
    msg = r["choices"][0]["message"]
    await asyncio.sleep(0.05)                                               # the reader has seen the end
    st, r = await post(app, body(SYS, USER, answered(msg), result("t1", "one")), timeout=5)   # hangs on the old code
    assert st == 200 and r["choices"][0]["message"]["content"] == "fresh" and len(Fake.made) == 2, r
    assert Fake.made[0].closed and "already under way" in Fake.made[1].asked[0]["text"]


async def test_error_between_turns_is_kept():
    async def play(f):
        await f.say("", [("t1", "look", {"n": 1}, True)])
        await f.q.put(ResultMessage(subtype="error", duration_ms=1, duration_api_ms=1, is_error=True, num_turns=1, session_id="s", result="rate limit reached"))
    Fake.plays = [play]
    app = new_app()
    st, r = await post(app, body(SYS, USER))
    msg = r["choices"][0]["message"]
    await asyncio.sleep(0.05)
    st, r = await post(app, body(SYS, USER, answered(msg), result("t1", "one")), timeout=5)   # hangs on the old code: the error was dropped
    assert st == 429 and r["error"]["code"] == "upstream_error" and "limit" in r["error"]["message"], (st, r)
    assert Fake.made[0].closed and not model.LIVE


async def test_idle_session_closes_itself():
    model.IDLE = 0.3
    async def play(f):
        await f.say("", [("t1", "look", {"n": 1}, True)])
    Fake.plays = [play]
    st, r = await post(new_app(), body(SYS, USER))
    assert st == 200 and model.LIVE and not Fake.made[0].closed
    await asyncio.sleep(model.IDLE + 0.3)   # no request comes; the session closes by itself, before its tool call times out
    assert Fake.made[0].closed and not model.LIVE


async def test_request_bounded_and_hangup_closes():
    model.BOUND = 0.3
    async def slow(f):
        await asyncio.sleep(1)                                              # answers after NOCA has given up
        await f.say("", [("t1", "look", {"n": 1}, True)])
    Fake.plays = [slow]
    st, r = await post(new_app(), body(SYS, USER), timeout=5)
    assert st == 504 and Fake.made[0].closed and not model.LIVE, (st, r)   # the late call is never stored
    Fake.made.clear()
    model.BOUND, Fake.plays = 150, [idle]
    st, r = await post(new_app(), body(SYS, USER), gone=0.3, timeout=5)   # NOCA hangs up while Claude is still working
    assert Fake.made[0].closed and not model.LIVE, r


async def test_open_gate():
    Fake.plays = [idle]
    st, r = await post(new_app(open=lambda: False), body(SYS, USER))
    assert st == 403 and not Fake.made, (st, r)
    async def play(f):
        await f.say("hi", stop="end_turn")
        await f.done()
    Fake.plays = [play]
    st, r = await post(new_app(open=lambda: True), body(SYS, USER))
    assert st == 200 and r["choices"][0]["message"]["content"] == "hi", r


TESTS = [test_bad_call_is_not_returned, test_cut_off_turn_with_a_call, test_dead_program_is_not_reused, test_error_between_turns_is_kept,
         test_idle_session_closes_itself, test_request_bounded_and_hangup_closes, test_open_gate]


def run(test):
    saved = model.IDLE, model.BOUND
    Fake.made.clear(); Fake.plays = []

    async def go():
        try:
            await test()
        finally:
            await model.close_all()
    try:
        asyncio.run(asyncio.wait_for(go(), 25))
    finally:
        model.IDLE, model.BOUND = saved


if __name__ == "__main__":
    model.ClaudeSDKClient = Fake
    model.create_sdk_mcp_server = lambda name, tools: (setattr(Fake, "given", tools), None)[1]
    for t in TESTS:
        run(t)
        print("ok", t.__name__, flush=True)
