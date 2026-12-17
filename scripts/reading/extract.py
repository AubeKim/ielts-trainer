"""Build indexed Reading parts directly from source PDFs or local Tesseract/Vision OCR.

Only runs offline. Templates pin reviewed layout boundaries to the supplied editions.
The exported JSON includes one-based PDF page references, never source paths.
"""

import argparse
import hashlib
import json
import re
from contextlib import closing
from pathlib import Path

import pymupdf as fitz


def tidy(s):
    return re.sub(r"\s+", " ", s).strip()


def join(lines):
    return tidy(re.sub(r"(?<=\w)-\n(?=\w)", "-", "\n".join(lines)))


def opt(items, labels="ABCDEFGHIJKLMNOPQRSTUVWXYZ"):
    return [{"key": k, "text": v} for k, v in zip(labels, items, strict=False)]


def sections(count):
    return opt(["Section " + chr(65 + i) for i in range(count)])


def title(s):
    return {"type": "title", "text": s}


def sub(s):
    return {"type": "subtitle", "text": s}


def bullet(s):
    return {"type": "bullet", "text": s}


def foot(s):
    return {"type": "footnote", "text": s}


def table(headers, rows):
    return {"type": "table", "headers": headers, "rows": rows}


def gap(n):
    return "{{" + str(n) + "}}"


TRUE = "Do the following statements agree with the information given in Reading Passage {}?\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this"
YES = "Do the following statements agree with the claims of the writer in Reading Passage {}?\nYES if the statement agrees with the claims of the writer\nNO if the statement contradicts the claims of the writer\nNOT GIVEN if it is impossible to say what the writer thinks about this"
CHOOSE = "Choose the correct letter, A, B, C or D."
TWICE = "NB You may use any letter more than once."


def complete(what="summary", words=1, number=False):
    return (
        f"Complete the {what} below.\nChoose "
        + {1: "ONE WORD", 2: "NO MORE THAN TWO WORDS", 3: "NO MORE THAN THREE WORDS"}[words]
        + (" AND/OR A NUMBER" if number else " ONLY" if words == 1 else "")
        + " from the passage for each answer."
    )


def info(part, k, again=True, unit="section"):
    return (
        f"Reading Passage {part} has "
        + [
            "no",
            "one",
            "two",
            "three",
            "four",
            "five",
            "six",
            "seven",
            "eight",
            "nine",
            "ten",
            "eleven",
            "twelve",
        ][k]
        + f" {unit}s, A–{chr(64 + k)}.\nWhich {unit} contains the following information?"
        + ("\n" + TWICE if again else "")
    )


def feat(k, again=True, person="person", people="people", text="statement"):
    return (
        f"Look at the following {text}s and the list of {people}.\nMatch each {text} with the correct {person}, A–{chr(64 + k)}."
        + ("\n" + TWICE if again else "")
    )


def end(k):
    return f"Complete each sentence with the correct ending, A–{chr(64 + k)}."


def choose(n=2, count=5):
    return "Choose " + {2: "TWO", 3: "THREE"}[n] + f" letters, A–{chr(64 + count)}."


def choose_summary(k, unit="words"):
    return f"Complete the summary using the list of {unit}, A–{chr(64 + k)}."


