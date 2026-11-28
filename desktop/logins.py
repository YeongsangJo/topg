#!/usr/bin/env python3
"""이 컴퓨터의 브라우저에 로그인돼 있는 사이트를 JSON으로 (쿠키 이름만 봄, 값은 읽지 않음).
  logins.py            → {"x": true, "reddit": false, ...}
  logins.py forget x   → 그 사이트의 쿠키를 지움 (브라우저를 닫고 지운 뒤 다시 열지는 않음)"""
import json, shutil, sqlite3, subprocess, sys, tempfile, time
from pathlib import Path

DB = Path("/home/agent/.chromium-profile/Default/Cookies")
SITES = {  # 사이트: (쿠키가 붙는 주소 끝, 로그인하면 생기는 쿠키 이름)
    "x": ("x.com", "auth_token"), "reddit": ("reddit.com", "reddit_session"), "linkedin": ("linkedin.com", "li_at"),
    "instagram": ("instagram.com", "sessionid"), "facebook": ("facebook.com", "c_user"),
}


def rows(sql, args=()):
    if not DB.is_file():
        return []
    with tempfile.TemporaryDirectory() as d:  # 브라우저가 쓰는 중이어도 읽히게 사본으로
        shutil.copy(DB, Path(d, "c"))
        con = sqlite3.connect(Path(d, "c"))
        try:
            return con.execute(sql, args).fetchall()
        except sqlite3.Error:
            return []
        finally:
            con.close()


def status():
    now = (int(time.time()) + 11644473600) * 1000000  # Chromium 시각 (1601년부터 마이크로초)
    out = {}
    for name, (host, cookie) in SITES.items():
        r = rows("select expires_utc from cookies where name = ? and (host_key = ? or host_key like ?)", (cookie, host, "%." + host))
        out[name] = any(e == 0 or e > now for (e,) in r)
    return out


def forget(name):
    host, _ = SITES[name]
    subprocess.run(["pkill", "-u", "agent", "-x", "chromium"], capture_output=True)
    time.sleep(1.5)
    if DB.is_file():
        con = sqlite3.connect(DB)
        con.execute("delete from cookies where host_key = ? or host_key like ?", (host, "%." + host))
        con.commit()
        con.close()


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "forget" and sys.argv[2] in SITES:
        forget(sys.argv[2])
    print(json.dumps(status()))
