"""Reviewed OCR boundaries and scan corrections for Cambridge 19."""

from extract import (
    YES,
    bgap,
    bullet,
    end,
    foot,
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
    title,
)


def test1(s):
    r = scan(s, 1)
    r.part(
        s(15, 4, 4),
        15,
        18,
        [
            s(15, 5, 10),
            s(15, 11, 18).replace("(horizontals), While", "(horizontals). While"),
            s(15, 19, 30).replace("through a...", "through a ..."),
            s(15, 31, 34),
            s(16, 1, 5),
            s(16, 6, 10).replace("with, They", "with. They"),
            s(16, 11, 16),
            s(16, 17, 21),
            s(16, 22, 25),
            s(16, 26, 30).replace("Gongalo", "Gonçalo"),
            s(16, 31, 33),
        ],
    )
    r.group("tfng", 7, 17, prompts=sp(s, 17, 7, 16, 1, 7, {"~The": "The", "_ It": "It"}))
    bgap(
        r,
        "note",
        13,
        18,
        [
            title(s(18, 5, 5)),
            bullet(s(18, 6, 7)[2:].replace("8 used", "{{8}} used")),
            bullet(s(18, 8, 8)[2:] + " amount of {{9}} it created."),
            bullet(s(18, 10, 10)[2:] + " the {{10}} they do."),
            bullet("All rackets used to have natural strings made from the {{11}} of animals."),
            bullet("Pete Sampras had metal {{12}} put into the frames of his rackets."),
            bullet("Gonçalo Oliveira changed the {{13}} on his racket handles."),
        ],
    )
    r.part(
        s(19, 4, 4),
        19,
        23,
        [
            sub(s(19, 5, 6)),
            "A " + s(19, 7, 16),
            "B " + s(19, 17, 31).replace("¢ 1390", "c 1390").replace("caravels’", "caravels*"),
            "C " + s(19, 32, 36),
            "D " + s(20, 1, 9),
            "E " + s(20, 10, 22),
            "F " + s(20, 23, 31).replace("Ist century", "1st century"),
            "G " + s(20, 32, 40),
            foot(s(19, 37, 37)),
        ],
    )
    match_info(
        r,
        19,
        21,
        [s(21, 6, 6), s(21, 8, 8), s(21, 10, 10) + " " + s(21, 12, 12), *rows(s, 21, [13, 15, 17])],
        7,
        True,
    )
    multi(
        r,
        21,
        s(21, 22, 23),
        [
            s(21, 24, 24),
            s(21, 26, 26) + " " + s(21, 28, 28),
            s(21, 29, 29),
            s(21, 31, 31),
            s(21, 33, 33) + " " + s(21, 35, 35),
        ],
    )
    multi(r, 22, s(22, 4, 5), [v.replace("/liad", "Iliad") for v in rows(s, 22, [7, (9, 10), 12, 14, 16])])
    bgap(
        r,
        "summary",
        26,
        23,
        [
            title(s(23, 5, 5)),
            s(23, 6, 8).replace("24 wc", "{{24}}")
            + " resulted in calls for {{25}} for the pirates responsible. Nevertheless, piracy continued, with some pirates demanding a {{26}} for the return "
            + s(23, 11, 11),
        ],
    )
    r.part(
        s(24, 4, 4),
        24,
        28,
        [
            sub(s(24, 5, 6)),
            *s.paras(24, [(7, 12), (13, 17), (18, 24), (25, 31)]),
            join([s(24, 32, 37), s(25, 1, 9)]),
            s(25, 10, 19),
            s(25, 20, 28),
            s(25, 29, 37),
        ],
    )
    mcq(
        r,
        30,
        26,
        options(s, 26, [4, 13, 22, 31]),
        [rows(s, 26, seq) for seq in ([5, 7, 9, 11], [14, 16, 18, 20], [23, 25, 27, 29], [32, 34, 35, 36])],
    )
    summary_list(
        r,
        36,
        27,
        [
            title(s(27, 4, 4)),
            s(27, 5, 11).replace("31 a...", "{{31}}").replace("32 ..", "{{32}}")
            + " {{33}} is involved in these stages. Recent research has provided {{34}} for Spinoza’s theory and it would appear that people accept "
            + s(27, 14, 14)
            + " {{35}}, and do not label the information as true or false until later. "
            + s(27, 16, 17).replace("36 in", "{{36}} in"),
        ],
        [
            "constant conflict",
            "additional evidence",
            "different locations",
            "experimental subjects",
            "short period",
            "extreme distrust",
            "frequent exposure",
            "mental operation",
            "dubious reason",
            "different ideas",
        ],
        "phrases",
    )
    r.group(
        "ynng",
        40,
        28,
        prompts=[
            s(28, 7, 7) + " " + s(28, 9, 9),
            s(28, 11, 12),
            s(28, 13, 13) + " " + s(28, 15, 15),
            s(28, 17, 17),
        ],
    )
    return r


