"""RISE 플러그인: 외부 서비스(Notion·Slack·Gmail·Google Drive)를 MCP로 연결.
연결은 OAuth 로그인(PKCE). 자동 등록(DCR)을 지원하면 버튼만, 아니면 사용자가 만든 앱의 Client ID/Secret을 한 번 받음.
토큰은 컨테이너 안(바탕화면 밖)에만 두고, RISE의 도구로는 못 읽게 막음(agent.SECRET).
Google(Gmail·Drive·캘린더·문서·시트·슬라이드·연락처·할 일)은 Google API를 직접 부름 (한 번 로그인, 계정 여러 개, 읽기는 GET만 자유).
앱 정보(Client ID·Secret): apps.json 이 있으면 그것으로 버튼만 (주인의 RISE). 없으면 (공개판 TOP G) 사용자가 자기 Google·Slack 앱을
한 번 만들어 넣음 (OpenClaw·Hermes와 같은 방식): 연결을 누르면 needClient + 안내에 필요한 값(돌아올 주소)을 돌려줌.
Claude 앱·Codex 앱에 연결한 도구와는 따로임."""
import base64, hashlib, json, os, re, secrets, shutil, subprocess, threading, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from . import nbrowser, noca

BRAND = os.environ.get("RISE_BRAND") or "TOP G"  # 사용자에게 보이는 프로그램 이름
STORE = Path.home() / ".claude" / "rise-plugins.json"
# 프로그램에 들어 있는 Google·Slack 앱 정보 (있으면): 사용자는 '연결'을 누르고 로그인만 함 (Codex처럼)
APPS = json.loads((Path(__file__).parent / "apps.json").read_text()) if (Path(__file__).parent / "apps.json").exists() else {}  # 컨테이너 안 (claude-home 볼륨)
REDIRECT = f"http://127.0.0.1:{os.environ.get('RISE_PORT', '8765')}/api/plugins/callback"  # 이 컴퓨터의 RISE 주소
# Slack MCP가 주는 사용자 권한 전부 (바꾸는 도구는 RISE가 승인을 받음). 앱 설정과 로그인 요청이 같아야 함
SLACK_SCOPES = ("canvases:read canvases:write channels:history channels:read channels:write chat:write emoji:read files:read files:write "
                "groups:history groups:read groups:write im:history im:read im:write lists:read lists:write mpim:history mpim:read "
                "mpim:write reactions:read reactions:write search:read.files search:read.im search:read.mpim search:read.private "
                "search:read.public search:read.users users:read users:read.email")
# Slack 직접 연결 (배포용 TOP G): 앱 정보에 redirect가 있으면 Slack MCP 대신 Slack API를 직접 부름.
# Slack MCP는 마켓플레이스·내부 앱만 받아서, 다른 회사 Slack에는 공개 배포 앱 + PKCE + 앱 주소(topg://)로 로그인
SLACK_DIRECT = APPS.get("slack", {}).get("redirect", "") or "topg://slack"   # 앱이 topg:// 주소를 받음 (Mac·Windows 둘 다 등록)
SLACK_AUTH = {"authorization_endpoint": "https://slack.com/oauth/v2/authorize", "token_endpoint": "https://slack.com/api/oauth.v2.access"}
SLACK_USER_SCOPES = ("channels:history,channels:read,groups:history,groups:read,im:history,im:read,mpim:history,mpim:read,chat:write,"
                     "users:read,users:read.email,search:read,reactions:read,reactions:write,files:read,files:write,team:read,emoji:read")
SLACK_READ = {"list", "info", "history", "replies", "members", "get", "lookupByEmail", "test", "getPermalink"}  # 메서드 끝말이 이것이면 읽기
SLACK_BLOCK = ("chat.delete", "chat.deleteScheduledMessage", "files.delete", "conversations.archive", "conversations.kick", "admin.")
# Google: 한 번 로그인하면 아래 서비스 전부. 계정마다 따로 저장 (d["google"]["accounts"][이메일])
GOOGLE = {"authorization_endpoint": "https://accounts.google.com/o/oauth2/v2/auth", "token_endpoint": "https://oauth2.googleapis.com/token"}
GOOGLE_SCOPES = "openid email " + " ".join("https://www.googleapis.com/auth/" + s for s in (
    "gmail.modify", "drive", "calendar", "documents", "spreadsheets", "presentations", "contacts.readonly", "tasks"))
GOOGLE_API = ("https://gmail.googleapis.com/", "https://www.googleapis.com/drive/", "https://www.googleapis.com/upload/drive/",
              "https://www.googleapis.com/calendar/", "https://docs.googleapis.com/", "https://sheets.googleapis.com/",
              "https://slides.googleapis.com/", "https://people.googleapis.com/", "https://tasks.googleapis.com/")

# 자기 앱을 만들 때 여는 주소 (공개판: 사용자마다 자기 Google·Slack 앱). 화면의 '연결 준비'와 connect-google·connect-slack 스킬이 같은 목록을 씀
GOOGLE_SETUP = [
    ("프로젝트 만들기", "https://console.cloud.google.com/projectcreate"),
    ("API 켜기", "https://console.cloud.google.com/flows/enableapi?apiid=gmail.googleapis.com,drive.googleapis.com,"
                "calendar-json.googleapis.com,docs.googleapis.com,sheets.googleapis.com,slides.googleapis.com,people.googleapis.com,"
                "tasks.googleapis.com"),
    ("동의 화면", "https://console.cloud.google.com/auth/overview"),
    ("게시 상태: 프로덕션", "https://console.cloud.google.com/auth/audience"),
    ("OAuth 클라이언트 (데스크톱 앱)", "https://console.cloud.google.com/auth/clients/create"),
]


def slack_manifest_url():
    """Slack '매니페스트로 앱 만들기' 주소: 이름·돌아올 주소·권한·PKCE가 미리 채워진 채로 열림 (사용자는 워크스페이스만 고름)."""
    m = {"display_information": {"name": BRAND},
         "oauth_config": {"redirect_urls": [SLACK_DIRECT], "scopes": {"user": SLACK_USER_SCOPES.split(",")}, "pkce_enabled": True},
         "settings": {"org_deploy_enabled": False, "socket_mode_enabled": False, "token_rotation_enabled": False}}
    return "https://api.slack.com/apps?new_app=1&manifest_json=" + urllib.parse.quote(json.dumps(m, separators=(",", ":")))


def setup_info(service):
    """연결 준비 화면에 보일 단계 (needClient와 같이 감)."""
    if service == "google":
        return {"steps": [{"label": a, "url": b} for a, b in GOOGLE_SETUP]}
    if service == "slack" and SLACK_DIRECT:
        return {"steps": [{"label": "Slack 앱 만들기", "url": slack_manifest_url()}], "redirect": SLACK_DIRECT}
    return {}


