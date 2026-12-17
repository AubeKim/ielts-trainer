#!/usr/bin/env python3
"""离线检查全部阅读解析与对应试卷，不改写输入文件。

从项目根目录执行 python3 scripts/coaching/check_reading.py --content 私有题库目录。
目录应包含 C18-T1/reading.json 等分卷原稿。可用 --only ORIG-T1 单独检查原创卷。
"""

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAPERS = [f"C{volume}-T{test}" for volume in range(18, 22) for test in range(1, 5)] + ["ORIG-T1"]
SKILLS = {"locate", "paraphrase", "scope", "logic", "absence", "detail", "gist", "distractor", "form", "pairs"}
JUDGMENTS = {"tfng": {"TRUE", "FALSE", "NOT GIVEN"}, "ynng": {"YES", "NO", "NOT GIVEN"}}
OPTIONS = {"choice", "multiple", "information", "features", "headings", "endings", "summary"}
GAPS = {"sentence", "note", "table", "flow", "short", "diagram", "summary"}
FIELDS = {"id", "skill", "quote", "reason", "trap"}
# 这份原稿正文和答案页之间有单复数差异，保留原答案页的拼写并在解析中说明。
VARIANT_ID = "C20-T2-R-P1-Q03"


def verify(ok, qid, problem):
    if not ok:
        raise ValueError(f"{qid} — {problem}")


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def contains_word(text, word):
    return re.search(r"(?<![A-Za-z0-9])" + re.escape(word) + r"(?![A-Za-z0-9])", text, re.IGNORECASE) is not None


def passages(part):
    # 一个字母分区可以横跨几个自然段。引用必须在单一自然段内。
    section = None
    next_letter = ord("A")
    for block in part["passage"]:
        if isinstance(block, str):
            paragraph = block
            if re.match(rf"^{chr(next_letter)}\s+", paragraph):
                section = chr(next_letter)
                next_letter += 1
        else:
            paragraph = block["text"]
        yield section, paragraph


def questions(content, name):
    parts = load(content / name / "reading.json")
    verify([p["n"] for p in parts] == [1, 2, 3], name, "篇章顺序有误")
    for part in parts:
        source = list(passages(part))
        verify(source and all(p.strip() for _, p in source), name, "缺少文章段落")
        for group in part["groups"]:
            if group["kind"] == "multiple":
                keys = [q["answers"][0] for q in group["questions"]]
                verify(len(keys) == len(set(keys)) == 2, name, "双选题应对应两个不同答案")
            for question in group["questions"]:
                yield part["n"], source, group, question


def check_answer(row, group, question, quotes):
    qid, reason, skill = row["id"], row["reason"], row["skill"]
    kind = group["kind"]
    keys = question["answers"]
    verify(isinstance(keys, list) and keys and all(isinstance(k, str) and k.strip() for k in keys), qid, "缺答案")
    verify((skill == "absence") == (keys == ["NOT GIVEN"]), qid, "未提及分类与答案不符")
    verify((skill == "pairs") == (kind == "multiple"), qid, "双选分类有误")
    if kind in JUDGMENTS:
        labels = re.findall(r"(?<![A-Za-z])(?:YES|NO|TRUE|FALSE|NOT GIVEN)(?![A-Za-z])", reason)
        verify(len(keys) == 1 and keys[0] in JUDGMENTS[kind] and labels == keys, qid, "判断标签与答案不符")
        return "judgment"
    options = question.get("options") or group.get("options")
    if options:
        choices = [o["key"] for o in options]
        verify(kind in OPTIONS and len(set(choices)) == len(choices), qid, "选项或题型有误")
        verify(len(keys) == 1 and keys[0] in choices, qid, "答案不在备选项中")
        labels = set(re.findall(r"(?<![A-Za-z])([A-Z]|[ivx]+)(?![A-Za-z])", reason))
        verify(labels.intersection(choices) == set(keys), qid, "解析中的选项字母或标题编号不符")
        return "option"
    verify(kind in GAPS and group["maxWords"] in (1, 2), qid, "填空题型或字数限制有误")
    verify(any(contains_word(reason, k) for k in keys), qid, "中文解析未给出填空词")
    if qid == VARIANT_ID:
        verify(keys == ["hair"] and any(contains_word(text, "hairs") for text in quotes), qid, "需复核原稿词形")
        verify("hairs" in reason and "答案" in reason, qid, "未提示原稿单复数差异")
        return "sourceVariant"
    # 某些题允许美式拼写或另一种答案，至少一个有效形式必须在引用中逐词出现。
    verify(any(contains_word(text, k) for k in keys for text in quotes), qid, "引用未包含可接受的答案原词")
    return "direct"


