#!/usr/bin/env python3
"""브리핑용: 바탕화면 git 저장소의 최근 커밋과 최근에 바뀐 파일. 읽기만 함.
사용: rise-changes [시간, 기본 24]"""
import os, subprocess, sys, time

hours = float(sys.argv[1]) if len(sys.argv) > 1 else 24
root = os.environ.get("HOST_DESKTOP") if os.name == "nt" else os.path.join(os.environ["HOST_HOME"], "Desktop")
skip = {"node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", "trash"}
cutoff = time.time() - hours * 3600
repos, recent = [], []
for d, dirs, files in os.walk(root):
    if ".git" in dirs and os.path.relpath(d, root) != os.path.join("RISE", "vault"):  # RISE 대화 기록은 뺌
        repos.append(d)
    depth = os.path.relpath(d, root).count(os.sep) + (d != root)
    dirs[:] = [x for x in dirs if x not in skip and not x.startswith(".")] if depth < 4 else []
    for f in files:
        try:
            m = os.path.getmtime(os.path.join(d, f))
        except OSError:
            continue
        if m > cutoff and not f.startswith("."):
            recent.append((m, os.path.join(d, f)))

print(f"# 최근 {hours:g}시간 커밋 (저장소 {len(repos)}개 중)")
for r in sorted(repos):
    log = subprocess.run(["git", "-C", r, "log", f"--since={int(hours * 60)} minutes ago", "--oneline", "--no-decorate"],
                         capture_output=True, text=True).stdout.strip()
    if log:
        print(f"\n## {os.path.relpath(r, root)}\n{log}")
print(f"\n# 최근 {hours:g}시간 바뀐 파일 (최신순, 최대 40개)")
for m, p in sorted(recent, reverse=True)[:40]:
    print(time.strftime("%m-%d %H:%M", time.localtime(m)), os.path.relpath(p, root))
