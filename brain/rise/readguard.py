"""읽기 승인 규칙: 승인 없이 돌려도 되는 '읽기만 하는 명령'인지, 로그인 정보가 있는 곳을 건드리는지.
글자 모양이 아니라 실제 경로로 판단함: 변수·별표(*)·cd·따옴표·.. ·바로가기·대소문자를 다 풀어 본 뒤에 확인.
풀 수 없는 것은 전부 '모름'(None)으로 두고 사용자에게 물음 (bash와 zsh 둘 다 생각함)."""
import glob, itertools, ntpath, os, re, shlex, unicodedata

# 읽기만 하는 명령. 이 밖의 명령(python3, mv, curl 등)은 사용자 승인
READ = {"ls", "find", "cat", "head", "tail", "wc", "grep", "egrep", "fgrep", "file", "stat", "du", "df", "tree", "sort",
        "uniq", "cut", "tr", "pwd", "echo", "printf", "cd", "basename", "dirname", "realpath", "readlink", "date", "which",
        "markitdown", "pdftotext", "pdfinfo", "column", "nl", "diff", "cmp", "md5sum", "sha256sum", "strings", "xxd", "od",
        "test", "[", "true", "rise-changes", "rise-recall", "rise-stocks"}
WRITES = {"find": {"-exec", "-execdir", "-ok", "-okdir", "-delete", "-fprint", "-fprint0", "-fprintf", "-fls"},
          "tree": {"-o"}, "printf": {"-v"}}  # 읽기 명령이지만 파일이나 변수를 바꾸는 옵션
GIT_READ = {"log", "shortlog"}  # git 은 기록 읽기만 (status·diff는 저장소 설정이 외부 명령을 돌릴 수 있어서 뺌)
PUNCT = {"<", ">", ">>", "&>", ">|", ">&", "(", ")"}   # 아는 기호만. |&  &>>  <>  <<  ;& 같은 것은 모름
DROP = {">", ">>", "&>", ">&", ">|", "<", "/dev/null"}


SEP = r"[\\/]+"


def windows_patterns(base, home, own, skills_dir):
    """글자로도 막는 것과 스킬 폴더 모양 (Windows). 같은 폴더를 C:\\Users · C:/Users · /c/Users 로 적을 수 있고 JSON에서는 \\ 가 겹침. 대소문자 안 가림."""
    def form(p):
        p = str(p).replace("\\", "/").rstrip("/")
        d = re.match(r"([A-Za-z]):", p)
        tail = SEP.join(re.escape(x) for x in p[2 if d else 0:].split("/"))
        return (rf"(?:{d.group(1)}:|/(?:cygdrive/)?{d.group(1)})" if d else "") + tail
    h = form(home)
    base = base.replace("/?", "\0").replace("/", SEP).replace("\0", r"[\\/]*")
    secret = re.compile(base + "|" + form(own) + rf"|{h}{SEP}AppData\b|{h}{SEP}\.[^\\/\s\"']", re.I)
    skills = {str(own) + "/.claude/skills", str(skills_dir or str(own) + "/.claude/skills")}
    skill = re.compile("(?:" + "|".join(form(p) for p in sorted(skills)) + r")(?:[\\/]+(?!\.\.(?:[\\/\s\"']|$))[\w.\-]+)*[\\/]*(?![\w.\-])", re.I)
    return secret, skill, skills


