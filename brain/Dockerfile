FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git gh tzdata poppler-utils curl ca-certificates unzip \
    fonts-noto-cjk libosmesa6 libegl1 libgl1 \
    libreoffice-writer libreoffice-calc libreoffice-impress \
    && rm -rf /var/lib/apt/lists/*
# 추가 도구 (모두 오픈소스):
#  osmesa: MuJoCo 그림 · LibreOffice + 한글 글꼴: 문서 스킬(docx·pptx·xlsx·pdf)
#  웹을 도는 도구(브라우저·agent-browser·agent-reach·sherlock)는 여기 없음: 갇힌 에이전트 컴퓨터(desktop) 안에서 돌고, 여기에는 부르는 명령(vmrun.py)만 있음
# Node 22 (npm·npx): 웹 코딩, 문서 스킬의 pptxgenjs · Bun: gbrain
COPY --from=node:22-bookworm-slim /usr/local/ /usr/local/
COPY --from=oven/bun:1 /usr/local/bin/bun /usr/local/bin/bun
RUN npm install -g --no-fund --no-audit pptxgenjs docx && npm cache clean --force
ENV MUJOCO_GL=osmesa
# gbrain (기억 검색): npm에 있는 같은 이름은 다른 것이라 GitHub에서만 설치
RUN BUN_INSTALL=/opt/bun bun install -g github:garrytan/gbrain#eb74799ee8d3debeea34cdd7cd2f30a3406e11af && rm -rf /opt/bun/install/cache /root/.bun \
    && ln -s /opt/bun/bin/gbrain /usr/local/bin/gbrain && gbrain --version
# 주식 자료 (daily_stock_analysis, MIT): 자료 모으는 부분만 씀 (분석 글은 RISE가 씀: 따로 키가 필요 없음).
# 저장소는 확인한 커밋으로 고정하고, 패키지는 실제로 쓰는 것만 (dsa-requirements.txt)
COPY dsa-requirements.txt /tmp/dsa-requirements.txt
RUN git init -q /opt/dsa && cd /opt/dsa && git fetch -q --depth 1 https://github.com/ZhuLinsen/daily_stock_analysis ef44660f00e08ce66dcd4dc4d2e700836c45e833 \
    && git checkout -q FETCH_HEAD && rm -rf .git docs apps tests docker evals bot api templates \
    && uv venv /opt/dsa/.venv --python 3.12 && uv pip install --python /opt/dsa/.venv/bin/python -r /tmp/dsa-requirements.txt \
    && mkdir -p /opt/dsa/data /opt/dsa/logs /opt/dsa/reports /opt/dsa/.venv/lib/python3.12/site-packages/efinance/data \
    && chmod -R a+rwX /opt/dsa/data /opt/dsa/logs /opt/dsa/reports /opt/dsa/.venv/lib/python3.12/site-packages/efinance/data && uv cache clean
#   (data·logs·reports 와 efinance/data: 자료 출처 라이브러리가 실행 중에 캐시를 쓰는 곳이라 쓰기 가능으로)
# 두뇌 프로그램 (각 회사 공식, 손대지 않은 그대로). 로그인은 사용자가 각 프로그램에서 직접 함 → 로그인 정보는 그 프로그램이 보관
#  GPT: OpenAI Codex CLI   ·   Gemini: Google Antigravity CLI (agy)   ·   Claude: 아래 Agent SDK 안의 Claude Code
RUN arch=$(uname -m) && curl -fsSL --retry 5 --retry-all-errors "https://github.com/openai/codex/releases/latest/download/codex-${arch}-unknown-linux-musl.tar.gz" \
    | tar -xz -C /usr/local/bin && mv /usr/local/bin/codex-${arch}-unknown-linux-musl /usr/local/bin/codex-bin \
 # Codex가 도구(셸·MCP)를 부를 때 쓰는 보조 프로그램 (없으면 GPT가 어떤 도구도 못 부름)
 && curl -fsSL --retry 5 --retry-all-errors "https://github.com/openai/codex/releases/latest/download/codex-code-mode-host-${arch}-unknown-linux-musl.tar.gz" \
    | tar -xz -C /usr/local/bin && mv /usr/local/bin/codex-code-mode-host-${arch}-unknown-linux-musl /usr/local/bin/codex-code-mode-host
# Codex 로그인은 파일로 (/home/rise/.codex/auth.json, 볼륨). 기본(키링)은 컨테이너를 다시 만들면 사라짐
RUN printf '#!/bin/sh\nexec /usr/local/bin/codex-bin -c cli_auth_credentials_store=\\"file\\" "$@"\n' > /usr/local/bin/codex && chmod +x /usr/local/bin/codex
RUN curl -fsSL --retry 5 --retry-all-errors https://antigravity.google/cli/install.sh | bash -s -- --dir /usr/local/bin \
    && test -x /usr/local/bin/agy   # 인터넷이 잠깐 끊겨도 다시 받고, 못 받았으면 여기서 실패 (조용히 빠지지 않게)
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
# 에이전트가 짜는 스크립트가 쓰는 라이브러리: MuJoCo(물리), 문서 스킬, 표·그림
RUN uv pip install --python /app/.venv/bin/python mujoco==4.0.1 imageio==2.38.1 imageio-ffmpeg==0.8.1 matplotlib==3.11.2 pandas==3.1.1 openpyxl==3.1.5 \
        python-docx==1.2.0 python-pptx==1.0.2 pypdf==7.0.1 pdfplumber==0.11.10 reportlab==5.1.0 vncdotool==1.4.2 \
    && uv cache clean \
    && ln -s "$(/app/.venv/bin/python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')" /usr/local/bin/ffmpeg
RUN ln -s /app/.venv/lib/python3.12/site-packages/claude_agent_sdk/_bundled/claude /usr/local/bin/claude
COPY rise ./rise
RUN ln -s /app/rise/changes.py /usr/local/bin/rise-changes
# 에이전트 컴퓨터로 가는 명령 (vmrun.py 의 다른 이름들) · 물리 실험 기록기 (어느 스크립트에서나 import rise_sim)
RUN for n in agent-browser agent-reach sherlock rise-computer; do ln -s /app/rise/vmrun.py /usr/local/bin/$n; done \
    && ln -s /app/rise/rise_sim.py /app/.venv/lib/python3.12/site-packages/rise_sim.py \
    && printf '#!/bin/sh\nexec /app/.venv/bin/python /app/rise/rise_sim.py "$@"\n' > /usr/local/bin/rise-sim && chmod +x /usr/local/bin/rise-sim
RUN printf '#!/bin/sh\ncd /tmp && exec /opt/dsa/.venv/bin/python /app/rise/stocks.py "$@"\n' > /usr/local/bin/rise-stocks && chmod +x /usr/local/bin/rise-stocks
# rise-recall: 기억 검색. 처음 쓸 때 gbrain을 만들고, 쓸 때마다 메모 보관함을 다시 읽어 들인 뒤 찾음 (키 없이 낱말 검색)
RUN printf '#!/bin/sh\n[ -d "$HOME/.gbrain" ] || gbrain init --pglite --no-embedding >/dev/null 2>&1\ngbrain import "$RISE_VAULT" --no-embed >/dev/null 2>&1\nexec gbrain search "$@" 2>/dev/null\n' > /usr/local/bin/rise-recall && chmod +x /usr/local/bin/rise-recall
# 바탕화면 저장소는 사용자 소유라 git이 거부함: 읽기(git log)만 쓰므로 모두 허용
RUN git config --system --add safe.directory '*'
# /home/rise: 대화 세션과 세 두뇌의 로그인이 담기는 곳 (볼륨). rise 사용자 소유로 만들어지게 미리 만들어 둠
RUN useradd -m rise && mkdir /home/rise/.claude && chown rise /home/rise/.claude
USER rise
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
# --timeout-graceful-shutdown: 열려 있는 실시간 알림 연결(/api/live)을 기다리느라 끄기·다시 켜기가 멈추지 않게
CMD ["uvicorn", "rise.app:app", "--host", "0.0.0.0", "--port", "8765", "--timeout-graceful-shutdown", "3"]
