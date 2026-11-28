#!/bin/bash
# Mac 가상 머신 켜기 (Mac 전용, 선택 기능). 처음이면 lume와 Apple 공식 macOS 설치 파일을 받아 가상 머신을 만들고,
# 창 없이 띄운 뒤 두뇌에 포트와 화면 비밀번호를 알려 줌. 앱의 "Mac 켜기" 버튼이나 터미널에서 실행.
# 진행 상황은 한 줄씩: "STEP <단계> [퍼센트]", 끝나면 "DONE", 안 되면 "FAIL <이유>".
# 저장 위치 ~/.agent-mac (바탕화면 밖: 두뇌 컨테이너에는 안 보임). 원격 통계 전송은 끔.
set -uo pipefail
R="${MACVM_DIR:-$HOME/.agent-mac}"
export LUME_TELEMETRY_ENABLED=0
PORT="${RISE_PORT:-8765}"
SHARE="${RISE_DIR:-$(cd "$(dirname "$0")/.." && pwd)}/share"
LUME_URL=https://github.com/trycua/cua/releases/download/lume-v0.7.0/lume-0.7.0-darwin-arm64.tar.gz
LUME_SHA=66ae137164f5428ef73f90994850db49f1270dec298653f9f806debe29d529fc
# macOS 26 (lume의 무인 설정 tahoe 와 맞는 판). 더 새 판은 무인 설정이 아직 안 맞음
IPSW_URL=https://updates.cdn-apple.com/2026SummerFCS/fullrestores/140-75212/A2A24B94-1FC1-45A3-93F7-C51B02AF1F4D/UniversalMac_26.6.2_25G83_Restore.ipsw
IPSW_BYTES=19772231540
fail() { echo "FAIL $1"; exit 1; }
LUME="$R/bin/lume.app/Contents/MacOS/lume"

[ "$(uname -m)" = arm64 ] || fail intel
mkdir -p "$R/bin" "$SHARE" || fail disk

# 취소 (앱의 "취소"가 이 스크립트에 TERM을 보냄): 뒤에서 돌던 내려받기·설치를 멈춤. 받던 설치 파일은 남겨 두어 다음에 이어 받고,
# 만들다 만 가상 머신은 지움 (남으면 다음에 '이미 있음'으로 보고 설치를 건너뜀). 켜는 단계부터는 멈추지 않음 (가상 머신이 망가짐)
echo $$ > "$R/start.pid"
JOB=""; PHASE=early
cancel() {
  [ "$PHASE" = late ] && return
  # 뒤에서 돌던 일과 그 자식만 끝냄 (이름으로 찾아 끝내지 않음: 같은 글자가 든 다른 프로그램까지 죽음)
  [ -n "$JOB" ] && { pkill -P "$JOB" 2>/dev/null; kill "$JOB" 2>/dev/null; }
  if [ "$PHASE" = install ]; then
    sleep 2
    "$LUME" delete rise-mac --storage "$R/vm" --force >/dev/null 2>&1
    rm -rf "$R/vm/rise-mac"
  fi
  echo "FAIL cancel"; exit 1
}
trap cancel TERM INT
trap 'rm -f "$R/start.pid"' EXIT

if [ ! -x "$LUME" ]; then
  echo "STEP lume"
  curl -fsSL -o "$R/lume.tgz" "$LUME_URL" || fail network
  echo "$LUME_SHA  $R/lume.tgz" | shasum -a 256 -c - >/dev/null || { rm -f "$R/lume.tgz"; fail checksum; }
  tar xzf "$R/lume.tgz" -C "$R/bin" lume.app && rm -f "$R/lume.tgz" || fail disk
fi

# 설치 파일이 남아 있으면 지난 설치가 끝나지 않은 것 (끝나면 지움): 만들다 만 가상 머신은 지우고 다시 설치
if [ -e "$R/macos.ipsw" ] && [ -d "$R/vm/rise-mac" ]; then
  "$LUME" delete rise-mac --storage "$R/vm" --force >/dev/null 2>&1
  rm -rf "$R/vm/rise-mac"
fi
if ! "$LUME" ls --storage "$R/vm" 2>/dev/null | grep -q '^rise-mac '; then
  # 설치 파일 + 가상 머신 디스크 ≈ 45GB가 비어 있어야 함 (이어 받기 중인 만큼은 빼고)
  have=$(stat -f %z "$R/macos.ipsw" 2>/dev/null || echo 0)
  free=$(( $(df -k "$R" | awk 'NR==2{print $4}') * 1024 ))
  [ $(( free + have )) -gt 45000000000 ] || fail space
  if [ "$have" -lt "$IPSW_BYTES" ]; then
    curl -fsSL -C - -o "$R/macos.ipsw" "$IPSW_URL" & dl=$!
    JOB=$dl
    while kill -0 $dl 2>/dev/null; do
      n=$(stat -f %z "$R/macos.ipsw" 2>/dev/null || echo 0)
      echo "STEP download $(( n * 100 / IPSW_BYTES ))"
      sleep 3
    done
    wait $dl || fail network
    JOB=""
    [ "$(stat -f %z "$R/macos.ipsw")" = "$IPSW_BYTES" ] || { rm -f "$R/macos.ipsw"; fail network; }
  fi
  echo "STEP install 0"
  mkdir -p "$R/vm"
  # 설치 끝의 확인 단계가 lume 안에서 죽을 때가(종료 코드 133) 있지만 가상 머신은 멀쩡함 → 결과는 목록으로 판단
  PHASE=install   # 뒤에서 돌리고 기다림: 앞에서 돌리면 취소 신호를 설치가 끝난 뒤에야 받음
  ( "$LUME" create rise-mac --storage "$R/vm" --ipsw "$R/macos.ipsw" --unattended tahoe \
      --cpu 4 --memory 6GB --disk-size 60GB --display 1280x800 --no-display 2>&1 |
    while IFS= read -r line; do
      case "$line" in *"Installing macOS progress="*) p=${line##*progress=}; echo "STEP install ${p%%%*}";; *[Ss]etup*|*SSH*) echo "STEP setup";; esac
    done ) & JOB=$!
  wait $JOB
  JOB=""
  "$LUME" ls --storage "$R/vm" 2>/dev/null | grep -q '^rise-mac ' || fail install
  rm -f "$R/macos.ipsw"
