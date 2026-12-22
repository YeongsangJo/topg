#!/bin/bash
# Docker 없는 Mac 실행 환경 점검: 명령과 두뇌가 실제로 도는지. ./runtime/tests/smoke-mac.sh  (로그인·AI 사용 없음. 임시 폴더에서만 돎)
cd "$(dirname "$0")/../.."; ROOT=$PWD; R=$ROOT/dist/runtime-mac-$(uname -m); H=$(mktemp -d); PORT=8798; bad=0
trap 'pkill -f "topg.app:app --host 127.0.0.1 --port $PORT"; sleep 1; rm -rf "$H"' EXIT
mkdir -p "$H"/{home,vault/wiki,vault/raw/chats,data,share}
printf '# 김민수\n- 3월에 부산으로 이사함\n' > "$H/vault/wiki/김민수.md"; printf 'Budget meeting moved to Friday\n' > "$H/vault/raw/chats/2026-12-01.md"
E=(env -i HOME="$H/home" PATH="$R/bin:/usr/bin:/bin" RISE_PROG="$ROOT" RISE_VAULT="$H/vault" HOST_HOME="$H" RISE_HOME="$H" RISE_DATA="$H/data"
   RISE_NATIVE=1 RISE_BRAND="TOP G" TMPDIR="$H" RISE_PORT=$PORT RISE_BRAIN_PORT=$PORT LANG=en_US.UTF-8)
t() { local want=$1; shift; local out; out=$("${E[@]}" "$@" 2>&1); if grep -qE "$want" <<<"$out"; then echo "ok   $*"; else echo "FAIL $* → ${out:0:300}"; bad=1; fi; }
t '김민수.md' rise-recall "민수가 이사한 곳"; t '2026-12-01.md' rise-recall "budget friday"; t 'no matches' rise-recall zzzqqq
t '0\.16|Sherlock' sherlock --version; t 'agent-reach channels' agent-reach --help; t 'gh version' gh --version; t 'codex' codex --version
t '[0-9]+\.[0-9]+' agent-browser --version; t 'v22' node --version; t '^[0-9]+' npm --version; t 'ripgrep 14' rg --version; t 'ffmpeg version' ffmpeg -version; t 'usage' markitdown --help
[ -n "${OFFLINE:-}" ] || t '"daily"' rise-stocks AAPL
"${E[@]}" brain > "$H/log" 2>&1 &
for i in $(seq 40); do curl -sf -m 2 "http://127.0.0.1:$PORT/api/info" >/dev/null && break; sleep 0.5; done
for u in api/info api/settings api/skills api/brains api/plugins api/storage api/projects ""; do
  c=$(curl -s -o /dev/null -w '%{http_code}' -m 30 -H 'X-Rise: 1' "http://127.0.0.1:$PORT/$u"); [ "$c" = 200 ] && echo "ok   /$u" || { echo "FAIL /$u $c"; bad=1; }; done
grep -E "Traceback" "$H/log" && { bad=1; tail -20 "$H/log"; }
exit $bad
