#!/bin/bash
# 공개용 깨끗한 사본: 이 저장소의 기록(예전 비밀값이 섞여 있음)을 버리고, 지금 파일만으로 새 저장소를 만듦.
#   ./make-public.sh <만들 폴더> [이름/저장소]     예: ./make-public.sh dist/public 이름/topg
# 하는 일: git이 아는 파일 중 공개하면 안 되는 것(내부 계획, 배포 결과물, 개인 단어 목록)을 빼고 복사 → 비밀값·개인정보 검사 →
#          저장소 이름(YeongsangJo/topg)을 채움 → git init 후 첫 커밋 하나. 올리기(push)는 하지 않음.
set -euo pipefail
cd "$(dirname "$0")"
out="${1:?만들 폴더를 주세요 (예: dist/public)}"
repo="${2:-}"
[ ! -e "$out" ] || { echo "❌ $out 이 이미 있어요. 다른 폴더를 주거나 먼저 휴지통으로 옮기세요."; exit 1; }
mkdir -p "$out"
git ls-files -co --exclude-standard | while IFS= read -r f; do [ -f "$f" ] && echo "$f"; done \
  | grep -v -E '^(SHARE-PLAN\.md|dist/|\.private-words$|brain/rise/apps\.json$)' \
  | rsync -a --files-from=- ./ "$out/"

# 비밀값: Google·Slack 로그인 앱, 토큰 모양, 개인 단어 (있으면 멈춤)
if find "$out" -name apps.json | grep . \
  || grep -r -l -I -E 'GOCSPX-[A-Za-z0-9_-]{20}|[0-9]+-[a-z0-9]{20,}\.apps\.googleusercontent\.com|xox[abp]-[0-9]{6}|ghp_[A-Za-z0-9]{30}|sk-ant-[a-z0-9]+-[A-Za-z0-9_-]{30}|sk-proj-[A-Za-z0-9_-]{30}|AKIA[0-9A-Z]{16}' "$out" | grep .; then   # 진짜 길이의 키만 (문서의 'sk-ant-…' 같은 예시는 빼고)
  echo "❌ 비밀값으로 보이는 것이 있어요 (위 파일). 공개 사본을 쓰지 마세요."; exit 1
fi
words=$(sed -n 1p .private-words 2>/dev/null || true)
if [ -n "$words" ] && grep -r -l -I -E "$words" "$out" | grep -v -E '/brain/rise/(extra_plugins\.json|icons/klutch\.svg|plugins\.py)$|/make-(zips|public)\.sh$' | grep .; then
  echo "❌ 개인정보가 들어 있어요 (위 파일)."; exit 1
fi

if [ -n "$repo" ]; then   # README·INSTALL·설치 스크립트의 저장소 이름
  grep -r -l 'YeongsangJo/topg' "$out" | while IFS= read -r f; do sed -i '' "s#YeongsangJo/topg#$repo#g" "$f"; done
fi
# 커밋 작성자: 이 컴퓨터의 git 이름·이메일이 공개 기록에 남지 않게 기본은 GitHub noreply 주소 (TOPG_AUTHOR·TOPG_EMAIL로 바꿈)
(cd "$out" && git init -q && git add -A \
  && git -c user.name="${TOPG_AUTHOR:-TOP G}" -c user.email="${TOPG_EMAIL:-topg@users.noreply.github.com}" commit -q -m "TOP G" && echo "✅ $out: 새 저장소, 커밋 1개, 파일 $(git ls-files | wc -l | tr -d ' ')개. 올리기 전에 README를 한 번 보세요.")
