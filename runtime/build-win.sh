#!/bin/bash
# TOP G가 Docker·WSL 없이 도는 실행 환경(Windows x64)을 만듦: dist/runtime-win-x64/  (Mac에서 만듦. Windows 프로그램을 돌리지는 않음)
# 들어가는 것: 옮겨도 도는 Python 3.12와 패키지, Codex(OpenAI, Apache-2.0), agent-browser(Apache-2.0), Node 22와 문서용 패키지,
#             Git for Windows 휴대용(GPL-2.0: bash·git·grep·find. Claude Code가 명령을 돌릴 때 이 bash를 씀).
# 넣지 않는 것: Claude Code·Antigravity는 재배포 허락이 없음. 처음 쓸 때 각 회사 공식 경로에서 받음 (brain/topg/clis.py)
# 자리: 앱 폴더\runtime\ (이것) 과 앱 폴더\program\ (두뇌 코드). python/…/topg.pth 가 둘을 상대 경로로 이으므로 앱 폴더째 어디로 옮겨도 됨.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$PWD/dist/runtime-win-x64"
TMP="$PWD/dist/.runtime-build-win"
NODE_VERSION=22.11.0
GIT_TAG=v2.56.1.windows.2 GIT_FILE=Git-2.56.1.2-64-bit.tar.bz2
GIT_SHA=72af905d9b890c0d3f9d5107dad790cc9a6218d9fd66514556cb790e5ea91875
rm -rf "$OUT" "$TMP" && mkdir -p "$OUT/bin" "$TMP"
export UV_CACHE_DIR="$TMP/uvcache" UV_PYTHON_INSTALL_DIR="$TMP/py"
. runtime/extras.sh
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
get() { curl -fsSL --retry 5 --retry-all-errors -o "$1" "$2"; }

say "1/5 Python 3.12"
PYURL=$(uv python list "cpython-3.12-windows-x86_64-none" --only-downloads --show-urls | awk 'NR==1 {print $2}')
[ -n "$PYURL" ] || { echo "Python 내려받기 주소를 못 찾음"; exit 1; }
get "$TMP/python.tgz" "$PYURL"
tar -xzf "$TMP/python.tgz" -C "$OUT"
[ -f "$OUT/python/python.exe" ] || { echo "Python을 풀지 못함"; exit 1; }
uv python install -q 3.12   # 패키지를 까는 데만 쓰는 이 Mac용 Python (넣지 않음)

say "2/5 패키지"
(cd brain && uv export -q --frozen --no-dev --no-emit-project --no-hashes -o "$TMP/req.txt")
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
tzdata
pywinpty
psutil
REQ
uv pip install -q --python-platform x86_64-pc-windows-msvc --python-version 3.12 --only-binary :all: --no-binary vncdotool --target "$OUT/site" -r "$TMP/req.txt"
rm -rf "$OUT/site/bin" "$OUT/site/Scripts" "$OUT/site/claude_agent_sdk/_bundled"   # 만든 컴퓨터의 경로가 박힌 스크립트, 재배포 허락이 없는 Claude Code
if find "$OUT/site" \( -name '*.so' -o -name '*.dylib' \) | grep .; then echo "❌ Windows용이 아닌 패키지가 섞임"; exit 1; fi
# 환경 변수(PYTHONPATH) 대신 .pth: 사용자의 다른 Python에 영향을 주지 않음
# addsitedir: site 안의 .pth(pywin32의 DLL 자리 등)까지 읽게 함. 줄만 적으면 그 안의 .pth는 안 읽힘
cat > "$OUT/python/Lib/site-packages/topg.pth" <<'PTH'
import os, site, sys; site.addsitedir(os.path.normpath(os.path.join(sys.prefix, "..", "site")))
../../../../program/brain
PTH

