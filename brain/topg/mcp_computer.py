#!/usr/bin/env python3
"""GPT·Gemini 두뇌에 꽂는 computer 도구 (MCP, 표준 입출력). Claude의 computer 도구와 같은 동작:
에이전트 컴퓨터(Linux)와 Mac 가상 머신의 화면 보기·클릭·타이핑·키·스크롤·주소 열기·프로그램 띄우기·명령 실행.
화면을 직접 조작하기 전에는 두뇌에서 그 컴퓨터 자리를 잡음(seat.py: 다른 대화가 쓰는 중이면 기다림).
chats.cli_ask 가 RISE_CHAT=<대화 id> 로 띄움. 의존성 없이 JSON-RPC 몇 가지만 구현."""
import base64, json, os, sys, time, urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # 두뇌 코드가 있는 곳 (컨테이너: /app)
VM_URL = os.environ.get("VM_URL", "")
CHAT = os.environ.get("RISE_CHAT", "") or "cli"
NOCA = os.environ.get("RISE_NOCA") == "1"   # NOCA를 켤 수 있는 Mac: 일을 통째로 맡기는 도구
LOOK = os.environ.get("RISE_LOOK") == "1"   # 읽기만 하는 대화(Council): 연결된 플러그인의 도구만 내줌 (바꾸는 것은 물어볼 대화가 없어 두뇌가 거절)
BRAIN = "http://127.0.0.1:" + (os.environ.get("RISE_BRAIN_PORT") or "8765")   # 컨테이너 안은 늘 8765, Docker 없는 판은 앱이 고른 포트

SCHEMA = {"type": "object", "properties": {
    "action": {"type": "string", "enum": ["screenshot", "click", "double_click", "right_click", "move", "drag", "type", "key",
                                          "scroll", "open_url", "launch", "run"]},
    "x": {"type": "integer"}, "y": {"type": "integer"}, "x2": {"type": "integer"}, "y2": {"type": "integer"},
    "text": {"type": "string"}, "key": {"type": "string"}, "dy": {"type": "integer"}, "url": {"type": "string"},
    "app": {"type": "string"}, "cmd": {"type": "string"}, "target": {"type": "string", "enum": ["linux", "mac"]}},
    "required": ["action"]}
DESC = ("Your own computer: a separate Linux desktop (1280x800) the user watches live in the Computer panel. action: screenshot "
        "(look first; you get the screen as an image), click / double_click / right_click / move (x, y in screen pixels), drag (x, y "
        "to x2, y2), type (text), key (xdotool names, e.g. Return, ctrl+l, alt+Tab), scroll (dy steps, positive is down), open_url "
        "(url, in its Chromium), launch (app: browser, terminal or files), run (cmd: a shell command inside that computer; returns "
        "its output). To reach a site open its address directly; find unknown addresses with a web search tool, not by "
        "searching on google.com there (Google shows CAPTCHAs to automated browsers; hand any CAPTCHA to the user). "
        "target: linux (default) or mac (a macOS virtual machine, only when the user has turned it on; there only "
        "screenshot, the mouse actions, type (ASCII) and key work, and cmd is the Command key). Take a screenshot after acting.")


HAND = ("Your computer shows something only a person may do (a CAPTCHA or 'I'm not a robot' check, a login, a password, a payment). "
        "This opens the Computer panel for the user in take-over mode with your short reason, then waits until they press Hand back "
        "(up to 10 minutes). Afterwards take a new screenshot and continue. Never try to solve a CAPTCHA yourself.")


CONNECT = ("Show the user a card in the chat to connect a RISE plugin (its id, as in the plugin list: notion, slack, google, github, x and so on) that "
           "this request needs but isn't connected yet, and wait until they connect it (or choose not to). Call it before trying "
           "anything else that needs the plugin. The result says whether to continue with it.")


SCHEDULE = ("Set up a scheduled task: RISE starts a chat with this prompt on a schedule. freq: hourly (at the minute of time), "
            "daily, weekdays (Mon-Fri) or weekly (days: 0=Mon … 6=Sun); time HH:MM local; mode: new (new chat each run) or same. "
            "Use it when the user asks for something recurring.")


FILE = ("Download a file (image, video, card-news slide, audio, PDF) that a connected plugin's tools point to, such as a content url "
        "or slide url from its tools (relative paths are fine). RISE fetches it with that plugin's login and saves it in the Share "
        "folder; then show it with ![caption](path).")
UPLOAD = ("Upload a file from this computer (a path in the user's folders or the Share folder) to a connected plugin whose upload "
          "tool takes the file as base64; use this instead of passing base64 yourself.")


