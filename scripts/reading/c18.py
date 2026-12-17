"""Reviewed OCR boundaries and scan corrections for Cambridge 18."""

import re

from extract import (
    YES,
    bgap,
    bullet,
    foot,
    gap,
    headings,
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
    unlabel,
)


def test1(s):
    r = scan(s, 1)
    r.part(
        s(18, 4, 4),
        18,
        21,
        [
            sub(s(18, 5, 6)),
            s(18, 7, 13),
            s(18, 14, 25),
            join([s(18, 26), s(19, 1, 4)]),
            s(19, 5, 11).replace("“You", "‘You"),
            s(19, 12, 17),
            s(19, 18),
        ],
    )
    bgap(
        r,
        "sentence",
        3,
        20,
        [
            title(s(20, 6, 6)),
            s(20, 7, 7) + " {{1}} and herbs.",
            s(20, 8, 8)[2:] + " {{2}} in " + s(20, 9, 9),
            s(20, 10, 10)[3:] + " the city’s {{3}} overall.",
        ],
        2,
        True,
    )
    bgap(
        r,
        "table",
        7,
        20,
        [
            title(s(20, 17, 17)),
            table(
                ["", "Growth", "Selection", "Sale"],
                [
                    [
                        "Intensive farming",
                        "• wide range of {{4}} used\n• techniques pollute air",
                        "• quality not good\n• varieties of fruit and vegetables chosen that can survive long {{5}}",
                        "• {{6}} receive very little of overall income",
                    ],
                    [
                        "Aeroponic urban farming",
                        "• no soil used\n• nutrients added to water, which is recycled",
                        "• produce chosen because of its {{7}}",
                        "",
                    ],
                ],
            ),
        ],
    )
    r.group("tfng", 13, 21, prompts=sp(s, 21, 7, None, 8, 13))
    r.part(
        s(22, 4, 4),
        22,
        26,
        [
            sub(s(22, 5, 6)),
            "A " + s(22, 7, 14),
            "B " + s(22, 15, 24).replace("stand”", "stand*"),
            "C " + s(22, 25, 34),
            "D " + s(23, 1, 7),
            "E " + s(23, 8, 14),
            "F " + s(23, 15, 20),
            "G " + s(23, 21),
            foot(s(22, 35)),
        ],
    )
    match_info(
        r, 18, 24, sp(s, 24, 6, 10, 14, 18, {"44 bad": "14 bad", "analternative": "an alternative"}), 7, True
    )
    match_people(
        r,
        21,
        25,
        sp(s, 25, 6, 8, 19, 21, {"toremove": "to remove", "tocreate": "to create"}),
        ["a TSI Cut", "a Salvage Cut", "a Shelterwood Cut"],
        True,
        "timber cut",
        "timber cuts",
        "purpose",
    )
    bgap(
        r,
        "sentence",
        26,
        26,
        [
            re.sub(r"[.…]{3,}", gap(i), x).replace("}} .", "}}.").replace("}} ,", "}},")
            for i, x in enumerate(sp(s, 26, 5, None, 22, 26, {"The..........+": "The ............"}), 22)
        ],
    )
    r.part(
        s(27, 4, 4),
        27,
        30,
        [
            sub(s(27, 5, 6)),
            s(27, 7, 11),
            s(27, 12, 19),
            s(27, 20, 28).replace("B_ ", "B "),
            s(27, 29, 33),
            join([s(27, 34), s(28, 1, 9)]),
            "D " + s(28, 10, 17),
            "E " + s(28, 18, 24),
            "F " + s(28, 25, 35),
            s(28, 36).replace("‘|", "‘I"),
        ],
    )
    match_info(
        r,
        31,
        29,
        sp(
            s,
            29,
            5,
            10,
            27,
            31,
            {"areference": "a reference", "acomparison": "a comparison", " . transportation": " transportation"},
        ),
        6,
        False,
        "section",
    )
    bgap(
        r,
        "summary",
        35,
        29,
        [
            title(s(29, 15, 15)),
            "The committee gives advice on how the {{32}} of space can be "
            + s(29, 17, 17)
            + " unused {{33}} or pressurised material that could cause {{34}} should be removed.",
            s(29, 20, 21) + " {{35}} are unlikely to prioritise removing their satellites from space.",
        ],
    )
    match_people(
        r, 40, 30, sp(s, 30, 6, 10, 36, 40, {"Arecommendation": "A recommendation"}), rows(s, 30, [12, 14, 15, 16])
    )
    return r