class Rules:
    """어디가 비밀인지. home: 사용자 홈, own: 두뇌 전용 홈(로그인), skills: 그 안에서 읽어도 되는 스킬 폴더, pattern: 글자로도 막는 것."""
    def __init__(self, home, own, skills, pattern, native, win=False, msys="", tmp=""):
        """win: Windows. msys: 함께 넣은 Git bash의 / 가 가리키는 폴더, tmp: 그 bash의 /tmp."""
        self.home, self.own, self.native, self.pattern = str(home), str(own), native, pattern
        self.win, self.msys, self.tmp, self.os = win, str(msys), str(tmp), ntpath if win else os.path
        self.skills = [self.norm(self.os.realpath(p)) for p in skills] + [self.norm(p) for p in skills]
        roots = [own] + ([self.os.join(self.home, "AppData")] if win else ["/proc", "/keys", "/root"] + ([os.path.join(self.home, "Library")] if native else []))
        self.roots = {self.norm(p) for r in roots for p in (str(r), self.os.realpath(r))}
        self.homes = {self.norm(self.home), self.norm(self.os.realpath(self.home))}

    def host(self, p):
        """bash가 쓰는 경로 글자를 Windows 경로로 (/c/Users → C:/Users, /tmp → 임시 폴더). 다른 문으로 여는 모양은 ValueError (= 비밀로 봄)."""
        p = str(p)
        if not self.win:
            return p
        p = p.replace("\\", "/")
        if re.match(r"//[^/]+/", p):   # \\?\ · \\.\ · \\localhost\C$ : 같은 파일의 다른 이름
            raise ValueError(p)
        m = re.match(r"(?:/proc)?/cygdrive/([A-Za-z])(/.*)?$", p) or re.match(r"/([A-Za-z])(/.*)?$", p)
        if m:
            p = m.group(1) + ":" + (m.group(2) or "/")
        elif re.match(r"/proc(/|$)", p):
            raise ValueError(p)
        elif re.match(r"/tmp(/|$)", p) and self.tmp:
            p = self.tmp + p[4:]
        elif p.startswith("/"):
            p = self.msys + p
        drive, rest = (p[:2], p[2:]) if re.match(r"[A-Za-z]:", p) else ("", p)
        rest = "/".join(x if x in (".", "..") else x.split(":")[0].rstrip(". ") for x in rest.split("/"))   # 파일::$DATA, 끝의 점·빈칸은 같은 파일
        return drive + rest

    def norm(self, p):
        p = unicodedata.normalize("NFC", str(p)).rstrip("/") or "/"
        if self.win:
            p = p.replace("\\", "/")
            p = (p[4:] if p.startswith("//?/") else p).rstrip("/").casefold()
        elif self.native:   # macOS: 대소문자를 가리지 않고, 같은 곳이 다른 이름으로도 열림
            p = p.casefold()
            if p.startswith("/system/volumes/data/"):
                p = p[len("/system/volumes/data"):]
        return p

    def real(self, path, cwd):
        p = str(path)
        if p == "~" or p.startswith("~/"):
            p = self.own + p[1:]
        if self.win:
            return ntpath.realpath(ntpath.join(self.host(cwd or self.home), self.host(p)))
        return os.path.realpath(os.path.join(str(cwd or "/"), p))

    def secret(self, path, cwd=None):
        """이 경로가 로그인 정보가 있는 곳인가."""
        try:
            real = self.real(path, cwd)
        except (ValueError, OSError):
            return True
        n = self.norm(real)
        if any(n == s or n.startswith(s + "/") for s in self.skills):
            return False
        if self.win and self.msys and (n == self.norm(self.msys) or n.startswith(self.norm(self.msys) + "/")):
            return False   # 함께 넣은 bash의 자기 파일 (AppData 안에 있음): "/글자" 모양의 인자가 여기로 풀림
        if any(n == r or n.startswith(r + "/") for r in self.roots) or self.pattern.search(real.replace("\\", "/") if self.win else real):
            return True
        if self.native:   # /.vol · /.nofollow 같은 macOS의 다른 문, 홈 바로 아래 숨김 항목
            if n.startswith("/."):
                return True
            return any(n.startswith(h + "/.") for h in self.homes)
        return False

    def holds(self, path, cwd=None):
        """이 폴더 안 어딘가에 로그인 정보가 있는가 (그 폴더째 뒤지면 같이 읽힘)."""
        if self.win and not str(path).replace("\\", "/").strip("/"):   # bash의 맨 위: 드라이브가 그 아래 붙어 있음
            return True
        try:
            n = self.norm(self.real(path, cwd))
        except (ValueError, OSError):
            return True
        top = "/" if n == "/" and not self.win else n + "/"
        return any(r.startswith(top) for r in self.roots) or (self.native and any(h == n or h.startswith(top) for h in self.homes))


def segments(cmd):
    """명령을 ; && || | 로 나눈 조각들. 읽을 수 없거나 명령 안에 명령을 끼운 것은 None."""
    if re.search(r"[\n\r\0`]", cmd) or "$(" in cmd or "$[" in cmd:
        return None
    # 따옴표 밖에 남는 것만 보고: 묶음 { }, 괄호 ( ) (zsh에서는 *(e:'명령':) 이 명령을 돌림), $'..' 모양
    esc = re.search(r"""\\['"]""", cmd)   # 따옴표 자체를 \\ 로 적었으면 지우지 않고 통째로 봄
    bare = cmd if esc else re.sub(r"""'[^']*'|"(?:\\.|[^"\\])*\"""", "\x01", cmd)
    if re.search(r"""\$["'\x01]""", bare):
        return None
    if re.search(r"[(){}]", re.sub(r"\\[(){}]|\$\{\w+\}", " ", bare)):
        return None
    try:
        lex = shlex.shlex(cmd, posix=True, punctuation_chars=True)
        lex.whitespace_split, lex.commenters = True, ""
        toks = list(lex)
    except ValueError:
        return None
    segs, cur = [], []
    for i, t in enumerate(toks):
        if t in (";", "&&", "||", "|"):
            segs.append(cur)
            cur = []
        elif t and all(ch in "();<>|&" for ch in t) and t not in PUNCT:
            return None
        elif t in (">", ">>", "&>", ">|") and toks[i + 1:i + 2] != ["/dev/null"]:
            return None  # 파일로 출력 = 쓰기
        elif t == ">&" and not toks[i + 1:i + 2] in (["1"], ["2"]):
            return None
        else:
            cur.append(t)
    return segs + [cur]


