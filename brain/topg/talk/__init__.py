"""영어 수다: NVIDIA PersonaPlex와 영어로 말하기. 듣는 동시에 말해서 끼어들 수 있음. 원하는 사람만 받음 (설정 › 음성).

비서(Claude·GPT·Gemini)가 아님: PersonaPlex가 자기 머리로 답함. 영어만 하고, 기억·파일·앱을 쓰지 못하고, 2-4분 전 이야기는 잊음.
말소리와 답은 모두 이 Mac 안에서만 오감. 대화는 저장하지 않음.
모델은 4비트로 줄여 공개된 것 (samttran/personaplex-7b-v1-mlx-q4, NVIDIA Open Model License). 정해 둔 판과 확인값으로만 받음."""
import asyncio, contextlib, json, os, secrets, shutil, socket, subprocess, sys, time, urllib.parse
from pathlib import Path

from topg import fetch as dl, noca

OK = noca.OK   # Docker 없는 판의 Apple 칩 Mac (MLX)
RAM = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30 if OK else 0
NEED = 15.5    # GB. 모델이 약 7GB를 씀
ROOT = Path(os.environ.get("RISE_HOME") or Path.home()) / "talk"
READY = ROOT / "ready.json"
REV = 1
HF = "https://huggingface.co/samttran/personaplex-7b-v1-mlx-q4/resolve/0ecfa74df501193a20e32660b3baf46fd73fb982/"
FILES = [   # (이름, sha256, 크기)
    ("LICENSE-NVIDIA-Open-Model-License.txt", "408bdb73cb840c08e85d59ecc3c13a45abd88ef88096e6e96c96307e2e3c6987", 10596), ("NOTICE", "7a4c9f54ad3ceb61827633015a140043cd28d878ac8d4cc412ee57fe82445c11", 481),
    ("tokenizer_spm_32k_3.model", "78d4336533ddc26f9acf7250d7fb83492152196c6ea4212c841df76933f18d2d", 552778),
    ("voices/NATF0.npz", "c313d6311b751fce2d60a7e59dd4227da5bcc32018917d5e2588214de2978e54", 836644),
    ("voices/NATF1.npz", "b94e9ba4b754f1d2ef8fd9a417b3e136fcd80819bd02eb6c43ec3c0bcc75d4bb", 787492),
    ("voices/NATF2.npz", "a9f34cd087be2a02d48fd9fbf4b4ce77e158621ca65a98e21298368922985415", 836644),
    ("voices/NATF3.npz", "70c8fd730fd9263c01026b19b2c43894285185a8e4cccbcc9802d5d3fb33362a", 836644),
    ("voices/NATM0.npz", "73a5b6c9b10f98c38315d784bc784d77ec340a85588c5693bfc91641eb9ceec9", 820260),
    ("voices/NATM1.npz", "0b3aee752192554374e0bf23f55ac3e9c5173e6a7f75935cb0393c01a0057f99", 836644),
    ("voices/NATM2.npz", "55113aaafc1b65bc6ac3a9cad58cf2851d829860e00ffcf39a1f33f74886b072", 820260),
    ("voices/NATM3.npz", "5e6919330eb8995a5932fcd49d6355494681e7e9ed2a6b176e148eb13bf4bdda", 754724),
    ("tokenizer-e351c8d8-checkpoint125.safetensors", "09b782f0629851a271227fb9d36db65c041790365f11bbe5d3d59369cf863f50", 384644900),
    ("model.q4.safetensors", "8ad8d5f0d6f1d181198e249ccd31931c64859ffa90006a85ade426a1128bb8bf", 5233143505),
]
PY = "https://files.pythonhosted.org/packages/"
WHEELS = [   # 도는 데 쓰는 패키지. 앱에 든 numpy와 판이 달라 따로 둠
    ("e1/54/f82a1fe2a82f105ab97233963a2070b40210cc6e7ffad840fcb70befa1b5/mlx-0.32.5-cp312-cp312-macosx_14_0_arm64.whl", "d3564cd8286642ce93d74f7a303899c15a45705278766a09c34fa155da4489c4", 675709),
    ("82/9f/de0f97f5f59cef6335c5a22ce9f262da0f1743f70e7ab080286f5fb3bdee/mlx_metal-0.32.5-py3-none-macosx_14_0_arm64.whl", "c662c3543b9c5da2cbe121269cdf099d14447a48dac2d4d3e96965df3629c787", 45802982),
    ("3c/65/4baa99f1c53b30adf0acd9a5519078871ddde8d2339dc5a7fde80d9d87da/numpy-2.2.6-cp312-cp312-macosx_14_0_arm64.whl", "894b3a42502226a1cac872f840030665f33326fc3dac8e57c607905773cdcde3", 5084103),
    ("33/2f/95fdb31a555beebefcec42f73b83e9569691566c7a980142d6445fede350/rustymimi-0.4.1-cp312-cp312-macosx_11_0_arm64.whl", "5ad62782de0b7dc1f9b7b4f6dd0cbab6e22861c5671aad259b19cc6c42b3395c", 1231727),
    ("f8/a9/8dbb891f51a80f1f47afa3d5336b165e269c4fa87f47b7fba6fc34a4a6a0/sentencepiece-0.2.3-cp312-cp312-macosx_11_0_arm64.whl", "9b39b16b889c9d3be4f00f1a0a4283ee81ad8af745d48023e5ab18c724019c08", 1426879),
]
SIZE = sum(f[2] for f in FILES) + sum(w[2] for w in WHEELS)
VOICES = [n[7:-4] for n, *_ in FILES if n.startswith("voices/")]
STYLES = {   # PersonaPlex가 배운 말투 그대로 써야 자연스러움 (NVIDIA README의 Prompting Guide). (글, 같은 말을 되풀이하지 않게 누르는 정도)
    "casual": ("You enjoy having a good conversation. Have a fun, casual chat with a close friend. You laugh easily, ask questions back, and keep it short like a real phone call.", 0.6),
    "teacher": ("You are a wise and friendly teacher. Answer questions or provide advice in a clear and engaging way.", 0.0),
}