def ai(v):
    return re.sub(r"\bAl\b", "AI", v).replace("Powertul", "Powerful")


def test2(s):
    r = scan(s, 2)
    r.part(
        s(41, 4, 4),
        41,
        44,
        [
            *s.paras(41, [(5, 8), (9, 13), (14, 19), (20, 26), (27, 33)]),
            s(42, 1, 7),
            s(42, 8, 14).replace("Celtic”", "Celtic**"),
            s(42, 15, 22),
            s(42, 23, 26),
            s(42, 27, 33),
            s(42, 34, 36),
            foot(s(41, 34)),
            foot(s(42, 37)),
        ],
    )
    bgap(
        r,
        "note",
        8,
        43,
        [
            title(s(43, 5, 5)),
            sub(s(43, 6, 6)),
            s(43, 7, 7),
            bullet("the ditch and henge were dug, possibly using tools made from {{1}}"),
            bullet("{{2}} may have been arranged in deep pits inside the circle"),
            s(43, 10, 10),
            bullet(s(43, 11, 11)[2:]),
            bullet(s(43, 12, 12)[2:]),
            s(43, 13, 13),
            "○ builders used {{3}} to make sledges and rollers",
            "○ {{4}} pulled them on giant baskets",
            s(43, 17, 17),
            "○ they were brought from Wales by {{5}}",
            s(43, 19, 19),
            bullet(s(43, 20, 20)[2:]),
            sub(s(43, 21, 21)),
            bullet("a theory arose in the 17th century that its builders were Celtic {{6}}"),
            sub(s(43, 23, 23)),
            bullet("many experts agree it has been used as a {{7}} site"),
            bullet("in the 1960s, it was suggested that it worked as a kind of {{8}}"),
        ],
        2,
    )
    r.group("tfng", 13, 44, prompts=sp(s, 44, 7, None, 9, 13, {"41 John": "11 John"}))
    r.part(
        s(45, 4, 4),
        45,
        49,
        [
            sub(ai(s(45, 5, 7))),
            *map(ai, s.paras(45, [(8, 15), (16, 21), (22, 30), (31, None)])),
            *map(ai, s.paras(46, [(1, 5), (6, 13), (14, 19), (20, 23), (24, 30), (31, 34), (35, None)])),
        ],
    )
    cs = []
    for i in [6, 12, 18, 24, 30]:
        cs.append(
            [
                ai(re.sub(r"^[A-D][\s_—]+", "", v))
                .replace("ltis ", "It is ")
                .replace("Itis ", "It is ")
                .replace("tocompare", "to compare")
                for v in rows(s, 47, range(i, i + 4))
            ]
        )
    cs.append(rows(s, 47, [36, 38, 39, 40]))
    mcq(r, 19, 47, list(map(ai, rows(s, 47, [4, 10, 16, 22, 28, 34]))), cs)
    r.group("ynng", 23, 48, prompts=sp(s, 48, 7, None, 20, 23))
    summary_list(
        r,
        26,
        49,
        [
            title(ai(s(49, 4, 4))),
            "AI currently has a limited role in the way {{24}} are allocated in the "
            + ai(s(49, 6, 7))
            + " example, in certain {{25}} not having their current level of {{26}}. It is therefore important that AI goals are appropriate so that "
            + s(49, 10, 10),
        ],
        [
            "medical practitioners",
            "specialised tasks",
            "available resources",
            "reduced illness",
            "professional authority",
            "technology experts",
        ],
        "phrases",
    )
    r.part(
        s(50, 4, 4),
        50,
        53,
        [
            sub(s(50, 5, 5)),
            s(50, 6, 10).replace("Chateau", "Château"),
            *s.paras(50, [(11, 16), (17, 21), (22, 29), (30, None)]),
            s(51, 1, 6),
            s(51, 7, 14),
            s(51, 15, 21).replace("Eugéne", "Eugène"),
            s(51, 22),
        ],
    )
    r.group("tfng", 33, 52, prompts=sp(s, 52, 7, None, 27, 33, {"Thecurrent": "The current"}))
    bgap(
        r,
        "summary",
        40,
        53,
        [
            title(s(53, 5, 5)),
            s(53, 6, 11).replace("34 oss", "{{34}}").replace("35...", "{{35}}"),
            "Leonardo da Vinci wasn’t only an architect. His expertise in {{36}} "
            + s(53, 13, 15).replace("37 ....", "{{37}}."),
            s(53, 16, 17).replace("38 times", "{{38}} times")
            + " death. {{39}} is one example of a city that was redesigned in the "
            + s(53, 19, 19)
            + " today’s world, where building {{40}} no longer seems to be the best approach.",
        ],
    )
    return r


