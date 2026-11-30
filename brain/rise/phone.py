"""전화: 비서가 사용자에게 (사용자 본인 번호로만) 전화하고, 사용자는 비서의 번호로 전화할 수 있음.
방법: app = RISE 앱이 알림·목소리로 부름 (무료, 이 컴퓨터) · bland = Bland로 미국 번호 진짜 전화 (가입 하나, Twilio 필요 없음).
연결은 Bland 로그인 하나: RISE가 링크를 보여 주고, 사용자가 브라우저에서 가입·승인하면 RISE가 키를 받음 (사용자도 두뇌도 키를 보지 않음).
비서 번호는 Agent Phone Plan(첫 달 $9.99, 이후 월 $19.99, 미국·캐나다 무제한)을 고르면 생김. 무료 크레딧만 쓰면 걸기만 됨. 국내(한국) 번호는 쓰지 않음.
설정·키는 플러그인 저장소에만 (두뇌의 도구는 못 봄). 전화 목소리는 설정에서 고름 (한국어 여자·남자, 영어 자비스·영국 여자). 통화가 끝나면 대화 내용을 기억의 raw/chats 에 남김 → 위키 정리가 배움."""
import asyncio, json, time, urllib.error, urllib.parse, urllib.request, uuid
from datetime import datetime
from pathlib import Path

from rise import agent, plugins

PROVIDERS = {"app": f"{plugins.BRAND} 앱", "bland": "Bland"}
BLAND = "https://api.bland.ai/v1"
# 설정 › 전화에서 고르는 목소리: 이름, 말, Bland 목소리 ID 또는 복제할 샘플(.wav).
# Bland에는 한국어 목소리가 없어서 한국어는 RISE의 한국어 목소리 샘플(Qwen3-TTS로 만든 합성 목소리)을 Bland에 복제해 씀.
# 무료 요금제는 복제가 1개뿐이라, 고른 한국어 목소리만 복제해 두고 바꾸면 옛 복제를 지우고 새로 만듦.
VOICES = {
    "ko-f": ("한국어 · 여자", "ko", "ko-female.wav"),
    "ko-m": ("한국어 · 남자", "ko", "ko-male.wav"),
    "en-m": ("영어 · 자비스 (영국 남자)", "en", "790e17b5-d703-42d8-966f-f07430832c38"),  # Bland Oscar
    "en-f": ("영어 · 영국 여자", "en", "9ef1f8a7-e6fb-4060-8ff3-066c80f48e85"),  # Bland Meera British
}
DEFAULT_VOICE = "en-m"
MANNER = {"en": "Speak English in a calm, refined, polite British manner, like a trusted butler. ",
          "ko": "Speak Korean, warm and polite (존댓말). "}
GREET = {"en": "Hello, this is {name}. How may I help you?", "ko": "네, {name}예요. 무엇을 도와드릴까요?"}
TEST = {"en": "Hello. This is a test call from {name}. If you can hear me clearly, just say so, and I'll hang up.",
        "ko": "{name}의 시험 전화예요. 잘 들리시면 '잘 들려'라고 말씀해 주세요. 확인되면 바로 끊을게요."}
def summary_prompt():
    """통화 요약은 사용자가 정한 답변 언어로 (예전에는 늘 한국어였음)."""
    return f"Summarize the call in two or three sentences in {agent.lang_name()}. Include every task the user asked for."
STATE = agent.SETTINGS.parent / "phone-state.json"  # 걸려 온 전화 중 이미 본 것
RINGS: list[dict] = []  # RISE 앱으로 거는 전화: 화면이 가져가서 울림
CALLS = agent.SETTINGS.parent / "calls.json"  # 예약한 전화


def conf():
    return plugins.load().get("phone", {})


def keep(c):
    d = plugins.load(); d["phone"] = c; plugins.save(d)


