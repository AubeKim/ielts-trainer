"""Build and validate the original listening.json, using exact per-Part speech boundaries."""

import argparse
import json
import re
from pathlib import Path
from string import ascii_uppercase

from depot import block as map_block
from synthesise import PROFILES, id_for, sha, source


def options(*labels):
    return [dict(key=key, text=label) for key, label in zip(ascii_uppercase, labels, strict=False)]


def q(number, answer, prompt="", choices=None):
    section = 1 + (number - 1) // 10
    question = dict(
        id=f"ORIG-T1-L-S{section}-Q{number:02}",
        n=number,
        page=1,
        keyPage=1,
        answers=answer.split("|"),
    )
    if prompt:
        question["prompt"] = prompt
    if choices:
        question["options"] = options(*choices)
    return question


def p(n, title, *groups):
    return dict(n=n, title=title, pages=[1], groups=list(groups))


def make_parts():
    return [
        p(
            1,
            "A furniture repair course",
            dict(
                kind="form",
                control="text",
                maxWords=1,
                allowNumber=True,
                instructions="Complete the form below. Write ONE WORD AND/OR A NUMBER for each answer.",
                blocks=[
                    dict(type="title", text="Riverside Workshop"),
                    dict(type="subtitle", text="One-day furniture repair course"),
                    dict(
                        type="table",
                        rows=[
                            ["Name", "Helen {{1}}"],
                            ["Day of course", "{{2}}"],
                            ["Item to be repaired", "a {{3}}"],
                            ["Current course fee", "£{{4}} (including materials)"],
                            ["Location", "on the top floor of a former {{5}}"],
                        ],
                    ),
                ],
                questions=[
                    q(1, "Lennox"),
                    q(2, "Tuesday"),
                    q(3, "stool"),
                    q(4, "35|35.00|thirty-five|thirty five"),
                    q(5, "factory"),
                ],
            ),
            dict(
                kind="table",
                control="text",
                maxWords=1,
                instructions="Complete the table below. Write ONE WORD ONLY for each answer.",
                blocks=[
                    dict(type="title", text="On the day"),
                    dict(
                        type="table",
                        headers=["Stage", "Details"],
                        rows=[
                            [
                                "Arrival",
                                "Take several {{6}} of the furniture to help with reassembly.",
                            ],
                            ["Cleaning", "Learn how to remove the {{7}} from the surface."],
                            ["Protective clothing", "Bring your own {{8}}."],
                            ["Lunch break", "Eat in the {{9}} in good weather."],
                            [
                                "Taking furniture home",
                                "Local delivery by {{10}} is possible on Fridays.",
                            ],
                        ],
                    ),
                ],
                questions=[
                    q(6, "photos|photographs"),
                    q(7, "wax"),
                    q(8, "gloves"),
                    q(9, "garden"),
                    q(10, "van"),
                ],
            ),
        ),
        p(
            2,
            "An open weekend at the tram depot",
            dict(
                kind="choice",
                control="radio",
                instructions="Choose the correct letter, A, B or C.",
                questions=[
                    q(
                        11,
                        "B",
                        "Which event does the open weekend celebrate?",
                        [
                            "the completion of the depot building",
                            "the final trip of a city tram",
                            "the opening of the museum",
                        ],
                    ),
                    q(
                        12,
                        "C",
                        "Visitors with a museum booking can get",
                        [
                            "a reduction on a rail ticket.",
                            "free parking near the museum.",
                            "a free transfer from the station.",
                        ],
                    ),
                    q(
                        13,
                        "A",
                        "Why has the museum reduced the size of the groups attending talks?",
                        [
                            "to allow more people to ask questions",
                            "to make the hall more comfortable",
                            "to shorten queues outside the building",
                        ],
                    ),
                    q(
                        14,
                        "B",
                        "If volunteers cannot answer a visitor’s question, Ruth asks them to",
                        [
                            "refer the visitor to the office.",
                            "make a written record of the enquiry.",
                            "contact a member of staff by radio.",
                        ],
                    ),
                ],
            ),
            dict(
                kind="map",
                control="select",
                reusable=False,
                instructions="Label the plan below. Choose the correct letter, A–H, for each place.",
                blocks=[dict(type="title", text="The tram depot"), map_block()],
                options=options(*([""] * 8)),
                questions=[
                    q(15, "G", "Registration desk"),
                    q(16, "D", "Uniform collection"),
                    q(17, "A", "Lost property"),
                    q(18, "E", "Film screenings"),
                    q(19, "H", "Model railway"),
                    q(20, "B", "Staff rest area"),
                ],
            ),
        ),
        p(
            3,
            "A study of food waste in student accommodation",
            dict(
                kind="multiple",
                control="multiple",
                instructions="Choose TWO letters, A–E.",
                prompt="Which TWO reasons do Maya and James give for choosing their research topic?",
                options=options(
                    "A charity had asked them for help.",
                    "They doubted the accuracy of students’ estimates.",
                    "Their tutor had specified the subject.",
                    "They hoped to reduce their own spending.",
                    "The findings could guide decisions about university kitchens.",
                ),
                questions=[q(21, "B"), q(22, "E")],
            ),
            dict(
                kind="multiple",
                control="multiple",
                instructions="Choose TWO letters, A–E.",
                prompt="Which TWO changes did the students make as a result of the pilot study?",
                options=options(
                    "They asked participants to take photographs.",
                    "They shortened the period of observation.",
                    "They decided to collect information about drinks.",
                    "They accepted approximate amounts of waste.",
                    "They allowed more time for submitting each entry.",
                ),
                questions=[q(23, "D"), q(24, "E")],
            ),
            dict(
                kind="matching",
                control="match",
                reusable=False,
                instructions="What change do the students agree to make to each section of their report? Choose SIX answers from the box and write the correct letter, A–H, next to questions 25–30.",
                options=options(
                    "replace a statistic with a more recent one",
                    "simplify the way figures are displayed",
                    "withdraw a claim about cause and effect",
                    "remove some repeated material",
                    "explain the meaning of a term",
                    "give an example of a calculation",
                    "describe how participants were recruited",
                    "include a direct quotation",
                ),
                questions=[
                    q(25, "E", "Introduction"),
                    q(26, "G", "Methods"),
                    q(27, "B", "Results"),
                    q(28, "C", "Discussion"),
                    q(29, "H", "Recommendations"),
                    q(30, "D", "Conclusion"),
                ],
            ),
        ),
        p(
            4,
            "Reconstructing the route of a lost stream",
            dict(
                kind="note",
                control="text",
                maxWords=1,
                instructions="Complete the notes below. Write ONE WORD ONLY for each answer.",
                blocks=[
                    dict(type="title", text="Tracing the stream in Millbrook"),
                    dict(type="subtitle", text="Written records"),
                    dict(
                        type="bullet",
                        text="Water from the stream was used to make {{31}} for a local manufacturer.",
                    ),
                    dict(
                        type="bullet",
                        text="The addresses of people who complained about the {{32}} help to locate the stream.",
                    ),
                    dict(type="subtitle", text="Maps and plans"),
                    dict(
                        type="bullet",
                        text="The earliest detailed plans were produced for {{33}} companies.",
                    ),
                    dict(
                        type="bullet",
                        text="Symbols indicating {{34}} are useful even if the water itself is not shown.",
                    ),
                    dict(type="subtitle", text="Aerial photographs"),
                    dict(
                        type="bullet",
                        text="Comparing images taken at different times makes it possible to rule out {{35}}.",
                    ),
                ],
                questions=[
                    q(31, "leather"),
                    q(32, "smell"),
                    q(33, "insurance"),
                    q(34, "bridges"),
                    q(35, "shadows"),
                ],
            ),
            dict(
                kind="flow",
                control="text",
                maxWords=1,
                instructions="Complete the flow-chart below. Write ONE WORD ONLY for each answer.",
                blocks=[
                    dict(type="title", text="Practical exercise"),
                    dict(
                        type="flow",
                        steps=[
                            "Align the two maps using the {{36}} as a reference point.",
                            "Draw a possible route in {{37}} on a transparent sheet.",
                            "Use a model to check which way the {{38}} runs.",
                            "Identify details mentioned by several {{39}} during interviews.",
                            "Change the {{40}} of the line to indicate the level of certainty.",
                        ],
                    ),
                ],
                questions=[
                    q(36, "church"),
                    q(37, "pencil"),
                    q(38, "slope"),
                    q(39, "residents"),
                    q(40, "colour|color"),
                ],
            ),
        ),
    ]