def test3(s):
    r = scan(s, 3)
    r.part(
        s(63, 4, 4),
        63,
        66,
        [
            sub(s(63, 5, 6)),
            s(63, 7, 14),
            s(63, 15, 20),
            s(63, 21, 28),
            s(63, 29).replace("DA possible", "D A possible"),
            "E " + s(64, 1, 7),
            "F " + s(64, 8, 16).replace("Mannstrém", "Mannström").replace("arise in demand", "a rise in demand"),
            "G " + s(64, 17, 22),
            s(64, 23, 29).replace("across |", "across"),
            "H " + s(64, 30).replace("customers.”", "customers.’"),
        ],
    )
    match_info(r, 4, 65, [s(65, 5, 5) + " concrete", s(65, 8, 8), s(65, 9, 9), s(65, 10, 11)], 8, False, "section")
    bgap(
        r,
        "summary",
        8,
        65,
        [
            title(s(65, 16, 16)),
            s(65, 17, 17)
            + " encouraging {{5}} to use wood in modern construction projects. "
            + "Using wood, however, has its challenges. For example, as {{6}} in "
            + s(65, 20, 22).replace("énters", "enters")
            + " {{7}} of solid wood are glued together to create building blocks. These "
            + s(65, 24, 25)
            + " terms of the {{8}} with which they can be constructed and how much "
            + s(65, 27),
        ],
    )
    match_people(r, 13, 66, sp(s, 66, 6, 15, 9, 13), [s(66, 17, 17), "Markus Mannström", s(66, 20, 20), s(66, 21)])
    r.part(
        s(68, 1, 1),
        67,
        71,
        [
            sub(s(68, 2, 2)),
            s(68, 3, 11),
            "B " + s(68, 12, 17),
            "C " + s(68, 18, 30).replace("steam cars. .", "steam cars."),
            "D " + s(68, 31),
            "E " + s(69, 1, 5),
            "F " + s(69, 6, 14),
            "G " + s(69, 15),
        ],
    )
    hs = [
        re.sub("^[ivx]+[ _]+", "", v).replace("Apossible", "A possible")
        for v in rows(s, 67, [(9, 10), 11, (12, 13), 14, 15, (16, 17), 18, 19])
    ]
    r.group("headings", 20, 67, s(67, 5, 6), sp(s, 67, 20, None, 14, 20), headings(hs), control="match")
    mcq(
        r,
        23,
        70,
        options(s, 70, [4, 9, 14]),
        [options(s, 70, [5, 6, 7, 8]), options(s, 70, [10, 11, 12, 13]), rows(s, 70, [15, 17, 18, 19])],
    )
    bgap(
        r,
        "summary",
        26,
        71,
        [
            title(s(71, 5, 5)),
            s(71, 6, 9).replace("itS 24 nesses ,", "its {{24}},"),
            s(71, 10, 13).replace("25 wn csssssssssssssssssseee", "{{25}}")
            + " {{26}} emissions laws. Perhaps today’s technology and materials "
            + s(71, 15),
        ],
        1,
        True,
    )
    r.part(
        s(72, 4, 4),
        72,
        76,
        [
            *s.paras(72, [(5, 22), (23, 30), (31, 41), (42, 51), (52, 58), (59, 75)]),
            join([s(72, 76), s(73, 1, 13)]).replace("’ —and", "— and"),
            *s.paras(73, [(14, 22), (23, 32), (33, 45), (46, None)]),
        ],
    )
    fixes = {"howa ": "how a ", "howunsuitable": "how unsuitable", "avery": "a very", "itis ": "It is "}
    mcq(
        r,
        30,
        74,
        options(s, 74, [4, 9, 14, 19]),
        [options(s, 74, range(i, i + 4), fixes) for i in [5, 10, 15, 20]],
    )
    summary_list(
        r,
        35,
        75,
        [
            title(s(75, 4, 4)),
            s(75, 5, 5)
            + " there is very little indication that streaming leads to {{31}}. He points out that, in schools which use streaming, the most significant impact is on those students placed in the {{32}}, especially where a large proportion of them have {{33}}. Meanwhile, for the {{34}}, there "
            + s(75, 11, 11)
            + " have {{35}} of students in streamed groups.",
        ],
        [
            "wrong classes",
            "lower expectations",
            "average learners",
            "bottom sets",
            "brightest pupils",
            "disadvantaged backgrounds",
            "weaker students",
            "higher achievements",
            "positive impressions",
        ],
        "phrases",
    )
    r.group("ynng", 40, 76, YES.format(3).replace("claims", "views"), sp(s, 76, 7, None, 36, 40))
    return r


