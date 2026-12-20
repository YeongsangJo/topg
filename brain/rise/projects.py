"""프로젝트: 이름 · 지침 · 참고 파일 · 대화를 묶음.
저장: RISE_DATA/projects/<id>.json (이름·지침), RISE_DATA/projects/<id>/files/ (참고 파일, 대화 첨부와 같은 곳).
대화는 chats.py 의 Chat.project 로 붙음. 지우면 파일은 data/trash 로 옮기고, 그 프로젝트의 대화는 목록에 그대로 둠."""
import json, os, re, shutil, time, uuid
from pathlib import Path

from rise import agent, winos

ROOT = Path(os.environ.get("RISE_DATA", "/tmp/rise-data")) / "projects"
TRASH = ROOT.parent / "trash"
ID = re.compile(r"^[0-9a-f]{32}$")


def _meta(pid):
    if not ID.match(pid or ""):
        raise KeyError(pid)
    f = ROOT / f"{pid}.json"
    if not f.is_file():
        raise KeyError(pid)
    return f


def _files(pid):
    d = ROOT / pid / "files"
    return [{"name": f.name, "size": f.stat().st_size} for f in sorted(d.iterdir())] if d.is_dir() else []


def _here(folder):
    return winos.from_docker(folder, agent.HOME, agent.DESKTOP)   # 예전 Windows Docker 판의 /host/… 경로


def get(pid):
    d = json.loads(_meta(pid).read_text(encoding="utf-8"))
    return {**d, "folder": _here(d.get("folder", "")), "files": _files(pid)}


def name(pid):
    try:
        return get(pid)["name"]
    except (KeyError, ValueError):
        return ""


def listing():
    out = []
    for f in ROOT.glob("*.json") if ROOT.exists() else []:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            out.append({"id": d["id"], "name": d["name"], "updated": d["updated"], "folder": _here(d.get("folder", ""))})
        except (ValueError, KeyError, TypeError, AttributeError):   # 깨졌거나 모양이 다른 파일은 건너뜀
            pass
    return sorted(out, key=lambda p: -p["updated"])


def _save(d):
    ROOT.mkdir(parents=True, exist_ok=True)
    d["updated"] = time.time()
    agent.write_json(ROOT / f"{d['id']}.json", d)


def create(name, instructions, folder=""):
    d = {"id": uuid.uuid4().hex, "name": name, "instructions": instructions, "folder": folder}
    _save(d)
    return d["id"]


def update(pid, name=None, instructions=None, folder=None):
    d = json.loads(_meta(pid).read_text(encoding="utf-8"))
    if name is not None:
        d["name"] = name
    if instructions is not None:
        d["instructions"] = instructions
    if folder is not None:
        d["folder"] = folder
    _save(d)


def remove(pid):
    f = _meta(pid)
    TRASH.mkdir(parents=True, exist_ok=True)
    shutil.move(str(f), str(TRASH / f.name))
    if (ROOT / pid).exists():
        shutil.move(str(ROOT / pid), str(TRASH / f"project-{pid}"))


def add_file(pid, name, data):
    _meta(pid)
    folder = ROOT / pid / "files"
    folder.mkdir(parents=True, exist_ok=True)
    safe = re.sub(r"[^\w가-힣 .()-]", "_", Path(name).name)[:120] or "file"
    f, stem, n = folder / safe, Path(safe).stem, 1
    while f.exists():  # 같은 이름이면 번호
        f, n = folder / f"{stem} ({n}){Path(safe).suffix}", n + 1
    f.write_bytes(data)
    return {"name": f.name, "size": len(data)}


def file_path(pid, name):
    _meta(pid)
    f = ROOT / pid / "files" / Path(name).name
    if not f.is_file():
        raise KeyError(name)
    return f


def remove_file(pid, name):
    f = file_path(pid, name)
    TRASH.mkdir(parents=True, exist_ok=True)
    shutil.move(str(f), str(TRASH / f"{pid}-{f.name}"))


def note(pid):
    """에이전트 프롬프트에 붙일 글: 지침과 참고 파일 경로. 프로젝트가 없으면 빈 글."""
    if not pid:
        return ""
    try:
        d = get(pid)
    except (KeyError, ValueError):
        return ""
    lines = [f"\n# Project: {d['name']}"]
    if d.get("folder") and not os.path.isdir(d["folder"]):   # 지워졌거나 아직 연결 전: 작업 폴더라고 말하지 않음
        lines.append(f"Project folder: {d['folder']}. It cannot be reached right now (deleted, moved or not connected yet), so you are "
                     "not working in it. If the task needs that folder, say so to the user instead of saving the work elsewhere.")
    elif d.get("folder"):
        lines.append(f"Project folder: {d['folder']}. It is your working directory for this chat: work and save new files there, "
                     "and read its CLAUDE.md or AGENTS.md first if it has one. Other folders are not off limits: when the task "
                     "needs a file elsewhere (for example Downloads), read it there.")
    if d.get("instructions", "").strip():
        lines += ["Project instructions from the user (follow them in this chat):", d["instructions"].strip()]
    if d["files"]:
        lines.append("Project files (the user's reference material; read them with the Read tool when they help):")
        lines += [f"- {ROOT / pid / 'files' / f['name']}" for f in d["files"]]
    return "\n".join(lines) + "\n"
