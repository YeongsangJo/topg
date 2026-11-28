#!/bin/bash
# TOP G 설치 (Mac): TOP G.app을 처음 열면(또는 새 판이면) 앱이 이 스크립트를 터미널에서 돌림. 처음 한 번 컴퓨터 비밀번호를 물어요 (Docker 설치).
# 하는 일: TOP G 파일을 ~/TOP G 에 두기 → Docker Desktop·Obsidian 설치(없을 때만) → TOP G 두뇌 시작 → TOP G 앱 설치·열기
# 다시 실행해도 괜찮아요: 기억(vault)·대화(data)·설정(.env)은 그대로 두고 프로그램만 새로 바꿔요.
set -euo pipefail
PROG="$(cd "$(dirname "$0")/.." && pwd)"                      # 프로그램 (TOP G.app/Contents/Resources/program)
APPSRC="${RISE_APP_SRC:-$(cd "$PROG/../../.." && pwd)}"         # TOP G.app
DEST="${RISE_DIR:-$HOME/TOP G}"
PORT="${RISE_PORT:-8765}"
APPS="${RISE_APP_DIR:-$HOME/Applications}"
export PATH="/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
ARCH=$([ "$(uname -m)" = arm64 ] && echo arm64 || echo amd64)
STEP=""
say() { STEP="$*"; printf '\n\033[1m%s\033[0m\n' "$*"; }
cleanup() { hdiutil detach -quiet /tmp/rise-dmg 2>/dev/null || hdiutil detach -quiet -force /tmp/rise-dmg 2>/dev/null || true; }
# 중간에 멈추면 어디서 멈췄는지와 다시 하는 법을 꼭 알림 (예전에는 말없이 끝나서 창에 [프로세스 완료됨]만 남았음)
finish() {
  code=$?
  cleanup
  [ "$code" = 0 ] || printf '\n\033[1m설치가 여기서 멈췄어요: %s\033[0m\n다시 하려면 TOP G 앱을 다시 열거나 같은 명령을 다시 붙여 넣으세요. 이미 된 부분은 건너뛰어요.\n' "$STEP"
}
trap finish EXIT

say "1/6 TOP G 파일을 $DEST 에 두는 중"
mkdir -p "$DEST"
rsync -a --exclude vault --exclude data --exclude trash --exclude connect --exclude share --exclude .env "$PROG/" "$DEST/"
# 화면·스킬의 .js 파일은 메일이 막아서 앱 안에 한 묶음(js-files.tar)으로 들어 있음: 여기서 풂
if [ -f "$DEST/js-files.tar" ]; then   # 못 풀면 빈 화면이 되므로 조용히 넘어가지 않음
  tar -xf "$DEST/js-files.tar" -C "$DEST" || { echo "TOP G 파일 풀기 실패. 같은 명령을 다시 붙여 넣어 주세요."; exit 1; }
  rm -f "$DEST/js-files.tar"
fi
mkdir -p "$DEST/vault" "$DEST/data" "$DEST/trash" "$DEST/connect" "$DEST/share"

say "2/6 Docker Desktop (TOP G의 두뇌가 도는 곳)"
if [ ! -d /Applications/Docker.app ]; then
  echo "Docker Desktop 내려받는 중 (약 600MB)…"
  # 끊겨도 이어 받음 (3번까지). 그래도 안 되면 무엇을 할지 한 줄로 알리고 멈춤
  curl -fL --retry 3 --retry-delay 3 -C - --progress-bar -o /tmp/rise-docker.dmg "https://desktop.docker.com/mac/main/$ARCH/Docker.dmg" \
    || { echo; echo "Docker Desktop 내려받기 실패. 인터넷을 확인하고 같은 명령을 다시 붙여 넣어 주세요."; exit 1; }
  cleanup   # 지난번에 꺼내지 못한 것이 남아 있으면 먼저 꺼냄
  hdiutil attach -nobrowse -quiet /tmp/rise-docker.dmg -mountpoint /tmp/rise-dmg \
    || { rm -f /tmp/rise-docker.dmg; echo "받은 Docker 파일이 열리지 않아요. 다시 하면 새로 받아요."; exit 1; }
  id -Gn | grep -qw admin || { echo "Docker 설치에는 이 Mac의 관리자 계정이 필요해요. 관리자 계정으로 로그인해서 다시 해 주세요."; exit 1; }
  echo "설치하려면 이 Mac의 비밀번호가 필요해요 (입력해도 화면에 안 보여요)."
  # 설치 프로그램이나 꺼내기가 실패로 끝나도 여기서 말없이 멈추지 않음 (지인 Mac에서 비밀번호 입력 직후 그대로 끝났음): 결과는 앱이 깔렸는지로 봄
  sudo /tmp/rise-dmg/Docker.app/Contents/MacOS/install --accept-license --user="$USER" || true
  cleanup
  if [ ! -d /Applications/Docker.app ]; then
    echo "Docker Desktop이 설치되지 않았어요. Mac 비밀번호가 맞는지 확인하고 다시 해 주세요."
    echo "계속 안 되면 https://www.docker.com/products/docker-desktop/ 에서 직접 설치한 뒤 다시 해 주세요."
    exit 1
  fi
  rm -f /tmp/rise-docker.dmg
fi
OK=1
if ! docker info >/dev/null 2>&1; then
  open -ga Docker   # 뒤에서 켬 (설치할 때 --user로 권한 설정을 미리 해 둬서 보통은 아무것도 묻지 않음)
  printf "Docker 켜지기를 기다리는 중"
  for i in $(seq 1 200); do
    docker info >/dev/null 2>&1 && break
    if [ "$i" = 30 ]; then   # 1분 반이 지나도 안 켜지면 Docker가 뭔가 묻고 있는 것: 그 창을 앞으로
      open -a Docker; printf "\nDocker 창에서 확인(또는 비밀번호)을 눌러 주세요.\n"
    fi
    printf "."; sleep 3
  done; echo
  docker info >/dev/null 2>&1 || { OK=0; echo "Docker가 아직 켜지지 않음. 나머지를 마저 설치하고, TOP G 앱이 열리면 Docker가 켜지는 대로 이어서 해요."; }