def test2(s):
    r = scan(s, 2)
    r.part(
        s(39, 4, 4),
        39,
        42,
        [
            *s.paras(39, [(5, 10), (11, 19), (20, 26), (27, 34)]),
            *s.paras(40, [(1, 6), (7, 14), (15, 20), (21, 31), (32, 40)]),
            foot(s(39, 35, 35)),
        ],
    )
    bgap(
        r,
        "note",
        7,
        41,
        [
            title(s(41, 5, 5)),
            sub(s(41, 6, 6)),
            bullet(s(41, 7, 7)[4:]),
            bullet("In Watt and Boulton’s steam engine, the movement of the {{1}} was linked to a gear system."),
            bullet("A greater supply of {{2}} was required to power steam engines."),
            sub(s(41, 11, 11)),
            bullet(s(41, 12, 12)[2:] + " {{3}}."),
            bullet("Not as much {{4}} was needed to produce cloth once the " + s(41, 15, 15)),
            sub("Iron industry"),
            bullet(s(41, 17, 17)[2:] + " {{5}}."),
            bullet("Demand for iron increased with the growth of the {{6}}."),
            sub(s(41, 19, 19)),
            bullet(s(41, 20, 20)[2:]),
            bullet(s(41, 21, 21)[2:]),
            sub(s(41, 22, 22)),
            bullet(s(41, 23, 23)[4:]),
            bullet("The new cities were dirty, crowded and lacked sufficient {{7}}."),
        ],
    )
    r.group("tfng", 13, 42, prompts=sp(s, 42, 7, 17, 8, 13))
    r.part(
        s(43, 4, 4),
        43,
        46,
        [
            "A " + s(43, 5, 11),
            "B " + s(43, 12, 22),
            "C " + s(43, 23, 33),
            "D " + join([s(43, 34, 40), s(44, 1, 6)]),
            "E " + s(44, 7, 16),
            "F " + s(44, 17, 29),
        ],
    )
    match_info(r, 18, 45, rows(s, 45, [7, 9, 11, 13, 15]), 6, True)
    bgap(
        r,
        "sentence",
        22,
        45,
        [
            s(45, 21, 21) + " with the possible risk of {{19}}.",
            "Cortisol can cause tennis players to produce fewer good {{20}}.",
            s(45, 26, 26) + " of a positive feeling such as {{21}}.",
            "{{22}} is an example of a psychological technique which can reduce an " + s(45, 30, 30),
        ],
    )
    multi(r, 46, s(46, 4, 5), rows(s, 46, [6, 8, 9, 10, 11]))
    multi(r, 46, s(46, 15, 15), rows(s, 46, [16, 18, 19, 20, 21]))
    r.part(
        s(47, 4, 5).replace("vifted", "gifted"),
        47,
        50,
        [
            s(47, 6, 26),
            s(47, 27, 37).replace(".. .", "..."),
            join([s(47, 38, 39), s(47, 41, 48)]),
            s(47, 49, 58),
            s(47, 59, 64),
            join([s(47, 65, 73), s(48, 1, 5)]),
            *s.paras(48, [(6, 23), (24, 37), (38, 55), (56, 64)]),
        ],
    )
    summary_list(
        r,
        32,
        49,
        [
            title(s(49, 4, 4)),
            s(49, 6, 6).replace("27", "{{27}}")
            + " in the field of mathematics "
            + s(49, 7, 8)
            + " {{28}} for her as a child and in fact her performance was below average until she was {{29}} by a difficult puzzle that one of her siblings showed her.",
            s(49, 12, 12)
            + " herself to be {{30}} when things did not go smoothly. She said she got the greatest {{31}} from making ground-breaking discoveries "
            + s(49, 15, 16).replace("32", "{{32}}"),
        ],
        [
            "appeal",
            "determined",
            "intrigued",
            "single",
            "achievement",
            "devoted",
            "involved",
            "unique",
            "innovative",
            "satisfaction",
            "intent",
        ],
        "phrases",
    )
    r.group("ynng", 37, 50, prompts=sp(s, 50, 7, 13, 33, 37))
    mcq(
        r,
        40,
        50,
        options(s, 50, [17, 22, 27], {"Inthe": "In the"}),
        [options(s, 50, [18, 19, 20, 21]), options(s, 50, [23, 24, 25, 26]), rows(s, 50, [28, 30, 31, 32])],
    )
    return r


