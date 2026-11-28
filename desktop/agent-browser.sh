#!/bin/sh
# agent-browser: 화면에 보이는 바로 그 브라우저에 붙어서 조작 (사용자가 Computer 패널에서 로그인해 둔 사이트를 그대로 씀).
# 브라우저가 안 떠 있으면 먼저 띄움. 설명서·버전 같은 명령은 브라우저 없이 그대로.
case "${1:-}" in skills|--version|-V|--help|-h|install|mcp|"") exec /usr/local/bin/agent-browser-bin "$@" ;; esac
up() { python3 -c "import socket; socket.create_connection(('127.0.0.1', 9222), 1)" 2>/dev/null; }
if ! up; then
  setsid /usr/local/bin/browser about:blank >/dev/null 2>&1 &
  for _ in $(seq 60); do up && break; python3 -c "import time; time.sleep(0.25)"; done
fi
exec /usr/local/bin/agent-browser-bin --cdp 9222 "$@"