def status(live=False):
    """live=True: Bland 계정에 실제로 물어 연결이 살아 있는지(요금제·잔액) 함께 돌려줌 (설정 화면을 열 때)."""
    c = conf()
    to = c.get("to", "")
    out = {"provider": c.get("provider", ""), "to": to,
            "from": c.get("from", ""), "key": bool(c.get("key")), "ready": ready(c), "error": c.get("error", ""),
            "login": c.get("login", ""), "code": c.get("code", ""), "providers": PROVIDERS,
            "voice": c.get("voice_key", DEFAULT_VOICE), "voices": {k: v[0] for k, v in VOICES.items()}}
    if live and c.get("provider") == "bland" and c.get("key"):
        try:
            me = data(http("GET", f"{BLAND}/me", h(c), timeout=8))
            out["account"] = {"plan": (me.get("plan") or {}).get("display_name") or "", "balance": (me.get("billing") or {}).get("current_balance")}
        except Exception as e:
            out["account"] = {"error": "키가 더 이상 맞지 않음" if str(e).startswith(("401", "403")) else f"Bland 연결 실패: {str(e)[:120]}"}
    return out


def ready(c=None):
    c = conf() if c is None else c
    return c.get("provider") == "app" or bool(c.get("provider") == "bland" and c.get("key") and c.get("to"))


def h(c):
    return {"authorization": c["key"]}


def norm(n):
    n = "".join(ch for ch in str(n or "") if ch.isdigit())
    return "+" + n if n else ""


def data(r):
    """Bland 응답은 {data: …} 로 싸여 오기도 함."""
    return r["data"] if isinstance(r, dict) and isinstance(r.get("data"), dict) else r


def setup(body):
    """설정 저장. 비운 칸은 그대로 둠. provider '' = 연결 끊기 (내 휴대폰 번호는 남김). provider 없이 to만 = 내 휴대폰 번호만 바꿈 (설정 › 일반).
    bland: to(내 휴대폰, 미국 번호), key(직접 넣을 때만)."""
    d = plugins.load()
    old = d.get("phone", {})
    if "provider" not in body:
        old["to"] = norm(body.get("to"))
        d["phone"] = old
        plugins.save(d)
        return status()
    prov = str(body.get("provider") or "")
    if prov not in PROVIDERS:
        d["phone"] = {"to": old["to"]} if old.get("to") else {}
        plugins.save(d)
        return status()
    c = old if old.get("provider") == prov else {k: v for k, v in old.items() if k == "to"}
    c["provider"] = prov
    if str(body.get("key") or "").strip():
        c = {"provider": prov, "to": c.get("to", ""), "key": str(body["key"]).strip()}  # 새 키 = 번호·목소리 다시 찾기
    if norm(body.get("to")):
        c["to"] = norm(body.get("to"))
    if body.get("voice") in VOICES:
        c["voice_key"] = body["voice"]
    keep(c)
    if prov == "bland" and c.get("key"):
        finish()
    return status()


def finish():
    """키를 받은 뒤: 비서 번호를 찾고, 걸려 오는 전화를 받을 비서를 맞춤."""
    c = conf()
    c.pop("error", None)
    try:
        if not c.get("from"):  # Agent Phone Plan을 시작하면 번호가 생김
            nums = data(http("GET", f"{BLAND}/inbound", h(c))).get("inbound_numbers") or []
            c["from"] = nums[0].get("phone_number", "") if nums else ""
        keep(c)
        voice()  # 한국어 목소리면 지금 복제해 둠
        sync_inbound()
    except Exception as e:
        c = conf()
        c["error"] = f"Bland 연결 실패: {str(e)[:160]}"
        keep(c)


async def login(to=""):
    """Bland 로그인 시작: 링크와 코드를 돌려줌. 사용자가 브라우저에서 가입·로그인하고 승인하면 뒤에서 키를 받아 저장."""
    r = data(await asyncio.to_thread(http, "POST", f"{BLAND}/agent/onboarding/start", {}, {"client_name": plugins.BRAND}))
    c = conf() if conf().get("provider") == "bland" else {k: v for k, v in conf().items() if k == "to"}
    c.update(provider="bland", login=r["verification_url_complete"], code=r["user_code"])
    c.pop("error", None)
    if norm(to):
        c["to"] = norm(to)
    keep(c)
    asyncio.create_task(login_wait(r["device_code"], r["user_code"], r.get("interval", 5), r.get("expires_in", 900)))
    return {"url": c["login"], "code": c["code"]}


