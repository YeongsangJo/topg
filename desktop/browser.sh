#!/bin/sh
# Chromium: 프로필은 이 컴퓨터 안(/home/agent/.chromium-profile), 인터넷은 문지기(gate)를 거쳐서만.
# 자체 보호막(샌드박스)은 start.sh가 확인해 둔 대로: 되면 켜고(RISE_SANDBOX=1), 안 되는 환경에서만 --no-sandbox
# 이미 떠 있을 때 다시 부르면 그 창에 새 탭으로 열림.
[ "${RISE_SANDBOX:-0}" = 1 ] || set -- --no-sandbox "$@"
exec chromium \
  --user-data-dir=/home/agent/.chromium-profile \
  --no-first-run --no-default-browser-check \
  --password-store=basic --disable-gpu --start-maximized \
  --proxy-server="http://gate:3128" \
  --remote-debugging-port=9222 \
  "$@"
