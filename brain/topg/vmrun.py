#!/usr/bin/env python3
"""에이전트 컴퓨터로 가는 명령 (두뇌 안의 agent-browser · agent-reach · sherlock · rise-computer 가 이 파일의 다른 이름).
웹을 돌아다니는 도구는 두뇌가 아니라 갇힌 에이전트 컴퓨터 안에서 돈다: 거기서는 이 컴퓨터·내 폴더·집 네트워크에 닿지 않는다.
  agent-browser … / agent-reach … / sherlock …   → 그 컴퓨터 안에서 같은 명령을 돌리고 결과를 그대로 내보냄
  rise-computer screenshot [파일.png] | click X Y | double_click X Y | right_click X Y | move X Y | drag X Y X2 Y2
                | type "글" | key ctrl+l | scroll DY | open_url URL | launch browser|terminal|files | run "명령"
    (GPT·Gemini 두뇌용: 화면을 PNG로 받아 보고 조작. Claude는 computer 도구를 씀)
  rise-computer mac screenshot [파일.png] | mac click X Y | mac type "abc" | mac key cmd+space | …   → Mac 가상 머신 (켜져 있을 때)"""
import json, os, re, shlex, shutil, subprocess, sys, urllib.request

URL = os.environ.get("VM_URL", "")
NATIVE = os.environ.get("RISE_NATIVE") == "1"   # Docker 없는 판: 에이전트 컴퓨터가 없고, 브라우저는 이 컴퓨터에서 따로 뜸 (nbrowser.py)
CHAT = re.sub(r"[^A-Za-z0-9_-]", "", os.environ.get("RISE_CHAT", ""))[:48]   # 어느 대화의 명령인지 (agent.py가 넣음)