async def login_wait(device, code, every, ttl):
    end = time.time() + ttl
    while time.time() < end:
        await asyncio.sleep(every)
        try:
            r = data(await asyncio.to_thread(http, "POST", f"{BLAND}/agent/onboarding/poll", {}, {"device_code": device}))
        except RuntimeError as e:
            if str(e).startswith("429"):
                every += 5  # 너무 자주 물음
                continue
            print("bland login:", e, flush=True)
            continue
        except Exception as e:  # 인터넷이 잠깐 끊김: 계속 물어봄
            print("bland login:", type(e).__name__, e, flush=True)
            continue
        if r.get("status") == "approved":
            c = conf()
            c.update(provider="bland", key=r["api_key"], **({"from": r["phone_number"]} if r.get("phone_number") else {}))
            for k in ("login", "code"):
                c.pop(k, None)
            keep(c)
            await asyncio.to_thread(finish)
            return
        if r.get("status") == "expired":
            break
    c = conf()
    if c.get("code") == code:  # 그사이 새 로그인을 시작했으면 건드리지 않음
        c.pop("login", None); c.pop("code", None)
        c["error"] = "로그인 시간(15분) 초과"
        keep(c)


def voice():
    """고른 목소리 → (말, Bland 목소리 ID). 샘플이면 Bland에 복제해 두고 그 ID를 씀 (복제는 하나만 유지)."""
    c = conf()
    key = c.get("voice_key", DEFAULT_VOICE)
    _, lang, v = VOICES.get(key, VOICES[DEFAULT_VOICE])
    if not v.endswith(".wav"):
        return lang, v
    if c.get("clone", {}).get("key") == key:
        return lang, c["clone"]["id"]
    if c.get("clone"):  # 무료 요금제는 복제 1개: 옛 것을 지움
        try:
            http("DELETE", f"{BLAND}/voices/{c['clone']['id']}", h(c))
        except RuntimeError as e:
            print("bland voice delete:", e, flush=True)
    r = data(http_form(f"{BLAND}/voices/clone", h(c), {"name": f"{plugins.BRAND} {key}", "isBTTS_V3": "true",
                                                         "gender": "female" if key.endswith("f") else "male"},
                       "audio_samples", Path(__file__).parent / "voices" / v))
    c = conf()
    c["clone"] = {"key": key, "id": r["voice_id"]}
    keep(c)
    return lang, r["voice_id"]


def http_form(url, headers, fields, file_field, path):
    """multipart/form-data 올리기 (목소리 복제용)."""
    b = uuid.uuid4().hex
    body = b"".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items())
    body += (f'--{b}\r\nContent-Disposition: form-data; name="{file_field}"; filename="{path.name}"\r\n'
             "Content-Type: audio/wav\r\n\r\n").encode() + path.read_bytes() + f"\r\n--{b}--\r\n".encode()
    req = urllib.request.Request(url, method="POST", data=body, headers={"Content-Type": f"multipart/form-data; boundary={b}",
                                                                       "User-Agent": "RISE/1.0", **headers})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{e.code} {e.read()[:400].decode('utf-8', 'replace')}")


def test_message():
    return (TEST[voice()[0]] if conf().get("provider") == "bland" else TEST["ko"]).format(name=agent.assistant_name())