CATALOG = [
    {"id": "notion", "name": "Notion", "desc": "페이지·데이터베이스 찾기, 읽기, 쓰기", "url": "https://mcp.notion.com/mcp"},
    {"id": "slack", "name": "Slack", "desc": "채널·메시지 찾기, 읽기, 보내기", "url": "https://mcp.slack.com/mcp", "scopes": SLACK_SCOPES},
    {"id": "google", "name": "Google", "desc": "Gmail·Drive·캘린더·문서·시트·슬라이드·연락처·할 일", "google": True},
    {"id": "github", "name": "GitHub", "desc": "리포 만들기·푸시·PR·이슈", "gh": True},
    # Home Assistant: ha-mcp(HA 안에 설치하는 MCP 서버)가 주는 비밀 주소를 붙여 넣어 연결 (로그인 화면이 없음. 주소가 곧 열쇠)
    {"id": "home", "name": "Home Assistant", "desc": "집 기기 보기·켜고 끄기", "paste": True},
    # 로그인이 필요한 사이트: 사용자가 에이전트 컴퓨터의 브라우저에서 직접 로그인 (비밀번호는 RISE를 거치지 않음).
    # 연결됐는지는 그 브라우저의 쿠키 이름으로만 봄. AI는 같은 브라우저를 agent-browser로 조작해 읽음. 에이전트 컴퓨터가 있을 때, 또는 Docker 없는 Mac 판(nbrowser.py)에서 보임
    {"id": "x", "name": "X", "desc": "글 찾기·읽기", "site": "https://x.com/i/flow/login"},
    {"id": "reddit", "name": "Reddit", "desc": "글·댓글 찾기, 읽기", "site": "https://www.reddit.com/login/"},
    {"id": "linkedin", "name": "LinkedIn", "desc": "사람·채용 찾기, 읽기", "site": "https://www.linkedin.com/login"},
    {"id": "instagram", "name": "Instagram", "desc": "프로필·게시물 읽기", "site": "https://www.instagram.com/accounts/login/"},
    {"id": "facebook", "name": "Facebook", "desc": "글·페이지 읽기", "site": "https://www.facebook.com/login"},
    # NOCA: 로그인이 아니라 이 Mac에 설치하는 것 (noca/). "연결됨" = 설치되고 macOS의 허락도 있음. 화면은 자기 카드로 그림 (상태는 /api/noca)
    {"id": "noca", "name": "NOCA", "desc": "이 Mac을 직접 조작해 일을 끝내는 에이전트", "noca": True},
]
# 설치마다 따로 두는 원격 MCP 플러그인 (extra_plugins.json: RISE와 배포본이 각자 자기 파일을 가짐, 서로 덮어쓰지 않음): id·name·desc·url, 필요하면 localhost(127.0.0.1 대신),
# upload(파일 올리기 도구 이름·인자), note(연결됐을 때 에이전트에게 주는 안내)
EXTRA = Path(__file__).parent / "extra_plugins.json"
CATALOG[4:4] = json.loads(EXTRA.read_text()) if EXTRA.exists() else []
VM_URL = os.environ.get("VM_URL", "")
SITES: dict = {"at": 0.0, "v": {}}


