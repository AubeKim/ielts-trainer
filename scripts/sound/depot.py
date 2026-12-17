"""Generate the original Part 2 plan at twice display resolution, without network fonts."""

import base64
import io
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def font(size, bold=False):
    for base in [
        Path(os.environ.get("FONT_DIR", ".")),
        Path("/System/Library/Fonts/Supplemental"),
        Path("/usr/share/fonts/truetype/liberation2"),
        Path("C:/Windows/Fonts"),
    ]:
        for filename in (
            ["Arial Bold.ttf", "LiberationSans-Bold.ttf", "arialbd.ttf"]
            if bold
            else ["Arial.ttf", "LiberationSans-Regular.ttf", "arial.ttf"]
        ):
            path = base / filename
            if path.exists():
                return ImageFont.truetype(str(path), size)
    return ImageFont.load_default(size=size)


def chart():
    w, h, scale = 650, 367, 4
    im = Image.new("RGB", (w * scale, h * scale), "white")
    canvas = ImageDraw.Draw(im)
    dark = "#20242b"
    subtle = "#525b65"
    water = "#f0f3f5"
    fill = "#f4f4f4"

    def pt(*args):
        return tuple(round(a * scale) for a in args)

    def edge(*path, colour=dark, thick=2):
        canvas.line(pt(*path), fill=colour, width=round(thick * scale))

    def text(x, y, label, size=17, bold=False, colour=dark):
        canvas.text(pt(x, y), label, fill=colour, font=font(round(size * scale), bold), anchor="mm")

    def room(left, top, right, bot, code, wall):
        canvas.rectangle(pt(left, top, right, bot), fill=fill, outline=dark, width=2 * scale)
        x = (left + right) / 2
        y = (top + bot) / 2
        if wall in ("n", "s"):
            d = top if wall == "n" else bot
            gap = {"A": 154, "F": 141, "C": 496, "H": 509}.get(code, x)
            canvas.rectangle(pt(gap - 12, d - 2, gap + 12, d + 2), fill="white")
        else:
            d = left if wall == "w" else right
            canvas.rectangle(pt(d - 2, y - 14, d + 2, y + 14), fill="white")
        text(x, y, code, 22 if len(code) == 1 else 17, len(code) == 1)

    # The yard is open. Gaps in the grey blocks show the entrances.
    canvas.rectangle(pt(16, 3, 571, 42), fill=water)
    for yy in (5, 40):
        edge(16, yy, 571, yy, colour=subtle, thick=1)
    text(310, 23, "River", 16)
    for x in (100, 450):
        for y in (18, 26):
            for i in range(3):
                x0 = x + 15 * i
                edge(
                    x0,
                    y + 1,
                    x0 + 4,
                    y - 1,
                    x0 + 8,
                    y + 1,
                    x0 + 12,
                    y + 1,
                    x0 + 15,
                    y + 1,
                    colour="#6f747b",
                    thick=1,
                )
    text(610, 13, "N", 15, True)
    edge(610, 23, 610, 47, thick=1.6)
    canvas.polygon([pt(604, 34), pt(610, 21), pt(616, 34), pt(610, 32)], fill=dark)
    edge(23, 54, 23, 310, 271, 310)
    edge(627, 54, 627, 310, 379, 310)
    for i, k in enumerate("ABC"):
        room(23 + i * 201, 54, 225 + i * 201, 118, k, "s")
    room(23, 117, 111, 240, "D", "e")
    room(539, 117, 627, 240, "E", "w")
    room(23, 239, 174, 310, "F", "n")
    room(173, 239, 271, 310, "Office", "n")
    room(379, 239, 477, 310, "G", "n")
    room(476, 239, 627, 310, "H", "n")
    for radius in (43, 39):
        canvas.ellipse(
            pt(325 - radius, 178 - radius, 325 + radius, 178 + radius),
            fill=fill,
            outline=subtle,
            width=round(1.3 * scale),
        )
    edge(294, 163, 356, 163, colour=subtle, thick=1)
    edge(294, 193, 356, 193, colour=subtle, thick=1)
    text(325, 178, "Turntable", 14)
    edge(325, 334, 325, 305, thick=2)
    canvas.polygon([pt(319, 309), pt(325, 298), pt(331, 309)], fill=dark)
    text(325, 349, "Main gate", 17, True)
    buf = io.BytesIO()
    im.resize((w * 2, h * 2), Image.Resampling.LANCZOS).convert("L").save(
        buf, format="PNG", optimize=True
    )
    return buf.getvalue()


def block():
    return dict(
        type="image",
        src="data:image/png;base64," + base64.b64encode(chart()).decode("ascii"),
        alt="Depot plan. Enter at the south through the main gate. From west to east the riverside rooms are A, B and C. D and E are to the west and east of the turntable. F, the office, the main gate, G and H run along the southern edge from west to east.",
        width=650,
    )


if __name__ == "__main__":
    import sys

    Path(sys.argv[1]).write_bytes(chart())
