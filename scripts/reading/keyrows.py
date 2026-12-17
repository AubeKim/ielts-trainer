"""Re-read one answer per image crop, independently of the page OCR.

Horizontal ink profiles recover lines of single letters that Tesseract AUTO
sometimes groups into one vertical "word". All geometry is specific to the
checked PDF editions. No interpretation is used to infer missing answers.
"""

import re

import pymupdf as fitz
from keys import expand, key
from PIL import Image, ImageOps

# Last item printed in the left column. Most pages break after Q20.
BREAKS = {(19, 1): 21, (19, 2): 21, (21, 2): 21, (21, 4): 19}
# Question pairs with an additional IN EITHER ORDER heading.
PAIRS = {(18, 4): (10, 12), (19, 1): (20, 22), (19, 2): (23, 25), (21, 2): (20,)}
# top, middle, left answer text start, distance to right column, ink threshold, row gap
LAYOUT = {
    18: (0.25, 0.49, 0.126, 0.415, 165, 3),
    19: (0.24, 0.47, 0.110, 0.415, 135, 1),
    21: (0.265, 0.505, 0.138, 0.423, 135, 1),
}


def row_numbers(book, test):
    pairs = PAIRS.get((book, test), ())
    last = BREAKS.get((book, test), 20)
    # Each passage begins with a two-line heading.
    indexed = [None, None, *range(1, 14), None, None, *range(14, 27), None, None, *range(27, 41)]
    rows = []
    for n in indexed:
        if n in pairs:
            rows.append(None)
        rows.append(n)
    pos = rows.index(last) + 1
    return rows[:pos], rows[pos:]


def bands(mask, gap):
    spans = []
    for y in range(mask.height):
        if mask.crop((0, y, mask.width, y + 1)).histogram()[1] < 2:
            continue
        if spans and spans[-1][1] + gap >= y:
            spans[-1][1] = y
        else:
            spans.append([y, y])
    return [(a, z) for a, z in spans if z - a > 8]


def field_value(raw, roman):
    raw = raw.strip(" .,:;_–—-‘’“”")
    if roman:
        raw = re.sub("[l|]", "i", raw.lower())
    else:
        raw = {"Cc": "C", "|": "I", "c": "C", "€": "C"}.get(raw, raw)
    return expand({"TRUE": "T", "FALSE": "F", "YES": "Y", "NO": "N", "NOT GIVEN": "NG"}.get(raw, raw))


def read_rows(source, test):
    """Return possible readings. Caller checks each against a visual transcription."""
    import tesserocr as tess

    book = source.book
    page_num, _ = key(book, test)
    pix = source.pdf[page_num - 1].get_pixmap(matrix=fitz.Matrix(3.6, 3.6), colorspace=fitz.csGRAY)
    image = Image.frombytes("L", (pix.width, pix.height), pix.samples)
    top, border, start, spacing, threshold, max_gap = LAYOUT[book]
    lookup = [1] * threshold + [0] * (256 - threshold)
    result = {}
    with tess.PyTessBaseAPI(path=str(source.tessdata), lang="eng", psm=tess.PSM.SINGLE_LINE) as api:
        for i, numbers in enumerate(row_numbers(book, test)):
            x_answer = int((start + i * spacing) * image.width)
            x0 = int((border if i else 0.05) * image.width) if book == 18 else x_answer
            x1 = int((0.95 if i else border) * image.width)
            lane = image.crop((x0, int(top * image.height), x1, int(0.735 * image.height)))
            spans = bands(lane.point(lookup), max_gap)
            if len(spans) < len(numbers):
                raise ValueError(f"C{book}-T{test} answer page {page_num}, OCR row drift in column {i + 1}")
            # An additional line or two at the bottom may be part of the score table.
            for n, (a, z) in zip(numbers, spans):
                if n is None:
                    continue
                crop = lane.crop((x_answer - x0, a - 1, lane.width, z + 2))
                box = crop.point(lookup).getbbox()
                if not box:
                    continue
                crop = ImageOps.expand(crop.crop((box[0], 0, box[2], crop.height)), border=15, fill=255)
                api.SetImage(crop)
                api.SetSourceResolution(250)
                result[n] = field_value(api.GetUTF8Text().strip(), (book, test) == (18, 3) and 14 <= n <= 20)
    return result