fi

say "3/6 Obsidian (기억을 점으로 이어진 그래프로 보는 앱)"
if [ ! -d /Applications/Obsidian.app ]; then  # 없어도 TOP G는 돌아서, 받지 못하면 건너뜀
  url=$(curl -fsSL https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest | grep -oE 'https://[^"]+/Obsidian-[0-9.]+(-universal)?\.dmg' | head -1 || true)
  [ -n "$url" ] && curl -fL --progress-bar -o /tmp/rise-obsidian.dmg "$url" \
    && hdiutil attach -nobrowse -quiet /tmp/rise-obsidian.dmg -mountpoint /tmp/rise-dmg \
    && cp -R /tmp/rise-dmg/Obsidian.app /Applications/ || echo "Obsidian 건너뜀"
  hdiutil detach -quiet /tmp/rise-dmg 2>/dev/null || true; rm -f /tmp/rise-obsidian.dmg
fi

say "4/6 설정"
busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
if [ ! -f "$DEST/.env" ]; then
  while busy "$PORT"; do PORT=$((PORT + 1)); done   # 다른 프로그램이 쓰는 포트면 다음 빈 포트로
  if busy 1455; then   # ChatGPT 로그인이 돌아오는 포트를 다른 프로그램이 쓰면 그 포트는 열지 않음
    printf 'services:\n  rise:\n    ports: !override\n      - "127.0.0.1:${RISE_PORT:-8765}:8765"\n' > "$DEST/compose.override.yaml"
  fi
  cat > "$DEST/.env" <<ENV
RISE_HOME=$DEST
HOST_HOME=$HOME
HOST_DESKTOP=$HOME/Desktop
RISE_PORT=$PORT
TZ=$(readlink /etc/localtime | sed 's#.*/zoneinfo/##')
ENV
fi
PORT=$(sed -n 's/^RISE_PORT=//p' "$DEST/.env")   # 다시 설치(새 판)할 때는 처음 고른 포트 그대로
[ -x "$DEST/mounts.sh" ] && "$DEST/mounts.sh" >/dev/null || true   # 내 폴더 전부를 두뇌에 연결 (읽기 전용. 앱이 켤 때마다 다시 맞춤)
export RISE_PORT=$PORT   # docker compose는 .env보다 환경 변수를 먼저 봄 (앱이 넘긴 8765가 남아 있으면 그 포트로 열려 부딪힘)
if [ ! -x "$HOME/.local/bin/uv" ]; then  # 음성(말로 묻기·소리로 답하기)이 쓰는 uv. 목소리 모델은 처음 말할 때 내려받음
  curl -LsSf https://astral.sh/uv/install.sh | sh >/dev/null 2>&1 || true
fi
# Mac 화면 조작 도구(Peekaboo)와 받아쓰기 모델은 TOP G 앱이 스스로 받음 (Homebrew 없이)

say "5/6 TOP G 두뇌를 켜는 중 (처음엔 10분쯤 걸림 · 이 창을 닫지 말 것)"
if [ "$OK" = 1 ]; then
  # 한 번만 만듦 (예전에는 첫 시도가 실패하면 10분 넘는 빌드를 한 번 더 했고, 첫 오류는 숨겨짐). 진행 줄만 숨기는 옵션은 되는 판에서만
  PQ=""; docker compose --progress quiet version >/dev/null 2>&1 && PQ="--progress quiet"
  (cd "$DEST" && docker compose $PQ up -d --build) \
    || echo "두뇌 준비 안 됨. TOP G 앱이 열리면 이어서 다시 해요."   # 실패해도 멈추지 않음: 앱 설치까지 마저 함
  printf "TOP G 준비를 기다리는 중"
  for i in $(seq 1 60); do curl -fs "http://127.0.0.1:$PORT/api/settings" >/dev/null && break; printf "."; sleep 2; done; echo
fi

say "6/6 TOP G 앱"
mkdir -p "$APPS"
if [ "$APPSRC" != "$APPS/TOP G.app" ]; then
  pkill -f "$APPS/TOP G.app/Contents/MacOS/" 2>/dev/null && sleep 1   # 켜져 있는 예전 판을 닫아야 새 판이 열림 (아니면 예전 앱이 앞으로 나옴)
  rm -rf "$APPS/TOP G.app"; ditto "$APPSRC" "$APPS/TOP G.app"
fi
defaults write local.rise.friends riseDir "$DEST"   # 앱이 두뇌를 깨우고 새 판인지 볼 곳
cp "$PROG/VERSION" "$DEST/.version"   # 파일 설치는 끝남. 두뇌가 아직이면 앱이 열 때마다 Docker를 깨워 이어서 켬 (설치를 다시 돌리지 않음)
if [ "$PORT" = 8765 ]; then defaults delete local.rise.friends riseURL 2>/dev/null || true; else defaults write local.rise.friends riseURL "http://127.0.0.1:$PORT"; fi  # 앱이 찾아갈 주소
xattr -dr com.apple.quarantine "$APPS/TOP G.app" 2>/dev/null || true
[ -n "${RISE_NO_OPEN:-}" ] || open "$APPS/TOP G.app"
say "설치가 끝났어요. TOP G 앱이 열리면 처음 안내를 따라가세요. 이 창은 닫아도 돼요."
