#!/usr/bin/env python3
"""Control server for the agent desktop (stdlib only, port 7000).

Every request must carry header X-Token equal to $CTL_TOKEN, otherwise 403.
  GET  /health      -> {"ok": true}
  GET  /screenshot  -> image/png of the 1280x800 screen
  POST /action      -> {"action": ..., "x","y","x2","y2","text","key","dy","url","app"} -> {"ok": true} | {"ok": false, "error"}
  POST /run         -> {"cmd": "...", "timeout": <=600} -> {"code": int, "out": last 8000 chars}
"""
import hmac
import json
import os
import signal
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = os.environ["CTL_TOKEN"]
HOME = "/home/agent"
BROWSER = "/usr/local/bin/browser"
W, H = 1280, 800
# Children never see the secrets, only the display.
ENV = {k: v for k, v in os.environ.items() if k not in ("CTL_TOKEN", "VNC_PW")}
ENV.update(DISPLAY=":1", HOME=HOME)
SHOT = "/tmp/ctl-shot.png"
shot_lock = threading.Lock()
procs = []  # launched GUI apps; reaped on each new launch
# 쉬면 잠들기: 아무도 화면을 안 보고(VNC 연결 없음) 조작도 없이 IDLE초가 지나면 띄워 둔 프로그램을 닫아 메모리를 돌려줌
IDLE = int(os.environ.get("IDLE_SECONDS", "600"))
last = [time.monotonic()]


def viewers():
    """화면을 보고 있는 연결 수 (x11vnc 5900 포트의 연결)."""
    try:
        rows = open("/proc/net/tcp").read().splitlines()[1:]
    except OSError:
        return 0
    return sum(1 for f in (r.split() for r in rows) if f[1].endswith(":170C") and f[3] == "01")


def sleeper():
    while True:
        time.sleep(30)
        if time.monotonic() - last[0] > IDLE and not viewers():
            for name in ("chromium", "agent-browser-b", "xterm", "pcmanfm"):  # 프로그램 이름이 정확히 같은 것만 (명령줄에 그 낱말이 든 다른 작업은 건드리지 않음)
                subprocess.run(["pkill", "-u", "agent", "-x", name], capture_output=True)
            last[0] = time.monotonic() + 10 ** 9  # 다음 조작이 올 때까지 다시 닫지 않음


def xdo(*args):
    r = subprocess.run(["xdotool", *args], env=ENV, capture_output=True, text=True, timeout=30)
    if r.returncode:
        raise RuntimeError(r.stderr.strip() or f"xdotool exited {r.returncode}")


def spawn(argv):
    procs[:] = [p for p in procs if p.poll() is None]
    procs.append(subprocess.Popen(argv, env=ENV, cwd=HOME, stdin=subprocess.DEVNULL,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                  start_new_session=True))


def coord(b, k):
    v = b.get(k)
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ValueError(f"{k} must be a number")
    v = int(round(v))
    limit = W if k in ("x", "x2") else H
    if not 0 <= v < limit:
        raise ValueError(f"{k}={v} is outside the screen")
    return str(v)


def text_arg(b, k, limit=4000):
    v = b.get(k)
    if not isinstance(v, str) or not v:
        raise ValueError(f"{k} must be a non-empty string")
    if len(v) > limit:
        raise ValueError(f"{k} is longer than {limit} characters")
    return v