class Source:
    """One indexed source PDF. s(page, first, last) uses inclusive line numbers.

    The page index and both line numbers start at one. Omit last to include
    everything through the last body line. Use --dump to inspect boundaries.
    """

    def __init__(self, book, pdf, ocr, tessdata=None, engine="auto"):
        from keys import DIGEST

        with Path(pdf).open("rb") as binary:
            self.digest = hashlib.file_digest(binary, "sha256").hexdigest()
        if self.digest != DIGEST[book]:
            raise ValueError(f"Unsupported PDF edition C{book}. Do not apply reviewed page maps.")
        self.tessdata = tessdata
        self.engine = engine
        self.book = book
        self.pdf = fitz.open(pdf)
        self.ocr = ocr / str(book)
        self._pages = {}

    def close(self):
        self.pdf.close()

    def lines(self, p):
        if p not in self._pages:
            self._pages[p] = self.read_page(p)
        return self._pages[p]

    def read_page(self, p):
        if self.book == 20:
            return [
                tidy("".join(sp["text"] for sp in l["spans"]))
                for b in self.pdf[p - 1].get_text("dict")["blocks"]
                for l in b.get("lines", [])
                if 80 < l["bbox"][1] < 785 and any(sp["text"].strip() for sp in l["spans"])
            ]
        from scanlines import clean

        return clean(self, p)

    def section(self, p, start=1, stop=None):
        return join(self.lines(p)[start - 1 : stop])

    def __call__(self, *args):
        return self.section(*args)

    def paras(self, p, ranges):
        return [self.section(p, a, b) for a, b in ranges]

    def dump(self, p):
        print(f"\n[{self.book}:{p}]")
        for i, line in enumerate(self.lines(p), 1):
            print(f"{i:3}", line)


def split_numbered(s, first, last, dot=True):
    """Split continuous numbered prompts while rejecting skipped or duplicated rows."""
    seq = list(range(first, last + 1))
    keys = "|".join(map(str, seq))
    prefix = r"(?<!\S)(" + keys + r")" + (r"\." if dot else r"\.?(?=\s)") + r"\s*"
    bits = re.split(prefix, s)
    assert not bits[0] and list(map(int, bits[1::2])) == seq, (first, last, bits)
    return [v.strip() for v in bits[2::2]]


def split_choices(s, first, last, dot=True):
    bits = split_numbered(s, first, last, dot)
    prompts = []
    choices = []
    for bit in bits:
        parts = re.split(r"(?<!\S)([A-D])" + (r"\." if dot else r"\.?\s") + r"\s*", bit)
        assert "".join(parts[1::2]) == "ABCD", parts
        prompts.append(parts[0].strip())
        choices.append(opt([v.strip() for v in parts[2::2]]))
    return prompts, choices


def dotted(s):
    return re.sub(r"\((\d{1,2})\)\s*[.…⋯·]+", lambda m: gap(m[1]), s)


