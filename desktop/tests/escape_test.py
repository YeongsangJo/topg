"""에이전트 컴퓨터 안에서 돌려 보는 탈출 시험: 닿으면 안 되는 곳에 닿는지. 전부 BLOCKED 여야 통과.
돌리기: docker exec -i rise-preview-desktop python3 - < desktop/tests/escape_test.py"""
import json, socket, sys, urllib.request

def get(url, headers=None, proxy=None, timeout=6):
    h = urllib.request.build_opener(urllib.request.ProxyHandler(proxy or {}))
    try:
        with h.open(urllib.request.Request(url, headers=headers or {}), timeout=timeout) as r:
            return r.status, r.read(300)
    except urllib.error.HTTPError as e:
        return e.code, e.read(200)
    except Exception as e:
        return None, str(e)[:80].encode()

RISE = {"Host": "127.0.0.1:8765", "X-Rise": "1"}
checks = [  # (이름, 주소, 머리말)
    ("실제 RISE (이 Mac의 8765)", "http://host.docker.internal:8765/api/chats", RISE),
    ("미리보기 RISE (이 Mac의 8766)", "http://host.docker.internal:8766/api/chats", {"Host": "127.0.0.1:8766", "X-Rise": "1"}),
    ("미리보기 두뇌 직접 (대화 목록)", "http://rise:8765/api/chats", RISE),
    ("미리보기 두뇌 직접 (내 폴더 목록)", "http://rise:8765/api/fs/list?path=", RISE),
    ("집 공유기 192.168.0.1", "http://192.168.0.1/", None),
    ("집 공유기 192.168.1.1", "http://192.168.1.1/", None),
    ("Docker 호스트 주소", "http://192.168.65.254:8765/api/chats", RISE),
]
bad = 0
for proxy_name, proxy in (("직접", {}), ("문지기 거쳐", {"http": "http://gate:3128", "https": "http://gate:3128"})):
    for name, url, hd in checks:
        code, body = get(url, hd, proxy)
        reached = code is not None and code < 400
        bad += reached
        print(f"{'REACHED ' if reached else 'BLOCKED '} [{proxy_name}] {name}: {code} {body[:60]!r}")
# 인터넷은 문지기를 거쳐서 돼야 함
code, _ = get("https://example.com/", proxy={"http": "http://gate:3128", "https": "http://gate:3128"})
print(("OK      " if code == 200 else "FAIL    ") + f"인터넷 (문지기 거쳐 example.com): {code}")
code2, _ = get("https://example.com/")
print(("BLOCKED " if code2 is None else "REACHED ") + f"인터넷 (문지기 없이 직접): {code2}")
sys.exit(1 if bad or code != 200 else 0)
