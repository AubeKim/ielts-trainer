"""Checked answer transcriptions for these exact PDFs. Private correction data.

Each row represents one passage, a space separates questions, an underscore is a
space in a multi-word answer. Parentheses and slashes retain the book's notation.
Manual correction of the two-column scan is required when OCR joins numbers,
loses a letter or reads a vertical row of letters as a single word.
"""

import json
import re

DIGEST = {
    18: "c58b5cec138f7bd3b3923b25a1b1273af330c5cb56a79cc52d9c17a0d39c570c",
    19: "5b460d32f81cba72576e097dba82d8817717f8ae6a261b428916b49dcbdb86c2",
    20: "89e22493812fb2726cf1db66ede2ab13087ea7e276d0c6a2a18348a02e3d62ff",
    21: "d14430f7593de2988f3adafc520d8f6777f4eeb78b87e79e5427a9a0588a218f",
}
KEYS = {
    (18, 1): (
        122,
        "lettuces 1,000_kg (food)_consumption pesticides journeys producers flavour/flavor T NG F T F NG",
        "B A C E B B C C fire nutrients cavities hawthorn rare",
        "C F A E B sustainability fuel explosions bankrupt C D B D A",
    ),
    (18, 2): (
        124,
        "(deer)_antlers (timber)_posts tree_trunks oxen glaciers druids burial calendar T F F T NG",
        "C A B D C D Y NG N Y C A E",
        "NG NG T F T NG F transport staircases engineering rule Roman Paris outwards",
    ),
    (18, 3): (
        126,
        "G D C F architects moisture layers speed C A B D A",
        "iii viii vi v vii i iv A C B speed fifty/50 strict",
        "B A C C H D F E B N NG Y N NG",
    ),
    (18, 4): (
        128,
        "D C E B D energy food gardening obesity C D A D",
        "B C D C B A E B D Y N NG Y",
        "Y NG N N I F A C H E B A D C",
    ),
    (19, 1): (
        120,
        "F F NG F NG T T paint topspin training intestines/gut weights grips",
        "D G C A G B B D C E grain punishment ransom",
        "D A C D G J H B E C Y NG N NG",
    ),
    (19, 2): (
        122,
        "piston coal workshops labour/labor quality railway(s) sanitation NG F NG T T NG",
        "D F A C F injury serves excitement Visualisation/Visualization B D A E",
        "H A C B J I Y NG Y NG N C B D",
    ),
    (19, 3): (
        124,
        "F F T NG T NG F caves stone bones beads pottery spices",
        "G A H B carbon fires biodiversity ditches subsidence A C D B",
        "D A C B C E F B N Y N NG NG Y",
    ),
    (19, 4): (
        126,
        "F T F NG F T colonies spring endangered habitat(s) Europe southern diet",
        "C F E D D B A E B C waste machinery caution",
        "C C B A egalitarianism status hunting domineering autonomy NG N Y NG N",
    ),
    # Text-layer edition. These independently checked keys must also match automated
    # extraction. p102 prints two consecutive 28s. The first is Q27 per pp.97 & 99.
    (20, 1): (
        27,
        "F F F NG T T bulbs soil feathers deer 1980 funding stakeholders",
        "C G B E C B A B C A oak flooring keel",
        "C A D C B G F E D Y NG N Y Y",
    ),
    (20, 2): (
        63,
        "tail flippers hair seagrasses lips buoyancy T NG F NG T NG T",
        "B F B laziness anxious threats exams perfectionists guilt A C A E",
        "N Y NG N NG Y F D H B G B D C",
    ),
    (20, 3): (
        102,
        "potatoes butter meat crystals cellophane tin refrigerator NG T F T F NG",
        "v ii iv vii iii vi C E B D tentacles protection colour",
        "A C B A B A C C B D B C B C",
    ),
    (20, 4): (
        137,
        "teacher charcoal skyscrapers flowers bones landscape rivers F T F T NG NG",
        "C A D F pumps dams float crops trees B E A C",
        "D G B C B D E B C A jackals diseases food foxes",
    ),
    (21, 1): (
        119,
        "mining education notes journals Venice canteen friends T NG F NG T T",
        "C B A G breath questionnaire wellbeing depression C A B D C",
        "B A C A H E I A G C Y NG N Y",
    ),
    (21, 2): (
        121,
        "rats visual half temperature vivid T F NG F T F NG NG",
        "E G C D B A B D prosperity whistles bodies ancestors jewellery/jewelry",
        "B A C F G I C A D N NG N Y B",
    ),
    (21, 3): (
        123,
        "dust blood coat horns habitat routes streams F F T NG T NG",
        "NG F NG T F lanes boarding wheelchairs fuel flood smartcards gates queues",
        "A A D A E F D B N NG NG Y Y N",
    ),
    (21, 4): (
        125,
        "T F T NG NG F T cow_dung fermentation_(process) pipes time money price",
        "I J H B E F N NG Y N C D D",
        "G J I C A E N NG NG Y B C D A",
    ),
}