NOW = {"state": "", "done": 0, "error": ""}   # state: "" · installing · failed · loading · talking · removing
JOB, PROC, STOP = [None], [None], [False]
CHANGED = [lambda: None]
LOCK = asyncio.Lock()


def put(**k):
    was = NOW["state"]
    NOW.update(k)
    if was != NOW["state"]:
        CHANGED[0]()


def installed():
    try:
        return OK and json.loads(READY.read_text()).get("rev") == REV
    except (OSError, ValueError):
        return False


def view():
    """state: off · partial(받다 멈춤) · installing · failed · ready · loading · talking · removing. small: 메모리가 모자란 Mac"""
    s = NOW["state"] or ("ready" if installed() else "partial" if ROOT.exists() else "off")
    return {"supported": OK, "small": RAM < NEED, "state": s, "done": NOW["done"], "size": SIZE, "error": NOW["error"], "installed": installed(), "voices": VOICES, "styles": list(STYLES)}


# ---------- 받기 · 지우기 ----------
def _install():
    need = 3e9   # 남겨 둘 여유 (패키지 풀기 포함)
    for out, size in [(ROOT / "wheels" / w.rsplit("/", 1)[1], n) for w, _, n in WHEELS] + [(ROOT / name, n) for name, _, n in FILES]:
        part = out.with_name(out.name + ".part")
        if out.is_file() and out.stat().st_size == size:
            continue
        have = part.stat().st_size if part.is_file() else 0
        need += size - have if have <= size else size   # 넘치는 .part는 버리고 새로 받음
    if shutil.disk_usage(ROOT.parent).free < need:
        raise RuntimeError(f"Not enough disk space: {need / 1e9:.1f} GB free is needed")
    done, stop = 0, lambda: STOP[0]

    def get(url, out, sha, size):
        nonlocal done
        dl.fetch(url, out, sha, size, on=lambda n: NOW.update(done=done + n), stop=stop)
        done += size
    box = ROOT / "wheels"
    for path, sha, size in WHEELS:
        get(PY + path, box / path.rsplit("/", 1)[1], sha, size)
    site = ROOT / "site"
    if not (site / ".done").exists():
        if site.exists():
            shutil.rmtree(site)
        r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--disable-pip-version-check", "--no-index", "--no-deps", "--no-compile", "--target", str(site), *map(str, box.glob("*.whl"))],
                           stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=300)
        if r.returncode:
            raise RuntimeError(r.stderr.strip()[-300:] or "could not unpack the packages")
        (site / ".done").touch()
    for name, sha, size in FILES:
        get(HF + name, ROOT / name, sha, size)
    shutil.rmtree(box)
    READY.write_text(json.dumps({"rev": REV, "at": time.time()}))


def install():
    if not OK or RAM < NEED or NOW["state"] in ("installing", "removing") or installed():
        return
    STOP[0] = False
    put(state="installing", done=0, error="")

    async def go():
        try:
            await asyncio.to_thread(_install)
            put(state="")
        except dl.Stopped:
            put(state="", done=0)
        except Exception as e:   # 어떤 오류든 끝을 냄: 아니면 '받는 중'에 영영 남음
            put(state="failed", error=str(e) or type(e).__name__)
    JOB[0] = asyncio.create_task(go())