def vm_call(path, body, timeout=20):
    """에이전트 컴퓨터의 조작 서버를 부름 (열쇠는 그 컴퓨터가 만들어 둔 /keys/ctl_token)."""
    req = urllib.request.Request(VM_URL + path, json.dumps(body).encode(),
                                 {"X-Token": Path("/keys/ctl_token").read_text().strip(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout + 5) as r:
            return json.loads(r.read())
    except urllib.error.URLError as e:   # 꺼 둔 컴퓨터: 이름을 못 찾거나 연결이 거절됨 (오래 걸린 명령의 시간 초과는 그대로)
        if isinstance(e.reason, OSError) and not isinstance(e.reason, TimeoutError):
            raise RuntimeError(LINUX_OFF) from e
        raise


LINUX_OFF = "the agent computer (Linux) is turned off; ask the user to turn it on (Computer panel › Linux 켜기)"


def site_logins(fresh=False):
    if nbrowser.OK:   # Docker 없는 판: 이 컴퓨터의 전용 브라우저 (쿠키 이름만 봄)
        if fresh or time.time() - SITES["at"] > 2:
            SITES["v"], SITES["at"] = nbrowser.logins(), time.time()
        return SITES["v"]
    """에이전트 컴퓨터의 브라우저에 로그인돼 있는 사이트 {id: bool}. 쓸 때 물어봄 (2초 안의 거듭된 물음만 묶음)."""
    if not VM_URL:
        return {}
    if fresh or time.time() - SITES["at"] > 2:
        try:
            SITES["v"] = json.loads(vm_call("/run", {"cmd": "python3 /opt/agent/logins.py", "timeout": 10})["out"].strip().splitlines()[-1])
        except Exception:
            SITES["v"] = {}
        SITES["at"] = time.time()
    return SITES["v"]

BY_ID = {p["id"]: p for p in CATALOG}
PENDING: dict[str, dict] = {}  # state → 로그인 기다리는 연결
READ_WORDS = ("search", "fetch", "get", "list", "read", "query", "find", "view", "retrieve", "lookup")
WRITE_WORDS = ("create", "update", "delete", "write", "send", "post", "add", "remove", "move", "edit", "set", "upload",
               "archive", "draft", "modify", "insert", "replace", "comment", "invite", "rename", "duplicate")


def load():
    try:
        d = json.loads(STORE.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except OSError:
        return {}
    except ValueError:   # 깨진 파일: 빈 내용으로 덮어써 연결이 다 사라지지 않게 옆에 남겨 둠
        try:
            STORE.replace(STORE.with_suffix(".bad.json"))
        except OSError:
            pass
        return {}


def save_app(pid, client_id, client_secret):
    """사용자 본인의 Google·Slack 앱 정보(비서나 사용자의 AI가 만들어 줌)를 저장. 이후 '연결'은 로그인만."""
    if pid not in ("google", "slack") or not client_id.strip():
        raise ValueError("google 또는 slack, 그리고 client_id 필요")
    d = load()
    d.setdefault(pid, {}).update(client_id=client_id.strip(), client_secret=client_secret.strip())
    save(d)


def import_inbox():
    """RISE 폴더의 connect/ 에 놓인 앱 정보 파일을 가져옴 (Google 클라이언트 JSON, 또는 {"plugin","client_id","client_secret"}).
    가져온 파일은 trash 로 옮김 (비밀이 폴더에 남지 않게)."""
    home = os.environ.get("RISE_HOME")
    box = Path(home) / "connect" if home else None
    if not box or not box.is_dir():
        return []
    done = []
    for f in sorted(box.glob("*.json")):
        try:
            j = json.loads(f.read_text(encoding="utf-8"))
            g = j.get("installed") or j.get("web")
            if j.get("plugin") == "phone":  # 전화: {"plugin":"phone","key":"Bland API 키","to":"+1…"}
                from topg import phone
                phone.setup({"provider": "bland", "key": j.get("key", ""), "to": j.get("to", "")})
                done.append("phone")
            else:
                pid, cid, sec = ("google", g["client_id"], g.get("client_secret", "")) if g else (j["plugin"], j["client_id"], j.get("client_secret", ""))
                save_app(pid, cid, sec)
                done.append(pid)
        except (OSError, ValueError, KeyError, TypeError):
            continue
        trash = Path(home) / "trash" / time.strftime("%Y-%m-%d")
        trash.mkdir(parents=True, exist_ok=True)
        shutil.move(str(f), str(trash / f"{int(time.time())}-{f.name}"))  # 다른 마운트라 rename 대신
    return done


def save(d):
    """임시 파일에 다 쓴 뒤 바꿔 넣음: 쓰는 중에 꺼져도 파일이 반쯤 쓰인 채 남지 않음."""
    STORE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STORE.with_suffix(".tmp")
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:   # 처음부터 나만 읽게
        f.write(json.dumps(d))
    os.chmod(tmp, 0o600)
    os.replace(tmp, STORE)


def http(url, data=None, headers=None, form=False):
    """JSON 받기. data가 dict면 JSON(또는 form=True면 폼)으로 보냄."""
    body = None
    h = {"User-Agent": "RISE/0.1", "Accept": "application/json", **(headers or {})}
    if data is not None:
        body = urllib.parse.urlencode(data).encode() if form else json.dumps(data).encode()
        h["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
    with urllib.request.urlopen(urllib.request.Request(url, body, h), timeout=20) as r:
        return json.load(r)


def discover(url):
    """MCP 서버의 OAuth 정보: 보호 자원 메타데이터 → 인증 서버 메타데이터."""
    p = urllib.parse.urlparse(url)
    origin = f"{p.scheme}://{p.netloc}"
    for m in (f"{origin}/.well-known/oauth-protected-resource{p.path}", f"{origin}/.well-known/oauth-protected-resource"):
        try:
            res = http(m)
            break
        except Exception:
            res = None
    if not res:
        raise RuntimeError("이 서비스의 로그인 정보를 찾지 못함")
    a = urllib.parse.urlparse(res["authorization_servers"][0].rstrip("/"))
    for m in (f"{a.scheme}://{a.netloc}/.well-known/oauth-authorization-server{a.path}",
              f"{a.scheme}://{a.netloc}/.well-known/openid-configuration"):
        try:
            return res, http(m)
        except Exception:
            continue
    raise RuntimeError("로그인 서버 정보를 찾지 못함")


def status():
    """화면에 보일 목록: 연결됐는지, 앱 정보가 필요한지."""
    d = load()
    out = []
    for p in CATALOG:
        if p.get("noca"):
            if noca.OK:
                out.append({k: p[k] for k in ("id", "name", "desc", "noca")} | {"connected": noca.usable(), "accounts": [], "account": ""})
            continue
        if p.get("site"):
            if VM_URL or nbrowser.OK:
                out.append({k: p.get(k) for k in ("id", "name", "desc")} | {"site": True, "connected": bool(site_logins().get(p["id"])), "accounts": [], "account": ""})
            continue
        s = d.get("google" if p.get("google") else p["id"], {})
        if p["id"] == "slack" and SLACK_DIRECT:
            slack_accounts(s)
        accounts = sorted(s.get("accounts", {}))
        last = max(s.get("accounts", {}).items(), key=lambda kv: kv[1].get("at", 0), default=("", {}))  # 마지막으로 로그인한 계정
        if p.get("paste"):
            out.append({k: p.get(k) for k in ("id", "name", "desc", "paste")} | {"connected": bool(s.get("url")), "accounts": [],
                                                                                "account": urllib.parse.urlsplit(s.get("url", "")).hostname or ""})
            continue
        if p.get("gh"):  # 로그인은 gh가 갖고 있음
            user = gh_user()
            out.append({k: p.get(k) for k in ("id", "name", "desc", "gh")} | {"connected": bool(user), "accounts": [], "account": user,
                                                                             "repos": [list(x) for x in gh_repos()] if user else []})  # 채팅창 @GitHub/리포
            continue
        out.append({k: p.get(k) for k in ("id", "name", "desc", "google", "logo")}
                   | {"multi": bool(p.get("google") or (p["id"] == "slack" and SLACK_DIRECT)),  # 계정 여러 개
                      "connected": bool(s.get("access") or accounts), "hasClient": bool(s.get("client_id")), "accounts": accounts,
                      # 사용자가 넣은 자기 앱 (프로그램에 든 앱·자동 등록 앱이 아님): 잘못 만들었으면 '앱 다시 넣기'로 바꿈
                      "ownApp": bool(s.get("client_id")) and not s.get("registered")
                                and s.get("client_id") != APPS.get("google" if p.get("google") else p["id"], {}).get("client_id"),
                      "last": last[0], "stamp": last[1].get("at", 0)})
    return out


def is_connected(pid):
    """이 플러그인 하나가 지금 연결돼 있는가 (대화 속 연결 카드가 기다리며 몇 초마다 봄). 목록 전체를 만들지 않아 가벼움."""
    p = BY_ID.get(pid)
    if not p:
        return False
    if p.get("noca"):
        return noca.usable()
    if p.get("site"):
        return bool((VM_URL or nbrowser.OK) and site_logins(fresh=True).get(pid))
    if p.get("gh"):
        return bool(gh_user())
    s = load().get("google" if p.get("google") else pid, {})
    return bool(s.get("url")) if p.get("paste") else bool(s.get("access") or s.get("accounts"))


def start(pid, client_id="", client_secret="", url="", reset=False):
    """로그인 주소를 만듦. 자동 등록이 되면 RISE를 등록하고, 아니면 받은 앱 정보를 씀."""
    p = BY_ID[pid]
    if p.get("noca"):
        return {"noca": True}
    if p.get("site"):  # 에이전트 컴퓨터의 브라우저에 로그인 화면을 띄움 → 화면이 Computer 패널을 열고 사용자가 넘겨받아 직접 로그인
        if nbrowser.OK:   # Docker 없는 판: 로그인 화면을 이 컴퓨터의 전용 브라우저 창으로 띄움 (사용자가 직접 로그인, 확인되면 창이 닫힘)
            nbrowser.want(pid)
            nbrowser.ensure(headed=True, url=p["site"])
            SITES["at"] = 0.0
            return {"window": True}
        r = vm_call("/action", {"action": "open_url", "url": p["site"]})
        if not r.get("ok"):
            raise RuntimeError(r.get("error") or "에이전트 컴퓨터 응답 없음")
        return {"vm": True}
    if p.get("paste"):
        url = url.strip()
        if not url:
            return {"needUrl": True}
        if not re.match(r"https?://[^\s/]+/\S*$", url):
            raise RuntimeError("주소가 아님")
        names = read_tools(url, "", every=True)  # 실제로 답하는지 확인 (안 되면 여기서 실패)
        d = load()
        d[pid] = {"url": url, "readonly": read_tools(url, "")}
        save(d)
        return {"connected": True, "tools": len(names)}
    if p.get("gh"):
        return gh_start()
    key = "google" if p.get("google") else pid
    direct = pid == "slack" and SLACK_DIRECT
    res, auth = ({}, GOOGLE) if p.get("google") else ({}, SLACK_AUTH) if direct else discover(p["url"])
    d = load()
    s = d.setdefault(key, {})
    if not s.get("client_id") and key in APPS:
        s.update(APPS[key])
    if reset:   # '앱 다시 넣기': 사용자가 넣은 앱 정보를 지우고 연결 준비부터 다시 (로그인한 계정은 그대로)
        for k in ("client_id", "client_secret"):
            s.pop(k, None)
        save(d)
    if direct and APPS.get("slack", {}).get("client_id"):  # 프로그램에 든 Slack 앱이 있으면 그것으로 (PKCE라 비밀 키 없음)
        s["client_id"] = APPS["slack"]["client_id"]
        s.pop("client_secret", None)
    if client_id:
        s.update(client_id=client_id.strip(), client_secret=client_secret.strip())
    loop = REDIRECT.replace("127.0.0.1", "localhost") if p.get("localhost") else REDIRECT   # 127.0.0.1을 거절하는 서버 (localhost만 받음)
    # 자동 등록한 앱은 돌아올 주소(포트)나 등록받은 서버가 바뀌면 다시 등록 (예: 플러그인 주소를 스테이징에서 프로덕션으로 옮김)
    if s.get("registered") and (s.get("registered") != loop or s.get("reg_at") != auth.get("registration_endpoint")):
        for k in ("client_id", "client_secret", "registered"):
            s.pop(k, None)
    if not s.get("client_id"):
        if not auth.get("registration_endpoint"):   # 자동 등록이 안 되는 서비스 (Google, Slack): 사용자가 만든 앱 정보를 한 번 받음
            return {"needClient": True, "service": key, **setup_info(key)}
        reg = http(auth["registration_endpoint"], {"client_name": BRAND, "redirect_uris": [loop],
                                                    "grant_types": ["authorization_code", "refresh_token"],
                                                    "response_types": ["code"], "token_endpoint_auth_method": "none"})
        s.update(client_id=reg["client_id"], client_secret=reg.get("client_secret", ""), registered=loop, reg_at=auth["registration_endpoint"])
    save(d)
    verifier = secrets.token_urlsafe(48)
    state = secrets.token_urlsafe(24)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    scope = GOOGLE_SCOPES if p.get("google") else p.get("scopes") or " ".join(res.get("scopes_supported") or [])
    redirect = SLACK_DIRECT if direct else loop
    q = {"response_type": "code", "client_id": s["client_id"], "redirect_uri": redirect, "state": state,
         "code_challenge": challenge, "code_challenge_method": "S256"}
    if direct:
        q["user_scope"], scope = SLACK_USER_SCOPES, ""
    elif not p.get("google"):
        q["resource"] = res.get("resource") or p["url"]
    if scope and scope != "default":
        q["scope"] = scope
    if p.get("google"):  # 새로 고칠 토큰을 받고, 매번 계정을 고르게 (계정 여러 개)
        q |= {"access_type": "offline", "prompt": "consent select_account"}
    PENDING[state] = {"pid": pid, "key": key, "verifier": verifier, "token": auth["token_endpoint"], "resource": q.get("resource"),
                      "redirect": redirect, "at": time.time(), "issuer": auth.get("issuer", "")}
    return {"url": auth["authorization_endpoint"] + "?" + urllib.parse.urlencode(q)}


def finish(state, code, iss=""):
    """로그인 뒤 돌아온 code를 토큰으로 바꿔 저장하고, 도구 목록(읽기 전용 여부)을 받아 둠.
    iss: 서비스가 함께 보낸 발급자. 있으면 로그인을 시작한 서버와 같아야 함 (다른 서버가 끼어든 응답을 막음)."""
    pend = PENDING.pop(state, None)
    if not pend or time.time() - pend["at"] > 900:
        raise RuntimeError(f"로그인 시간 초과. {BRAND}에서 다시 연결하세요")
    if iss and pend.get("issuer") and iss.rstrip("/") != pend["issuer"].rstrip("/"):
        raise RuntimeError("로그인 응답의 서버가 다름")
    d = load()
    key = pend.get("key", pend["pid"])
    s = d[key]
    form = {"grant_type": "authorization_code", "code": code, "redirect_uri": pend.get("redirect", REDIRECT), "client_id": s["client_id"],
            "code_verifier": pend["verifier"]} | ({"resource": pend["resource"]} if pend["resource"] else {})
    if s.get("client_secret"):
        form["client_secret"] = s["client_secret"]
    full = http(pend["token"], form, form=True)
    tok = full.get("authed_user") or full  # Slack은 사용자 토큰을 authed_user 안에 줌
    if not tok.get("access_token"):
        raise RuntimeError("토큰 받기 실패" + (f" ({full['error']})" if full.get("error") else ""))
    if key == "google":  # 계정(이메일)마다 따로
        email = id_email(tok.get("id_token", ""))
        old = s.setdefault("accounts", {}).get(email, {})
        s["accounts"][email] = {"access": tok["access_token"], "refresh": tok.get("refresh_token") or old.get("refresh", ""),
                                "expires": time.time() + float(tok.get("expires_in") or 3600), "at": time.time()}
        save(d)
        return f"{BY_ID[pend['pid']]['name']} ({email})"
    if key == "slack" and SLACK_DIRECT:  # 워크스페이스·계정마다 따로 (Google처럼 여러 개). 도구 목록(MCP)이 없음: slack 도구로 직접 부름
        team = (full.get("team") or {}).get("name", "") or "Slack"
        acct = {"access": tok["access_token"], "refresh": tok.get("refresh_token", ""), "token_url": pend["token"], "client_id": s["client_id"],
                "expires": time.time() + float(tok.get("expires_in") or 3600 * 24 * 365), "at": time.time()}
        email = ""
        try:  # 어느 계정인지 보이게 메일 주소를 붙임 (못 받으면 워크스페이스 이름만)
            me = http("https://slack.com/api/users.info", {"user": tok.get("id", "")}, {"Authorization": "Bearer " + acct["access"]}, form=True)
            email = ((me.get("user") or {}).get("profile") or {}).get("email", "")
        except Exception:
            pass
        name = f"{team} · {email}" if email else team
        slack_accounts(s)[name] = acct
        save(d)
        return f"Slack ({name})"
    s.update(access=tok["access_token"], refresh=tok.get("refresh_token", s.get("refresh", "")), token_url=pend["token"],
             resource=pend["resource"], expires=time.time() + float(tok.get("expires_in") or 3600 * 24 * 365))
    save(d)
    try:
        s["tools"] = read_tools(BY_ID[pend["pid"]]["url"], s["access"], every=True)
        s["readonly"] = read_tools(BY_ID[pend["pid"]]["url"], s["access"])
        save(d)
    except Exception:
        pass
    return BY_ID[pend["pid"]]["name"]


def disconnect(pid, account=""):
    """이 컴퓨터에서 지우고 서비스 쪽 토큰도 취소. 서비스 쪽까지 끊겼으면 True (화면이 False일 때 알려 줌)."""
    if BY_ID[pid].get("noca"):   # 지우기는 자기 카드에서 (/api/noca/remove)
        return True
    if BY_ID[pid].get("gh"):
        return gh_logout()
    if BY_ID[pid].get("site"):  # 그 브라우저에서 이 사이트의 쿠키를 지움. 사이트 쪽 로그인 기록은 사이트에서 로그아웃해야 끝나므로 False
        if nbrowser.OK:
            nbrowser.forget(pid)
        else:
            vm_call("/run", {"cmd": f"python3 /opt/agent/logins.py forget {pid}", "timeout": 20})
        SITES["at"] = 0.0
        return False
    d = load()
    if BY_ID[pid].get("paste"):  # 주소만 지우면 끝 (취소할 토큰이 없음)
        d.pop(pid, None)
        save(d)
        return True
    if BY_ID[pid].get("google"):  # Google은 계정 하나만 (앱 정보는 남김)
        s = d.get("google", {}).get("accounts", {}).pop(account, None)
    elif pid == "slack" and SLACK_DIRECT:  # Slack도 계정 하나만
        s = slack_accounts(d.get("slack", {})).pop(account, None)
    else:
        s = d.pop(pid, None)  # 자동 등록한 앱 정보(Notion)는 지움 (다시 연결하면 새로)
        if s and pid == "slack":  # 사용자가 만든 Slack 앱 정보는 남김 (다시 연결은 로그인만)
            d[pid] = {k: s[k] for k in ("client_id", "client_secret") if s.get(k)}
    save(d)
    return revoke(pid, s) if s else True


def revoke(pid, s):
    """끊을 때 서비스 쪽 토큰도 취소. 이 컴퓨터에서 지우기만 하면 서비스는 그 토큰을 계속 받아 줌. 실패해도 지우기는 이미 끝남."""
    def post(url, form, headers=None, tries=3):
        req = urllib.request.Request(url, urllib.parse.urlencode(form).encode(),
                                     {"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "RISE/0.1", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read()
        except urllib.error.HTTPError as e:   # 503: 잠깐 장애 → 알려 준 만큼(없으면 5초) 기다렸다 다시
            if e.code != 503 or tries <= 1:
                raise
            time.sleep(min(float(e.headers.get("Retry-After") or 5), 15))
            return post(url, form, headers, tries - 1)
    tokens = [t for t in (s.get("refresh"), s.get("access")) if t]
    try:
        if pid == "google":  # refresh 토큰을 취소하면 그 로그인 전체가 끊김
            post("https://oauth2.googleapis.com/revoke", {"token": tokens[0]})
        elif pid == "slack":
            r = json.loads(post("https://slack.com/api/auth.revoke", {}, {"Authorization": "Bearer " + s["access"]}))
            if not r.get("ok"):
                raise RuntimeError(r.get("error"))
        else:  # Notion 등 MCP 서버: 인증 서버가 알려 주는 취소 주소 (RFC 7009)
            url = discover(BY_ID[pid]["url"])[1].get("revocation_endpoint")
            if not url:
                raise RuntimeError("취소 주소가 없음")
            for t in tokens:
                post(url, {"token": t, "client_id": s.get("client_id", "")} | ({"client_secret": s["client_secret"]} if s.get("client_secret") else {}))
    except Exception as e:
        print(f"{pid} 토큰 취소 실패: {e}", flush=True)
        return False
    return True


def label(email):
    """Google 계정 이름표 (화면의 acctLabel과 같음): gmail.com이면 아이디, 회사 메일이면 회사 이름."""
    user, _, domain = email.partition("@")
    return user if domain == "gmail.com" else domain.split(".")[0]


def id_email(id_token):
    """Google이 토큰과 함께 준 id_token(JWT)에서 이메일. 토큰 주소에서 바로 받은 것이라 서명 확인은 안 함."""
    part = id_token.split(".")[1] if id_token.count(".") == 2 else ""
    claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)) or b"{}") if part else {}
    if not claims.get("email"):
        raise RuntimeError("Google 계정 이메일 받기 실패")
    return claims["email"]


def google_call(account, method, url, params=None, body=None):
    """Gmail·Drive API 한 번. 지우기(DELETE)는 영구 삭제라 막음 (휴지통은 POST …/trash). 메일 본문은 글자로 풀어 줌."""
    method = method.upper()
    if method == "DELETE":
        raise ValueError(f"영구 삭제는 {BRAND}에서 지원하지 않음. 휴지통으로 옮기기(trash) 사용")
    if not url.startswith(GOOGLE_API):
        raise ValueError("Google 서비스 주소만 가능: " + ", ".join(GOOGLE_API))
    d = load()
    a = d.get("google", {}).get("accounts", {}).get(account)
    if not a:
        raise ValueError(f"연결되지 않은 Google 계정: {account}")
    if time.time() > a["expires"] - 120:
        s = d["google"]
        try:
            tok = http(GOOGLE["token_endpoint"], {"grant_type": "refresh_token", "refresh_token": a["refresh"],
                                                  "client_id": s["client_id"], "client_secret": s.get("client_secret", "")}, form=True)
        except urllib.error.HTTPError:  # 테스트 상태 앱은 7일마다 로그인이 끝남
            raise ValueError(f"{account} 로그인 만료. 플러그인의 Google '계정 추가'로 이 계정을 다시 연결하세요 "
                             "(connect_plugin으로 연결 카드를 보여 주세요)")
        a.update(access=tok["access_token"], expires=time.time() + float(tok.get("expires_in") or 3600))
        save(d)
    if params:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params, doseq=True)
    req = urllib.request.Request(url, None if body is None else json.dumps(body).encode(), method=method,
                                 headers={"Authorization": "Bearer " + a["access"], "Content-Type": "application/json", "User-Agent": "RISE/0.1"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            ctype, raw = r.headers.get_content_type(), r.read()
    except urllib.error.HTTPError as e:
        return f"HTTP {e.code}: " + e.read().decode(errors="replace")[:4000]
    if ctype == "application/json":
        data = json.loads(raw or b"{}")
        mail_text(data)
        text = json.dumps(data, ensure_ascii=False)
    elif ctype.startswith("text/"):
        text = raw.decode(errors="replace")
    else:
        text = f"({ctype}, {len(raw)} bytes: 글자가 아니라 표시할 수 없음)"
    return text if len(text) <= 60000 else text[:60000] + "\n… (길어서 잘림)"


def slack_read(method):
    """읽기만 하는 Slack 메서드인지 (승인 없이). search.* 와 …list/info/history 등."""
    return method.startswith("search.") or method.rsplit(".", 1)[-1] in SLACK_READ


def slack_accounts(s):
    """연결된 Slack 계정들 {"워크스페이스 · 메일": 토큰…}. 예전에 한 계정만 저장하던 것은 여기로 옮김."""
    a = s.setdefault("accounts", {})
    if s.get("access"):
        a[s.get("team") or "Slack"] = {k: s.pop(k) for k in ("access", "refresh", "token_url", "expires") if k in s} | {"client_id": s.get("client_id", ""), "at": time.time()}
        s.pop("team", None)
    return a


def slack_names():
    return sorted(slack_accounts(load().get("slack", {})))


def slack_call(method, params=None, account=""):
    """Slack Web API 한 번 (사용자 본인 토큰). 메시지·파일 영구 삭제와 관리자 메서드는 막음. 계정이 여럿이면 account로 고름."""
    if not re.fullmatch(r"[a-zA-Z]+(\.[a-zA-Z]+)+", method or ""):
        raise ValueError("Slack 메서드 이름 필요 (예: conversations.list)")
    if method.startswith(SLACK_BLOCK):
        raise ValueError(f"{method}는 {BRAND}에서 지원하지 않음 (영구 삭제·관리자 기능)")
    d = load()
    accts = slack_accounts(d.get("slack", {}))
    if not accts:
        raise ValueError("Slack 연결 안 됨. connect_plugin으로 연결 카드를 보여 주세요")
    names = [n for n in accts if account.lower() in n.lower()] if account else list(accts)
    if len(names) != 1:
        raise ValueError("account로 Slack 계정 선택 필요: " + ", ".join(accts))
    s = accts[names[0]]
    try:
        with REFRESH_LOCK:   # 갱신마다 refresh 토큰이 바뀌므로 둘이 동시에 하면 하나가 실패해 연결이 끊김
            refresh("slack", s)
            save(d)
    except Exception:
        if not s.get("access"):   # 로그인이 만료됨: 이 계정을 빼서 플러그인 화면에 '연결'로 보이게
            accts.pop(names[0], None)
            save(d)
            raise ValueError(f"Slack 로그인 만료 ({names[0]}). 플러그인에서 Slack을 다시 연결하세요 (connect_plugin)")
        raise ValueError("Slack 서버에 잠시 닿지 않음. 잠시 뒤 다시 시도")
    form = {k: (v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)) for k, v in (params or {}).items()}
    r = http("https://slack.com/api/" + method, form, {"Authorization": "Bearer " + s["access"]}, form=True)
    text = json.dumps(r, ensure_ascii=False)
    return text if len(text) <= 60000 else text[:60000] + "\n… (길어서 잘림)"


def mail_text(x):
    """Gmail 메시지의 base64 본문을 글자로 (text/plain 그대로, text/html은 태그를 뺌, 첨부는 크기만)."""
    if isinstance(x, list):
        for v in x:
            mail_text(v)
    elif isinstance(x, dict):
        b = x.get("body")
        if isinstance(b, dict) and "data" in b:
            raw = base64.urlsafe_b64decode(b.pop("data") + "==")
            mt = x.get("mimeType", "")
            if mt.startswith("text/"):
                t = raw.decode(errors="replace")
                b["text"] = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t)) if mt == "text/html" else t
        for v in x.values():
            mail_text(v)


def refresh(pid, s):
    if not s.get("refresh") or time.time() < s.get("expires", 0) - 120:
        return
    form = {"grant_type": "refresh_token", "refresh_token": s["refresh"], "client_id": s["client_id"]} | ({"resource": s["resource"]} if s.get("resource") else {})
    if s.get("client_secret"):
        form["client_secret"] = s["client_secret"]
    try:
        tok = http(s["token_url"], form, form=True)
    except urllib.error.HTTPError as e:
        if e.code == 400 and b"invalid_grant" in e.read():   # 서비스에서 로그아웃함: 연결 끊김으로 (다시 연결하면 처음부터)
            for k in ("access", "refresh", "expires"):
                s.pop(k, None)
        raise   # 그 밖(503 등 일시 장애)은 그대로 두고 다음에 다시
    if tok.get("ok") is False:   # Slack은 실패도 200으로 줌 ({"ok": false, "error": …}). 갱신 토큰은 30일이면 만료
        if tok.get("error") in ("invalid_refresh_token", "invalid_grant", "token_revoked", "token_expired", "invalid_auth"):
            for k in ("access", "refresh", "expires"):
                s.pop(k, None)
        raise RuntimeError(tok.get("error") or "refresh failed")
    tok = tok.get("authed_user") or tok
    s.update(access=tok["access_token"], refresh=tok.get("refresh_token", s["refresh"]),   # 갱신마다 새 값이 오면 꼭 바꿔 둠
             expires=time.time() + float(tok.get("expires_in") or 3600))


REFRESH_LOCK = threading.Lock()   # 갱신은 한 번에 하나: 갱신마다 refresh 토큰이 바뀌는 서비스는 둘이 동시에 하면 하나가 실패함


def servers():
    """연결된 플러그인을 Claude의 MCP 서버 설정으로 (토큰이 곧 끝나면 새로 고침)."""
    with REFRESH_LOCK:
        return _servers()


def _servers():
    d, out = load(), {}
    for pid, s in d.items():
        if pid in BY_ID and BY_ID[pid].get("paste") and s.get("url"):
            out[pid] = {"type": "http", "url": s["url"]}
            continue
        if not s.get("access") or pid not in BY_ID or (pid == "slack" and SLACK_DIRECT):
            continue
        try:
            refresh(pid, s)
        except Exception:
            continue
        out[pid] = {"type": "http", "url": BY_ID[pid]["url"], "headers": {"Authorization": "Bearer " + s["access"]}}
    save(d)
    return out


# GitHub: 공식 gh 프로그램의 코드 입력 로그인 (앱 등록 없음). 로그인 정보는 gh가 /home/rise/.config/gh 에 보관 (볼륨).
# AI는 Bash에서 gh·git을 그대로 씀 (리포 만들기·푸시·PR·이슈). 토큰을 보는 명령은 agent.py의 BASH_SECRET이 막음
GH_HOSTS = Path.home() / ".config" / "gh" / "hosts.yml"
GH: dict = {"proc": None, "code": ""}


def gh_user():
    """연결된 GitHub 계정 이름 (없으면 빈 문자열). 파일만 봄: 화면과 지시문이 자주 물어서 인터넷을 안 씀."""
    try:
        t = GH_HOSTS.read_text()
    except OSError:
        return ""
    m = re.search(r"^\s+user:\s*(\S+)", t, re.M)
    return m.group(1) if m and "oauth_token" in t else ""


GH_REPOS: dict = {"rows": None, "failed": 0.0}  # 접근할 수 있는 리포 [(이름, private|public)]. None = 아직 안 받음


def gh_repos(fresh=False):
    """내 리포 + 초대받은 리포 + 조직 리포 (gh repo list는 내 것만 보여 줌).
    연결했을 때 한 번 받고, 그 뒤로는 쓰는 순간(카드를 펼칠 때·채팅창에서 @GitHub을 고를 때)에 fresh로 새로 받음. 시간마다 받지 않음."""
    # 못 받았으면 5분 동안 다시 묻지 않음: 실패한 채로 두면 채팅 지시문·플러그인 화면이 열릴 때마다 최대 60초씩 멈춤
    if (fresh or GH_REPOS["rows"] is None) and gh_user() and (fresh or time.time() - GH_REPOS["failed"] > 300):
        try:
            r = subprocess.run(["gh", "api", "--paginate", "user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member",
                                "-q", '.[] | [.full_name, (if .private then "private" else "public" end)] | @tsv'],
                               stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
            if r.returncode == 0:
                GH_REPOS["rows"] = [tuple(ln.split("\t")) for ln in r.stdout.splitlines() if "\t" in ln]
            else:
                GH_REPOS["failed"] = time.time()
        except Exception:
            GH_REPOS["failed"] = time.time()
    return GH_REPOS["rows"] or []


def gh_start():
    """gh 로그인을 띄우고 화면에 보일 코드를 돌려줌. 사용자가 github.com/login/device 에서 코드를 넣으면 gh가 마저 끝냄."""
    old = GH.get("proc")
    if old and old.poll() is None:
        old.kill()
    p = subprocess.Popen(["gh", "auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web",
                          "--insecure-storage"],   # 앱 전용 홈의 파일에 둠: 연결됐는지를 그 파일로 보고, 사용자의 gh와 섞이지 않음
                         stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         env=os.environ | {"GH_PROMPT_DISABLED": "1", "BROWSER": "true"})  # 컨테이너에는 브라우저가 없음: 여는 척만
    code, seen = "", []
    for line in p.stdout:  # "! First copy your one-time code: ABCD-1234"
        seen.append(line.strip())
        m = re.search(r"\b([A-Z0-9]{4}-[A-Z0-9]{4})\b", line)
        if m:
            code = m.group(1)
            break
    if not code:
        raise RuntimeError("GitHub 로그인 코드 받기 실패: " + " ".join(seen)[-200:])
    GH.update(proc=p, code=code)
    threading.Thread(target=gh_wait, args=(p,), daemon=True).start()
    return {"url": "https://github.com/login/device", "code": code}


def gh_wait(p):
    """로그인이 끝나면 git이 같은 로그인을 쓰게 하고, 커밋에 찍힐 이름을 계정 이름으로."""
    p.stdout.read()
    p.wait()
    GH["code"] = ""
    GH_REPOS["rows"] = None
    if p.returncode != 0:
        return
    gh_repos()  # 연결했을 때 리포 목록을 받아 둠
    run = lambda *a: subprocess.run(a, capture_output=True, text=True, timeout=30)
    run("gh", "auth", "setup-git")
    who = run("gh", "api", "user", "-q", '[.login, (.id|tostring)] | join(" ")').stdout.split()
    if len(who) == 2 and not run("git", "config", "--global", "user.name").stdout.strip():
        run("git", "config", "--global", "user.name", who[0])
        run("git", "config", "--global", "user.email", f"{who[1]}+{who[0]}@users.noreply.github.com")


def gh_logout():
    """이 컴퓨터의 gh 로그인과 커밋 이름을 지움. 토큰은 여기에만 있었으므로 지우면 아무도 못 씀.
    GitHub 쪽 허용 기록(Authorized OAuth Apps › GitHub CLI)은 남음: False를 돌려줘 화면이 알림.
    GitHub의 토큰 취소 주소(credentials/revoke)는 쓰지 않음: 2026-11-11에 써 보니 같은 계정의 GitHub CLI 로그인이
    전부(이 컴퓨터 터미널의 gh 포함) 함께 끊겼음."""
    GH_REPOS["rows"] = None
    run = lambda *a: subprocess.run(a, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=30)
    run("gh", "auth", "logout", "--hostname", "github.com")
    for k in ("user.name", "user.email"):  # 연결할 때 넣은 커밋 이름도 지움 (다른 계정으로 다시 연결하면 그 이름으로)
        run("git", "config", "--global", "--unset", k)
    return False


def detail(pid):
    """플러그인 카드를 펼쳤을 때 보일 것: 연결된 계정과 닿는 범위 (리포·채널·도구). 못 가져오면 빈 목록."""
    p = BY_ID[pid]
    out = {"account": "", "title": "", "items": []}
    try:
        if p.get("site") or p.get("noca"):
            return out
        if p.get("paste"):
            u = load().get(pid, {}).get("url", "")
            return out | {"account": urllib.parse.urlsplit(u).hostname or "", "title": "도구",
                          "items": [{"name": n, "note": ""} for n in read_tools(u, "", every=True)]}
        if p.get("gh"):
            out |= {"account": gh_user(), "title": "리포", "items": [{"name": n, "note": v} for n, v in gh_repos(fresh=True)]}
        elif p.get("google"):
            out |= {"title": "서비스", "items": [{"name": n} for n in ("Gmail", "Drive", "Calendar", "Docs", "Sheets", "Slides", "Contacts", "Tasks")]}
        elif pid == "slack" and SLACK_DIRECT:
            out["title"] = "채널"
            for name in sorted(slack_accounts(load().get("slack", {}))):  # 계정마다 들어가 있는 채널
                ch = json.loads(slack_call("users.conversations", {"types": "public_channel,private_channel", "exclude_archived": "true", "limit": "200"}, name))
                out["items"] += [{"name": "#" + c["name"], "note": name.split(" · ")[0]} for c in ch.get("channels", [])]
        else:  # Notion 같은 MCP 플러그인: AI가 쓸 수 있는 도구 이름
            d = load()
            s = d.get(pid, {})
            refresh(pid, s)
            save(d)
            out |= {"title": "도구", "items": [{"name": t} for t in read_tools(p["url"], s["access"], every=True)]}
    except Exception:
        pass
    return out


def rpc(url, token, method, params, session=None, rid=1, timeout=20):
    """MCP 요청 하나 (Streamable HTTP: JSON이나 SSE로 답이 옴)."""
    h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
         "MCP-Protocol-Version": "2025-06-18", "User-Agent": "RISE/0.1"} | ({"Authorization": "Bearer " + token} if token else {})
    if session:
        h["Mcp-Session-Id"] = session
    msg = {"jsonrpc": "2.0", "method": method, "params": params} | ({"id": rid} if rid else {})
    with urllib.request.urlopen(urllib.request.Request(url, json.dumps(msg).encode(), h), timeout=timeout) as r:
        session = r.headers.get("Mcp-Session-Id") or session
        raw = r.read().decode()
    if not rid:
        return None, session
    if raw.lstrip().startswith("{"):
        return json.loads(raw), session
    for line in raw.splitlines():
        if line.startswith("data:") and '"id"' in line:
            return json.loads(line[5:]), session
    return {}, session


EXT = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif", "video/mp4": ".mp4", "video/webm": ".webm",
       "audio/mpeg": ".mp3", "audio/wav": ".wav", "application/pdf": ".pdf", "application/zip": ".zip"}


