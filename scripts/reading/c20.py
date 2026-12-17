"""Reviewed page maps for the 183-page text-layer edition supplied by the user."""

import re

from extract import (
    Reading,
    bullet,
    choose_summary,
    complete,
    dotted,
    end,
    feat,
    foot,
    headings,
    info,
    join,
    section_names,
    sections,
    split_choices,
    split_numbered,
    sub,
    title,
)


def answer_page(s, p):
    t = s(p, 2)
    if p == 102:
        # Source prints 28 twice (Q27–33). Paragraph on p.97 identifies the first speaker.
        assert "28, A 28, C 29, B" in t
        t = t.replace("28, A 28, C 29, B", "27, A 28, C 29, B")
    ans = []
    for a, b, v in re.findall(r"(\d+)(?:-(\d+))?[,.:]?\s*(1980|[A-Za-z]+)", t):
        assert len(ans) + 1 == int(a), (a, b, v, ans)
        if b:
            assert len(v) == int(b) - int(a) + 1
            ans.extend(v)
        else:
            ans.append(v)
    assert len(ans) == 40, ans
    return ans


def notes(s, p, ranges):
    blocks = []
    for a, b in ranges:
        z = dotted(s(p, a, b))
        if z.startswith("•"):
            blocks.append(bullet(z[1:].strip()))
        else:
            blocks.append(sub(z))
    return blocks


def test1(s):
    r = Reading(s, 1, answer_page(s, 27), 27)
    # P1
    r.part(
        s(11, 6, 6),
        11,
        15,
        [
            sub(s(11, 7, 8)),
            s(11, 9, 13),
            s(11, 14, 18),
            s(11, 19).replace("Kakap6", "Kākāpō"),
            s(12, 1, 11).replace("kakap6", "kākāpō"),
            s(12, 12, 17),
            s(12, 18),
            s(13, 1, 9),
            s(13, 10, 17),
            s(13, 18, 21),
            s(13, 22),
        ],
    )
    r.group("tfng", 6, 14, prompts=split_numbered(s(14, 11), 1, 6))
    b = [title(s(15, 6, 6))] + notes(
        s,
        15,
        [
            (7, 7),
            (8, 8),
            (9, 9),
            (10, 10),
            (11, 11),
            (12, 12),
            (13, 14),
            (15, 15),
            (16, 16),
            (17, 18),
            (19, 19),
            (20, 21),
        ],
    )
    r.group("note", 13, 15, complete("notes", 1, True), blocks=b, word=1, number=True)
    # P2: The title is visibly truncated in this edition, so retain what is printed plus the subtitle.
    r.part(
        s(16, 5, 5),
        16,
        20,
        [
            sub(s(16, 6, 6)),
            s(16, 7, 16),
            s(16, 17, 24),
            join([s(16, 25), s(17, 1, 2)]),
            s(17, 3, 8),
            s(17, 9, 18),
            s(17, 19),
            s(18, 1, 10),
            s(18, 11, 21),
            foot(s(18, 22)),
        ],
    )
    r.group(
        "information",
        18,
        19,
        info(2, 7),
        split_numbered(s(19, 10, 20), 14, 18),
        sections(7),
        reuse=True,
        control="select",
    )
    r.group(
        "features",
        23,
        19,
        feat(3),
        split_numbered(s(19, 25), 19, 23),
        [s(20, i, i) for i in [3, 5, 7]],
        reuse=True,
        control="match",
    )
    r.group(
        "summary",
        26,
        20,
        complete(),
        blocks=[title(s(20, 11, 11)), dotted(s(20, 12)).replace("}} .", "}}.")],
        word=1,
    )
    # P3
    r.part(
        s(21, 5, 5),
        21,
        26,
        [
            s(21, 6, 10),
            s(21, 11, 18),
            s(21, 19, 21),
            s(21, 22, 27),
            join([s(21, 28), s(22, 1, 5)]),
            s(22, 6, 10),
            s(22, 11, 15),
            s(22, 16, 23),
            join([s(22, 24), s(23, 1, 2)]),
            s(23, 3, 10),
            s(23, 11, 21),
            s(23, 22),
        ],
    )
    ps, cs = split_choices(join([s(24, 4), s(25, 1, 1)]).replace("makethem", "make them"), 27, 30)
    r.group("choice", 30, 24, prompts=ps, mc=cs)
    r.group(
        "endings",
        35,
        25,
        end(7),
        split_numbered(s(25, 4, 10), 31, 35),
        [s(25, i, i) for i in range(12, 25, 2)],
        control="match",
    )
    r.group("ynng", 40, 26, prompts=split_numbered(s(26), 36, 40))
    return r


