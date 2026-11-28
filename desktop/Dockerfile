FROM debian:bookworm-slim
ARG TARGETARCH

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      xvfb openbox tint2 x11vnc xdotool scrot \
      chromium xterm pcmanfm \
      fonts-noto-cjk fonts-noto-color-emoji \
      python3 python3-venv ca-certificates curl procps libatomic1 \
 && rm -rf /var/lib/apt/lists/*

# 웹을 도는 도구는 전부 이 갇힌 컴퓨터 안에서 돈다 (두뇌 쪽에는 부르는 명령만 있음):
#  agent-browser (Apache-2.0, 실행 파일 하나) · agent-reach (MIT) · sherlock (MIT)
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv
RUN arch=$([ "$TARGETARCH" = "amd64" ] && echo x64 || echo arm64) \
 && curl -fsSL --retry 5 --retry-all-errors -o /usr/local/bin/agent-browser-bin \
      "https://github.com/vercel-labs/agent-browser/releases/download/v0.42.0/agent-browser-linux-$arch" \
 && chmod 755 /usr/local/bin/agent-browser-bin && agent-browser-bin --version
ENV UV_TOOL_DIR=/opt/uv-tools UV_TOOL_BIN_DIR=/usr/local/bin \
    AGENT_BROWSER_EXECUTABLE_PATH=/usr/bin/chromium AGENT_BROWSER_NO_VERSION_CHECK=1
RUN uv tool install --python /usr/bin/python3 sherlock-project==0.16.2 \
 && uv tool install --python /usr/bin/python3 https://github.com/Panniantong/Agent-Reach/releases/download/v1.6.1/agent-reach.zip

RUN mkdir -p /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix \
 && useradd -m -u 1000 -s /bin/bash agent \
 && mkdir -p /home/agent/Share /opt/agent /keys \
 && chown -R agent:agent /home/agent /keys

# 바탕화면 색 (아무 창도 없을 때 까만 화면이 고장처럼 보이지 않게)
RUN apt-get update && apt-get install -y --no-install-recommends x11-xserver-utils && rm -rf /var/lib/apt/lists/*
COPY browser.sh /usr/local/bin/browser
COPY agent-browser.sh /usr/local/bin/agent-browser
COPY start.sh ctl.py logins.py /opt/agent/
RUN chmod 755 /usr/local/bin/browser /usr/local/bin/agent-browser /opt/agent/start.sh /opt/agent/logins.py

USER agent
WORKDIR /home/agent
EXPOSE 5900 7000
ENTRYPOINT ["/opt/agent/start.sh"]