class Reading:
    def __init__(self, src, test, answers, keypage):
        self.src = src
        self.test = test
        self.code = f"C{src.book}-T{test}"
        if isinstance(answers, str):
            answers = answers.split()
        assert len(answers) == 40, (self.code, len(answers), answers)
        from keys import DIGEST, key

        page, canonical = key(src.book, test)
        if src.digest != DIGEST[src.book]:
            raise ValueError(f"Unsupported PDF edition C{src.book}")
        assert page == keypage and [v.lower() for v in canonical] == [v.lower() for v in answers], (
            self.code,
            answers,
            canonical,
        )
        self.key = answers
        self.keypage = keypage
        self.parts = []
        self.n = 0

    def part(self, name, first, last, blocks):
        self.p = len(self.parts) + 1
        self.parts.append(
            {"n": self.p, "title": name, "pages": list(range(first, last + 1)), "passage": blocks, "groups": []}
        )

    def group(
        self,
        kind,
        last,
        page,
        inst=None,
        prompts=None,
        opts=None,
        *,
        blocks=None,
        word=None,
        number=False,
        reuse=False,
        control=None,
        mc=None,
        prompt=None,
    ):
        first = self.n + 1
        if inst is None:
            inst = {
                "tfng": TRUE.format(self.p),
                "ynng": YES.format(self.p),
                "choice": CHOOSE,
                "multiple": choose(last - first + 1, len(opts or [])) if last - first + 1 in [2, 3] else "",
            }[kind]
        if prompts is not None:
            assert len(prompts) == last - first + 1, (self.code, first, last, prompts)
        if isinstance(page, int):
            page = [page] * (last - first + 1)
        if opts is not None and isinstance(opts[0], str):
            opts = opt(opts)
        g = {"kind": kind, "instructions": inst, "questions": []}
        if opts:
            g["options"] = opts
        if blocks:
            g["blocks"] = blocks
        if word:
            g["maxWords"] = word
        if number:
            g["allowNumber"] = True
        if reuse:
            g["reusable"] = True
        if control:
            g["control"] = control
        if prompt:
            g["prompt"] = prompt
        for i, n in enumerate(range(first, last + 1)):
            a = self.key[n - 1]
            if kind in ("tfng", "ynng"):
                a = {"T": "TRUE", "F": "FALSE", "NG": "NOT GIVEN", "Y": "YES", "N": "NO"}.get(a, a)
            if word and isinstance(a, str) and a.isalpha() and a.istitle() and self.src.book == 20:
                a = a.lower()
            answers = a.split("|") if isinstance(a, str) else a
            row = {
                "id": f"{self.code}-R-P{self.p}-Q{n:02}",
                "n": n,
                "answers": answers,
                "page": page[i],
                "keyPage": self.keypage,
            }
            if prompts:
                row["prompt"] = prompts[i]
            if mc:
                row["options"] = mc[i]
            g["questions"].append(row)
        self.parts[-1]["groups"].append(g)
        self.n = last
        return g

    def validate(self):
        assert self.n == 40 and len(self.parts) == 3, self.code
        answers = []
        for p in self.parts:
            assert p["title"] and p["passage"] and all(p["passage"])
            alltext = join(z if isinstance(z, str) else z.get("text", "") for z in p["passage"])
            assert len(alltext.split()) > 420, (self.code, p["n"], len(alltext.split()))
            for group in p["groups"]:
                kind = group["kind"]
                qs = group["questions"]
                nums = [q["n"] for q in qs]
                assert group["instructions"]
                marks = list(map(int, re.findall(r"\{\{(\d+)\}\}", json.dumps(group.get("blocks", [])))))
                if marks:
                    assert marks == nums, (self.code, kind, nums, marks)
                if kind == "multiple":
                    assert 1 < len(nums) <= 3 and group["prompt"]
                for q in qs:
                    assert q["page"] in p["pages"], q
                    assert marks or kind == "multiple" or q.get("prompt"), q
                    assert q["answers"] and all(a and a == a.strip() for a in q["answers"]), q
                    answers.append(q["n"])
                    opts = q.get("options", group.get("options"))
                    if opts:
                        keys = [it["key"] for it in opts]
                        assert len(set(keys)) == len(keys) and all(it["text"] for it in opts), opts
                        assert set(q["answers"]) <= set(keys), (q, keys)
                    elif kind == "tfng":
                        assert q["answers"][0] in ("TRUE", "FALSE", "NOT GIVEN"), q
                    elif kind == "ynng":
                        assert q["answers"][0] in ("YES", "NO", "NOT GIVEN"), q
                    elif group.get("maxWords"):
                        for a in q["answers"]:
                            assert len(a.split()) <= group["maxWords"] + int(group.get("allowNumber", False)), q

                    else:
                        raise ValueError(q)
                if group.get("options") and not group.get("reusable"):
                    assert len({q["answers"][0] for q in qs}) == len(qs), (self.code, nums, kind, "reusable?")
        assert answers == list(range(1, 41)), answers

    def save(self, out):
        from audit import verify_review

        self.validate()
        # OCR engines may change word or line boundaries across versions.
        # Reject any difference before writing to an existing private bank.
        verify_review(self.code, self.parts)
        path = out / self.code / "reading.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        body = json.dumps(self.parts, ensure_ascii=False, indent=2) + "\n"
        if not path.exists() or path.read_text(encoding="utf-8") != body:
            path.write_text(body, encoding="utf-8")
        print(
            "OK",
            self.code,
            *[f"{p['title']}: {sum(len(g['questions']) for g in p['groups'])}" for p in self.parts],
        )


