"""새 기능 시험을 푼 Windows 앱의 Python·git으로 돌림: python features_win.py <푼 "TOP G-Windows" 폴더>. AI와 로그인은 쓰지 않음."""
import os, subprocess, sys
from pathlib import Path

rt = Path(sys.argv[1]).resolve() / "TOP G/windows-app/runtime"
tests = Path(__file__).resolve().parents[2] / "brain/tests"
env = {**os.environ, "PYTHONUTF8": "1", "PATH": os.pathsep.join([str(rt / x) for x in ("bin", "git/cmd", "git/usr/bin", "node")] + [os.environ["PATH"]])}
bad = []
for t in ("work", "loop", "importer", "council"):
    p = subprocess.run([str(rt / "python/python.exe"), str(tests / f"test_{t}.py")], env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=400)
    print("===", t, "ok" if not p.returncode else "FAILED", *(p.stdout + p.stderr).splitlines()[-28 if p.returncode else -1:], sep="\n", flush=True)
    bad += [t] * bool(p.returncode)
sys.exit("failed: " + " ".join(bad) if bad else 0)