def expand(word, names):
    """변수를 실제 값으로 (반복문이면 여러 값). 모르는 변수·풀 수 없는 모양은 None. 빈칸으로 나뉘는 값은 나뉜 조각도 같이."""
    parts, out = re.split(r"\$(?:\{(\w+)\}|([A-Za-z_]\w*))", word), [""]
    for i in range(0, len(parts), 3):
        text = parts[i]
        if "$" in text[:-1] or (text.endswith("$") and i + 3 < len(parts)):
            return None
        out = [o + text for o in out]
        if i + 1 < len(parts):
            vals = names.get(parts[i + 1] or parts[i + 2])
            if vals is None or len(out) * len(vals) > 500:
                return None
            out = [o + v for o in out for v in vals]
    for o in out:
        if o.startswith("~") and not (o == "~" or o.startswith("~/")):
            return None
    return list(dict.fromkeys(out + [p for o in out if "$" in word for p in o.split()]))


def paths(word, cwds, rules):
    """이 낱말이 가리킬 수 있는 파일들: 그대로, --옵션=값 의 값, -옵션값 의 값, 별표를 푼 것. 너무 많으면 None."""
    tries = [word] + ([word.split("=", 1)[1]] if "=" in word else []) + ([word[2:]] if re.match(r"-[A-Za-z].", word) else []) \
        + ([word[word.index("/"):]] if word.startswith("-") and "/" in word else [])
    out = []
    for w in filter(None, tries):
        for cwd in cwds:
            out.append((w, cwd))
            if re.search(r"[*?\[]", w):
                if "**" in w or re.search(r"\[[:.=]", w):   # zsh의 ** 는 아래 폴더 전부, [[:글자:]] 는 풀지 못함
                    return None
                try:
                    base = rules.own + w[1:] if w.startswith("~/") else rules.os.join(rules.host(cwd), rules.host(w))
                except ValueError:
                    return None
                base = re.sub(r"\[[!^]?\]?[^\]]*\]", "?", base)   # [..] 는 아무 글자로 (셸마다 뜻이 달라서 넓게 봄)
                try:
                    hits = list(itertools.islice(glob.iglob(base), 2001))
                except (ValueError, OSError, re.error):
                    return None
                if len(hits) > 2000:
                    return None
                out += [(h, "/") for h in hits]
    return out


def unsafe(name, words, cwds):
    """읽기 명령이지만 이 옵션으로는 쓰거나 다른 프로그램을 돌림."""
    opts = [w for w in words[1:] if w.startswith("-") and w != "-"]
    if name not in READ or WRITES.get(name, set()) & set(words):
        return True
    if any(o.startswith("--f") and "files0" in o or o.startswith(("-files0", "@")) for o in words[1:]):
        return True   # 읽을 파일 목록을 다른 파일에서 가져옴
    if name == "sort" and any(re.match(r"-[A-Za-z]*[oT]|--(?!reverse$|numeric-sort$|unique$|human-numeric-sort$)", o) for o in opts):
        return True   # -o 는 쓰기, --compress-program 은 다른 프로그램을 돌림
    if name == "tree" and any(re.match(r"-[A-Za-z]*o|--(o|fromf)", o) for o in opts):
        return True
    if name == "markitdown" and (opts or any(":" in w for w in words[1:])):
        return True   # 옵션으로 파일을 쓰거나 밖으로 보낼 수 있고, 주소를 주면 인터넷·이 컴퓨터의 서버를 부름
    if name == "file" and any(re.match(r"-[A-Za-z]*C|--c", o) for o in opts):
        return True
    if name in ("uniq", "xxd") and len([w for w in words[1:] if not w.startswith("-")]) > 1:
        return True   # 둘째 파일 이름은 쓰는 곳
    return name == "pdftotext" and "-" not in words   # pdftotext a.pdf b.txt 는 파일을 씀