def download(pid, url, folder):
    """연결된 플러그인의 결과물 주소(상대 주소 가능)를 그 플러그인 토큰으로 받아 folder에 저장하고 경로를 돌려줌.
    그 플러그인 서버와 같은 주소만 받음 (토큰을 다른 곳에 보내지 않음). 토큰은 도구 결과에 나오지 않음."""
    if pid not in BY_ID or not BY_ID[pid].get("url"):
        raise ValueError("이 플러그인은 파일 받기를 지원하지 않음")
    base = urllib.parse.urlsplit(BY_ID[pid]["url"])
    full = urllib.parse.urljoin(f"{base.scheme}://{base.netloc}/", url)
    if urllib.parse.urlsplit(full).netloc != base.netloc:
        raise ValueError(f"{BY_ID[pid]['name']} 서버의 주소만 받을 수 있음")
    with REFRESH_LOCK:
        d = load()
        s = d.get(pid, {})
        if not s.get("access"):
            raise RuntimeError(f"{BY_ID[pid]['name']} 연결 안 됨")
        refresh(pid, s)
        save(d)
    class Keep(urllib.request.HTTPRedirectHandler):   # 넘겨주는 주소(서명 주소)로는 토큰 없이 감: 토큰이 저장소로 새지 않게
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            new = super().redirect_request(req, fp, code, msg, headers, newurl)
            if new and urllib.parse.urlsplit(newurl).netloc != base.netloc:
                new.remove_header("Authorization")
            return new
    req = urllib.request.Request(full, headers={"Authorization": "Bearer " + s["access"], "User-Agent": "RISE/0.1"})
    try:
        r = urllib.request.build_opener(Keep).open(req, timeout=120)
    except urllib.error.HTTPError as e:
        raise RuntimeError("잠시 장애, 조금 뒤 다시" if e.code == 503 else f"받기 실패 ({e.code})")
    with r:
        kind = r.headers.get_content_type()
        if kind == "text/html":   # 로그인 화면 같은 웹 페이지: 결과물이 아님
            raise RuntimeError("결과물 대신 웹 페이지가 옴 (이 주소는 로그인 뒤에 있음). 도구가 준 파일 주소를 그대로 쓸 것")
        m = re.search(r'filename\*?=(?:UTF-8\'\')?"?([^";]+)', r.headers.get("Content-Disposition", ""))
        q = urllib.parse.parse_qs(urllib.parse.urlsplit(full).query)
        if q.get("u"):   # 감싼 주소(/mcp/files?u=…): 안쪽 주소의 이름을 씀
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(q["u"][0]).query) or q
        name = urllib.parse.unquote(m.group(1)) if m else (q.get("assetId") or q.get("id") or [Path(urllib.parse.urlsplit(full).path).name or "file"])[0]
        name = re.sub(r"[^\w.\-가-힣 ]", "_", name).strip()[:80] or "file"
        if not Path(name).suffix:
            name += EXT.get(kind, "")
        out = Path(folder) / pid / name
        out.parent.mkdir(parents=True, exist_ok=True)
        size = 0
        with open(out, "wb") as f:
            while chunk := r.read(1 << 20):
                size += len(chunk)
                if size > 500 << 20:
                    raise RuntimeError("500MB보다 큼")
                f.write(chunk)
    return (out.as_posix() if os.name == "nt" else str(out)), kind, size