def call(path, body=None, timeout=620):
    try:
        token = open("/keys/ctl_token").read().strip()
    except OSError:
        sys.exit("the agent computer is not running")
    req = urllib.request.Request(URL + path, json.dumps(body).encode() if body is not None else None,
                                 {"X-Token": token, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"failed: {e.read().decode('utf-8', 'replace')[:300]}")
    except OSError as e:
        sys.exit(f"the agent computer did not answer: {e}")


def user_has_it():
    """사용자가 넘겨받아 직접 조작하는 중인가 (그동안은 조작하지 않음)."""
    try:
        req = urllib.request.Request("http://127.0.0.1:" + (os.environ.get("RISE_BRAIN_PORT") or "8765") + "/api/vm", headers={"X-Rise": "1"})
        return bool(json.load(urllib.request.urlopen(req, timeout=5)).get("user"))
    except (OSError, ValueError):
        return False


def browser_cmd(args, tabs="/tmp/rise-tabs"):
    """agent-browser: 대화마다 자기 탭. 처음 쓸 때 새 탭을 열어 그 대화의 세션을 거기에 고정하고, 닫기는 자기 탭만 닫음.
    탭이 사라졌으면(사용자가 닫음·브라우저가 쉬다 꺼짐) 새 탭을 열어 한 번 더 함. 대화를 모르면 예전처럼 같이 쓰는 탭."""
    if not CHAT:
        return shlex.join(["agent-browser", *args])
    closing = args[:1] == ["close"]
    inner = shlex.join(["agent-browser", *(["tab", "close"] if closing else args)])
    return (f"export AGENT_BROWSER_SESSION=rise-{CHAT} AGENT_BROWSER_PIN_TAB=1; m={shlex.quote(tabs + '/rise-' + CHAT)}; mkdir -p {shlex.quote(tabs)}\n"
            + ("[ -e \"$m\" ] || exit 0\n" if closing else "")   # 탭이 없으면 닫을 것도 없음 (브라우저를 새로 띄우지 않음)
            + f"ab() {{ [ -e \"$m\" ] || {{ agent-browser tab new >/dev/null 2>&1 && touch \"$m\"; }}; {inner}; }}\n"
            "out=$(ab 2>&1); c=$?\n"
            + ("" if closing else "case \"$out\" in *tab_gone*) rm -f \"$m\"; out=$(ab 2>&1); c=$?;; esac\n")
            + ("rm -f \"$m\"\n" if closing else "")
            + "printf '%s\\n' \"$out\"; exit $c")


def native_browser(args):
    """Docker 없는 판의 agent-browser: 이 컴퓨터의 전용 브라우저(창 없이 뜸)에 붙어서 조작. 대화마다 자기 탭인 것은 같음."""
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from topg import nbrowser, winos
    tool = shutil.which("agent-browser-bin")
    if not tool:
        sys.exit("agent-browser is not installed here")
    os.makedirs(nbrowser.SOCK, mode=0o700, exist_ok=True)
    env = os.environ | {"AGENT_BROWSER_NO_VERSION_CHECK": "1", "AGENT_BROWSER_SOCKET_DIR": nbrowser.SOCK}
    if args[:1] in ([], ["skills"], ["--version"], ["-V"], ["--help"], ["-h"], ["install"], ["mcp"]):   # 설명서·버전: 브라우저 없이 그대로
        if winos.WIN:
            sys.exit(subprocess.run([tool, *args], env=env).returncode)
        os.execve(tool, [tool, *args], env)
    if args[:1] == ["close"] and not nbrowser.up():   # 닫을 것이 없음 (브라우저를 새로 띄우지 않음)
        return
    try:
        nbrowser.ensure()
    except Exception as e:
        sys.exit(f"failed: {e}")
    # 아래 명령 묶음이 부르는 `agent-browser` = 전용 브라우저의 조작 포트에 붙는 진짜 도구 (이 파일로 다시 돌아오지 않게 PATH 맨 앞에 둠)
    front = os.path.join(nbrowser.SOCK, "bin")
    os.makedirs(front, exist_ok=True)
    with open(os.path.join(front, "agent-browser"), "w", newline="\n") as f:
        f.write(f'#!/bin/sh\nexec {shlex.quote(winos.shown(tool))} --cdp {nbrowser.PORT} "$@"\n')
    os.chmod(os.path.join(front, "agent-browser"), 0o755)
    env["PATH"] = front + os.pathsep + env.get("PATH", "")
    if winos.WIN:
        env["MSYS_NO_PATHCONV"] = "1"   # bash가 /로 시작하는 글을 Windows 경로로 바꾸지 않게
    sh = str(winos.RUNTIME / "git/bin/bash.exe") if winos.WIN else "/bin/sh"
    sys.exit(subprocess.run([sh, "-c", browser_cmd(args, winos.shown(nbrowser.TABS))], env=env).returncode)


def take_seat(target):
    """화면을 직접 조작하기 전: 다른 대화가 그 컴퓨터를 쓰는 중이면 끝날 때까지 기다림 (seat.py)."""
    try:
        req = urllib.request.Request("http://127.0.0.1:" + (os.environ.get("RISE_BRAIN_PORT") or "8765") + "/api/vm/seat", json.dumps({"target": target, "chat": CHAT or "cli"}).encode(),
                                     {"X-Rise": "1", "Content-Type": "application/json"})
        if json.load(urllib.request.urlopen(req, timeout=900)).get("waited"):
            print("(waited while another chat used this computer)", file=sys.stderr)
    except (OSError, ValueError):
        pass


def main():
    name, args = os.path.basename(sys.argv[0]), sys.argv[1:]
    if name in ("vmrun.py", "rise-vm"):   # vmrun.py <명령 이름> … (Docker 없는 판의 bin/ 명령이 이렇게 부름)
        if not args:
            sys.exit(__doc__)
        name, args = args[0], args[1:]
    if NATIVE and name == "agent-browser":
        return native_browser(args)
    if not URL and not (name == "rise-computer" and args[:1] == ["mac"]):
        sys.exit("the agent computer is not set up on this machine")
    if name != "rise-computer":  # 그 컴퓨터 안에서 같은 이름의 명령을 돌림
        if user_has_it():
            sys.exit("the user has taken over the computer; wait until they hand it back")
        cmd = browser_cmd(args) if name == "agent-browser" else shlex.join([name, *args])
        r = json.loads(call("/run", {"cmd": cmd, "timeout": 590}))
        sys.stdout.write(r.get("out", ""))
        sys.exit(int(r.get("code", 1)))
    if not args:
        sys.exit(__doc__)
    act, rest = args[0], args[1:]
    if act == "mac":  # rise-computer mac <동작…>: Mac 가상 머신 (켜져 있을 때만). 화면은 /tmp/mac.png 로
        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from topg import macvm
        if not rest:
            sys.exit(__doc__)
        act, rest = rest[0], rest[1:]
        num = lambda i: int(rest[i])
        body = {"action": act}
        if act in ("click", "double_click", "right_click", "move"):
            body |= {"x": num(0), "y": num(1)}
        elif act == "drag":
            body |= {"x": num(0), "y": num(1), "x2": num(2), "y2": num(3)}
        elif act == "type":
            body["text"] = " ".join(rest)
        elif act == "key":
            body["key"] = rest[0]
        elif act == "scroll":
            body["dy"] = num(0)
        if act != "screenshot" and user_has_it():
            sys.exit("the user has taken over the computer; wait until they hand it back, then take a new screenshot")
        if act != "screenshot":
            take_seat("mac")
        try:
            png = macvm.act(body)
        except Exception as e:
            sys.exit(f"failed: {e}")
        out = rest[0] if act == "screenshot" and rest else "/tmp/mac.png"
        open(out, "wb").write(png)
        print(out, flush=True)
        os._exit(0)  # VNC 도구의 뒤 스레드를 기다리지 않고 끝냄
    if act == "screenshot":
        out = rest[0] if rest else "/tmp/computer.png"
        open(out, "wb").write(call("/screenshot"))
        return print(out)
    if user_has_it():
        sys.exit("the user has taken over the computer; wait until they hand it back, then take a new screenshot")
    if act == "run":
        r = json.loads(call("/run", {"cmd": " ".join(rest), "timeout": 590}))
        sys.stdout.write(r.get("out", ""))
        sys.exit(int(r.get("code", 1)))
    num = lambda i: int(rest[i])
    body = {"action": act}
    if act in ("click", "double_click", "right_click", "move"):
        body |= {"x": num(0), "y": num(1)}
    elif act == "drag":
        body |= {"x": num(0), "y": num(1), "x2": num(2), "y2": num(3)}
    elif act == "type":
        body["text"] = " ".join(rest)
    elif act == "key":
        body["key"] = rest[0]
    elif act == "scroll":
        body["dy"] = num(0)
    elif act == "open_url":
        body["url"] = rest[0]
    elif act == "launch":
        body["app"] = rest[0]
    else:
        sys.exit(__doc__)
    take_seat("linux")
    call("/action", body)
    print("done")


if __name__ == "__main__":
    try:
        main()
    except (IndexError, ValueError):
        sys.exit(__doc__)
