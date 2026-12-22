"""다른 AI에서 가져오기 (만들어 둔 가짜 기록으로): uv run --project brain python brain/tests/test_importer.py"""
import asyncio, json, os, pathlib, shutil, sys, tempfile, time, uuid

T = pathlib.Path(tempfile.mkdtemp(prefix="topg-import-")).resolve()
for d in ("own", "vault", "Desktop/app", "Desktop/other"):
    (T / d).mkdir(parents=True)
os.environ.update(HOST_HOME=str(T), RISE_VAULT=str(T / "vault"), RISE_DATA=str(T / "data"), RISE_HOME=str(T), RISE_NATIVE="1", HOME=str(T / "own"))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from topg import agent, app, chats, importer


def put(path, *lines):
    f = T / path
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text("\n".join(x if isinstance(x, str) else json.dumps(x, separators=(",", ":"), ensure_ascii=False) for x in lines) + "\n", encoding="utf-8")
    return f


S1, S2 = str(uuid.uuid4()), str(uuid.uuid4())
u = lambda t, **k: {"type": "user", "message": {"role": "user", "content": t}, "timestamp": "2026-05-02T03:22:00.000Z", "cwd": str(T / "Desktop/app"), "entrypoint": "cli", **k}
a = lambda t, **k: {"type": "assistant", "message": {"content": [{"type": "text", "text": t}]}, "timestamp": "2026-05-02T03:23:00Z", **k}
CL = put(f".claude/projects/-x/{S1}.jsonl", u("안녕 <system-reminder>몰래</system-reminder>"), a("찾아볼게요"), {"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Read"}]}},
         {"type": "user", "message": {"content": [{"type": "tool_result", "content": "SECRET OUT"}]}}, a("답 1"), u("숨김", isMeta=True), u("요약", isCompactSummary=True),
         u("옆", isSidechain=True), u("<command-name>/review</command-name><command-args>x</command-args>"), a("답 2"), {"type": "ai-title", "aiTitle": "AI 제목"},
         {"type": "custom-title", "customTitle": "내 제목"}, "{broken")
put(f".claude/projects/-x/{S2}.jsonl", u("자동", entrypoint="sdk-cli"), a("ok"))
put(".claude/projects/-x/agent-1.jsonl", u("에이전트"), a("x"))
put(".claude/projects/-x/empty.jsonl", {"type": "mode"})
m = lambda r, t: {"type": "response_item", "timestamp": "2026-06-01T00:00:00Z", "payload": {"type": "message", "role": r, "content": [{"type": "input_text", "text": t}]}}
meta = lambda i, **k: {"type": "session_meta", "payload": {"id": i, "cwd": str(T / "Desktop/other"), "originator": "Codex Desktop", **k}}
put(".codex/sessions/2026/06/01/rollout-a.jsonl", meta("cx1"), m("developer", "규칙"), m("user", "# AGENTS.md instructions\nx"), m("user", "<environment_context>x"),
    m("user", "# Files mentioned by the user:\n- a.txt\n\n## My request for Codex:\n고쳐 줘"), m("assistant", "고쳤어요"))
put(".codex/sessions/2026/06/01/rollout-b.jsonl", meta("cx2", parent_thread_id="cx1"), m("user", "하위"), m("assistant", "x"))
put(".codex/session_index.jsonl", {"id": "cx1", "thread_name": "코덱스 제목"})
put(".gemini/tmp/p/chats/session-1.jsonl", {"sessionId": "g1", "startTime": "x"}, {"type": "user", "content": [{"text": "제미나이야"}], "timestamp": "2026-05-02T03:22:00Z"},
    {"$set": {"lastUpdated": "x"}}, {"type": "gemini", "content": "", "timestamp": "2026-05-02T03:22:01Z"}, {"type": "gemini", "content": "네", "timestamp": "2026-05-02T03:22:02Z"})