def upload(pid, path, title=""):
    """이 컴퓨터의 파일을 플러그인에 올림: 플러그인의 올리기 도구가 내용을 base64로 받으면 RISE가 대신 읽어 보냄 (에이전트가 base64를 쓰지 않게)."""
    import mimetypes
    f, up = Path(path), (BY_ID.get(pid) or {}).get("upload")
    if not up or not f.is_file():
        raise ValueError("올릴 파일이 없거나 이 플러그인은 올리기를 지원하지 않음")
    if f.stat().st_size > 50 << 20:
        raise ValueError("50MB보다 큼")
    srv = servers().get(pid)
    if not srv:
        raise RuntimeError(f"{BY_ID[pid]['name']} 연결 안 됨")
    tok = srv["headers"]["Authorization"].split(" ", 1)[1]
    _, sid = rpc(srv["url"], tok, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": BRAND, "version": "0.1"}})
    args = {up["data"]: base64.b64encode(f.read_bytes()).decode(), up["name"]: f.name[:200],
            up["type"]: mimetypes.guess_type(f.name)[0] or "application/octet-stream"} | ({up["title"]: title[:200]} if title and up.get("title") else {})
    res, _ = rpc(srv["url"], tok, "tools/call", {"name": up["tool"], "arguments": args}, sid, rid=3)
    r = res.get("result") or {}
    text = " ".join(c.get("text", "") for c in r.get("content", [])) or json.dumps(res.get("error") or {}, ensure_ascii=False)
    if r.get("isError") or res.get("error"):
        raise RuntimeError(text[:500])
    return text[:2000]


TOOLS_CACHE: dict = {}   # 플러그인 → (받은 시각, 도구 목록): GPT·Gemini가 답할 때마다 서비스에 도구 목록을 다시 묻지 않음 (5분)


def _open(pid):
    """연결된 원격 MCP 플러그인 하나와 세션을 엶: (주소, 토큰, 세션)."""
    srv = servers().get(pid)
    if not srv or srv.get("type") != "http":
        raise RuntimeError(f"{BY_ID[pid]['name']} 연결 안 됨" if pid in BY_ID else f"{pid}: 그런 플러그인 없음")
    tok = srv.get("headers", {}).get("Authorization", "").partition(" ")[2]
    _, sid = rpc(srv["url"], tok, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                                  "clientInfo": {"name": BRAND, "version": "0.1"}})
    rpc(srv["url"], tok, "notifications/initialized", {}, sid, rid=0)
    return srv["url"], tok, sid