def test2(s):
    r = Reading(s, 2, answer_page(s, 63), 63)
    r.part(
        s(47, 6, 6),
        47,
        51,
        [
            s(47, 7, 14),
            s(47, 15, 23),
            join([s(47, 24), s(48, 1, 2)]),
            s(48, 3, 8),
            s(48, 9, 16),
            s(48, 17, 25),
            s(48, 26),
            s(49, 1, 4),
            s(49, 5, 11).replace("140,000. Amazonian", "140,000 Amazonian"),
            s(49, 12),
        ],
    )
    b = [title(s(50, 6, 6))] + notes(
        s,
        50,
        [
            (7, 7),
            (8, 9),
            (10, 10),
            (11, 12),
            (13, 15),
            (16, 17),
            (18, 18),
            (19, 20),
            (21, 22),
            (23, 23),
            (24, 26),
            (27, 30),
        ],
    )
    for item in b:
        item["text"] = re.sub(r"\}\}(?=[a-z])", "}} ", item["text"])
    r.group("note", 6, 50, complete("notes", 1, True), word=1, number=True, blocks=b)
    r.group("tfng", 13, 51, prompts=split_numbered(s(51, 10), 7, 13))
    r.part(
        s(52, 5, 5),
        52,
        56,
        [
            sub(s(52, 6, 7)),
            s(52, 8, 17),
            s(52, 18),
            s(53, 1, 13),
            s(53, 14, 29),
            join([s(53, 30), s(54, 1, 8)]),
            s(54, 9, 16),
            s(54, 17, 22),
        ],
    )
    r.group(
        "information",
        16,
        55,
        info(2, 6, True, "paragraph"),
        split_numbered(s(55, 8, 13), 14, 16),
        section_names(6, "Paragraph"),
        reuse=True,
        control="select",
    )
    r.group(
        "summary",
        22,
        [55] * 5 + [56],
        complete(),
        blocks=[
            title(s(55, 17, 17)),
            dotted(s(55, 18, 25)).replace("{{17}} Others", "{{17}}. Others") + ".",
            dotted(s(55, 26)),
            dotted(s(56, 1, 3)),
        ],
        word=1,
    )
    r.group(
        "multiple",
        24,
        56,
        prompt=s(56, 6, 7).removeprefix("23 - 24 "),
        opts=[s(56, i, i) for i in range(9, 18, 2)],
    )
    r.group(
        "multiple",
        26,
        56,
        prompt=s(56, 20, 21).removeprefix("25 - 26 "),
        opts=[s(56, i, i) for i in range(23, 32, 2)],
    )
    r.part(
        s(57, 5, 5),
        57,
        62,
        [
            s(57, 6, 12).replace("Ball- Strike", "Ball-Strike").replace("robe-umpire", "robo-umpire"),
            s(57, 13, 20),
            join([s(57, 21), s(58, 1, 2)]).replace("force-countless", "force – countless"),
            s(58, 3, 9),
            s(58, 10, 17),
            s(58, 18).replace("runs-a", "runs – a"),
            s(59, 1, 7).replace("changing-from", "changing – from"),
            s(59, 8, 15),
            s(59, 16, 20).replace("robe-umpires", "robo-umpires"),
            s(59, 21, 26),
            foot(s(59, 27)),
        ],
    )
    r.group("ynng", 32, 60, prompts=split_numbered(s(60, 10).replace("ABSmakes", "ABS makes"), 27, 32))
    r.group(
        "summary",
        37,
        61,
        choose_summary(8, "phrases"),
        opts=[s(61, i, i) for i in range(16, 31, 2)],
        blocks=[
            title(s(61, 4, 4)),
            dotted(s(61, 5, 9)).replace("}} .", "}}."),
            dotted(s(61, 10, 14)).replace("}} .", "}}."),
        ],
        control="match",
    )
    ps, cs = split_choices(s(62, 4).replace("fansneeds", "fans needs"), 38, 40)
    r.group("choice", 40, 62, prompts=ps, mc=cs)
    return r


