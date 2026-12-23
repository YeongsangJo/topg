#!/bin/bash
# 지인에게 줄 zip 두 개를 dist/ 에 만듦: TOP G-Mac-날짜.zip(앱 하나, 열면 바로 설치), TOP G-Windows-날짜.zip(설치 + TOP G Windows 앱). 둘 다 Docker 없이 돎
# 프로그램 파일만 넣음 (.gitignore 를 따름: 기억 vault·대화 data·trash·connect·.env·로그인 정보는 안 들어감).
# 대표님 개인정보가 섞이면 멈춤.
set -euo pipefail
cd "$(dirname "$0")"
day=$(date +%Y%m%d); stage=dist/stage
built=$(date +%s)   # 이 판을 만든 시각: 푼 폴더가 여러 개일 때 설치가 가장 새 판을 고르는 데 씀 (Mac: install.sh의 BUILT, Windows: install/BUILT)
rm -rf "$stage" && mkdir -p "$stage/mac" "$stage/win/TOP G"
git ls-files -co --exclude-standard | while IFS= read -r f; do [ -e "$f" ] && echo "$f"; done \
  | grep -v -E '^(SHARE-PLAN\.md|make-zips\.sh|make-public\.sh|README\.md|INSTALL\.md|RELEASING\.md|\.private-words|dist/|ui/)' > dist/files.txt
mkdir -p "$stage/win/TOP G/install" && cp install/windows.ps1 install/topg.ico LICENSE THIRD_PARTY_NOTICES.md "$stage/win/TOP G/install/"
# Windows 앱 (C# · .NET Framework 4.8 · WebView2). Mac에서 만들어짐: ~/.dotnet/dotnet (설치: dotnet-install.sh)
DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 "${DOTNET:-$HOME/.dotnet/dotnet}" build app-win/TOPG.csproj -c Release -nologo -v q -o "$stage/win/TOP G/windows-app"
rm -rf app-win/bin app-win/obj
wa="$stage/win/TOP G/windows-app"
[ -f "$wa/TOP G.exe" ] || { echo "❌ Windows 앱을 만들지 못했어요."; exit 1; }
# 앱 폴더 안에 실행 환경과 두뇌 코드를 같이 넣음 (Docker 없는 판. Mac 앱의 Resources/runtime·program 과 같은 자리)
[ -f dist/runtime-win-x64/python/python.exe ] || ./runtime/build-win.sh
mkdir -p "$wa/program" && grep -E '^(brain/(topg/|pyproject)|skills/|LICENSE$|THIRD_PARTY_NOTICES\.md$)' dist/files.txt | rsync -a --files-from=- ./ "$wa/program/"
rsync -a dist/runtime-win-x64/ "$wa/runtime/"
git rev-parse --short HEAD > "$wa/program/VERSION"
# 바로가기 파일(symlink)은 진짜 파일로: Windows의 일반 계정은 symlink를 만들 권한이 없어 압축 풀기가 실패하고 설치가 안 됨
find "$stage/win" -type l | while IFS= read -r l; do cp -RL "$l" "$l.real" && rm "$l" && mv "$l.real" "$l"; done
if find "$stage/win" -type l | grep .; then echo "❌ Windows 앱에 symlink가 남아 있어요 (위 파일). zip을 만들지 않았어요."; exit 1; fi
if [ -z "${WIN_ONLY:-}" ]; then   # WIN_ONLY=1: Windows zip만 (자동 점검용)
# Mac 앱: Docker 없는 판. 실행 환경(Python·세 회사 프로그램·Node)을 앱 안에 넣음 (없으면 먼저 만듦: 1분쯤, 약 1GB 내려받음)
[ -x dist/runtime-mac-arm64/bin/brain ] || ./runtime/build-mac.sh arm64
RUNTIME="$PWD/dist/runtime-mac-arm64" ./app/build.sh >/dev/null
ditto "app/build/TOP G.app" "$stage/mac/TOP G.app"
fi
OWN_APPS=$(sed -n 3p .private-words 2>/dev/null || true)   # 주인의 Google·Slack 앱 ID (3줄). 다른 회사 프로그램(agy·claude)에 든 그 회사 ID는 정상이라 따로 찾음
if find "$stage" -name apps.json | grep . || { [ -n "$OWN_APPS" ] && grep -r -l -a -E "$OWN_APPS" "$stage" | grep .; }; then   # 주인의 Google·Slack 로그인 앱 정보: 공개판에는 없음 (사용자마다 자기 앱)
  echo "❌ 로그인 앱 정보(apps.json·Google 클라이언트)가 들어 있어요 (위 파일). zip을 만들지 않았어요."; exit 1
