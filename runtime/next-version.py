"""이번에 낼 판의 번호를 정해 세 파일에 적음 (GitHub이 푸시마다 부름): python3 runtime/next-version.py <공개된 최신 판>
파일에 적힌 번호가 공개된 것보다 높으면 그대로, 아니면 공개된 판의 마지막 숫자 + 1. 정한 번호를 출력."""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = (("brain/topg/version.py", r'(VERSION = ")([\d.]+)(")'), ("app-win/TOPG.csproj", r"(<Version>)([\d.]+)(</Version>)"),
         ("app/Info.plist", r"(<key>CFBundle(?:ShortVersionString|Version)</key><string>)([\d.]+)(</string>)"))
num = lambda v: tuple(int(x) for x in re.findall(r"\d+", v)[:3])


def pick(mine, latest):
    a, b = num(mine), num(latest)
    return mine if a > b else ".".join(map(str, (*b[:2], b[2] + 1)))


def main(latest):
    text = {f: (ROOT / f).read_text(encoding="utf-8") for f, _ in FILES}
    ver = pick(re.search(FILES[0][1], text[FILES[0][0]])[2], latest)
    for f, p in FILES:
        new, n = re.subn(p, lambda m: m[1] + ver + m[3], text[f])
        if n != (2 if f.endswith("plist") else 1):
            raise SystemExit(f"번호를 못 찾음: {f}")
        (ROOT / f).write_text(new, encoding="utf-8")
    return ver


if __name__ == "__main__":
    assert (pick("1.0.10", "v1.0.10"), pick("1.1.0", "v1.0.10"), pick("1.0.9", "1.0.10"), pick("2.0.0", "")) == ("1.0.11", "1.1.0", "1.0.11", "2.0.0") if len(sys.argv) > 1 and sys.argv[1] == "test" else True
    print("ok" if sys.argv[1:] == ["test"] else main(sys.argv[1] if len(sys.argv) > 1 else ""))
