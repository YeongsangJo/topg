"""기억 관리 화면: 위키 페이지의 '- ' 줄 하나가 기억 한 가지. 두뇌가 늘 받는 나.md와 그 밖의 위키 페이지만 고침.
목차(index.md)와 일지(log.md)는 비서가 관리해서 여기서 안 다룸. 경로는 이름 하나만 받고 위키 폴더 밖은 안 열림."""
import os, re

from rise import agent

SKIP = ("index.md", "log.md")
NAME = re.compile(r"^[^\\/.][^\\/]*\.md$")  # 이름만: 슬래시·점으로 시작하는 이름(..) 안 됨
MAX = 500


def page_of(name):
    if not isinstance(name, str) or not NAME.match(name) or name in SKIP:
        raise ValueError("위키 페이지가 아님")
    base = agent.WIKI.resolve()
    p = (base / name).resolve()
    if p.parent != base or not p.is_file():
        raise ValueError("위키 페이지가 없음")
    return p


def clean(text):
    t = " ".join(str(text or "").split())[:MAX]  # 한 줄로
    if not t:
        raise ValueError("내용이 비었음")
    return t


def put(p, text):
    """다 쓴 뒤 바꿔 넣음: 쓰는 중에 꺼져도 기억 페이지가 반쯤 쓰인 채 남지 않음."""
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, p)


def read(p):
    return p.read_text(encoding="utf-8").split("\n")


def bullets(lines):
    return [i for i, ln in enumerate(lines) if ln.startswith("- ")]


def listing():
    pages = sorted(agent.WIKI.glob("*.md"), key=lambda f: (f.name != "나.md", f.name))
    return [{"page": f.name, "facts": [ln[2:] for ln in read(f) if ln.startswith("- ")]}
            for f in pages if f.name not in SKIP]


def find(lines, old):
    hits = [i for i in bullets(lines) if lines[i][2:] == old]
    if len(hits) != 1:
        raise LookupError("이미 바뀌었거나 찾을 수 없음. 새로 불러오세요")
    return hits[0]


def add(name, text):
    p = page_of(name)
    lines = read(p)
    new = "- " + clean(text)
    marks = bullets(lines)
    if marks:
        lines.insert(marks[-1] + 1, new)  # 마지막 기억 줄 아래
    else:
        lines += ["", new]
    put(p, "\n".join(lines))
    agent.commit(f"기억 추가: {name}")


def edit(name, old, text):
    p = page_of(name)
    lines = read(p)
    lines[find(lines, old)] = "- " + clean(text)
    put(p, "\n".join(lines))
    agent.commit(f"기억 고침: {name}")


def remove(name, old):
    p = page_of(name)
    lines = read(p)
    del lines[find(lines, old)]
    put(p, "\n".join(lines))
    agent.commit(f"기억 삭제: {name}")