extras "$OUT" "$TMP" x86_64-pc-windows-msvc
find "$OUT/extras" \( -name '*.so' -o -name '*.dylib' \) -delete   # py_mini_racer가 다른 컴퓨터용을 같이 배포함

say "3/5 Codex · agent-browser"
for n in codex codex-code-mode-host codex-command-runner codex-windows-sandbox-setup; do
  get "$TMP/$n.tgz" "https://github.com/openai/codex/releases/latest/download/$n-x86_64-pc-windows-msvc.exe.tar.gz"
  tar -xzf "$TMP/$n.tgz" -C "$TMP"
  mv "$TMP/$n-x86_64-pc-windows-msvc.exe" "$OUT/bin/$n.exe"
done
# ripgrep (MIT/Unlicense): Codex가 파일을 찾을 때 먼저 쓰는 rg (build-mac.sh와 같은 판)
get "$TMP/rg.zip" "https://github.com/BurntSushi/ripgrep/releases/download/14.1.1/ripgrep-14.1.1-x86_64-pc-windows-msvc.zip"
echo "d0f534024c42afd6cb4d38907c25cd2b249b79bbe6cc1dbee8e3e37c2b6e25a1  $TMP/rg.zip" | shasum -a 256 -c - >/dev/null || { echo "❌ ripgrep 체크섬이 다름"; exit 1; }
unzip -q "$TMP/rg.zip" -d "$TMP" && mv "$TMP/ripgrep-14.1.1-x86_64-pc-windows-msvc/rg.exe" "$OUT/bin/rg.exe"
get "$OUT/bin/agent-browser-bin.exe" "https://github.com/vercel-labs/agent-browser/releases/download/v0.42.0/agent-browser-win32-x64.exe"

# GitHub CLI (MIT): GitHub 플러그인이 씀 (Docker 판에는 이미지 안에 있었음)
gh_cli "$TMP" "$OUT/bin" windows_amd64

say "4/5 Node $NODE_VERSION · Git for Windows"
get "$TMP/node.zip" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-win-x64.zip"
unzip -q "$TMP/node.zip" -d "$TMP" && mv "$TMP/node-v$NODE_VERSION-win-x64" "$OUT/node"
# 패키지는 순수 JavaScript라 이 Mac의 npm으로 깔아도 됨. Windows의 전역 패키지 자리는 node\node_modules
npm install --prefix "$TMP/npm" --ignore-scripts --no-fund --no-audit --loglevel=error pptxgenjs docx
cp -R "$TMP/npm/node_modules/." "$OUT/node/node_modules/" && rm -rf "$OUT/node/node_modules/.bin" "$OUT/node/node_modules/.package-lock.json"
get "$TMP/git.tar.bz2" "https://github.com/git-for-windows/git/releases/download/$GIT_TAG/$GIT_FILE"
echo "$GIT_SHA  $TMP/git.tar.bz2" | shasum -a 256 -c - >/dev/null || { echo "❌ Git for Windows 체크섬이 다름"; exit 1; }
mkdir -p "$OUT/git" && tar -xf "$TMP/git.tar.bz2" -C "$OUT/git"
find "$OUT/git" -type l -delete   # /dev/fd 같은 연결: msys가 스스로 만듦 (Windows 압축에는 못 넣음)
mkdir -p "$OUT/git/tmp" "$OUT/git/dev"
[ -f "$OUT/git/usr/bin/bash.exe" ] && [ -f "$OUT/git/bin/bash.exe" ] || { echo "❌ bash가 없음"; exit 1; }