def test3(s):
    r = Reading(s, 3, answer_page(s, 102), 102)
    r.part(
        s(86, 4, 4),
        86,
        90,
        [
            sub(s(86, 5, 5)),
            s(86, 6, 12).replace("value-if", "value – if"),
            s(86, 13, 17),
            s(86, 18).replace("gas-ammonia", "gas – ammonia").replace("Freon-through", "Freon – through"),
            s(87, 1, 7),
            s(87, 8, 12),
            s(87, 13, 18),
            s(87, 19),
            s(88, 1, 5),
            s(88, 6, 12),
            s(88, 13, 24),
            s(88, 25),
        ],
    )
    b = [
        title(s(89, 5, 5)),
        sub(s(89, 6, 6)),
        bullet(dotted(s(89, 7, 8)).replace("of{{", "of {{").replace("}} ,", "}},")),
        sub(s(89, 9, 9)),
        bullet(dotted(s(89, 10, 11)).lstrip("• ")),
        sub(s(89, 12, 12)),
        bullet(dotted(s(89, 13, 13)).lstrip("• ")),
        sub(s(89, 14, 14)),
        bullet(s(89, 15, 15).lstrip("• ")),
        dotted(s(89, 16, 16)),
        dotted(s(89, 17, 17)),
        sub(s(89, 18, 18)),
        bullet(dotted(s(89, 19, 19)).lstrip("• ") + "."),
        sub(s(89, 20, 20)),
        bullet(dotted(s(89, 21, 21)).lstrip("• ") + "."),
    ]
    r.group("note", 7, 89, complete("notes"), word=1, blocks=b)
    r.group("tfng", 13, 90, prompts=split_numbered(s(90, 11), 8, 13))
    r.part(
        s(91, 3, 3),
        91,
        95,
        [
            "A " + s(91, 6, 7),
            s(91, 8, 13),
            s(91, 14, 19),
            "B " + s(91, 22),
            "C " + s(92, 3, 9),
            "D " + s(92, 12, 21),
            s(92, 22, 25),
            "E " + join([s(92, 28), s(93, 1, 7)]),
            "F " + s(93, 10, 17),
        ],
    )
    r.group(
        "headings",
        19,
        [91, 91, 92, 92, 92, 93],
        s(93, 18, 19),
        section_names(6),
        headings([s(93, i, i) for i in range(21, 34, 2)]),
        control="match",
    )
    r.group("multiple", 21, 94, prompt=s(94, 4, 5), opts=[s(94, i, i) for i in range(7, 16, 2)])
    # Reflowed p.94 accidentally gives the prompt a label 'A.' and shifts all five options.
    # The instruction A-E and key BD correspond to the real 2nd and 4th options.
    r.group(
        "multiple",
        23,
        94,
        prompt=s(94, 20, 21),
        opts=[s(94, 23, 24), s(94, 26, 27), s(94, 29, 29), s(94, 31, 32), s(94, 34, 35)],
    )
    r.group(
        "sentence",
        26,
        95,
        complete("sentences"),
        blocks=[dotted(x) for x in split_numbered(s(95, 3), 24, 26)],
        word=1,
    )
    r.part(
        s(96, 5, 5),
        96,
        101,
        [
            sub(s(96, 6, 6) + "s"),
            s(96, 7, 13).replace("to colonies", "to colonise"),
            s(96, 14, 19),
            s(96, 20, 23),
            join([s(96, 24), s(97, 1, 6)]),
            s(97, 7, 13),
            s(97, 14, 21),
            join([s(97, 22), s(98, 1, 2)]),
            s(98, 3, 8),
            s(98, 9, 13),
            s(98, 14, 17),
            s(98, 18, 21).replace("future Science", "future. Science"),
            join([s(98, 22), s(99, 1, 2)]),
            foot(s(99, 3, 3)),
            foot(s(99, 4, 5)),
        ],
    )
    r.group(
        "features",
        33,
        99,
        feat(3, True, "expert", "experts"),
        split_numbered(s(99, 10), 27, 33),
        [s(100, i, i) for i in (4, 6, 8)],
        control="match",
        reuse=True,
    )
    r.group(
        "endings",
        36,
        100,
        end(4),
        split_numbered(s(100, 10, 12), 34, 36),
        [s(100, i, i) for i in (14, 16, 18, 20)],
        control="match",
    )
    ps, cs = split_choices(join([s(100, 23), s(101)]), 37, 40)
    r.group("choice", 40, [100, 101, 101, 101], prompts=ps, mc=cs)
    return r