def test4(s):
    r = scan(s, 4)
    r.part(
        s(86, 4, 4),
        86,
        89,
        [s(86, 5, 17).replace("A _", "A"), s(86, 18, 26), s(86, 27), "D " + s(87, 1, 11), "E " + s(87, 12)],
    )
    match_info(
        r,
        5,
        88,
        [s(88, 6, 6), *options(s, 88, [8, 9]), s(88, 10, 10) + " initiatives", unlabel(s(88, 13, 13))],
        5,
        True,
    )
    bgap(
        r,
        "summary",
        9,
        88,
        [
            title(s(88, 18, 18)),
            s(88, 19, 22).replace("6 ccs", "{{6}}").replace("producing 7", "producing {{7}}."),
            s(88, 23, 23)
            + " recommends {{8}} as an activity to help people cope with mental "
            + s(88, 25, 25)
            + " prevent physical problems such as {{9}}.",
        ],
    )
    multi(r, 89, s(89, 4, 5), rows(s, 89, [6, 8, 9, 10, 11]))
    multi(r, 89, s(89, 15, 16), rows(s, 89, [17, 19, 20, 21, 22]))
    r.part(
        s(90, 4, 4),
        90,
        93,
        [
            *s.paras(90, [(5, 12), (13, 19), (20, 28), (29, 34)]),
            join([s(90, 35), s(91, 1, 4)]),
            s(91, 5, 10),
            s(91, 11, 16).replace("be-delivered", "be delivered"),
            s(91, 17, 21),
            s(91, 22, 27),
            s(91, 28),
        ],
    )
    mcq(
        r,
        16,
        92,
        options(s, 92, [4, 9, 14], {"Whatcan": "What can", "Inthe": "In the"}),
        [
            options(s, 92, [5, 6, 7, 8], {"howscientists": "how scientists"}),
            options(s, 92, [10, 11, 12, 13]),
            rows(s, 92, [15, 17, 18, 19]),
        ],
    )
    match_people(r, 22, 93, sp(s, 93, 6, 11, 17, 22), rows(s, 93, [13, 15, 16, 17, 18]), person="person or people")
    r.group("ynng", 26, 93, YES.format(2).replace("claims", "views"), sp(s, 93, 25, None, 23, 26))
    r.part(
        s(94, 4, 5),
        94,
        97,
        [
            sub(s(94, 6, 6)),
            sub(s(94, 7, 7)),
            s(94, 8, 13),
            s(94, 14, 25).replace("quite ;", "quite"),
            s(94, 26).replace("|", "I"),
            s(95, 1, 9).replace("paleoclimatology” ;", "paleoclimatology*,").replace("|", "I"),
            s(95, 10, 19).replace("|", "I"),
            s(95, 20, 27),
            s(95, 28, 33),
            s(95, 34, 40).replace("|", "I"),
            foot(s(95, 41)),
        ],
    )
    r.group("ynng", 30, 96, prompts=sp(s, 96, 7, 13, 27, 30))
    summary_list(
        r,
        36,
        96,
        [
            title(s(96, 17, 17)),
            s(96, 18, 19).replace("31 ..", "{{31}}")
            + " {{32}} were limited to atmospheric physics. However, at the time he "
            + s(96, 21, 21)
            + " {{33}}. Six years previously, there had been his {{34}} "
            + s(96, 23, 23)
            + " {{35}} of Greenland’s coast. With the publication of his textbook on thermodynamics, he had also come to the attention of a {{36}} of German scientists.",
        ],
        [
            "modest fame",
            "vast range",
            "record-breaking achievement",
            "research methods",
            "select group",
            "professional interests",
            "scientific debate",
            "hazardous exploration",
            "biographer’s perspective",
            "narrow investigation",
        ],
        "phrases",
    )
    mcq(
        r,
        40,
        97,
        options(s, 97, [4, 9, 14, 19]),
        [
            options(s, 97, [5, 6, 7, 8]),
            options(s, 97, [10, 11, 12, 13], {"Hewas": "He was", "B~ ": ""}),
            options(s, 97, [15, 16, 17, 18]),
            rows(s, 97, [20, 22, 23, 24]),
        ],
    )
    return r
