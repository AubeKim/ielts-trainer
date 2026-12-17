"""Use either local OCR cache with the same checked, one-based page templates.

Templates are keyed to the Tesseract stream. The optional Vision adapter maps
line breaks, reading order and scanner-specific spellings back to that layout,
before the same manual corrections run. Neither cache is distributed.
"""

import argparse
import hashlib
import json
import re
from difflib import SequenceMatcher
from functools import cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAP = HERE / "scanlines.json"
SUFFIX = {"tesseract": "tess", "vision": "ocr"}
COLUMNS = {(18, 72), (18, 73), (19, 47), (19, 48), (21, 47), (21, 48)}


def engines(name):
    return tuple(SUFFIX) if name == "auto" else (name,)


def page_rows(folder, book, page, engine):
    path = folder / f"{page:03}.{SUFFIX[engine]}.json"
    lines = json.loads(path.read_text(encoding="utf-8"))
    # Odd C18 pages have an inverted coordinate system in Core Graphics.
    if engine == "vision" and book == 18 and page % 2:
        for line in lines:
            line.update(x=1 - line["x"] - line["w"], y=1 - line["y"] - line["h"])
    return lines


def body(folder, book, page, engine):
    lines = page_rows(folder, book, page, engine)
    lines = [line for line in lines if 0.065 < line["y"] < 0.948]
    if (book, page) in COLUMNS:
        threshold = 0.21 if (book, page) in {(18, 72), (19, 47), (21, 47)} else 0
        lines.sort(key=lambda z: (-1 if z["y"] < threshold else int(z["x"] > 0.47), z["y"]))
    else:
        lines.sort(key=lambda z: z["y"])
    return "\n".join(re.sub(r"\s+", " ", z["text"]).strip() for z in lines)


def fingerprint(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def align(text, edits):
    items = []
    pos = 0
    for start, end, replacement in edits:
        items.extend((text[pos:start], replacement))
        pos = end
    items.append(text[pos:])
    return "".join(items)


@cache
def layout():
    return json.loads(MAP.read_text(encoding="utf-8"))


def clean(src, p):
    """Reject a changed OCR page before applying positional corrections."""
    entry = layout().get(f"{src.book}/{p:03}")
    errors = []
    for engine in engines(src.engine):
        try:
            raw = body(src.ocr, src.book, p, engine)
        except (FileNotFoundError, json.JSONDecodeError) as error:
            errors.append(str(error))
            continue
        if entry is None:
            # --dump can inspect additional pages outside the Reading exercise.
            return raw.split("\n")
        if fingerprint(raw) != entry[engine]:
            errors.append(engine + " input text or line layout changed")
            continue
        text = raw if engine == "tesseract" else align(raw, entry["edits"])
        if fingerprint(text) != entry["tesseract"]:
            raise ValueError(f"C{src.book} p.{p}: damaged line mapping")
        return text.split("\n")
    raise ValueError(f"C{src.book} p.{p}: no matching local OCR cache. " + " / ".join(errors))


def candidate(root):
    """Derive a candidate Vision adapter from the two locally held OCR caches."""
    reviewed = json.loads((HERE / "reviewed.json").read_text(encoding="utf-8"))
    output = {}
    for code, paper in reviewed["papers"].items():
        book = int(code[1:3])
        if book == 20:
            continue
        folder = root / str(book)
        for start, end in paper["passagePageRanges"]:
            for page in range(start, end + 1):
                name = f"{book}/{page:03}"
                baseline = body(folder, book, page, "tesseract")
                vision = body(folder, book, page, "vision")
                if MAP.exists() and layout()[name]["tesseract"] != fingerprint(baseline):
                    raise ValueError(f"{name} does not match the reviewed Tesseract layout")
                diff = SequenceMatcher(a=vision, b=baseline, autojunk=False)
                edits = [[i, j, baseline[k:l]] for op, i, j, k, l in diff.get_opcodes() if op != "equal"]
                if align(vision, edits) != baseline:
                    raise ValueError(f"Cannot align {name}")
                output[name] = {"tesseract": fingerprint(baseline), "vision": fingerprint(vision), "edits": edits}
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build a separate Vision alignment report for review.")
    parser.add_argument("ocr", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    if args.destination.resolve() == MAP:
        parser.error("Choose a separate candidate path")
    result = candidate(args.ocr)
    args.destination.write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(len(result), "pages aligned")
