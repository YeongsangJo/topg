#!/bin/bash
# Agent desktop entrypoint. Starts X, window manager, panel, VNC, noVNC and the control server.
# If any of them exits, the container exits too, so the restart policy brings it back.
set -u
export DISPLAY=:1 HOME=/home/agent
cd "$HOME"
# 열쇠(화면 비밀번호·조작 토큰): 처음 켤 때 스스로 만들어 /keys 볼륨에 둠. 두뇌가 같은 볼륨을 읽기 전용으로 봄
# → 설치 프로그램(Mac·Windows)이 따로 만들어 줄 것이 없음
[ -s /keys/vnc_pw ] || python3 -c "import secrets; print(secrets.token_hex(4))" > /keys/vnc_pw
[ -s /keys/ctl_token ] || python3 -c "import secrets; print(secrets.token_hex(16))" > /keys/ctl_token
VNC_PW=$(cat /keys/vnc_pw)
export CTL_TOKEN=$(cat /keys/ctl_token)
# Chromium 자체 보호막(샌드박스): 사용자 네임스페이스가 되는 환경(seccomp.json 적용)에서는 켜고, 안 되는 곳에서만 끔
if unshare -Ur true 2>/dev/null; then export RISE_SANDBOX=1; else export RISE_SANDBOX=0 AGENT_BROWSER_ARGS="--no-sandbox"; fi

pids=()
stop() { kill "${pids[@]}" 2>/dev/null; exit 1; }
trap stop TERM INT

# A restarted container keeps its writable layer, so clear locks left by the previous run.
rm -f /tmp/.X1-lock /tmp/.X11-unix/X1 /home/agent/.chromium-profile/Singleton*

Xvfb :1 -screen 0 1280x800x24 -nolisten tcp > /tmp/xvfb.log 2>&1 & pids+=($!)
for _ in $(seq 60); do xdotool getdisplaygeometry >/dev/null 2>&1 && break; python3 -c "import time; time.sleep(0.5)"; done
xdotool getdisplaygeometry >/dev/null 2>&1 || { echo "X server did not start" >&2; exit 1; }

openbox > /tmp/openbox.log 2>&1 & pids+=($!)
xsetroot -solid "#2c3038" 2>/dev/null || true   # 빈 바탕화면: 까만색 대신 차분한 회색
tint2 > /tmp/tint2.log 2>&1 & pids+=($!)

# VNC password goes into a file (not argv). x11vnc listens on localhost only; noVNC proxies it.
x11vnc -storepasswd "$VNC_PW" /home/agent/.vncpass >/dev/null 2>&1
# 화면(VNC 5900)은 갇힌 망 안에서만 보임. 두뇌가 여기에 붙어 사용자 화면(Computer 패널)으로 이어 줌
x11vnc -display :1 -rfbport 5900 -rfbauth /home/agent/.vncpass -forever -shared -quiet > /tmp/x11vnc.log 2>&1 & pids+=($!)

python3 /opt/agent/ctl.py > /tmp/ctl.log 2>&1 & pids+=($!)

wait -n
echo "a desktop process exited; stopping container" >&2
stop
