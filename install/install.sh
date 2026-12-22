#!/bin/bash
# TOP G 설치 (Mac). 두 가지 방법:
#   GitHub에서 한 줄:  curl -fsSL https://raw.githubusercontent.com/<저장소>/main/install/install.sh | bash
#                      (이 저장소의 GitHub Releases 최신 판 TOP-G-Mac-AppleSilicon.zip 을 받아 설치)
#   받은 압축 파일:    푼 뒤  bash ~/Downloads/TOP*G-Mac*/install.sh  (이 파일 옆의 TOP G.app으로 설치)
# 하는 일: 앱을 응용 프로그램 폴더에 두고 엶. 필요한 것은 앱 안에 다 들어 있어서 Docker도 비밀번호도 내려받기도 없음.
# 앱을 더블클릭하지 않으니 macOS가 "확인할 수 없는 개발자"로 막지 않음 (시스템 설정에서 "그래도 열기"를 누를 일이 없음).
set -euo pipefail
REPO="${TOPG_REPO:-YeongsangJo/topg}"   # GitHub 저장소 (예: 이름/topg). 저장소를 만들 때 이 한 줄만 바꿈 (make-zips.sh는 TOPG_REPO로 채움)
case "$REPO" in __*) REPO_ZIP="" ;; *) REPO_ZIP="https://github.com/$REPO/releases/latest/download/TOP-G-Mac-AppleSilicon.zip" ;; esac
ZIP_URL="${TOPG_ZIP_URL:-${REPO_ZIP:-__TOPG_ZIP_URL__}}"
BUILT=__TOPG_BUILT__   # 이 판을 만든 시각 (make-zips.sh가 숫자로 바꿔 넣음)
[ "$(uname)" = Darwin ] || { echo "This installer is for Mac. On Windows, paste the PowerShell line from the README."; exit 1; }
[ "$(sw_vers -productVersion | cut -d. -f1)" -ge 14 ] || { echo "TOP G needs macOS 14 or later."; exit 1; }
free=$(df -g "$HOME" | awk 'NR==2 {print $4}')
[ "$free" -ge 5 ] || echo "Only ${free} GB of disk space is free. 5 GB or more is recommended."
HERE="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
# 예전에 푼 폴더가 남아 있어도 가장 새로 만든 판으로 설치. 「TOP*G-Mac*」이 여러 폴더에 맞으면 글자 순서로 첫 폴더가 돌고 나머지는 인자로 들어옴
built() { sed -n 's/^BUILT=\([0-9][0-9]*\).*/\1/p' "$1" 2>/dev/null | head -1; }
if [ -z "${TOPG_PICKED:-}" ] && [ -n "$HERE" ] && [ -f "$HERE/install.sh" ]; then
  best="$HERE/install.sh"; top=$(built "$best"); top=${top:-0}
  for f in "$@" "$(dirname "$HERE")"/TOP*G-Mac*/install.sh; do   # 인자로 들어온 것 + 이 폴더 옆에 풀어 둔 것
    if [ -f "$f" ] && [ -d "$(dirname "$f")/TOP G.app" ]; then
      b=$(built "$f"); b=${b:-0}
      if [ "$b" -gt "$top" ]; then best="$f"; top="$b"; fi
    fi
  done
  if [ "$best" != "$HERE/install.sh" ]; then
    echo "Installing the newer download instead: $(dirname "$best")"
    TOPG_PICKED=1 exec bash "$best"
  fi
fi
if [ -n "$HERE" ] && [ -d "$HERE/TOP G.app" ]; then
  APP="$HERE/TOP G.app"   # 받은 압축 파일을 푼 폴더
else
  case "$ZIP_URL" in __*) echo "Could not find TOP G.app. Run install.sh from the unzipped folder."; exit 1 ;; esac
  T=$(mktemp -d)
  trap 'rm -rf "$T"' EXIT
  printf '\n\033[1mDownloading TOP G\033[0m\n'
  curl -fL --progress-bar -o "$T/topg.zip" "$ZIP_URL"
  ditto -x -k "$T/topg.zip" "$T"
  APP=$(find "$T" -maxdepth 2 -name "TOP G.app" -type d | head -1)
  [ -n "$APP" ] || { echo "The download looks damaged. Please run the install line again."; exit 1; }
