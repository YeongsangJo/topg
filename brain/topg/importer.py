"""다른 AI에서 가져오기: 이 컴퓨터의 Claude Code · Codex · Gemini CLI · Antigravity가 남긴 대화와 설정을 읽어 옴.
원본은 읽기만 하고 고치지 않음. 읽는 곳은 아래 정해진 폴더뿐 (화면이 경로를 넘길 수 없음).
가져오지 않는 것: 로그인·API 키, 훅, 권한 허용 설정 (다른 프로그램의 권한을 그대로 옮기면 묻지 않고 실행하는 것이 생김).

  scan()  대화 목록과 설정을 찾음 (대화 파일을 끝까지 한 번 읽음: 7GB에 10초쯤). 결과는 STATE에
  run()   고른 것을 가져옴. 같은 대화는 id가 늘 같아서 다시 가져와도 겹치지 않음"""
import json, os, re, shutil, sqlite3, tempfile, threading, time, tomllib, urllib.parse, urllib.request, uuid
from datetime import datetime
from pathlib import Path

from topg import agent, chats, plugins, projects

HOME = agent.HOME
SOURCES = {"claude": "Claude Code", "codex": "Codex", "gemini": "Gemini CLI", "antigravity": "Antigravity"}
NS = uuid.UUID("6f1d7c1e-3f0b-4a43-9a52-70b6d5a3c9aa")
STATE = {"phase": "idle"}   # idle | scan | ready | import | done | error (화면이 이것을 보고 그림)
LOCK = threading.Lock()
FOUND: dict = {}            # 대화 id → {"path", "from", …} (scan이 채움)
MAX_TEXT = 100_000          # 메시지 하나의 길이
SKILL_MAX = 30 * 1024 * 1024
INSTRUCTIONS = agent.SETTINGS.parent / "instructions.md"
MCP = agent.SETTINGS.parent / "mcp.json"


# ---------- 대화 읽기 ----------

def text_of(c):
    if isinstance(c, str):
        return c
    return "\n".join(b.get("text") or "" for b in c or [] if isinstance(b, dict) and b.get("type") in (None, "text", "input_text", "output_text"))


def stamp(v):
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0


SKIP = re.compile(r"\s*(<task-notification|<local-command|<bash-|<environment_context|<user_instructions|<turn_aborted|<skill\b|<permissions|"
                  r"<artifact-content|<collaboration_mode|# AGENTS\.md|Caveat: |This session is being continued|\[Request interrupted)")
WRAP = re.compile(r"<(system-reminder|ide_[a-z_]+|context|local-command-[a-z]+)\b[^>]*>.*?</\1>\s*", re.S)


def user_text(t):
    """사용자가 친 글만: 프로그램이 끼워 넣은 안내는 뺌. 남는 것이 없으면 빈 글."""
    if m := re.search(r"<command-name>\s*(/?[^<]+?)\s*</command-name>", t):
        a = re.search(r"<command-args>(.*?)</command-args>", t, re.S)
        return ("/" + m.group(1).lstrip("/") + " " + (a.group(1).strip() if a else "")).strip()
    t = WRAP.sub("", t)
    if SKIP.match(t):
        return ""
    if t.lstrip().startswith("# ") and (m := re.search(r"^## My request for Codex:?[ \t]*\n", t, re.M)):   # 앞의 파일 목록 등은 앱이 붙인 것
        t = t[m.end():]
    return re.sub(r"</?pasted_content[^>]*>", "", t).strip()


class Talk:
    """대화 하나를 모음: 사용자의 글과, 그 사이의 마지막 답 (도구를 쓰며 한 중간 말은 뺌: TOP G의 저장 방식과 같음)."""

    def __init__(self):
        self.messages, self.last, self.first, self.at = [], "", 0.0, 0.0
        self.title, self.cwd, self.auto, self.sid = "", "", False, ""

    def time(self, v):
        if t := stamp(v):
            self.first, self.at = self.first or t, max(self.at, t)

    def user(self, t):
        if t := user_text(t):
            self.flush()
            self.messages.append({"role": "user", "content": t[:MAX_TEXT]})

    def answer(self, t):
        if t.strip():
            self.last = t.strip()

    def flush(self):
        if self.last and self.messages:
            if self.messages[-1]["role"] == "assistant":
                self.messages[-1]["content"] = self.last[:MAX_TEXT]
            else:
                self.messages.append({"role": "assistant", "content": self.last[:MAX_TEXT]})
        self.last = ""