def mcp_tools():
    """연결된 원격 MCP 플러그인(Notion 등)의 도구 전부. Claude는 이 서버들을 직접 받지만, GPT·Gemini는 RISE 도구 서버
    (mcp_computer.py)가 대신 보여 주고 부름 (승인 카드도 RISE가). 이름은 <플러그인>__<도구>. 답하지 않는 서비스는 건너뜀."""
    out = []
    for pid in servers():
        if pid not in BY_ID:
            continue
        at, tools = TOOLS_CACHE.get(pid, (0.0, None))
        if tools is None or time.time() - at > 300:
            try:
                url, tok, sid = _open(pid)
                res, _ = rpc(url, tok, "tools/list", {}, sid, rid=2)
                tools = (res.get("result") or {}).get("tools", [])
                TOOLS_CACHE[pid] = (time.time(), tools)
            except Exception:
                tools = tools or []
        for t in tools:
            out.append({"name": f"{pid}__{t['name']}", "description": f"[{BY_ID[pid]['name']} plugin] {t.get('description') or ''}".strip(),
                        "inputSchema": t.get("inputSchema") or {"type": "object", "properties": {}}})
    return out


# Google·Slack 도구 설명: Claude(agent.py의 mac 도구)와 GPT·Gemini(mcp_computer.py가 대신 보여 줌)가 같은 것을 씀
GOOGLE_TOOL = {"name": "google", "description":
    "Call a Google REST API (Gmail, Drive, Calendar, Docs, Sheets, Slides, People/Contacts, Tasks) as one of "
    "the user's connected Google accounts. GET reads run right away; POST/PATCH/PUT ask the user first; DELETE (permanent) "
    "is not allowed, use trash endpoints instead. url must start with one of: https://gmail.googleapis.com/, "
    "https://www.googleapis.com/drive/ (uploads: https://www.googleapis.com/upload/drive/), https://www.googleapis.com/calendar/, "
    "https://docs.googleapis.com/, https://sheets.googleapis.com/, https://slides.googleapis.com/, "
    "https://people.googleapis.com/, https://tasks.googleapis.com/. Gmail message bodies come back decoded as text. "
    "For Docs/Sheets/Slides content you can also use Drive files/{id}/export with mimeType text/plain or text/csv.",
    "inputSchema": {"type": "object", "properties": {
        "account": {"type": "string", "description": "email of the connected Google account"},
        "method": {"type": "string", "enum": ["GET", "POST", "PATCH", "PUT"]},
        "url": {"type": "string"}, "params": {"type": "object"}, "body": {"type": "object"}},
        "required": ["account", "url"]}}