put(".gemini/tmp/q/chats/session-2.json", json.dumps({"sessionId": "g2", "messages": [{"type": "user", "content": "옛 형식"}, {"type": "gemini", "content": "네네"}]}))
import sqlite3


def pb(*fields):   # (칸, 값): 수 · 글 · 덩어리
    def n(x):
        o = b""
        while True:
            o += bytes([x & 127 | (128 if x > 127 else 0)])
            x >>= 7
            if not x:
                return o
    out = b""
    for f, v in fields:
        v = v.encode() if isinstance(v, str) else v
        out += n(f << 3) + n(v) if isinstance(v, int) else n(f << 3 | 2) + n(len(v)) + v
    return out


def antigravity(cid, steps, title="", uri="", parent=""):
    d = T / ".gemini/antigravity"
    (d / "conversations").mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(d / f"conversations/{cid}.db")
    c.execute("create table steps (idx integer, step_type integer, step_payload blob)")
    c.executemany("insert into steps values (?, ?, ?)", [(i, k, b) for i, (k, b) in enumerate(steps)])
    c.commit()
    c.close()
    c = sqlite3.connect(d / "conversation_summaries.db")
    c.execute("create table if not exists conversation_summaries (conversation_id text, title text, workspace_uris text, parent_conversation_id text)")
    c.execute("insert into conversation_summaries values (?, ?, ?, ?)", (cid, title, json.dumps([uri] if uri else []), parent))
    c.commit()
    c.close()


at = pb((1, pb((1, 1797561506), (2, 5))))
antigravity("ag1", [(14, pb((1, 14), (5, at), (19, pb((2, "안티그래비티야"))))), (15, pb((5, at), (20, pb((3, "생각"), (7, "도구"))))), (132, b"\xff\xff"),
                    (15, pb((5, at), (20, pb((1, "네, 답이에요"), (3, "생각"), (8, "네, 답이에요"))))) ], "안티 제목", (T / "Desktop/app").as_uri())
antigravity("ag2", [(14, pb((19, pb((2, "하위")))))], parent="ag1")
antigravity("ag3", [(14, b"\x07broken")], "깨진 것")
put(".claude/CLAUDE.md", "규칙 하나", "@RTK.md", "@/etc/passwd", "@../x.md")
put(".claude/RTK.md", "펼친 글")
put(".codex/AGENTS.md", "코덱스 규칙")
put(".claude/settings.json", {"model": "opus[1m]", "effortLevel": "high", "hooks": {"x": 1}, "permissions": {"allow": ["*"]}, "env": {"API_KEY": "sk-SECRET"}})
put(".codex/config.toml", 'model = "gpt-9"', "[mcp_servers.plain]", 'command = "npx"', 'args = ["-y", "thing"]', "[mcp_servers.keyed]", 'command = "x"', "[mcp_servers.keyed.env]", 'TOKEN = "sk-SECRET"',
    f'[projects."{T / "Desktop/app"}"]', 'trust_level = "trusted"', f'[projects."{T}"]', 'trust_level = "trusted"', '[projects."/etc"]', 'trust_level = "trusted"')
put(".claude.json", {"mcpServers": {"web": {"type": "http", "url": "https://example.com/mcp"}, "bad": {"url": "https://x.com/mcp?api_key=1"}, "notion": {"command": "x"}}, "oauthAccount": "SECRET"})
put(".claude/skills/mine/SKILL.md", "---", "name: mine", "description: 내 스킬", "allowed-tools: Bash", "hooks:", "  PreToolUse:", "    - x", "license: MIT", "---", "본문 hooks: 그대로")
put(".claude/skills/mine/.env", "KEY=1")
put(".claude/skills/mine/scripts/a.py", "print(1)")
chats.LISTS["claude"] = [{"model": "claude-opus-5-5", "displayName": "Claude Opus 5.5", "efforts": ["low", "medium", "high"]}]
chats.connected = lambda: ["claude"]
H = {"X-Rise": "1"}


