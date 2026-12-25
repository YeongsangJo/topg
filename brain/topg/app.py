"""RISE 웹: 화면 한 장 + 대화 API."""
import urllib.parse, platform, sys
import asyncio, contextlib, uuid, json, mimetypes, os, re, shlex, shutil, signal, socket, struct, time, subprocess, unicodedata
from contextlib import asynccontextmanager
from pathlib import Path

from urllib.parse import urlparse
from html import escape as html_escape

from fastapi import FastAPI, HTTPException, Query, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from topg import agent, chats, clis, council, loop, memory, noca, phone, plugins, macvm, projects, seat, selfupdate, talk, winos, work
from topg.noca import model as noca_model

if not winos.WIN:
    import fcntl, pty, termios
from topg import importer
from topg import tasks as sched   # 예약된 작업


async def wiki_upkeep():
    """자가개선 기억: 대화가 없을 때 30분마다 새 원본을 위키로 정리하고, 일주일마다 점검."""
    while True:
        await asyncio.sleep(1800)
        if not any(c.running for c in chats.CHATS.values()) and "claude" in chats.connected() and clis.ready("claude"):   # 위키 정리는 Claude로 (아직 안 받았으면 건너뜀: 받기를 시작하지 않게)
            try:
                await agent.upkeep()
            except Exception as e:  # 다음에 다시
                print("wiki upkeep:", type(e).__name__, e, flush=True)


async def call_schedule():
    """1분마다: 예약한 전화를 걸고, 비서 번호로 걸려 와 끝난 전화를 가져옴 (사용자 본인이 건 전화면 부탁한 일을 새 대화에서 바로 함).
    한 시간마다 전화 받는 비서를 최신 기억으로 맞춤."""
    n = 0
    while True:
        await asyncio.sleep(60)
        n += 1
        for item in phone.due():
            try:
                await asyncio.to_thread(phone.place, item["message"], agent.memory_facts())
            except Exception as e:
                print("scheduled call:", type(e).__name__, e, flush=True)
                if item.get("tries", 0) < 5:  # 못 걸었으면 1분 뒤 다시 (다섯 번까지)
                    phone.requeue({**item, "tries": item.get("tries", 0) + 1})
        try:
            calls = await asyncio.to_thread(phone.inbound_calls)
            if n % 60 == 1:
                await asyncio.to_thread(phone.sync_inbound)
        except Exception as e:
            print("inbound calls:", type(e).__name__, e, flush=True)
            continue
        for x in calls:
            if not x["owner"] or not x["text"]:
                continue  # 다른 사람이 건 전화는 기록만 (raw/chats)
            c = chats.get(str(uuid.uuid4()), create=True)
            chats.start(c, f"📞 전화로 하신 말 ({time.strftime('%H:%M')})\n\n{x['text'][:6000]}\n\n"
                           "통화에서 부탁하신 일이 있으면 지금 처리하고, 끝나면 무엇을 했는지 짧게 알려 주세요. "
                           "부탁한 일이 없으면 통화 내용 중 기억할 것만 위키에 남겨 주세요.", False)


@asynccontextmanager
async def lifespan(_):
    agent.init_vault()
    chats.load_all()
    chats.LOOP = asyncio.get_running_loop()
    tasks = [asyncio.create_task(wiki_upkeep()), asyncio.create_task(call_schedule()), asyncio.create_task(sched.loop())]
    WARM.append(asyncio.ensure_future(asyncio.gather(*(brain_models(b) for b in chats.BRANDS))))   # 이 계정들의 모델 목록 (켤 때 한 번)
    if plugins.nbrowser.OK:   # 지난번에 못 끄고 남은 전용 브라우저 (창 없이 떠 있음)
        await asyncio.to_thread(plugins.nbrowser.stop)
    tasks.append(asyncio.create_task(prefetch_clis()))
    if noca.OK:
        noca.PORT[0] = int(os.environ.get("RISE_BRAIN_PORT") or os.environ.get("RISE_PORT") or 8765)
        noca.CHANGED[0], noca.MODELS[0], noca.ASK[0], noca.WORDS[0] = lambda: chats.notify("noca"), noca_models, ask_card, ask_words
        tasks.append(asyncio.create_task(noca.keep()))
        talk.CHANGED[0] = lambda: chats.notify("talk")
    if agent.NATIVE:
        await asyncio.to_thread(selfupdate.tidy)
        tasks.append(asyncio.create_task(cli_upkeep()))
    yield
    chats.CLOSING[0] = True   # 답하던 대화: 한 데까지 기록하고 멈춤 (다시 켜면 그대로 보이고 이어서 할 수 있음)
    if busy := [c.task for c in chats.CHATS.values() if c.running]:
        for t in busy:
            t.cancel()
        await asyncio.wait(busy, timeout=2)
    for t in tasks:
        t.cancel()
    if noca.OK:   # NOCA와 영어 수다 모델도 같이 끔. 받던 중이면 멈춤: 다음에 이어서
        noca.bye()
        talk.STOP[0] = True
        talk.quit()
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(noca_model.close_all(), 1)
    if plugins.nbrowser.OK:   # 앱을 끄면 전용 브라우저도 같이 끔
        await asyncio.to_thread(plugins.nbrowser.stop)


WARM = []  # 켤 때 받는 모델 목록
CLI = {"claude": "claude", "gemini": "agy"}   # 앱에 넣지 않고 처음 쓸 때 받는 공식 프로그램 (Docker 없는 판, clis.py)
FETCHING = set()   # 지금 받는 중인 두뇌


async def prefetch_clis():
    """예전 판(프로그램이 앱 안에 있던 판)에서 이미 연결해 둔 두뇌의 프로그램을 켤 때 받아 둠: 새 판으로 바꿔도 연결이 그대로.
    처음 쓰는 사람은 로그인 창을 열 때 받음 (진행이 그 창에 보임)."""
    want = [b for b in agent.settings().get("subs", []) if b in CLI and not clis.ready(CLI[b])]
    for b in want:
        FETCHING.add(b)
        try:
            p = await asyncio.create_subprocess_exec(sys.executable, "-m", "topg.clis", "ensure", CLI[b], stdin=asyncio.subprocess.DEVNULL,
                                                     stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
            await p.wait()
        except OSError:
            pass
        finally:
            FETCHING.discard(b)
            BRAINS_SEEN["st"] = None


# ---------- 새 판: 세 회사 프로그램은 저절로, TOP G는 알려 주고 사용자가 누르면 ----------
CLI_ALL = {**CLI, "gpt": "codex"}
CLI_NOW = {b: {"state": "", "version": "", "new": "", "error": "", "at": 0.0} for b in ("claude", "gpt", "gemini")}   # state: "" · checking · waiting · error
CLI_LOCK = asyncio.Lock()
LOGINS = [0]   # 열려 있는 로그인 창


def idle():
    """아무도 답하고 있지 않고 로그인 중도 아님: 프로그램을 바꿔 끼워도 됨."""
    return not any(c.running for c in chats.CHATS.values()) and not chats.GEMINI_RUNS[0] and not LOGINS[0]


async def cli_update(b, wait=3600):
    """그 회사 프로그램의 새 판을 받아 두고, 아무도 답하지 않을 때 바꾼 뒤 모델 목록을 새로 받음. 목록이 안 나오면 이전 판으로 되돌림."""
    name, st = CLI_ALL[b], CLI_NOW[b]
    if b in FETCHING or b in PREPARING or not clis.running(name).exists():
        return
    st.update(state="checking", error="")
    try:
        p = await asyncio.create_subprocess_exec(sys.executable, "-m", "topg.clis", "update", name, stdin=asyncio.subprocess.DEVNULL,
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        out, _ = await p.communicate()
        r = json.loads(out.decode("utf-8", "replace").strip().splitlines()[-1])
        if r.get("error"):
            raise RuntimeError(r["error"])
        st.update(version=r["now"], at=time.time())
        if not (new := r["new"]):
            return
        st.update(state="waiting", new=new)
        end = time.time() + wait
        while not idle():
            if time.time() > end:
                return   # 다음에: 받아 둔 것은 그대로 있음
            await asyncio.sleep(3)
        had = chats.LISTS[b]
        await asyncio.to_thread(clis.swap, name)
        ok = await asyncio.to_thread(clis.version_of, clis.running(name)) == new
        if ok and had:
            ok = bool(await brain_models(b, True, keep=False))
        if not ok:
            await asyncio.to_thread(clis.rollback, name, new)
            chats.LISTS[b] = had
            await brain_models(b, True)
            raise RuntimeError(f"{clis.NAMES[name]} {new} did not work here, so {r['now']} is back")
        await asyncio.to_thread(clis.settle, name, new)
        BRAINS_SEEN["st"] = None
        st.update(version=new, new="")
        print(f"{clis.NAMES[name]} {r['now']} -> {new}", flush=True)
    except Exception as e:
        st["error"] = str(e)[:300]
        print("cli update:", name, st["error"], flush=True)
    finally:
        st.update(state="error" if st["error"] else "")
        chats.notify("models")


async def cli_refresh_all():
    async with CLI_LOCK:
        for b in chats.BRANDS:   # 하나씩: 300MB짜리를 한꺼번에 받지 않게
            await cli_update(b)


async def cli_upkeep():
    """켜고 조금 뒤와 하루에 한 번: 세 프로그램의 새 판. 여섯 시간마다: 모델 목록 (같은 판이어도 회사가 모델을 더하면 보이게). TOP G 새 판은 보기만."""
    for b, name in CLI_ALL.items():   # 설정 › 정보에 바로 보이게
        if clis.running(name).exists():
            CLI_NOW[b]["version"] = await asyncio.to_thread(clis.version_of, clis.running(name))
    await asyncio.sleep(20)
    n = 0
    while True:
        try:
            if n % 4 == 0:
                await cli_refresh_all()
                await asyncio.to_thread(selfupdate.check)
                chats.notify("models")
            elif idle():
                before = json.dumps(chats.LISTS)
                for b in chats.connected():
                    await brain_models(b, True)
                if json.dumps(chats.LISTS) != before:
                    chats.notify("models")
        except Exception as e:
            print("upkeep:", type(e).__name__, e, flush=True)
        n += 1
        await asyncio.sleep(6 * 3600)


app = FastAPI(lifespan=lifespan)
# 다른 웹사이트가 브라우저를 통해 RISE를 부르지 못하게 (DNS rebinding 차단). 폰 접속(5단계) 때 주소 추가
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


class SameOrigin:
    """다른 사이트가 보낸 요청(CSRF)은 거절. 브라우저는 다른 곳에서 온 POST·PATCH·DELETE에 Origin을 붙인다 (앱이 직접 보내는 요청에는 없음)."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["method"] not in ("GET", "HEAD", "OPTIONS"):
            h = dict(scope["headers"])
            o = h.get(b"origin")
            if o and urlparse(o.decode("latin-1")).netloc != h.get(b"host", b"").decode("latin-1"):
                return await JSONResponse({"detail": "cross-site"}, 403)(scope, receive, send)
        await self.app(scope, receive, send)


app.add_middleware(SameOrigin)


def _caged():
    """받지 않을 주소: 에이전트 컴퓨터가 있는 갇힌 망 전체와 문지기(gate). 에이전트 컴퓨터 이름으로 그 망을 찾음.
    (허용 목록이 아니라 금지 목록인 까닭: Docker가 '이 컴퓨터'를 어떤 주소로 보여 주는지는 운영체제마다 달라서, 잘못 짚으면 화면 전체가 잠김)"""
    nets, hosts = [], set()
    try:
        ip = socket.gethostbyname(urlparse(agent.VM_URL).hostname)
        n = struct.unpack("!L", socket.inet_aton(ip))[0]
        for line in open("/proc/net/route").read().splitlines()[1:]:
            f = line.split()
            dest, mask = socket.ntohl(int(f[1], 16)), socket.ntohl(int(f[7], 16))
            if mask and n & mask == dest:
                nets.append((dest, mask))
        hosts = {a[4][0] for a in socket.getaddrinfo("gate", None)}
    except (OSError, ValueError, IndexError):
        pass
    return nets, hosts


class FromThisComputer:
    """에이전트 컴퓨터를 쓸 때: 갇힌 망의 컨테이너(에이전트 컴퓨터 안에서 도는 프로그램)와 문지기가 보낸 요청은 받지 않음.
    그 안에서 실행된 프로그램이 두뇌 API로 대화·내 파일을 읽는 것을 막음. 에이전트 컴퓨터가 늦게 떠도 되게 찾을 때까지 요청마다 다시 찾음."""
    def __init__(self, app):
        self.app, self.nets, self.hosts = app, [], set()

    def caged(self, ip):
        if not agent.VM_URL:
            return False
        if not self.nets:
            self.nets, self.hosts = _caged()
        try:
            n = struct.unpack("!L", socket.inet_aton(ip))[0]
        except OSError:
            return False
        return ip in self.hosts or any(n & mask == dest for dest, mask in self.nets)

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket") and self.caged((scope.get("client") or ("",))[0]):
            print(f"[rise] 다른 컨테이너의 요청을 거절: {scope.get('client')} {scope.get('path')}", flush=True)
            if scope["type"] == "websocket":
                return await send({"type": "websocket.close", "code": 1008})
            return await JSONResponse({"detail": "this computer only"}, 403)(scope, receive, send)
        await self.app(scope, receive, send)


app.add_middleware(FromThisComputer)


class ListChanged:
    """대화를 바꾸는 요청(보내기·이름·삭제·보관 등)이 끝나면 열려 있는 화면들에 목록이 바뀌었다고 알림 (/api/live)."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        await self.app(scope, receive, send)
        if scope["type"] == "http" and scope["method"] != "GET" and scope["path"].startswith("/api/chats"):
            chats.notify("chats")


app.add_middleware(ListChanged)


@app.get("/api/live")
async def live():
    """실시간 알림 (Server-Sent Events). 화면은 이것을 듣고 있다가 알림이 오면 그때 목록·전화를 가져감 (정해진 간격으로 묻지 않음)."""
    q: asyncio.Queue = asyncio.Queue()
    chats.LIVE.add(q)

    async def gen():
        try:
            yield ": ok\n\n"
            while True:
                try:
                    e = await asyncio.wait_for(q.get(), 25)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"  # 조용할 때 연결이 끊기지 않게
                    continue
                yield f"data: {json.dumps(e)}\n\n"
        finally:
            chats.LIVE.discard(q)

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@app.get("/api/phone")
def phone_get(check: bool = False):  # check=1: Bland 연결이 살아 있는지 실제로 물어봄
    return {**phone.status(live=check), "scheduled": phone.scheduled()}


@app.post("/api/phone")
async def phone_set(req: Request):
    need_json(req)
    return await asyncio.to_thread(phone.setup, await req.json())


@app.post("/api/phone/test")
async def phone_test(req: Request):
    need_json(req)
    try:
        return await asyncio.to_thread(phone.place, phone.test_message())
    except Exception as e:
        raise HTTPException(400, str(e))


@app.post("/api/phone/login")
async def phone_login(req: Request):
    """Bland 로그인 시작: 링크를 돌려줌. 사용자가 브라우저에서 승인하면 RISE가 뒤에서 키를 받음 (화면도 두뇌도 키를 못 봄)."""
    need_json(req)
    try:
        return await phone.login(str((await req.json()).get("to", "")))
    except Exception as e:
        raise HTTPException(400, str(e)[:300])


@app.get("/api/phone/rings")
def phone_rings():
    """RISE 앱으로 거는 전화: 화면이 가져가 울림 (가져가면 비움)."""
    out = phone.RINGS[:]
    phone.RINGS.clear()
    return out

# 화면의 프로그램 이름 (배포용: TOP G). 화면 코드에서 기술용 이름은 'RISE' 대문자를 쓰지 않음 (X-Rise 헤더 등)
LANG = "en"  # 처음 화면 언어는 누가 열든 영어. 한국어는 처음 화면 위의 한국어 버튼이나 설정에서 (이 브라우저·앱에 기억됨)
BOOT = uuid.uuid4().hex[:12]  # 서버가 새로 뜰 때마다 바뀜: 화면이 보고 스스로 새로 고침 (옛 화면이 남지 않게)
SKILLS = Path(os.environ.get("RISE_SKILLS", str(Path.home() / ".claude" / "skills")))


UI = Path(__file__).parent / "ui-dist"   # 화면 (ui/ 를 빌드한 것: Astryx)


def screen(name):   # 앱(WKWebView)이 옛 화면을 기억해 두지 않게: 새로 고치면 늘 새 화면
    page = (UI / name).read_text(encoding="utf-8").replace("__BRAND__", plugins.BRAND).replace("__BOOT__", BOOT).replace("__LANG__", LANG)
    return HTMLResponse(page, headers={"Cache-Control": "no-store"})


@app.get("/")
def index():
    return screen("index.html")


@app.get("/noca-bar")
def noca_bar_page():   # NOCA 막대: Mac 앱이 다른 앱들 위에 띄우는 작은 창의 화면 (ui/src/noca)
    return screen("bar.html")


@app.get("/ui/{name:path}")
def ui_file(name: str):  # 새 화면의 파일. 이름에 해시가 든 것(assets/)은 오래 기억해도 됨
    f = (UI / name).resolve()
    if UI.resolve() not in f.parents or not f.is_file():
        raise HTTPException(404)
    return FileResponse(f, headers={"Cache-Control": "max-age=31536000, immutable" if name.startswith("assets/") else "no-store"})


@app.get("/logo.png")
def logo():
    return FileResponse(Path(__file__).parent / "logo.png", headers={"Cache-Control": "max-age=86400"})


# 영어 글꼴 (제목·메뉴·로고): Audiowide(OFL)를 가로 1.3배로 늘리고 소문자를 대문자 모양으로 그린 사본 topg-display.ttf 하나.
# 2026-12-10 사용자 결정: 앱·영상의 영어 글꼴은 모두 이것 (옛 911 Porscha·Anybody는 지움). 예전 화면이 부르는 이름도 같은 파일로
DISPLAY = {"display.ttf": ("topg-display.ttf",), "display-bold.ttf": ("topg-display.ttf",), "mark.ttf": ("topg-display.ttf",)}


@app.get("/fonts/{name}")
def font(name: str):
    fonts = Path(__file__).parent / "fonts"
    name = Path(name).name
    if name in DISPLAY:
        name = next((n for n in DISPLAY[name] if (fonts / n).is_file()), DISPLAY[name][-1])
    f = fonts / name
    if f.suffix not in (".woff", ".woff2", ".ttf", ".otf") or not f.is_file():
        raise HTTPException(404)
    return FileResponse(f, headers={"Cache-Control": "no-cache"})  # 글꼴을 바꾸면 바로 보이게 (하루 기억하게 했더니 옛 글꼴이 계속 보였음)


@app.get("/icons/{name}")  # 플러그인 공식 로고
def icon(name: str):
    f = Path(__file__).parent / "icons" / Path(name).name
    if f.suffix not in (".svg", ".png") or not f.is_file():
        raise HTTPException(404)
    return FileResponse(f, headers={"Cache-Control": "no-cache"})  # 로고를 바꾸면 바로 보이게 (작아서 매번 확인해도 됨)


@app.post("/api/chat")
async def chat(req: Request):
    # JSON만 받아서 다른 사이트의 폼 전송(CSRF)은 브라우저 사전 검사에서 막힘
    if req.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, "application/json only")
    body = await req.json()
    history = [{"role": m["role"], "content": str(m["content"])}
               for m in body.get("messages", []) if m.get("role") in ("user", "assistant")]
    if not history or history[-1]["role"] != "user":
        raise HTTPException(400, "마지막 메시지가 user여야 함")

    async def events():
        try:
            async for e in agent.run(history, str(body.get("session") or ""), str(body.get("conv") or "")[:64],
                                     bool(body.get("voice"))):
                yield json.dumps(e, ensure_ascii=False) + "\n"
        except Exception as e:
            yield json.dumps({"type": "error", "v": f"{type(e).__name__}: {e}"}, ensure_ascii=False) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson")


def need_json(req: Request):
    # JSON만 받아서 다른 사이트의 폼 전송(CSRF)은 브라우저 사전 검사에서 막힘
    if req.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, "application/json only")


