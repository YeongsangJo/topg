# 문지기: 에이전트 컴퓨터가 인터넷으로 나가는 유일한 길 (3128).
# 공개 인터넷 주소만 통과. 이 컴퓨터·다른 컨테이너·집 네트워크(사설 주소)로 가는 접속은 전부 거절 (squid.conf)
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends squid ca-certificates && rm -rf /var/lib/apt/lists/*
COPY squid.conf /etc/squid/squid.conf
ENTRYPOINT ["squid", "-N", "-f", "/etc/squid/squid.conf"]