def audit(content, directory, only=None):
    names = only or PAPERS
    if not only:
        verify({p.stem for p in directory.glob("*.json")} == set(names), directory, "解析卷号不齐或有多余文件")
    seen, notes, excerpts = set(), set(), set()
    kinds, skills, evidence_types = Counter(), Counter(), Counter()
    characters, sizes = [], []
    for name in names:
        source = list(questions(content, name))
        rows = load(directory / f"{name}.json")
        verify(isinstance(rows, list) and len(rows) == len(source) == 40, name, "题数与原稿不一致")
        for n, (row, (part, sections, group, question)) in enumerate(zip(rows, source), start=1):
            expected_part = 1 if n <= 13 else 2 if n <= 26 else 3
            qid = f"{name}-R-P{expected_part}-Q{n:02d}"
            verify(part == expected_part and question["n"] == n, qid, "原稿题号或分篇有误")
            verify(
                isinstance(row, dict) and FIELDS <= set(row) <= FIELDS | {"second", "missing"}, qid, "解析字段有误"
            )
            verify(qid == question["id"] == row["id"] and qid not in seen, qid, "试题编号、顺序或唯一性有误")
            verify(row.get("missing", False) is False, qid, "本批阅读正文完整，无需标缺段")
            verify(row["skill"] in SKILLS, qid, "技能标签有误")
            kind = group["kind"]
            for field, lo, hi in (("reason", 35, 85), ("trap", 10, 80)):
                value = row[field]
                verify(isinstance(value, str) and value == value.strip() and "\n" not in value, qid, field)
                count = len(re.findall(r"[\u3400-\u9fff]", value))
                verify(
                    lo <= count <= len(value) <= hi and value.endswith(("。", "？")),
                    qid,
                    f"{field} 字数或标点有误",
                )
                verify(value not in notes, qid, f"{field} 与已有说明重复")
                notes.add(value)
                if field == "reason":
                    characters.append(count)
            quotes = [row["quote"]] + ([row["second"]] if "second" in row else [])
            for item in quotes:
                verify(isinstance(item, str) and item.strip() == item and "\n" not in item, qid, "引用格式错误")
                words = len(item.split())
                verify(5 <= words <= 20 and len(item) < 220, qid, "引用长度超限")
                verify(sum(p.count(item) for _, p in sections) == 1, qid, "原文中找不到唯一的连续引用")
                verify(item not in excerpts, qid, "与已有证据完全重复")
                if kind in ("headings", "information"):
                    letter = question["answers"][0] if kind == "information" else question["prompt"].split()[-1]
                    verify(
                        any(block == letter and item in p for block, p in sections), qid, "原文证据与匹配段号不符"
                    )
                excerpts.add(item)
                sizes.append(words)
            evidence_types[check_answer(row, group, question, quotes)] += 1
            kinds[kind] += 1
            skills[row["skill"]] += 1
            seen.add(qid)
    return {
        "papers": len(names),
        "questions": len(seen),
        "types": dict(kinds),
        "skills": dict(skills),
        "answerEvidence": dict(evidence_types),
        "independentExcerpts": len(excerpts),
        "twoExcerpts": len(excerpts) - len(seen),
        "excerptWords": [min(sizes), max(sizes)],
        "writtenNotes": len(notes),
        "reasonChineseCharacters": [min(characters), max(characters)],
        "incompleteSource": [],
        "sourceVariants": [VARIANT_ID] if VARIANT_ID in seen else [],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--content", "--source", type=Path, default=HERE.parents[3] / "work" / "content")
    parser.add_argument("--lessons", type=Path, default=HERE / "reading")
    parser.add_argument("--only", nargs="+", choices=PAPERS)
    args = parser.parse_args()
    try:
        print(json.dumps(audit(args.content, args.lessons, args.only), ensure_ascii=False, indent=2))
    except (OSError, KeyError, TypeError, ValueError, AttributeError, IndexError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
