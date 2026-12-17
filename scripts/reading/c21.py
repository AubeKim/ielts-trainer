"""Reviewed OCR boundaries and scan corrections for Cambridge 21."""

import re

from extract import (
    YES,
    bgap,
    bullet,
    end,
    foot,
    gap,
    join,
    match_info,
    match_people,
    mcq,
    multi,
    options,
    rows,
    scan,
    sp,
    sub,
    summary_list,
    table,
    title,
)


def skip(s, p, *indices):
    """Read lines split by a detached question number."""
    return join(rows(s, p, indices))


def dot_gap(text):
    return re.sub(r"(\d{1,2}) \.{4,}", lambda m: gap(m[1]), text).replace("}} .", "}}.")


def test1(s):
    r = scan(s, 1)
    r.part(
        s(17, 6, 6),
        17,
        20,
        [
            sub(s(17, 7, 9)),
            *s.paras(17, [(10, 15), (16, 19), (20, 25), (26, 32)]),
            s(18, 2, 9),
            s(18, 10, 15),
            s(18, 16, 20).replace("Provengal", "Provençal").replace("Francois", "François"),
            *s.paras(18, [(21, 26), (27, 33), (34, 39)]),
            foot(s(17, 33, 33)),
            foot(s(17, 34, 34)),
            foot("*" + s(18, 40, 41)),
        ],
    )
    bgap(
        r,
        "note",
        7,
        19,
        [
            title(s(19, 5, 5)),
            sub(s(19, 6, 6)),
            bullet("their grandfather’s wealth came from {{1}} and transportation businesses"),
            bullet(s(19, 9, 9)[2:]),
            bullet("their {{2}} was designed to give them an interest in activities such as collecting art"),
            bullet(s(19, 12, 12)[2:]),
            bullet("they took lengthy {{3}} about the things they saw in art galleries"),
            sub(s(19, 15, 15)),
            bullet("their {{4}} showed they liked Old Master paintings, but they were expensive to buy"),
            bullet(s(19, 18, 18)[2:]),
            bullet(s(19, 19, 19)[2:] + " {{5}}"),
            sub(s(19, 20, 20)),
            bullet(s(19, 21, 21)[2:]),
            bullet("they worked in a {{6}} for soldiers in France"),
            sub(s(19, 23, 23)),
            bullet(s(19, 24, 24)[2:] + " countryside and did not have any {{7}} who were artists"),
        ],
    )
    r.group("tfng", 13, 20, prompts=sp(s, 20, 8, 18, 8, 13))
    r.part(
        s(21, 5, 5),
        21,
        25,
        [
            "A " + s(21, 6, 13),
            "B " + s(21, 14, 21).replace("“There", "‘There"),
            "C "
            + s(21, 22, 30)
            .replace("quieter, says", "quieter,’ says")
            .replace("cities, Antonio", "cities,’ Antonio"),
            "D " + s(21, 31, 40).replace("“", "‘").replace("world, he", "world,’ he"),
            "E " + s(22, 2, 6),
            s(22, 7, 14),
            "F " + s(22, 15, 19).replace("“", "‘"),
            s(22, 20, 23).replace("“", "‘").replace("important, she", "important,’ she"),
            "G " + s(22, 24, 36).replace("“", "‘"),
        ],
    )
    match_info(r, 17, 23, [*rows(s, 23, [6, 8, 10]), skip(s, 23, 12, 14)], 7, False, "section")
    bgap(
        r,
        "summary",
        21,
        24,
        [
            title(s(24, 6, 6)),
            s(24, 7, 7) + " {{18}}, which helps them relax and enables them to meditate.",
            s(24, 9, 9)
            + " all suffering from stress and related issues, were given a {{19}} to "
            + s(24, 11, 12)
            + " improved general {{20}}.",
            s(24, 14, 16) + " with {{21}}.",
        ],
    )
    match_people(
        r,
        26,
        25,
        [skip(s, 25, *z) for z in [(7, 9), (10, 12), (13, 15), (16,), (18, 20)]],
        rows(s, 25, [22, 24, 25, 26]),
    )
    r.part(
        s(26, 5, 6),
        26,
        29,
        [
            *s.paras(26, [(7, 12), (13, 19), (20, 24), (25, 31), (32, 38)]),
            *s.paras(27, [(2, 12), (13, 26), (27, 32)]),
        ],
    )
    mcq(
        r,
        30,
        28,
        [skip(s, 28, 5, 7), skip(s, 28, 12, 14), s(28, 20, 20), skip(s, 28, 25, 27)],
        [options(s, 28, list(range(a, a + 4))) for a in (8, 15, 21, 28)],
    )
    summary_list(
        r,
        36,
        29,
        [title(s(29, 5, 5)), dot_gap(s(29, 6, 9)), dot_gap(s(29, 10, 11)) + " on {{34}}.", dot_gap(s(29, 13, 14))],
        [
            "national governments",
            "agricultural developments",
            "less wealthy nations",
            "untrained workers",
            "small-scale cultivation",
            "outdated methods",
            "financial controls",
            "migrant workers",
            "powerful individuals and businesses",
        ],
    )
    r.group("ynng", 40, 29, YES.format(3).replace("claims", "views"), sp(s, 29, 26, 30, 37, 40))
    return r


