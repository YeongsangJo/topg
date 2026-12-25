"""영어 수다의 끊김·느림·실패 (가짜 모델 프로그램, 가짜 MLX·Mimi, 이 Mac 안의 http 서버: 모델을 받거나 돌리지 않고 마이크도 쓰지 않음): cd brain && uv run python tests/test_talk.py"""
import asyncio, collections, hashlib, http.server, importlib, json, os, pathlib, shutil, subprocess, sys, tempfile, threading, time, types

TMP = pathlib.Path(tempfile.mkdtemp(prefix="topg-talk-"))
for d in ("home", "vault", "data"):
    (TMP / d).mkdir()
os.environ.update(HOST_HOME=str(TMP), RISE_VAULT=str(TMP / "vault"), RISE_DATA=str(TMP / "data"), RISE_HOME=str(TMP), RISE_NATIVE="1", HOME=str(TMP / "home"), TOPG_NOCA_HOME=str(TMP / "n"))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from topg import winos
if winos.WIN or sys.platform != "darwin":
    print("Mac에서만"); sys.exit(0)
import numpy as np
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed
from topg import fetch, talk

talk.OK = True   # Intel Mac에서도 시험은 돌게


class Mimi:
    """한 프레임을 넣으면 코드 한 벌: 첫 표본 값이 그 프레임의 번호."""
    last = None

    def __init__(self, path, num_codebooks):
        self.codes = collections.deque()
        Mimi.last = self

    def encode(self, pcm):
        self.codes.append(np.full(8, int(pcm[0])))

    def get_encoded(self):
        return self.codes.popleft() if self.codes else None

    def get_decoded(self):
        return None

    def decode(self, x):
        pass


sys.modules["rustymimi"] = types.SimpleNamespace(StreamTokenizer=Mimi)
sys.modules["topg.talk.engine"] = types.SimpleNamespace(FRAME_SIZE=1920, Engine=None)
starter = talk.server   # 같은 이름의 모듈을 들이면 덮임 (실제로는 다른 프로세스라 괜찮음)
server = importlib.import_module("topg.talk.server")
talk.server = starter


class Model:
    mimi_path = ""

    def __init__(self, step):
        self.on_step = step

    def generator(self, **k):
        return types.SimpleNamespace(system_prompts=lambda *a: None, step=lambda codes: self.on_step(int(codes[0])))

    def voice(self, v):
        return v

    def encode_prompt(self, p):
        return p

    def text_piece(self, t):
        return ""


def frame(i):
    return np.full(1920, i, dtype=np.float32)


def talk_for(seconds, take, burst=0, every=0.01):
    """burst 만큼 한꺼번에, 그다음은 every 마다 한 프레임. 모델이 답한 프레임마다 그때까지 밀린 수를 돌려줌."""
    sent, lags = [0], []

    def step(i):
        lags.append(sent[0] - i)
        take(len(lags))
    s = server.Session(Model(step), "v", "p", 0)
    s.thread.start()
    s.ready.wait(5)
    for _ in range(burst):
        sent[0] += 1
        s.pcm_in.put(frame(sent[0]))
    end = time.monotonic() + seconds
    while time.monotonic() < end and not s.stop.is_set():
        sent[0] += 1
        s.pcm_in.put(frame(sent[0]))
        time.sleep(every)
    s.stop.set()
    s.thread.join(5)
    return s, lags


def test_backlog():
    server.SLOW_AFTER = 0.5
    s, lags = talk_for(3, lambda n: time.sleep(0.02))   # 들어오는 것보다 두 배 느린 모델
    assert s.error == "slow" and lags and max(lags) <= server.BACKLOG + 3, (s.error, max(lags))
    s, lags = talk_for(1.5, lambda n: n == 1 and time.sleep(0.8), every=0.02)   # 첫 걸음만 느림
    assert s.error is None and max(lags[-10:]) <= 2, (s.error, lags[-10:])
    s, lags = talk_for(1.5, lambda n: n == 20 and time.sleep(0.8), every=0.02)   # 도중의 한 번 멈칫
    assert s.error is None and max(lags[-10:]) <= 2, (s.error, lags[-10:])
    s, lags = talk_for(1, lambda n: None, burst=40, every=0.02)
    assert s.error is None and lags[0] <= server.BACKLOG, lags[:3]   # 오래된 소리부터 버림


def test_model_error():
    def boom(i):
        raise ValueError("보이스" * 60)

    async def closed(model):
        async with serve(server.Talk(model, "k"), "127.0.0.1", 0) as srv:
            url = f"ws://127.0.0.1:{srv.sockets[0].getsockname()[1]}/?voice=v&prompt=p"
            async with connect(url, additional_headers={"X-Key": "k"}, proxy=None) as ws:
                assert await ws.recv() == b"\x00"
                await ws.send(b"\x01" + bytes(3840))
                try:
                    async for _ in ws:
                        pass
                except ConnectionClosed:
                    pass
                return ws.close_code, ws.close_reason
    code, why = asyncio.run(asyncio.wait_for(closed(Model(boom)), 8))
    assert code == 1011 and why.startswith("ValueError: 보이스"), (code, why)