def rows(f, marks=()):
    """JSON 줄들. marks: 이 가운데 하나도 없는 줄은 풀지 않고 건너뜀 (큰 도구 출력이 대부분이라 훨씬 빠름)."""
    with open(f, "rb") as fh:
        for raw in fh:
            if marks and not any(m in raw for m in marks):
                continue
            try:
                d = json.loads(raw)
            except ValueError:   # 쓰다 만 마지막 줄 등
                continue
            if isinstance(d, dict):
                yield d


def read_claude(f):
    t = Talk()
    t.sid, ai = f.stem, ""
    for d in rows(f, (b'"type":"user"', b'"type":"assistant"', b'-title"', b'"type": "user"', b'"type": "assistant"')):
        kind = d.get("type")
        if kind == "custom-title":
            t.title = str(d.get("customTitle") or "")
        elif kind == "ai-title":
            ai = str(d.get("aiTitle") or "")
        if kind not in ("user", "assistant") or d.get("isSidechain") or d.get("isMeta") or d.get("isCompactSummary"):
            continue
        t.cwd = t.cwd or str(d.get("cwd") or "")
        t.auto = t.auto or str(d.get("entrypoint") or "").startswith("sdk")   # 다른 프로그램이 자동으로 돌린 것
        body = text_of((d.get("message") or {}).get("content"))
        if body.strip():
            t.time(d.get("timestamp"))
            t.user(body) if kind == "user" else t.answer(body)
    t.title = t.title or ai
    return t


def read_codex(f):
    t = Talk()
    for d in rows(f, (b'"session_meta"', b'"type":"message"', b'"type": "message"')):
        p = d.get("payload") if isinstance(d.get("payload"), dict) else {}
        if d.get("type") == "session_meta" and not t.sid:
            t.sid, t.cwd = str(p.get("id") or f.stem), str(p.get("cwd") or "")
            t.auto = p.get("originator") == "codex_exec"
            if p.get("parent_thread_id") or isinstance(p.get("source"), dict) and "subagent" in p["source"]:   # 에이전트가 부른 에이전트
                return None
        elif d.get("type") == "response_item" and p.get("type") == "message" and p.get("role") in ("user", "assistant"):
            body = text_of(p.get("content"))
            if body.strip():
                t.time(d.get("timestamp"))
                t.user(body) if p["role"] == "user" else t.answer(body)
    t.sid = t.sid or f.stem
    return t


def read_gemini(f):
    t = Talk()
    t.sid = f.stem
    if f.suffix == ".json":   # 예전 판: 파일 하나에 다
        d = json.loads(f.read_text(encoding="utf-8", errors="replace"))
        items = d.get("messages") or [] if isinstance(d, dict) else []
        t.sid = str(d.get("sessionId") or f.stem) if isinstance(d, dict) else f.stem
    else:
        items = rows(f)
    for d in items:
        if d.get("sessionId") and d.get("startTime"):
            t.sid = str(d["sessionId"])
        if d.get("type") not in ("user", "gemini"):
            continue
        body = text_of(d.get("displayContent") or d.get("content"))
        if body.strip():
            t.time(d.get("timestamp"))
            t.user(body) if d["type"] == "user" else t.answer(body)
    root = f.parent.parent / ".project_root"
    if root.is_file():
        t.cwd = root.read_text(encoding="utf-8", errors="replace").strip()
    return t


def wire(b):
    """protobuf 한 덩어리의 (칸 번호, 값)들. 설명서(.proto) 없이 읽음: 글과 덩어리는 bytes, 수는 int."""
    i, out = 0, []

    def number(i):
        r = s = 0
        while i < len(b) and s < 64:
            r |= (b[i] & 127) << s
            i, s = i + 1, s + 7
            if b[i - 1] < 128:
                return r, i
        raise ValueError("protobuf")
    while i < len(b):
        k, i = number(i)
        if k & 7 == 0:
            v, i = number(i)
        elif k & 7 in (1, 5):
            n = 8 if k & 7 == 1 else 4
            v, i = b[i:i + n], i + n
        elif k & 7 == 2:
            n, i = number(i)
            v, i = b[i:i + n], i + n
        else:
            raise ValueError("protobuf")
        if i > len(b):
            raise ValueError("protobuf")
        out.append((k >> 3, v))
    return out


