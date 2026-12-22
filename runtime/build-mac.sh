#!/bin/bash
# TOP G가 Docker 없이 도는 실행 환경(Mac)을 만듦: dist/runtime-mac-<arch>/  (arch: arm64 또는 x86_64, 기본은 이 Mac)
# 들어가는 것: 옮겨도 도는 Python 3.12와 패키지(두뇌·문서·표·그림), Codex(OpenAI, Apache-2.0),
#             Node 22와 문서용 패키지, 이들을 부르는 짧은 명령(bin/). 모든 컴퓨터가 여기서 만든 똑같은 파일을 씀.
# 넣지 않는 것: Claude Code(Anthropic)·Antigravity(Google)는 재배포 허락이 없음. bin/claude·bin/agy 는 처음 쓸 때 각 회사 공식
#             경로에서 받아 설치 폴더의 tools/ 에 두고 그것을 부름 (brain/topg/clis.py, 체크섬 확인).
# 경로를 적어 넣지 않음: bin/ 의 명령은 자기 위치에서 나머지를 찾으므로 폴더째 어디로 옮겨도 됨.
set -euo pipefail
cd "$(dirname "$0")/.."
ARCH="${1:-$(uname -m)}"
case "$ARCH" in arm64) PYARCH=aarch64; CODEX=aarch64; NODEARCH=arm64 ;; x86_64) PYARCH=x86_64; CODEX=x86_64; NODEARCH=x64 ;; *) echo "arch: arm64 또는 x86_64"; exit 1 ;; esac
OUT="$PWD/dist/runtime-mac-$ARCH"
TMP="$PWD/dist/.runtime-build-$ARCH"
NODE_VERSION=22.11.0
rm -rf "$OUT" "$TMP" && mkdir -p "$OUT/bin" "$TMP"
export UV_CACHE_DIR="$TMP/uvcache" UV_PYTHON_INSTALL_DIR="$TMP/py"
. runtime/extras.sh
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

say "1/5 Python 3.12 ($ARCH)"
# 손대지 않은 원본(python-build-standalone)을 받아 그대로 넣음: uv로 깔면 이 Mac의 경로가 파일 안에 박힘 (개인정보, 옮기면 깨짐)
PYURL=$(uv python list "cpython-3.12-macos-$PYARCH-none" --only-downloads --show-urls | awk 'NR==1 {print $2}')
[ -n "$PYURL" ] || { echo "Python 내려받기 주소를 못 찾음"; exit 1; }
curl -fsSL --retry 5 --retry-all-errors -o "$TMP/python.tgz" "$PYURL"
tar -xzf "$TMP/python.tgz" -C "$OUT"   # python/ 폴더가 나옴
[ -x "$OUT/python/bin/python3.12" ] || { echo "Python을 풀지 못함"; exit 1; }
uv python install -q 3.12   # 패키지를 까는 데만 쓰는 이 Mac용 Python (넣지 않음)

say "2/5 패키지"
(cd brain && uv export -q --frozen --no-dev --no-emit-project --no-hashes -o "$TMP/req.txt")
# 에이전트가 짜는 스크립트가 쓰는 라이브러리 (brain/Dockerfile 과 같은 판)
cat >> "$TMP/req.txt" <<'REQ'
mujoco==4.0.1
imageio==2.38.1
imageio-ffmpeg==0.8.1
matplotlib==3.11.2
pandas==3.1.1
openpyxl==3.1.5
python-docx==1.2.0
python-pptx==1.0.2
pypdf==7.0.1
pdfplumber==0.11.10
reportlab==5.1.0
vncdotool==1.4.2
REQ
# macOS 14 이상용 패키지로 맞춤 (TOP G가 macOS 14 이상에서만 돎. 일부 패키지는 14용만 있음)
MACOSX_DEPLOYMENT_TARGET=14.0 uv pip install -q --python-platform "$PYARCH-apple-darwin" --python-version 3.12 --target "$OUT/site" -r "$TMP/req.txt"
rm -rf "$OUT/site/bin"   # 여기 스크립트들은 만든 컴퓨터의 경로가 박혀 있음: 아래 bin/ 의 명령을 씀
# Agent SDK 패키지 안의 Claude Code는 뺌 (재배포 허락 없음). SDK는 PATH의 bin/claude 를 씀. 받을 판은 SDK의 _cli_version.py
rm -rf "$OUT/site/claude_agent_sdk/_bundled"
CLAUDE_VER=$(sed -n 's/^__cli_version__ = "\(.*\)"/\1/p' "$OUT/site/claude_agent_sdk/_cli_version.py")
[ -n "$CLAUDE_VER" ] || { echo "Agent SDK의 Claude Code 판을 못 읽음"; exit 1; }