def chat_or_404(cid, create=False):
    try:
        return chats.get(cid, create)
    except KeyError:
        raise HTTPException(404, "대화를 찾을 수 없음")


@app.get("/api/chats")
def chat_list():
    chats.auto_archive()
    return JSONResponse(chats.listing(), headers={"X-Rise-Boot": BOOT})


@app.get("/api/chats/{cid}")
def chat_detail(cid: str):
    """대화 내용 + 지금 돌고 있으면 그 차례의 진행. 화면은 이걸로 바로 그리고, 이어서 events로 붙음."""
    return chat_or_404(cid).detail()


@app.post("/api/chats/{cid}/code")
async def code_create(cid: str):
    """새 코딩 대화: 처음엔 고른 모델 혼자. 입력창 아래에서 역할을 나누면 지휘 → 코딩 → 검토 → 검증 루프 (loop.py)."""
    c = chat_or_404(cid, create=True)
    if c.kind != "code" and not c.messages:
        c.kind, c.agents = "code", []
        c.save()
    return c.detail()


@app.post("/api/chats/{cid}/war")
async def war_create(cid: str):
    """새 War Room (Claude Opus + GPT로 시작). 이미 있으면 그대로."""
    c = chat_or_404(cid, create=True)
    if c.kind != "war" and not c.messages:
        c.kind, c.title, c.agents = "war", "War Room", chats.make_agents(chats.default_agents())
        (agent.FULL.add if (agent.settings().get("war") or {}).get("full") else agent.FULL.discard)(c.id)  # 권한: 설정 › 기본값
    return c.detail()


@app.post("/api/chats/{cid}/council")
async def council_create(cid: str):
    """새 Council: 연결된 두뇌마다 하나씩으로 시작. 이미 있으면 그대로."""
    c = chat_or_404(cid, create=True)
    if c.kind != "council" and not c.messages:
        c.kind, c.title, c.agents = "council", "Council", council.members()
        agent.FULL.discard(c.id)   # 늘 읽기만
    return c.detail()


@app.post("/api/chats/{cid}/council/wrap")
async def council_wrap(cid: str):
    """지금 정리하기: 아직 답하는 멤버를 기다리지 않고, 끝난 답만으로 정리."""
    if not council.wrap_up(chat_or_404(cid)):
        raise HTTPException(409, "아직 끝난 답이 없음")
    return {"ok": True}


# ---------- 다른 AI에서 가져오기 (importer.py): Claude Code · Codex · Gemini CLI의 대화와 설정 ----------
def import_state():
    own = importer.untouched()
    return {"available": agent.NATIVE, **{"phase": "idle", **importer.STATE}, "imported": len(own), "mcpOn": sorted(importer.custom_mcp()),
            "own": importer.instructions()}


def by_person(req):
    """허락과 권한은 사람이 눌러야 함. NOCA가 이 Mac의 마우스를 쥐고 있는 동안에는 누른 것이 사람인지 NOCA인지 알 수 없어 받지 않음
    (화면이 보낸 요청에는 Origin이 붙음. 거부와 멈추기는 언제나 됨)."""
    if noca.hands.loose() and req.headers.get("origin"):
        raise HTTPException(409, "NOCA가 이 Mac을 쓰는 동안에는 허용할 수 없어요. 끝난 뒤에 누르거나, NOCA를 먼저 멈춰 주세요")


def rise_screen(req):
    if req.headers.get("x-rise") != "1":   # 이 컴퓨터의 다른 프로그램 기록: RISE 화면에서만
        raise HTTPException(403, f"{plugins.BRAND} 화면에서만 볼 수 있음")


@app.get("/api/import")
def import_get(req: Request):
    rise_screen(req)
    return import_state()


@app.post("/api/import/{what}")
async def import_do(what: str, req: Request):
    """scan 찾기 · run 고른 것 가져오기 · undo 가져온 뒤 이어 쓰지 않은 대화를 아카이브로 · reset 결과 닫기.
    찾기와 가져오기는 뒤에서 돌고, 화면은 GET /api/import 로 진행을 봄."""
    rise_screen(req)
    need_json(req)
    body = await req.json()
    if not agent.NATIVE or importer.busy():
        raise HTTPException(409, "지금은 할 수 없음")
    if what == "scan":
        importer.STATE.update(phase="scan", done=0, total=0)
        asyncio.get_running_loop().run_in_executor(None, importer.scan)
    elif what == "run":
        if importer.STATE.get("phase") != "ready":
            raise HTTPException(409, "먼저 찾아야 함")
        importer.STATE.update(phase="import", done=0, total=len(body.get("chats") or []))
        asyncio.get_running_loop().run_in_executor(None, importer.run, body)
    elif what == "undo":
        for c in importer.untouched():
            chats.remove(c, tab=False)
        chats.notify("chats")
    elif what == "reset":
        importer.STATE.clear()
        importer.STATE.update(phase="idle")
    else:
        raise HTTPException(404)
    return import_state()


@app.put("/api/instructions")
async def instructions_set(req: Request):
    """모든 대화에 적용할 사용자의 지침. 빈 글이면 없앰."""
    rise_screen(req)
    need_json(req)
    importer.save_instructions(str((await req.json()).get("text") or ""))
    return import_state()


@app.delete("/api/import/mcp/{name}")
def import_mcp_remove(name: str, req: Request):
    rise_screen(req)
    agent.write_json(importer.MCP, {k: v for k, v in importer.custom_mcp().items() if k != name})
    return import_state()


PHOTO = chats.DATA.parent / "profile.jpg"  # 사용자 프로필 사진 (화면에서 정사각형 JPEG로 줄여서 올림)


@app.get("/api/settings")
async def settings_get():
    d = agent.settings()   # 기본 모델은 받아 둔 목록에서 (아직이면 쓸 때 fit이 맞춤: 첫 화면을 기다리게 하지 않음)
    return {"name": agent.user_name(), "assistant": agent.assistant_name(), "photo": int(PHOTO.stat().st_mtime) if PHOTO.exists() else 0,
            "subs": d.get("subs", []), "brain": d.get("brain", ""), "onboarded": bool(d.get("onboarded")), "profile": d.get("profile", {}),
            "defaultModel": chats.main_brain()[0], "lang": d.get("lang", LANG), "answer": d.get("answer", ""),
            # 기본값: 새 대화·새 War Room이 이걸로 시작 (한 번 정해 두면 매번 고르지 않아도 됨)
            "chat": {"auto": not (d.get("chat") or {}).get("model"), "model": chats.main_brain()[0], "effort": chats.main_brain()[1], "full": bool((d.get("chat") or {}).get("full"))},
            "war": {"agents": [{"model": a["model"], "effort": a["effort"], "name": a["base"]} for a in chats.make_agents(chats.default_agents())],
                    "full": bool((d.get("war") or {}).get("full"))},
            "style": agent.style_of(d),
            # 후속 메시지 처리 방식 (Codex 설정 › 일반): 답하는 중 보낸 메시지를 대기열에 추가(queue) / 현재 작업 조정(steer)
            "followUp": "steer" if d.get("followUp") == "steer" else "queue",
            # 알림 (Codex 설정 › 알림): 작업 완료 알림은 창이 안 보일 때(기본)·항상·끔, 권한 요청 알림은 켜짐(기본)
            "notify": d.get("notify") if d.get("notify") in ("unfocused", "always", "never") else "unfocused",
            "notifyApprovals": d.get("notifyApprovals") is not False,
            # Codex 설정 › 일반: 실행 중 절전 모드 방지(기본 끔), 비활성 채팅 자동 보관(일, 0 = 끔)
            "keepAwake": bool(d.get("keepAwake")), "autoArchiveDays": int(d.get("autoArchiveDays") or 0)}


@app.get("/api/profile-photo")
def photo_get():
    if not PHOTO.exists():
        raise HTTPException(404)
    return FileResponse(PHOTO, media_type="image/jpeg")


@app.post("/api/profile-photo")
async def photo_set(req: Request):
    if req.headers.get("x-rise") != "1":  # RISE 화면에서만
        raise HTTPException(403)
    data = await req.body()
    if not data.startswith(b"\xff\xd8") or len(data) > 2 * 1024 * 1024:  # JPEG만, 2MB까지
        raise HTTPException(400, "JPEG 2MB까지 가능")
    PHOTO.parent.mkdir(parents=True, exist_ok=True)
    PHOTO.write_bytes(data)
    return {"photo": int(PHOTO.stat().st_mtime)}


@app.delete("/api/profile-photo")
def photo_delete():
    """지우기: 바로 지우지 않고 data/trash 로 옮김."""
    if PHOTO.exists():
        (chats.DATA.parent / "trash").mkdir(parents=True, exist_ok=True)
        PHOTO.rename(chats.DATA.parent / "trash" / f"profile-{int(time.time())}.jpg")
    return {"photo": 0}


def archive_items():
    """아카이브: 지운 대화(data/trash/*.json)와 RISE가 치운 파일·지운 기억(RISE/trash, data/trash의 나머지). id → 실제 경로."""
    out = {}
    ct = chats.DATA.parent / "trash"
    for root, base in ((ct, "d"), (agent.TRASH, "r")):
        if not root.is_dir():
            continue
        for f in root.iterdir():
            # RISE/trash/<날짜>/ 폴더는 열어서 안의 것을 하나씩
            for g in (f.iterdir() if base == "r" and f.is_dir() and re.fullmatch(r"\d{4}-\d{2}-\d{2}", f.name) else [f]):
                if not g.name.startswith("."):
                    out[f"{base}:{g.relative_to(root)}"] = g
    return out


def archive_info(i, p):
    st = p.stat()
    if i.startswith("d:") and p.suffix == ".json":
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
            return {"id": i, "type": d.get("kind") or "chat", "name": d.get("title") or "", "at": st.st_mtime}
        except ValueError:
            pass
    if p.is_dir() and p.name.startswith("memory-"):
        return {"id": i, "type": "memory", "name": p.name, "at": st.st_mtime}
    size = st.st_size if p.is_file() else sum(x.stat().st_size for x in p.rglob("*") if x.is_file())
    return {"id": i, "type": "file" if p.is_file() else "folder", "name": p.name, "at": st.st_mtime, "size": size}


def archive_get(i):
    p = archive_items().get(i)
    if not p:
        raise HTTPException(404, "아카이브에 없음")
    return p


def wipe(p):
    shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink()


@app.get("/api/archive")
def archive_list():
    return sorted((archive_info(i, p) for i, p in archive_items().items()), key=lambda x: -x["at"])


@app.post("/api/archive/restore")
async def archive_restore(req: Request):
    """되살리기: 대화는 목록으로, 파일·폴더는 바탕화면으로 (같은 이름이 있으면 뒤에 숫자)."""
    i = (await req.json()).get("id", "")
    p = archive_get(i)
    info = archive_info(i, p)
    if info["type"] in ("chat", "war", "code", "council"):
        cid = p.stem
        if not chats.ID.match(cid) or cid in chats.CHATS:
            raise HTTPException(409, "되살릴 수 없음")
        chats.DATA.mkdir(parents=True, exist_ok=True)
        shutil.move(str(p), str(chats.DATA / p.name))
        chats.CHATS[cid] = chats.Chat(**json.loads((chats.DATA / p.name).read_text(encoding="utf-8")))
        return {"ok": True, "chat": cid}
    name = re.sub(r"^\d{9,}-", "", p.name)  # 플러그인이 붙인 시각 앞머리는 뗌
    dest, n = agent.DESKTOP / name, 2
    while dest.exists():
        dest = agent.DESKTOP / f"{Path(name).stem} ({n}){Path(name).suffix}"; n += 1
    shutil.move(str(p), str(dest))
    return {"ok": True, "path": str(dest)}


@app.post("/api/archive/delete")
async def archive_delete(req: Request):
    """영구 삭제: {id} 하나, 또는 {all: true} 전부. 되돌릴 수 없음."""
    b = await req.json()
    for p in (archive_items().values() if b.get("all") is True else [archive_get(b.get("id", ""))]):
        wipe(p)
    for d in agent.TRASH.glob("????-??-??"):  # 비어 버린 날짜 폴더도 치움
        if d.is_dir() and not any(d.iterdir()):
            d.rmdir()
    return {"ok": True}