def dig(b, *path):
    """칸을 따라 들어간 첫 값 (없으면 None)."""
    for f in path:
        b = next((v for g, v in wire(b) if g == f), None) if isinstance(b, bytes) else None
    return b


def open_copy(f, folder):
    """Antigravity가 켜져 있어도 되게 사본을 떠서 엶 (원본 폴더에는 아무 파일도 만들지 않음. -wal: 아직 합쳐지지 않은 최근 내용)."""
    for g in (f, f.with_name(f.name + "-wal")):
        if g.exists():
            shutil.copy2(g, folder)
    return sqlite3.connect(Path(folder) / f.name)


def read_antigravity(f):
    """대화 하나가 SQLite 파일 하나: steps의 step_type 14 = 사용자(19.2), 15 = 답(20.1), 5.1.1 = 시각(초). (Antigravity 1.x, 2026-12-22 확인)"""
    t = Talk()
    t.sid = f.stem
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        c = open_copy(f, d)
        try:
            for kind, b in c.execute("select step_type, step_payload from steps where step_type in (14, 15) order by idx"):
                body = dig(b, 19, 2) if kind == 14 else dig(b, 20, 1)
                if isinstance(body, bytes) and body.strip():
                    at = dig(b, 5, 1, 1)
                    if isinstance(at, int):
                        t.first, t.at = t.first or at, max(t.at, at)
                    (t.user if kind == 14 else t.answer)(body.decode("utf-8", errors="replace"))
        finally:
            c.close()
        s = f.parent.parent / "conversation_summaries.db"
        if s.is_file():
            c = open_copy(s, d)
            try:
                r = c.execute("select title, workspace_uris, parent_conversation_id from conversation_summaries where conversation_id = ?", (f.stem,)).fetchone()
            except sqlite3.Error:   # 제목은 없어도 됨
                r = None
            finally:
                c.close()
            if r:
                if r[2]:   # 에이전트가 부른 에이전트
                    return None
                t.title = str(r[0] or "")
                uri = next(iter(re.findall(r'"(file://[^"]+)"', str(r[1] or ""))), "")
                t.cwd = urllib.request.url2pathname(urllib.parse.urlparse(uri).path) if uri else ""
    return t


READ = {"claude": read_claude, "codex": read_codex, "gemini": read_gemini, "antigravity": read_antigravity}


def files():
    out = [("claude", f) for f in (HOME / ".claude/projects").glob("*/*.jsonl") if not f.name.startswith("agent-")]
    out += [("codex", f) for d in ("sessions", "archived_sessions") for f in (HOME / ".codex" / d).rglob("*.jsonl")]
    out += [("antigravity", f) for f in (HOME / ".gemini").glob("antigravity*/conversations/*.db")]
    return out + [("gemini", f) for f in (HOME / ".gemini/tmp").glob("*/chats/*.json*") if f.suffix in (".json", ".jsonl")]


def read(src, f):
    t = READ[src](f)
    if t:
        t.flush()
        t.at = t.at or f.stat().st_mtime
    return t if t and any(m["role"] == "user" for m in t.messages) else None


def cid_of(src, sid):
    return str(uuid.uuid5(NS, f"{src}:{sid}"))


def state_of(cid, n):
    """new 새 대화 · have 이미 있음 · more 그 뒤에 원본이 더 길어짐 (TOP G에서 이어 쓰지 않은 것만)"""
    c = chats.CHATS.get(cid)
    if not c:
        return "new"
    o = c.origin or {}
    return "more" if o.get("n") == len(c.messages) and n > len(c.messages) else "have"


def scan_chats():
    names = {}
    try:
        for d in rows(HOME / ".codex/session_index.jsonl"):
            names[str(d.get("id"))] = str(d.get("thread_name") or "")
    except OSError:
        pass
    todo, out, bad = files(), {}, 0
    STATE.update(done=0, total=len(todo))
    for i, (src, f) in enumerate(todo):
        try:
            t = read(src, f)
        except Exception as ex:   # 형식이 바뀌었거나 깨진 파일: 이 파일만 건너뛰고 수를 알려 줌
            print(f"가져오기: 못 읽음 {f.name}: {type(ex).__name__}", flush=True)
            t, bad = None, bad + 1
        if t:
            cid = cid_of(src, t.sid)
            title = (t.title or names.get(t.sid) or t.messages[0]["content"]).strip().split("\n")[0][:80]
            if cid not in out or len(t.messages) > out[cid]["n"]:   # 같은 대화가 두 파일에 있으면 긴 쪽
                out[cid] = {"id": cid, "from": src, "title": title, "n": len(t.messages), "at": t.at, "auto": t.auto, "cwd": t.cwd,
                            "state": state_of(cid, len(t.messages)), "path": str(f)}
        STATE["done"] = i + 1
        time.sleep(0)   # 읽는 동안에도 대화가 끊기지 않게 자리를 내줌
    FOUND.clear()
    FOUND.update(out)
    return sorted(({k: v for k, v in c.items() if k != "path"} for c in out.values()), key=lambda c: -c["at"]), bad


