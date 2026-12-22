"""Poppler의 pdftoppm·pdftotext·pdfinfo 가운데 문서 스킬이 쓰는 만큼을, 앱에 든 pypdfium2로 (Poppler는 넣지 않음).
bin/pdftoppm 등이 부름: python3 -m topg.pdftools pdftoppm -jpeg -r 150 a.pdf slide"""
import re, sys
from pathlib import Path


def options(args, takes):
    """값이 있는 옵션(takes)과 스위치, 나머지 글."""
    opt, rest, i = {}, [], 0
    while i < len(args):
        a = args[i]
        if a in takes and i + 1 < len(args):
            opt[a], i = args[i + 1], i + 2
        elif a.startswith("-") and len(a) > 1 and not rest or a in ("-jpeg", "-png", "-layout", "-singlefile"):
            opt[a], i = True, i + 1
        else:
            rest.append(a)
            i += 1
    return opt, rest


def main(argv):
    import pypdfium2 as pdfium
    if not argv or argv[0] not in ("pdftoppm", "pdftotext", "pdfinfo"):
        print("usage: pdftoppm|pdftotext|pdfinfo …", file=sys.stderr)
        return 2
    name = argv[0]
    opt, rest = options(argv[1:], ("-r", "-f", "-l", "-scale-to", "-scale-to-x", "-scale-to-y", "-upw", "-enc", "-jpegopt"))
    known = {"-r", "-f", "-l", "-scale-to", "-upw", "-enc", "-jpeg", "-png", "-layout", "-singlefile", "-jpegopt", "-q", "-raw", "-nopgbrk"}
    if "-h" in opt or "--help" in opt or not rest or set(opt) - known:
        bad = " ".join(sorted(set(opt) - known - {"-h", "--help"}))
        print((f"not supported here: {bad}\n" if bad else "") + {
            "pdftoppm": "usage: pdftoppm [-jpeg|-png] [-r dpi] [-scale-to px] [-f first] [-l last] [-singlefile] file.pdf prefix",
            "pdftotext": "usage: pdftotext [-layout] [-f first] [-l last] file.pdf [out.txt|-]", "pdfinfo": "usage: pdfinfo file.pdf"}[name], file=sys.stderr)
        return 99
    try:
        doc = pdfium.PdfDocument(rest[0], password=opt.get("-upw"))
    except Exception as e:
        print(f"Syntax Error: could not open '{rest[0]}': {e}", file=sys.stderr)
        return 1
    n = len(doc)
    pages = range(max(int(opt.get("-f", 1)), 1) - 1, min(int(opt.get("-l", n)), n))
    if name == "pdfinfo":
        w, h = doc[0].get_size() if n else (0, 0)
        for k, v in doc.get_metadata_dict().items():
            if v:
                print(f"{k + ':':<16}{v}")
        print(f"{'Pages:':<16}{n}\n{'Page size:':<16}{w:g} x {h:g} pts")
        return 0
    if name == "pdftotext":
        if "-layout" in opt:
            import pdfplumber
            with pdfplumber.open(rest[0], password=opt.get("-upw") or "") as p:
                parts = [p.pages[i].extract_text(layout=True) or "" for i in pages]
        else:
            parts = [doc[i].get_textpage().get_text_bounded().replace("\r\n", "\n") for i in pages]
        text = "\f".join(parts) + "\n"
        out = rest[1] if len(rest) > 1 else re.sub(r"\.pdf$", "", rest[0], flags=re.I) + ".txt"
        if out == "-":
            sys.stdout.buffer.write(text.encode("utf-8"))
        else:
            Path(out).write_text(text, encoding="utf-8")
        return 0
    prefix = rest[1] if len(rest) > 1 else "page"
    kind, ext = ("JPEG", "jpg") if "-jpeg" in opt else ("PNG", "png") if "-png" in opt else ("PPM", "ppm")
    for i in pages:
        page = doc[i]
        scale = int(opt["-scale-to"]) / max(page.get_size()) if "-scale-to" in opt else float(opt.get("-r", 150)) / 72
        img = page.render(scale=scale).to_pil().convert("RGB")
        img.save(f"{prefix}.{ext}" if "-singlefile" in opt else f"{prefix}-{i + 1:0{len(str(n))}d}.{ext}", kind, **({"quality": 88} if kind == "JPEG" else {}))
        if "-singlefile" in opt:
            break
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
