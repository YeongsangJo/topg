"""The voice of English talk: one process that holds PersonaPlex and has one conversation at a time.

The brain starts it (talk/__init__.py) and passes the sound on between it and the page. Every message is bytes, the first byte says what:
  0x00           ready, the conversation can start (server -> page)
  0x01 + sound   16-bit mono sound at 24 kHz, both ways
  0x02 + text    what PersonaPlex is saying, in pieces (server -> page)
The Session loop is from Goyaah's server.py (MIT, LICENSE-goyaah), without recordings and transcripts of the caller.
"""
import argparse, asyncio, collections, hmac, os, queue, threading, time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import numpy as np
import rustymimi
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

from topg.talk.engine import FRAME_SIZE, Engine

IDLE = 300   # seconds without a conversation before the process ends and gives its memory back
BACKLOG = 6   # 80 ms frames (about 0.5 s) that may wait; older sound is dropped so answers do not come later and later
SLOW_AFTER = 5   # seconds of dropping again and again before the call ends


class Session:
    """One conversation. The model works on its own thread; asyncio only moves bytes."""

    def __init__(self, engine, voice, prompt, repeat_penalty):
        self.engine, self.voice, self.prompt, self.repeat_penalty = engine, voice, prompt, repeat_penalty
        self.pcm_in, self.out = queue.Queue(), queue.Queue()
        self.ready, self.stop, self.error = threading.Event(), threading.Event(), None
        self.frames = self.slow = 0
        self.spent = 0.0
        self.thread = threading.Thread(target=self.run, daemon=True)

    def run(self):
        try:
            self.loop()
        except Exception as e:
            self.error = f"{type(e).__name__}: {e}"
            print("talk:", self.error, flush=True)
        finally:
            self.ready.set()
            self.stop.set()

    def loop(self):
        engine = self.engine
        gen = engine.generator(repeat_penalty=self.repeat_penalty)
        gen.system_prompts(engine.voice(self.voice), engine.encode_prompt(self.prompt))
        mimi = rustymimi.StreamTokenizer(engine.mimi_path, num_codebooks=8)
        self.ready.set()
        pending, encoding, decoding = np.zeros(0, dtype=np.float32), 0, 0
        behind, kept = None, 0   # when dropping began, and frames answered since the last drop
        while not self.stop.is_set():
            idle = True
            try:
                chunk = self.pcm_in.get_nowait()
                if chunk is None:
                    break
                pending = np.concatenate([pending, chunk])
                while pending.shape[-1] >= FRAME_SIZE:
                    mimi.encode(pending[:FRAME_SIZE])
                    pending = pending[FRAME_SIZE:]
                    encoding += 1
                idle = False
            except queue.Empty:
                pass
            codes = mimi.get_encoded()
            if codes is not None:
                encoding -= 1
                idle = False
                if encoding + self.pcm_in.qsize() > BACKLOG:   # what Mimi already holds waits too: this is the oldest
                    now = time.monotonic()
                    if behind is None or kept > 12:   # over a second kept up: that was a hiccup, count afresh
                        behind = now
                    elif now - behind > SLOW_AFTER:
                        self.error = "slow"   # the page has the words for it (ui/src/talk/call.ts)
                        print("talk: cannot keep up", flush=True)
                        break
                    codes, kept = None, 0
            if codes is not None:
                kept += 1
                t = time.perf_counter()
                out = gen.step(np.asarray(codes).reshape(8).astype(np.int64))
                ms = (time.perf_counter() - t) * 1000
                self.frames += 1
                self.spent += ms
                self.slow += ms > 80
                if out is not None:
                    if piece := engine.text_piece(int(out[0])):
                        self.out.put(b"\x02" + piece.encode())
                    mimi.decode(out[None, 1:].astype(np.uint32))
                    decoding += 1
            decoded = mimi.get_decoded()
            if decoded is not None:
                decoding -= 1
                idle = False
                pcm = np.clip(np.asarray(decoded, dtype=np.float32).reshape(-1), -1, 1)
                self.out.put(b"\x01" + (pcm * 32767).astype("<i2").tobytes())
            if idle:
                time.sleep(0.002)
        end = time.time() + 1   # take what Mimi is still working on: dropping it in the middle makes its threads complain
        while (encoding > 0 or decoding > 0) and time.time() < end:
            if mimi.get_encoded() is not None:
                encoding -= 1
            elif mimi.get_decoded() is not None:
                decoding -= 1
            else:
                time.sleep(0.002)


def reason(error):
    return error.encode()[:120].decode(errors="ignore")   # a close reason holds 123 bytes, not characters


class Talk:
    def __init__(self, engine, key):
        self.engine, self.key, self.busy, self.used = engine, key, asyncio.Lock(), time.monotonic()

    async def __call__(self, ws):
        q = {k: v[0] for k, v in parse_qs(urlsplit(ws.request.path).query).items()}
        if not hmac.compare_digest(ws.request.headers.get("X-Key", ""), self.key):
            return await ws.close(1008)
        try:
            await asyncio.wait_for(self.busy.acquire(), 5)   # a conversation that just ended may still be closing
        except asyncio.TimeoutError:
            return await ws.close(1013, "busy")
        s, jobs = Session(self.engine, q["voice"], q["prompt"], float(q.get("repeat") or 0)), []
        try:
            s.thread.start()
            await asyncio.to_thread(s.ready.wait)
            if s.error:
                return await ws.close(1011, reason(s.error))
            await ws.send(b"\x00")
            jobs = [asyncio.create_task(self.hear(ws, s)), asyncio.create_task(self.speak(ws, s))]
            await asyncio.wait(jobs, return_when=asyncio.FIRST_COMPLETED)
            if s.error:   # the model gave up mid-call: say why instead of a normal goodbye
                await ws.close(1011, reason(s.error))
        except ConnectionClosed:
            pass
        finally:
            s.stop.set()
            for j in jobs:
                j.cancel()
            await asyncio.gather(*jobs, return_exceptions=True)
            await asyncio.to_thread(s.thread.join)
            self.used = time.monotonic()
            self.busy.release()
            print(f"talk: {s.frames} frames, {s.spent / max(1, s.frames):.0f} ms each (80 allowed), {s.slow} late", flush=True)

    async def hear(self, ws, s):
        async for m in ws:
            if isinstance(m, bytes) and m[:1] == b"\x01":
                s.pcm_in.put(np.frombuffer(m[1:], dtype="<i2").astype(np.float32) / 32768)

    async def speak(self, ws, s):
        while not s.stop.is_set():
            try:
                await ws.send(s.out.get_nowait())
            except queue.Empty:
                await asyncio.sleep(0.005)


async def main():
    a = argparse.ArgumentParser()
    a.add_argument("--models", type=Path, required=True)
    a.add_argument("--port", type=int, required=True)
    a = a.parse_args()
    t = time.time()
    talk = Talk(await asyncio.to_thread(Engine, a.models), os.environ["TALK_KEY"])
    async with serve(talk, "127.0.0.1", a.port, max_size=2**22):
        print(f"talk: ready in {time.time() - t:.1f}s", flush=True)
        while talk.busy.locked() or time.monotonic() - talk.used < IDLE:
            await asyncio.sleep(5)
            if os.getppid() == 1:   # the brain is gone
                break


if __name__ == "__main__":
    asyncio.run(main())