# ---------- 설정 읽기 ----------

def load(f, how=json.loads):
    try:
        d = how(f.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):   # 없거나 깨진 파일 (tomllib 오류도 ValueError)
        return {}


def scan_instructions():
    out = []
    for src, f in (("claude", HOME / ".claude/CLAUDE.md"), ("codex", HOME / ".codex/AGENTS.md"), ("gemini", HOME / ".gemini/GEMINI.md")):
        try:
            text = f.read_text(encoding="utf-8").strip()
        except (OSError, ValueError):
            continue

        def inline(m):   # "@RTK.md" 처럼 다른 파일을 부르는 줄: 같은 폴더의 .md 만 펼침
            g = f.parent / Path(m.group(1)).name
            try:
                return g.read_text(encoding="utf-8").strip() if g.suffix == ".md" and m.group(1) == g.name else m.group(0)
            except (OSError, ValueError):
                return m.group(0)
        text = re.sub(r"^@(\S+)[ \t]*$", inline, text, flags=re.M)[:20000]
        if text:
            out.append({"id": src, "from": src, "name": f.name, "text": text})
    return out


def scan_models():
    """그 프로그램에서 쓰던 기본 모델. 이 계정의 목록에 있는 것만."""
    c, x, out = load(HOME / ".claude/settings.json"), load(HOME / ".codex/config.toml", tomllib.loads), []
    want = str(c.get("model") or "").split("[")[0]
    if want:
        m = next((m["model"] for m in chats.LISTS["claude"] if m["model"] == want or want in ("opus", "sonnet", "haiku", "fable") and f"claude-{want}" in m["model"]), "")
        if m:
            ok, dflt = chats.efforts_of(m)
            out.append({"id": "claude", "from": "claude", "model": m, "effort": c.get("effortLevel") if c.get("effortLevel") in ok else dflt})
    if any(m["model"] == x.get("model") for m in chats.LISTS["gpt"]):
        ok, dflt = chats.efforts_of(x["model"])
        out.append({"id": "codex", "from": "codex", "model": x["model"], "effort": x.get("model_reasoning_effort") if x.get("model_reasoning_effort") in ok else dflt})
    return [m for m in out if chats.brand(m["model"]) in chats.connected()]


def skill_dirs():
    out = {}
    for src, d in (("claude", ".claude/skills"), ("codex", ".codex/skills"), ("codex", ".agents/skills"), ("gemini", ".gemini/skills")):
        for f in sorted((HOME / d).glob("*/SKILL.md")):
            if re.fullmatch(r"[\w.-]{1,64}", f.parent.name) and not f.parent.name.startswith("."):
                out.setdefault(f.parent.name, (src, f.parent))
    return out


def own_skills():
    return agent.VAULT / ".claude/skills"


def scan_skills():
    built = Path(os.environ.get("RISE_SKILLS") or agent.OWN_HOME / ".claude/skills")
    out = []
    for name, (src, d) in skill_dirs().items():
        try:
            m = re.search(r"^description:\s*(.+)$", (d / "SKILL.md").read_text(encoding="utf-8", errors="replace")[:4000], re.M)
        except OSError:
            continue
        have = (own_skills() / name).exists() or (built / name).exists()
        out.append({"id": name, "from": src, "name": name, "text": (m.group(1).strip(" \"'>|") if m else "")[:160], "state": "have" if have else "new"})
    return out


