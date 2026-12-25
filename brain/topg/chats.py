"""대화방: 대화 기록을 저장하고, Opus 작업을 화면과 떼어 서버에서 돌림.
화면을 닫거나 다른 대화방으로 가도 작업은 계속되고, 돌아오면 지금까지의 진행을 다시 받아 바로 보여 줌.
War Room: 여러 에이전트(Claude·GPT)가 사용자 목표를 두고 차례로 토론하고, RISE가 목표가 이뤄졌는지 보고 멈춘 뒤 정리함."""
import asyncio, contextlib, json, os, re, shutil, subprocess, tempfile, time, uuid
from pathlib import Path

from topg import agent, projects, seat, winos, work
from topg.plugins import BRAND

DATA = Path(os.environ.get("RISE_DATA", "/tmp/rise-data")) / "chats"
ID = re.compile(r"^[0-9a-f-]{36}$")
MAC_KINDS = ("mac", "browser", "codex")  # Mac 앱이 대신 실행하는 일
CATALOG = [  # Claude 모델 이름 (계정 목록을 받기 전에만 씀). GPT·Gemini는 각 공식 CLI가 알려 준 목록만 씀
    {"provider": "claude", "model": "claude-opus-5-5", "name": "Claude Opus 5.5"},
    {"provider": "claude", "model": "claude-sonnet-5-5", "name": "Claude Sonnet 5.5"},
    {"provider": "claude", "model": "claude-haiku-5-5", "name": "Claude Haiku 5.5"},
    {"provider": "claude", "model": "claude-fable-5-1", "name": "Claude Fable 5.1"},
    {"provider": "gemini", "model": "gemini", "name": "Gemini"},
]
BRANDS = ("claude", "gpt", "gemini")
# 두뇌마다 이 계정(구독)이 쓸 수 있는 모델과 effort. app.brain_models가 채움: 앱을 켤 때, 로그인할 때, 비어 있으면 쓸 때
LISTS = {b: [] for b in BRANDS}
NAMES = {"gpt": "GPT", "gemini": "Gemini"}  # 모델 → 보여 줄 이름 (위 목록에서). "gpt"·"gemini" = 그 CLI의 기본 모델
AGY = asyncio.Lock()   # agy(Gemini)는 한 번에 하나만: 둘이 동시에 만료된 로그인을 새로 쓰면 로그인 파일이 깨져 연결이 풀림 (2026-11-14)
GEMINI_RUNS = [0]
VERIFY = {"gemini": ""}   # Google이 Gemini(Antigravity) 계정 확인을 요구하면 그 확인 주소 (설정 › 두뇌에 '계정 확인' 버튼)      # 지금 답하는 Gemini 수 (그동안 연결 확인은 agy를 또 띄우지 않음)


def brand(m):
    return "gpt" if m.startswith("gpt") else "gemini" if m.startswith("gemini") else "claude"


def valid_model(m):
    """고를 수 있는 모델 이름: Claude, GPT·Gemini는 각 공식 CLI가 알려 준 이름 (계정에 있는지는 쓸 때 fit이 봄)."""
    return bool(re.fullmatch(r"(claude-|gpt|gemini)[\w.-]{0,40}", m or ""))


def connected():
    """연결(로그인)된 두뇌. /api/brains가 볼 때마다 설정 subs에 적음. 아직 모르면 셋 다."""
    subs = agent.settings().get("subs") or BRANDS
    return [b for b in BRANDS if b in subs] or list(BRANDS)


def main_brand():
    """처음 안내에서 고른 주 두뇌. 연결이 끊겼으면 연결된 첫 두뇌."""
    on, b = connected(), agent.settings().get("brain") or "claude"
    return b if b in on else on[0]


def default_of(b):
    """그 두뇌의 기본 모델 (이 계정 목록에서). 목록을 아직 모르면 CLI가 고르게 둠 ("gpt"·"gemini")."""
    ids = [m["model"] for m in LISTS[b]]
    if b == "claude":
        if os.environ.get("RISE_MODEL") in ids:
            return os.environ["RISE_MODEL"]
        return next((m["model"] for m in LISTS[b] if m.get("isDefault")), ids[0]) if ids else agent.MODEL   # 이 계정의 추천 모델: 새 모델이 나오면 따라감
    if b == "gpt" and ids:
        return next((m["model"] for m in LISTS[b] if m.get("isDefault")), ids[0])
    return b


def usable(m):
    """이 계정 목록에 없는 모델(요금제가 바뀜 등) → 그 두뇌의 기본. 목록을 모르면 그대로."""
    b = brand(m)
    return default_of(b) if LISTS[b] and m != "gemini" and m not in {i["model"] for i in LISTS[b]} else m


def no_effort(model):
    """effort를 안 받는 Claude 모델 (Haiku 4.5 등): 목록이 다른 모델의 effort는 알려 주는데 이 모델 것만 비어 있음.
    모두 비어 있으면 Claude Code가 effort를 안 알려 주는 것이라 모르는 것으로 봄."""
    lst = LISTS["claude"]
    return any(m.get("efforts") for m in lst) and any(m["model"] == model and not m.get("efforts") for m in lst)


def effort_known(model, effort):
    """화면이 보낸 effort를 받아도 되는지: 아는 이름이거나, 이 계정의 목록이 그 모델에 된다고 알려 준 것."""
    return bool(effort) and isinstance(effort, str) and not no_effort(model) and (
        effort in (agent.GPT_EFFORTS if brand(model) == "gpt" else agent.EFFORTS) or effort in efforts_of(model)[0])


def efforts_of(model):
    """(그 모델이 받는 effort 목록, 기본 effort). 목록을 모르면 ([], 기본). Gemini는 생각 단계가 모델 이름에 들어 있어 effort가 없음."""
    b = brand(model)
    m = next((x for x in LISTS[b] if x["model"] == model), None)
    if b == "gemini" or no_effort(model):
        return [], ""
    if b == "gpt":
        ok = [e if isinstance(e, str) else e.get("reasoningEffort") for e in (m or {}).get("supportedReasoningEfforts") or []]
        return ok, (m or {}).get("defaultReasoningEffort") or ("medium" if m else "")
    ok = list((m or {}).get("efforts") or []) + (["ultracode"] if m and m.get("efforts") and agent.ultracode_ok(model) else [])
    return ok, "high" if model.startswith("claude-fable") else agent.EFFORT


async def fit(model, effort):
    """쓸 때 맞춤: 연결 안 된 두뇌의 모델 → 연결된 주 두뇌의 기본, 이 계정에 없는 모델 → 그 두뇌의 기본, 그 모델이 안 받는
    effort → 그 모델의 기본. 구독마다 쓸 수 있는 모델·effort가 달라도 빨간 오류가 나지 않게."""
    from topg import app  # app이 chats를 불러오므로 쓸 때 불러옴
    model, b = model or "", brand(model or "")
    if b not in connected():
        b, model, effort = main_brand(), "", ""   # 다른 두뇌로 바뀌면 effort도 그 모델의 기본
    lst = await app.brain_models(b)
    if model not in {m["model"] for m in lst} and (lst or brand(model) != b or not model):
        model = default_of(b)   # 목록을 못 받았으면 고른 모델을 그대로 써 봄
    ok, dflt = efforts_of(model)
    if b == "gemini" or (b == "gpt" and not ok) or no_effort(model):
        return model, ""   # 모르는 effort를 넘기지 않음 (CLI가 정함)
    if not ok:
        return model, effort or dflt
    return model, effort if effort in ok else dflt if dflt in ok else ok[0]


def default_agents():
    """새 War Room 멤버: 연결된 두뇌만. 설정 › 기본값에서 고른 멤버 중 연결된 것, 없으면 연결된 두뇌마다 기본 모델 하나.
    한 두뇌만 연결됐으면 그 두뇌의 모델 둘."""
    on = connected()
    saved = [a if isinstance(a, dict) else {"model": a} for a in (agent.settings().get("war") or {}).get("agents") or []]
    out = [{**a, "model": usable(a["model"])} for a in saved if brand(a["model"]) in on] or [{"model": default_of(b)} for b in on]
    if len(out) == 1:
        first = out[0]["model"]
        out.append({"model": next((m["model"] for m in LISTS[brand(first)] if m["model"] != first), first)})
    return out