async def cancel():
    """받은 데까지는 남아서 다음에 이어 받음."""
    STOP[0] = True
    if JOB[0] and not JOB[0].done():
        await asyncio.wait([JOB[0]], timeout=30)


async def remove():
    await cancel()
    quit()
    put(state="removing", error="")
    try:
        if ROOT.exists():
            await asyncio.to_thread(shutil.rmtree, ROOT)
        put(state="", done=0)
    except OSError as e:
        put(state="failed", error=str(e))


# ---------- 말하기 ----------
def quit():
    p = PROC[0]
    if p and p["p"].poll() is None:
        p["p"].kill()   # 저장할 것이 없음: 바로 끝내 메모리를 돌려줌
        p["p"].wait()
    PROC[0] = None


async def server():
    """모델을 든 프로그램. 없으면 띄우고 다 읽을 때까지 기다림 (5분 쓰지 않으면 스스로 끝나 메모리를 돌려줌)."""
    async with LOCK:
        p = PROC[0]
        if p and p["p"].poll() is None:
            return p
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        key = secrets.token_hex(16)
        brain = str(Path(__file__).resolve().parents[2])
        old = os.environ.get("PYTHONPATH", "")
        with open(ROOT / "talk.log", "w") as log:
            proc = subprocess.Popen([sys.executable, "-m", "topg.talk.server", "--models", str(ROOT), "--port", str(port)], stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                    env=os.environ | {"PYTHONPATH": os.pathsep.join(x for x in (str(ROOT / "site"), brain, old) if x), "TALK_KEY": key})
        PROC[0] = {"p": proc, "port": port, "key": key}
        for _ in range(480):   # 2분까지 (느린 디스크)
            if proc.poll() is not None:
                break
            with contextlib.suppress(OSError):
                socket.create_connection(("127.0.0.1", port), 0.2).close()
                return PROC[0]
            await asyncio.sleep(0.25)
        quit()
        raise RuntimeError(((ROOT / "talk.log").read_text(errors="replace").strip().splitlines() or ["the voice model did not start"])[-1][:300])


async def bridge(page, voice, style):
    """화면(page: 받아들인 WebSocket)과 모델 사이로 소리를 나름. 화면에는 먼저 0x03+글로 상태나 오류를 알림."""
    from websockets.asyncio.client import connect
    from websockets.exceptions import ConnectionClosed, WebSocketException
    say = lambda **k: page.send_bytes(b"\x03" + json.dumps(k).encode())
    if NOW["state"] in ("loading", "talking"):
        return await say(error="busy")
    if not installed() or NOW["state"]:
        return await say(error="missing")
    put(state="loading", error="")
    try:
        # 읽는 동안 화면은 아무것도 보내지 않음: 받기가 끝났다면 취소하고 나간 것
        load, gone = asyncio.create_task(server()), asyncio.create_task(page.receive_bytes())
        try:
            await asyncio.wait([load, gone], return_when=asyncio.FIRST_COMPLETED)
        finally:
            left = not load.done()
            load.cancel()
            gone.cancel()
            await asyncio.gather(load, gone, return_exceptions=True)
            if left:
                quit()   # 읽던 프로그램을 끝내 메모리를 돌려줌
        if left:
            return
        p = load.result()
        prompt, repeat = STYLES.get(style) or STYLES["casual"]
        q = urllib.parse.urlencode({"voice": voice if voice in VOICES else "NATF2", "prompt": prompt, "repeat": repeat})
        async with connect(f"ws://127.0.0.1:{p['port']}/?{q}", additional_headers={"X-Key": p["key"]}, max_size=2**22, open_timeout=20, proxy=None) as model:
            put(state="talking")

            async def up():
                while True:
                    await model.send(await page.receive_bytes())

            async def down():
                async for m in model:
                    await page.send_bytes(m)
            jobs = [asyncio.create_task(up()), asyncio.create_task(down())]
            try:
                await asyncio.wait(jobs, return_when=asyncio.FIRST_COMPLETED)
            finally:
                for j in jobs:
                    j.cancel()
                await asyncio.gather(*jobs, return_exceptions=True)
            if model.close_code not in (None, 1000, 1001, 1005):
                await say(error=model.close_reason or "the voice model stopped")
    except (RuntimeError, OSError, WebSocketException, ConnectionClosed) as e:
        with contextlib.suppress(Exception):
            await say(error=str(e)[:300])
    finally:
        put(state="")