def scan_projects(found):
    dirs = {}
    for c in found:
        if c["cwd"] and not c["auto"]:
            dirs[c["cwd"]] = dirs.get(c["cwd"], 0) + 1
    for d in load(HOME / ".codex/config.toml", tomllib.loads).get("projects") or {}:
        dirs.setdefault(d, 0)
    have, out = {p["folder"] for p in projects.listing() if p["folder"]}, []
    for d, n in dirs.items():
        p = Path(d)
        try:
            rel = p.resolve().relative_to(HOME.resolve()).parts   # 내 홈 안의 폴더만, 숨김 폴더와 홈·바탕화면 자체는 뺌
            if not p.is_dir() or not rel or rel in (("Desktop",), ("Documents",), ("Downloads",)) or any(x.startswith(".") or x in ("Library", "AppData") for x in rel):
                continue
        except (OSError, ValueError):
            continue
        out.append({"id": d, "name": p.name, "text": d, "n": n, "state": "have" if d in have else "new"})
    return sorted(out, key=lambda p: (-p["n"], p["name"]))


def scan_mcp():
    out = {}
    for src, d in (("claude", load(HOME / ".claude.json").get("mcpServers")), ("codex", load(HOME / ".codex/config.toml", tomllib.loads).get("mcp_servers")),
                   ("gemini", load(HOME / ".gemini/settings.json").get("mcpServers"))):
        for name, s in (d or {}).items():
            if not isinstance(s, dict) or not re.fullmatch(r"[\w-]{1,40}", name) or name in out or name in ("mac", "rise") or name in plugins.BY_ID:
                continue
            url, cmd = str(s.get("url") or s.get("httpUrl") or ""), str(s.get("command") or "")
            args = [str(a) for a in s.get("args") or []]
            # 키를 넘겨야 도는 서버: 키는 가져오지 않으므로 가져올 수 없음 (주소·인자에 키가 든 것도)
            key = bool(s.get("env") or s.get("headers") or s.get("http_headers") or s.get("bearer_token_env_var") or s.get("env_vars")
                       or re.search(r"(key|token|secret|password)[=:]|sk-|Bearer ", " ".join([url, *args]), re.I))
            if url or cmd:
                out[name] = {"id": name, "from": src, "name": name, "text": "" if key else url or " ".join([cmd, *args]), "key": key,
                             "state": "have" if name in custom_mcp() else "new", "conf": {"url": url} if url else {"command": cmd, "args": args}}
    return out


def custom_mcp():
    return load(MCP)


def instructions():
    try:
        return INSTRUCTIONS.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


# ---------- 하는 일 (스레드에서) ----------

def scan():
    with LOCK:
        STATE.clear()
        STATE.update(phase="scan", done=0, total=0)
        try:
            found, bad = scan_chats()
            STATE.update(phase="ready", chats=found, bad=bad, instructions=scan_instructions(), models=scan_models(), skills=scan_skills(),
                         projects=scan_projects(found), mcp=[{k: v for k, v in m.items() if k != "conf"} for m in scan_mcp().values()])
        except Exception as ex:
            STATE.update(phase="error", error=f"{type(ex).__name__}: {ex}")


def bring_chat(cid, folders, now):
    """대화 하나. 돌려주는 값: added | updated | have | failed"""
    f = FOUND.get(cid)
    t = f and read(f["from"], Path(f["path"]))
    if not t:
        return "failed"
    how = state_of(cid, len(t.messages))
    if how == "have":
        return "have"
    c = chats.Chat(cid, title=f["title"], messages=t.messages, updated=t.at, project=folders.get(t.cwd, ""),
                   origin={"from": f["from"], "at": now, "n": len(t.messages), "cwd": t.cwd})
    if how == "more":
        c.pinned, c.title = chats.CHATS[cid].pinned, chats.CHATS[cid].title
    c.save()
    chats.CHATS[cid] = c
    return "updated" if how == "more" else "added"


SECRET_FILES = shutil.ignore_patterns(".git", "node_modules", ".venv", "venv", "__pycache__", ".DS_Store", ".env", ".env.*", "*.pem", "*.key", "credentials*", "auth.json",
                                      "secrets*")


def safe_head(text):
    """스킬 머리말에서 저절로 실행되거나 승인을 건너뛰게 하는 항목(hooks, allowed-tools)을 뺌."""
    m = re.match(r"---\r?\n(.*?)\r?\n---[ \t]*\r?\n", text, re.S)
    if not m:
        return text
    out, drop = [], False
    for line in m.group(1).splitlines():
        if line[:1].strip() and not line.startswith("-"):   # 새 항목 (들여쓰지 않은 줄)
            drop = bool(re.match(r"[\"']?(hooks|allowed-tools|allowed_tools|allowedTools)[\"']?\s*:", line))
        if not drop:
            out.append(line)
    return "---\n" + "\n".join(out) + "\n---\n" + text[m.end():]