CODING = (Path(__file__).parent / "coding_prompt.md").read_text(encoding="utf-8")  # 코딩 탭 지침: Claude Code 시스템 프롬프트 (핵심 부분)
WAR_MAX = 6  # ponytail: 목표 판단이 계속 "아직"이라고 해도 이 바퀴에서 멈춤 (사용량 안전장치)


class Broken(Exception):
    """답이 끝까지 가지 못한 까닭. shown: 화면에 이미 보인 오류 (두 번 보이지 않게)."""

    def __init__(self, why, shown=False):
        super().__init__(why)
        self.shown = shown


class Steps:
    """진행 이벤트에서 기록에 남길 것을 모음: 지금 하는 말, 쓴 도구(바로 앞에 한 말까지), 생각, 오류. 끝난 답도 끊긴 답도 이것으로 저장함."""

    def __init__(self):
        self.text, self.tools, self.think, self.error, self.why = "", [], "", "", ""

    def add(self, e):
        kind = e["type"]
        if kind == "text":
            self.text += e["v"]
        elif kind == "thinking":
            self.think += e["v"]
        elif kind == "tool":   # 도구 앞에 한 말은 답이 아니라 과정: 그 도구에 붙여 "작업 N개"에서 함께 보임
            say, self.text = self.text.strip(), ""
            self.tools.append({"id": e.get("id"), "name": e["name"], "args": e["args"], "out": "", **({"say": say} if say else {})})
        elif kind == "tool_result":
            for t in self.tools:
                if t["id"] == e["id"]:
                    t.update(out=e["v"][:2000], err=bool(e.get("error")))   # 실패·거부한 파일 변경은 "바뀐 파일"에서 뺌
        elif kind == "error":
            self.error, self.why = str(e["v"]), e.get("why") or ""

    def __bool__(self):
        return bool(self.text.strip() or self.tools or self.think.strip() or self.error)

    def did(self):
        """메시지에 붙일 칸들 (있는 것만)."""
        return {**({"tools": self.tools} if self.tools else {}), **({"thinking": self.think} if self.think.strip() else {})}


class Sub:
    """대화방을 보고 있는 화면 하나. mac=True 면 RISE Mac 앱 (화면 조작을 맡을 수 있음)."""

    def __init__(self, mac):
        self.q, self.mac = asyncio.Queue(), mac


def main_brain():
    """새 대화의 기본 모델·effort: 설정 › 기본값에서 고른 모델, 없으면 주 두뇌의 기본. 연결된 두뇌만."""
    if (c := agent.settings().get("chat") or {}).get("model") and brand(c["model"]) in connected():
        return c["model"], "" if no_effort(c["model"]) else c.get("effort") or "medium"
    m = default_of(main_brand())
    return m, efforts_of(m)[1]


# 실시간 알림 통로 (/api/live): 화면이 5초마다 묻지 않아도 되게, 바뀌었을 때만 알려 줌
#  {"type": "chats"} 대화 목록이 바뀜 (새 대화·이름·삭제·답 시작/끝·승인 대기/결정)   {"type": "ring"} 받을 전화가 있음
LIVE: set = set()
LOOP = None  # 서버가 뜰 때 넣어 둠: 다른 스레드(전화 걸기 등)에서도 알릴 수 있게


def notify_safe(kind):
    """어느 스레드에서 불러도 되는 notify."""
    if LOOP:
        LOOP.call_soon_threadsafe(notify, kind)


def notify(kind):
    notify_event({"type": kind})


def notify_event(e):
    """열려 있는 화면들에 알림 하나 (예: 예약된 작업이 끝남 {"type": "task", "name", "chat"})."""
    for q in list(LIVE):
        if q.qsize() < 50:
            q.put_nowait(e)


class Chat:
    def __init__(self, id, title="", messages=None, session="", updated=0.0, kind="chat", agents=None, full=False, model="", effort="", project="",
                 queue=None, paused=False, pinned=False, origin=None, plan=False, base="", rounds=3, at=None):
        self.rounds = rounds   # 코딩 루프의 최대 바퀴 (loop.py). 0 = 목표를 이룰 때까지
        self.at = at or {}     # 코딩 루프가 어디까지 했나 (loop.py). 비어 있으면 하던 일이 없음
        self.kept, self.first, self.live = 0, 0, None   # events 중 기록에 들어간 데까지 · 이번 차례 전의 메시지 수 · 아직 기록에 없는 진행을 적는 파일
        self.plan = plan   # 계획 모드: 읽기만 하고 계획을 내놓음
        self.base = base   # 이 대화가 시작될 때의 폴더 스냅샷 (work.py)
        self.id, self.title, self.messages, self.session, self.updated = id, title, messages or [], session, updated
        self.project = project  # 프로젝트 id (projects.py), 없으면 ""
        self.model, self.effort = model, effort  # 입력창에서 고른 모델·생각 깊이 (비면 기본: Opus 5.5 · medium)
        self.kind, self.agents = kind, agents or []  # kind: chat | war | code | council
        self.task, self.events, self.subs = None, [], set()  # events: 지금 도는 차례의 진행 (도구, 글, 승인…)
        self.inbox, self.delivered = [], []  # 답하는 중 보낸 메시지: 아직 전달 전 / 전달돼 이번 답 앞에 들어갈 것
        # 대기열 (Codex의 후속 메시지 '대기열에 추가'): 답하는 중 보낸 메시지를 쌓아 두고, 차례가 끝나면 맨 앞부터 하나씩 새 차례로 보냄.
        # paused: 사용자가 멈춰서 대기열이 멈춤 (Codex: '중단해서 대기열이 일시 중지되었습니다' · 재개)
        self.queue, self.paused = list(queue or []), bool(paused)
        self.pinned = bool(pinned)   # 옆 목록 맨 위에 고정 (Codex '고정 전환')
        self.origin = origin or {}   # 다른 AI에서 가져온 대화 (importer.py): {"from", "at" 가져온 때, "n" 그때의 메시지 수}
        self.waiting = []  # Mac 앱이 붙기를 기다리는 일 (다른 곳에서 시작한 대화)
        if full:
            agent.FULL.add(id)

    @property
    def running(self):
        return self.task is not None and not self.task.done()

    def pending(self):  # 아직 답하지 않은 승인 수
        asked = {e["id"] for e in self.events if e["type"] == "approve"}
        return len(asked - {e["id"] for e in self.events if e["type"] == "decided"})

    def summary(self):
        return {"id": self.id, "title": self.title, "updated": self.updated, "running": self.running,
                "pending": self.pending(), "kind": self.kind, "project": self.project, "projectName": projects.name(self.project),
                **({"pinned": True} if self.pinned else {}),
                **({"origin": self.origin["from"]} if self.origin and self.origin.get("n") == len(self.messages) else {})}   # 이어 쓰면 보통 대화

    def detail(self):
        if self.kind == "code":
            from topg import loop
            loop.tidy(self)
        for a in self.agents:   # 이 계정에 없는 모델의 멤버: 실제로 쓸 모델과 이름으로 보임 (다음 차례에 저장됨)
            if (m := usable(a["model"])) != a["model"]:
                a.update(model=m, base=NAMES.get(m, m), name=NAMES.get(m, m))
        # 도는 중에는 이번 차례 전의 메시지만: 차례 안에서 이미 저장한 말(코딩 루프의 멤버 등)은 events에도 있어 두 번 보였음
        return {"messages": self.messages[:self.first] if self.running else self.messages, "running": self.running, "events": self.events if self.running else [],
                "kind": self.kind, "agents": self.agents, "full": self.id in agent.FULL, "title": self.title,
                "model": usable(self.model) if self.model else main_brain()[0], "effort": "" if self.model and no_effort(usable(self.model)) else self.effort or main_brain()[1],
                "project": self.project, "projectName": projects.name(self.project), "queue": self.queue, "queuePaused": self.paused,
                "plan": self.plan, "folder": folder_of(self), "rounds": self.rounds,
                **({"at": at} if (at := self.where()) else {}),
                **({"origin": self.origin} if self.origin else {})}

    def where(self):
        """코딩 루프가 지금 하는, 또는 멈춰 있는 단계 (화면이 그 역할을 칠하고 '이어서 하기'를 보임)."""
        if self.kind != "code" or not self.agents or not self.at:
            return None
        return {"step": {"judge": "lead"}.get(self.at["step"], self.at["step"]), "round": self.at["round"], "rounds": self.rounds}

    def save(self):
        if getattr(self, "deleted", False):
            return  # 지운 대화: 멈추면서 다시 저장돼 되살아나지 않게
        DATA.mkdir(parents=True, exist_ok=True)
        d = {"id": self.id, "title": self.title, "messages": self.messages, "session": self.session, "updated": self.updated,
             "kind": self.kind, "agents": self.agents, "full": self.id in agent.FULL, "model": self.model, "effort": self.effort,
             "project": self.project, "queue": self.queue, "paused": self.paused, "pinned": self.pinned,
             **({"plan": True} if self.plan else {}), **({"rounds": self.rounds} if self.rounds != 3 else {}), **({"base": self.base} if self.base else {}),
             **({"at": self.at} if self.at else {}), **({"origin": self.origin} if self.origin else {})}
        agent.write_json(DATA / f"{self.id}.json", d)

    # ----- 아직 기록에 없는 진행: 앱이 갑자기 꺼져도 남게 <대화>.live 에 한 줄씩 -----
    def begin(self):
        """차례의 시작."""
        self.events, self.kept, self.first = [], 0, len(self.messages)
        with contextlib.suppress(OSError):   # 못 적어도 (디스크가 참 등) 답은 그대로 함
            self.live = open(DATA / f"{self.id}.live", "w", encoding="utf-8")

    def said(self, *msgs):
        """끝난 말을 기록에 넣고 저장. 여기까지의 진행은 이제 기록에 있음."""
        self.messages += msgs
        self.kept = len(self.events)
        self.save()
        if self.live:
            with contextlib.suppress(OSError, ValueError):
                self.live.seek(0)
                self.live.truncate()

    def end(self):
        if self.live:
            with contextlib.suppress(OSError):
                self.live.close()
                os.unlink(self.live.name)
            self.live = None

    def publish(self, e):
        if e["type"] in MAC_KINDS:  # 화면 조작·인앱 브라우저·GPT는 Mac 앱 하나에만 보냄. 앱이 없으면 바로 알려 줌
            sub = next((s for s in self.subs if s.mac), None)
            if sub:
                sub.q.put_nowait(e)
            else:  # Mac 앱은 돌고 있는 대화를 5초마다 찾아 붙음. 8초 안에 안 붙으면 실패로
                self.waiting.append(e)
                asyncio.get_running_loop().call_later(8, self.give_up, e)
            return
        self.events.append(e)
        if self.live and e["type"] not in ("queue", "done"):
            with contextlib.suppress(OSError, ValueError):
                self.live.write(json.dumps(e, ensure_ascii=False) + "\n")
                self.live.flush()
        for s in self.subs:
            s.q.put_nowait(e)
        if e["type"] in ("approve", "decided", "done"):
            notify("chats")


    def attach(self, sub):
        self.subs.add(sub)
        if sub.mac:
            for e in self.waiting:
                sub.q.put_nowait(e)
            self.waiting.clear()

    def give_up(self, e):
        if e in self.waiting:
            self.waiting.remove(e)
            if (fut := agent.MACS.get(e["id"])) and not fut.done():
                fut.set_result({"text": "RISE Mac 앱이 켜져 있어야 함", "error": True})