def wait(c, *phases):
    for _ in range(200):
        s = c.get("/api/import", headers=H).json()
        if s["phase"] in phases:
            return s
        time.sleep(0.05)
    raise AssertionError(s)


c = TestClient(app.app, base_url="http://localhost")   # with 없이: 앱을 켤 때 하는 일(모델 목록 받기 등)은 돌리지 않음
assert c.get("/api/import").status_code == 403 and c.get("/api/import", headers=H).json()["phase"] == "idle"
assert c.post("/api/import/run", json={}, headers=H).status_code == 409, "찾기 전에는 못 가져옴"
before = {f: f.read_bytes() for f in T.rglob("*") if f.is_file() and (".claude" in str(f) or ".gemini" in str(f))}
c.post("/api/import/scan", json={}, headers=H)
s = wait(c, "ready", "error")
by = {x["title"]: x for x in s["chats"]}
assert set(by) == {"내 제목", "자동", "코덱스 제목", "제미나이야", "옛 형식", "안티 제목"}, by.keys()
assert by["안티 제목"]["from"] == "antigravity" and by["안티 제목"]["at"] == 1797561506 and by["안티 제목"]["cwd"] == str(T / "Desktop/app")
assert by["내 제목"]["n"] == 4 and by["자동"]["auto"] and not by["내 제목"]["auto"] and s["bad"] == 1   # 깨진 파일 하나는 건너뛰고 셈
assert "path" not in json.dumps(list(by["내 제목"])) and "SECRET" not in json.dumps(s), "키와 로그인은 화면에도 안 나옴"
assert [i["text"] for i in s["instructions"]] == ["규칙 하나\n펼친 글\n@/etc/passwd\n@../x.md", "코덱스 규칙"]
assert s["models"] == [{"id": "claude", "from": "claude", "model": "claude-opus-5-5", "effort": "high"}]
assert {x["id"]: x["key"] for x in s["mcp"]} == {"web": False, "bad": True, "plain": False, "keyed": True}
assert [p["name"] for p in s["projects"]] == ["app", "other"] and [k["id"] for k in s["skills"]] == ["mine"]

ids = [x["id"] for x in s["chats"] if not x["auto"]]
c.post("/api/import/run", headers=H, json={"chats": ids + [str(uuid.uuid4()), "../../x"], "instructions": ["claude", "codex"], "skills": ["mine", "../x"], "projects": [str(T / "Desktop/app"), "/etc"],
                                            "mcp": ["plain", "keyed"], "model": "claude"})
r = wait(c, "done", "error")["result"]
assert (r["added"], r["failed"], r["missed"]) == (5, 2, ["../x"]), r
assert chats.CHATS[by["안티 제목"]["id"]].messages == [{"role": "user", "content": "안티그래비티야"}, {"role": "assistant", "content": "네, 답이에요"}]
x = chats.CHATS[by["내 제목"]["id"]]
assert x.messages == [{"role": "user", "content": "안녕"}, {"role": "assistant", "content": "답 1"}, {"role": "user", "content": "/review x"}, {"role": "assistant", "content": "답 2"}], x.messages
assert chats.CHATS[by["코덱스 제목"]["id"]].messages[0]["content"] == "고쳐 줘" and x.project and x.summary()["origin"] == "claude"
assert importer.instructions() == "규칙 하나\n펼친 글\n@/etc/passwd\n@../x.md\n\n코덱스 규칙" and "코덱스 규칙" in agent.system_prompt() and "코덱스 규칙" in agent.codex_prompt([{"role": "user", "content": "x"}])
sk = T / "vault/.claude/skills/mine"
head = (sk / "SKILL.md").read_text()
assert "allowed-tools" not in head and "PreToolUse" not in head and "license: MIT" in head and "본문 hooks: 그대로" in head and not (sk / ".env").exists() and (sk / "scripts/a.py").exists()
assert agent.custom_mcp() == {"plain": {"type": "stdio", "command": "npx", "args": ["-y", "thing"]}}
st = agent.settings()
assert st["chat"]["model"] == "claude-opus-5-5" and st["chat"]["effort"] == "high" and not {"hooks", "permissions", "env"} & set(st)
assert before == {f: f.read_bytes() for f in T.rglob("*") if f.is_file() and str(f).startswith((str(T / ".claude"), str(T / ".gemini")))}, "원본은 그대로, 옆에 새 파일도 없음"

