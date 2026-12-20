# 두 실행 환경(build-mac.sh · build-win.sh)이 똑같이 넣는 도구: 주식 자료·웹 읽기·아이디 찾기. 여기만 고치면 Mac과 Windows가 같이 바뀜
# 쓰는 법: extras <출력 폴더> <임시 폴더> <uv 플랫폼>. 패키지 판이 두뇌와 섞이지 않게 도구마다 폴더를 따로 둠
DSA_COMMIT=ef44660f00e08ce66dcd4dc4d2e700836c45e833
extras() {
  local out="$1/extras" tmp="$2" plat="$3"
  mkdir -p "$out"
  # 주식 자료 (daily_stock_analysis, MIT): 자료 모으는 부분만. 확인한 커밋으로 고정
  curl -fsSL --retry 5 --retry-all-errors -o "$tmp/dsa.tgz" "https://codeload.github.com/ZhuLinsen/daily_stock_analysis/tar.gz/$DSA_COMMIT"
  mkdir -p "$out/dsa" && tar -xzf "$tmp/dsa.tgz" -C "$out/dsa" --strip-components 1
  (cd "$out/dsa" && rm -rf .git .github docs apps tests docker evals bot api templates strategies scripts)
  # jsonpath·pytdx·retry 등은 소스로만 배포됨 (순수 Python이라 어느 컴퓨터에서 만들어도 같음)
  uv pip install -q --python-platform "$plat" --python-version 3.12 --target "$out/stocks" -r brain/dsa-requirements.txt
  # 웹 읽기 (agent-reach, MIT) · 아이디 찾기 (sherlock, MIT): Docker 판과 같은 판
  uv pip install -q --python-platform "$plat" --python-version 3.12 --target "$out/web" sherlock-project==0.16.2 \
    https://github.com/Panniantong/Agent-Reach/releases/download/v1.6.1/agent-reach.zip
  rm -rf "$out"/*/bin "$out"/*/Scripts
}

# GitHub CLI (MIT): GitHub 플러그인이 씀. 판과 체크섬을 고정 (올릴 때 여기만 고침). 쓰는 법: gh_cli <임시 폴더> <출력 폴더> <macOS_arm64|macOS_amd64|windows_amd64>
GH_VERSION=2.108.0
gh_cli() {
  local sha
  case "$3" in
    macOS_arm64) sha=1d64e18a3b08c9c22109179b4c7e71efee59851afdcf36a67f0dbedbb77dc509 ;;
    macOS_amd64) sha=6cbee34b495083414c5d24539741b1cd0628ac96f8ee1007ca205f1a4a3f50c4 ;;
    windows_amd64) sha=fbf16c540c4c167fd0b55da15e52cd62ee47a36bdb54e3092583699eff301ef7 ;;
  esac
  curl -fsSL --retry 5 --retry-all-errors -o "$1/gh.zip" "https://github.com/cli/cli/releases/download/v$GH_VERSION/gh_${GH_VERSION}_$3.zip"
  echo "$sha  $1/gh.zip" | shasum -a 256 -c - >/dev/null || { echo "❌ GitHub CLI 체크섬이 다름"; return 1; }
  unzip -q -j "$1/gh.zip" '*/gh' '*/gh.exe' 'bin/gh.exe' -d "$2" 2>/dev/null || true   # 없는 이름은 unzip이 경고만 함
  chmod +x "$2"/gh*; ls "$2"/gh "$2"/gh.exe 2>/dev/null | grep -q .
}
