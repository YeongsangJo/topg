# 공개 절차 (GitHub)

공개 저장소가 원본이다 (2026-12-20 결정). 새 판은 이 순서대로.

## 0. 올리기 전에 정할 것
- **라이선스:** MIT (`LICENSE`, 2026-11-27 결정). 함께 넣은 프로그램은 각자 원래 조건을 따른다.
- **공식 프로그램:** Claude Code(All rights reserved)와 Antigravity(Google 독점)는 재배포 허락이 없어 zip에 넣지 않는다.
  처음 로그인할 때 각 회사 공식 경로에서 받아 `~/TOP G/tools`에 둔다 (`brain/topg/clis.py`, 체크섬 확인).
  Codex는 Apache-2.0이라 넣는다. 판은 하나뿐이다 (공개용·친구용을 나누지 않음).
- **함께 넣은 것의 라이선스:** `THIRD_PARTY_NOTICES.md`에 정리 (2026-11-28 확인). 로고는 연결 대상 표시용(출처
  `brain/topg/icons/SOURCES.txt`), 목소리 샘플은 Qwen3-TTS(Apache-2.0)로 만든 합성 목소리, 스킬은 Anthropic(Apache-2.0)·
  Emil Kowalski(MIT)·직접 만든 것. ffmpeg은 GPL 판이라 고지 파일에 원본 소스 주소를 적음. 새 프로그램을 넣으면 이 파일에 한 줄 추가.

## 1. 저장소 만들기
GitHub에서 빈 공개 저장소를 만든다 (예: `이름/topg`). README·라이선스 자동 생성은 끈다.

## 2. 배포 파일 만들기
```bash
TOPG_REPO=이름/topg ./make-zips.sh
```
`dist/release/TOP-G-Mac-AppleSilicon.zip`, `dist/release/TOP-G-Windows.zip`이 생긴다. 이름에 날짜가 없어야
설치 한 줄(`releases/latest/download/…`)이 늘 최신 판을 받는다.

## 3. 깨끗한 사본 만들기
```bash
./make-public.sh dist/public 이름/topg
```
이 저장소의 기록에는 예전 로그인 앱 정보가 남아 있으므로 그대로 올리지 않는다. 이 스크립트는 지금 파일만 복사해
비밀값·개인정보를 검사하고, `YeongsangJo/topg`를 저장소 이름으로 바꾼 뒤 커밋 하나짜리 새 저장소를 만든다.
커밋 작성자는 기본으로 `topg@users.noreply.github.com` (이 컴퓨터의 이메일이 남지 않게).

## 4. 올리기
```bash
cd dist/public && git remote add origin https://github.com/이름/topg.git && git push -u origin main
```
GitHub › Releases › 새 릴리스에 `dist/release/`의 zip 두 개를 올린다 (파일 하나 2GiB 미만).

## 5. 확인
TOP G를 깐 적 없는 Mac에서:
```bash
curl -fsSL https://raw.githubusercontent.com/이름/topg/main/install/install.sh | bash
```
설치 → 첫 안내 → Google·Slack 연결 준비 화면까지 확인.

## 다음 판을 낼 때
`main`에 푸시하면 끝난다 (2026-12-22부터). GitHub이 시험을 돌리고, Mac·Windows 설치 파일을 만들고, Windows에서 실제로 켜 본 뒤
Releases의 최신 판으로 올린다 (`.github/workflows/no-docker.yml`). 하나라도 떨어지면 올리지 않는다.
- **번호:** 공개된 판의 마지막 숫자 + 1 (`runtime/next-version.py`). 1.1.0처럼 크게 올리려면 세 파일의 번호를 직접 고쳐 푸시한다.
- **설명글:** 지난 판 뒤의 커밋 글이 그대로 들어가므로, 커밋은 사용자가 읽을 영어로 쓴다.
- 설명서(README 등)만 고친 푸시는 새 판을 만들지 않는다.
- 빌릴 Mac이 없어 시작도 못 한 빌드는 `retry.yml`이 다시 돌린다.

## 화면 고치기
화면 원본은 `ui/src` (React). 고친 뒤:
```bash
cd ui && npm ci && npm run build && npm run check:bridge
```
`brain/topg/ui-dist`에 새 화면이 생긴다. 이것까지 커밋한다.
