#!/usr/bin/env python3
"""Check all listening explanations against the private paper files, without rewriting either.

    python3 scripts/coaching/check_listening.py --content /path/to/private/content

Each paper directory under --content should contain its source listening.json.
The default reads the shared workspace's work/content directory.
"""
from argparse import ArgumentParser
from collections import Counter
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
PAPERS = [f"C{volume}-T{test}" for volume in range(18, 22) for test in range(1, 5)] + ["ORIG-T1"]
SKILLS = set("locate paraphrase scope logic absence detail gist distractor direction form pairs".split())
KINDS = set("note form table matching choice multiple flow map".split())
# Published key present but one or more turns are absent from this copy of the script.
GAPS = {f"C20-T2-L-S3-Q{n}" for n in (21, 22, 23)}
# These are short, independently checkable links between a spoken form and a written key.
SPOKEN = {
    "C18-T1-L-S1-Q02": ("24 April", ("24th of April", "you're right")),
    "C18-T4-L-S1-Q09": ("1.15", ("One fifteen",)),
    "C19-T4-L-S1-Q06": ("0412 665 903", ("oh-four-one-two double-six-five nine-oh-three",)),
    "C20-T4-L-S1-Q08": ("2.30", ("2:30",)),
    "C21-T2-L-S1-Q06": ("6 April", ("in April", "on the 6th")),
    "C21-T4-L-S1-Q01": ("Leigh", ("L-E-I-G-H",)),
    "ORIG-T1-L-S1-Q01": ("Lennox", ("L, E, double N, O, X",)),
}


def require(ok, label, issue):
    if not ok:
        raise ValueError(f"{label} — {issue}")


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def questions(content, name):
    parts = load(content / name / "listening.json")
    require([part["n"] for part in parts] == [1, 2, 3, 4], name, "section order")
    for part in parts:
        for group in part["groups"]:
            if group["kind"] == "multiple":
                keys = [question["answers"][0] for question in group["questions"]]
                require(len(keys) == len(set(keys)) == 2, name, "paired question keys")
            for question in group["questions"]:
                yield part, group, question


def check_answers(qid, question, group, lesson, evidence):
    keys = question["answers"]
    require(keys and all(isinstance(x, str) and x.strip() for x in keys), qid, "missing source key")
    if group["kind"] not in {"form", "table", "note"} and group.get("control") != "text":
        options = question.get("options", group.get("options", []))
        letters = {item["key"] for item in options}
        require(len(keys) == 1 and keys[0] in letters, qid, "invalid option")
        chosen = set(re.findall(r"(?<![A-Za-z])([A-I])(?![A-Za-z])", lesson["reason"]))
        require(chosen == set(keys), qid, "explanation letter differs from the keyed option")
        return "option"
    text = " ".join(evidence)
    if any(re.search(r"(?<!\w)" + re.escape(k) + r"(?!\w)", text, re.I) for k in keys):
        return "direct"
    expected, phrases = SPOKEN.get(qid, (None, ()))
    require(expected in keys and all(cue in text for cue in phrases), qid, "unverified spoken form")
    return "spoken"


def audit(content, directory):
    require(set(p.stem for p in directory.glob("*.json")) == set(PAPERS), directory, "paper list")
    kinds, skills, evidence_types = Counter(), Counter(), Counter()
    seen, notes, excerpts, missing = set(), set(), set(), set()
    sizes = []
    for name in PAPERS:
        source = list(questions(content, name))
        rows = load(directory / f"{name}.json")
        require(isinstance(rows, list) and len(rows) == len(source) == 40, name, "item count")
        for number, (row, (part, group, question)) in enumerate(zip(rows, source), start=1):
            qid = f"{name}-L-S{1+(number-1)//10}-Q{number:02d}"
            require(qid == question["id"] == row["id"] and qid not in seen, qid, "identifier or order")
            require(part["n"] == 1+(number-1)//10 and number == question["n"], qid, "numbering")
            require(set(row) <= {"id", "skill", "reason", "trap", "quote", "second", "missing"},
                    qid, "unexpected property")
            require(group["kind"] in KINDS and row["skill"] in SKILLS, qid, "type or skill")
            if group["kind"] == "map":
                require(row["skill"] == "direction", qid, "map skill")
            require(isinstance(row.get("missing", False), bool), qid, "invalid missing flag")
            if row.get("missing"):
                require("答案页" in row["reason"] and ("缺少" in row["reason"] or "省略" in row["reason"]),
                        qid, "incomplete source not explained")
                missing.add(qid)
            for key, low, high in (("reason", 35, 85), ("trap", 9, 100)):
                text = row[key]
                require(low <= len(text) <= high and text.strip() == text and "\n" not in text, qid, key)
                require(len(re.findall(r"[\u3400-\u9fff]", text)) >= 5 and text.endswith(("。", "？")),
                        qid, f"incomplete {key}")
                require(text not in notes, qid, f"repeated {key}")
                notes.add(text)
            evidence = [row["quote"]] + ([row["second"]] if "second" in row else [])
            for item in evidence:
                require(isinstance(item, str) and 2 <= len(item.split()) <= 21 and len(item) < 220,
                        qid, "excerpt length")
                require(item.strip() == item and "\n" not in item and part["transcript"].count(item) == 1,
                        qid, "excerpt does not point uniquely into this section")
                require(item not in excerpts, qid, "repeated excerpt")
                excerpts.add(item)
                sizes.append(len(item.split()))
            evidence_types[check_answers(qid, question, group, row, evidence)] += 1
            kinds[group["kind"]] += 1
            skills[row["skill"]] += 1
            seen.add(qid)
    require(missing == GAPS, "missing", "known source gaps changed, check against the script and key")
    return {
        "papers": len(PAPERS), "questions": len(seen), "types": dict(kinds), "skills": dict(skills),
        "answerEvidence": dict(evidence_types), "independentExcerpts": len(excerpts),
        "twoExcerpts": len(excerpts)-len(seen), "shortTurns": sum(n < 5 for n in sizes),
        "writtenNotes": len(notes), "incompleteSource": sorted(missing),
    }


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--content", type=Path, default=HERE.parents[3] / "work" / "content")
    parser.add_argument("--lessons", type=Path, default=HERE / "listening")
    args = parser.parse_args()
    try:
        print(json.dumps(audit(args.content, args.lessons), ensure_ascii=False, indent=2))
    except (OSError, KeyError, TypeError, ValueError, IndexError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
