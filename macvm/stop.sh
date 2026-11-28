#!/bin/bash
# Mac 가상 머신 끄기: 정상 종료하고, 정말 꺼진 뒤에만 두뇌에 알림. 안 꺼지면 1로 끝남 (앱이 "끄기 실패"를 보여 줌)
R="${MACVM_DIR:-${HOME:-$(cd ~ && pwd)}/.agent-mac}"
export LUME_TELEMETRY_ENABLED=0
running() { pgrep -f "lume run rise-mac" >/dev/null; }
if running; then
  "$R/bin/lume.app/Contents/MacOS/lume" stop rise-mac --storage "$R/vm" >/dev/null 2>&1
  for i in $(seq 1 30); do running || break; sleep 1; done
fi
running && exit 1
curl -fsS -X POST -H "Content-Type: application/json" -H "x-rise: 1" -d '{"off":true}' "http://127.0.0.1:${RISE_PORT:-8765}/api/vm/mac" >/dev/null || true