@app.post("/api/chats/purge")
async def chats_purge():
    """대화 기록 전부 영구 삭제: 목록의 대화와 아카이브의 대화까지. 되돌릴 수 없음."""
    for c in list(chats.CHATS.values()):
        chats.remove(c)
    for f in (chats.DATA.parent / "trash").glob("*.json"):
        f.unlink()
    return {"ok": True}


@app.get("/api/memory")
def memory_list():
    return {"pages": memory.listing()}


@app.post("/api/memory/fact")  # 추가: {page, text}
async def memory_add(req: Request):
    need_json(req)
    b = await req.json()
    try:
        memory.add(b.get("page"), b.get("text"))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return memory_list()


@app.patch("/api/memory/fact")  # 고침: {page, old, text} (old: 지금 줄의 글, 바뀌었으면 409)
async def memory_edit(req: Request):
    need_json(req)
    b = await req.json()
    try:
        memory.edit(b.get("page"), str(b.get("old") or ""), b.get("text"))
    except LookupError as e:
        raise HTTPException(409, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return memory_list()


@app.post("/api/memory/fact/delete")  # 삭제: {page, old}
async def memory_delete(req: Request):
    need_json(req)
    b = await req.json()
    try:
        memory.remove(b.get("page"), str(b.get("old") or ""))
    except LookupError as e:
        raise HTTPException(409, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return memory_list()


@app.post("/api/memory/reset")
def memory_reset():
    """기억 전부 지우고 새로 시작: 지금 기억(위키·원본·기록)은 아카이브로 옮기고 빈 기억을 새로 만듦."""
    dest = agent.TRASH / time.strftime("%Y-%m-%d") / time.strftime("memory-%H%M%S")
    dest.mkdir(parents=True, exist_ok=True)
    for f in agent.VAULT.iterdir():
        if f.name != ".obsidian":  # Obsidian 창 설정만 남김
            shutil.move(str(f), str(dest / f.name))
    agent.init_vault()
    return {"ok": True}


@app.patch("/api/settings")
async def settings_set(req: Request):
    """설정: 호칭(name), 비서 이름(assistant), 처음 안내에서 고른 구독(subs)·주 두뇌(brain), 안내를 마쳤는지(onboarded)."""
    need_json(req)
    body = await req.json()
    d = agent.settings()
    for k in ("name", "assistant"):
        if k in body:
            d[k] = str(body[k] or "").strip()[:20]
    if isinstance(body.get("subs"), list):
        d["subs"] = [b for b in BRAINS if b in body["subs"]]
    if body.get("brain") in BRAINS:
        d["brain"] = body["brain"]
        # 주 두뇌를 바꾸면 '기본 모델'도 그 두뇌 것으로: 예전에 저장된 다른 회사 모델이 남아 주 두뇌 선택이 안 먹었음
        if (d.get("chat") or {}).get("model") and chats.brand(d["chat"]["model"]) != body["brain"]:
            d["chat"] = {**d["chat"], "model": ""}
    if d.get("subs") and d.get("brain") not in d["subs"]:  # 주 두뇌는 켠 두뇌 중 하나
        d["brain"] = d["subs"][0]
    if isinstance(c := body.get("chat"), dict):
        d["chat"] = {"model": c["model"] if chats.valid_model(str(c.get("model") or "")) else "",
                     "effort": c["effort"] if chats.effort_known(str(c.get("model") or ""), c.get("effort")) else "medium", "full": bool(c.get("full"))}
    if any(isinstance(body.get(k), dict) and body[k].get("full") for k in ("chat", "war", "code")):
        by_person(req)
    if isinstance(w := body.get("war"), dict):
        d["war"] = {"agents": [{"model": a["model"], "effort": a["effort"], "name": a["base"]} for a in chats.make_agents((w.get("agents") or [])[:8])],
                    "full": bool(w.get("full"))}
    if body.get("followUp") in ("queue", "steer"):
        d["followUp"] = body["followUp"]
    if body.get("notify") in ("unfocused", "always", "never"):
        d["notify"] = body["notify"]
    if isinstance(body.get("notifyApprovals"), bool):
        d["notifyApprovals"] = body["notifyApprovals"]
    if isinstance(body.get("keepAwake"), bool):
        d["keepAwake"] = body["keepAwake"]
    if body.get("autoArchiveDays") in (0, 7, 30, 90):
        d["autoArchiveDays"] = body["autoArchiveDays"]
    if isinstance(st := body.get("style"), dict):  # 답 스타일: 기본(빈 값)·간결·자세히·설명형 + 직접 입력
        d["style"] = {"preset": st.get("preset") if st.get("preset") in agent.STYLES else "", "custom": str(st.get("custom") or "").strip()[:600]}
    if "onboarded" in body:
        d["onboarded"] = bool(body["onboarded"])
    if "answer" in body and (body["answer"] in agent.LANGS or not body["answer"]):  # 답변 언어 ("" = 화면 언어와 같게)
        d["answer"] = body["answer"] or ""
    if body.get("lang") in agent.LANGS:  # 화면 언어 (서버가 보여 주는 페이지도 같은 언어로)
        if body["lang"] != d.get("lang") and "answer" not in body:   # 언어를 바꾸면 답변도 그 언어로 (처음 안내에서 고른 답변 언어가 남아 영어로 고정되던 문제)
            d["answer"] = ""
        d["lang"] = body["lang"]
    if isinstance(body.get("profile"), dict):  # 처음 안내의 기본 정보: 설정에 두고, 비서가 알도록 기억(나.md)에도 적음
        d["profile"] = {k: str(body["profile"].get(k) or "").strip()[:400 if k == "notes" else 60] for k in ("realname", "job", "city", "notes")}
        remember_profile(d.get("name", ""), d["profile"])
    agent.write_json(agent.SETTINGS, d)
    return await settings_get()


def remember_profile(name, prof):
    today = time.strftime("%Y-%m-%d")
    rows = [("이름", prof["realname"]), ("부르는 호칭", name), ("하는 일", prof["job"]), ("사는 곳", prof["city"]), ("알아 두면 좋은 것", prof["notes"])]
    f = agent.WIKI / "나.md"  # 위키의 사용자 프로필 페이지 (두뇌가 늘 받음)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(f"---\ntags: [프로필]\nupdated: {today}\n---\n# 나\n\n처음 안내에서 받은 기본 정보예요. 대화하며 알게 된 것은 비서가 덧붙여요.\n\n"
                 + "".join(f"- {k}: {' '.join(v.split())}\n" for k, v in rows if v), encoding="utf-8")
    index = agent.WIKI / "index.md"
    if index.exists() and "[[나]]" not in index.read_text(encoding="utf-8"):
        index.write_text(index.read_text(encoding="utf-8").rstrip("\n") + "\n- [[나]] — 사용자 프로필\n", encoding="utf-8")
    agent.commit("처음 안내: 기본 정보")


# ---------- 모델 목록: 이 계정(구독)이 쓸 수 있는 모델과 effort를 각 공식 프로그램에 물음 (사용량을 쓰지 않음) ----------
# Claude는 Claude Code, GPT는 Codex(app-server model/list), Gemini는 Antigravity(agy models). 앱을 켤 때·로그인할 때·비어 있으면 쓸 때 받음


async def codex_ask(method):
    """두뇌의 Codex(app-server)에 한 가지를 물음 (사용량을 쓰지 않음). 로그인 안 했거나 실패하면 None."""
    try:
        p = await asyncio.create_subprocess_exec(*winos.argv(["codex", "app-server"]), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                                                 stderr=asyncio.subprocess.DEVNULL)
    except OSError:
        return None
    try:
        for m in ({"id": 1, "method": "initialize", "params": {"clientInfo": {"name": "rise", "version": "1"}}},
                  {"method": "initialized"}, {"id": 2, "method": method, "params": {}}):
            p.stdin.write((json.dumps({"jsonrpc": "2.0", **m}) + "\n").encode())
        await p.stdin.drain()
        while line := await asyncio.wait_for(p.stdout.readline(), 20):
            r = json.loads(line)
            if r.get("id") == 2:
                return r.get("result")
    except (asyncio.TimeoutError, ValueError, OSError):
        return None
    finally:
        p.kill()
    return None


async def codex_models():
    return [m for m in ((await codex_ask("model/list")) or {}).get("data", []) if not m.get("hidden")]


CODEX_USAGE = {"at": 0, "v": None}


@app.get("/api/codex-usage")
async def codex_usage():
    """ChatGPT 구독(Codex) 사용량: 두뇌의 Codex에 한도만 물어봄 (화면의 사용량 메뉴). 1분 동안 기억."""
    if time.time() - CODEX_USAGE["at"] > 60:
        CODEX_USAGE["v"] = await codex_ask("account/rateLimits/read")
        CODEX_USAGE["at"] = time.time()
    return CODEX_USAGE["v"]


async def agy(*args, timeout=20):
    """agy(Gemini)를 한 번 돌려 (종료 코드, 출력). 한 번에 하나만 (chats.AGY). 실패하면 (1, "")."""
    async with chats.AGY:
        try:
            p = await asyncio.create_subprocess_exec(*winos.argv(["agy", *args]), stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
                                                     stderr=asyncio.subprocess.STDOUT)
        except OSError:
            return 1, ""
        try:
            out, _ = await asyncio.wait_for(p.communicate(), timeout)
        except asyncio.TimeoutError:
            p.kill()
            return 1, ""
    return p.returncode, out.decode("utf-8", "replace")


def gemini_name(i):
    """gemini-3.8-flash-high → Gemini 3.8 Flash (High): agy가 보여 주는 이름과 같게."""
    *words, last = i.split("-")
    level = last in ("minimal", "low", "medium", "high", "xhigh", "max")
    return " ".join(w.capitalize() for w in words + ([] if level else [last])) + (f" ({last.capitalize()})" if level else "")


async def gemini_models():
    if chats.GEMINI_RUNS[0]:   # Gemini가 답하는 중: 기다리지 않고 받아 둔 목록
        return chats.LISTS["gemini"]
    code, out = await agy("models")
    ids = re.findall(r"(?m)^\W*(gemini[\w.-]*)", out) if code == 0 else []
    return [{"model": i, "displayName": gemini_name(i)} for i in dict.fromkeys(ids)]


def claude_name(mid):
    """Claude 모델 이름은 모델 id에서 만듦 (claude-sonnet-5-5 → Claude Sonnet 5.5). Claude Code가 주는 설명은 요금제마다
    달라서 ("Most efficient for everyday tasks" 같은 문장만 오기도 함) 이름으로 쓰지 않음."""
    known = next((k["name"] for k in chats.CATALOG if k["model"] == mid), "")
    if known:
        return known
    parts = re.sub(r"-\d{8}$", "", mid).removeprefix("claude-").split("-")
    words, nums = [p for p in parts if not p.isdigit()], [p for p in parts if p.isdigit()]
    return " ".join(["Claude"] + [w.capitalize() for w in words] + ([".".join(nums)] if nums else []))


async def claude_models():
    """이 Claude 계정이 쓸 수 있는 모델과 effort 단계: Claude Code가 시작할 때 알려 주는 목록 (모델을 부르지 않음)."""
    from claude_agent_sdk import ClaudeAgentOptions, ClaudeSDKClient

    async def info():
        async with ClaudeSDKClient(ClaudeAgentOptions(tools=[], setting_sources=[], extra_args={"strict-mcp-config": None})) as c:
            return await c.get_server_info()
    try:
        data = await asyncio.wait_for(info(), 60)
    except Exception:
        return []
    out = {}
    for m in (data or {}).get("models") or []:
        mid = str(m.get("resolvedModel") or "")
        if mid.startswith("claude-") and mid not in out:   # "default"가 먼저 옴: 이 계정의 추천 모델
            out[mid] = {"model": mid, "displayName": claude_name(mid),
                        "efforts": list(m.get("supportedEffortLevels") or []), "ultracode": agent.ultracode_ok(mid) and bool(m.get("supportedEffortLevels")), "isDefault": m.get("value") == "default"}
    return list(out.values())   # Claude Code가 준 순서: 이 계정의 추천 모델이 먼저, 예전 모델은 뒤에


LIST_LOCKS = {b: asyncio.Lock() for b in chats.BRANDS}


LIST_TRIED = {b: 0.0 for b in ("claude", "gpt", "gemini")}   # 마지막으로 목록을 받으려 한 때 (빈 목록이면 3분 동안 다시 안 받음)


async def brain_models(b, fresh=False, keep=True):
    """그 두뇌의 모델 목록 (chats.LISTS). 비어 있거나 fresh면 새로 받음. 같은 목록을 동시에 두 번 받지 않음.
    받기에 실패한 빈 목록은 3분 동안 다시 받지 않음: 메시지마다 목록을 기다리느라 첫 글자가 늦게 나오지 않게.
    keep: 새로 받다 실패하면 (인터넷이 잠깐 끊김 등) 있던 목록을 그대로 둠."""
    async with LIST_LOCKS[b]:
        if fresh or (not chats.LISTS[b] and time.time() - LIST_TRIED[b] > 180):
            LIST_TRIED[b] = time.time()
            # 로그인 전에는 받지 않음: Codex는 로그인 전에 계정과 상관없는 전체 목록을 줌 (ChatGPT 계정에서 안 되는 모델까지).
            # Gemini는 로그인 전이면 agy models가 실패해 빈 목록 (연결 확인을 또 돌리지 않음)
            # 처음 쓸 때 받는 프로그램(Claude Code·agy)이 아직 없으면 띄우지 않음: 띄우면 받기가 시작됨 (로그인 창에서 받음)
            on = (b == "gemini" and clis.ready("agy")) or (await brain_status(b))["loggedIn"]
            got = await {"claude": claude_models, "gpt": codex_models, "gemini": gemini_models}[b]() if on else []
            chats.LISTS[b] = got or (chats.LISTS[b] if on and keep else [])
            if b == "claude" and got:
                agent.BEST["main"] = chats.default_of("claude")
                agent.BEST["haiku"] = max((m["model"] for m in got if "-haiku-" in m["model"]), key=lambda i: [int(x) for x in re.findall(r"(?<=-)\d{1,2}(?=-|$)", i)], default=agent.BEST["haiku"])
            if not keep:
                return got
            chats.NAMES.update({m["model"]: m.get("displayName") or m["model"] for m in chats.LISTS[b]})
    return chats.LISTS[b]


@app.get("/api/models")
async def models(fresh: int = 0):
    """두뇌마다 이 계정이 쓸 수 있는 모델과 effort. fresh=1: 로그인한 뒤 새로 받음."""
    claude, gpt, gemini = await asyncio.gather(*(brain_models(b, bool(fresh)) for b in chats.BRANDS))
    return {"claude": claude, "gpt": gpt, "gemini": [{"model": "gemini", "displayName": "Gemini (기본)"}] + gemini}


# ---------- 두뇌 로그인 (처음 안내) ----------
# 각 회사 공식 프로그램을 손대지 않고 그대로 씀. 로그인은 사용자가 그 프로그램 화면에서 직접 하고, 로그인 정보는 그 프로그램이
# 자기 자리에 보관함. RISE는 그 화면을 웹 터미널로 이어 줄 뿐 토큰을 읽거나 저장하지 않음 (Anthropic·Google 규칙)
BRAINS = {
    "claude": {"name": "Claude", "login": ["claude", "auth", "login"], "status": ["claude", "auth", "status", "--json"]},
    "gpt": {"name": "ChatGPT", "login": ["codex", "login"], "status": ["codex", "login", "status"]},
    "gemini": {"name": "Gemini", "login": ["agy", "-p", "Reply with exactly: OK"], "status": ["agy", "models"]},
}


GEMINI_CHECKED = [True]   # 로그인 직후 한 번만: 실제로 답할 수 있는지 (Google 계정 확인이 필요한지) 봄. 켤 때마다 묻지 않음 (첫 화면이 느려짐)


async def gemini_check():
    """Gemini에 짧게 한 번 물어 Google이 계정 확인을 요구하는지 봄. 요구하면 chats.VERIFY에 확인 주소."""
    _, out = await agy("-p", "Reply with OK", "--output-format", "text", timeout=60)
    m = re.search(r"https://accounts\.google\.com\S+", out) if "not eligible" in out else None
    chats.VERIFY["gemini"] = m.group(0) if m else ""
    GEMINI_CHECKED[0] = True


async def brain_status(bid):
    if bid in CLI and not clis.ready(CLI[bid]):   # 프로그램을 아직 안 받음: 띄우면 받기가 시작되므로 띄우지 않음.
        # 받는 중이면 지난번 연결 상태를 그대로 (로그인 정보는 전용 홈에 남아 있음), 아니면 연결 안 됨 (로그인 창에서 받음)
        return {"id": bid, "name": BRAINS[bid]["name"], "loggedIn": bid in FETCHING and bool((d := agent.settings()).get("onboarded")) and bid in d.get("subs", [])}   # 첫 안내 중이면 아직 로그인 전
    if bid == "gemini":   # agy는 한 번에 하나 (chats.AGY). 답하는 중이면 연결된 것
        ok = bool(chats.GEMINI_RUNS[0]) or (await agy("models"))[0] == 0
        if ok and not GEMINI_CHECKED[0] and not chats.GEMINI_RUNS[0]:
            await gemini_check()
        return {"id": bid, "name": BRAINS[bid]["name"], "loggedIn": ok, **({"verify": chats.VERIFY["gemini"]} if ok and chats.VERIFY["gemini"] else {})}
    p = None
    try:
        p = await asyncio.create_subprocess_exec(*winos.argv(BRAINS[bid]["status"]), stdin=asyncio.subprocess.DEVNULL,
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        out, _ = await asyncio.wait_for(p.communicate(), 20)
    except (OSError, asyncio.TimeoutError):
        if p and p.returncode is None:
            p.kill()
        return {"id": bid, "name": BRAINS[bid]["name"], "loggedIn": False}
    ok = p.returncode == 0
    if bid == "claude":  # 종료 코드가 늘 0이라 JSON을 봄
        try:
            ok = bool(json.loads(out).get("loggedIn"))
        except ValueError:
            ok = False
    return {"id": bid, "name": BRAINS[bid]["name"], "loggedIn": ok}


BRAINS_SEEN = {"at": 0.0, "st": None}   # 바로 전에 본 연결 상태: 화면 여러 곳이 연달아 물어도 CLI를 매번 띄우지 않음 (로그인 창을 닫으면 지움)


@app.get("/api/brains")
async def brains(check: str = ""):
    """두뇌마다 연결(로그인)됐는지. 연결된 두뇌는 쓸 두뇌 목록(subs)에 늘 들어감 (War Room이 부름). 주 두뇌는 따로 고름."""
    if check == "gemini":   # 사용자가 계정 확인을 마쳤다고 누름: 다시 물어봄
        GEMINI_CHECKED[0] = False
    if check:   # 로그인 직후·계정 확인 뒤: 바로 전에 본 상태를 쓰지 않고 새로 봄
        BRAINS_SEEN["st"] = None
    if BRAINS_SEEN["st"] is not None and time.time() - BRAINS_SEEN["at"] < 20:
        return BRAINS_SEEN["st"]
    st = await asyncio.gather(*(brain_status(b) for b in BRAINS))
    for x in st:   # 실제 요금제 (Codex만 알려 줌. Claude Code·Antigravity는 알려 주지 않음)
        if x["id"] == "gpt" and x["loggedIn"]:
            x["plan"] = (((await codex_ask("account/rateLimits/read")) or {}).get("rateLimits") or {}).get("planType") or ""   # 사용량 창과 같은 값 (free, plus …)
    BRAINS_SEEN.update(at=time.time(), st=st)
    d = agent.settings()
    subs = [x["id"] for x in st if x["loggedIn"]] or d.get("subs", [])  # 쓸 두뇌 = 연결된 두뇌 (주 두뇌는 그대로 둠)
    if subs != d.get("subs"):
        d["subs"] = subs
        agent.write_json(agent.SETTINGS, d)
    return st


async def codex_bridge():
    """codex login은 로그인 결과를 컨테이너 안 127.0.0.1:1455 로만 받음. 사용자 브라우저가 이 컴퓨터의 localhost:1455 로 돌려보낸 것을
    (Docker가 컨테이너 바깥 주소로 넘겨 줌) 그리로 이어 줌. 로그인 화면이 열려 있는 동안만."""
    async def pipe(r, w):
        try:
            while data := await r.read(65536):
                w.write(data)
                await w.drain()
        except OSError:
            pass
        finally:
            w.close()

    async def handle(cr, cw):
        try:
            ur, uw = await asyncio.open_connection("127.0.0.1", 1455)
        except OSError:
            cw.close()
            return
        await asyncio.gather(pipe(cr, uw), pipe(ur, cw))
    # 컨테이너가 붙은 망마다 하나씩 들음: 망이 둘(기본·vmnet)이라 Docker가 어느 주소로 넘겨 줄지는 Docker 판과 붙은 순서에 달렸음.
    # 예전에는 컨테이너 이름이 가리키는 주소 하나에서만 들어서, 그게 다른 망 주소인 컴퓨터에서는 브라우저가 "연결 거부"를 봤음
    if agent.NATIVE:   # Docker 없는 판: codex가 이 컴퓨터의 127.0.0.1 에서 바로 받음. 중계를 띄우면 로그인 주소가 집 네트워크에 열림
        return []
    try:
        ips = [ip for ip in dict.fromkeys(socket.gethostbyname_ex(socket.gethostname())[2]) if not ip.startswith("127.")]
    except OSError:
        ips = []
    servers = []
    for ip in ips:
        try:
            servers.append(await asyncio.start_server(handle, ip, 1455))
        except OSError:
            pass
    return servers


def login_done(bid):
    """로그인(또는 계정)이 바뀌었을 수 있음: 다음에 쓸 때 이 계정의 목록과 연결 상태를 새로 봄."""
    chats.LISTS[bid] = []
    LIST_TRIED[bid] = 0.0
    BRAINS_SEEN["st"] = None
    if bid == "gemini":
        GEMINI_CHECKED[0] = False   # 새 계정: 계정 확인이 필요한지 다시 봄


async def win_login(ws, bid):
    """Windows의 로그인 창: PTY 대신 ConPTY (winos.Terminal). 읽기는 막히는 일이라 스레드에서."""
    try:
        term = await asyncio.to_thread(winos.Terminal, winos.login_argv(BRAINS[bid]["login"]))
    except Exception as e:
        await ws.send_bytes(f"Could not open the sign-in terminal: {e}\r\n".encode())
        return await ws.close()

    async def pump():
        while data := await asyncio.to_thread(term.read):
            await ws.send_bytes(data)
        await ws.close()

    out = asyncio.create_task(pump())
    try:
        while True:
            msg = await ws.receive_json()
            if isinstance(msg.get("input"), str):
                await asyncio.to_thread(term.write, msg["input"])
            elif isinstance(msg.get("cols"), int) and isinstance(msg.get("rows"), int):
                term.resize(max(msg["cols"], 20), max(msg["rows"], 5))
    except Exception:   # 창을 닫음·프로그램이 끝남
        pass
    finally:
        await asyncio.to_thread(term.close)   # 로그인 중 창을 닫으면 그 로그인은 버림
        out.cancel()
        login_done(bid)


PREPARING: dict = {}   # 두뇌 → 지금 받는 작업 (처음 쓰는 사람: 고르는 순간부터 받아 둠). FETCHING과 다름: 그쪽은 이미 연결해 둔 두뇌
PREPARE_ERR: dict = {}


async def prepare_cli(b):
    PREPARE_ERR.pop(b, None)
    try:
        p = await asyncio.create_subprocess_exec(sys.executable, "-m", "topg.clis", "ensure", CLI[b], stdin=asyncio.subprocess.DEVNULL,
                                                 stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
        _, err = await p.communicate()
        if p.returncode:
            PREPARE_ERR[b] = err.decode("utf-8", errors="replace").strip().splitlines()[-1][:300] if err.strip() else "failed"
    except OSError as ex:
        PREPARE_ERR[b] = str(ex)
    finally:
        PREPARING.pop(b, None)


@app.get("/api/brains/{bid}/prepare")
@app.post("/api/brains/{bid}/prepare")
async def brain_prepare(bid: str, req: Request):
    """로그인 프로그램이 준비됐는지와 받은 양. POST면 아직 없을 때 받기 시작함 (약 300MB라, 로그인을 누른 뒤에 받으면 1분쯤 빈 화면이었음).
    opens: 로그인 프로그램이 브라우저 페이지를 스스로 여는지 (Docker 안에서는 못 엶)."""
    if bid not in BRAINS:
        raise HTTPException(404)
    ready = bid not in CLI or clis.ready(CLI[bid])
    if req.method == "POST" and not ready and bid not in PREPARING:
        PREPARING[bid] = asyncio.create_task(prepare_cli(bid))
    got = {}
    if not ready:
        try:
            got = json.loads((clis.DIR / f".{CLI[bid]}.progress").read_text())
        except (OSError, ValueError):
            pass
    return {"ready": ready, "busy": bid in PREPARING, "done": got.get("done") or 0, "total": got.get("total") or 0,
            "error": "" if ready or bid in PREPARING else PREPARE_ERR.get(bid, ""), "opens": agent.NATIVE}


@app.websocket("/api/brains/{bid}/login")
async def brain_login(ws: WebSocket, bid: str):
    """공식 프로그램의 로그인 화면을 PTY로 띄우고 웹 터미널과 이어 줌. 정해진 로그인 명령만 돌림."""
    if bid not in BRAINS or urlparse(ws.headers.get("origin", "")).hostname not in ("127.0.0.1", "localhost"):
        await ws.close(code=1008)  # 다른 웹사이트가 이 터미널에 붙지 못하게
        return
    await ws.accept()
    LOGINS[0] += 1
    try:
        await _brain_login(ws, bid)
    finally:
        LOGINS[0] -= 1


async def _brain_login(ws, bid):
    bridge = await codex_bridge() if bid == "gpt" else None
    if winos.WIN:
        return await win_login(ws, bid)
    pid, fd = pty.fork()
    if pid == 0:  # 자식: 로그인 프로그램으로 바뀜
        try:
            fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 30, 100, 0, 0))
            os.environ["TERM"] = "xterm-256color"
            os.execvp(BRAINS[bid]["login"][0], BRAINS[bid]["login"])
        finally:
            os._exit(127)
    loop, q = asyncio.get_running_loop(), asyncio.Queue()

    def readable():
        try:
            data = os.read(fd, 65536)
        except OSError:
            data = b""
        if not data:
            loop.remove_reader(fd)
        q.put_nowait(data)

    loop.add_reader(fd, readable)

    async def pump():  # 프로그램 화면 → 웹 터미널. 프로그램이 끝나면 닫음
        while data := await q.get():
            await ws.send_bytes(data)
        await ws.close()

    out = asyncio.create_task(pump())
    try:
        while True:
            msg = await ws.receive_json()  # {"input": 글자} 또는 {"cols", "rows"}
            if isinstance(msg.get("input"), str):
                os.write(fd, msg["input"].encode())
            elif isinstance(msg.get("cols"), int) and isinstance(msg.get("rows"), int):
                fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", msg["rows"], msg["cols"], 0, 0))
    except (WebSocketDisconnect, RuntimeError, ValueError, OSError):
        pass
    finally:
        out.cancel()
        for srv in bridge or []:
            srv.close()
        loop.remove_reader(fd)
        try:
            os.kill(pid, signal.SIGKILL)  # 로그인 중 창을 닫으면 그 로그인은 버림
        except ProcessLookupError:
            pass
        os.close(fd)
        await asyncio.to_thread(os.waitpid, pid, 0)
        login_done(bid)


@app.get("/api/plugins")
def plugin_list():
    plugins.import_inbox()  # connect/ 에 놓인 앱 정보가 있으면 먼저 가져옴
    return plugins.status()


@app.post("/api/plugins/{pid}/connect")
async def plugin_connect(pid: str, req: Request):
    """로그인 주소를 돌려줌 (화면이 기본 브라우저로 엶). 앱 정보가 필요하면 needClient."""
    need_json(req)
    if pid not in plugins.BY_ID:
        raise HTTPException(404)
    body = await req.json()
    try:
        return await asyncio.to_thread(plugins.start, pid, str(body.get("client_id") or ""), str(body.get("client_secret") or ""), str(body.get("url") or ""),
                                       bool(body.get("reset")))
    except Exception as e:
        raise HTTPException(502, f"연결 시작 실패: {e}")


@app.get("/api/plugins/callback")
async def plugin_callback(state: str = "", code: str = "", error: str = "", iss: str = ""):
    """로그인 뒤 서비스가 돌려보내는 곳."""
    try:
        if error or not code:
            raise RuntimeError("로그인 취소됨" if error == "access_denied" else error or "로그인 취소됨")
        name = await asyncio.to_thread(plugins.finish, state, code, iss)
        ko = agent.settings().get("lang", LANG) == "ko"
        msg, ok = (f"{name} 연결됨. 이 창을 닫고 {plugins.BRAND}로 돌아가세요." if ko
                   else f"{name} connected. Close this window and go back to {plugins.BRAND}."), True
    except Exception as e:
        msg, ok = (f"연결 실패: {e}" if agent.settings().get("lang", LANG) == "ko" else f"Couldn't connect: {e}"), False
    return HTMLResponse(f"""<!doctype html><meta charset="utf-8"><title>{plugins.BRAND}</title><body style="margin:0;height:100vh;display:flex;
align-items:center;justify-content:center;font:16px -apple-system,sans-serif;background:#212121;color:{'#ececec' if ok else '#ff8a80'}">
{msg.replace('<', '&lt;')}</body>""")


@app.get("/api/plugins/{pid}/detail")  # 카드를 펼쳤을 때: 계정과 리포·채널·도구
async def plugin_detail(pid: str):
    if pid not in plugins.BY_ID:
        raise HTTPException(404)
    return await asyncio.to_thread(plugins.detail, pid)


@app.delete("/api/plugins/{pid}")
def plugin_disconnect(pid: str, response: Response, account: str = ""):
    if pid in plugins.BY_ID:  # 서비스 쪽 토큰 취소까지 됐는지를 머리말로 (화면이 안 됐을 때만 알림)
        response.headers["X-Revoked"] = "1" if plugins.disconnect(pid, account) else "0"
    return plugins.status()


@app.post("/api/quit")
async def quit_brain(req: Request):
    """앱이 끌 때 (Windows): 전용 브라우저까지 정리하고 스스로 끝남. Mac은 앱이 SIGTERM을 보냄."""
    if not winos.WIN or req.headers.get("x-rise") != "1":
        raise HTTPException(403)
    asyncio.get_running_loop().call_later(0.1, signal.raise_signal, signal.SIGINT)
    return {"ok": True}


@app.get("/api/update")
def update_view():
    """TOP G와 세 회사 프로그램의 판, 새 판이 있는지."""
    return {**selfupdate.view(), "running": sum(c.running for c in chats.CHATS.values()), "clis": CLI_NOW}


@app.post("/api/update/{act}")
async def update_do(act: str, req: Request):
    """check: 지금 확인 (세 프로그램의 새 판도). install: TOP G를 새 판으로. seen: "업데이트됐어요"를 봤음."""
    rise_screen(req)
    if act == "check":
        if not CLI_LOCK.locked() and agent.NATIVE:
            WARM.append(asyncio.create_task(cli_refresh_all()))
        await asyncio.to_thread(selfupdate.check)
    elif act == "install":
        if not selfupdate.can_install():
            raise HTTPException(409, "이 앱은 스스로 업데이트할 수 없음")
        if selfupdate.NOW["state"] not in ("downloading", "unpacking", "installing"):
            selfupdate.NOW.update(state="downloading", done=0, error="")
            WARM.append(asyncio.create_task(asyncio.to_thread(selfupdate.install)))
    elif act == "seen":
        selfupdate.seen()
    else:
        raise HTTPException(404)
    return update_view()


@app.get("/api/info")
def info():
    return {"model": chats.main_brain()[0], "effort": chats.main_brain()[1], "version": selfupdate.VERSION, "vault": str(agent.VAULT), "data": str(chats.DATA),
            "obsidian": os.environ.get("RISE_OBSIDIAN_ID", ""), "home": os.environ.get("RISE_HOME", ""), "native": agent.NATIVE,
            "vaultHost": os.environ.get("RISE_HOST_VAULT") or str(agent.VAULT), "hostHome": os.environ.get("HOST_HOME", "")}  # 이 컴퓨터에서 보이는 기억(vault) 위치  # Windows: 설치 프로그램이 Obsidian에 등록한 보관함 ID


@app.get("/api/storage")
def storage():
    """설정 › 데이터: 이 프로그램이 무엇을 어디에 두는지 (이 컴퓨터에서 보이는 경로). open: 앱이 파인더·탐색기로 열 수 있는 폴더."""
    vault = os.environ.get("RISE_HOST_VAULT") or str(agent.VAULT)
    win = "\\" in vault
    sep = "\\" if win else "/"
    home = os.environ["RISE_HOME"] if winos.WIN and agent.NATIVE else vault.rsplit(sep, 1)[0]   # RISE·TOP G 폴더
    (agent.VAULT / ".claude" / "skills").mkdir(parents=True, exist_ok=True)   # 만든 스킬 폴더 (열기 전에 있게)
    j = lambda *a: sep.join([home, *a])
    project = "topg" if plugins.BRAND != "RISE" else "rise"
    rows = [
        ("share", "공유 폴더", "Shared folder", j("share"),
         *(("Mac 가상 머신과 파일이 오가는 곳", "Files go in and out of the Mac virtual machine here") if agent.NATIVE else
           ("에이전트 컴퓨터(Linux·Mac)와 파일이 오가는 곳", "Files go in and out of the agent computers here"))),
        ("vault", "기억", "Memory", vault, "대화 원본과 위키", "Raw chats and the wiki"),
        ("skills", "내가 만든 스킬", "Skills you made", sep.join([vault, ".claude", "skills"]), "", ""),
        ("data", "대화 기록·설정", "Chats and settings", j("data"), "", ""),
        ("trash", "지운 파일", "Deleted files", j("trash"), "진짜로 지우지 않고 여기로 옮김", "Moved here instead of being deleted"),
        ("program", "프로그램 폴더", "Program folder", home, "", ""),
    ]
    out = [{"id": i, "ko": ko, "en": en, "path": path, "noteKo": nk, "noteEn": ne, "open": True} for i, ko, en, path, nk, ne in rows]
    if not agent.NATIVE:   # Docker 없는 판(TOP G Mac)에는 리눅스 에이전트 컴퓨터가 없음
        out.append({"id": "linux", "ko": "에이전트 컴퓨터 (Linux) 디스크", "en": "Agent computer (Linux) disk", "path": f"Docker · {project}_desk-home",
                    "noteKo": "공유 폴더 밖에 저장한 파일·브라우저 로그인. 파인더에는 안 보임", "noteEn": "Files saved outside the shared folder and browser logins. Not in Finder", "open": False})
    if noca.OK and noca.ROOT.exists():
        out.append({"id": "noca", "ko": "NOCA", "en": "NOCA", "path": str(noca.ROOT),
                    "noteKo": "플러그인 › NOCA에서 지움 (약 4.5GB)", "noteEn": "Remove it in Plugins › NOCA (about 4.5 GB)", "open": True})
    if talk.OK and talk.ROOT.exists():
        out.append({"id": "talk", "ko": "영어 수다", "en": "English talk", "path": str(talk.ROOT),
                    "noteKo": "설정 › 음성에서 지움 (약 6GB)", "noteEn": "Remove it in Settings › Voice (about 6 GB)", "open": True})
    if not win:
        out.append({"id": "mac", "ko": "Mac 가상 머신", "en": "Mac virtual machine", "path": (os.environ.get("HOST_HOME") or "~") + "/.agent-mac",
                    "noteKo": "Mac 켜기를 한 번 누르면 생김 (약 24GB)", "noteEn": "Created the first time you turn on the Mac (about 24 GB)", "open": True})
    return out


@app.get("/api/agents")
async def agent_catalog():
    """Claude 모델 이름 (이 계정 목록, 못 받으면 기본 목록)."""
    own = [{"provider": "claude", "model": m["model"], "name": m["displayName"]} for m in await brain_models("claude")]
    return (own or [k for k in chats.CATALOG if k["provider"] == "claude"]) + [k for k in chats.CATALOG if k["provider"] != "claude"]


@app.post("/api/chats/{cid}/send")
async def chat_send(cid: str, req: Request):
    need_json(req)
    body = await req.json()
    text = str(body.get("text") or "").strip()
    c = chat_or_404(cid, create=True)
    if not text or c.running:
        raise HTTPException(409, "이미 답하는 중이거나 빈 메시지임")
    chats.start(c, text, bool(body.get("voice")))
    return {"ok": True}


@app.post("/api/chats/{cid}/inject")
async def chat_inject(cid: str, req: Request):
    """답하는 중에 보내는 메시지: 에이전트가 다음 걸음에 받음 (GPT·Gemini는 이번 답이 끝난 뒤 바로)."""
    need_json(req)
    body = await req.json()
    text = str(body.get("text") or "").strip()
    c = chat_or_404(cid)
    if not text or not c.running:
        raise HTTPException(409, "답하는 중이 아니거나 빈 메시지임")
    return {"ok": True, "id": chats.inject(c, text)}


# ---------- 대기열 (Codex의 후속 메시지 '대기열에 추가') ----------
@app.post("/api/chats/{cid}/queue")
async def chat_queue_add(cid: str, req: Request):
    """답하는 중 보낸 메시지를 대기열 끝에. 그 사이 답이 끝났으면 바로 새 차례로 보냄."""
    need_json(req)
    text = str((await req.json()).get("text") or "").strip()
    c = chat_or_404(cid)
    if not text:
        raise HTTPException(400, "빈 메시지")
    if not c.running:
        chats.start(c, text, False)
        return {"started": True, "queue": c.queue, "queuePaused": c.paused}
    chats.queue_add(c, text)
    return {"started": False, "queue": c.queue, "queuePaused": c.paused}


@app.delete("/api/chats/{cid}/queue/{qid}")
async def chat_queue_remove(cid: str, qid: str):
    """대기열에서 빼기 (삭제, 또는 편집하려고 입력창으로 가져감). 이미 보낸 것이면 409."""
    c = chat_or_404(cid)
    m = chats.queue_take(c, qid)
    if m is None:
        raise HTTPException(409, "이미 보낸 메시지")
    if not c.queue:
        c.paused = False
        chats.queue_changed(c)
    return {"text": m["text"], "queue": c.queue, "queuePaused": c.paused}


@app.post("/api/chats/{cid}/queue/{qid}/steer")
async def chat_queue_steer(cid: str, qid: str):
    """'현재 작업 조정': 대기열의 메시지를 지금 도는 작업에 바로 넣음 (멈추지 않음). 쉬는 중이면 바로 새 차례로."""
    c = chat_or_404(cid)
    m = chats.queue_take(c, qid)
    if m is None:
        raise HTTPException(409, "이미 보낸 메시지")
    if c.running:
        chats.inject(c, m["text"])
    else:
        chats.start(c, m["text"], False)
    return {"queue": c.queue, "queuePaused": c.paused}


@app.put("/api/chats/{cid}/queue")
async def chat_queue_order(cid: str, req: Request):
    """끌어서 순서 바꾸기: ids 순서대로 (목록에 없는 것은 뒤에 그대로)."""
    need_json(req)
    ids = [str(x) for x in (await req.json()).get("ids") or []]
    c = chat_or_404(cid)
    pos = {q: i for i, q in enumerate(ids)}
    c.queue.sort(key=lambda m: pos.get(m["id"], len(ids)))
    chats.queue_changed(c)
    return {"queue": c.queue, "queuePaused": c.paused}


@app.post("/api/chats/{cid}/queue/resume")
async def chat_queue_resume(cid: str):
    """멈춘 대기열 재개: 쉬는 중이면 맨 앞을 바로 보냄."""
    c = chat_or_404(cid)
    c.paused = False
    chats.queue_changed(c)
    if not c.running:
        chats.after_turn(c)
    return {"queue": c.queue, "queuePaused": c.paused, "running": c.running}


# ---------- 예약된 작업 (Codex '예약된 작업' · Grok Bot '루틴') ----------
@app.get("/api/tasks")
def task_list():
    return sched.load()


@app.post("/api/tasks")
async def task_save(req: Request):
    """만들기·고치기 (id가 있으면 고침). run: true면 저장 후 지금 실행."""
    need_json(req)
    body = await req.json()
    try:
        t = sched.upsert(body)
    except (ValueError, TypeError) as e:
        raise HTTPException(400, str(e))
    if body.get("run"):
        t = sched.run(t["id"], manual=True) or t
    return t


@app.delete("/api/tasks/{tid}")
def task_delete(tid: str):
    sched.remove(tid)
    return {"ok": True}


@app.post("/api/tasks/{tid}/run")
async def task_run(tid: str):
    t = sched.run(tid, manual=True)
    if not t:
        raise HTTPException(404, "없는 작업")
    return t


@app.post("/api/tasks/{tid}/pause")
async def task_pause(tid: str, req: Request):
    need_json(req)
    sched.set_paused(tid, bool((await req.json()).get("paused")))
    return {"ok": True}


# ---------- 대화 속 플러그인 연결 카드 (Grok Bot처럼) ----------
@app.post("/api/chats/{cid}/connect-plugin")
async def chat_connect_plugin(cid: str, req: Request):
    """GPT·Gemini의 connect_plugin 도구가 부름: 이 대화에 카드를 띄우고 연결될 때까지 기다림 (Claude는 두뇌 안에서 같은 함수)."""
    need_json(req)
    body = await req.json()
    c = chat_or_404(cid)
    async def publish(e):
        c.publish(e)
    return {"text": await agent.wait_plugin(str(body.get("plugin") or ""), str(body.get("reason") or ""), publish, c.id)}


@app.post("/api/chats/{cid}/plugin-card/{card}")
async def chat_plugin_card(cid: str, card: str):
    """카드의 '나중에': 기다리던 에이전트가 연결 없이 이어서 하게 함."""
    chat_or_404(cid)
    fut = agent.PLUGIN_WAIT.get(card)
    if fut and not fut.done():
        fut.set_result("skip")
    return {"ok": True}


@app.patch("/api/chats/{cid}")
async def chat_rename(cid: str, req: Request):
    """이름 바꾸기 · War Room 멤버 바꾸기(agents: 모델 이름 목록, 기존 멤버는 id로 유지) · 계속 허용 켜고 끄기(full)."""
    need_json(req)
    c, body = chat_or_404(cid, create=True), await req.json()  # 아직 보내지 않은 새 대화도 권한은 바꿀 수 있게
    c.title = str(body.get("title") or "").strip()[:80] or c.title
    if "plan" in body and c.kind == "code":
        c.plan = bool(body["plan"])
    if "pinned" in body:
        c.pinned = bool(body["pinned"])
    if c.kind == "code" and {"loop", "agents", "rounds"} & set(body):
        loop.change(c, body)
    if isinstance(body.get("agents"), list) and c.kind in ("war", "council"):
        keep, new = {a["id"]: a for a in c.agents}, []
        for x in body["agents"][:8]:  # {"id": 기존 멤버} 또는 "모델 이름"(새로 부름)
            if isinstance(x, dict) and x.get("id") in keep:
                old = keep[x["id"]]
                if x.get("model") or x.get("effort"):   # 이미 부른 멤버의 모델·effort를 바꿈 (id는 그대로)
                    same = x.get("model") in (None, "", old["model"])
                    made = chats.make_agents([{"model": x.get("model") or old["model"], "effort": x.get("effort") or "",
                                               "name": old.get("base") if same else x.get("name")}])
                    old = {**made[0], "id": old["id"]} if made else old
                new.append(old)
            elif isinstance(x, (str, dict)):
                new += chats.make_agents([x])
        for i, a in enumerate(new):  # 같은 모델이 여럿이면 번호
            base = a.get("base") or chats.NAMES.get(a["model"]) or a["model"]
            n = sum(b["model"] == a["model"] for b in new[:i])
            a["name"] = base + (f" ({n + 1})" if n else "")
        c.agents = council.number(new) if c.kind == "council" else new
    if "full" in body and c.kind != "council":   # Council은 늘 읽기만
        if body["full"]:
            by_person(req)
        (agent.FULL.add if body["full"] else agent.FULL.discard)(c.id)
    m = str(body.get("model") or "")
    if chats.valid_model(m):
        c.model = m  # GPT·Gemini 모델 목록은 각 공식 CLI가 알려 줌 (/api/models)
    if chats.effort_known(c.model, body.get("effort")):
        c.effort = body["effort"]
    if "project" in body:  # 대화를 프로젝트에 넣기 (빈 값 = 프로젝트 밖)
        pid = str(body.get("project") or "")
        c.project = pid if pid and projects.name(pid) else ""
        c.base = ""   # 다른 폴더: 바뀐 것은 여기서부터 셈
    if c.messages or c.kind == "code" or c.project:   # 아직 빈 코딩·프로젝트 대화도: 폴더 연결로 두뇌가 다시 켜져도 이어지게 (목록엔 안 보임)
        c.save()
    return c.detail()


@app.delete("/api/chats/{cid}")
async def chat_delete(cid: str):
    chats.remove(chat_or_404(cid))
    return {"ok": True}


@app.post("/api/chats/{cid}/retry")
async def chat_retry(cid: str):
    """마지막 답을 버리고 같은 질문으로 다시."""
    c = chat_or_404(cid)
    if c.running or not c.messages:
        raise HTTPException(409, "다시 할 수 없음")
    i = chats.asked(c.messages)
    text, auto = c.messages[i]["content"], bool(c.messages[i].get("auto"))
    chats.rewind(c, i)
    chats.start(c, text, False, auto=auto)
    return {"ok": True}


@app.post("/api/chats/{cid}/continue")
async def chat_continue(cid: str):
    """이어서 하기: 멈춘(또는 오류·앱 종료로 끊긴) 바로 그 자리에서. 코딩 루프는 멈춘 단계부터."""
    c = chat_or_404(cid)
    if c.running or not chats.unfinished(c):
        raise HTTPException(409, "이어서 할 것이 없음")
    chats.go_on(c)
    return {"ok": True}


@app.post("/api/chats/{cid}/edit")
async def chat_edit(cid: str, req: Request):
    """내 메시지를 고쳐서 그 뒤를 다시."""
    need_json(req)
    body = await req.json()
    c = chat_or_404(cid)
    i, text = int(body.get("index", -1)), str(body.get("text") or "").strip()
    if c.running or not text or not (0 <= i < len(c.messages)) or c.messages[i]["role"] != "user":
        raise HTTPException(409, "고칠 수 없음")
    chats.rewind(c, i)
    chats.start(c, text, False)
    return {"ok": True}


# ---------- 코딩: 작업 폴더의 바뀐 파일·되돌리기·커밋 (work.py) ----------
def work_chat(cid):
    c = chat_or_404(cid)
    folder = chats.folder_of(c)
    if c.kind != "code" or not folder:
        raise HTTPException(409, "폴더가 없음")
    return c, folder


async def work_do(fn, *a):
    try:
        return await asyncio.to_thread(fn, *a)
    except work.Trouble as e:
        raise HTTPException(409, str(e))


@app.get("/api/chats/{cid}/work")
async def work_view(cid: str):
    """이 대화가 시작된 뒤 바뀐 파일과 폴더의 git 상태. 둘 중 하나가 안 되면 까닭만 담아 돌려줌."""
    c = chat_or_404(cid)
    folder = chats.folder_of(c)
    out = {"folder": folder, "changes": [], "git": None, "why": "", "gitWhy": "", "running": c.running, "base": c.base}
    if c.kind != "code" or not folder:
        return out
    try:
        out["changes"] = await asyncio.to_thread(work.changes, folder, c.base) if c.base else []
    except work.Trouble as e:
        out["why"] = str(e)
    try:
        out["git"] = await asyncio.to_thread(work.repo, folder)
    except work.Trouble as e:
        out["gitWhy"] = str(e)
    return out


@app.get("/api/chats/{cid}/work/diff")
async def work_diff(cid: str, path: str):
    c, folder = work_chat(cid)
    return {"diff": await work_do(work.diff, folder, path, c.base)}


@app.post("/api/chats/{cid}/work/{act}")
async def work_act(cid: str, act: str, req: Request):
    """undo: {index} 그 질문을 보내기 전으로 · {path} 그 파일만 처음으로 · {sha} 되돌리기 취소.  preview: 무엇이 바뀔지만.  init · commit · push"""
    need_json(req)
    rise_screen(req)
    body = await req.json()
    c, folder = work_chat(cid)
    if act in ("undo", "commit", "push", "init") and c.running:
        raise HTTPException(409, "답하는 중")
    if act in ("undo", "preview"):
        only = str(body.get("path") or "") or None
        sha = c.base if only else str(body.get("sha") or "")
        if isinstance(body.get("index"), int) and 0 <= body["index"] < len(c.messages):
            sha = c.messages[body["index"]].get("snap") or ""
        if act == "preview":
            return {"files": await work_do(work.ahead, folder, sha)}
        r = await work_do(work.restore, folder, sha, only)
        if r["files"]:   # 다음 차례의 두뇌가 자기가 고친 것이 사라진 줄 알게
            c.messages.append({"role": "note", "content": "파일을 되돌림: " + ", ".join(r["files"][:20]) + (" …" if len(r["files"]) > 20 else "")})
            c.session = ""
            if c.at:   # 멈춰 있던 코딩 루프: 이어서 할 때 멤버들이 알게
                c.at["log"].append(["The app", "While the loop was stopped, the user put these files back to an earlier state: " + ", ".join(r["files"][:60])])
            c.save()
        return r
    if act == "init":
        await work_do(work.init, folder)
    elif act == "commit":
        return {"commit": await work_do(work.commit, folder, str(body.get("message") or ""), str(body.get("name") or ""), str(body.get("email") or ""))}
    elif act == "push":
        await work_do(work.push, folder)
    else:
        raise HTTPException(404)
    return {"ok": True}


@app.get("/api/search")
def chat_search(q: str = ""):
    return chats.search(q.strip()) if q.strip() else []


@app.post("/api/upload")
async def upload(req: Request, chat: str = "", name: str = "file"):
    """첨부: RISE/data/uploads/<대화>/<이름> 에 저장하고 경로를 돌려줌 (Opus가 그 경로를 읽음)."""
    if req.headers.get("x-rise") != "1":  # RISE 화면에서만 (다른 사이트는 이 헤더를 못 붙임)
        raise HTTPException(403, f"{plugins.BRAND} 화면에서만 올릴 수 있음")
    data = await req.body()
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(413, "50MB까지 올릴 수 있음")
    safe = re.sub(r"[^\w가-힣 .()-]", "_", Path(name).name)[:120] or "file"
    folder = chats.DATA.parent / "uploads" / (chat if chats.ID.match(chat) else "etc")
    folder.mkdir(parents=True, exist_ok=True)
    f = folder / safe
    stem, n = f.stem, 1
    while f.exists():
        f, n = folder / f"{stem} ({n}){f.suffix}", n + 1
    f.write_bytes(data)
    return {"path": winos.shown(f), "name": f.name, "size": len(data)}


@app.get("/api/files/{cid}/{name}")
def upload_file(cid: str, name: str):
    """첨부한 파일 보기 (사진 미리보기 등). data/uploads 안에서만."""
    f = chats.DATA.parent / "uploads" / cid / Path(name).name
    if not (chats.ID.match(cid) or cid == "etc") or not f.is_file():
        raise HTTPException(404, "파일이 없음")
    # HTML·SVG·XML은 글자와 그림만 보이게 (스크립트가 두뇌 주소에서 돌지 않음). 다른 파일을 HTML로 잘못 읽지도 않게
    return FileResponse(f, headers=NOSNIFF | ({"Content-Security-Policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'"} if scripted(f) else {}))


# ---------- 프로젝트: 이름 · 지침 · 참고 파일 · 대화 (projects.py). 대화 목록은 chats.CHATS 에서 ----------
def project_or_404(pid):
    try:
        return projects.get(pid)
    except (KeyError, ValueError):
        raise HTTPException(404, "프로젝트를 찾을 수 없음")


@app.get("/api/projects")
def project_list():
    return [{**p, "chats": sum(c.project == p["id"] and bool(c.messages) for c in chats.CHATS.values())} for p in projects.listing()]


@app.post("/api/projects")
async def project_create(req: Request):
    need_json(req)
    body = await req.json()
    folder = project_folder(body.get("folder"), req)
    for p in projects.listing():   # 같은 폴더를 또 고르면 그 프로젝트
        if folder and p["folder"] == folder:
            return project_get(p["id"])
    name = str(body.get("name") or "").strip()[:80] or (Path(folder).name if folder else "") or "프로젝트"
    pid = projects.create(name, str(body.get("instructions") or "")[:20000], folder)
    return project_get(pid)


def project_folder(v, req):
    """프로젝트 폴더: 내 폴더 안의 있는 폴더만 (빈 값 = 폴더 없음)."""
    if not v:
        return ""
    p = fs_path(str(v), req)
    if p.exists() and not p.is_dir():
        raise HTTPException(400, "폴더가 아님")
    # 방금 Finder·파일 탐색기에서 새로 만든 홈 맨 위 폴더는 아직 두뇌에 연결 전이라 안 보임: 앱이 곧 연결함 (remount)
    if not p.exists() and (p == agent.HOME or any(x.startswith(".") or x in ("Library", "AppData") for x in p.relative_to(agent.HOME).parts)):
        raise HTTPException(400, "폴더가 아님")
    return winos.shown(p)


@app.get("/api/projects/{pid}")
def project_get(pid: str):
    d = project_or_404(pid)
    mine = [c for c in chats.CHATS.values() if c.project == pid and c.messages]
    return {**d, "writable": not d.get("folder") or os.access(d["folder"], os.W_OK), "chats": [c.summary() for c in sorted(mine, key=lambda c: -c.updated)]}


@app.patch("/api/projects/{pid}")
async def project_patch(pid: str, req: Request):
    need_json(req)
    body = await req.json()
    project_or_404(pid)
    projects.update(pid, name=(str(body.get("name") or "").strip()[:80] or None) if "name" in body else None,
                    instructions=str(body.get("instructions") or "")[:20000] if "instructions" in body else None,
                    folder=project_folder(body.get("folder"), req) if "folder" in body else None)
    return project_get(pid)


@app.delete("/api/projects/{pid}")
def project_delete(pid: str):
    project_or_404(pid)
    for c in chats.CHATS.values():  # 대화는 지우지 않고 프로젝트에서만 뺌
        if c.project == pid:
            c.project = ""
            if c.messages:
                c.save()
    projects.remove(pid)
    chats.notify("chats")
    return {"ok": True}


@app.post("/api/projects/{pid}/files")
async def project_file_add(pid: str, req: Request, name: str = "file"):
    if req.headers.get("x-rise") != "1":  # RISE 화면에서만
        raise HTTPException(403, f"{plugins.BRAND} 화면에서만 올릴 수 있음")
    project_or_404(pid)
    data = await req.body()
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(413, "50MB까지 올릴 수 있음")
    return projects.add_file(pid, name, data)


@app.get("/api/projects/{pid}/files/{name}")
def project_file_get(pid: str, name: str):
    """내려받기 전용: 항상 첨부(attachment)로 줘서 브라우저가 올린 HTML을 실행하지 않음."""
    try:
        f = projects.file_path(pid, name)
    except KeyError:
        raise HTTPException(404, "파일이 없음")
    return FileResponse(f, filename=f.name, content_disposition_type="attachment")


@app.delete("/api/projects/{pid}/files/{name}")
def project_file_remove(pid: str, name: str):
    try:
        projects.remove_file(pid, name)
    except KeyError:
        raise HTTPException(404, "파일이 없음")
    return {"ok": True}


# ---------- Files 패널: 내 폴더 둘러보기·찾기·미리보기 (RISE 화면에서만) ----------
# 맨 위 = 홈 폴더. 두뇌에 연결된 것만 보임: 바탕화면은 늘, 나머지는 mounts.sh 가 연결한 폴더·파일 (숨김·Library 제외)
FS_ROOTS = [agent.HOME if agent.HOME.is_dir() else agent.DESKTOP]
if winos.WIN:   # OneDrive·다른 드라이브로 옮긴 바탕화면과 기억 폴더가 홈 밖에 있을 때도 봄
    FS_ROOTS = [r.resolve() for r in FS_ROOTS]
    FS_ROOTS += [d.resolve() for d in (agent.DESKTOP, agent.VAULT, agent.SHARE) if not any(d.resolve().is_relative_to(r) for r in FS_ROOTS)]
FS_SKIP = {"node_modules", ".git", ".venv", "__pycache__", "Library", ".Trash", "AppData"}
FS_DOC = {".docx", ".xlsx", ".xls", ".pptx", ".doc", ".ppt", ".rtf", ".epub", ".ipynb", ".msg", ".eml", ".zip", ".html", ".htm"}  # markitdown이 글로 바꿔 주는 것
NFC = lambda t: unicodedata.normalize("NFC", t)  # macOS는 한글 파일 이름을 풀어서(NFD) 저장함


def fs_path(path: str, req: Request, page=True) -> Path:
    """화면이 보낸 경로 확인: 내 폴더 안이어야 하고, 다른 사이트가 부른 것이면 거절."""
    if req.headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none") or (page and req.headers.get("x-rise") != "1"):
        raise HTTPException(403, f"{plugins.BRAND} 화면에서만 볼 수 있음")
    p = Path(path).resolve()
    if not any(p == r or r in p.parents for r in FS_ROOTS) or agent.RULES.secret(p):  # 로그인 정보가 있는 곳은 안 줌
        raise HTTPException(404, "내 폴더 밖")
    return p


def fs_item(p: Path):
    try:
        st, d = p.stat(), p.is_dir()
    except OSError:
        return None
    return {"name": NFC(p.name), "path": winos.shown(p), "dir": d, "size": None if d else st.st_size, "mtime": st.st_mtime}


# ---------- 에이전트 컴퓨터 (오른쪽 Computer 패널): 따로 도는 Linux 데스크톱. 화면은 noVNC, 조작은 agent.py의 computer 도구 ----------
@app.get("/api/vm")
def vm_info(req: Request):
    if req.headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none") or req.headers.get("x-rise") != "1":
        raise HTTPException(403)  # 화면 주소에 비밀번호가 들어가므로 RISE 화면에만 줌
    # 화면 보기는 이 서버를 거침 (/novnc/ 화면 + /api/vm/ws/<대상> 연결): 이 컴퓨터에 따로 여는 포트가 없음. 비밀번호는 # 뒤라 서버 기록에 안 남음
    view = lambda target, pw: f"/novnc/vnc.html?v=5&autoconnect=1&resize=scale&reconnect=1&path=api/vm/ws/{target}#password={urllib.parse.quote(pw)}"
    m = macvm.conf()  # Mac 가상 머신 (Mac 전용, 선택): 켜져 있을 때만 available
    def linux_on():   # 에이전트 컴퓨터(Linux)가 켜져 있나: 조작 서버와 화면(VNC)이 둘 다 받을 때 (꺼 두면 컨테이너가 멈춰 있음)
        host = urlparse(agent.VM_URL).hostname
        try:
            for port in (urlparse(agent.VM_URL).port or 7000, 5900):
                socket.create_connection((host, port), 0.5).close()
            return True
        except OSError:
            return False
    # Docker 없는 판: Linux 컴퓨터는 없고(linux false), Apple 칩 Mac에서는 Mac 가상 머신만 켤 수 있음
    mac_only = agent.NATIVE and sys.platform == "darwin" and platform.machine() == "arm64"
    out = {"available": bool(agent.VM_URL) or mac_only, "linux": bool(agent.VM_URL), "on": bool(agent.VM_URL) and linux_on(), "user": agent.VM_USER["on"],
           "mac": {"available": bool(m) and macvm.up(), "view": view("mac", m.get("pw", "")) if m else ""}}
    if agent.VM_URL:
        out["view"] = view("linux", agent.vm_key("vnc_pw"))
    return out


NOVNC = Path(__file__).parent / "novnc"  # 화면 보기 프로그램 noVNC 1.3.0 (MPL-2.0 등: novnc/COPYRIGHT). 고친 곳: app/ui.js 한 줄 + app/rise-hangul.js(한글 조합)


@app.get("/novnc/{name:path}")
def novnc_file(name: str):
    f = (NOVNC / name).resolve()
    if NOVNC.resolve() not in f.parents or not f.is_file():
        raise HTTPException(404)
    return FileResponse(f, headers={"Cache-Control": "no-cache"})  # 고친 noVNC 파일이 바로 반영되게


@app.websocket("/api/vm/ws/{target}")
async def vm_ws(ws: WebSocket, target: str):
    """화면 보기(noVNC)와 컴퓨터의 VNC를 이어 줌. target: linux(에이전트 컴퓨터) | mac(Mac 가상 머신)."""
    if urlparse(ws.headers.get("origin", "")).hostname not in ("127.0.0.1", "localhost"):
        await ws.close(code=1008)  # 다른 웹사이트가 이 화면에 붙지 못하게
        return
    m = macvm.conf()
    addr = (macvm.HOST, m.get("port")) if target == "mac" and m else (urlparse(agent.VM_URL).hostname, 5900) if target == "linux" and agent.VM_URL else None
    try:
        if not addr:
            raise OSError("no such computer")
        reader, writer = await asyncio.wait_for(asyncio.open_connection(*addr), 5)
    except (OSError, asyncio.TimeoutError):
        await ws.close(code=1011)
        return
    await ws.accept(subprotocol="binary" if "binary" in ws.scope.get("subprotocols", []) else None)

    async def to_vnc():
        try:
            while True:
                writer.write(await ws.receive_bytes())
                await writer.drain()
        except Exception:
            pass

    async def to_page():
        try:
            while data := await reader.read(65536):
                await ws.send_bytes(data)
        except Exception:
            pass

    tasks = [asyncio.create_task(to_vnc()), asyncio.create_task(to_page())]
    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for t in tasks:
        t.cancel()
    writer.close()
    try:
        await ws.close()
    except Exception:
        pass


@app.post("/api/vm/seat")
async def vm_seat(req: Request):
    """명령으로 화면을 조작하는 쪽(vmrun.py rise-computer)이 그 컴퓨터 자리를 잡음: 다른 대화가 쓰는 중이면 끝날 때까지 기다림."""
    need_json(req)
    body = await req.json()
    target = "mac" if body.get("target") == "mac" else "linux"
    return {"waited": await seat.take(target, str(body.get("chat") or "cli"))}


@app.post("/api/vm/cookies")
async def vm_cookies(req: Request):
    """사용자가 고른 사이트의 로그인 쿠키를 에이전트 컴퓨터의 브라우저에 넣음 (Mac 앱이 사용자의 Chrome에서 풀어 보냄).
    한 개씩 agent-browser cookies set 으로 (사이트·경로·만료를 그대로). 쿠키 값은 기록에 남기지 않음."""
    need_json(req)
    body = await req.json()
    if not agent.VM_URL:
        raise HTTPException(400, "에이전트 컴퓨터 없음")
    lines, n = [], 0
    for c in (body.get("cookies") or [])[:3000]:
        name, value, domain = str(c.get("name") or ""), str(c.get("value") or ""), str(c.get("domain") or "")
        if not name or not domain or any(ch in name + domain for ch in "\n\r\0"):
            continue
        args = ["agent-browser", "cookies", "set", name, value, "--domain", domain, "--path", str(c.get("path") or "/")]
        if c.get("secure"):
            args.append("--secure")
        if c.get("httpOnly"):
            args.append("--http-only")
        if c.get("sameSite") in ("Strict", "Lax", "None"):
            args += ["--same-site", c["sameSite"]]
        if float(c.get("expires") or 0) > time.time():
            args += ["--expires", str(int(float(c["expires"])))]
        lines.append(shlex.join(args) + " >/dev/null 2>&1 && n=$((n+1))")
        n += 1
    if not lines:
        return {"ok": 0}
    script = "n=0\n" + "\n".join(lines) + "\necho $n"
    r = await asyncio.to_thread(plugins.vm_call, "/run", {"cmd": script, "timeout": 600}, 620)
    try:
        ok = int((r.get("out") or "0").strip().splitlines()[-1])
    except (ValueError, IndexError):
        ok = 0
    return {"ok": ok, "sent": n}


@app.post("/api/vm/help")
async def vm_help(req: Request):
    """GPT·Gemini의 hand_to_user: 대화에 '직접 처리' 표시를 띄워 패널을 넘겨받기로 열고, 사용자가 돌려줄 때까지(최대 10분) 기다림."""
    need_json(req)
    body = await req.json()
    chat = chats.CHATS.get(str(body.get("chat") or ""))
    if not chat:
        return {"back": False}
    fut = asyncio.get_running_loop().create_future()
    agent.VM_BACK.append(fut)
    chat.publish({"type": "vmhelp", "v": str(body.get("reason") or "")[:200], "target": "mac" if body.get("target") == "mac" else "linux"})
    try:
        await asyncio.wait_for(fut, 600)
        return {"back": True}
    except asyncio.TimeoutError:
        return {"back": False}


@app.post("/api/vm/ask")
async def vm_ask(req: Request):
    """GPT·Gemini의 computer 도구(mcp_computer.py)가 화면을 조작하기 전 사용자 승인을 받음: Claude의 computer 도구와 같은 승인 카드.
    전체 허용 대화는 묻지 않음."""
    need_json(req)
    body = await req.json()
    return await ask_card(str(body.get("chat") or ""), agent.VM_TOOL, body.get("input") or {})


async def ask_card(cid, tool, inp, must=False):
    """GPT·Gemini 도구(mcp_computer.py)를 쓰기 전 승인 카드: Claude의 승인과 같은 카드를 이 대화에 띄우고 답을 기다림.
    전체 허용 대화는 묻지 않음 (must: 그래도 물음). 대화가 없으면(물어볼 곳이 없음) 거절."""
    chat = chats.CHATS.get(cid)
    if not chat or cid in agent.FULL and not must:
        return {"ok": bool(chat), "answer": "deny"}
    rid = uuid.uuid4().hex
    agent.PENDING[rid] = asyncio.get_running_loop().create_future()
    chat.publish({"type": "approve", "id": rid, "tool": tool, "input": inp, "always": not must})
    try:
        answer = await asyncio.wait_for(agent.PENDING[rid], 600)
    except asyncio.TimeoutError:
        answer = "timeout"
    except asyncio.CancelledError:   # 기다리던 쪽이 그만둠: 누를 수 없는 카드가 남지 않게
        chat.publish({"type": "decided", "id": rid, "v": "stopped"})
        raise
    finally:
        agent.PENDING.pop(rid, None)
    chat.publish({"type": "decided", "id": rid, "v": answer})
    if answer == "always":
        agent.FULL.add(cid)
    return {"ok": answer in ("allow", "always"), "answer": answer}


SPOKEN = {}   # 글로 답하는 카드 id → 답한 글


async def ask_words(cid, question, cut=False):
    """막대에서 맡긴 일의 도중에 NOCA가 묻는 것: 글로 답하는 카드를 그 대화와 막대에 띄움. 답한 글, 그만두면 None. 답을 재촉하지 않음 (한 시간이 지나면 noca.keep 이 일을 접음)."""
    chat, rid = chats.CHATS[cid], uuid.uuid4().hex
    agent.PENDING[rid], SPOKEN[rid] = asyncio.get_running_loop().create_future(), ""
    chat.publish({"type": "approve", "id": rid, "tool": agent.NOCA_TOOL, "input": {"ask": question, "cut": cut}, "always": False})
    try:
        answer = await agent.PENDING[rid]
        chat.publish({"type": "decided", "id": rid, "v": answer})
        return SPOKEN[rid] if answer != "deny" else None
    except asyncio.CancelledError:
        chat.publish({"type": "decided", "id": rid, "v": "stopped"})
        raise
    finally:
        agent.PENDING.pop(rid, None), SPOKEN.pop(rid, None)


def tool_text(text, error=True):
    return {"content": [{"type": "text", "text": text}], "isError": error}


REFUSED = {"deny": "the user declined this action; do not retry it, ask them what to do",
           "timeout": "no approval for this action (no answer in 10 minutes)"}


# ---------- GPT·Gemini에게 연결된 플러그인 (Claude는 플러그인 MCP 서버를 직접 받음) ----------
@app.get("/api/plugins/mcp-tools")
async def plugin_mcp_tools():
    """연결된 원격 MCP 플러그인(Notion 등)의 도구: mcp_computer.py가 GPT·Gemini에게 대신 보여 줌."""
    return {"tools": await asyncio.to_thread(plugins.proxy_tools)}


@app.post("/api/chats/{cid}/direct")
async def chat_direct_call(cid: str, req: Request):
    """GPT·Gemini의 google·slack 도구: Claude와 같은 규칙 (Google GET·Slack 읽기는 바로, 그 밖은 승인 카드 뒤)."""
    need_json(req)
    b = await req.json()
    name, a = str(b.get("tool") or ""), b.get("arguments") or {}
    if name == "google":
        read = str(a.get("method", "GET")).upper() == "GET"
    elif name == "slack" and plugins.SLACK_DIRECT:
        read = plugins.slack_read(str(a.get("method", "")))
    else:
        return tool_text(f"unknown tool {name}")
    if not read:
        r = await ask_card(cid, f"mcp__mac__{name}", a)
        if not r.get("ok"):
            return tool_text(REFUSED.get(r.get("answer"), "this action needs the user's approval, which this chat cannot ask for"))
    try:
        if name == "google":
            out = await asyncio.to_thread(plugins.google_call, str(a.get("account") or ""), str(a.get("method") or "GET"), str(a.get("url") or ""), a.get("params"), a.get("body"))
        else:
            out = await asyncio.to_thread(plugins.slack_call, str(a.get("method") or ""), a.get("params"), str(a.get("account") or ""))
    except Exception as e:
        return tool_text(f"실패: {e}")
    return tool_text(out, False)


@app.post("/api/chats/{cid}/plugin-call")
async def chat_plugin_call(cid: str, req: Request):
    """GPT·Gemini가 플러그인 도구를 부름. 읽기 도구는 바로, 바꾸는 도구(게시·승인·삭제 등)는 Claude처럼 승인 카드 뒤에."""
    need_json(req)
    b = await req.json()
    pid, name, args = str(b.get("plugin") or ""), str(b.get("tool") or ""), b.get("arguments") or {}
    if pid not in plugins.BY_ID:
        return tool_text(f"unknown plugin {pid}")
    full = f"mcp__{pid}__{name}"
    if not await asyncio.to_thread(plugins.read_only, full):
        r = await ask_card(cid, full, args)
        if not r.get("ok"):
            return tool_text(REFUSED.get(r.get("answer"), "this action needs the user's approval, which this chat cannot ask for"))
    try:
        return await asyncio.to_thread(plugins.call_tool, pid, name, args)
    except Exception as e:
        return tool_text(f"failed: {e}")


@app.post("/api/chats/{cid}/plugin-file")
async def chat_plugin_file(cid: str, req: Request):
    """GPT·Gemini의 plugin_file: 플러그인 결과물(콘텐츠·슬라이드 주소)을 그 플러그인 로그인으로 받아 Share 폴더에 둠."""
    need_json(req)
    b = await req.json()
    try:
        path, kind, size = await asyncio.to_thread(plugins.download, str(b.get("plugin") or ""), str(b.get("url") or ""), agent.SHARE)
    except Exception as e:
        return tool_text(f"failed: {e}")
    return tool_text(f"saved {path} ({kind}, {size // 1024} KB). Show it with ![caption]({path})", False)


@app.post("/api/chats/{cid}/plugin-upload")
async def chat_plugin_upload(cid: str, req: Request):
    """GPT·Gemini의 plugin_upload: 이 컴퓨터의 파일을 플러그인에 올림 (Claude처럼 승인 뒤, 비밀 파일은 보내지 않음)."""
    need_json(req)
    b = await req.json()
    path = str(b.get("path") or "")
    if agent.RULES.secret(path, "/"):
        return tool_text("failed: this file cannot be sent")
    r = await ask_card(cid, "mcp__mac__plugin_upload", b)
    if not r.get("ok"):
        return tool_text(REFUSED.get(r.get("answer"), "this action needs the user's approval, which this chat cannot ask for"))
    try:
        return tool_text(await asyncio.to_thread(plugins.upload, str(b.get("plugin") or ""), path, str(b.get("title") or "")), False)
    except Exception as e:
        return tool_text(f"failed: {e}")


@app.post("/api/vm/mac/first-run")
async def vm_mac_first_run():
    """새로 설치한 Mac 가상 머신의 첫 설정 화면을 넘김 (macvm/start.sh 가 처음 한 번). 정해 둔 순서로 눌러 보고,
    화면이 늦게 떠서 어긋나면 에이전트가 화면을 보며 끝까지 넘김 (Mac 화면 조작만 허용)."""
    if await asyncio.to_thread(macvm.first_run):
        return {"ok": True}
    q = ("A brand-new macOS virtual machine is showing its first-login setup screens. Using only the computer tool with target=mac, "
         "get to the normal desktop (Finder menu bar). Take a screenshot first and after every click. Choices: never sign in "
         "(Other Sign-In Options > Sign in Later in Settings > Skip); if an info sheet is open, close it with OK; Age Range: Adult; "
         "leave both analytics boxes unchecked and Continue; FileVault: Not Now, then Continue; any update question: Continue; "
         "Get Started. Do nothing else and do not open any app. Reply 'done' when the desktop shows.")
    try:
        async with asyncio.timeout(600):
            async for e in agent.run([{"role": "user", "content": q}], None, "mac-setup", False, log=False):
                if e.get("type") == "approve":
                    ok = e.get("tool") == agent.VM_TOOL and (e.get("input") or {}).get("target") == "mac"
                    agent.PENDING[e["id"]].set_result("allow" if ok else "deny")
    except Exception:
        pass
    return {"ok": not await asyncio.to_thread(macvm.setup_card)}


@app.post("/api/vm/mac")
async def vm_mac(req: Request):
    """Mac 가상 머신을 띄운 쪽(Mac 앱·macvm/start.sh)이 포트와 화면 비밀번호를 알려 줌. {"off": true} 면 잊음."""
    need_json(req)
    body = await req.json()
    if body.get("off"):
        macvm.forget()
    else:
        macvm.register(int(body["port"]), str(body["password"]))
    return {"mac": macvm.up()}


@app.post("/api/vm/control")
async def vm_control(req: Request):
    """넘겨받기: 켜면 사용자가 마우스·키보드를 잡고 에이전트의 조작은 멈춤."""
    need_json(req)
    agent.VM_USER["on"] = bool((await req.json()).get("user"))
    if not agent.VM_USER["on"]:   # 돌려받음: 사용자에게 맡기고 기다리던 에이전트를 깨움
        for f in agent.VM_BACK:
            if not f.done():
                f.set_result(True)
        agent.VM_BACK.clear()
    return {"user": agent.VM_USER["on"]}


# ---------- NOCA (noca/): 이 Mac을 직접 조작하는 에이전트. 플러그인 카드에서 켜고, 채팅의 비서가 일을 맡김 ----------
def noca_models():
    """(계획·검사, 실행). 계획은 이 계정의 추천 모델, 화면 조작은 걸음이 많아 가장 새 Sonnet (없으면 추천 모델)."""
    sonnet = [m["model"] for m in chats.LISTS["claude"] if "-sonnet-" in m["model"]]
    best = agent.BEST["main"]
    return best, max(sonnet, key=lambda i: [int(x) for x in re.findall(r"(?<=-)\d{1,2}(?=-|$)", i)], default=best)


async def noca_view():
    return {**noca.view(), "claude": "claude" in chats.connected()}   # NOCA는 Claude 구독으로 생각함


@app.get("/api/noca")
async def noca_state():
    return await noca_view()


@app.get("/api/noca/tool")
def noca_tool():
    """GPT·Gemini에게 보여 줄 도구 설명 (mcp_computer.py)."""
    return {"description": agent.NOCA_DESC, "inputSchema": agent.NOCA_SCHEMA}


@app.post("/api/noca/work")
async def noca_work(req: Request):
    """GPT·Gemini가 맡기는 일 (mcp_computer.py). Claude의 noca 도구와 같음. 그 차례가 끝나면(멈춤·시간 초과) 이 일도 끝남 (noca.leave)."""
    need_json(req)
    body = await req.json()
    cid, a = str(body.get("chat") or ""), {k: str(body.get(k) or "") for k in ("text", "task", "reply")}
    chat = chats.CHATS.get(cid)
    if not chat:
        raise HTTPException(404)
    t = asyncio.create_task(noca.work(cid, **a, on=chat.publish, limit=780))   # Codex는 15분까지 기다림
    noca.JOBS.setdefault(cid, set()).add(t)
    try:
        return await t
    except asyncio.CancelledError:
        if not t.cancelled():
            raise
        return {"text": "stopped", "error": True}
    finally:
        noca.JOBS[cid].discard(t)


NOCA_BAR = [""]   # 막대가 마지막으로 맡긴 대화


def bar_job():
    """막대가 맡겨 지금 도는 대화의 id. 맡기자마자 (NOCA가 일을 적기 전)와 막대를 새로 열었을 때도 알게."""
    c = chats.CHATS.get(NOCA_BAR[0])
    return c.id if c and c.running else ""


@app.get("/api/noca/bar")
async def noca_bar(chat: str = ""):
    """막대(프로필 옆 단추로 여는 작은 창)에 보일 것. 하는 일이 있으면 어느 대화가 맡겼든 그것, 없으면 막대가 맡긴 대화(chat)의 마지막 일."""
    c = chats.CHATS.get(noca.ACTIVE.get("chat") or bar_job() or chat)
    out = {**await noca_view(), "chat": c.id if c else "", "running": bool(c and c.running), "text": "", "steps": [], "ask": None, "wait": False, "answer": "", "failed": "", "stopped": False}
    if not c or not c.messages:
        return out
    out["text"] = next((m["content"] for m in reversed(c.messages) if m["role"] == "user"), "")
    last = c.messages[-1]
    if c.running:
        st = chats.Steps()
        for e in c.events:
            st.add(e)
        tools, done = st.tools, {e["id"] for e in c.events if e["type"] == "decided"}
        ended = {e["id"] for e in c.events if e["type"] == "tool_result"}
        out["ask"] = next(({"id": e["id"], **(e.get("input") or {})} for e in c.events if e["type"] == "approve" and e["tool"] == agent.NOCA_TOOL and e["id"] not in done), None)
        out["wait"] = bool(c.events) and c.events[-1]["type"] == "wait"   # 다른 대화의 일이 끝나기를 기다림
    else:
        tools, ended = last.get("tools") or [], None
        if last["role"] == "assistant":
            out.update(answer="" if last.get("cut") else last["content"], failed=last.get("error") or "", stopped=last.get("cut") in ("stopped", "closed"))
        else:   # 아무것도 하기 전에 멈춤: 답도 끊긴 말도 남지 않음
            out["stopped"] = True
    out["steps"] = [{"id": t["id"], "label": str(json.loads(t["args"]).get("query") or ""), "done": ended is None or t["id"] in ended, "bad": bool(t.get("err")), "ask": t["name"] == "noca_ask", "out": t["out"] if t["name"] == "noca_ask" else ""}
                    for t in tools if t["name"] in ("noca_step", "noca_ask")]
    return out


@app.post("/api/noca/ask")
async def noca_ask(req: Request):
    """막대에서 사용자가 직접 맡김: 방금 쓴 글이 곧 허락이라 카드를 띄우지 않음. chat: 이어서 맡기는 대화 (없으면 새 대화)."""
    rise_screen(req)
    need_json(req)
    by_person(req)
    body = await req.json()
    text, c = str(body.get("text") or "").strip(), chats.CHATS.get(str(body.get("chat") or ""))
    if not text:
        raise HTTPException(400, "빈 메시지")
    if not noca.usable():
        raise HTTPException(409, "NOCA를 쓸 준비가 안 됐어요. 플러그인에서 확인해 주세요")
    if "claude" not in chats.connected():
        raise HTTPException(409, "Claude 연결이 필요해요")
    if noca.ACTIVE or bar_job() or c and c.running or noca.NOW["state"] in ("installing", "removing"):
        raise HTTPException(409, "NOCA가 다른 일을 하는 중이에요")
    c = c or chats.get(str(uuid.uuid4()), create=True)
    NOCA_BAR[0] = c.id
    chats.start(c, text, False, by=chats.noca_turn)
    return await noca_bar(c.id)


@app.post("/api/noca/{act}")
async def noca_do(act: str, req: Request):
    """install · cancel · remove · start · stop · check(macOS의 허락을 다시 봄) · halt(지금 하는 일만 멈춤). 오래 걸리는 것은 시작만 하고 바로 돌아옴 (진행은 GET /api/noca)."""
    rise_screen(req)
    if not noca.OK or act not in ("install", "cancel", "remove", "start", "stop", "check", "halt"):
        raise HTTPException(404)
    if act == "install":
        if "claude" not in chats.connected():
            raise HTTPException(409, "Claude 연결이 필요해요")
        noca.install()
    elif act == "cancel":
        await noca.cancel()
    elif act == "halt":   # 손은 바로 거두고, 나머지 뒷정리는 뒤에서
        NOCA_JOBS[:] = [t for t in NOCA_JOBS if not t.done()] + [asyncio.create_task(noca.halt())]
        await asyncio.sleep(0.05)
    else:
        if act in ("remove", "stop"):
            await noca.halt()

        async def go():
            with contextlib.suppress(noca.Problem):   # 까닭은 상태의 error 에 남음
                await {"remove": noca.remove, "start": noca.up, "stop": noca.down, "check": noca.check}[act]()
        NOCA_JOBS.append(asyncio.create_task(go()))
        await asyncio.sleep(0.05)   # 상태가 바뀐 모습으로 답하게
        NOCA_JOBS[:] = [t for t in NOCA_JOBS if not t.done()]
    return await noca_view()


# ---------- 영어 수다 (talk/): PersonaPlex. 설정 › 음성에서 받고 시작 ----------
@app.get("/api/talk")
def talk_state():
    return talk.view()


@app.post("/api/talk/{act}")
async def talk_do(act: str, req: Request):
    rise_screen(req)
    if not talk.OK or act not in ("install", "cancel", "remove"):
        raise HTTPException(404)
    if act == "install":
        talk.install()
    else:
        await getattr(talk, act)()
    return talk.view()


@app.websocket("/api/talk/ws")
async def talk_ws(ws: WebSocket, voice: str = "", style: str = ""):
    if urlparse(ws.headers.get("origin", "")).netloc != ws.headers.get("host", "") or not talk.OK:
        await ws.close(code=1008)   # 이 화면만: 다른 웹사이트가 마이크 소리를 보내거나 듣지 못하게
        return
    await ws.accept()
    with contextlib.suppress(WebSocketDisconnect, RuntimeError):
        await talk.bridge(ws, voice, style)
        await ws.close()


NOCA_JOBS = []
if noca.OK:
    app.mount("/noca", noca_model.make_app(lambda: noca.key("bridge_key", 24) if noca.ROOT.exists() else uuid.uuid4().hex, str(noca.ROOT), lambda: bool(noca.ACTIVE) or noca.NOW["state"] in ("installing", "starting")))   # NOCA의 모델 요청: 이 설치만의 열쇠가 있어야 하고, 일이 있을 때만 (NOCA의 라우터는 이 Mac의 아무 프로그램이나 받아 줌)


@app.get("/files")  # 오른쪽 Files 패널 (화면 안의 iframe)
def files_page():
    return HTMLResponse((Path(__file__).parent / "files.html").read_text(encoding="utf-8"), headers={"Cache-Control": "no-store"})


@app.get("/api/fs/list")
def fs_list(req: Request, path: str = ""):
    p = fs_path(path or str(FS_ROOTS[0]), req)  # 빈 경로 = 맨 위 (홈 폴더)
    if not p.is_dir():
        raise HTTPException(404, "폴더가 아님")
    items = [x for x in (fs_item(c) for c in p.iterdir() if not c.name.startswith(".") and not winos.hidden(c)) if x]
    items.sort(key=lambda x: (not x["dir"], x["name"].casefold()))
    root = next(r for r in FS_ROOTS if p == r or r in p.parents)
    chain = [root] + [root.joinpath(*p.relative_to(root).parts[:i + 1]) for i in range(len(p.relative_to(root).parts))]
    return {"path": winos.shown(p), "crumbs": [{"name": NFC(c.name), "path": winos.shown(c)} for c in chain[1:]], "items": items[:3000]}  # 맨 위는 화면이 따로 그림


FIND_SEQ = [0]   # 가장 최근 찾기: 글자를 칠 때마다 6초짜리 훑기가 겹겹이 쌓이지 않게, 새 찾기가 오면 앞의 것은 멈춤


@app.get("/api/fs/find")
def fs_find(req: Request, q: str, path: str = ""):
    """이름으로 찾기: 지금 폴더 아래(맨 위에서는 내 폴더 전부). 200개나 6초에서 멈춤 (바탕화면이 크고 Docker 너머라 느림)."""
    bases = [fs_path(path, req)] if path else (fs_path(str(FS_ROOTS[0]), req) and FS_ROOTS)
    key, out, t0, home = NFC(q).casefold(), [], time.time(), str(agent.HOME if winos.WIN else agent.DESKTOP.parent)
    FIND_SEQ[0] += 1
    mine = FIND_SEQ[0]
    for base in bases:
        for dp, dn, fn in os.walk(base):
            dn[:] = [d for d in dn if d not in FS_SKIP and not d.startswith(".")]
            for n in dn + fn:
                if not n.startswith(".") and key in NFC(n).casefold():
                    it = fs_item(Path(dp) / n)
                    if it:
                        out.append(it | {"where": winos.shown(NFC(dp).replace(home, "~", 1))})
            if len(out) >= 200 or time.time() - t0 > 6 or mine != FIND_SEQ[0]:
                return {"items": out[:200]}
    return {"items": out}


# 글로 된 앱(HTML·SVG)은 샌드박스 안에서만 돎: 두뇌 주소의 글·API·다른 틀(iframe)·팝업에 닿지 못함.
# 샌드박스 틀(iframe sandbox="allow-scripts") 안에서 불리는 것만 허용: 맨 창으로 열면 두뇌 주소에서 돌기 때문에 막음 (/api/fs/page 로 엶)
SANDBOX_CSP = "sandbox allow-scripts; connect-src https: blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'"
SCRIPTED = {".html", ".htm", ".xhtml", ".svg", ".xml"}
NOSNIFF = {"X-Content-Type-Options": "nosniff"}


def scripted(p: Path) -> bool:
    """브라우저가 스크립트를 돌릴 수 있는 파일인가 (이름 끝과, 그 이름으로 정해지는 종류 둘 다)."""
    kind = (mimetypes.guess_type(p.name)[0] or "").lower()
    return p.suffix.lower() in SCRIPTED or "html" in kind or kind.endswith(("/xml", "+xml"))


SHARE_AT = "/home/agent/Share/"  # 에이전트 컴퓨터에서 본 Share 폴더 (두뇌의 share 폴더와 같음)


def send_file(p: Path, req: Request):
    """파일 보내기: 그림·영상·소리는 범위 요청(건너뛰기)도 됨 (FileResponse)."""
    if not scripted(p):
        return FileResponse(p, headers=NOSNIFF)
    if req.headers.get("sec-fetch-dest") == "document":  # 맨 창(주소창·새 탭)으로 여는 것은 안 줌
        raise HTTPException(403, "샌드박스 틀 안에서만 열림")
    return FileResponse(p, headers=NOSNIFF | {"Content-Security-Policy": SANDBOX_CSP})


def local_src(path: str) -> str:
    """화면이 부르는 파일 주소: Share 것은 /api/share/raw, 내 폴더 것은 /api/fs/raw."""
    return ("/api/share/raw?path=" if path.startswith(SHARE_AT) else "/api/fs/raw?path=") + urllib.parse.quote(path, safe="")


@app.get("/api/fs/page")
def fs_page(path: str):
    """HTML 앱을 여는 쪽(열기): 샌드박스 틀 하나만 있는 페이지. 파일은 그 틀 안에서만 돎."""
    src = html_escape(local_src(path), quote=True)
    return HTMLResponse(
        f'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<title>RISE</title></head><body style="margin:0;height:100vh;background:#111">'
        f'<iframe src="{src}" sandbox="allow-scripts" allow="fullscreen" style="border:0;width:100%;height:100%;display:block"></iframe>'
        "</body></html>",
        headers={"Content-Security-Policy": "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'"})


@app.get("/api/fs/raw")
def fs_raw(req: Request, path: str):
    p = fs_path(path, req, page=False)  # <img>·<video>·PDF·3D가 직접 부름 (머리말을 못 붙임)
    if not p.is_file():
        raise HTTPException(404, "파일이 없음")
    return send_file(p, req)


@app.get("/api/share/raw")
def share_raw(req: Request, path: str):
    """채팅 답에 넣은 Share 파일 (그림·영상·소리·PDF·HTML 앱·3D). 읽기만. Share 밖, 로그인 정보가 있는 곳은 안 줌.
    '/home/agent/Share/이름' 또는 Share 안의 상대 경로."""
    if req.headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none"):
        raise HTTPException(403, "다른 사이트에서는 안 줌")
    root = agent.SHARE.resolve()
    p = (root / path.removeprefix(SHARE_AT)).resolve()
    if root not in p.parents or agent.RULES.secret(p) or not p.is_file():
        raise HTTPException(404, "파일이 없음")
    return send_file(p, req)


@app.get("/api/fs/text")
def fs_text(req: Request, path: str):
    """미리보기용 글: 문서(Word·Excel·PowerPoint 등)는 markitdown으로, 나머지는 글 파일이면 그대로. 앞 40만 자까지."""
    p = fs_path(path, req)
    if not p.is_file() or p.stat().st_size > 80 * 1024 * 1024:
        return {"kind": "none"}
    if p.suffix.lower() in FS_DOC:
        try:
            r = subprocess.run(winos.argv(["markitdown", str(p)]), stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
        except Exception:
            return {"kind": "none"}
        return {"kind": "md", "text": r.stdout[:400000], "cut": len(r.stdout) > 400000} if r.returncode == 0 and r.stdout.strip() else {"kind": "none"}
    with p.open("rb") as f:
        data = f.read(400001)
    if b"\0" in data[:8000]:  # 글이 아닌 파일
        return {"kind": "none"}
    return {"kind": "text", "text": data[:400000].decode("utf-8", "replace"), "cut": len(data) > 400000}


USAGE_LOCK = asyncio.Lock()


@app.get("/api/usage")
async def usage(refresh: int = 0):
    """Claude 구독 사용량. refresh=1 이고 5분 넘게 지났으면 Haiku에 아주 짧게 물어 새로 받음."""
    async with USAGE_LOCK:
        if refresh and time.time() - agent.USAGE.get("at", 0) > 300:
            try:
                await agent.ask("Reply with: ok", model=agent.BEST["haiku"])
            except Exception:
                pass
    return agent.USAGE


@app.get("/api/skills")
def skills():
    """채팅창 / 메뉴에 보일 RISE 스킬 (RISE/skills/*/SKILL.md)."""
    out = []
    try:
        notes = json.loads((Path(__file__).parent / "skill_notes.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        notes = {}
    for f in sorted(SKILLS.glob("*/SKILL.md")) + sorted((agent.VAULT / ".claude" / "skills").glob("*/SKILL.md")):   # 사용자가 만든 스킬도
        head = f.read_text(encoding="utf-8").split("---")[1] if f.read_text(encoding="utf-8").startswith("---") else ""
        meta = dict(re.findall(r"^(\w+):\s*(.+)$", head, re.M))
        name = meta.get("name", f.parent.name)
        n = notes.get(name, [])   # 이름 옆에 보일 쉬운 한 줄 설명 (skill_notes.json: ko, en, es, pt, ja, zh, it 순서)
        ko, en = (n + ["", ""])[:2]
        out.append({"name": name, "label": meta.get("label", ""), "description": meta.get("description", ""), "ko": ko, "en": en,
                    "notes": dict(zip(("ko", "en", "es", "pt", "ja", "zh", "it"), n))})
    return out


@app.post("/api/chats/{cid}/stop")
async def chat_stop(cid: str):
    c = chat_or_404(cid)
    if c.running:
        c.task.cancel()
    return {"ok": True}


@app.get("/api/chats/{cid}/events")
async def chat_events(cid: str, frm: int = Query(0, alias="from"), mac: int = 0):
    """진행 받기: 이미 지난 진행(from 번째부터)을 먼저 보내고, 이어서 새 진행을 끝(done)까지 보냄.
    화면이 닫혀도 작업은 계속됨."""
    c = chat_or_404(cid)
    sub, backlog, running = chats.Sub(bool(mac)), c.events[max(frm, 0):], c.running
    c.attach(sub)  # 등록과 지난 진행 복사 사이에 await가 없어서 빠지거나 겹치는 진행이 없음

    async def gen():
        try:
            for e in backlog:
                yield json.dumps(e, ensure_ascii=False) + "\n"
            while running:
                e = await sub.q.get()
                yield json.dumps(e, ensure_ascii=False) + "\n"
                if e["type"] == "done":
                    break
        finally:
            c.subs.discard(sub)

    return StreamingResponse(gen(), media_type="application/x-ndjson")


@app.websocket("/api/chats/{cid}/ws")
async def chat_events_ws(ws: WebSocket, cid: str, frm: int = Query(0, alias="from"), mac: int = 0):
    """위 events와 같은 진행을 WebSocket으로. 브라우저는 한 서버에 보통 연결을 6개까지만 열어서, 대화를 여럿 함께 돌리면 진행 연결이
    자리를 다 차지해 보내기·멈추기가 막혔음. WebSocket은 그 6개에 들지 않음."""
    o = ws.headers.get("origin")
    try:
        c = chats.get(cid)
    except KeyError:
        c = None
    if not c or (o and urlparse(o).netloc != ws.headers.get("host", "")):   # 다른 사이트가 여는 것은 거절
        return await ws.close(1008)
    await ws.accept()
    sub, backlog, running = chats.Sub(bool(mac)), c.events[max(frm, 0):], c.running
    c.attach(sub)   # 등록과 지난 진행 복사 사이에 await가 없어서 빠지거나 겹치는 진행이 없음
    gone = asyncio.create_task(ws.receive())   # 화면은 아무것도 보내지 않음: 무엇이든 오면 닫힌 것
    try:
        for e in backlog:
            await ws.send_text(json.dumps(e, ensure_ascii=False))
        while running and not gone.done():
            nxt = asyncio.create_task(sub.q.get())
            await asyncio.wait({nxt, gone}, return_when=asyncio.FIRST_COMPLETED)
            if not nxt.done():
                nxt.cancel()
                break
            e = nxt.result()
            await ws.send_text(json.dumps(e, ensure_ascii=False))
            if e["type"] == "done":
                break
        if not gone.done():
            await ws.close()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        gone.cancel()
        c.subs.discard(sub)


@app.post("/api/approve")
async def approve(req: Request):
    if req.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, "application/json only")
    body = await req.json()
    fut = agent.PENDING.get(str(body.get("id")))
    if body.get("decision") != "deny":
        by_person(req)
    if body.get("decision") not in ("allow", "always", "deny") or not fut or fut.done():
        raise HTTPException(404, "기다리는 승인이 없음")
    if (rid := str(body["id"])) in SPOKEN and body["decision"] != "deny":
        SPOKEN[rid] = str(body.get("text") or "").strip()[:8000]
        if not SPOKEN[rid]:
            raise HTTPException(400, "빈 메시지")
    fut.set_result(body["decision"])
    return {"ok": True}


@app.post("/api/mac-result")
async def mac_result(req: Request):
    """Mac 앱(또는 화면)이 Peekaboo 실행 결과를 돌려주는 곳."""
    if req.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, "application/json only")
    body = await req.json()
    fut = agent.MACS.get(str(body.get("id")))
    if not fut or fut.done():
        raise HTTPException(404, "기다리는 Mac 조작이 없음")
    fut.set_result({"text": str(body.get("text") or "")[:50000], "image": body.get("image") or None,
                    "error": bool(body.get("error"))})
    return {"ok": True}