def test2(s):
    r = scan(s, 2)
    r.part(
        s(39, 6, 6),
        39,
        42,
        [
            *s.paras(39, [(7, 13), (14, 17), (18, 25), (26, 34)]),
            *s.paras(40, [(2, 7), (8, 12), (13, 17), (18, 24), (25, 29), (30, 32)]),
        ],
    )
    bgap(
        r,
        "table",
        5,
        41,
        [
            title(s(41, 6, 6)),
            table(
                ["", s(41, 8, 8), s(41, 7, 7)],
                [
                    [
                        s(41, 10, 10),
                        "• humans experience REM sleep and non-REM sleep\n• in REM sleep, the eyes and muscles move",
                        "",
                    ],
                    ["{{1}}", "• " + s(41, 15, 17)[2:], s(41, 14, 14)],
                    [s(41, 20, 20), "• " + s(41, 19, 19)[2:] + " " + dot_gap(s(41, 22, 23)), skip(s, 41, 18, 21)],
                    [
                        skip(s, 41, 26, 29),
                        "• still have {{3}} their brain awake when they sleep\n• don’t experience REM sleep, as this could affect their sensitivity to {{4}}",
                        skip(s, 41, 24, 27) + " {{5}}",
                    ],
                ],
            ),
        ],
    )
    r.group("tfng", 13, 42, prompts=rows(s, 42, [8, 9, (10, 11), 12, 14, 16, 18, 20]))
    r.part(
        s(43, 4, 4),
        43,
        46,
        [
            sub(s(43, 5, 6)),
            s(43, 7, 18),
            s(43, 19, 30).replace("B_", "B").replace("palisade’*", "palisade*"),
            join([s(43, 31, 37).replace("C_", "C"), s(44, 2, 4)]),
            "D " + s(44, 5, 15),
            "E " + s(44, 16, 24),
            "F " + s(44, 25, 34),
            "G " + s(44, 35, 39),
            foot(s(43, 38, 38)),
        ],
    )
    match_info(r, 19, 45, sp(s, 45, 5, 11, 14, 19, {"amention": "a mention", "areference": "a reference"}), 7)
    multi(r, 45, s(45, 15, 16), options(s, 45, [17, 18, 19, (20, 21), 22]))
    bgap(
        r,
        "summary",
        26,
        46,
        [
            title(s(46, 6, 6)),
            "The Mapungubwe community’s {{22}} is indicated by the amount of "
            + s(46, 8, 9)
            + " finds include round ceramic objects, {{23}} and figures of various animals, as well as models of people with stretched {{24}}. "
            + "It is possible that these had a role in ceremonies to honour {{25}}. In addition, pieces of {{26}} made from a local metal have been found at the site.",
        ],
    )

    def ai(t):
        return re.sub(r"\bAl\b", "AI", t)

    r.part(
        s(47, 5, 5),
        47,
        51,
        [
            *s.paras(47, [(6, 14), (15, 27), (28, 36)]),
            ai(skip(s, 47, (37, 41), (43, 46))),
            s(47, 47, 57),
            ai(s(47, 58, 71)),
            join([s(47, 72, 78), s(48, 1, 8)]),
            ai(s(48, 9, 20)),
            *s.paras(48, [(21, 28), (29, 35), (37, 45), (46, 52), (53, 62)]),
        ],
    )
    mcq(
        r,
        29,
        49,
        options(s, 49, [4, 13, 22], {"Al solutionism": "AI solutionism"}),
        [[ai(z) for z in rows(s, 49, ls)] for ls in [[5, 7, 9, 11], [14, 16, 18, 20], [24, 26, 27, 28]]],
    )
    summary_list(
        r,
        35,
        50,
        [
            title(ai(s(50, 5, 5))),
            ai(s(50, 6, 8)).replace("30", "{{30}}."),
            ai(s(50, 9, 14))
            .replace("31...", "{{31}}")
            .replace("Needs 32 ..ensseusnenuenenn tO", "needs {{32}} to")
            .replace("‘But", "But")
            .replace("33 uss", "{{33}}"),
            ai(s(50, 15, 18)).replace("34 o.csnununnune ,", "{{34}},").replace("35 within", "{{35}} within"),
        ],
        [
            "reliability",
            "funding",
            "skills",
            "prejudices",
            "computers",
            "equality",
            "framework",
            "confidentiality",
            "approval",
        ],
    )
    r.group("ynng", 39, 51, prompts=[ai(v) for v in sp(s, 51, 8, 13, 36, 39)])
    mcq(r, 40, 51, options(s, 51, [17]), [[ai(z) for z in rows(s, 51, [18, 20, 21, 22])]])
    return r