say "5/5 명령 (bin/)"
# 에이전트의 명령은 bash에서 돎: 확장자 없는 sh 스크립트를 씀. 두뇌(Python)와 앱은 winos.argv() 로 실행 파일을 바로 부름
w() { printf '#!/bin/sh\nR="$(cd "$(dirname "$0")/.." && pwd)"\n%s\n' "$2" > "$OUT/bin/$1"; chmod +x "$OUT/bin/$1"; }
w python3 'exec "$R/python/python.exe" "$@"'
cp "$OUT/bin/python3" "$OUT/bin/python"
for n in claude agy; do w $n 'exec "$R/python/python.exe" -m topg.clis run '$n' "$@"'; done
w markitdown 'exec "$R/python/python.exe" -m markitdown "$@"'
w node 'NODE_PATH="$(cygpath -w "$R/node/node_modules")" exec "$R/node/node.exe" "$@"'   # 앱에 든 docx·pptxgenjs 를 어느 폴더에서 돌든 require 로 찾게
w npm 'exec "$R/node/node.exe" "$R/node/node_modules/npm/bin/npm-cli.js" "$@"'
w npx 'exec "$R/node/node.exe" "$R/node/node_modules/npm/bin/npx-cli.js" "$@"'
w pnpm 'exec "$(dirname "$0")/npx" --yes pnpm@10 "$@"'
for n in pdftoppm pdftotext pdfinfo; do w $n 'exec "$R/python/python.exe" -m topg.pdftools '$n' "$@"'; done
w ffmpeg 'exec "$("$R/python/python.exe" -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())" | tr -d "\r")" "$@"'
w rise-changes 'exec "$R/python/python.exe" "$R/../program/brain/topg/changes.py" "$@"'
w rise-recall 'exec "$R/python/python.exe" "$R/../program/brain/topg/recall.py" "$@"'
w rise-stocks 'export RISE_DSA="$(cygpath -m "$R/extras/dsa")" PYTHONPATH="$(cygpath -w "$R/extras/stocks")"; cd "${TEMP:-/tmp}" && exec "$R/python/python.exe" "$(cygpath -w "$R/../program/brain/topg/stocks.py")" "$@"'
w sherlock 'export PYTHONPATH="$(cygpath -w "$R/extras/web")"; exec "$R/python/python.exe" -m sherlock_project "$@"'
w agent-reach 'export PYTHONPATH="$(cygpath -w "$R/extras/web")"; exec "$R/python/python.exe" -c "import sys; from importlib.metadata import entry_points; sys.argv[0] = \"agent-reach\"; sys.exit(next(e for e in entry_points(group=\"console_scripts\") if e.name == \"agent-reach\").load()())" "$@"'
w rise-sim 'exec "$R/python/python.exe" "$R/../program/brain/topg/topg_sim.py" "$@"'
w agent-browser 'exec "$R/python/python.exe" "$R/../program/brain/topg/vmrun.py" agent-browser "$@"'

{
  echo "built $(date -u +%Y-%m-%dT%H:%MZ) win-x64"
  echo "python $(basename "$PYURL" | sed 's/%2B/+/; s/-install_only.*//')"
  echo "node $NODE_VERSION"
  echo "git $GIT_TAG"
  echo "claude $(sed -n 's/^__cli_version__ = "\(.*\)"/\1/p' "$OUT/site/claude_agent_sdk/_cli_version.py") (downloaded from Anthropic at first use)"
  echo "agy latest (downloaded from Google at first use)"
} > "$OUT/VERSIONS"
find "$OUT" -name "__pycache__" -type d -prune -exec rm -rf {} +
rm -rf "$TMP"
# head 로 바로 자르면 pipefail 때문에 여섯 개가 넘을 때 검사가 통과해 버림: 다 받은 뒤 봄. 자동 점검 컴퓨터(CI)의 계정 이름은 남의 빌드에도 있어 건너뜀
hits=$([ -n "${CI:-}" ] || grep -r -l -a -F "$HOME" "$OUT" || true)
if [ -n "$hits" ]; then head -5 <<<"$hits"; echo "❌ 위 파일에 이 Mac의 경로가 들어 있음"; exit 1; fi
du -sh "$OUT" | cut -f1 | sed "s/^/크기: /"
cat "$OUT/VERSIONS"
echo "✅ $OUT"
