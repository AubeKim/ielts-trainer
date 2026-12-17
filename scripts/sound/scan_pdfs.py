"""Look for audio attachments and resource references without opening any URL.

QR payloads never enter the report. Hosts and page numbers are sufficient to
distinguish a publisher's resource page from an answer-sheet identifier.
"""

import argparse
import json
import re
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlparse

import pymupdf

MEDIA_TYPES = {".mp3", ".m4a", ".aac", ".wav", ".aiff", ".flac", ".opus", ".ogg", ".mp4", ".zip"}


def host(value):
    if not value:
        return None
    try:
        item = urlparse(value.strip().rstrip(".,;)]"))
        if item.scheme.lower() in ("http", "https") and item.hostname:
            return item.hostname.lower()
    except ValueError:
        pass
    return None


def qr_hosts(page):
    import zxingcpp
    from PIL import Image

    scale = min(1500 / page.rect.width, 2130 / page.rect.height)
    raster = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csGRAY)
    bitmap = Image.frombytes("L", (raster.width, raster.height), raster.samples)
    return [
        host(code.text) or "非网页标识"
        for code in zxingcpp.read_barcodes(bitmap, formats=zxingcpp.BarcodeFormat.QRCode)
    ]


def inspect(path, skip_qr=False):
    with pymupdf.open(path) as doc:
        if doc.needs_pass:
            raise ValueError("PDF 需要解锁，请提供可正常打开的本地副本")
        attached = [Path(k).suffix.lower() for k in doc.embfile_names()]
        streams = []
        annots = []
        links = defaultdict(set)
        qr = defaultdict(set)
        for ref in range(1, doc.xref_length()):
            try:
                item = doc.xref_object(ref, compressed=False)
            except ValueError:
                continue
            if re.search(r"/(?:Type|Subtype)\s*/(?:Sound|EmbeddedFile|RichMedia|Movie)\b", item):
                streams.append(ref)
        for n, page in enumerate(doc, 1):
            media = {"sound", "fileattachment", "richmedia", "movie", "screen"}
            annots.extend(
                dict(page=n, type=a.type[1])
                for a in page.annots() or ()
                if a.type[1].lower().replace(" ", "") in media
            )
            refs = [x.get("uri") for x in page.get_links()]
            refs.extend(re.findall(r"https?://[^\s]+", page.get_text(), re.I))
            for link in refs:
                name = host(link)
                if name:
                    links[name].add(n)
            if not skip_qr:
                for value in qr_hosts(page):
                    qr[value].add(n)
        return dict(
            file=path.name,
            pages=len(doc),
            attachmentCount=len(attached),
            potentialAudioOrArchive=[x for x in attached if x in MEDIA_TYPES],
            embeddedOrMediaObjects=streams,
            annotations=annots,
            links={k: sorted(v) for k, v in links.items()},
            qr=None if skip_qr else {k: sorted(v) for k, v in qr.items()},
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pdf", nargs="+", type=Path)
    p.add_argument(
        "--skip-qr",
        action="store_true",
        help="Only inspect attachments, media objects, links and searchable text",
    )
    p.add_argument("--report", type=Path, help="New private JSON file, never overwrites")
    opt = p.parse_args()
    if opt.report and opt.report.exists():
        p.error("报告已存在，请更换文件名")
    rows = [inspect(path, opt.skip_qr) for path in opt.pdf]
    data = json.dumps(rows, ensure_ascii=False, indent=2)
    if opt.report:
        with opt.report.open("x", encoding="utf-8") as fp:
            fp.write(data + "\n")
        print(
            f"{len(rows)} 份 PDF，共 {sum(x['pages'] for x in rows)} 页。报告已保存到 {opt.report}"
        )
    else:
        print(data)