def test3(s):
    r = scan(s, 3)
    r.part(
        s(61, 5, 5),
        61,
        64,
        [
            *s.paras(61, [(6, 10), (11, 17), (18, 24)]),
            s(61, 25, 31).replace("aimost", "almost"),
            s(61, 32, 35),
            s(62, 2, 7),
            s(62, 8, 13),
            s(62, 14, 22).replace("Kazakhstan‘s", "Kazakhstan’s"),
            s(62, 23, 33),
        ],
    )
    bgap(
        r,
        "note",
        7,
        63,
        [
            title(s(63, 6, 6)),
            sub(s(63, 7, 7)),
            bullet(s(63, 8, 8)[2:]),
            "— keep {{1}} out",
            "— lower the temperature of its {{2}} in summer",
            "— warm the air entering its lungs in winter",
            bullet("grows a thick {{3}} in winter, which it loses in spring"),
            sub(s(63, 13, 13)),
            bullet("poaching, especially for the {{4}} of male saiga"),
            bullet(s(63, 15, 15)[2:]),
            "— reduction in the size of the saiga’s {{5}}",
            "— loss of access to the {{6}} which they use for migration",
            bullet(s(63, 18, 18)[2:]),
            bullet("climate change, causing the disappearance of {{7}} which the saiga relied on"),
        ],
    )
    r.group(
        "tfng",
        13,
        64,
        prompts=[*rows(s, 64, [(8, 9), 10, 11]), skip(s, 64, 13, 15), skip(s, 64, 16, 18), skip(s, 64, 19, 21)],
    )
    r.part(
        s(65, 5, 6),
        65,
        68,
        [
            *s.paras(65, [(7, 12), (13, 15), (16, 21), (22, 27), (28, 31), (32, 36)]),
            s(66, 2, 5),
            s(66, 6, 12).replace("OR code", "QR code"),
            s(66, 13, 20).replace("phase |", "phase I"),
            s(66, 21, 27).replace("...Bus", "... Bus"),
        ],
    )
    r.group("tfng", 18, 67, prompts=[skip(s, 67, v, v + 2) for v in range(7, 20, 3)])
    bgap(
        r,
        "note",
        26,
        68,
        [
            title(s(68, 6, 6)),
            sub(s(68, 7, 7)),
            bullet("the buses use designated {{19}} to cut down on delays"),
            bullet("passengers pay fares before {{20}}"),
            bullet("passengers in {{21}} can use every part of the system"),
            sub(s(68, 11, 11)),
            bullet(s(68, 12, 12)[2:] + " {{22}} use"),
            bullet("insufficient number of vehicles are available due to the effects of a severe {{23}}"),
            bullet("passengers are unable to use {{24}} because some equipment is out of action"),
            bullet("tickets have to be checked manually at station {{25}}"),
            bullet("{{26}} frequently build up during rush hours"),
        ],
    )
    r.part(
        s(69, 5, 5),
        69,
        72,
        [
            *s.paras(69, [(6, 11), (12, 18), (19, 26), (27, 36)]),
            join([s(69, 37, 39), s(70, 2, 9)]),
            *s.paras(70, [(10, 17), (18, 22), (23, 32), (33, 36)]),
        ],
    )
    mcq(
        r,
        30,
        71,
        options(s, 71, [4, 13, 20, 30]),
        [rows(s, 71, ls) for ls in [[5, 7, 9, 11], [15, 17, 18, 19], [22, 24, 26, 28], [32, 34, 35, (36, 37)]]],
    )
    r.group(
        "endings",
        34,
        71,
        end(6),
        rows(s, 71, [41, 43, 45, 47]),
        options(s, 72, [(x, x + 1) for x in range(2, 13, 2)]),
        control="match",
    )
    r.group(
        "ynng",
        40,
        72,
        YES.format(3).replace("claims", "views"),
        [skip(s, 72, *z) for z in [(20, 22), (23,), (25, 27), (28,), (30, 32), (33, 35)]],
    )
    return r


