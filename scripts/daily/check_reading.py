"""Offline checks for the 27 daily and 15 transfer reading exercises."""

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from string import ascii_uppercase

ROOT = Path(__file__).resolve().parent
ITEMS = {"kind", "prompt", "answers", "proof", "why"}
JUDGEMENT = {"tfng": {"TRUE", "FALSE", "NOT GIVEN"}, "ynng": {"YES", "NO", "NOT GIVEN"}}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def check(ok, where, note):
    if not ok:
        raise ValueError(f"{where} • {note}")


def english(text):
    return (
        isinstance(text, str)
        and text == text.strip()
        and re.search("[A-Za-z]", text)
        and not re.search(r"[\u3400-\u9fff<>|{}\n]| {2,}", text)
    )


def plain(block):
    if isinstance(block, str):
        return block
    return block.get("text", "")


def phrases(text, width=12):
    tokens = re.findall(r"[a-z]+", text.casefold())
    return {tuple(tokens[i : i + width]) for i in range(len(tokens) - width + 1)}


def verify_item(item, paragraphs, ref):
    q = item["prompt"]
    k = item["kind"]
    n = item["proof"]
    a = item["answers"]
    check(english(q) and k in {"gap", "choice", "tfng", "ynng", "match"}, ref, "prompt")
    check(type(n) is int and 0 <= n < len(paragraphs), ref, "evidence paragraph")
    check(len(re.findall(r"[\u3400-\u9fff]", item["why"])) >= 10, ref, "Chinese explanation")
    check(a and len(a) == len(set(a)) and all(english(ans) for ans in a), ref, "answer list")
    if k == "gap":
        check(set(item) == ITEMS | {"limit", "allowNumber"}, ref, "gap keys")
        check(q.count("____") == 1 and q.count("_") == 4, ref, "one blank")
        check(item["limit"] in {1, 2} and not item["allowNumber"], ref, "word limit")
        for ans in a:
            check(len(ans.split()) <= item["limit"], ref, "overlong answer")
            check(
                re.search(r"(?<!\w)" + re.escape(ans) + r"(?!\w)", paragraphs[n], re.IGNORECASE),
                ref,
                "absent answer",
            )
        return
    check("_" not in q and len(a) == 1, ref, "unexpected blank or multiple keys")
    if k in JUDGEMENT:
        check(set(item) == ITEMS and a[0] in JUDGEMENT[k], ref, "judgement label")
        return
    options = item["options"]
    check(set(item) == ITEMS | {"options"} and q.endswith("?"), ref, "option prompt")
    labels = ascii_uppercase[: len(paragraphs) if k == "match" else 4]
    check("".join(v["key"] for v in options) == labels and a[0] in labels, ref, "option order or answer")
    check(all(set(v) == {"key", "text"} and english(v["text"]) for v in options), ref, "option text")
    check(len({v["text"] for v in options}) == len(labels), ref, "duplicate options")
    if k == "match":
        check(
            a[0] == labels[n] and all(v["text"] == "Paragraph " + v["key"] for v in options),
            ref,
            "paragraph answer",
        )


def verify(source=None, modules=None):
    folder = ROOT / "reading"
    topics = read(ROOT / "topics.json")
    files = sorted(folder.glob("*.json"))
    check(
        len(topics) == 42 and [f.stem for f in files] == [f"{i:02}" for i in range(1, 43)],
        "Reading",
        "expected 01–42",
    )
    comparison = set()
    if source:
        for path in source.glob("*/reading.json"):
            for part in read(path):
                for block in part["passage"]:
                    comparison.update(phrases(plain(block)))
        check(comparison, source, "no comparison passages")
    bundled = read(modules) if modules else None
    if modules:
        check(len(bundled) == 42, modules, "bundle length")
    counts, kinds, options = Counter(), Counter(), Counter()
    seen, titles, prompts, reasons = set(), set(), set(), set()
    sizes = []
    for i, path in enumerate(files):
        data = read(path)
        key = path.stem
        check(set(data) == {"title", "format", "intro", "paragraphs", "items"}, key, "schema")
        check(
            english(data["title"]) and data["title"] not in titles and english(data["intro"]),
            key,
            "title or intro",
        )
        check(data["format"] == "Academic Reading", key, "format")
        titles.add(data["title"])
        paragraphs = data["paragraphs"]
        check(4 <= len(paragraphs) <= 6 and all(english(p) for p in paragraphs), key, "paragraphs")
        size = sum(len(p.split()) for p in paragraphs)
        sizes.append(size)
        check(260 <= size <= 400, key, "article length")
        for paragraph in paragraphs:
            words = phrases(paragraph)
            check(not (words & seen), key, "repeated twelve-word passage phrase")
            check(not (words & comparison), key, "twelve-word overlap with reference passage")
            seen.update(words)
        counts["articles"] += 1
        counts["words"] += size
        counts["paragraphs"] += len(paragraphs)
        check(len(data["items"]) == 6 and len({q["kind"] for q in data["items"]}) >= 2, key, "question mix")
        check(len({q["proof"] for q in data["items"]}) >= 3, key, "evidence coverage")
        for number, item in enumerate(data["items"], 1):
            ref = f"{key}/Q{number}"
            verify_item(item, paragraphs, ref)
            check(
                item["prompt"] not in prompts and item["why"] not in reasons, ref, "repeated question or rationale"
            )
            prompts.add(item["prompt"])
            reasons.add(item["why"])
            counts["questions"] += 1
            counts["answers"] += len(item["answers"])
            kinds[item["kind"]] += 1
            if item["kind"] == "choice":
                options[item["answers"][0]] += 1
        if modules:
            labels = read(ROOT / "competencies.json")[key]["R"]
            for item, goals in zip(data["items"], labels, strict=True):
                item["goals"] = goals
            check(bundled[i]["n"] == i + 1 and bundled[i]["reading"] == data, key, "stale bundle")
    return {
        "counts": counts,
        "types": kinds,
        "choiceKeys": options,
        "minWords": min(sizes),
        "maxWords": max(sizes),
        "dailyWords": sum(sizes[:27]),
        "transferWords": sum(sizes[27:]),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Optional private content directory for an overlap check")
    parser.add_argument("--modules", type=Path, help="Optional completed daily/modules.json file")
    args = parser.parse_args()
    print(json.dumps(verify(args.source, args.modules), ensure_ascii=False, indent=2))