SLACK_TOOL = {"name": "slack", "description":
    "Call the Slack Web API as the user (their own account in their connected Slack workspace). method is a Slack "
    "API method name such as search.messages, conversations.list, conversations.history, conversations.replies, users.info, "
    "users.lookupByEmail, chat.postMessage, reactions.add. params are that method's arguments (channel, query, text, ts, limit…). "
    "Reads (search.*, *.list, *.info, *.history, *.replies) run right away; posting or changing asks the user first; deleting "
    "messages or files and admin methods are not allowed.",
    "inputSchema": {"type": "object", "properties": {"method": {"type": "string"}, "params": {"type": "object"},
        "account": {"type": "string", "description": "which connected Slack account (part of its name); required when several are connected"}},
        "required": ["method"]}}


def proxy_tools():
    """GPT·Gemini에게 RISE 도구 서버가 대신 보여 줄 플러그인 도구: 원격 MCP 플러그인 도구 + 연결된 Google·Slack."""
    out = mcp_tools()
    d = load()
    g = d.get("google", {})
    if g.get("access") or g.get("accounts"):
        acc = sorted(g.get("accounts", {}))
        out.append(GOOGLE_TOOL | {"description": GOOGLE_TOOL["description"] + (" Connected accounts: " + ", ".join(acc) + "." if acc else "")})
    if SLACK_DIRECT and slack_accounts(d.get("slack", {})):
        out.append(SLACK_TOOL | {"description": SLACK_TOOL["description"] + " Connected: " + ", ".join(sorted(slack_accounts(d.get("slack", {})))) + "."})
    return out