def main():
    if not __debug__:
        raise SystemExit("Run without -O so integrity checks remain enabled")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--tessdata",
        type=Path,
        help="Directory containing eng.traineddata. Enables per-row OCR in addition to page OCR.",
    )
    parser.add_argument("--sources", type=Path, help="Defaults to sources.json inside the OCR cache")
    parser.add_argument("--ocr", "--cache", type=Path, default=Path("work/pdf"))
    parser.add_argument("--engine", choices=["auto", "tesseract", "vision"], default="auto")
    parser.add_argument("--out", type=Path, default=Path("work/content"))
    parser.add_argument("--book", type=int, choices=[18, 19, 20, 21])
    parser.add_argument("--test", type=int, choices=range(1, 5))
    parser.add_argument("--dump", nargs="+", type=int)
    args = parser.parse_args()
    sources = args.sources or args.ocr / "sources.json"
    files = json.loads(sources.read_text(encoding="utf-8"))
    for book in [args.book] if args.book else [20, 18, 19, 21]:
        tessdata = args.tessdata
        if args.engine != "vision" and tessdata is None and (args.ocr.parent / "tools/eng.traineddata").is_file():
            tessdata = args.ocr.parent / "tools"
        with closing(Source(book, files[str(book)], args.ocr, tessdata, args.engine)) as s:
            if args.dump:
                for p in args.dump:
                    s.dump(p)
                continue
            mod = __import__("c" + str(book))
            for t in [args.test] if args.test else range(1, 5):
                getattr(mod, f"test{t}")(s).save(args.out)


def headings(items):
    return opt(
        items, ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv"]
    )


def section_names(count, unit="Section"):
    return [f"{unit} {chr(65 + i)}" for i in range(count)]


def match_headings(p, count, unit="Section"):
    return f"Reading Passage {p} has {count} {unit.lower()}s, A–{chr(64 + count)}.\nChoose the correct heading for each {unit.lower()} from the list of headings."


def scan(s, test):
    from keys import scan_key

    answers, page = scan_key(s, test, show=True)
    return Reading(s, test, answers, page)


def rows(s, p, sections):
    return [s(p, z, z) if isinstance(z, int) else s(p, *z) for z in sections]


def sp(s, p, a, b, first, last, fixes=None):
    text = s(p, a, b)
    for k, v in (fixes or {}).items():
        assert k in text, (p, k, text)
        text = text.replace(k, v)
    return split_numbered(text, first, last, False)


def match_info(r, last, page, prompts, count, repeat=False, unit="paragraph"):
    r.group(
        "information",
        last,
        page,
        info(r.p, count, repeat, unit),
        prompts,
        section_names(count, unit.title()),
        reuse=repeat,
        control="select",
    )


def match_people(
    r, last, page, prompts, names, repeat=True, person="person", people="people", text="statement", inst=None
):
    r.group(
        "features",
        last,
        page,
        inst or feat(len(names), repeat, person, people, text),
        prompts,
        names,
        reuse=repeat,
        control="match",
    )


def multi(r, page, prompt, choices):
    r.group("multiple", r.n + 2, page, prompt=prompt, opts=choices)


def mcq(r, last, page, prompts, choices):
    assert len(prompts) == len(choices) and all(len(z) == 4 for z in choices)
    r.group("choice", last, page, prompts=prompts, mc=[opt(z) for z in choices])


def summary_list(r, last, page, blocks, choices, unit="words"):
    r.group(
        "summary", last, page, choose_summary(len(choices), unit), opts=choices, blocks=blocks, control="match"
    )


def bgap(r, kind, last, page, blocks, word=1, number=False):
    r.group(
        kind,
        last,
        page,
        complete(
            {
                "sentence": "sentences",
                "summary": "summary",
                "note": "notes",
                "flow": "flow-chart",
                "table": "table",
            }[kind],
            word,
            number,
        ),
        blocks=blocks,
        word=word,
        number=number,
    )


def unlabel(text):
    return re.sub(r"^(?:[A-K]|\d{1,2})[\s:.\-—_]+", "", text)


def options(s, p, sections, fixes=None):
    data = []
    for text in rows(s, p, sections):
        text = unlabel(text)
        for k, v in (fixes or {}).items():
            text = text.replace(k, v)
        data.append(text)
    return data


if __name__ == "__main__":
    main()