def test3(s):
    r = scan(s, 3)
    r.part(
        s(61, 4, 5),
        61,
        64,
        [
            *s.paras(61, [(6, 11), (12, 20), (21, 30), (31, 36)]),
            *s.paras(62, [(1, 7), (8, 11), (12, 16), (17, 22), (23, 28)]),
        ],
    )
    r.group("tfng", 7, 63, prompts=rows(s, 63, [(7, 8), (9, 10), 11, (12, 13), (14, 15), (16, 17), (18, 19)]))
    bgap(
        r,
        "note",
        13,
        64,
        [
            title(s(64, 5, 5)),
            s(64, 6, 7).replace("8 near", "{{8}} near"),
            bullet(s(64, 8, 8)[2:]),
            bullet("axes made out of {{9}}, dating from around 11,700 years ago"),
            bullet("{{10}} of an animal: evidence of what ancient islanders ate"),
            bullet(s(64, 11, 11)[2:]),
            s(64, 12, 12),
            "— {{11}} which resembled ones found on other islands.",
            s(64, 14, 14),
            bullet(s(64, 15, 15)[2:]),
            bullet("had {{12}} as well as items made out of metal"),
            bullet("probably took part in the production and sale of {{13}}."),
        ],
    )
    r.part(
        s(65, 4, 4),
        65,
        68,
        [
            "A " + s(65, 5, 11).replace("WWEN", "WWFN").replace("peat”", "peat*"),
            "B " + s(65, 12, 18),
            "C " + s(65, 19, 26),
            "D " + s(65, 27, 34).replace("CO»", "CO₂"),
            s(66, 1, 11).replace("CO2", "CO₂").replace("subsidence’”", "subsidence**"),
            s(66, 12, 20).replace("WWEN", "WWFN"),
            s(66, 21, 26).replace("G _", "G"),
            s(66, 27, 32),
            foot(s(65, 35, 35)),
            foot(s(66, 33, 33)),
        ],
    )
    match_info(r, 17, 67, rows(s, 67, [(6, 7), 9, 11, 13]), 8)
    bgap(
        r,
        "sentence",
        22,
        67,
        [
            "Peatlands which have been drained begin to release {{18}} instead of storing it.",
            "Once peatland areas have been cleared, {{19}} are more likely to occur.",
            s(67, 24, 24) + " {{20}} of the local environment.",
            "Water is drained out of peatlands through the {{21}} which are created by logging companies.",
            "Draining peatlands leads to {{22}}: a serious problem which can " + s(67, 31, 31),
        ],
    )
    match_people(
        r,
        26,
        68,
        [s(68, 5, 5) + " " + s(68, 7, 7), *rows(s, 68, [8, 10, 12])],
        rows(s, 68, [15, 17, 18, 19]),
        False,
        "expert",
        "experts",
    )
    r.part(
        s(69, 4, 4),
        69,
        73,
        [
            sub(s(69, 5, 6)),
            s(69, 7, 14),
            s(69, 15, 19),
            s(69, 20, 27).replace("Hitchhiker s", "Hitchhiker’s"),
            s(69, 28, 35).replace("speech,", "speech."),
            *s.paras(70, [(1, 7), (8, 14), (15, 20), (21, 26)]),
            s(70, 27, 34).replace("Latin, Though", "Latin. Though"),
        ],
    )
    mcq(
        r,
        30,
        71,
        options(s, 71, [4, (9, 10), 15, 20]),
        [options(s, 71, list(range(a, a + 4)), {"I|tis": "It is", "Itis": "It is"}) for a in (5, 11, 16, 21)],
    )
    r.group(
        "endings",
        34,
        72,
        end(6),
        rows(s, 72, [4, 6, 8, 10]),
        rows(s, 72, [12, 14, 15, 16, 17, 18]),
        control="match",
    )
    r.group(
        "ynng",
        40,
        73,
        YES.format(3).replace("claims", "views"),
        [*rows(s, 73, [(8, 9), 11, 13, 15]), s(73, 16, 16) + " " + s(73, 18, 18), s(73, 20, 21)],
    )
    return r