def test4(s):
    r = scan(s, 4)
    r.part(
        s(82, 6, 7),
        82,
        85,
        [
            *s.paras(82, [(8, 11), (12, 17), (18, 28)]),
            s(82, 29, 36).replace("-—", "—"),
            s(83, 1, 4),
            s(83, 5, 9),
            s(83, 10, 16).replace("end - think", "end — think"),
            *s.paras(83, [(17, 22), (23, 27), (28, 31), (32, 35)]),
        ],
    )
    r.group("tfng", 7, 84, prompts=sp(s, 84, 8, 17, 1, 7))
    bgap(
        r,
        "flow",
        10,
        85,
        [
            title(s(85, 5, 5)),
            {
                "type": "flow",
                "steps": [
                    s(85, 6, 6) + " {{8}} into a digester",
                    "Leave the mixture until the {{9}} is completed",
                    s(85, 11, 11) + " use {{10}} to transport it to individual homes",
                    s(85, 14, 15),
                ],
            },
        ],
        2,
    )
    bgap(
        r,
        "note",
        13,
        85,
        [
            title(s(85, 20, 20)),
            sub(s(85, 21, 21)),
            bullet("no need for them to spend so much {{11}} collecting fuel"),
            bullet("they can focus on different tasks that bring in {{12}}"),
            bullet(s(85, 24, 24)[2:]),
            sub(s(85, 25, 25)),
            bullet("the {{13}} of the digesters is beyond the reach of most villages"),
        ],
    )
    r.part(
        s(86, 5, 6),
        86,
        89,
        [
            *s.paras(86, [(7, 15), (16, 22), (23, 27)]),
            s(86, 28, 34).replace("1 l-year", "11-year"),
            s(87, 2, 7),
            s(87, 8, 13),
            s(87, 14, 20).replace("“", "‘").replace("needs, says", "needs,’ says"),
            s(87, 21, 27),
            s(87, 28, 35).replace("languages, explains", "languages,’ explains"),
            s(87, 36, 40).replace("“", "‘"),
            foot(s(86, 35, 35)),
        ],
    )
    summary_list(
        r,
        19,
        88,
        [
            title(s(88, 5, 5)),
            "The city of Delhi has a {{14}} and as you walk through its streets you "
            + s(88, 7, 7)
            + " in Delhi, while others are {{15}}. Whether they have come from a {{16}} or have travelled from the other side of India, they have all come in search of things such as improved {{17}}.",
            s(88, 11, 12).replace("lanthi", "Ianthi")
            + " The {{18}} of the research is to discover why multilingual Indian schoolchildren do not experience {{19}} to those that multilingual "
            + s(88, 15, 15),
        ],
        [
            "basic outlook",
            "employment opportunities",
            "wealthy visitors",
            "distant country",
            "primary objective",
            "similar advantages",
            "thriving economy",
            "nearby district",
            "dense population",
            "new immigrants",
        ],
    )
    r.group("ynng", 23, 88, prompts=sp(s, 88, 26, 32, 20, 23))
    mcq(
        r,
        26,
        89,
        options(s, 89, [(5, 6), 15, 22]),
        [
            rows(s, 89, [7, 9, 11, 13]),
            rows(s, 89, [16, 18, 19, (20, 21)]),
            [skip(s, 89, 23, 25), *rows(s, 89, [(26, 27), (28, 29), (30, 31)])],
        ],
    )
    r.part(
        s(90, 5, 6),
        90,
        94,
        [
            sub(s(90, 7, 7)),
            *s.paras(90, [(8, 12), (13, 21), (22, 26), (27, 35)]),
            s(91, 2, 13).replace("trick - and", "trick — and").replace("—is palpable", "— is palpable"),
            *s.paras(91, [(14, 26), (27, 33), (34, 41)]),
            foot(s(90, 36, 36)),
            foot(s(90, 37, 37)),
        ],
    )
    # "markets" wraps to the left margin from F on the scan.
    summary_list(
        r,
        32,
        92,
        [
            title(s(92, 5, 5)),
            s(92, 6, 6) + " {{27}} for which he had to overcome {{28}}.",
            s(92, 8, 8).replace("29 wesc", "{{29}}")
            + " Some {{30}} that had been intended for {{31}} were "
            + s(92, 10, 10)
            + " He even travelled to places where people might still have the {{32}}, "
            + s(92, 12, 12),
        ],
        [
            "educational use",
            "rare materials",
            "inferior makes",
            "product exchange",
            "necessary skills",
            "international markets",
            "challenging task",
            "memorable object",
            "internet purchase",
            "numerous problems",
        ],
    )
    r.group("ynng", 36, 93, prompts=[skip(s, 93, 7, 9), s(93, 10, 10), skip(s, 93, 12, 14), s(93, 15, 15)])
    mcq(r, 40, 94, rows(s, 94, [5, 11, 17, 23]), [options(s, 94, list(range(x, x + 4))) for x in [7, 13, 19, 25]])
    return r
