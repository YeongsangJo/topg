#!/bin/bash
# Mac 가상 머신 지우기 (컴퓨터 패널 ⋯ › Mac 삭제): 돌고 있는 내려받기·설치를 멈추고, 가상 머신을 끄고, 받은 것을 모두 지움.
# 지우는 곳은 ~/.agent-mac 하나 (가상 머신 약 25GB, 받던 설치 파일, lume). 끝나면 "DONE", 안 되면 "FAIL <이유>".
set -uo pipefail
R="${MACVM_DIR:-$HOME/.agent-mac}"
PORT="${RISE_PORT:-8765}"
LUME="$R/bin/lume.app/Contents/MacOS/lume"
case "$R" in "$HOME/.agent-mac"|/private/tmp/*/.agent-mac|/tmp/*/.agent-mac) ;; *) echo "FAIL path"; exit 1 ;; esac   # 엉뚱한 폴더를 지우지 않게
[ -d "$R" ] || { echo DONE; exit 0; }
if [ -s "$R/start.pid" ]; then kill "$(cat "$R/start.pid")" 2>/dev/null && sleep 4; fi   # 켜는 중이던 스크립트: 스스로 내려받기·설치를 멈춤
# 이 폴더의 lume과 이 폴더로 받던 curl만 (경로까지 맞는 것만 끝냄)
pkill -f "$LUME create rise-mac" 2>/dev/null
pkill -f -- "-o $R/macos.ipsw" 2>/dev/null
bash "$(dirname "$0")/stop.sh" >/dev/null 2>&1 || true   # 켜져 있으면 정상 종료
[ -x "$LUME" ] && "$LUME" delete rise-mac --storage "$R/vm" --force >/dev/null 2>&1
pkill -f "$LUME run rise-mac" 2>/dev/null   # 그래도 남았으면
rm -rf "$R/vm" "$R/bin" "$R/macos.ipsw" "$R/lume.tgz" "$R/key" "$R/run.log" "$R/start.pid"
rmdir "$R" 2>/dev/null
curl -fsS -m 5 -X POST -H "Content-Type: application/json" -H "x-rise: 1" -d '{"off":true}' "http://127.0.0.1:$PORT/api/vm/mac" >/dev/null 2>&1   # 두뇌도 잊게
[ -e "$R/vm" ] && { echo "FAIL delete"; exit 1; }
echo DONE