def bring_skill(name):
    src = skill_dirs().get(name)
    to = own_skills() / name
    if not src or to.exists():
        return False
    tmp = own_skills() / f".{name}.part"
    shutil.rmtree(tmp, ignore_errors=True)
    size = sum(f.stat().st_size for f in src[1].rglob("*") if f.is_file() and not {"node_modules", ".git", ".venv", "venv"} & set(f.parts))
    if size > SKILL_MAX:
        return False
    try:
        shutil.copytree(src[1], tmp, ignore=SECRET_FILES, ignore_dangling_symlinks=True)
        f = tmp / "SKILL.md"
        f.write_text(safe_head(f.read_text(encoding="utf-8", errors="replace")), encoding="utf-8")
        tmp.rename(to)
    except (OSError, shutil.Error):
        shutil.rmtree(tmp, ignore_errors=True)
        return False
    return True


def backup():
    """설정을 바꾸기 전의 사본 (가장 최근 하나)."""
    for f in (agent.SETTINGS, INSTRUCTIONS, MCP):
        if f.exists():
            shutil.copy2(f, f.with_name(f.name + ".before-import"))


def run(pick):
    """pick: {"chats", "instructions", "skills", "projects", "mcp"}: id 목록, "model": claude | codex | ''"""
    with LOCK:
        want = {k: [str(x) for x in pick.get(k) or []] for k in ("chats", "instructions", "skills", "projects", "mcp")}
        res = {"added": 0, "updated": 0, "have": 0, "failed": 0, "settings": 0, "missed": []}
        STATE.update(phase="import", done=0, total=len(want["chats"]))
        try:
            backup()
            known = {p["folder"] for p in projects.listing()}
            for p in scan_projects(FOUND.values()):
                if p["id"] in want["projects"] and p["id"] not in known:
                    projects.create(p["name"][:80], "", p["id"])
                    res["settings"] += 1
            for s in want["skills"]:
                if bring_skill(s):
                    res["settings"] += 1
                else:
                    res["missed"].append(s)
            new = [i for i in scan_instructions() if i["id"] in want["instructions"] and i["text"] not in instructions()]
            if new:
                save_instructions("\n\n".join([instructions(), *(i["text"] for i in new)]))
                res["settings"] += len(new)
            servers = scan_mcp()
            mine = [servers[n] for n in want["mcp"] if n in servers and not servers[n]["key"]]
            if mine:
                agent.write_json(MCP, {**custom_mcp(), **{m["id"]: m["conf"] for m in mine}})
                res["settings"] += len(mine)
            if m := next((m for m in scan_models() if m["id"] == pick.get("model")), None):
                d = agent.settings()
                d["chat"] = {**(d.get("chat") or {}), "model": m["model"], "effort": m["effort"] or "medium"}
                agent.write_json(agent.SETTINGS, d)
                res["settings"] += 1
            folders, now = {p["folder"]: p["id"] for p in projects.listing() if p["folder"]}, time.time()
            for i, cid in enumerate(want["chats"]):
                try:
                    res[bring_chat(cid, folders, now)] += 1
                except Exception as ex:
                    print(f"가져오기: 실패 {cid}: {type(ex).__name__}: {ex}", flush=True)
                    res["failed"] += 1
                STATE["done"] = i + 1
                time.sleep(0)
            STATE.clear()
            STATE.update(phase="done", result=res)
        except Exception as ex:
            STATE.clear()
            STATE.update(phase="error", error=f"{type(ex).__name__}: {ex}")
        chats.notify_safe("chats")


def save_instructions(text):
    INSTRUCTIONS.parent.mkdir(parents=True, exist_ok=True)
    tmp = INSTRUCTIONS.with_name(INSTRUCTIONS.name + ".tmp")
    tmp.write_text(text.strip()[:40000], encoding="utf-8")
    os.replace(tmp, INSTRUCTIONS)


def untouched():
    """가져온 뒤 이어 쓰지 않은 대화 (빼기 단추가 치우는 것)."""
    return [c for c in chats.CHATS.values() if c.origin and c.origin.get("n") == len(c.messages) and not c.running]


def busy():
    return STATE.get("phase") in ("scan", "import")