# 다시: 겹치지 않음, 원본이 길어진 대화는 이어 붙고, TOP G에서 이어 쓴 대화는 덮지 않음
gem = chats.CHATS[by["제미나이야"]["id"]]
gem.messages += [{"role": "user", "content": "이어서"}, {"role": "assistant", "content": "네"}]
assert "origin" not in gem.summary()
with CL.open("a") as f:
    f.write("\n" + json.dumps(u("더"), separators=(",", ":")) + "\n" + json.dumps(a("답 3"), separators=(",", ":")) + "\n")
c.post("/api/import/scan", json={}, headers=H)
s = wait(c, "ready")
assert {x["title"]: x["state"] for x in s["chats"]} == {"내 제목": "more", "자동": "new", "코덱스 제목": "have", "제미나이야": "have", "옛 형식": "have", "안티 제목": "have"}
assert [k["state"] for k in s["skills"]] == ["have"]
c.post("/api/import/run", headers=H, json={"chats": ids, "instructions": ["claude"]})
r = wait(c, "done")["result"]
assert (r["added"], r["updated"], r["have"], r["settings"]) == (0, 1, 4, 0), r
assert chats.CHATS[by["내 제목"]["id"]].messages[-1]["content"] == "답 3" and len(gem.messages) == 4

# 저장한 것을 다시 읽음 · 자동 보관은 가져온 날부터 · 긴 대화는 최근 것만 넘김 · 빼기는 이어 쓴 대화를 두고 아카이브로
chats.CHATS.clear()
chats.load_all()
assert len(chats.CHATS) == 5 and chats.CHATS[by["내 제목"]["id"]].origin["n"] == 6
d = agent.settings()
agent.write_json(agent.SETTINGS, {**d, "autoArchiveDays": 7})
chats.auto_archive()
assert len(chats.CHATS) == 5
long = agent.transcript([{"role": "user", "content": "가" * 100000}, {"role": "assistant", "content": "나" * 100000}, {"role": "user", "content": "끝"}])
assert len(long) < 121000 and "나" * 100000 in long and long.endswith("끝")
gem = chats.CHATS[by["제미나이야"]["id"]]
gem.messages += [{"role": "user", "content": "x"}]
assert c.post("/api/import/undo", json={}, headers=H).json()["imported"] == 0 and list(chats.CHATS.values()) == [gem]
assert len(list((T / "data/trash").glob("*.json"))) == 4
c.put("/api/instructions", json={"text": ""}, headers=H)
assert agent.own_note() == ""
c.delete("/api/import/mcp/plain", headers=H)
assert agent.custom_mcp() == {}

# 진행 통로 (WebSocket): 지난 진행부터, 끝까지. 다른 사이트는 거절
async def slow(chat):
    for i in range(5):
        chat.publish({"type": "text", "v": str(i)})
        await asyncio.sleep(0.05)
    chat.publish({"type": "done", "answer": ""})
with c.websocket_connect(f"/api/chats/{gem.id}/ws?from=1", headers={"origin": "http://localhost", "host": "localhost"}) as ws:
    try:
        ws.receive_text()
        raise AssertionError("돌지 않는 대화는 바로 닫힘")
    except Exception as e:
        assert "WebSocketDisconnect" in type(e).__name__, e
try:
    with c.websocket_connect(f"/api/chats/{gem.id}/ws", headers={"origin": "https://evil.example", "host": "localhost"}):
        raise AssertionError("다른 사이트")
except Exception as e:
    assert "WebSocketDisconnect" in type(e).__name__, e
shutil.rmtree(T)
print("가져오기 점검 통과")