def transcript(lines):
    turns = []
    for line in lines:
        if turns and turns[-1][0] == line.who:
            turns[-1][1] += " " + line.text
        else:
            turns.append([line.who, line.text])
    return "\n".join(f"{PROFILES[role][0].upper()}: {speech}" for role, speech in turns)


def assemble(opt):
    parts = make_parts()
    ids = set()
    for part in parts:
        n = part["n"]
        lines = list(source(n))
        part["transcript"] = transcript(lines)
        for group in part["groups"]:
            slots = [
                int(i) for i in re.findall(r"\{\{(\d+)\}\}", json.dumps(group.get("blocks", [])))
            ]
            if group["control"] == "text":
                assert slots == [q["n"] for q in group["questions"]], slots
            for question in group["questions"]:
                assert question["id"] not in ids
                ids.add(question["id"])
                variants = question["answers"]
                assert all(variants)
                if group["control"] == "text":
                    assert any(
                        re.search(r"\b" + re.escape(word) + r"\b", part["transcript"], re.I)
                        for word in variants
                    ), variants
                else:
                    option_keys = {
                        o["key"] for o in question.get("options", group.get("options", []))
                    }
                    assert set(variants) <= option_keys and option_keys, question
        numbers = [q["n"] for g in part["groups"] for q in g["questions"]]
        assert numbers == list(range(n * 10 - 9, n * 10 + 1)), numbers
        meta = opt.cache / f"part{n}.meta.json"
        audio = opt.output / f"p{n}.mp3"
        if opt.draft and not (audio.exists() and meta.exists()):
            continue
        data = json.loads(meta.read_text(encoding="utf8"))
        assert data["sha256"] == sha(audio), f"Wrong audio file for part {n}."
        cues = data["segments"]
        assert len(cues) == len(lines)
        part["cues"] = []
        prev = 0
        for line, cue in zip(lines, cues, strict=True):
            assert id_for(line) == cue["uid"] and line.text == cue["text"], cue
            assert prev <= cue["start"] < cue["end"] <= data["seconds"]
            prev = cue["end"]
            part["cues"].append({k: cue[k] for k in ("start", "end", "text")})
        print(f"Part {n}, {len(cues)} verified cues, {data['seconds']:.3f}s")
    assert len(ids) == 40
    out = opt.output / "listening.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(parts, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    tmp.replace(out)
    print(f"{out}: {len(ids)} verified question records.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument(
        "--draft", action="store_true", help="Only for development: omit cues with pending audio."
    )
    assemble(parser.parse_args())