fi

[ -s "$R/key" ] || { (umask 077; openssl rand -hex 4 | tr -d '\n' > "$R/key") || fail disk; }
running() { "$LUME" ls --storage "$R/vm" 2>/dev/null | grep -q '^rise-mac .*running'; }
listening() { lsof -nP -iTCP:5911 -sTCP:LISTEN >/dev/null 2>&1; }
boot() {
  if ! running; then
    # 이 스크립트(앱·터미널)가 끝나도 가상 머신은 계속 돌게: 바로 끝나는 껍데기 안에서 띄워 처음부터 떼어 둠
    # (lume는 자기를 띄운 프로그램이 도중에 끝나면 가상 머신을 끔)
    ( nohup "$LUME" run rise-mac --storage "$R/vm" --display none --vnc-port 5911 --vnc-password "$(cat "$R/key")" --shared-dir "$SHARE:rw" </dev/null >"$R/run.log" 2>&1 & )
  fi
  # 화면(VNC)이 열릴 때까지 (최대 2분). 접속해서 확인하지 않음: 켜지는 중에 붙었다 끊으면 lume의 화면 서버가 가상 머신째 죽음
  for _ in $(seq 60); do listening && break; sleep 2; done
  listening || fail start
  sleep 30   # macOS가 다 뜰 때까지 (그 전에 두뇌가 화면을 확인하면 위와 같은 일이 생김)
  listening || fail start
}
PHASE=late
echo "STEP start"
boot
if [ ! -e "$R/vm/.ready" ]; then
  # 처음 한 번: 로그인 뒤 뜨는 첫 설정 화면(업데이트·Apple 계정·분석·FileVault)을 넘김. 설정값을 미리 적고 다시 켜면 화면 수가 줄고
  # (나이 확인 등), 남은 화면은 두뇌가 순서대로 눌러 넘김(macvm.first_run). 한 번 넘기면 다시 켜도 안 뜸.
  # 무인 설정이 만든 기본 계정(lume)으로 가상 머신 안에서만 실행
  echo "STEP setup"
  "$LUME" ssh rise-mac --storage "$R/vm" --timeout 120 'D=com.apple.SetupAssistant; V=$(sw_vers -productVersion); B=$(sw_vers -buildVersion)
    for k in Accessibility ActivationLock AppStore AppearanceSetup ApplePaySetup CloudSetup IntelligenceSetup LockdownMode Privacy ScreenTime SiriSetup SyncSetup SyncSetup2 TermsOfAddress TouchIDSetup TrueToneSetup UpdateSetup WalletSetup iCloudLoginForStorageServices; do defaults write $D DidSee$k -bool true; done
    for k in LastSeenCloudProductVersion LastSeenAgeRangeSelectionProductVersion LastSeenDiagnosticsProductVersion LastPreLoginTasksPerformedVersion InitialSetupProductVersion; do defaults write $D $k "$V"; done
    for k in LastSeenBuddyBuildVersion LastPreLoginTasksPerformedBuild InitialSetupBuildVersion; do defaults write $D $k "$B"; done
    defaults write $D MiniBuddyLaunchReason -int 0; defaults write $D SkipFirstLoginOptimization -bool true; defaults write $D selectedFDEEscrowType DeclinedFDE
    S() { echo lume | sudo -S -p "" "$@"; }   # 무인 설정의 기본 계정 비밀번호 (가상 머신 안에서만 씀)
    S touch /var/db/.AppleDiagnosticsSetupDone
    S defaults write /Library/Preferences/com.apple.SetupAssistant LastSeenBuddyBuildVersion "$B"
    S defaults write /Library/Preferences/com.apple.SetupAssistant LastSeenCloudProductVersion "$V"; sync' >/dev/null 2>&1 || fail setup
  "$LUME" shutdown rise-mac --storage "$R/vm" >/dev/null 2>&1   # 정상 종료: 적은 설정이 디스크에 남게
  for _ in $(seq 60); do running || break; sleep 2; done
  boot
fi
register() { curl -fsS -X POST -H "Content-Type: application/json" -H "x-rise: 1" -d "{\"port\":5911,\"password\":\"$(cat "$R/key")\"}" "http://127.0.0.1:$PORT/api/vm/mac" >/dev/null; }
register || fail brain
# 켤 때마다: 첫 설정 화면(업데이트 동의 등)이 떠 있으면 넘김 (안 떠 있으면 바로 끝남). macOS 업데이트 설정은 Apple 기본값 그대로
# (바꾸면 다음 로그인 때 동의 화면이 다시 뜸. 큰 판 올림은 기본값에서도 자동 설치되지 않음)
curl -fsS -m 700 -X POST -H "x-rise: 1" "http://127.0.0.1:$PORT/api/vm/mac/first-run" | grep -q '"ok":true' && touch "$R/vm/.ready"
echo DONE