extras "$OUT" "$TMP" "$PYARCH-apple-darwin"

say "3/5 Codex (OpenAI 공식)"
for n in codex codex-code-mode-host; do
  curl -fsSL --retry 5 --retry-all-errors -o "$TMP/$n.tgz" "https://github.com/openai/codex/releases/latest/download/$n-$CODEX-apple-darwin.tar.gz"
  tar -xzf "$TMP/$n.tgz" -C "$TMP"
done
mv "$TMP/codex-$CODEX-apple-darwin" "$OUT/bin/codex-bin"
mv "$TMP/codex-code-mode-host-$CODEX-apple-darwin" "$OUT/bin/codex-code-mode-host"
# ripgrep (MIT/Unlicense): Codex가 파일을 찾을 때 먼저 쓰는 rg. Codex 공식 설치본에는 들어 있는데 위의 낱개 파일에는 없음
case "$ARCH" in arm64) RG_SHA=24ad76777745fbff131c8fbc466742b011f925bfa4fffa2ded6def23b5b937be ;; *) RG_SHA=fc87e78f7cb3fea12d69072e7ef3b21509754717b746368fd40d88963630e2b3 ;; esac
curl -fsSL --retry 5 --retry-all-errors -o "$TMP/rg.tgz" "https://github.com/BurntSushi/ripgrep/releases/download/14.1.1/ripgrep-14.1.1-$CODEX-apple-darwin.tar.gz"
echo "$RG_SHA  $TMP/rg.tgz" | shasum -a 256 -c - >/dev/null || { echo "❌ ripgrep 체크섬이 다름"; exit 1; }
tar -xzf "$TMP/rg.tgz" -C "$TMP" && mv "$TMP/ripgrep-14.1.1-$CODEX-apple-darwin/rg" "$OUT/bin/rg"


# agent-browser (vercel-labs, Apache-2.0, 실행 파일 하나): 에이전트가 웹을 조작하는 도구. Docker 판의 에이전트 컴퓨터에 든 것과 같은 판
case "$ARCH" in arm64) AB=arm64 ;; *) AB=x64 ;; esac
curl -fsSL --retry 5 --retry-all-errors -o "$OUT/bin/agent-browser-bin" "https://github.com/vercel-labs/agent-browser/releases/download/v0.42.0/agent-browser-darwin-$AB"
chmod +x "$OUT/bin/agent-browser-bin"

# GitHub CLI (MIT): GitHub 플러그인이 씀 (Docker 판에는 이미지 안에 있었음)
case "$ARCH" in arm64) GHARCH=arm64 ;; *) GHARCH=amd64 ;; esac
gh_cli "$TMP" "$OUT/bin" "macOS_$GHARCH"

