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
  [ "$code" = 0 ] || printf '\n\033[1mSetup stopped here: %s\033[0m\nTo try again, open the TOP G app again or paste the same line again. Finished steps are skipped.\n' "$STEP"
}
trap finish EXIT

say "1/6 Copying TOP G files to $DEST"
mkdir -p "$DEST"
rsync -a --exclude vault --exclude data --exclude trash --exclude connect --exclude share --exclude .env "$PROG/" "$DEST/"
# 화면·스킬의 .js 파일은 메일이 막아서 앱 안에 한 묶음(js-files.tar)으로 들어 있음: 여기서 풂
if [ -f "$DEST/js-files.tar" ]; then   # 못 풀면 빈 화면이 되므로 조용히 넘어가지 않음
  tar -xf "$DEST/js-files.tar" -C "$DEST" || { echo "Could not unpack the TOP G files. Paste the same line again."; exit 1; }
  rm -f "$DEST/js-files.tar"
fi
mkdir -p "$DEST/vault" "$DEST/data" "$DEST/trash" "$DEST/connect" "$DEST/share"

say "2/6 Docker Desktop (where the TOP G brain runs)"
if [ ! -d /Applications/Docker.app ]; then
  echo "Downloading Docker Desktop (about 600 MB)..."
  # 끊겨도 이어 받음 (3번까지). 그래도 안 되면 무엇을 할지 한 줄로 알리고 멈춤
  curl -fL --retry 3 --retry-delay 3 -C - --progress-bar -o /tmp/rise-docker.dmg "https://desktop.docker.com/mac/main/$ARCH/Docker.dmg" \
    || { echo; echo "Docker Desktop download failed. Check the internet connection and paste the same line again."; exit 1; }
  cleanup   # 지난번에 꺼내지 못한 것이 남아 있으면 먼저 꺼냄
  hdiutil attach -nobrowse -quiet /tmp/rise-docker.dmg -mountpoint /tmp/rise-dmg \
    || { rm -f /tmp/rise-docker.dmg; echo "The Docker download would not open. Try again to download it fresh."; exit 1; }
  id -Gn | grep -qw admin || { echo "Installing Docker needs an administrator account on this Mac. Log in as an administrator and try again."; exit 1; }
  echo "Enter this Mac's password to install (it stays hidden as you type)."
  # 설치 프로그램이나 꺼내기가 실패로 끝나도 여기서 말없이 멈추지 않음 (지인 Mac에서 비밀번호 입력 직후 그대로 끝났음): 결과는 앱이 깔렸는지로 봄
  sudo /tmp/rise-dmg/Docker.app/Contents/MacOS/install --accept-license --user="$USER" || true
  cleanup
  if [ ! -d /Applications/Docker.app ]; then
    echo "Docker Desktop did not install. Check the Mac password and try again."
    echo "If it keeps failing, install Docker Desktop from https://www.docker.com/products/docker-desktop/ yourself, then try again."
    exit 1
  fi
  rm -f /tmp/rise-docker.dmg
fi
OK=1
if ! docker info >/dev/null 2>&1; then
  open -ga Docker   # 뒤에서 켬 (설치할 때 --user로 권한 설정을 미리 해 둬서 보통은 아무것도 묻지 않음)
  printf "Waiting for Docker to start"
  for i in $(seq 1 200); do
    docker info >/dev/null 2>&1 && break
    if [ "$i" = 30 ]; then   # 1분 반이 지나도 안 켜지면 Docker가 뭔가 묻고 있는 것: 그 창을 앞으로
      open -a Docker; printf "\nPlease click OK (or enter your password) in the Docker window.\n"
    fi
    printf "."; sleep 3
  done; echo
  docker info >/dev/null 2>&1 || { OK=0; echo "Docker is not running yet. Setup finishes the rest, and the TOP G app continues once Docker starts."; }
fi

say "3/6 Obsidian (shows the memory as a graph of linked notes)"
if [ ! -d /Applications/Obsidian.app ]; then  # 없어도 TOP G는 돌아서, 받지 못하면 건너뜀
  url=$(curl -fsSL https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest | grep -oE 'https://[^"]+/Obsidian-[0-9.]+(-universal)?\.dmg' | head -1 || true)
  [ -n "$url" ] && curl -fL --progress-bar -o /tmp/rise-obsidian.dmg "$url" \
    && hdiutil attach -nobrowse -quiet /tmp/rise-obsidian.dmg -mountpoint /tmp/rise-dmg \
    && cp -R /tmp/rise-dmg/Obsidian.app /Applications/ || echo "Skipped Obsidian"
  hdiutil detach -quiet /tmp/rise-dmg 2>/dev/null || true; rm -f /tmp/rise-obsidian.dmg
fi

say "4/6 Settings"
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

say "5/6 Starting the TOP G brain (about 10 minutes the first time; keep this window open)"
if [ "$OK" = 1 ]; then
  # 한 번만 만듦 (예전에는 첫 시도가 실패하면 10분 넘는 빌드를 한 번 더 했고, 첫 오류는 숨겨짐). 진행 줄만 숨기는 옵션은 되는 판에서만
  PQ=""; docker compose --progress quiet version >/dev/null 2>&1 && PQ="--progress quiet"
  (cd "$DEST" && docker compose $PQ up -d --build) \
    || echo "The brain is not ready yet. The TOP G app tries again when it opens."   # 실패해도 멈추지 않음: 앱 설치까지 마저 함
  printf "Waiting for TOP G to be ready"
  for i in $(seq 1 60); do curl -fs "http://127.0.0.1:$PORT/api/settings" >/dev/null && break; printf "."; sleep 2; done; echo
fi

say "6/6 TOP G app"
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
say "Setup is done. When the TOP G app opens, follow the first steps. You can close this window."