def http(method, url, headers, body=None, timeout=30):
    req = urllib.request.Request(url, method=method, headers={"Content-Type": "application/json", "User-Agent": "RISE/1.0", **headers},
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{e.code} {e.read()[:400].decode('utf-8', 'replace')}")


def persona(message, context, lang):
    return (f"You are {agent.assistant_name()}, {agent.user_name() or 'the user'}'s personal assistant, calling them on the phone. "
            + MANNER[lang] + agent.call_note() + "Be brief, like a real call: one or two short sentences at a time. Why you are calling: " + message + "\n" + (f"Background:\n{context[:3000]}\n" if context else "")
            + "Answer their questions from the background; if you don't know, say you'll check after the call. "
            "When they are done, say goodbye and end the call.")


def place(message, context=""):
    """전화 걸기. 돌려줌: {provider, id} (실제 전화는 끝날 때까지 뒤에서 기다려 대화를 기억에 남김)."""
    c = conf()
    if not ready(c):
        raise RuntimeError("전화 연결 안 됨 · 설정 › 전화에서 연결하세요")
    if c["provider"] == "app":
        ring = {"id": uuid.uuid4().hex, "title": f"{agent.assistant_name()}의 전화", "text": message, "at": time.time()}
        RINGS.append(ring)
        from rise import chats
        chats.notify_safe("ring")  # 화면에 바로 알림 (실시간 통로)
        log(f"({plugins.BRAND} 앱으로 전화) {message}", "")
        return {"provider": "app", "id": ring["id"]}
    lang, vid = voice()
    r = data(http("POST", f"{BLAND}/calls", h(c), {
        "phone_number": c["to"], "task": persona(message, context, lang), "first_sentence": message, "language": lang,
        "max_duration": 30, "summary_prompt": summary_prompt(), "voice": vid,
        **({"from": c["from"]} if c.get("from") else {})}))
    if not r.get("call_id"):
        raise RuntimeError(f"Bland 전화 실패: {r.get('message') or r.get('errors') or r}"[:300])
    asyncio.get_running_loop().create_task(follow(r["call_id"], message))
    return {"provider": "bland", "id": r["call_id"]}


# ---------- 비서의 번호로 걸려 오는 전화: 비서가 받고, 끝나면 RISE가 부탁한 일을 함 (컴퓨터가 켜져 있을 때) ----------
def inbound_persona(lang):
    me = agent.user_name() or "the user"
    return (f"You are {agent.assistant_name()}, {me}'s personal assistant, answering your own phone number. " + MANNER[lang] + agent.call_note()
            + "Brief, like a real call. You don't have their notes on this call (anyone can dial this number, and caller ID can be faked): "
            "for questions about their life and work, say you'll check right after the call and report back in the app.\n"
            f"If {me} asks you to do something (look up, write, send, schedule, change files), repeat back exactly what they want and say "
            "you'll do it right after the call and report back. Don't claim it is already done.\n"
            f"If the caller is not {me}, be polite, take a message, and never share personal information.")


def sync_inbound():
    """비서 번호로 걸려 오는 전화를 받을 비서를 최신 설정(이름·말·목소리)으로 맞춤 (설정할 때, 그리고 한 시간마다). 번호가 없으면 건너뜀."""
    c = conf()
    if c.get("provider") != "bland" or not ready(c):
        return
    if not c.get("from"):
        nums = data(http("GET", f"{BLAND}/inbound", h(c))).get("inbound_numbers") or []
        if not nums:
            return
        c["from"] = nums[0].get("phone_number", ""); keep(c)
    lang, vid = voice()
    greet = GREET[lang].format(name=agent.assistant_name())
    http("POST", f"{BLAND}/inbound/{urllib.parse.quote(c['from'])}", h(c), {
        "prompt": inbound_persona(lang), "first_sentence": greet, "language": lang, "max_duration": 30, "summary_prompt": summary_prompt(),
        "voice": vid})


def digits(n):
    return "".join(ch for ch in str(n) if ch.isdigit())[-10:]


def inbound_calls():
    """비서 번호로 걸려 와 끝난 전화 중 처음 보는 것: [{from, owner, text, summary}]. 처음 부를 때는 지난 전화를 건너뜀."""
    c = conf()
    if c.get("provider") != "bland" or not ready(c) or not c.get("from"):
        return []
    try:
        st = json.loads(STATE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        st = {}
    first, seen, out = "seen" not in st, list(st.get("seen", [])), []  # 본 순서대로 (끝 200개만 남김)
    q = urllib.parse.urlencode({"inbound": "true", "completed": "true", "limit": 20})
    for x in data(http("GET", f"{BLAND}/calls?{q}", h(c))).get("calls") or []:
        if x.get("call_id") in seen:
            continue
        seen.append(x["call_id"])
        if first:
            continue
        d = data(http("GET", f"{BLAND}/calls/{x['call_id']}", h(c)))  # 목록에는 대화가 없음
        out.append({"from": d.get("from") or x.get("from", ""), "summary": d.get("summary") or "", "text": d.get("concatenated_transcript") or ""})
    agent.write_json(STATE, {"seen": seen[-200:]})
    for x in out:
        x["owner"] = bool(c.get("to")) and digits(x["from"]) == digits(c["to"])
        log(f"(걸려 온 전화 · {x['from'] or '번호 모름'}{' · 나' if x['owner'] else ''})", (f"요약: {x['summary']}\n\n" if x["summary"] else "") + (x["text"] or ""))
    return out


async def follow(cid, message):
    """비서가 건 전화가 끝날 때까지 (최대 40분) 기다렸다가 대화와 요약을 기억에 남김."""
    c = conf()
    for _ in range(160):
        await asyncio.sleep(15)
        try:
            r = data(await asyncio.to_thread(http, "GET", f"{BLAND}/calls/{cid}", h(c)))
            if not (r.get("completed") or r.get("status") in ("completed", "failed", "busy", "no-answer", "canceled", "cancelled")):
                continue
            text, summary = r.get("concatenated_transcript") or "", r.get("summary") or ""
            log(f"(전화 · Bland) {message}", (f"요약: {summary}\n\n" if summary else "") + (text or f"(대화 기록 없음 · {r.get('status') or '끝남'})"))
            return
        except Exception as e:  # 잠깐의 오류는 다시
            print("phone follow:", e, flush=True)


def log(title, body):
    now = datetime.now()
    f = agent.RAW / "chats" / f"{now:%Y-%m-%d}.md"
    f.parent.mkdir(parents=True, exist_ok=True)
    with f.open("a", encoding="utf-8") as fh:
        fh.write(f"## {now:%H:%M} 전화\n\n**{agent.assistant_name()}**: {title}\n\n{body}\n\n")
    agent.commit(f"전화 {now:%Y-%m-%d %H:%M}")


# ---------- 예약 전화 ----------
def scheduled():
    try:
        return json.loads(CALLS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def schedule(at, message):
    when = datetime.fromisoformat(at)
    items = scheduled() + [{"id": uuid.uuid4().hex[:8], "at": when.timestamp(), "when": when.strftime("%Y-%m-%d %H:%M"), "message": message}]
    agent.write_json(CALLS, items)   # 다 쓴 뒤 바꿔 넣음: 쓰는 중에 꺼져도 예약이 사라지지 않음
    return items[-1]


def requeue(item):
    agent.write_json(CALLS, scheduled() + [item])


def due():
    """시간이 된 예약을 꺼냄 (앱이 1분마다 부름)."""
    items, now = scheduled(), time.time()
    go = [i for i in items if i["at"] <= now]
    if go:
        agent.write_json(CALLS, [i for i in items if i["at"] > now])
    return go


if __name__ == "__main__":  # 점검: python -m rise.phone
    assert not ready({"provider": "bland", "key": "k"}) and ready({"provider": "app"})
    assert ready({"provider": "bland", "key": "k", "to": "+12125551234"})
    assert digits("+1 (212) 555-1234") == digits("12125551234") and norm("+1 (212) 555-1234") == "+12125551234" and norm("") == ""
    assert data({"data": {"call_id": "x"}, "errors": None}) == {"call_id": "x"} and data({"status": "success", "call_id": "y"})["call_id"] == "y"
    assert DEFAULT_VOICE in VOICES and all(lang in MANNER and lang in GREET and lang in TEST for _, lang, _ in VOICES.values())
    assert all((Path(__file__).parent / "voices" / v).is_file() for _, _, v in VOICES.values() if v.endswith(".wav"))
    print("phone 점검 통과")