def plugin_tools():
    """연결된 플러그인(Notion 등)의 도구: 두뇌가 서비스에서 받아 둔 목록 (이름은 <플러그인>__<도구>), 연결된 Google·Slack."""
    try:
        tools = brain("/api/plugins/mcp-tools", timeout=60).get("tools", [])
    except Exception:
        return []
    if not any("__" in t.get("name", "") for t in tools):
        return tools
    return tools + [{"name": "plugin_file", "description": FILE, "inputSchema": {"type": "object", "properties": {
                        "plugin": {"type": "string"}, "url": {"type": "string"}}, "required": ["plugin", "url"]}},
                    {"name": "plugin_upload", "description": UPLOAD, "inputSchema": {"type": "object", "properties": {
                        "plugin": {"type": "string"}, "path": {"type": "string"}, "title": {"type": "string"}}, "required": ["plugin", "path"]}}]


def brain(path, body=None, timeout=900):
    req = urllib.request.Request(BRAIN + path, json.dumps(body).encode() if body is not None else None,
                                 {"X-Rise": "1", "Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=timeout))


def vm(path, body=None):
    token = open("/keys/ctl_token").read().strip()
    req = urllib.request.Request(VM_URL + path, json.dumps(body).encode() if body is not None else None,
                                 {"X-Token": token, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=150) as r:
        return r.read()


def image(png, note):
    return [{"type": "text", "text": note}, {"type": "image", "data": base64.b64encode(png).decode(), "mimeType": "image/png"}]


def computer(a):
    act, mac = a.get("action"), a.get("target") == "mac"
    if act != "screenshot":
        if brain("/api/vm").get("user"):
            raise RuntimeError("the user has taken over the computer; wait until they hand it back, then look again")
        r = brain("/api/vm/ask", {"chat": CHAT, "input": a})   # Claude처럼 조작·명령은 승인 (전체 허용 대화는 바로)
        if not r.get("ok"):
            raise RuntimeError({"deny": "the user declined this action; do not retry it, ask them what to do",
                                "timeout": "no approval for this action (no answer in 10 minutes)"}.get(
                                    r.get("answer"), "this action needs the user's approval, which this chat cannot ask for"))
    if act not in ("screenshot", "run"):
        brain("/api/vm/seat", {"target": "mac" if mac else "linux", "chat": CHAT})   # 다른 대화가 쓰는 중이면 여기서 기다림
    if mac:
        from topg import macvm
        if not macvm.up():
            raise RuntimeError("the Mac virtual machine is not running; ask the user to turn it on, or use the Linux computer")
        return image(macvm.act(a), "Mac screen:" if act == "screenshot" else "done; Mac screen now:")
    if not VM_URL:
        raise RuntimeError("the agent computer is not set up on this machine")
    if act == "screenshot":
        return image(vm("/screenshot"), "screen:")
    if act == "run":
        r = json.loads(vm("/run", {"cmd": str(a.get("cmd", "")), "timeout": 120}))
        return [{"type": "text", "text": f"exit {r.get('code')}\n{r.get('out', '')}"}]
    r = json.loads(vm("/action", {k: v for k, v in a.items() if v is not None}))
    if not r.get("ok"):
        raise RuntimeError(r.get("error") or "failed")
    time.sleep(0.8)   # 화면이 바뀔 틈
    return image(vm("/screenshot"), "done; screen now:")


def looks(name):
    return name in ("google", "slack") or "__" in name


def reply(i, result=None, error=None):
    msg = {"jsonrpc": "2.0", "id": i, **({"error": error} if error else {"result": result})}
    sys.stdout.write(json.dumps(msg) + "\n")
    sys.stdout.flush()


def main():
    for line in sys.stdin:
        try:
            m = json.loads(line)
        except ValueError:
            continue
        i, method = m.get("id"), m.get("method")
        if i is None:
            continue   # 알림 (initialized 등)
        if method == "initialize":
            reply(i, {"protocolVersion": m.get("params", {}).get("protocolVersion", "2025-06-18"),
                      "capabilities": {"tools": {}}, "serverInfo": {"name": "rise", "version": "1"}})
        elif method == "tools/list":
            reply(i, {"tools": [t for t in plugin_tools() if looks(t["name"])]} if LOOK else {"tools": ([{"name": "computer", "description": DESC, "inputSchema": SCHEMA},
                                 {"name": "hand_to_user", "description": HAND, "inputSchema": {"type": "object", "properties": {
                                     "reason": {"type": "string"}, "target": {"type": "string", "enum": ["linux", "mac"]}}, "required": ["reason"]}}]
                                if VM_URL else [])
                               + [{"name": "connect_plugin", "description": CONNECT, "inputSchema": {"type": "object", "properties": {
                                   "plugin": {"type": "string"}, "reason": {"type": "string"}}, "required": ["plugin"]}},
                                  {"name": "schedule_task", "description": SCHEDULE, "inputSchema": {"type": "object", "properties": {
                                   "name": {"type": "string"}, "prompt": {"type": "string"},
                                   "freq": {"type": "string", "enum": ["hourly", "daily", "weekdays", "weekly"]}, "time": {"type": "string"},
                                   "days": {"type": "array", "items": {"type": "integer"}}, "mode": {"type": "string", "enum": ["new", "same"]}},
                                   "required": ["name", "prompt", "freq"]}}]
                               + ([{"name": "noca", **brain("/api/noca/tool")}] if NOCA else [])
                               + plugin_tools()})
        elif method == "tools/call":
            p = m.get("params", {})
            try:
                a = p.get("arguments") or {}
                if LOOK and not looks(str(p.get("name"))):
                    raise ValueError("this chat can only look; nothing may be changed here")
                if p.get("name") == "hand_to_user":
                    back = brain("/api/vm/help", {"chat": CHAT, "reason": a.get("reason", ""), "target": a.get("target", "linux")}, timeout=660).get("back")
                    reply(i, {"content": [{"type": "text", "text": "The user handed the computer back. Take a screenshot and continue." if back
                                           else "The user did not hand the computer back in 10 minutes. Tell them it is waiting for them."}]})
                    continue
                if p.get("name") == "noca":   # 일을 맡기고 끝날 때까지 (승인 카드도 두뇌가). 오래 걸리면 14분마다 돌아와 이어서 부르게 함
                    r = brain("/api/noca/work", {"chat": CHAT, **{k: str(a.get(k) or "") for k in ("text", "task", "reply")}}, timeout=1500)
                    reply(i, {"content": [{"type": "text", "text": r["text"]}] + ([{"type": "image", "data": r["image"], "mimeType": "image/jpeg"}] if r.get("image") else []),
                              "isError": bool(r.get("error"))})
                    continue
                if p.get("name") == "connect_plugin":   # 대화 속 연결 카드: 두뇌가 카드를 띄우고 연결될 때까지 기다림
                    r = brain(f"/api/chats/{CHAT}/connect-plugin", {"plugin": a.get("plugin", ""), "reason": a.get("reason", "")}, timeout=660)
                    reply(i, {"content": [{"type": "text", "text": r.get("text", "")}]})
                    continue
                if p.get("name") == "schedule_task":   # 예약된 작업 만들기 (두뇌가 저장하고 때가 되면 대화를 시작)
                    t = brain("/api/tasks", {k: a[k] for k in ("name", "prompt", "freq", "time", "days", "mode") if k in a})
                    reply(i, {"content": [{"type": "text", "text": f"Scheduled '{t.get('name')}' ({t.get('freq')} {t.get('time')})."}]})
                    continue
                if p.get("name") in ("plugin_file", "plugin_upload"):   # 플러그인 결과물 받기·파일 올리기 (올리기는 승인 카드 뒤)
                    reply(i, brain(f"/api/chats/{CHAT}/{p['name'].replace('_', '-')}", a))
                    continue
                if p.get("name") in ("google", "slack"):   # 연결된 Google·Slack (읽기는 바로, 보내기·바꾸기는 승인 카드 뒤)
                    reply(i, brain(f"/api/chats/{CHAT}/direct", {"tool": p["name"], "arguments": a}))
                    continue
                if "__" in str(p.get("name")):   # 연결된 플러그인의 도구 (읽기는 바로, 바꾸는 것은 승인 카드 뒤)
                    pid, _, tool = p["name"].partition("__")
                    reply(i, brain(f"/api/chats/{CHAT}/plugin-call", {"plugin": pid, "tool": tool, "arguments": a}))
                    continue
                if p.get("name") != "computer":
                    raise ValueError(f"unknown tool {p.get('name')}")
                reply(i, {"content": computer(a)})
            except Exception as e:
                reply(i, {"content": [{"type": "text", "text": f"failed: {e}"}], "isError": True})
        elif method == "ping":
            reply(i, {})
        else:
            reply(i, error={"code": -32601, "message": f"no method {method}"})


if __name__ == "__main__":
    main()