CHATS: dict[str, Chat] = {}


def load_all():
    for f in DATA.glob("*.json") if DATA.exists() else []:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            CHATS[d["id"]] = Chat(**d)
        except (ValueError, KeyError, TypeError) as ex:   # 못 읽는 대화 파일: 조용히 사라지지 않게 한 줄 적음 (파일은 그대로 둠)
            print(f"못 읽는 대화 파일 {f.name}: {type(ex).__name__}: {ex}", flush=True)
    for f in DATA.glob("*.live") if DATA.exists() else []:   # 답하는 중에 앱이 갑자기 꺼짐: 그때까지의 진행을 되살림
        try:
            if chat := CHATS.get(f.stem):
                for line in f.read_text(encoding="utf-8", errors="replace").splitlines():
                    with contextlib.suppress(ValueError):   # 마지막 줄은 쓰다 끊겼을 수 있음
                        chat.events.append(json.loads(line))
                keep_rest(chat, "closed", crashed=True)
                chat.events, chat.kept = [], 0
            if chat or not f.with_suffix(".json").exists():   # 대화 파일을 못 읽은 것이면 진행도 지우지 않고 둠
                f.unlink()
        except Exception as ex:
            print(f"진행을 되살리지 못함 {f.name}: {type(ex).__name__}: {ex}", flush=True)


def get(cid, create=False):
    if not ID.match(cid or ""):
        raise KeyError(cid)
    if cid not in CHATS:
        if not create:
            raise KeyError(cid)
        CHATS[cid] = Chat(cid, full=bool((agent.settings().get("chat") or {}).get("full")))  # 새 대화의 권한: 설정 › 기본값
    return CHATS[cid]


def auto_archive():
    """비활성 채팅 자동 보관 (Codex 설정 › 일반, 기본 끔): 정한 날 수 동안 손대지 않은 대화를 아카이브로. 고정·진행 중·대기열은 그대로.
    목록을 열 때(쓰는 순간) 확인함. 타이머로 돌지 않음."""
    days = int((agent.settings() or {}).get("autoArchiveDays") or 0)
    if days <= 0:
        return
    cut = time.time() - days * 86400
    for c in list(CHATS.values()):
        if c.messages and not c.pinned and not c.running and not c.queue and c.updated and max(c.updated, c.origin.get("at") or 0) < cut:   # 가져온 대화는 가져온 날부터 셈
            remove(c)
            CHATS.pop(c.id, None)


def listing():
    return sorted((c.summary() for c in CHATS.values() if c.messages), key=lambda c: -c["updated"])


