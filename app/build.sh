#!/bin/bash
# TOP G.app 만들기 (Mac 앱): ./app/build.sh  →  app/build/TOP G.app
set -e
cd "$(dirname "$0")"
out="build/TOP G.app"
rm -rf build && mkdir -p "$out/Contents/MacOS" "$out/Contents/Resources"
# 지인 Mac: Apple 칩·Intel 모두, macOS 14부터 (대상을 안 적으면 이 Mac의 macOS 판에서만 열림)
for a in arm64 x86_64; do swiftc -O -swift-version 5 -target $a-apple-macos14.0 -o "build/TOPG-$a" TOPG.swift; done
lipo -create build/TOPG-arm64 build/TOPG-x86_64 -output "$out/Contents/MacOS/TOPG" && rm build/TOPG-arm64 build/TOPG-x86_64
cp Info.plist "$out/Contents/" && cp logo/TOPG.icns tts_server.py "$out/Contents/Resources/"
mkdir -p "$out/Contents/Resources/term" && cp term/xterm.css "$out/Contents/Resources/term/"
python3 - term/term.html "$out/Contents/Resources/term/term.html" <<'PY'   # 메일 첨부가 .js를 막아서 HTML 안으로
import sys, pathlib
h = pathlib.Path(sys.argv[1]).read_text()
for js in ("xterm.js", "addon-fit.js"):
    h = h.replace(f'<script src="{js}"></script>', "<script>" + (pathlib.Path("term") / js).read_text() + "</script>")
pathlib.Path(sys.argv[2]).write_text(h)
PY
prog="$out/Contents/Resources/program"   # 설치할 프로그램 (앱을 처음 열면 ~/TOP G 에 설치)
mkdir -p "$prog"
(cd .. && git ls-files -co --exclude-standard | grep -v -E '^(app/|app-win/|dist/|make-zips\.sh|make-public\.sh|README\.md|INSTALL\.md|RELEASING\.md|\.private-words|SHARE-PLAN\.md|install/(windows|README|topg\.ico))' \
  | while IFS= read -r f; do [ -e "$f" ] && echo "$f"; done | rsync -a --files-from=- ./ "app/$prog/")
clang -dynamiclib -arch arm64 -mmacosx-version-min=14.0 -framework CoreGraphics -O2 -o "$prog/brain/topg/noca/loop.dylib" "$prog/brain/topg/noca/loop.c"   # NOCA의 조작 프로그램을 이 Mac 안에서만 열리게, 화면은 Claude가 줄이지 않는 크기로 찍게 (Apple 칩만)
if [ -n "${RUNTIME:-}" ]; then
  # Docker 없는 판 (RUNTIME=runtime/build-mac.sh 가 만든 폴더): 실행 환경을 앱 안에 넣음. 프로그램은 앱 안에서 바로 돎
  # (설치 폴더로 풀지 않으므로 .js 를 묶지 않음. 이 크기는 메일로 못 보내서 메일 규칙도 상관없음)
  [ -x "$RUNTIME/bin/brain" ] || { echo "실행 환경이 아님: $RUNTIME"; exit 1; }
  ditto "$RUNTIME" "$out/Contents/Resources/runtime"
  rm -rf "$prog/install" "$prog/desktop" "$prog/gate" "$prog/compose.yaml" "$prog/mounts.sh" "$prog/brain/Dockerfile" "$prog/runtime"   # Docker 판에만 쓰는 것
else
# 메일(Gmail)이 .js 가 든 zip을 막음: 새 화면·화면 보기(noVNC)·스킬의 .js 를 한 묶음으로 (설치 프로그램 mac.command가 풂)
(cd "$prog" && find . -type f \( -name '*.js' -o -name '*.mjs' -o -name '*.cjs' \) -print0 | tar --null --no-mac-metadata --uid 0 --gid 0 --uname root --gname root -cf js-files.tar -T - \
  && find . -type f \( -name '*.js' -o -name '*.mjs' -o -name '*.cjs' \) -delete)
fi
echo "$(cd .. && git rev-parse --short HEAD)$(cd .. && git diff --quiet HEAD -- . || date +-%s)" > "$prog/VERSION"
mkdir -p "$out/Contents/Resources/voices" && cp voice-ref/* "$out/Contents/Resources/voices/"  # 목소리 (Qwen3-TTS로 만든 합성 목소리)
# 받아쓰기 엔진: 지인 Mac에는 Homebrew가 없어서 앱에 넣음 (없으면 한 번 만듦: build-whisper.sh). 모델은 앱이 처음 말할 때 받음
[ -x bin/whisper-server ] || ./build-whisper.sh
cp bin/whisper-server bin/LICENSE-whisper.cpp.txt "$out/Contents/Resources/"
# 지인용: 내 개발자 이름이 들어가지 않게 ad-hoc 서명. 다시 빌드해도 macOS가 같은 앱으로 보게(권한 유지) 번들 ID로 알아보게 함
codesign --force --sign - --requirements '=designated => identifier "local.rise.friends"' "$out"
# 지인용: 설치는 설치 프로그램이 함 (이 Mac의 원본 RISE.app을 덮어쓰지 않게 여기서는 만들기만)
echo "✅ app/$out"
