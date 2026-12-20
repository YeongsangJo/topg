"""rise-recall "낱말…": 기억 보관함(vault)의 Markdown에서 낱말로 찾기. 읽기만 함. Docker 없는 판(Mac·Windows)에서 gbrain 자리를 맡음.
점수: 많은 낱말이 맞을수록, 드문 낱말일수록, 제목에 있을수록 높음. 한국어 조사 때문에 낱말이 안 맞으면 두 글자 조각으로도 봄."""
import math, os, re, sys, unicodedata
from pathlib import Path

N = lambda t: unicodedata.normalize("NFC", t).casefold()


def search(vault, query, limit=12):
    words = list(dict.fromkeys(re.findall(r"\w+", N(query))))
    if not words:
        return []
    docs = []
    for f in Path(vault).rglob("*.md"):
        if any(p.startswith(".") for p in f.relative_to(vault).parts):
            continue
        try:
            docs.append((f, f.read_text(encoding="utf-8", errors="replace")))
        except OSError:
            pass
    low = [(N(f.stem), N(t)) for f, t in docs]
    grams = {w: ([w[i:i + 2] for i in range(len(w) - 1)] if re.search(r"[가-힣ぁ-んァ-ヶ一-龥]", w) and len(w) > 2 else []) for w in words}
    df = {w: sum(w in t or w in h for h, t in low) for w in words}
    out = []
    for (f, text), (head, t) in zip(docs, low):
        score = 0.0
        for w in words:
            rare = math.log(1 + len(docs) / (1 + df[w]))
            if w in t or w in head:
                score += rare * (1 + math.log(1 + t.count(w)) / 2 + (2 if w in head else 0)) + 1
            elif grams[w]:
                part = sum(g in t for g in grams[w]) / len(grams[w])
                score += part * 0.5 if part >= 0.5 else 0
        if score > 0:
            lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
            keys = words + [g for w in words for g in grams[w]]
            best = sorted(lines, key=lambda ln: -sum((3 if k in words else 1) for k in keys if k in N(ln)))[:2]
            out.append((score, f, best))
    out.sort(key=lambda x: (-x[0], str(x[1])))
    return out[:limit]


if __name__ == "__main__":
    if not sys.argv[1:]:
        sys.exit('usage: rise-recall "words"')
    root = Path(os.environ["RISE_VAULT"])
    hits = search(root, " ".join(sys.argv[1:]))
    if not hits:
        print("no matches")
    for score, f, best in hits:
        print(f"[{score:.1f}] {f.as_posix()}")
        for ln in best:
            print("    " + ln[:240])
