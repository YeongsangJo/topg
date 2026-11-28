#!/bin/bash
# 내 폴더 전부를 두뇌에 연결 (읽기 전용): 홈 폴더의 보이는 폴더·파일마다 한 줄씩 compose.override.yaml 에 적음.
# 앱이 두뇌를 켤 때마다 돌림 (새 폴더가 생기면 다음에 켤 때 연결됨). 손으로 돌릴 일은 없음
# 빼는 것: 숨김(.으로 시작: .ssh .config .codex … 로그인 정보가 있는 곳), Library(키체인·쿠키), 브라우저 프로필 폴더(이름에 profile),
#          Desktop(compose.yaml 이 이미 쓰기 가능으로 연결). 통째로 ~ 를 연결하지 않는 이유: 그러면 AI가 로그인 정보까지 읽을 수 있음
set -euo pipefail
cd "$(dirname "$0")"
ports=$(grep -A1 'ports: !override' compose.override.yaml 2>/dev/null || true)   # 설치 프로그램이 적어 둔 포트 설정은 그대로 둠
{
  echo "# mounts.sh 가 만든 파일. 손으로 고치지 말 것 (다시 돌리면 덮어씀)"
  echo "services:"
  echo "  rise:"
  [ -z "$ports" ] || echo "$ports"
  echo "    volumes:"
  # 코딩 프로젝트로 고른 폴더 (프로젝트 › 폴더): 쓰기 가능으로 연결. 홈 안의 보이는 폴더만, 바탕화면은 이미 쓰기 가능
  rw=$(for f in data/projects/*.json; do [ -f "$f" ] && grep -o '"folder": "[^"]*"' "$f" | head -1 | sed 's/^"folder": "//; s/"$//'; done)
  for p in "$HOME"/*; do
    n=$(basename "$p")
    case "$n" in Desktop|Library|*[Pp]rofile*|*'"'*) continue ;; esac
    [ -e "$p" ] || continue
    [ "$p" -ef "$PWD" ] && continue   # 설치 폴더 자체는 연결하지 않음: secrets.env·설정 파일이 두뇌에 보이지 않게 (vault·data 등은 compose.yaml이 따로 연결)
    printf '%s\n' "$rw" | grep -qxF "$p" && continue   # 통째로 프로젝트 폴더: 아래에서 쓰기 가능으로 (같은 곳을 두 번 연결하면 안 켜짐)
    e=${p//\$/\$\$}   # compose 는 $ 를 변수로 읽음
    echo "      - \"$e:$e:ro\""
  done
  printf '%s\n' "$rw" | sort -u | while IFS= read -r d; do
    case "$d" in "$HOME"/Desktop|"$HOME"/Desktop/*|"$HOME"/Library*|"$PWD"|"$PWD"/*|*/.*|*'"'*) continue ;; "$HOME"/?*) ;; *) continue ;; esac
    [ -d "$d" ] || continue
    e=${d//\$/\$\$}
    echo "      - \"$e:$e\""
  done
} > compose.override.yaml.new && mv compose.override.yaml.new compose.override.yaml
echo "연결할 항목 $(grep -c ':ro"' compose.override.yaml)개 → compose.override.yaml"
