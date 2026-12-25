"""NOCA's model endpoint, answered by the user's own Claude subscription.

NOCA asks for a model in the OpenAI chat format (POST /v1/chat/completions, with tools). This answers through the official
Claude Code program the user signed in to, by way of the Claude Agent SDK. No API key is used and no login is read.

How a tool call works: NOCA's tools are given to Claude as tools whose handlers wait. When Claude calls some, the HTTP answer
returns those calls and the Claude session stays open. NOCA runs them and asks again with the results; the waiting handlers
then return them, and the same session goes on. So a long task is one Claude session, not a new one for each step.
If the session is gone (restart, NOCA shortened its history, the program ended), a new one starts from the conversation written
out as text. A session closes itself after IDLE seconds without NOCA's next request; a request is stopped after BOUND seconds,
or when NOCA has hung up, and then its session is closed too, so no call is kept that NOCA never received.
"""
import asyncio, contextlib, hashlib, hmac, json, re, time, uuid

import jsonschema
from claude_agent_sdk import ClaudeAgentOptions, ClaudeSDKClient, SdkMcpTool, create_sdk_mcp_server
from claude_agent_sdk.types import AssistantMessage, ResultMessage, StreamEvent, ToolUseBlock
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse

MAX_LIVE, IDLE = 3, 600   # sessions kept open at once; seconds a session may wait for its next request
BOUND = 150               # seconds one request may take: NOCA's model call gives up at 180 (limits.request_timeout_seconds)
SERVER = "noca"
PREFIX = f"mcp__{SERVER}__"
LIVE = {}                 # frozenset(waiting call ids) -> Session


class Refused(Exception):
    def __init__(self, status, text, code="upstream_error"):
        super().__init__(text)
        self.status, self.code = status, code