def call_tool(pid, name, args):
    """연결된 원격 MCP 플러그인의 도구 하나를 부름. 결과(content, isError)를 그대로 돌려줌."""
    url, tok, sid = _open(pid)
    try:
        res, _ = rpc(url, tok, "tools/call", {"name": name, "arguments": args if isinstance(args, dict) else {}}, sid, rid=3, timeout=300)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{BY_ID[pid]['name']}: 잠시 장애, 몇 초 뒤 다시" if e.code == 503 else f"{BY_ID[pid]['name']}: HTTP {e.code}")
    if res.get("error"):
        return {"content": [{"type": "text", "text": json.dumps(res["error"], ensure_ascii=False)[:2000]}], "isError": True}
    return res.get("result") or {"content": []}


def read_tools(url, token, every=False):
    """읽기 전용 도구 이름들: 도구가 알려 주는 readOnlyHint, 없으면 이름으로 짐작. every면 전부."""
    _, sid = rpc(url, token, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                            "clientInfo": {"name": BRAND, "version": "0.1"}})
    rpc(url, token, "notifications/initialized", {}, sid, rid=0)
    res, _ = rpc(url, token, "tools/list", {}, sid, rid=2)
    out = []
    for t in (res.get("result") or {}).get("tools", []):
        hint = (t.get("annotations") or {}).get("readOnlyHint")
        if every or hint is True or (hint is None and is_read_name(t["name"])):
            out.append(t["name"])
    return out


def is_read_name(name):
    n = name.lower()
    return any(w in n for w in READ_WORDS) and not any(w in n for w in WRITE_WORDS)


def read_only(tool):
    """mcp__<플러그인>__<도구> 가 읽기 전용이면 True (승인 없이)."""
    parts = tool.split("__")
    if len(parts) != 3 or parts[0] != "mcp" or parts[1] not in BY_ID:
        return False
    d = load()
    s = d.get(parts[1], {})
    if "tools" in s and parts[2] not in s["tools"] and s.get("access"):   # 서비스에 새로 생긴 도구: 읽기 표시를 다시 받아 둠
        try:
            url = BY_ID[parts[1]]["url"]
            s["tools"], s["readonly"] = read_tools(url, s["access"], every=True), read_tools(url, s["access"])
            save(d)
        except Exception:
            pass
    return parts[2] in s.get("readonly", []) if "readonly" in s else is_read_name(parts[2])


if __name__ == "__main__":
    assert is_read_name("notion-search") and is_read_name("slack_read_channel") and not is_read_name("notion-create-pages")
    assert not is_read_name("send_message") and not is_read_name("update_page") and is_read_name("list_files")
    assert read_only("mcp__notion__notion-fetch") and not read_only("mcp__notion__notion-update-page")
    assert not read_only("mcp__mac__peekaboo") and not read_only("Bash")
    tok = "x." + base64.urlsafe_b64encode(json.dumps({"email": "a@b.com"}).encode()).decode().rstrip("=") + ".y"
    assert id_email(tok) == "a@b.com"
    assert label("me@acme.com") == "acme" and label("jane.doe@gmail.com") == "jane.doe"
    assert slack_read("conversations.history") and slack_read("search.messages") and slack_read("users.lookupByEmail")
    assert not slack_read("chat.postMessage") and not slack_read("reactions.add") and "chat.delete".startswith(SLACK_BLOCK)
    m = {"payload": {"mimeType": "multipart/alternative", "parts": [
        {"mimeType": "text/plain", "body": {"size": 5, "data": base64.urlsafe_b64encode("안녕".encode()).decode().rstrip("=")}},
        {"mimeType": "text/html", "body": {"data": base64.urlsafe_b64encode(b"<p>hi <b>there</b></p>").decode()}},
        {"mimeType": "image/png", "body": {"size": 9, "data": "AAAA"}}]}}
    mail_text(m)
    ps = m["payload"]["parts"]
    assert ps[0]["body"]["text"] == "안녕" and ps[1]["body"]["text"].strip() == "hi there" and "data" not in ps[2]["body"]
    for bad in (("DELETE", "https://gmail.googleapis.com/x"), ("GET", "https://evil.example.com/"), ("GET", "https://www.googleapis.com/oauth2/v1/x")):
        try:
            google_call("a@b.com", *bad)
            raise AssertionError(bad)
        except ValueError:
            pass
    for pid in [p["id"] for p in CATALOG if p.get("url")][:1]:   # 결과물 받기는 그 플러그인 서버 주소만 (토큰을 다른 곳에 보내지 않음)
        try:
            download(pid, "https://evil.example.com/x.png", "/tmp")
            raise AssertionError("other host allowed")
        except ValueError:
            pass
    print("plugins 점검 통과")