def test4(s):
    r = Reading(s, 4, answer_page(s, 137), 137)
    r.part(
        s(122, 6, 6),
        122,
        125,
        [
            s(122, 7, 12),
            s(122, 13, 20),
            s(122, 21, 25),
            s(122, 26, 28),
            join([s(122, 29), s(123, 1, 3)]),
            s(123, 4, 9),
            s(123, 10, 12),
            s(123, 13, 18),
            s(123, 19, 25),
            s(123, 26, 30),
            s(123, 31),
            s(124, 1, 8),
            s(124, 9, 13),
        ],
    )
    b = [title(s(124, 17, 17))] + notes(
        s, 124, [(18, 18), (19, 19), (20, 21), (22, 22), (23, 24), (25, 26), (27, 28)]
    )
    b[2]["text"] = b[2]["text"].replace("}}which", "}} which")
    r.group("note", 7, 124, complete("notes"), word=1, blocks=b)
    r.group("tfng", 13, 125, prompts=split_numbered(s(125, 10), 8, 13))
    r.part(
        s(126, 5, 5),
        126,
        130,
        [
            s(126, 6, 13),
            s(126, 14, 25),
            join([s(126, 26), s(127, 1, 5)]).replace("Susanna Toi", "Susanna Tol"),
            s(127, 6, 19),
            s(127, 20, 34),
            join([s(127, 35), s(128)]),
        ],
    )
    r.group(
        "information",
        17,
        129,
        info(2, 6, False, "paragraph"),
        split_numbered(s(129, 12, 19), 14, 17),
        section_names(6, "Paragraph"),
        control="select",
    )
    b = [dotted(x) for x in split_numbered(s(129, 23), 18, 22)]
    r.group(
        "sentence", 22, 129, complete("sentences"), blocks=[z if z.endswith(".") else z + "." for z in b], word=1
    )
    r.group(
        "features",
        26,
        130,
        feat(5, False),
        split_numbered(s(130, 5, 12), 23, 26),
        [s(130, i, i).replace("Susanna Toi", "Susanna Tol") for i in range(15, 24, 2)],
        control="match",
    )
    r.part(
        s(131, 4, 4),
        131,
        136,
        [
            sub(s(131, 5, 6)),
            s(131, 7, 14),
            s(131, 15, 24),
            join([s(131, 25), s(132, 1, 7)]),
            s(132, 8, 20),
            s(132, 21),
            s(133, 1, 13),
            s(133, 14),
        ],
    )
    r.group(
        "information",
        31,
        134,
        info(3, 7, True, "paragraph"),
        split_numbered(s(134, 14, 27), 27, 31),
        section_names(7, "Paragraph"),
        reuse=True,
        control="select",
    )
    r.group(
        "features",
        36,
        134,
        feat(5, False),
        split_numbered(s(134, 31).removesuffix("36"), 32, 36),
        [s(135, i, i) for i in range(3, 12, 2)],
        control="match",
    )
    r.group(
        "summary",
        40,
        136,
        complete(),
        blocks=[
            title(s(136, 5, 5)),
            dotted(s(136, 6, 11)).replace("{{37}} In addition", "{{37}}. In addition"),
            dotted(s(136, 12)) + ".",
        ],
        word=1,
    )
    return r