say "4/5 Node $NODE_VERSION 과 문서용 패키지"
curl -fsSL --retry 5 --retry-all-errors -o "$TMP/node.tgz" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-darwin-$NODEARCH.tar.gz"
mkdir -p "$OUT/node" && tar -xzf "$TMP/node.tgz" -C "$OUT/node" --strip-components 1
rm -rf "$OUT/node/include" "$OUT/node/share" "$OUT/node"/*.md
# 패키지는 순수 JavaScript라 이 Mac의 node로 깔아도 됨 (다른 칩용을 만들 때도)
HOSTNODE=$(command -v node || echo "$OUT/node/bin/node")
(cd "$OUT/node" && "$HOSTNODE" "$OUT/node/lib/node_modules/npm/bin/npm-cli.js" install -g --prefix "$OUT/node" --no-fund --no-audit --loglevel=error pptxgenjs docx)

say "5/5 명령 (bin/)"
# 모든 명령은 자기 위치(bin/)에서 Python·패키지·두뇌 코드를 찾음. RISE_PROG = 프로그램 폴더 (앱이 넘겨 줌)
w() { printf '#!/bin/sh\nR="$(cd "$(dirname "$0")/.." && pwd)"\n%s\n' "$2" > "$OUT/bin/$1"; chmod +x "$OUT/bin/$1"; }
PYENV='PYTHONPATH="${RISE_PROG:+$RISE_PROG/brain:}$R/site${PYTHONPATH:+:$PYTHONPATH}" PYTHONDONTWRITEBYTECODE=1'
w python3 "exec env $PYENV \"\$R/python/bin/python3.12\" \"\$@\""
cp "$OUT/bin/python3" "$OUT/bin/python"
# Claude Code·Antigravity: 설치 폴더(RISE_HOME)의 tools/ 에 없으면 공식 경로에서 받고(진행은 stderr) 부름
for n in claude agy; do
  w $n 'T="${RISE_HOME:-$HOME}/tools/'$n'"
[ -x "$T" ] || "$R/bin/python3" -m topg.clis ensure '$n' || exit 1
exec "$T" "$@"'
done
# 앱보다 새 판을 받아 두었으면(topg/clis.py update) 그것을 씀
w codex 'C="${RISE_HOME:-$HOME}/tools/codex/codex"; [ -x "$C" ] || C="$R/bin/codex-bin"
exec "$C" -c cli_auth_credentials_store=\"file\" "$@"'   # 로그인은 파일로 (앱 전용 홈 안): 사용자가 따로 쓰는 Codex와 섞이지 않음
w markitdown "exec env $PYENV \"\$R/python/bin/python3.12\" -m markitdown \"\$@\""
# NODE_PATH: 앱에 든 docx·pptxgenjs 를 어느 폴더에서 돌든 require 로 찾게 (문서 스킬)
w node 'NODE_PATH="${NODE_PATH:+$NODE_PATH:}$R/node/lib/node_modules" exec "$R/node/bin/node" "$@"'
w npm 'exec "$R/node/bin/node" "$R/node/lib/node_modules/npm/bin/npm-cli.js" "$@"'
w npx 'exec "$R/node/bin/node" "$R/node/lib/node_modules/npm/bin/npx-cli.js" "$@"'
w pnpm 'exec "$(dirname "$0")/npx" --yes pnpm@10 "$@"'
# 문서 스킬이 쓰는 Poppler 명령 (Poppler는 넣지 않고 앱에 든 pypdfium2로)
for n in pdftoppm pdftotext pdfinfo; do w $n "exec env $PYENV \"\$R/python/bin/python3.12\" -m topg.pdftools $n \"\$@\""; done
w ffmpeg "exec \"\$(env $PYENV \"\$R/python/bin/python3.12\" -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')\" \"\$@\""
w rise-changes "exec env $PYENV \"\$R/python/bin/python3.12\" \"\$RISE_PROG/brain/topg/changes.py\" \"\$@\""
w rise-recall "exec env $PYENV \"\$R/python/bin/python3.12\" \"\$RISE_PROG/brain/topg/recall.py\" \"\$@\""
w rise-stocks 'cd "${TMPDIR:-/tmp}" && exec env RISE_DSA="$R/extras/dsa" PYTHONPATH="$R/extras/stocks" PYTHONDONTWRITEBYTECODE=1 "$R/python/bin/python3.12" "$RISE_PROG/brain/topg/stocks.py" "$@"'
w sherlock 'exec env PYTHONPATH="$R/extras/web" PYTHONDONTWRITEBYTECODE=1 "$R/python/bin/python3.12" -m sherlock_project "$@"'
w agent-reach 'exec env PYTHONPATH="$R/extras/web" PYTHONDONTWRITEBYTECODE=1 "$R/python/bin/python3.12" -c "import sys; from importlib.metadata import entry_points; sys.argv[0] = \"agent-reach\"; sys.exit(next(e for e in entry_points(group=\"console_scripts\") if e.name == \"agent-reach\").load()())" "$@"'
# LibreOffice는 넣지 않음 (약 800MB). 이 Mac에 깔려 있으면 문서 스킬이 씀
w soffice 'S=/Applications/LibreOffice.app/Contents/MacOS/soffice; [ -x "$S" ] && exec "$S" "$@"; echo "LibreOffice is not installed on this computer (https://www.libreoffice.org)" >&2; exit 127'
w rise-sim "exec env $PYENV \"\$R/python/bin/python3.12\" \"\$RISE_PROG/brain/topg/topg_sim.py\" \"\$@\""
# vmrun.py 는 첫 인자로 명령 이름을 받음 (Docker 판에서는 같은 파일을 이름만 바꿔 걸어 둠)
w rise-computer "exec env $PYENV \"\$R/python/bin/python3.12\" \"\$RISE_PROG/brain/topg/vmrun.py\" rise-computer \"\$@\""
w agent-browser "exec env $PYENV \"\$R/python/bin/python3.12\" \"\$RISE_PROG/brain/topg/vmrun.py\" agent-browser \"\$@\""
# 두뇌 켜기: 앱이 이것 하나를 부름 (포트는 RISE_PORT, 이 컴퓨터 안에서만 열림)
# git: Mac에 개발자 도구가 없으면 /usr/bin/git 이 "설치할까요" 창을 띄움 → 있는 git만 부르고, 없으면 조용히 실패
w git 'for g in /opt/homebrew/bin/git /usr/local/bin/git; do [ -x "$g" ] && exec "$g" "$@"; done
if /usr/bin/xcode-select -p >/dev/null 2>&1; then exec /usr/bin/git "$@"; fi
echo "git is not installed on this Mac" >&2; exit 127'
w brain "exec env $PYENV \"\$R/python/bin/python3.12\" -m uvicorn topg.app:app --host 127.0.0.1 --port \"\${RISE_PORT:-8765}\" --timeout-graceful-shutdown 3"

# 무엇이 들어갔는지 (판 번호): 설치 화면과 문제 확인에 씀
{
  echo "built $(date -u +%Y-%m-%dT%H:%MZ) mac-$ARCH"
  echo "python $(basename "$PYURL" | sed 's/%2B/+/; s/-install_only.*//')"
  echo "node $NODE_VERSION"
  echo "claude $CLAUDE_VER (downloaded from Anthropic at first use)"
  echo "agy latest (downloaded from Google at first use)"
  [ "$ARCH" = "$(uname -m)" ] && { echo "codex $("$OUT/bin/codex-bin" --version 2>/dev/null | head -1)"; echo "$(HOME="$TMP" AGENT_BROWSER_NO_VERSION_CHECK=1 "$OUT/bin/agent-browser-bin" --version 2>/dev/null | head -1)"; }
} > "$OUT/VERSIONS"
find "$OUT" -name "__pycache__" -type d -prune -exec rm -rf {} +
rm -rf "$TMP"
# 이 Mac의 경로나 이름이 들어가면 안 됨 (지인에게 가는 파일)
# head 로 바로 자르면 pipefail 때문에 여섯 개가 넘을 때 검사가 통과해 버림: 다 받은 뒤 봄. 자동 점검 컴퓨터(CI)의 계정 이름은 남의 빌드에도 있어 건너뜀
hits=$([ -n "${CI:-}" ] || grep -r -l -a -E "$(id -un)|$HOME" "$OUT" || true)
if [ -n "$hits" ]; then head -5 <<<"$hits"; echo "❌ 위 파일에 이 Mac의 경로가 들어 있음"; exit 1; fi
du -sh "$OUT" | cut -f1 | sed "s/^/크기: /"
cat "$OUT/VERSIONS"
echo "✅ $OUT"