def test4(s):
    r = scan(s, 4)
    r.part(
        s(83, 4, 4),
        83,
        86,
        [
            *s.paras(83, [(5, 12), (13, 20), (21, 28), (29, 35)]),
            *s.paras(84, [(1, 5), (6, 11), (12, 20), (21, 25), (26, 31)]),
        ],
    )
    r.group("tfng", 6, 85, prompts=sp(s, 85, 7, 15, 1, 6))
    bgap(
        r,
        "note",
        13,
        86,
        [
            title(s(86, 5, 5)),
            sub(s(86, 6, 6)),
            bullet("lives in large {{7}}"),
            bullet("first appears at the start of {{8}}"),
            bullet(s(86, 9, 9)[2:]),
            sub(s(86, 10, 10)),
            bullet(s(86, 11, 11)[2:]),
            bullet("is considered to be more {{9}} than other species"),
            bullet("its caterpillars occupy a limited range of {{10}}"),
            sub(s(86, 13, 13)),
            bullet("is already able to reproduce twice a year in warm areas of {{11}}"),
            sub(s(86, 15, 15)),
            bullet("is found in {{12}} areas of England"),
            bullet("both climate change and the {{13}} of the caterpillar are possible reasons for decline"),
        ],
    )
    r.part(
        s(87, 4, 4),
        87,
        90,
        [
            sub(s(87, 5, 6)),
            s(87, 7, 15),
            s(87, 16, 26).replace("sea,”", "sea,’"),
            s(87, 27, 37),
            "D " + join([s(88, 1, 10), s(88, 12, 12)]) + "’",
            "E " + s(88, 13, 22),
            "F " + s(88, 23, 34),
        ],
    )
    match_info(r, 17, 89, [*rows(s, 89, [5, 8, 9]), s(89, 11, 11) + " " + s(89, 13, 13)], 6)
    match_people(
        r,
        23,
        89,
        [s(89, 19, 19), s(89, 21, 21) + " " + s(89, 23, 23), *rows(s, 89, [24, (27, 28), 29, 31])],
        rows(s, 89, [34, 36, 37, 38, 39]),
        True,
        "person or people",
    )
    bgap(
        r,
        "summary",
        26,
        90,
        [
            title(s(90, 5, 5)),
            s(90, 6, 7) + " without producing much {{24}}.",
            s(90, 9, 13).replace("25 uses", "{{25}}").replace("26 ......ccssusssceneeen", "{{26}}"),
        ],
    )
    r.part(
        s(91, 4, 4),
        91,
        94,
        [
            sub(s(91, 5, 5)),
            *s.paras(91, [(6, 10), (11, 17), (18, 24), (25, 31), (32, 37)]),
            s(92, 1, 8),
            s(92, 9, 15).replace("/Kung", "!Kung"),
            s(92, 16, 19),
            s(92, 20, 24),
            s(92, 25, 31).replace("| believe", "I believe"),
        ],
    )
    mcq(r, 30, 93, rows(s, 93, [5, 11, 16, 22]), [options(s, 93, list(range(a, a + 4))) for a in (6, 12, 18, 24)])
    bgap(
        r,
        "summary",
        35,
        94,
        [
            title(s(94, 5, 5)),
            s(94, 6, 6)
            + " to exhibit a high level of {{31}} in all areas of life. In these cultures, "
            + s(94, 8, 8)
            + " also employ strategies to prevent differences in {{32}} occurring: for "
            + s(94, 10, 10).replace("/Kung", "!Kung")
            + " at {{33}} "
            + s(94, 11, 12).replace("34...", "{{34}}")
            + " group, and women have a considerable amount of {{35}} in choices regarding work and marriage.",
        ],
    )
    r.group(
        "ynng", 40, 94, YES.format(3).replace("claims", "views"), sp(s, 94, 21, 28, 36, 40, {"/Kung": "!Kung"})
    )
    return r