def do_action(b):
    act = b.get("action")
    if act in ("click", "double_click", "right_click", "move"):
        x, y = coord(b, "x"), coord(b, "y")
        if act == "click":
            xdo("mousemove", "--sync", x, y, "click", "1")
        elif act == "double_click":
            xdo("mousemove", "--sync", x, y, "click", "--repeat", "2", "--delay", "100", "1")
        elif act == "right_click":
            xdo("mousemove", "--sync", x, y, "click", "3")
        else:
            xdo("mousemove", "--sync", x, y)
    elif act == "drag":
        x, y, x2, y2 = coord(b, "x"), coord(b, "y"), coord(b, "x2"), coord(b, "y2")
        xdo("mousemove", "--sync", x, y, "mousedown", "1",
            "mousemove", "--sync", x2, y2, "mouseup", "1")
    elif act == "type":
        xdo("type", "--delay", "20", "--clearmodifiers", "--", text_arg(b, "text"))
    elif act == "key":
        xdo("key", "--clearmodifiers", "--", text_arg(b, "key", 100))
    elif act == "scroll":
        dy = b.get("dy")
        if isinstance(dy, bool) or not isinstance(dy, (int, float)) or int(dy) == 0:
            raise ValueError("dy must be a non-zero number of scroll steps")
        if "x" in b and "y" in b:
            xdo("mousemove", "--sync", coord(b, "x"), coord(b, "y"))
        steps = min(abs(int(dy)), 50)
        xdo("click", "--repeat", str(steps), "--delay", "50", "5" if dy > 0 else "4")
    elif act == "open_url":
        url = text_arg(b, "url", 2000)
        if not url.startswith(("http://", "https://")):
            raise ValueError("url must start with http:// or https://")
        spawn([BROWSER, url])
    elif act == "launch":
        apps = {
            "browser": [BROWSER],
            "terminal": ["xterm", "-u8", "-fa", "Noto Sans Mono CJK KR", "-fs", "11"],
            "files": ["pcmanfm", HOME + "/Share"],
        }
        if b.get("app") not in apps:
            raise ValueError("app must be one of: browser, terminal, files")
        spawn(apps[b["app"]])
    else:
        raise ValueError("unknown action")


def screenshot():
    with shot_lock:
        r = subprocess.run(["scrot", "--overwrite", SHOT], env=ENV, capture_output=True, text=True, timeout=30)
        if r.returncode:
            raise RuntimeError(r.stderr.strip() or "scrot failed")
        with open(SHOT, "rb") as f:
            return f.read()


def run_cmd(cmd, timeout):
    p = subprocess.Popen(["bash", "-lc", cmd], cwd=HOME, env=ENV, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, start_new_session=True)
    note = ""
    try:
        out, _ = p.communicate(timeout=timeout)
        code = p.returncode
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        out, _ = p.communicate()
        code = 124
        note = f"\n[killed after {timeout}s timeout]"
    text = (out.decode("utf-8", "replace") + note)
    return {"code": code, "out": text[-8000:]}


class Handler(BaseHTTPRequestHandler):
    server_version = "agent-ctl"

    def _send(self, code, body, ctype="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authed(self):
        given = self.headers.get("X-Token", "").encode()
        if hmac.compare_digest(given, TOKEN.encode()):
            last[0] = time.monotonic()
            return True
        self.close_connection = True  # do not read an unauthenticated body
        self._send(403, {"ok": False, "error": "forbidden"})
        return False

    def do_GET(self):
        if not self._authed():
            return
        if self.path == "/health":
            return self._send(200, {"ok": True})
        if self.path == "/screenshot":
            try:
                return self._send(200, screenshot(), "image/png")
            except (RuntimeError, OSError) as e:
                return self._send(500, {"ok": False, "error": str(e)})
        self._send(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        if not self._authed():
            return
        n = int(self.headers.get("Content-Length") or 0)
        if n > 1_000_000:
            self.close_connection = True
            return self._send(413, {"ok": False, "error": "body too large"})
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
            if not isinstance(body, dict):
                raise ValueError("body must be a JSON object")
        except ValueError as e:
            return self._send(400, {"ok": False, "error": f"bad JSON: {e}"})
        if self.path == "/action":
            try:
                do_action(body)
                return self._send(200, {"ok": True})
            except (ValueError, RuntimeError, OSError, subprocess.TimeoutExpired) as e:
                return self._send(400, {"ok": False, "error": str(e)})
        if self.path == "/run":
            cmd = body.get("cmd")
            if not isinstance(cmd, str) or not cmd:
                return self._send(400, {"ok": False, "error": "cmd must be a non-empty string"})
            try:
                timeout = min(max(int(body.get("timeout", 60)), 1), 600)
            except (TypeError, ValueError):
                return self._send(400, {"ok": False, "error": "timeout must be a number"})
            return self._send(200, run_cmd(cmd, timeout))
        self._send(404, {"ok": False, "error": "not found"})


if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("CTL_TOKEN is empty")
    threading.Thread(target=sleeper, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", 7000), Handler).serve_forever()