fi
# 만드는 사람의 개인정보 검사 단어: 저장소에 올리지 않는 .private-words (1줄: 글 파일용, 2줄: 실행 파일 안까지). 없으면 이 검사는 건너뜀
TEXT_RE=$(sed -n 1p .private-words 2>/dev/null || true); BIN_RE=$(sed -n 2p .private-words 2>/dev/null || true)
if [ -n "$TEXT_RE" ] && grep -r -l -I -E "$TEXT_RE" "$stage" | grep -v '/install/' | grep -v -E '/brain/topg/(extra_plugins\.json|icons/klutch\.svg)$|/_CodeSignature/CodeResources$'; then   # Klutch 플러그인(주소·아이콘)은 일부러 넣음 (2026-11-25)
  echo "❌ 개인정보가 들어 있어요 (위 파일). zip을 만들지 않았어요."; exit 1
fi
if [ -n "$BIN_RE" ] && grep -r -l -a -E "$BIN_RE" "$stage" | grep -v -E '/brain/topg/(extra_plugins\.json|icons/klutch\.svg)$|/_CodeSignature/CodeResources$' | grep .; then   # Klutch 플러그인 주소(content.k1utch.com)는 일부러 넣음   # 실행 파일 안(빌드 경로 등)까지
  echo "❌ 실행 파일 안에 개인정보가 들어 있어요 (위 파일). zip을 만들지 않았어요."; exit 1
fi
cp install/windows.bat "$stage/win/TOP G Setup.bat" && cp install/README-windows.txt "$stage/win/README.txt"
echo "$built" > "$stage/win/TOP G/install/BUILT"
rm -f dist/*.zip
if [ -z "${WIN_ONLY:-}" ]; then
cp install/README-mac.txt "$stage/mac/How to install.txt"
sed "s#__TOPG_BUILT__#$built#" install/install.sh > "$stage/mac/install.sh" && chmod 755 "$stage/mac/install.sh"   # 압축을 풀고 터미널에서 이것 한 줄로 설치 (앱 옆에서 찾음)
(cd "$stage" && mv mac "TOP G-Mac" && ditto -c -k --norsrc --noextattr --keepParent "TOP G-Mac" "../TOP G-Mac-AppleSilicon-$day.zip")   # 풀면 TOP G-Mac 폴더: 앱과 설치 방법
fi
# (Mac zip은 실행 환경이 들어가 600MB쯤이라 메일로 못 보냄: 메일이 막는 파일 검사는 하지 않음)
(cd "$stage" && mv win "TOP G-Windows" && zip -qry "../TOP G-Windows-$day.zip" "TOP G-Windows")
LS=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
for a in "app/build/TOP G.app" "$stage/TOP G-Mac/TOP G.app"; do "$LS" -u "$PWD/$a" 2>/dev/null || true; done   # Finder·설정 목록에서도 빼기
rm -rf "$stage" dist/files.txt app/build   # 이 Mac에 TOP G 앱 사본이 남지 않게
# 한 줄 설치용 (터미널: curl -fsSL <주소>/install.sh | bash). Mac zip을 올린 주소를 TOPG_ZIP_URL로 주면 그 주소가 들어감
sed -e "s#__TOPG_ZIP_URL__#${TOPG_ZIP_URL:-__TOPG_ZIP_URL__}#" -e "s#YeongsangJo/topg#${TOPG_REPO:-YeongsangJo/topg}#" -e "s#__TOPG_BUILT__#$built#" install/install.sh > dist/install.sh
# GitHub Releases에 올릴 이름 (날짜 없음: 설치 한 줄이 releases/latest/download/ 의 이 이름을 받음). 지인에게 직접 줄 때는 날짜 붙은 zip
mkdir -p dist/release
[ -n "${WIN_ONLY:-}" ] || cp -c "dist/TOP G-Mac-AppleSilicon-$day.zip" dist/release/TOP-G-Mac-AppleSilicon.zip 2>/dev/null || cp "dist/TOP G-Mac-AppleSilicon-$day.zip" dist/release/TOP-G-Mac-AppleSilicon.zip
cp -c "dist/TOP G-Windows-$day.zip" dist/release/TOP-G-Windows.zip 2>/dev/null || cp "dist/TOP G-Windows-$day.zip" dist/release/TOP-G-Windows.zip
ls -lh dist/