def git_unsafe(rest, dirs, cwds, rules):
    try:
        at = [rules.real(d, c) for c in cwds for d in dirs] or [rules.real(c, "/") for c in cwds]
    except (ValueError, OSError):
        return True
    if not rest or rest[0] not in GIT_READ:
        return True
    if any(w in ("-p", "-u") or w.startswith(("--p", "--ext", "--ou", "--exec", "-c", "--show-s", "--textc", "-G", "-S", "--fo")) and w not in ("--oneline",)
           and not re.fullmatch(r"--(pretty|format)=(oneline|short|medium|full|fuller|reference|format:[^G]*|[^A-Za-z]*%[^G]*)", w) for w in rest):
        return True
    for d in at:   # 저장소 설정이 기록을 보여 줄 때 다른 프로그램(서명 확인 등)을 돌릴 수 있음
        p = os.path.realpath(d)
        while True:
            g = os.path.join(p, ".git")
            if os.path.exists(g):
                try:
                    conf = open(os.path.join(g, "config"), encoding="utf-8", errors="replace").read()
                except OSError:
                    return True   # .git 이 파일이거나 못 읽음
                if re.search(r"gpg|signature|pretty|include|pager|textconv|\[alias|worktreeconfig", conf, re.I):
                    return True
                break
            if p == os.path.dirname(p):   # 맨 위 (/ 또는 C:\\)
                break
            p = os.path.dirname(p)
    return False


def check(cmd, cwd, rules):
    """("read" 읽기만 · "secret" 로그인 정보를 건드림 · "ask" 그 밖이거나 모름)."""
    segs = segments(cmd)
    if segs is None:
        return "ask"
    names, cwds, verdict = {}, [str(cwd or "/")], "read"
    for seg in segs:
        words = [w for i, w in enumerate(seg) if w not in DROP and not (w in ("1", "2") and (   # 2>/dev/null · 2>&1 의 숫자
            seg[i + 1:i + 2] and seg[i + 1] in DROP - {"/dev/null"} or i and seg[i - 1] == ">&"))]
        if words[:1] == ["do"]:
            words = words[1:]  # for … ; do <명령> ; done 의 몸통
        if not words or words == ["done"]:
            continue
        if words[0] == "for" and words[2:3] == ["in"]:
            got = [expand(w, names) for w in words[3:]]
            if None in got or not var_ok(words[1]):
                return "ask"
            vals = [v for g in got for v in g]
            for w in list(vals):   # for f in *.txt: 푼 이름도 값
                hit = paths(w, cwds, rules)
                if hit is None:
                    return "ask"
                vals += [p for p, c in hit if c == "/"]
            names[words[1]] = names.get(words[1], []) + vals[:2000]
            continue
        if all(re.match(r"^\w+=", w) for w in words):  # f="파일" 처럼 변수만 정하는 조각
            for w in words:
                k, v = w.split("=", 1)
                got = expand(v, names)
                if got is None or not var_ok(k):
                    return "ask"
                names[k] = names.get(k, []) + got
            continue
        full, dirs = [], []
        if words[:2] == ["git", "-C"] and len(words) > 2:   # git -C <저장소> (반복문이면 여러 곳)
            dirs = expand(words[2], names)
            if dirs is None or any(d.startswith("-") for d in dirs):
                return "ask"
            full, words = ["git", *dirs], words[3:]   # 저장소 경로도 아래에서 비밀인지 확인
        for w in words:
            got = expand(w, names)
            if got is None:
                return "ask"
            full += got
        name = full[0]
        bad = git_unsafe(full[1 + len(dirs):], dirs, cwds, rules) if name == "git" else unsafe(name, full, cwds)
        deep = name in ("grep", "egrep", "fgrep", "diff") and any(re.match(r"-[A-Za-z]*[rRd]|--(r|dir|der)", w) for w in full[1:])
        for w in full[1:]:
            got = paths(w, cwds, rules)
            if got is None:
                verdict = "ask"
                continue
            for p, c in got:
                if rules.secret(p, c) or (deep and not w.startswith("-") and rules.holds(p, c)):
                    return "secret"
        if name == "cd":
            to = [w for w in full[1:] if not w.startswith("-")] or ["~"]
            if "-" in full[1:]:
                return "ask"
            for w in to:   # 실패하면 원래 자리에 남으므로 둘 다 가능
                for p, c in paths(w, cwds, rules) or []:
                    try:
                        cwds.append(rules.real(p, c))
                    except (ValueError, OSError):
                        return "ask"
            cwds = list(dict.fromkeys(cwds))[:50]
        if deep and any(rules.holds(c) for c in cwds):   # grep -r x (자리 = 지금 폴더)
            return "secret"
        if bad:
            verdict = "ask"
    return verdict


def var_ok(k):
    """명령 찾는 곳(PATH)·실행 방식을 바꾸는 이름은 안 됨. zsh에서는 path 같은 소문자 이름도 그 노릇을 함."""
    return bool(re.fullmatch(r"[a-z_][a-z0-9_]*", k)) and "path" not in k