def remove(chat, tab=True):
    """대화 지우기: 바로 지우지 않고 data/trash 로 옮김. tab=False: 브라우저 탭을 닫는 프로그램을 띄우지 않음 (가져온 대화 수백 개를 한 번에 뺄 때)."""
    chat.deleted = True
    if chat.running:
        chat.task.cancel()
    f = DATA / f"{chat.id}.json"
    if f.exists():
        (DATA.parent / "trash").mkdir(parents=True, exist_ok=True)
        shutil.move(str(f), str(DATA.parent / "trash" / f.name))
    CHATS.pop(chat.id, None)
    agent.FULL.discard(chat.id)
    if tab and (agent.VM_URL or agent.plugins.nbrowser.OK):   # 에이전트 컴퓨터(또는 전용) 브라우저의 이 대화 탭도 닫음 (기다리지 않음)
        subprocess.Popen(winos.argv(["agent-browser", "close"]), env={**os.environ, "RISE_CHAT": chat.id},
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def rewind(chat, index):
    """index 번째 메시지부터 버림 (수정·다시 생성). Claude 세션은 버린 답을 기억하므로 새로 시작해 앞 대화를 글로 넘김."""
    del chat.messages[index:]
    chat.session, chat.at = "", {}


def search(q):
    q, hits = q.lower(), []
    for c in CHATS.values():
        if not c.messages:
            continue
        found = next((m["content"] for m in c.messages if q in m["content"].lower()), None)
        if q in c.title.lower() or found:
            text = found or c.title
            i = max(text.lower().find(q) - 30, 0)
            hits.append({"id": c.id, "title": c.title, "snippet": text[i:i + 100].replace("\n", " "), "updated": c.updated,
                         **({"origin": c.origin["from"]} if c.origin else {})})
    return sorted(hits, key=lambda h: -h["updated"])[:30]


def coding_note(chat):
    """코딩 대화의 지침 (Claude Code 시스템 프롬프트). 다른 대화는 빈 글."""
    return (f"\n# Coding instructions (Claude Code system prompt; follow them for this chat)\n{CODING}\n" if chat.kind == "code" else "") + (PLAN if chat.plan else "")


PLAN = """
# Plan mode
The user turned on plan mode: this turn only reads and thinks. Nothing can be created, edited, deleted, run or sent; those tools are refused.
Study the code first (read the files that matter, look for existing helpers and conventions), then answer with a plan the user can approve:
what will change and why, the files to touch, the steps in order, how it will be checked, and the risks or open questions. Say what you
verified by reading and what you assume. Do not claim that anything was done. The user presses "Go ahead" to have the plan carried out.
"""


async def checkpoint(chat):
    """차례를 시작하기 전: 작업 폴더의 지금 모습을 찍어 이 질문에 붙임 (되돌리기). 찍지 못해도 (너무 큰 폴더, git 없음) 답은 그대로 함."""
    folder = folder_of(chat)
    if chat.kind != "code" or not folder or chat.plan:
        return
    try:
        sha = await asyncio.to_thread(work.snap, folder)
    except Exception as e:
        print("snapshot:", type(e).__name__, str(e)[:200], flush=True)
        return
    chat.base = chat.base or sha
    last = next((m for m in reversed(chat.messages) if m["role"] == "user"), None)
    if last is not None:
        last["snap"] = sha


def folder_of(chat):
    """코딩 대화가 붙은 프로젝트 폴더 (없으면 "")."""
    try:
        f = projects.get(chat.project).get("folder", "") if chat.project else ""
        return f if f and os.path.isdir(f) else ""   # 방금 만든 폴더가 아직 연결 전이면 기억 폴더에서 (연결되면 그 폴더로)
    except (KeyError, ValueError):
        return ""


def make_agents(models):
    """모델 목록 → War Room 멤버. 하나는 "모델 이름" 또는 {model, effort, name} (GPT·Gemini 이름은 화면이 CLI 목록에서 붙여 줌).
    같은 모델을 또 부르면 이름 뒤에 번호."""
    out = []
    for x in models:
        x = x if isinstance(x, dict) else {"model": x}
        m = str(x.get("model") or "")
        if not valid_model(m):
            continue
        prov = brand(m)
        if usable(m) != m:   # 이 계정에 없는 모델: 그 두뇌의 기본 (이름도 그 모델 것으로)
            m, x = usable(m), {**x, "name": ""}
        known = NAMES.get(m) or next((c["name"] for c in CATALOG if c["model"] == m), None)
        base = known or str(x.get("name") or "").strip()[:40] or m
        effort = "" if no_effort(m) else x["effort"] if effort_known(m, x.get("effort")) else "medium"
        n = sum(a["model"] == m for a in out)
        out.append({"provider": prov, "model": m, "base": base, "effort": effort, "id": uuid.uuid4().hex[:8],
                    "name": base + (f" ({n + 1})" if n else "")})
    return out


GO_ON = "Continue exactly where you stopped. Everything done so far is still in place: check where it stands, then do only what is left. Do not start over."


def start(chat, text, voice, auto=False, go=False, by=None):
    # by: 이 차례를 비서 대신 맡는 것 (noca_turn)
    # auto: 사용자가 친 글이 아니라 RISE가 이어서 하라고 넣은 것 (대화 중 플러그인을 연결한 뒤, 이어서 하기). 화면은 작은 알림 줄로 보여 줌
    # go: '이어서 하기'를 누름. 새 부탁이 아니라 멈춘 자리에서 계속
    if text:
        chat.messages.append({"role": "user", "content": text, **({"auto": True} if auto else {}), **({"go": True} if go else {})})
        chat.title = chat.title if chat.title and chat.title not in ("War Room", "Council") else text[:40]
    if not chat.agents:
        chat.at = {}   # 역할을 나누지 않고 이어 감: 멈춰 있던 루프는 더 이어 갈 수 없음
    chat.updated = time.time()
    chat.save()
    chat.begin()
    if by:
        chat.task = asyncio.create_task(by(chat))
    elif chat.kind == "council":
        from topg import council  # council이 chats를 불러오므로 쓸 때 불러옴
        chat.task = asyncio.create_task(council.turn(chat))
    elif chat.kind == "code" and chat.agents:   # 코딩: 역할을 나눴으면 루프, 아니면 고른 모델 혼자
        from topg import loop
        chat.task = asyncio.create_task(loop.turn(chat))
    else:
        chat.task = asyncio.create_task(war_turn(chat) if chat.kind == "war" else turn(chat, voice))
    chat.task.add_done_callback(lambda _t: after_turn(chat))


def asked(messages):
    """마지막으로 사용자가 부탁한 메시지의 자리 ('이어서 하기'는 부탁이 아님). 없으면 -1."""
    return max((i for i, m in enumerate(messages) if m["role"] == "user" and not m.get("go")), default=-1)


def unfinished(chat):
    """이어서 할 것이 있는지: 멈춘 코딩 루프, 끊긴 말, 아직 답이 없는 질문."""
    if not chat.messages:
        return False
    last = chat.messages[-1]
    return bool(chat.where() or last.get("cut") or last["role"] in ("user", "agent"))


def go_on(chat):
    """'이어서 하기': 멈춘 바로 그 자리에서. Council은 답하지 못한 멤버만 다시 (같은 질문이라 새 줄을 넣지 않음)."""
    if chat.kind == "council":
        from topg import council
        council.reopen(chat)
        return start(chat, "", False)
    start(chat, GO_ON, False, auto=True, go=True)


def after_turn(chat):
    """차례가 완전히 끝난 뒤(작업이 끝난 다음): 대화 중 연결한 플러그인이 있으면 이어서 하고, 아니면 대기열 맨 앞을 보냄."""
    chat.end()
    if chat.running or getattr(chat, "deleted", False):
        return
    if name := agent.RESUME.pop(chat.id, None):   # 카드에서 연결한 플러그인: 그 도구는 다음 차례부터 쓸 수 있어서 바로 이어서 함
        return start(chat, f"[{name} connected] Continue the request above with {name} now.", False, auto=True)
    if chat.queue and not chat.paused:
        m = chat.queue.pop(0)
        chat.save()
        start(chat, m["text"], False)


def queue_changed(chat):
    chat.save()
    if chat.running:   # 다른 창도 같은 대기열을 보게
        chat.publish({"type": "queue", "items": chat.queue, "paused": chat.paused})


def queue_add(chat, text):
    item = {"id": uuid.uuid4().hex[:12], "text": text}
    chat.queue.append(item)
    queue_changed(chat)
    return item


def queue_take(chat, qid):
    """대기열에서 하나를 뺌 (삭제·편집·현재 작업 조정). 이미 보낸 것이면 None."""
    for i, m in enumerate(chat.queue):
        if m["id"] == qid:
            chat.queue.pop(i)
            queue_changed(chat)
            return m
    return None


async def relay(chat, events, keep_session=True, who=None, on_session=None):
    """agent.run 이벤트를 화면에 보내며 답과 과정을 모음: (답, {tools, thinking}). 오류로 끝나면 Broken (그때까지의 진행은 화면과 chat.events에 있음).
    who: War Room에서 승인을 묻는 에이전트 이름. on_session: 세션을 대화가 아니라 부른 쪽이 가질 때 (코딩 루프의 멤버마다)."""
    st, final = Steps(), ""
    async for e in events:
        if e["type"] == "session":
            if keep_session and chat.session != e["id"]:
                chat.session = e["id"]
                chat.save()   # 시작하자마자 적어 둠: 도중에 앱이 꺼져도 같은 세션에서 이어 말하게
            if on_session:
                on_session(e["id"])
            continue
        if e["type"] == "final":
            final = e["v"]
            continue
        if e["type"] == "usage":
            chat.last_usage = e["v"]
        if e["type"] == "approve" and who:
            e["who"] = who
        st.add(e)
        chat.publish(e)
    if st.error:
        raise Broken(st.error, shown=True)
    return final or st.text, st.did()


def inject(chat, text):
    """답하는 중 보낸 메시지: 화면에 바로 보이게 진행 통로에 싣고, 에이전트가 다음 걸음에 받도록 대기열에 둠."""
    mid = uuid.uuid4().hex[:12]
    chat.inbox.append({"id": mid, "text": text})
    chat.publish({"type": "user", "id": mid, "v": text})
    return mid


def deliver(chat):
    """대기열의 메시지를 넘김 (화면에는 '전달됨'). 에이전트에게 넘길 글들을 돌려줌."""
    got = []
    while chat.inbox:
        m = chat.inbox.pop(0)
        chat.publish({"type": "picked", "id": m["id"]})
        chat.delivered.append({"role": "user", "content": m["text"], "id": m["id"]})
        got.append(m["text"])
    return got


def unsend(chat):
    """멈추거나 실패해 아직 전달 못 한 메시지: 대화에 넣지 않고 화면의 입력창으로 돌려보냄 (Claude Code처럼 고쳐 다시 보내게)."""
    for m in chat.inbox:
        chat.publish({"type": "unsent", "id": m["id"], "v": m["text"]})
    chat.inbox.clear()


def settle(chat):
    """넘긴 메시지를 대화 기록에 넣음. 답을 적기 전에 부르면 메시지가 답 앞에 놓임."""
    chat.messages += chat.delivered
    chat.delivered = []


CLOSING = [False]   # 앱이 꺼지는 중 (app.lifespan)


def keep_rest(chat, why, crashed=False):
    """차례가 끝까지 못 감: 화면에 보이던 진행을 버리지 않고 '끊긴 말'(cut)로 기록함. 다른 데 갔다 와도, 앱을 껐다 켜도 그대로 보이고
    이어서 하기도 여기서부터. why: stopped(사용자) · closed(앱이 꺼짐) · error. crashed: 앱이 갑자기 꺼져 적어 둔 진행만 남음 (끝난 말도 여기 있을 수 있음)."""
    from topg import council, loop
    settle(chat)
    out, st, who = [], Steps(), None

    def block(end=None):
        """한 사람의 말을 닫음. end: 끝까지 말한 것(spoke). 없으면 끊긴 것."""
        if not st:
            return
        by = who or {}
        text, v = loop.verdict(st.text, *loop.SAID) if by.get("job") else (st.text.strip(), "")
        m = {"role": "assistant", **({"name": by["name"]} if by else {})} if not by or by["provider"] == "rise" else {
            "role": "agent", "agent": by["agent"], "name": by["name"], "provider": by["provider"],
            **({"job": by["job"], "round": chat.at.get("round", 0)} if by.get("job") else {})}
        out.append({**m, "content": text, **st.did(), **({"verdict": v} if v and end else {}), **({"error": st.error} if st.error else {}),
                    **({} if end else {"cut": st.why or ("error" if st.error and why != "stopped" else why)})})

    rest = chat.events[chat.kept:]
    for e in rest:
        if e["type"] == "speaker":
            block()
            st, who = Steps(), e
        elif e["type"] == "spoke":
            block(e)
            st, who = Steps(), None
        elif e["type"] == "user" and crashed:   # 답하는 중 보낸 말 (꺼지지 않았으면 settle·unsend가 맡음)
            out.append({"role": "user", "content": e["v"]})
        else:
            st.add(e)
    block()
    if crashed:
        out = council.revive(rest) + out
    if out:
        chat.said(*out)


def halt(chat, ex):
    """차례의 except에서: 까닭을 화면에 보이고, 한 데까지 기록하고, 못 전한 글은 입력창으로, 대기열은 멈춤 (재개를 눌러야 보냄)."""
    stopped = isinstance(ex, asyncio.CancelledError)
    if stopped:
        chat.publish({"type": "stopped"})
    elif not getattr(ex, "shown", False):
        chat.publish({"type": "error", "v": str(ex) if isinstance(ex, Broken) else f"{type(ex).__name__}: {ex}".rstrip(": ")})
    keep_rest(chat, ("closed" if CLOSING[0] else "stopped") if stopped else "error")
    unsend(chat)
    chat.paused = bool(chat.queue)


def finish(chat, answer):
    """차례의 끝 (잘 끝났든 멈췄든)."""
    deliver(chat)
    settle(chat)
    chat.updated = time.time()
    chat.save()
    chat.publish({"type": "done", "answer": answer})


async def turn(chat, voice):
    t0, answer = time.time(), ""
    model, effort = (chat.model, chat.effort or main_brain()[1]) if chat.model else main_brain()
    try:
        await checkpoint(chat)
        model, effort = await fit(model, effort)
        if chat.model and (model, effort) != (chat.model, chat.effort):
            chat.model, chat.effort = model, effort   # 이 계정에서 안 되던 선택을 실제로 쓰는 모델로 (화면 칩도 같이)
        while True:
            answer, chat.last_usage = "", None
            if brand(model) != "claude":  # GPT·Gemini CLI는 도는 중에 글을 받지 못함: 아래에서 다음 차례로
                answer, did = await cli_turn(chat, brand(model), model, effort)
            else:
                answer, did = await relay(chat, agent.run(chat.messages, chat.session, chat.id, voice, model=model, effort=effort,
                                                          take=lambda: deliver(chat), extra=projects.note(chat.project) + coding_note(chat),
                                                          folder=folder_of(chat), look=chat.plan, steps=None if chat.kind == "code" else agent.STEPS))
            settle(chat)
            if not answer:   # 아무 말 없이 끝남
                keep_rest(chat, "error")
                unsend(chat)   # 그 사이 보낸 메시지: 답 없이 기록에 묻히지 않게 입력창으로 돌려줌
                break
            chat.said({"role": "assistant", "content": answer, "secs": round(time.time() - t0),  # "2분 46초 동안 작업함"
                       **did, **({"usage": chat.last_usage} if chat.last_usage else {})})
            if not chat.inbox:
                break
            deliver(chat)  # 답이 끝났는데 남은 메시지: 그 메시지를 다음 차례로 바로 이어 답함
            settle(chat)
            voice = False
    except (asyncio.CancelledError, Exception) as ex:
        halt(chat, ex)
    finish(chat, answer)


# ---------- GPT·Gemini 두뇌: 컨테이너 안의 공식 프로그램 (Codex CLI, Antigravity CLI). 로그인은 사용자가 그 프로그램에 직접 ----------
MCP = str(Path(__file__).resolve().parent / "mcp_computer.py")   # GPT·Gemini에 꽂는 computer 도구 (Claude의 computer 도구와 같은 동작·승인·자리 잠금)
AGY_MCP = [False]


async def agy_mcp():
    """Gemini(Antigravity)에 computer 도구 서버를 한 번 등록 (설정은 rise-home 볼륨에 남음). 대화 id는 실행 때 환경으로 넘김."""
    if not AGY_MCP[0]:
        q = await asyncio.create_subprocess_exec(*winos.argv(["agy", "mcp", "remove", "rise"]), stdin=asyncio.subprocess.DEVNULL,
                                                 stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
        await q.wait()   # 앞 판이 등록한 옛 경로가 남아 있으면 지우고 지금 경로로 다시
        p = await asyncio.create_subprocess_exec(*winos.argv(["agy", "mcp", "add", "rise", *winos.argv(["python3", MCP])]), stdin=asyncio.subprocess.DEVNULL,
                                                 stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
        AGY_MCP[0] = await p.wait() == 0


def codex_event(line):
    """`codex exec --json`의 한 줄 → 화면 이벤트들 (codex-cli 0.179 형식). 모르는 줄은 빈 목록."""
    try:
        d = json.loads(line)
    except ValueError:
        return []
    if not isinstance(d, dict):
        return []
    if d.get("type") == "turn.completed":
        u = d.get("usage") or {}
        return [{"type": "usage", "v": {"in": u.get("input_tokens") or 0, "out": u.get("output_tokens") or 0, "cached": u.get("cached_input_tokens") or 0}}]
    it = d.get("item") or {}
    done, kind, tid = d.get("type") == "item.completed", it.get("type"), str(it.get("id"))
    if d.get("type") not in ("item.started", "item.completed") and not (d.get("type") == "item.updated" and kind == "todo_list"):
        return []
    if kind == "reasoning" and done and it.get("text"):
        return [{"type": "thinking", "v": it["text"] + "\n\n"}]
    if kind == "web_search":   # 찾는 말은 끝날 때 옴
        return [{"type": "tool", "id": tid, "name": "WebSearch", "args": json.dumps({"query": it.get("query") or ""}, ensure_ascii=False)},
                {"type": "tool_result", "id": tid, "v": "", "error": False}] if done else []
    if kind == "command_execution":
        if done:
            return [{"type": "tool_result", "id": tid, "v": str(it.get("aggregated_output") or "")[:4000], "error": bool(it.get("exit_code"))}]
        return [{"type": "tool", "id": tid, "name": "Bash", "args": json.dumps({"command": it.get("command") or ""}, ensure_ascii=False)}]
    if kind == "mcp_tool_call":
        if done:
            return [{"type": "tool_result", "id": tid, "v": "", "error": bool(it.get("error"))}]
        return [{"type": "tool", "id": tid, "name": f"mcp__{it.get('server')}__{it.get('tool')}", "args": json.dumps(it.get("arguments") or {}, ensure_ascii=False)}]
    if kind == "file_change" and done:   # 무엇을 어떻게 고쳤는지는 작업 패널의 차이가 보여 줌: 여기서는 파일 이름만
        return [x for i, c in enumerate(it.get("changes") or []) if isinstance(c, dict) for x in (
            {"type": "tool", "id": f"{tid}-{i}", "name": "Edit", "args": json.dumps({"file_path": str(c.get("path") or "")}, ensure_ascii=False)},
            {"type": "tool_result", "id": f"{tid}-{i}", "v": "", "error": it.get("status") == "failed"})]
    if kind == "todo_list":
        todos = [{"content": str(x.get("text") or ""), "status": "completed" if x.get("completed") else "pending"} for x in it.get("items") or [] if isinstance(x, dict)]
        return [{"type": "tool", "id": tid, "name": "TodoWrite", "args": json.dumps({"todos": todos}, ensure_ascii=False)}, {"type": "tool_result", "id": tid, "v": "", "error": False}]
    return []


QUIET = 900   # 초. 이만큼 아무 소식이 없으면 멈춘 것으로 봄


async def codex_stream(p, feed, on):
    """Codex의 진행(JSON 줄)을 읽는 대로 on에 넘김. 오류를 보여 줄 때 쓸 글만 모아 돌려줌."""
    if feed:
        p.stdin.write(feed)
        await p.stdin.drain()
        p.stdin.close()
    log = []
    while raw := await asyncio.wait_for(p.stdout.readline(), QUIET):   # 일하는 동안에는 줄이 계속 옴: 오래 걸려도 끊지 않고, 아무 소식이 없을 때만
        line = raw.decode("utf-8", errors="replace").strip()
        if not line.startswith("{"):
            log.append(line)
            continue
        for e in codex_event(line):
            on(e)
        with contextlib.suppress(ValueError, AttributeError):
            d = json.loads(line)
            if d.get("type") in ("error", "turn.failed"):
                log.append(str(d.get("message") or (d.get("error") or {}).get("message") or line))
    await p.wait()
    return "\n".join(log[-40:]).encode("utf-8")


async def cli_ask(provider, prompt, model, effort, write=False, full=False, chat_id="", folder="", look=False, on=None):
    """공식 CLI에 한 번 묻고 (답, 오류인지)를 돌려줌. write: 기억 폴더(vault)만 고칠 수 있음. full: 바탕화면도 (전체 허용 대화).
    chat_id: 이 대화 (에이전트 컴퓨터를 쓸 때 승인 카드·자리 잠금·브라우저 탭이 이 대화에 붙음).
    folder: 코딩 대화의 프로젝트 폴더. 그 폴더에서 돌고 그 안은 고칠 수 있음 (사용자가 코딩하라고 고른 폴더).
    look: 읽기만 (Council). 폴더가 있어도 못 고치고, 도구 서버는 플러그인 읽기만 내줌. on: 진행 이벤트를 받을 함수."""
    write, full = (False, False) if look else (write or bool(folder), full)
    fd, out = tempfile.mkstemp(prefix="rise-", suffix=".txt")
    os.close(fd)
    out = Path(out)
    # Gemini는 쓸 수 있는 도구를 미리 적어 줘야 함: rise 도구 서버의 도구 + 연결된 플러그인 도구 (바꾸는 것은 RISE 승인 카드가 막음)
    allow = (([] if look else ["computer", "hand_to_user", "connect_plugin", "schedule_task"])
             + [t["name"] for t in await asyncio.to_thread(agent.plugins.proxy_tools)]) if provider != "gpt" and (agent.VM_URL or chat_id) else []
    if any("__" in n for n in allow) and not look:
        allow += ["plugin_file", "plugin_upload"]
    if provider != "gpt" and agent.plugins.noca.OK and chat_id and not look:
        allow.append("noca")
    nocable = agent.plugins.noca.OK and bool(chat_id) and not look
    win_env = (',PYTHONUTF8="1"' if winos.WIN else "") + (',RISE_LOOK="1"' if look else "") + (',RISE_NOCA="1"' if nocable else "")
    # Windows의 명령 한 줄은 32,767자까지, Linux는 글 하나가 128KB까지: 긴 글은 표준 입력(Codex)이나 파일(agy)로
    long = len(prompt.encode("utf-8")) > 100_000
    if provider == "gpt":
        # 전체 허용 대화: Codex 자체 샌드박스(bubblewrap)는 Docker 안에서 못 뜨므로 끄고 컨테이너를 경계로 삼음 (Codex 문서의 "바깥에서
        # 이미 가둔 환경" 방식. Claude의 전체 허용과 같은 범위). 그래야 셸 도구(에이전트 컴퓨터·웹 도구·주식·기억 검색)를 쓸 수 있음
        cmd = ["codex", "exec", "--skip-git-repo-check", "-C", folder or str(agent.VAULT),
               # 코딩 대화(folder)도: Docker 안에서는 Codex 자체 샌드박스가 못 떠서 파일을 읽지도 못함 → 고른 폴더에서 바로 돔
               # Docker 없는 판: Codex 자체 샌드박스(macOS Seatbelt)가 다시 뜨므로 그걸 씀. 전체 허용 대화만 제한 없이
               "-s", ("danger-full-access" if full else "workspace-write" if write else "read-only") if agent.NATIVE
               else "read-only" if look else "danger-full-access" if full or folder else "workspace-write" if write else "read-only",
               *(["-c", 'windows.sandbox="unelevated"'] if winos.WIN else []),   # 관리자 승인 없이 되는 Codex 샌드박스
               # 물어볼 사람이 없는 실행: 기본값(on-request)이면 "승인이 필요하다"며 될 일도 안 하고 멈출 때가 있음. 막힌 것은 샌드박스가 막음
               "-c", 'approval_policy="never"',
               *(["-m", model] if model != "gpt" else []),   # "gpt" = 이 계정의 Codex 기본 모델 (목록을 못 받았을 때)
               *(["-c", f'model_reasoning_effort="{effort}"'] if effort else []), "-o", str(out),
               # rise 도구 서버: 에이전트 컴퓨터(있을 때)와 대화 속 플러그인 연결 카드. 대화가 있을 때만 (카드가 그 대화에 뜸)
               *(["-c", f'mcp_servers.rise.command={json.dumps(winos.argv(["python3"])[0])}', "-c", f'mcp_servers.rise.args=[{json.dumps(MCP)}]',
                  "-c", f'mcp_servers.rise.env={{RISE_CHAT="{chat_id}",VM_URL="{agent.VM_URL}",RISE_BRAIN_PORT="{os.environ.get("RISE_BRAIN_PORT", "")}"{win_env}}}',
                  "-c", "mcp_servers.rise.tool_timeout_sec=900",
                  "-c", 'mcp_servers.rise.default_tools_approval_mode="approve"'] if agent.VM_URL or chat_id else []),   # 승인은 RISE 승인 카드가 맡음
               *(["--json"] if on else []),   # 진행을 한 줄씩 받음 (답은 그대로 -o 파일에서)
               "-" if winos.WIN or long else prompt]
    else:
        if long or winos.WIN and len(prompt) > 20000:   # agy는 글을 명령으로만 받음: 긴 글은 파일로 두고 읽게 함
            out.write_text(prompt, encoding="utf-8")
            prompt = f"Read the file {winos.shown(out)} completely. It holds your full instructions and the conversation. Follow it and answer the latest message in it."
            extra_dir = ["--add-dir", str(out.parent)]
        else:
            extra_dir = []
        cmd = ["agy", "-p", prompt, "--output-format", "text", *extra_dir,
               *(["--settings", json.dumps({"permissions": {"allow": [f"mcp(rise/{n})" for n in allow]}})] if allow else []), *(["--add-dir", str(agent.DESKTOP)] if full else []), *(["--add-dir", folder] if folder else []),
               *(["--mode", "accept-edits"] if write or full else []), *(["--dangerously-skip-permissions"] if full else []),  # 전체 허용: 셸 도구도 묻지 않고
               *(["--model", model] if model != "gemini" else [])]   # Gemini 생각 단계는 모델 이름에 들어 있음 (…-high)
    gemini, late = provider == "gemini", False
    feed = prompt.encode("utf-8") if (winos.WIN or long) and not gemini else None
    try:
        async with AGY if gemini else contextlib.nullcontext():   # Gemini는 한 번에 하나 (AGY 참고)
            GEMINI_RUNS[0] += gemini
            if gemini and on:
                on({"type": "start"})   # 앞의 Gemini가 끝나 이제 시작함
            try:
                if gemini and winos.WIN:
                    await asyncio.to_thread(agent.clis.ensure, "agy")
                if gemini and (agent.VM_URL or chat_id):
                    await agy_mcp()
                p = await asyncio.create_subprocess_exec(*winos.argv(cmd), cwd=folder or str(agent.VAULT),
                                                         stdin=asyncio.subprocess.PIPE if feed else asyncio.subprocess.DEVNULL,
                                                         stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
                                                         limit=32 * 1024 * 1024,   # 명령 출력이 든 JSON 한 줄이 길 수 있음
                                                         env={**os.environ, "RISE_CHAT": chat_id, **({"RISE_LOOK": "1"} if look else {}), **({"RISE_NOCA": "1"} if nocable else {})})
                try:
                    if on and not gemini:
                        raw = await codex_stream(p, feed, on)
                    else:
                        raw, _ = await asyncio.wait_for(p.communicate(feed), QUIET)
                except asyncio.TimeoutError:   # 15분 동안 답이 없음: 오류로 돌려줌 (War Room은 이 멤버만 빼고 계속)
                    p.kill()
                    await p.wait()
                    raw, late = b"", True
                except asyncio.CancelledError:
                    p.kill()
                    raise
            finally:
                GEMINI_RUNS[0] -= gemini
    finally:
        text = out.read_text(encoding="utf-8", errors="replace").strip() if out.exists() and not gemini else ""
        out.unlink(missing_ok=True)
        if chat_id:
            seat.release(chat_id)   # 이 대화가 잡은 에이전트 컴퓨터 자리를 내놓음
            agent.plugins.noca.leave(chat_id)   # 그 CLI가 맡기고 기다리던 NOCA의 일도 끝냄
    log = raw.decode("utf-8", errors="replace").strip()
    if late:
        return {"gpt": "ChatGPT(Codex)", "gemini": "Gemini(Antigravity)"}[provider] + " 응답 없음 (15분)", True
    if p.returncode != 0 or not (text or log):
        name = {"gpt": "ChatGPT(Codex)", "gemini": "Gemini(Antigravity)"}[provider]
        verify = re.search(r"https://accounts\.google\.com\S+", log) if "not eligible" in log else None
        if verify:   # Google이 계정 확인을 요구함 (무료 계정 첫 사용 등): 긴 오류 대신 확인 링크만
            VERIFY["gemini"] = verify.group(0)
            return f"{name}: Google 계정 확인이 필요해요. {verify.group(0)}", True
        hint = " 로그인이 안 돼 있으면 설정 › 두뇌에서 다시 로그인하세요." if re.search(r"log ?in|sign in|auth", log, re.I) else ""
        return f"{name} 응답 실패.{hint}\n\n" + log[-1500:], True
    if gemini:
        VERIFY["gemini"] = ""
    return text or log, False


def progress(chat):
    """cli_ask가 알려 주는 진행을 화면에 보내며 모음. (모은 것, 받을 함수)"""
    st = Steps()

    def on(e):   # GPT의 진행 (명령·파일 변경·검색·할 일)을 Claude처럼 보여 줌. Gemini CLI는 진행을 알려 주지 않음
        st.add(e)
        if e["type"] == "usage":
            chat.last_usage = e["v"]
        if e["type"] in ("tool", "tool_result", "thinking"):
            chat.publish(e)
    return st, on


async def cli_turn(chat, provider, model, effort):
    """메인 대화를 GPT·Gemini로: 정체·기억·앞 대화를 글 하나로 넘겨 답을 받음 (두 CLI는 세션을 이어가지 않음). (답, 과정)"""
    st, on = progress(chat)
    text, err = await cli_ask(provider, agent.codex_prompt(chat.messages, full=chat.id in agent.FULL, project=projects.note(chat.project) + coding_note(chat), folder=folder_of(chat), look=chat.plan),
                              model, effort, write=True, full=chat.id in agent.FULL, chat_id=chat.id, folder=folder_of(chat), look=chat.plan, on=on)
    if err:
        raise Broken(text)
    chat.publish({"type": "text", "v": text})
    chat.session = ""   # Claude 세션은 이 차례를 모름: 다음에 Claude가 답할 때 앞 대화를 글로 넘겨받게
    await asyncio.to_thread(agent.log_turn, chat.messages[-1]["content"], text)
    return text, st.did()


async def noca_turn(chat):
    """NOCA 막대에서 맡긴 일: 비서를 거치지 않고 바로 NOCA에게. 맡긴 글·걸음·결과는 보통 대화로 남아, 나중에 이 대화에서 비서와 이어 갈 수 있음."""
    t0, answer, st, text = time.time(), "", Steps(), chat.messages[-1]["content"]

    def on(e):
        st.add(e)
        chat.publish(e)
    past = "\n".join(f"- {'They asked' if m['role'] == 'user' else 'What came of it'}: {agent.told(m)[:1500]}" for m in chat.messages[-7:-1])   # NOCA는 앞의 일을 기억하지 못함
    try:
        r = await agent.plugins.noca.job(chat.id, text + (f"\n\nFor context only, what came before in this conversation (already dealt with; do not do it again):\n{past}" if past else ""), on)
        if r.get("stopped"):
            raise asyncio.CancelledError
        if r.get("problem"):
            raise Broken(r["problem"])
        answer = r.get("text") or ""
        chat.publish({"type": "text", "v": answer})
        chat.session = ""   # Claude 세션은 이 차례를 모름: 다음에 비서가 답할 때 앞 대화를 글로 넘겨받게
        chat.said({"role": "assistant", "content": answer, "secs": round(time.time() - t0), **st.did()})
        with contextlib.suppress(OSError):
            await asyncio.to_thread(agent.log_turn, text, answer)
    except (asyncio.CancelledError, Exception) as ex:
        halt(chat, ex)
    finally:
        seat.release(chat.id)
    unsend(chat)   # NOCA는 도중에 온 메시지를 받지 않음: 입력창으로 돌려줌
    finish(chat, answer)


# ---------- War Room ----------

def war_log(chat):
    """지금까지의 토론을 글로 (각 에이전트에게 넘김)."""
    lines = []
    for m in chat.messages[-40:]:
        who = {"user": agent.user_name() or "User", "note": f"{agent.assistant_name()} (진행)"}.get(m["role"]) or m.get("name") or agent.assistant_name()
        lines.append(f"[{who}]\n{agent.told(m)[:6000]}")
    return "\n\n".join(lines)


def war_prompt(chat, a, goal):
    others = ", ".join(x["name"] for x in chat.agents if x["id"] != a["id"]) or "없음"
    gpt_note = ("" if a["provider"] != "gpt" else
                f"\n- You run through your CLI in {BRAND}. " + ("You may change files in the Desktop folder." if chat.id in agent.FULL else
                "Your sandbox is read-only: read files freely, but if something must be changed, say exactly what, "
                "and a Claude agent will do it with the user's approval."))
    return (f"# War Room — {chat.title}\n"
            f"Participants: the user (who sets the goal), you ({a['name']}), other agents: {others}, "
            f"and {agent.assistant_name()} (the user's personal assistant, who moderates and summarizes).\n"
            f"The user's goal for this discussion: {goal}\n\n"
            "Rules:\n- Work with the other agents toward the goal. Build on, challenge or correct what they said; "
            "point out mistakes and gaps; propose concrete answers and next steps. Address others by name.\n"
            "- Don't repeat points already made. If you agree, say so in one line and add only what is new.\n"
            "- Keep it focused (usually under 250 words). Use tools when facts or files are needed.\n"
            "- Speak only as yourself; never write lines for other participants.\n"
            "- " + agent.lang_note() + "\n" + agent.call_note() + gpt_note +
            f"\n\n--- Discussion so far ---\n{war_log(chat)}\n\n--- Your turn, {a['name']} ---")


async def mac_call(chat, kind, payload, timeout):
    """Mac 앱에 일을 맡기고 결과 글을 받음 (GPT = Codex CLI)."""
    rid = uuid.uuid4().hex
    agent.MACS[rid] = asyncio.get_running_loop().create_future()
    chat.publish({"type": kind, "id": rid, **payload})
    try:
        r = await asyncio.wait_for(agent.MACS[rid], timeout)
    except asyncio.TimeoutError:
        r = {"text": "Mac 앱 응답 없음", "error": True}
    finally:
        agent.MACS.pop(rid, None)
    return r


async def speak(chat, a, goal):
    """에이전트 한 명의 차례. (답, 과정). 못 했으면 Broken."""
    m, e = await fit(a["model"], a.get("effort"))
    if m != a["model"]:  # 이 계정에서 안 되는 모델: 실제로 쓰는 모델과 이름으로 (칩도 같이)
        a.update(model=m, provider=brand(m), base=NAMES.get(m, m), name=NAMES.get(m, m))
    a["effort"] = e
    prompt = war_prompt(chat, a, goal)
    if a["provider"] in ("gpt", "gemini"):
        text, err = await cli_ask(a["provider"], prompt, a["model"], a["effort"], full=chat.id in agent.FULL, chat_id=chat.id,
                                  folder=folder_of(chat), look=chat.plan)
        if err:
            raise Broken(text)
        chat.publish({"type": "text", "v": text})
        return text, {}
    who = (f"You are {a['name']}, an AI agent taking part in the user's War Room: a group discussion with other AI agents "
           f"(Claude and GPT models), moderated by {agent.assistant_name()}, the user's personal assistant. " + agent.call_note()
           + agent.lang_note() + f" You are not {agent.assistant_name()}.")
    text, did = await relay(chat, agent.run([{"role": "user", "content": prompt}], None, chat.id, False,
                                            model=a["model"], who=who, log=False, effort=a["effort"], folder=folder_of(chat), look=chat.plan),
                            keep_session=False, who=a["name"])
    if not text:   # 빈 답: 오류로 쳐서 남은 바퀴에서 다시 부르지 않음
        raise Broken("응답 없음")
    return text, did


async def brain_ask(prompt):
    """RISE 자신의 짧은 판단: 연결된 주 두뇌로 (Claude를 연결하지 않은 사람도 War Room이 돌게). 실패하면 빈 글."""
    try:
        m, e = await fit(*main_brain())
        if brand(m) == "claude":
            return await agent.ask(prompt, model=m)
        text, err = await cli_ask(brand(m), prompt, m, e)
        return "" if err else text
    except asyncio.CancelledError:
        raise
    except Exception:   # 판단을 못 받음: 방 전체를 멈추지 않고 빈 글로 (정리 단계가 오류를 보여 줌)
        return ""


async def moderate(chat, goal):
    """RISE가 목표가 이뤄졌는지 판단. (끝났나, 아직 남은 것)"""
    when = ("Has the goal been achieved? It is achieved when the question is answered or a concrete plan is agreed with no open "
            "disagreement or missing piece worth another round, or when another round would add nothing new. ")
    raw = await brain_ask(
        f"You moderate a team of AI agents working for the user. The user's goal: {goal}\n" + projects.note(chat.project)
        + f"\n{war_log(chat)}\n\n" + when +
        'Reply with JSON only: {"done": true or false, "next": "if not done: one short sentence in ' + agent.lang_name()
        + ' saying what the agents must still settle"}')
    m = re.search(r"\{.*\}", raw, re.S)
    try:
        v = json.loads(m.group(0))
        return bool(v.get("done")), str(v.get("next") or "")
    except (AttributeError, ValueError):
        return True, ""  # 판단을 못 읽으면 멈춤 (끝없이 돌지 않게)


async def war_turn(chat):
    i = asked(chat.messages)
    goal, said = chat.messages[i]["content"], chat.messages[i + 1:]
    # '이어서 하기': 이번 바퀴(마지막 진행 줄 뒤)에 말을 마친 멤버는 건너뛰고 멈춘 멤버부터
    rnd = sum(m["role"] == "note" for m in said)
    last = max((k for k, m in enumerate(said) if m["role"] == "note"), default=-1)
    spoke = {m["agent"] for m in said[last + 1:] if m["role"] == "agent" and not m.get("cut")}
    try:
        if any(a["provider"] not in connected() for a in chat.agents):  # 연결이 끊긴 두뇌의 멤버는 빼고, 아무도 안 남으면 기본 멤버로
            chat.agents = [a for a in chat.agents if a["provider"] in connected()] or (make_agents(default_agents()) if chat.kind == "war" else [])
            chat.save()
        if not chat.agents:   # 에이전트를 부르지 않은 방 (코딩·War Room): 토론 없이 주 비서가 직접 일함
            # 전에는 War Room이 토론을 건너뛰고 '토론이 끝났으니 결론' 정리만 돌려서, 일은 안 하고 "바로 할게요"만 남겼음
            if any(m["role"] == "agent" for m in chat.messages):
                chat.session = None   # 에이전트가 말한 기록이 있음: 이어지는 세션엔 그 발언이 없으니 앞 대화를 글로 다시 붙임
            return await turn(chat, False)
        down = set()   # 이번 차례에 오류 난 멤버 (로그인·계정 문제 등): 남은 바퀴에서 다시 부르지 않음
        while True:
            # 토론 중 보낸 메시지는 기다림: 에이전트들은 하던 이야기를 끝까지 하고, 정리 뒤에 그 메시지에 따로 답함 (아래)
            for a in [a for a in chat.agents if a["id"] not in down | spoke]:  # 도중에 부른 에이전트는 다음 차례부터
                chat.publish({"type": "speaker", "agent": a["id"], "name": a["name"], "provider": a["provider"]})
                try:
                    text, did = await speak(chat, a, goal)
                    chat.said({"role": "agent", "agent": a["id"], "name": a["name"], "provider": a["provider"], "content": text, **did})
                except asyncio.CancelledError:
                    raise
                except Exception as ex:   # 한 멤버의 오류로 방 전체가 멈추지 않게: 하던 데까지 남기고 이 멤버만 빼고 계속
                    down.add(a["id"])
                    if not getattr(ex, "shown", False):
                        chat.publish({"type": "error", "v": str(ex) if isinstance(ex, Broken) else f"{type(ex).__name__}: {ex}".rstrip(": ")})
                    keep_rest(chat, "error")
                chat.publish({"type": "spoke"})
            spoke = set()
            if not [a for a in chat.agents if a["id"] not in down]:
                break
            done, nxt = await moderate(chat, goal)
            rnd += 1
            if rnd >= WAR_MAX or done:
                break
            chat.said({"role": "note", "content": nxt or "정리할 점이 남아 계속 토론"})
            chat.publish({"type": "note", "v": chat.messages[-1]["content"]})
        deliver(chat)
        settle(chat)
        chat.publish({"type": "speaker", "agent": "rise", "name": agent.assistant_name(), "provider": "rise"})
        # 정리 요청은 영어로 쓰고 답할 언어를 따로 일러 줌 (요청이 한국어면 설정과 상관없이 한국어로 답했음)
        ask = (f"(War Room discussion)\n{war_log(chat)}\n\nThe discussion is over. If the user asked for something to be done "
               "(made, changed, run, checked, sent) and the agents did not finish it, do the remaining work now with your tools "
               "before you answer; never promise to do it later or say you will start it. Then give the conclusion for the user's "
               f"goal ({goal}): the conclusion in one or two sentences, what was done, what was agreed, what is still disputed (if "
               "anything) and the next steps. Keep it short. " + agent.lang_note())
        m, e = await fit(*main_brain())  # 정리도 연결된 주 두뇌로
        if brand(m) == "claude":
            summary, did = await relay(chat, agent.run([{"role": "user", "content": ask}], None, chat.id, False, log=False,
                                                       model=m, effort=e), keep_session=False)
        else:
            summary, err = await cli_ask(brand(m), ask, m, e, chat_id=chat.id)
            if err:
                raise Broken(summary)
            chat.publish({"type": "text", "v": summary})
            did = {}
        if summary:
            chat.said({"role": "assistant", "name": agent.assistant_name(), "content": summary, **did})
            await asyncio.to_thread(agent.log_turn, f"[War Room] {goal}", summary)
        if chat.inbox:   # 토론 중에 사용자가 보낸 메시지: 이제 그것을 새 목표로 이어서 답함 (전에는 답 없이 끝나 '중단됨·다시 시도'가 떴음)
            deliver(chat)
            settle(chat)
            chat.save()
            return await war_turn(chat)
    except (asyncio.CancelledError, Exception) as ex:
        halt(chat, ex)
    finish(chat, "")
