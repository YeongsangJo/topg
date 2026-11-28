"""예약된 작업 (Codex '예약된 작업'·Grok Bot '루틴'): 정해 둔 시각마다 대화를 하나 시작해 할 일을 시킴.
반복: 매시간(분) · 매일(시각) · 평일(시각) · 매주(요일과 시각). 실행할 때마다 새 채팅에서 시작하거나 같은 채팅을 씀.
일시 중지·재개·지금 실행·실행 기록(최근 20번). 끝나면 열려 있는 화면에 알림(task). 저장: RISE_DATA/tasks.json.
시각은 이 컴퓨터의 현지 시간. 두뇌가 꺼져 있던 동안 지난 실행은 한 번만 따라잡음 (밀린 횟수만큼 돌지 않음)."""
import asyncio, os, time, uuid
from datetime import datetime, timedelta
from pathlib import Path

from rise import agent

FILE = Path(os.environ.get("RISE_DATA", "/tmp/rise-data")) / "tasks.json"
FREQS = ("hourly", "daily", "weekdays", "weekly")


def load():
    try:
        import json
        v = json.loads(FILE.read_text(encoding="utf-8"))
        return v if isinstance(v, list) else []
    except (OSError, ValueError):
        return []


def save(items):
    FILE.parent.mkdir(parents=True, exist_ok=True)
    agent.write_json(FILE, items)


def next_run(t, after=None):
    """after 다음의 첫 실행 시각 (유닉스 초). 일시 중지면 None."""
    if t.get("paused"):
        return None
    now = datetime.fromtimestamp(after or time.time())
    hh, mm = (int(x) for x in (t.get("time") or "09:00").split(":")[:2])
    if t["freq"] == "hourly":
        cand = now.replace(minute=mm, second=0, microsecond=0)
        return (cand if cand > now else cand + timedelta(hours=1)).timestamp()
    cand = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
    if cand <= now:
        cand += timedelta(days=1)
    days = {"daily": range(7), "weekdays": range(5), "weekly": [int(d) for d in (t.get("days") or [0])]}[t["freq"]]
    for _ in range(8):
        if cand.weekday() in days:
            return cand.timestamp()
        cand += timedelta(days=1)
    return None


def clean(body, old=None):
    """화면이나 에이전트가 보낸 값을 다듬음. 잘못된 값은 ValueError."""
    t = dict(old or {})
    name, prompt = str(body.get("name", t.get("name", ""))).strip()[:80], str(body.get("prompt", t.get("prompt", ""))).strip()[:4000]
    freq = body.get("freq", t.get("freq", "daily"))
    if not name or not prompt or freq not in FREQS:
        raise ValueError("이름·할 일·반복을 정해야 함")
    tm = str(body.get("time", t.get("time", "09:00")))
    hh, mm = (int(x) for x in tm.split(":")[:2])
    if not (0 <= hh < 24 and 0 <= mm < 60):
        raise ValueError("시각이 이상함")
    days = sorted({int(d) for d in body.get("days", t.get("days", [0])) if 0 <= int(d) <= 6}) or [0]
    t.update(name=name, prompt=prompt, freq=freq, time=f"{hh:02d}:{mm:02d}", days=days,
             mode="same" if body.get("mode", t.get("mode")) == "same" else "new", paused=bool(body.get("paused", t.get("paused", False))))
    t.setdefault("id", uuid.uuid4().hex[:10])
    t.setdefault("created", time.time())
    t.setdefault("runs", [])
    t["next"] = next_run(t)
    return t


def upsert(body):
    items = load()
    old = next((x for x in items if x["id"] == body.get("id")), None)
    t = clean(body, old)
    items = [t if x["id"] == t["id"] else x for x in items] if old else items + [t]
    save(items)
    return t


def remove(tid):
    save([x for x in load() if x["id"] != tid])


def set_paused(tid, paused):
    items = load()
    for t in items:
        if t["id"] == tid:
            t["paused"] = bool(paused)
            t["next"] = next_run(t)
    save(items)


def run(tid, manual=False):
    """작업 하나를 지금 실행: 대화를 시작하고 기록을 남김. 대화가 아직 답하는 중이면(같은 채팅) 이번 차례는 건너뜀."""
    from rise import chats
    items = load()
    t = next((x for x in items if x["id"] == tid), None)
    if not t:
        return None
    cid = t.get("chat") if t.get("mode") == "same" and t.get("chat") else str(uuid.uuid4())   # 화면과 같은 꼴 (chats.ID)
    c = chats.get(cid, create=True)
    status = "skipped" if c.running else "started"
    if not c.running:
        c.title = c.title or t["name"]
        chats.start(c, t["prompt"], False)
        name = t["name"]
        c.task.add_done_callback(lambda _f: chats.notify_event({"type": "task", "name": name, "chat": cid}))
    t["chat"] = cid
    t["runs"] = ([{"at": time.time(), "chat": cid, "status": status, **({"manual": True} if manual else {})}] + t.get("runs", []))[:20]
    t["last"] = time.time()
    t["next"] = next_run(t)
    save(items)
    chats.notify("chats")
    return t


async def loop():
    """30초마다 때가 된 작업을 돌림 (예약 실행은 시계를 봐야 해서 타이머가 필요함)."""
    items = load()   # 두뇌를 다시 켰을 때: 꺼져 있던 동안 밀린 실행은 한 번만 (지금 바로)
    for t in items:
        if t.get("next") and t["next"] < time.time():
            t["next"] = time.time()
    save(items)
    while True:
        try:
            now = time.time()
            for t in load():
                if t.get("next") and not t.get("paused") and t["next"] <= now:
                    run(t["id"])
        except Exception as e:   # 하나가 실패해도 예약은 계속
            print(f"예약된 작업 실패: {type(e).__name__}: {e}", flush=True)
        await asyncio.sleep(30)