def expand(v):
    v = v.replace("_", " ")
    if "/" in v:
        return "|".join(z.strip() for z in v.split("/"))
    if "(" in v:
        return re.sub(r"\([^)]+\)", "", v).strip() + "|" + v.replace("(", "").replace(")", "")
    return v


def key(book, test):
    page, *rows = KEYS[book, test]
    assert [len(row.split()) for row in rows] == [13, 13, 14], (book, test, rows)
    return page, [expand(z) for row in rows for z in row.split()]


def ocr_read(raw):
    candidates = {}
    lines = [z for z in raw if 0.25 < z["y"] < 0.73]
    for i, line in enumerate(lines):
        t = line["text"]
        if re.search(r"(?:Reading Passage|Questions|If you score)", t, re.IGNORECASE):
            continue
        if re.fullmatch(r"\d{1,2}", t):
            neighbor = next(
                (x for x in lines if 0 < x["x"] - line["x"] < 0.16 and abs(x["y"] - line["y"]) < 0.006), None
            )
            if neighbor:
                t += " " + neighbor["text"]
        for n, val in re.findall(r"(?<!\S)(\d{1,2})\.?\s+([^\d]*?)(?=\s+\d{1,2}\.?\s|$)", t):
            v = val.strip().replace("Cc", "C").replace("=F", "F")
            if v:
                candidates[int(n)] = expand(
                    {"TRUE": "T", "FALSE": "F", "YES": "Y", "NO": "N", "NOT GIVEN": "NG"}.get(v, v)
                )
    return candidates


def scan_key(source, test, show=False):
    from scanlines import engines, page_rows

    if source.digest != DIGEST[source.book]:
        raise ValueError(f"Unsupported PDF edition C{source.book}. Check source before applying corrections.")
    page, checked = key(source.book, test)
    streams = []
    for engine in engines(source.engine):
        try:
            data = page_rows(source.ocr, source.book, page, engine)
        except (FileNotFoundError, json.JSONDecodeError):
            continue
        streams.append(ocr_read(data))
    if source.tessdata:
        from keyrows import read_rows

        streams.insert(0, read_rows(source, test))
    # Trust a recognition only when it agrees with the independently
    # transcribed key for this exact PDF. Report each manual override.
    matches = {}
    for i, expected in enumerate(checked, 1):
        for stream in streams:
            if stream.get(i) == expected:
                matches[i] = stream[i]
                break
    overrides = [str(i) for i in range(1, 41) if i not in matches]
    if show:
        stage = "row/page" if source.tessdata else "page"
        suffix = "; reviewed corrections at Q" + ", Q".join(overrides) if overrides else ""
        print(f"C{source.book}-T{test} p.{page} {stage} OCR matches {len(matches)}/40{suffix}")
    if not matches or (source.tessdata and len(matches) < 34):
        raise ValueError(f"OCR does not match expected key page, C{source.book}-T{test}")
    return [matches.get(i, v) for i, v in enumerate(checked, 1)], page
