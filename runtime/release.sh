#!/bin/bash
# 새 판 내기 (이 Mac에서): main에 푸시한 뒤 ./runtime/release.sh
# 깨끗한 사본에서 시험 → Mac·Windows 설치 파일 만들기 → 초안으로 올리기까지. 공개는 마지막에 알려 주는 한 줄로 따로 함.
# 설명글: 지난 판 뒤의 커밋 글. 'Internal:'로 시작하는 커밋은 뺌.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=$PWD; REPO=YeongsangJo/topg
say() { printf '\n%s  %s\n' "$(date +%H:%M)" "$*"; }
git fetch -q --tags origin main
[ -z "$(git status --porcelain)" ] && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "커밋하고 main에 푸시한 뒤에 돌리세요"; exit 1; }
[ -f .private-words ] || { echo ".private-words 가 없음: 개인정보 검사를 못 하므로 멈춤"; exit 1; }
last=$(gh release view --repo $REPO --json tagName -q .tagName); sha=$(git rev-parse HEAD)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
git clone -q "$SRC" "$W/topg" && cp .private-words "$W/topg/"
[ ! -x app/bin/whisper-server ] || cp -R app/bin "$W/topg/app/"
cd "$W/topg"
v=$(python3 runtime/next-version.py "$last"); say "$v 만들기 (지난 판 $last)"

pids=()
for t in council importer update work loop noca noca_model noca_bar talk; do uv run -q --project brain --frozen --with httpx --with playwright --python 3.12 python "brain/tests/test_$t.py" > "$W/$t.log" 2>&1 & pids+=("$!:$t"); done
./app/test.sh > "$W/app.log" 2>&1 & pids+=("$!:app")   # 실제 화면에서 하는 시험(./app/test.sh screen)은 여기서 돌지 않음: 손을 떼고 있어야 해서 따로
nice ./runtime/build-mac.sh arm64 > "$W/mac.log" 2>&1 & pids+=("$!:mac")
nice ./runtime/build-win.sh > "$W/win.log" 2>&1 & pids+=("$!:win")
bad=""; for p in "${pids[@]}"; do wait "${p%%:*}" || { bad="$bad ${p#*:}"; tail -20 "$W/${p#*:}.log"; }; done
[ -z "$bad" ] || { echo "❌ 실패:$bad"; exit 1; }
say "시험 통과, 실행 환경 준비됨"
OFFLINE=1 ./runtime/tests/smoke-mac.sh > "$W/smoke.log" 2>&1 || { grep -v '^ok' "$W/smoke.log"; echo "❌ Mac 점검 실패"; exit 1; }
DOTNET="${DOTNET:-$HOME/.dotnet/dotnet}" nice ./make-zips.sh > "$W/zips.log" 2>&1 || { tail -20 "$W/zips.log"; echo "❌ 설치 파일 만들기 실패"; exit 1; }

mkdir "$W/chk" && ditto -x -k dist/release/TOP-G-Mac-AppleSilicon.zip "$W/chk"
a="$W/chk/TOP G-Mac/TOP G.app"
codesign --verify --deep "$a"
[ "$(plutil -extract CFBundleShortVersionString raw "$a/Contents/Info.plist")" = "$v" ]
[ "$(lipo -archs "$a/Contents/MacOS/TOPG")" = "x86_64 arm64" ]
[ -x "$a/Contents/Resources/runtime/bin/rg" ] && [ -x "$a/Contents/Resources/whisper-server" ] && [ -f "$W/chk/TOP G-Mac/install.sh" ]
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u "$a" 2>/dev/null || true
say "설치 파일 두 개 완성, 올리는 중"

{ echo "**What changed**"; echo
  git log --reverse --no-merges --invert-grep --grep='^Internal:' --format='%s%n%b' "$last..HEAD" | grep -viE '^(co-authored-by|signed-off-by):' | sed -E '/^$/d; s/^Version [0-9.]+: //; s/^([^-])/- \1/'
  cat .github/release-notes-end.md; } > "$W/notes.md"
gh release create "v$v" --repo $REPO --draft --target "$sha" --title "TOP G $v" --notes-file "$W/notes.md" dist/release/TOP-G-Mac-AppleSilicon.zip dist/release/TOP-G-Windows.zip >/dev/null
[ "$(gh release view "v$v" --repo $REPO --json assets -q '.assets[].digest' | sort)" = "$(shasum -a 256 dist/release/*.zip | awk '{print "sha256:"$1}' | sort)" ] || { echo "❌ 올라간 파일이 만든 것과 다름 (초안으로 남김)"; exit 1; }
say "$v 초안을 올림. 공개: gh release edit v$v --repo $REPO --draft=false --latest"
echo "       Windows에서 먼저 설치해 보고 통과하면 공개: gh workflow run windows.yml --repo $REPO -f tag=v$v"
