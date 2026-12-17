"""Offline review of the 16 Reading files. Python standard library only."""

import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from string import ascii_uppercase

from keys import DIGEST, KEYS, key

BASELINE = Path(__file__).with_name("reviewed.json")
ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv"]
CONTROL = {
    "tfng": "radio",
    "ynng": "radio",
    "choice": "radio",
    "multiple": "multiple",
    "headings": "match",
    "information": "select",
    "features": "match",
    "endings": "match",
    "sentence": "text",
    "note": "text",
    "table": "text",
    "flow": "text",
}
JUDGEMENTS = {
    "tfng": {"T": "TRUE", "F": "FALSE", "NG": "NOT GIVEN"},
    "ynng": {"Y": "YES", "N": "NO", "NG": "NOT GIVEN"},
}
GAP = re.compile(r"\{\{([1-9]\d?)\}\}")
EXCEPTIONS = {
    "C20-T2-R-P1-Q03": {
        "key": "hair",
        "inPassage": "hairs",
        "passagePage": 47,
        "answerPage": 63,
    }
}


def check(condition, where, problem):
    if not condition:
        raise ValueError(f"{where} • {problem}")


def digest(value):
    canonical = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def verify_review(code, parts):
    expected = json.loads(BASELINE.read_text(encoding="utf-8"))["papers"][code]
    changed = [p["n"] for p in parts if digest(p) != expected["partSHA256"][p["n"] - 1]]
    check(
        digest(parts) == expected["sha256"],
        code,
        f"content differs from reviewed passages {changed}. "
        "Check OCR line numbers, source and corrections before publishing.",
    )


def valid(text):
    return isinstance(text, str) and bool(text.strip()) and text.strip() == text


def block_lines(blocks, where, counts):
    lines = []
    for block in blocks:
        if isinstance(block, str):
            lines.append(block)
        elif block["type"] == "table":
            rows = block["rows"]
            headers = block["headers"]
            check(rows and headers and all(len(r) == len(headers) for r in rows), where, "ragged table")
            # In both sources the first header and one rightmost cell are blank.
            check(headers[0] == "" and all(headers[1:]), where, "table headings")
            empty = [(i, j) for i, row in enumerate(rows) for j, cell in enumerate(row) if not cell]
            expected = {"C18-T1-R-P1": [(1, 3)], "C21-T2-R-P1": [(0, 2)]}
            check(empty == expected.get(where), where, "unexpected blank table cell")
            lines.extend(cell for row in [headers, *rows] for cell in row if cell)
            counts["tables"] += 1
        elif block["type"] == "flow":
            check(where == "C21-T4-R-P1" and len(block["steps"]) == 4, where, "flow steps")
            lines.extend(block["steps"])
            counts["flowCharts"] += 1
        else:
            check(
                block["type"] in {"text", "title", "subtitle", "bullet", "footnote", "quote"},
                where,
                "unexpected block type",
            )
            lines.append(block["text"])
    check(all(valid(t) for t in lines), where, "empty block or untrimmed text")
    return "\n".join(lines)


def check_options(items, kind, where):
    labels = ROMAN if kind == "headings" else list(ascii_uppercase)
    check(len(items) >= 2 and [o["key"] for o in items] == labels[: len(items)], where, "option order or labels")
    check(
        all(valid(o["text"]) for o in items) and len({o["text"] for o in items}) == len(items),
        where,
        "empty or duplicate option",
    )
    if kind in {"choice", "multiple"}:
        check(len(items) == (4 if kind == "choice" else 5), where, "wrong option count")


def literal(answer, passage):
    return bool(re.search(r"(?<!\w)" + re.escape(answer.casefold()) + r"(?!\w)", passage.casefold()))


def check_limit(group, answers, where):
    limit = group["maxWords"]
    number = group.get("allowNumber", False)
    check(limit in (1, 2) and ("A NUMBER" in group["instructions"]) == number, where, "number rule")
    wording = "ONE WORD" if limit == 1 else "NO MORE THAN TWO WORDS"
    check(wording in group["instructions"], where, "word rule")
    for answer in answers:
        tokens = answer.split()
        digits = sum(bool(re.fullmatch(r"\d[\d,]*", word)) for word in tokens)
        check(digits <= int(number) and len(tokens) - digits <= limit, where, "answer exceeds limit")