fi
xattr -dr com.apple.quarantine "$APP" 2>/dev/null || true
# 설치 본체 (앱을 더블클릭했을 때와 같은 스크립트). 이 창에서 바로 돌고, 비밀번호는 키보드로 받음
IN=/dev/stdin; (exec < /dev/tty) 2>/dev/null && IN=/dev/tty   # curl | bash면 표준 입력이 이 스크립트라 키보드(tty)로 바꿔 줌
if [ -x "$APP/Contents/Resources/runtime/bin/brain" ]; then
  # Docker 없는 판: 필요한 것이 앱 안에 다 들어 있음. 앱을 응용 프로그램 폴더에 두고 열면 끝 (비밀번호·내려받기·기다림 없음)
  want=$(sed -n 's/^built .* mac-//p' "$APP/Contents/Resources/runtime/VERSIONS" | head -1)
  if [ -n "$want" ] && [ "$want" != "$(uname -m)" ]; then
    [ "$want" = arm64 ] && echo "This TOP G is for Macs with an Apple chip, and this Mac has an Intel chip." || echo "This TOP G is for Intel Macs, and this Mac has an Apple chip. Use the Apple chip download."
    exit 1
  fi
  DEST="$HOME/Applications/TOP G.app"
  mkdir -p "$HOME/Applications"
  # 새 앱을 옆에 다 복사한 뒤 바꿔 끼움: 복사하다 실패하면 (디스크가 참 등) 쓰던 앱이 그대로 남음
  if [ "$APP" != "$DEST" ]; then
    rm -rf "$DEST.new"
    /bin/cp -Rc "$APP" "$DEST.new" 2>/dev/null || { rm -rf "$DEST.new"; ditto "$APP" "$DEST.new"; } || { rm -rf "$DEST.new"; echo "Could not copy TOP G. The app you have was not changed."; exit 1; }
    xattr -dr com.apple.quarantine "$DEST.new" 2>/dev/null || true
  fi
  # 켜져 있는 예전 판을 닫음. 두뇌는 따로 끔: 앱이 신호로 닫히면 두뇌만 남고, 새 앱이 그 옛 두뇌에 붙어 버림
  # -a: 앱의 업데이트 버튼으로 돌면 그 앱과 두뇌가 이 스크립트의 부모인데, macOS의 pkill은 부모를 기본으로 건너뜀 (1.0.9에서 옛 앱이 안 닫혔음)
  pkill -a -f "$DEST/Contents/MacOS/" 2>/dev/null || true
  for i in 1 2 3 4 5 6 7 8 9 10; do
    pkill $([ "$i" -lt 8 ] && echo -TERM || echo -KILL) -a -f "$DEST/Contents/Resources/runtime/" 2>/dev/null || break
    sleep 0.5
  done
  if [ "$APP" != "$DEST" ]; then
    rm -rf "$DEST.old"; [ ! -e "$DEST" ] || mv "$DEST" "$DEST.old"
    mv "$DEST.new" "$DEST" || { [ ! -e "$DEST.old" ] || mv "$DEST.old" "$DEST"; echo "Could not replace TOP G. The app you had is back."; open "$DEST"; exit 1; }
    rm -rf "$DEST.old"
  fi
  open "$DEST"
  echo "TOP G is open. You can close this window."
else
  RISE_APP_SRC="$APP" bash "$APP/Contents/Resources/program/install/mac.command" < "$IN"
fi
# 설치가 끝났으면 옆에 남은 예전에 푼 폴더는 휴지통으로 (다음에 새 압축 파일을 풀 때 섞이지 않게). 지금 설치한 폴더와 더 새 판은 그대로, 안 옮겨지면 그대로 둠
if [ -n "$HERE" ] && [ -f "$HERE/install.sh" ]; then
  mine=$(built "$HERE/install.sh"); mine=${mine:-0}; n=0
  for d in "$(dirname "$HERE")"/TOP*G-Mac*/; do
    d="${d%/}"
    if [ -d "$d/TOP G.app" ] && [ -f "$d/install.sh" ] && [ ! -L "$d" ] && [ "$(cd "$d" && pwd -P)" != "$(cd "$HERE" && pwd -P)" ]; then
      b=$(built "$d/install.sh"); b=${b:-0}
      if [ "$b" -le "$mine" ]; then
        ok=$(osascript -l JavaScript -e 'ObjC.import("Foundation"); function run(a){ return $.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(a[0]), null, null) ? "ok" : "" }' "$d" 2>/dev/null || true)
        if [ "$ok" = ok ] || mv "$d" "$HOME/.Trash/$(basename "$d") $(date +%H%M%S)-$n" 2>/dev/null; then n=$((n+1)); fi
      fi
    fi
  done
  if [ "$n" -gt 0 ]; then echo "Moved ${n} older unzipped folder(s) to the Trash."; fi
fi