def canon(v):
    return json.dumps(v, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def digest(v):
    return hashlib.sha256(canon(v).encode()).hexdigest()


def blocks(content):
    """OpenAI message content -> Claude content blocks (text and images)."""
    if content is None:
        return []
    if isinstance(content, str):
        return [{"type": "text", "text": content}] if content else []
    out = []
    for p in content:
        if p.get("type") == "text" and p.get("text"):
            out.append({"type": "text", "text": p["text"]})
        elif p.get("type") == "image_url":
            m = re.fullmatch(r"data:(image/[\w.+-]+);base64,(.+)", p["image_url"]["url"], re.S)
            if not m:
                raise Refused(400, "only images sent inside the request are accepted", "invalid_request")
            out.append({"type": "image", "source": {"type": "base64", "media_type": m[1], "data": m[2]}})
    return out


def as_tool_content(found):
    """Claude content blocks -> what an MCP tool returns."""
    return [{"type": "text", "text": b["text"]} if b["type"] == "text" else
            {"type": "image", "data": b["source"]["data"], "mimeType": b["source"]["media_type"]} for b in found] or [{"type": "text", "text": "(empty)"}]


def written_out(messages):
    """The conversation as one user message, for a session that starts in the middle of a task."""
    if not any(m["role"] in ("assistant", "tool") for m in messages):
        return [b for m in messages for b in blocks(m.get("content"))]
    out = [{"type": "text", "text": "This task is already under way. What happened so far follows; continue from there with your next tool call."}]
    for m in messages:
        if m["role"] == "assistant":
            out += [{"type": "text", "text": "[You]"}, *blocks(m.get("content"))]
            out += [{"type": "text", "text": f"[You called {c['function']['name']}, id {c['id']}] {c['function']['arguments']}"} for c in m.get("tool_calls") or []]
        else:
            out.append({"type": "text", "text": f"[Result of {m.get('tool_call_id')}]" if m["role"] == "tool" else "[Message]"})
            out += blocks(m.get("content"))
    return out


class Session:
    def __init__(self, body):
        self.calls, self.claimed, self.results = [], set(), {}
        self.arrived = asyncio.Condition()
        self.turn, self.text, self.used, self.stop, self.stopped = None, "", {}, None, False
        self.error, self.timer, self.schema = None, None, {}   # error: the first failure the program reported; timer: closes an idle session
        self.shape = digest([body.get("model"), body.get("tools")])
        self.before = ""      # hash of the conversation up to the calls now waiting
        self.touched = time.monotonic()
        tools = [t["function"] for t in body.get("tools") or []]
        self.names = [t["name"] for t in tools]
        server = create_sdk_mcp_server(SERVER, tools=[self.waiting_tool(t) for t in tools])
        system = "\n\n".join(b["text"] for m in body["messages"] if m["role"] in ("system", "developer") for b in blocks(m.get("content")) if b["type"] == "text")
        # The tool timeout is longer than IDLE, so the idle close always comes first. The last three env flags turn off the
        # program's own summary of a long session (auto-compact) and its own memory: NOCA keeps the history.
        self.client = ClaudeSDKClient(ClaudeAgentOptions(
            model=body["model"], effort=body.get("reasoning_effort") or None, system_prompt=system, tools=[], setting_sources=[],
            mcp_servers={SERVER: server}, allowed_tools=[PREFIX + n for n in self.names], permission_mode="dontAsk",
            cwd=body.get("cwd"), include_partial_messages=True, max_buffer_size=64 * 1024 * 1024, extra_args={"strict-mcp-config": None, "no-session-persistence": None},
            env={"ENABLE_TOOL_SEARCH": "false", "MAX_MCP_OUTPUT_TOKENS": "200000", "MCP_TOOL_TIMEOUT": str((IDLE + 60) * 1000),
                 "DISABLE_COMPACT": "1", "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1", "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1"}))
        self.reader = None

    def waiting_tool(self, t):
        from mcp.types import ToolAnnotations
        schema = {"type": "object", "properties": {}, **(t.get("parameters") or {})}   # the same schema the SDK checks arguments against
        self.schema[t["name"]] = schema

        async def handler(args):
            call = await self.claim(t["name"], args)
            return {"content": await self.results[call]}
        # Marked read-only so Claude Code starts every call of one turn together: it must not hold one back until another returns.
        # Nothing runs here; NOCA decides and asks for approval on its side.
        return SdkMcpTool(name=t["name"], description=t.get("description") or t["name"], input_schema=schema, handler=handler,
                          annotations=ToolAnnotations(readOnlyHint=True))

    async def claim(self, name, args):
        want = canon(args)

        def free():
            return next((i for i, n, a in self.calls if i not in self.claimed and n == name and a == want), None)
        async with self.arrived:
            await self.arrived.wait_for(free)
            call = free()
            self.claimed.add(call)
            return call

    def fits(self, b):
        """True when the SDK passes this call to its handler. A call that breaks the schema is answered by the SDK itself,
        and Claude corrects it in the next message, so only the other calls wait."""
        try:
            jsonschema.validate(instance=b.input, schema=self.schema[b.name[len(PREFIX):]])
            return True
        except (KeyError, jsonschema.ValidationError):
            return False

    async def read(self):
        try:
            async for m in self.client.receive_messages():
                if isinstance(m, StreamEvent):
                    e = m.event
                    if e["type"] == "message_start":   # text or stop reason of an earlier message must not join this one
                        self.used, self.text, self.stop, self.stopped = dict(e["message"].get("usage") or {}), "", None, False
                    elif e["type"] == "content_block_delta" and e["delta"].get("type") == "text_delta":
                        self.text += e["delta"]["text"]
                    elif e["type"] == "message_delta":
                        self.stop = e["delta"].get("stop_reason")
                        self.used.update({k: v for k, v in (e.get("usage") or {}).items() if v is not None})
                    elif e["type"] == "message_stop":
                        self.stopped = True
                        self.settle()
                elif isinstance(m, AssistantMessage):
                    async with self.arrived:
                        for b in m.content:
                            if isinstance(b, ToolUseBlock) and b.name.startswith(PREFIX) and self.fits(b):
                                self.results[b.id] = asyncio.get_running_loop().create_future()
                                self.calls.append((b.id, b.name[len(PREFIX):], canon(b.input)))
                        self.arrived.notify_all()
                    self.settle()
                elif isinstance(m, ResultMessage):
                    self.finish(Refused(429 if re.search(r"limit", m.result or "", re.I) else 502, (m.result or m.subtype)[:400]) if m.is_error else None)
            self.finish(Refused(502, "the Claude program ended"))
        except asyncio.CancelledError:
            raise
        except Exception as e:
            self.finish(Refused(502, f"{type(e).__name__}: {e}"[:400]))

    def settle(self):
        """The turn ends once a message holding calls is complete, whatever its stop reason: the calls now wait in handlers,
        and the program sends nothing more until they are answered."""
        if self.calls and self.stopped:
            self.finish()

    def finish(self, error=None):
        self.error = self.error or error   # kept, so a failure between turns is reported at the next request
        if self.turn and not self.turn.done():
            self.turn.set_exception(error) if error else self.turn.set_result(None)

    async def begin(self):
        if self.error:
            raise self.error
        self.turn, self.text, self.stop, self.calls = asyncio.get_running_loop().create_future(), "", None, []

    async def ask(self, content):
        await self.begin()

        async def one():
            yield {"type": "user", "message": {"role": "user", "content": content}, "parent_tool_use_id": None}
        await self.client.query(one())
        await self.turn

    async def start(self, body):
        await self.client.connect()
        self.reader = asyncio.create_task(self.read())
        await self.ask(written_out([m for m in body["messages"] if m["role"] not in ("system", "developer")]))

    async def go_on(self, answers):
        await self.begin()
        for call, found in answers.items():
            self.results.pop(call).set_result(as_tool_content(found))
        await self.turn

    async def close(self):
        if self.timer:
            self.timer.cancel()
        if self.reader:
            self.reader.cancel()
        with contextlib.suppress(Exception):
            await self.client.disconnect()


def split(messages):
    """(messages before the last assistant turn, its call ids, {call id: result blocks}). Anything NOCA adds after the results
    (screenshots come as a user message) joins the last result."""
    at = max((i for i, m in enumerate(messages) if m["role"] == "assistant"), default=None)
    if at is None or not messages[at].get("tool_calls"):
        return None
    ids = [c["id"] for c in messages[at]["tool_calls"]]
    answers, last, extra = {}, None, []
    for m in messages[at + 1:]:
        if m["role"] == "tool":
            last = m["tool_call_id"]
            answers[last] = blocks(m.get("content"))
        else:
            extra += blocks(m.get("content"))
    if set(answers) != set(ids):
        return None
    answers[last] = answers[last] + extra
    return messages[:at], ids, answers


async def tidy():
    now = time.monotonic()
    old = [k for k, s in LIVE.items() if now - s.touched > IDLE]
    old += sorted((k for k in LIVE if k not in old), key=lambda k: LIVE[k].touched)[:max(0, len(LIVE) - len(old) - MAX_LIVE + 1)]
    await asyncio.gather(*(LIVE.pop(k).close() for k in old))


def keep(key, s):
    """Hold a session for NOCA's next request. It closes by itself after IDLE seconds, before its tool call can time out."""
    LIVE[key] = s
    s.timer = asyncio.get_running_loop().call_later(IDLE, lambda: asyncio.ensure_future(drop(key, s)))


async def drop(key, s):
    if LIVE.get(key) is s:
        del LIVE[key]
    await s.close()


async def complete(body):
    messages, session, kept = body["messages"], None, False
    if got := split(messages):
        before, ids, answers = got
        s = LIVE.pop(frozenset(ids), None)
        if s:
            s.timer.cancel()
        # A session whose program has ended cannot answer: the conversation is written out again instead.
        if s and not s.reader.done() and s.shape == digest([body.get("model"), body.get("tools")]) and s.before == digest(before):
            session = s
        elif s:
            await s.close()
    try:
        if session:
            await session.go_on(answers)
        else:
            await tidy()
            session = Session(body)
            await session.start(body)
        must = body.get("tool_choice") not in (None, "auto", "none") and session.names
        for _ in range(2):
            if session.calls or not must:
                break
            await session.ask([{"type": "text", "text": "Answer by calling one of your tools: " + ", ".join(session.names)}])
        calls = [{"id": i, "type": "function", "function": {"name": n, "arguments": a}} for i, n, a in session.calls]
        if calls:
            session.before, session.touched, kept = digest(messages), time.monotonic(), True
            keep(frozenset(c["id"] for c in calls), session)
        u = session.used
        cached = u.get("cache_read_input_tokens") or 0
        read = (u.get("input_tokens") or 0) + cached + (u.get("cache_creation_input_tokens") or 0)
        wrote = u.get("output_tokens") or 0
        return {"id": "chatcmpl-" + uuid.uuid4().hex, "object": "chat.completion", "created": int(time.time()), "model": body["model"],
                "choices": [{"index": 0, "finish_reason": "tool_calls" if calls else "length" if session.stop == "max_tokens" else "stop",
                             "message": {"role": "assistant", "content": session.text or None, **({"tool_calls": calls} if calls else {})}}],
                "usage": {"prompt_tokens": read, "completion_tokens": wrote, "total_tokens": read + wrote, "prompt_tokens_details": {"cached_tokens": cached}}}
    finally:
        if session and not kept:
            await session.close()


async def close_all():
    await asyncio.gather(*(LIVE.pop(k).close() for k in list(LIVE)), return_exceptions=True)


async def within(req, work):
    """Run one request's work, stopped after BOUND seconds or when NOCA has hung up: nobody would receive its calls."""
    job, t0 = asyncio.ensure_future(work), time.monotonic()
    while not job.done():
        if time.monotonic() - t0 > BOUND or await req.is_disconnected():
            if job.cancel():   # False when it has just finished: its answer is then sent as usual
                await asyncio.wait({job})
                raise Refused(504, "NOCA gave up on this request or the wait ran out", "timeout")
            break
        await asyncio.wait({job}, timeout=0.5)
    return job.result()


def make_app(key, cwd=None, open=lambda: True):
    """key: gives the key NOCA's router must send. cwd: a folder for the Claude program to run in (it is given no file tools).
    open: says whether NOCA is supposed to be running; while it returns False every request gets 403."""
    app = FastAPI(openapi_url=None)

    @app.post("/v1/chat/completions")
    async def chat(req: Request):
        if not open():
            return JSONResponse({"error": {"message": "NOCA is not running", "code": "forbidden"}}, 403)
        if not hmac.compare_digest(req.headers.get("authorization", ""), "Bearer " + key()):
            return JSONResponse({"error": {"message": "wrong key", "code": "unauthorized"}}, 401)
        body = await req.json() | {"cwd": cwd}
        try:
            r = await within(req, complete(body))
        except Refused as e:
            print(f"noca model: refused {e.status}: {e}", flush=True)
            return JSONResponse({"error": {"message": str(e), "code": e.code}}, e.status)
        m = r["choices"][0]["message"]
        if not body.get("stream"):
            return r

        async def one_chunk():
            d = {**m, "tool_calls": [{"index": i, **c} for i, c in enumerate(m.get("tool_calls") or [])] or None}
            base = {k: r[k] for k in ("id", "created", "model")} | {"object": "chat.completion.chunk"}
            yield "data: " + json.dumps(base | {"choices": [{"index": 0, "delta": d, "finish_reason": None}]}) + "\n\n"
            yield "data: " + json.dumps(base | {"choices": [{"index": 0, "delta": {}, "finish_reason": r["choices"][0]["finish_reason"]}], "usage": r["usage"]}) + "\n\n"
            yield "data: [DONE]\n\n"
        return StreamingResponse(one_chunk(), media_type="text/event-stream")
    return app