def audit(root, use_baseline=True):
    counts, kinds, controls = Counter(), Counter(), Counter()
    seen, exceptions, papers = set(), {}, {}
    for book, test in sorted(KEYS):
        code = f"C{book}-T{test}"
        key_page, reference = key(book, test)
        parts = json.loads((root / code / "reading.json").read_text(encoding="utf-8"))
        check(len(parts) == 3, code, "expected three passages")
        counts["papers"] += 1
        previous = 0
        for index, part in enumerate(parts, 1):
            where = f"{code}-R-P{index}"
            check(part["n"] == index and valid(part["title"]), where, "title or number")
            pages = part["pages"]
            check(
                0 < pages[0] <= pages[-1] < key_page
                and pages[0] > previous
                and pages == list(range(pages[0], pages[-1] + 1)),
                where,
                "page range",
            )
            previous = pages[-1]
            check(not re.search(r"[|_<>�]", json.dumps(part, ensure_ascii=False)), where, "unexpected symbol")
            passage = block_lines(part["passage"], where, counts)
            check(len(passage.split()) >= 420 and not GAP.search(passage), where, "short or marked article")
            counts["passages"] += 1
            counts["paragraphs"] += sum(isinstance(b, str) for b in part["passage"])
            counts["passageWords"] += len(passage.split())
            section_labels = [b[0] for b in part["passage"] if isinstance(b, str) and re.match(r"^[A-Z] ", b)]
            numbers = []
            for group in part["groups"]:
                kind, questions = group["kind"], group["questions"]
                opts, instructions = group.get("options", []), group["instructions"]
                check(questions and valid(instructions), where, "empty question group")
                check(
                    ("more than once" in instructions) == group.get("reusable", False),
                    where,
                    "inconsistent option reuse",
                )
                control = ("match" if opts else "text") if kind == "summary" else CONTROL[kind]
                check(group.get("control", control) == control, where, "wrong control")
                check(bool(group.get("maxWords")) == (control == "text"), where, "missing or misplaced word limit")
                if control in ("match", "select", "multiple"):
                    check_options(opts, kind, where)
                    if not group.get("reusable"):
                        check(len({q["answers"][0] for q in questions}) == len(questions), where, "option reused")
                else:
                    check(not opts, where, "unexpected shared options")
                if kind in ("information", "headings"):
                    labels = (
                        [o["key"] for o in opts] if kind == "information" else [q["prompt"][-1] for q in questions]
                    )
                    check(
                        labels == section_labels == list(ascii_uppercase[: len(labels)]),
                        where,
                        "passage section labels disagree with matching exercise",
                    )
                    counts["labelledPassages"] += 1
                if kind == "multiple":
                    check(
                        len(questions) == 2 and valid(group["prompt"]) and "TWO" in instructions,
                        where,
                        "shared prompt or selection count",
                    )
                    counts["unorderedPairs"] += 1
                content = block_lines(group.get("blocks", []), where, counts)
                fields = [int(n) for n in GAP.findall(content)]
                embedded = control == "text" or kind == "summary"
                check(not re.search(r"[{}]", GAP.sub("", content)), where, "malformed field")
                check(
                    fields == ([q["n"] for q in questions] if embedded else []),
                    where,
                    "out of order, duplicate or missing field",
                )
                counts["inlineFields"] += len(fields)
                counts["groups"] += 1
                kinds[kind] += len(questions)
                controls[control] += len(questions)
                for q in questions:
                    qid, n, answers = q["id"], q["n"], q["answers"]
                    check(qid == f"{where}-Q{n:02d}" and qid not in seen and 1 <= n <= 40, qid, "invalid ID")
                    seen.add(qid)
                    numbers.append(n)
                    check(q["page"] in pages and q["keyPage"] == key_page, qid, "source references")
                    check(not q.get("unverified"), qid, "unresolved review")
                    check(embedded or kind == "multiple" or valid(q.get("prompt")), qid, "missing prompt")
                    expected = reference[n - 1]
                    if kind in JUDGEMENTS:
                        expected = JUDGEMENTS[kind][expected]
                    check(
                        all(valid(a) for a in answers)
                        and [a.casefold() for a in answers] == expected.casefold().split("|"),
                        qid,
                        "answer differs from checked key",
                    )
                    if kind == "choice":
                        check_options(q["options"], kind, qid)
                    else:
                        check("options" not in q, qid, "misplaced options")
                    if kind not in JUDGEMENTS and control != "text":
                        check(set(answers) <= {o["key"] for o in q.get("options", opts)}, qid, "unknown choice")
                    if control == "text":
                        check_limit(group, answers, qid)
                        if any(literal(a, passage) for a in answers):
                            counts["textAnswersFoundInPassage"] += 1
                        else:
                            exception = EXCEPTIONS.get(qid)
                            check(
                                exception
                                and exception["key"] == answers[0]
                                and literal(exception["inPassage"], passage)
                                and exception["answerPage"] == key_page,
                                qid,
                                "answer absent from article",
                            )
                            exceptions[qid] = exception
                    counts["questions"] += 1
                    counts["answerVariants"] += len(answers)
                    counts["questionsWithAlternatives"] += int(len(answers) > 1)
            lo, hi = [(1, 13), (14, 26), (27, 40)][index - 1]
            check(numbers == list(range(lo, hi + 1)), where, "question numbering")
        if use_baseline:
            verify_review(code, parts)
        papers[code] = {
            "sha256": digest(parts),
            "partSHA256": [digest(part) for part in parts],
            "passagePageRanges": [[p["pages"][0], p["pages"][-1]] for p in parts],
            "keyPage": key_page,
        }
    check(len(seen) == 640 and exceptions == EXCEPTIONS, "Reading", "coverage")
    return {
        "version": 1,
        "counts": counts,
        "questionKinds": kinds,
        "controls": controls,
        "literalAnswerExceptions": exceptions,
        "sourceSHA256": DIGEST,
        "papers": papers,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("work/content"), help="Root of paper directories")
    parser.add_argument("--report", type=Path, help="Write a JSON report to this file")
    parser.add_argument(
        "--candidate",
        action="store_true",
        help="Skip digest comparison for an explicit, separate re-review report",
    )
    args = parser.parse_args()
    if args.candidate and not args.report:
        parser.error("--candidate requires --report")
    if args.report and args.report.resolve() == BASELINE.resolve():
        parser.error("Choose a separate report path. Never overwrite the reviewed baseline.")
    result = audit(args.out, use_baseline=not args.candidate)
    report = json.dumps(result, indent=2, ensure_ascii=False, sort_keys=True) + "\n"
    if not args.candidate:
        check(
            json.loads(report) == json.loads(BASELINE.read_text(encoding="utf-8")), "Reading", "manifest changed"
        )
    if args.report:
        args.report.write_text(report, encoding="utf-8")
    print("CANDIDATE" if args.candidate else "VERIFIED", json.dumps(result["counts"]))


if __name__ == "__main__":
    main()