def test_disk():
    talk.ROOT.mkdir()
    free, was = [4e9], (shutil.disk_usage, fetch.fetch)

    def passed(*a, **k):
        raise RuntimeError("passed")
    shutil.disk_usage = lambda p: types.SimpleNamespace(free=free[0])
    fetch.fetch = passed

    def check():
        try:
            talk._install()
        except RuntimeError as e:
            return str(e)

    def sparse(path, size):   # 크기만 있고 디스크는 쓰지 않음
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "wb") as f:
            f.truncate(size)
    model, _, size = talk.FILES[-1]
    try:
        assert "disk space" in check()   # 아무것도 없으면 8.7GB가 필요
        sparse(talk.ROOT / (model + ".part"), size - 100_000_000)
        assert check() == "passed"   # 받다 만 것을 셈
        sparse(talk.ROOT / (model + ".part"), size + 1)
        assert "disk space" in check()   # 넘친 .part는 버릴 것이라 세지 않음
        (talk.ROOT / (model + ".part")).unlink()
        for name, _, n in talk.FILES:
            sparse(talk.ROOT / name, n)
        assert check() == "passed"   # 다 받아 옮긴 뒤 (wheels 없음)
        free[0] = 2.9e9
        assert "disk space" in check()   # 여유분도 없으면 그래도 막음
    finally:
        shutil.disk_usage, fetch.fetch = was
        shutil.rmtree(talk.ROOT)


def test_cancel_loading():
    (TMP / "slow").write_text("#!/bin/sh\nexec sleep 60\n")
    (TMP / "model.py").write_text("""import asyncio, sys
from websockets.asyncio.server import serve
async def one(ws):
    await ws.send(b"\\x00")
    await ws.recv()
    await ws.close(1011, "slow")
async def main():
    async with serve(one, "127.0.0.1", int(sys.argv[sys.argv.index("--port") + 1])):
        await asyncio.sleep(20)
asyncio.run(main())
""")
    (TMP / "quick").write_text(f'#!/bin/sh\nexec "{sys.executable}" "{TMP}/model.py" "$@"\n')
    for n in ("slow", "quick"):
        (TMP / n).chmod(0o755)
    talk.ROOT.mkdir()
    talk.READY.write_text(json.dumps({"rev": talk.REV}))

    class Page:
        def __init__(self):
            self.got, self.to = [], asyncio.Queue()

        async def send_bytes(self, b):
            self.got.append(b)
            if b == b"\x00":
                self.to.put_nowait(b"\x01\x00\x00")   # 화면은 준비가 된 뒤에야 말함

        async def receive_bytes(self):
            m = await self.to.get()
            if m is None:
                raise ConnectionError("the page left")
            return m

    async def go():
        talk.sys = types.SimpleNamespace(executable=str(TMP / "slow"))
        page = Page()
        t = asyncio.create_task(talk.bridge(page, "NATF0", "casual"))
        await asyncio.sleep(0.6)
        proc = talk.PROC[0]["p"]
        assert talk.NOW["state"] == "loading" and proc.poll() is None
        page.to.put_nowait(None)   # 취소
        await asyncio.wait_for(t, 3)
        assert talk.NOW["state"] == "" and talk.PROC[0] is None and proc.poll() is not None and not page.got
        talk.sys = types.SimpleNamespace(executable=str(TMP / "quick"))
        page = Page()
        await asyncio.wait_for(talk.bridge(page, "NATF0", "casual"), 10)   # 다시 시작: busy가 아니고, 소리와 까닭이 오감
        assert page.got[0] == b"\x00" and json.loads(page.got[-1][1:]) == {"error": "slow"}, page.got
    try:
        asyncio.run(go())
    finally:
        talk.sys = sys
        talk.quit()
        shutil.rmtree(talk.ROOT)


def test_broken_downloads():
    data = os.urandom(300_000)
    mode, hits = [""], []

    class H(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def do_GET(self):
            hits.append(1)
            self.close_connection = True
            if mode[0] == "bad" and len(hits) == 1:
                return self.wfile.write(b"nonsense\r\n\r\n")   # BadStatusLine
            at = int(self.headers.get("Range", "bytes=0-")[6:-1])
            self.send_response(206 if at else 200)
            if mode[0] == "cut" and len(hits) == 1:   # IncompleteRead
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                return self.wfile.write(b"100000\r\n" + data[:1000])
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(data[at:] + (data * 20 if mode[0] == "more" and len(hits) == 1 else b""))

        def log_message(self, *a):
            pass
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    s.handle_error = lambda *x: None
    threading.Thread(target=s.serve_forever, daemon=True).start()
    url, sha = f"http://127.0.0.1:{s.server_port}/f", hashlib.sha256(data).hexdigest()
    for m in ("cut", "bad"):
        mode[0] = m
        hits.clear()
        fetch.fetch(url, TMP / m, sha, len(data))
        assert (TMP / m).read_bytes() == data and len(hits) == 2, (m, hits)
    mode[0] = "more"
    hits.clear()
    try:
        fetch.fetch(url, TMP / "big", sha, len(data))
        raise AssertionError("took more than it should")
    except RuntimeError as e:
        assert "more than expected" in str(e) and len(hits) == 1 and not (TMP / "big.part").exists()
    s.shutdown()


def test_install_error():
    was, ram = talk._install, talk.RAM

    def odd():
        raise KeyError("odd")
    talk._install, talk.RAM = odd, 64

    async def go():
        talk.install()
        await asyncio.wait([talk.JOB[0]], timeout=3)
    try:
        asyncio.run(go())
        assert talk.NOW["state"] == "failed" and "odd" in talk.NOW["error"], talk.NOW
    finally:
        talk._install, talk.RAM = was, ram
        talk.NOW.update(state="", error="")


ONLY = sys.argv[1:]
try:
    for f in (test_backlog, test_model_error, test_disk, test_cancel_loading, test_broken_downloads, test_install_error):
        if not ONLY or f.__name__ in ONLY:
            f()
            print("ok", f.__name__, flush=True)
finally:
    shutil.rmtree(TMP, ignore_errors=True)
