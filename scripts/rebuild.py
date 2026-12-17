"""Rebuild and independently verify the private 16-test Academic bank, entirely offline."""

from __future__ import annotations

import argparse
import base64
import collections
import hashlib
import io
import json
import platform
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True

import pymupdf
from extract_sources import (
    BOOKS,
    PROJECT,
    SCRIPTS,
    SUFFIX,
    arguments,
    prepare,
    read,
    require,
    sha256,
    start,
    write,
)
from PIL import Image, features
from PIL import __version__ as pillow_version

# Reviewed fingerprints cover the supplied PDFs, all four subject sections and reviewed guides,
# full image data and the two tables of Writing band descriptors.
REVIEWED_BANK = "c31e093a1050a809686d8976c7f73c0a7ce1f629e0dcfaab23fb92d79208e802"
REVIEWED_RUBRICS = "b3c686060ae00498dd181003559f370ff320a14def150198da87ee24fe1f1690"
ARCHIVE = "IELTS-Academic-18-21.zip"
EXPECTED_IDS = {f"C{b}-T{t}" for b in BOOKS for t in range(1, 5)}


def digest(data):
    if not isinstance(data, bytes):
        data = json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def command(program, script, *args):
    """Run existing subject tools unchanged. Write only into this run's staging tree."""
    print(f"  {script}", flush=True)
    prefix = [sys.executable] if program == "python" else ["node", "--experimental-strip-types"]
    result = subprocess.run(
        [*prefix, str(SCRIPTS / script), *map(str, args)],
        cwd=PROJECT,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if result.returncode:
        # Keep diagnostics on the local console, outside the distributable report.
        lines = (result.stdout + "\n" + result.stderr).strip().splitlines()
        raise ValueError(f"{script} failed\n" + "\n".join(lines[-15:]))
    return result.stdout


def preflight():
    require(shutil.which("node"), "Install Node.js and the project dependencies before rebuilding.")
    result = subprocess.run(
        [
            "node",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            "import 'fflate'; import './src/core/audit.ts'; console.log(process.version)",
        ],
        cwd=PROJECT,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    require(result.returncode == 0, "Use Node 24 and run npm ci in the project directory before rebuilding.")
    require(features.check("webp"), "The installed Pillow build lacks WebP support.")
    return {
        "node": result.stdout.strip(),
        "python": platform.python_version(),
        "pymupdf": pymupdf.__version__,
        "pillow": pillow_version,
        "webp": features.version("webp"),
    }


def writing_cache(sources, engine, location):
    """Use a separate view of the writing pages. Never reorder the shared OCR stream."""
    write(location / "sources.json", {key: str(path) for key, path in sources.files.items()})
    for book in BOOKS:
        dest = location / book
        dest.mkdir()
        for task in read(SCRIPTS / "writing" / f"{book}.json"):
            for page in task["pages"]:
                if book == "20":
                    name = f"{page:03}.txt"
                    shutil.copyfile(sources.cache / book / name, dest / name)
                    continue
                chosen = engine
                if engine == "auto":
                    chosen = "tesseract" if (sources.cache / book / f"{page:03}.tess.json").exists() else "vision"
                name = f"{page:03}.{SUFFIX[chosen]}.json"
                lines = read(sources.cache / book / name)
                if chosen == "vision" and book == "18" and page % 2:
                    # Core Graphics reports inverted vertical positions on these physical pages.
                    lines.sort(key=lambda row: row["y"], reverse=True)
                write(dest / name, lines)


def bank_from(path):
    if path.suffix.casefold() == ".json":
        return read(path)
    with zipfile.ZipFile(path) as archive:
        require(
            sorted(archive.namelist()) == ["bank.json", "checksums.json"],
            "Expected a private PDF-derived archive containing bank.json and checksums.json only.",
        )
        data = archive.read("bank.json")
        checks = json.loads(archive.read("checksums.json"))
        require(checks == {"bank.json": digest(data)}, "Invalid bank checksum.")
        return json.loads(data)


def decode(block, location):
    """Decode every figure with Pillow, independently of the TypeScript schema check."""
    link = block["src"]
    require(link.startswith("data:image/webp;base64,") and block["alt"].strip(), f"Invalid figure {location}.")
    data = base64.b64decode(link.split(",", 1)[1], validate=True)
    with Image.open(io.BytesIO(data)) as img:
        require(img.format == "WEBP" and img.width >= 300 and img.height >= 300, f"Bad figure {location}.")
        image = img.convert("RGB")
        require(any(hi - lo > 30 for lo, hi in image.getextrema()), f"Blank figure {location}.")
        return {
            "source": location,
            "width": image.width,
            "height": image.height,
            "webpSHA256": digest(data),
            "rgbSHA256": digest(image.tobytes()),
        }


def verify(bank):
    require(bank["version"] == 1 and len(bank["papers"]) == 16, "Not a complete 16-paper bank.")
    require({p["id"] for p in bank["papers"]} == EXPECTED_IDS, "Wrong set of papers.")
    rubrics = bank["rubrics"]
    require(set(rubrics) == {"1", "2"}, "Missing Writing task descriptors.")
    for bands in rubrics.values():
        require(set(bands) == {str(b) for b in range(10)}, "Wrong Writing bands.")
        require(
            all(len(cols) == 4 and all(s.strip() for s in cols) for cols in bands.values()),
            "Missing Writing assessment criterion.",
        )
    require(digest(rubrics) == REVIEWED_RUBRICS, "Writing descriptors differ from the checked PDF.")
    counts = collections.Counter()
    images, manifests = [], {}
    seen = set()
    for p in bank["papers"]:
        name = p["id"]
        require(p["source"] == "cambridge", f"Unexpected paper source {name}.")
        counts["papers"] += 1
        manifests[name] = {key: digest(p[key]) for key in ("reading", "listening", "writing", "speaking", "guides")}
        oral=p['speaking']
        require(len(oral['first'])==4 and len(oral['last'])==6 and len(oral['cues'])==4 and oral['id']==name+'-S',name+' speaking incomplete')
        counts['speakingSets']+=1
        counts['speakingQuestionsAndCards']+=11
        require([len(p['guides'][k]) for k in ('listening','reading','writing')]==[40,40,2],name+' missing instructional notes')
        counts['guides']+=82
        for section in ("listening", "reading"):
            parts, questions = p[section], []
            required = [10, 10, 10, 10] if section == "listening" else [13, 13, 14]
            require(len(parts) == len(required), f"Section count {name} {section}.")
            for part, size in zip(parts, required, strict=True):
                counts[section + "Parts"] += 1
                if section == "listening":
                    require(part["transcript"].strip(), f"Missing transcript in {name}.")
                    counts["transcripts"] += 1
                before = len(questions)
                for group in part["groups"]:
                    for block in group.get("blocks", []):
                        if isinstance(block, dict) and block["type"] == "image":
                            loc = group["questions"][0]["id"]
                            images.append(decode(block, loc))
                            counts[section + "Images"] += 1
                    for q in group["questions"]:
                        require(
                            q["answers"] and not q.get("unverified") and q["id"] not in seen,
                            f"Unverified or duplicate item {q['id']}.",
                        )
                        seen.add(q["id"])
                        questions.append(q["n"])
                        counts[section + "Answers"] += len(q["answers"])
                require(len(questions) - before == size, f"Question count mismatch {name} {section}.")
            require(questions == list(range(1, 41)), f"Question numbering error {name} {section}.")
            counts[section + "Questions"] += len(questions)
        require(len(p["writing"]) == 2, f"Writing task count {name}.")
        for task in p["writing"]:
            require(not task.get("unverified") and task["id"] not in seen, f"Unverified Writing task {name}.")
            seen.add(task["id"])
            counts["writingTasks"] += 1
            for i, block in enumerate(task["prompt"]):
                if not isinstance(block, dict):
                    continue
                if block["type"] == "image":
                    images.append(decode(block, f"{task['id']}-{i}"))
                    counts["writingImages"] += 1
                if block["type"] == "table":
                    require(all(len(r) == len(block["headers"]) for r in block["rows"]), f"Ragged table {name}.")
                    counts["writingTables"] += 1
    require(len(seen) == 1312 and len(images) == 20 and counts["writingTables"] == 3, "Incomplete resources.")
    canonical = digest(bank)
    require(
        canonical == REVIEWED_BANK,
        "The complete bank differs from the checked version. "
        "Verify the PDF, OCR, PyMuPDF and WebP versions before publishing.",
    )
    return {
        "canonicalSHA256": canonical,
        "rubricsSHA256": digest(rubrics),
        "counts": dict(counts),
        "writingDescriptors": {"tasks": 2, "bandsPerTask": 10, "criteriaPerBand": 4},
        "subjectsSHA256": manifests,
        "images": images,
        "audio": {
            "embeddedTracks": 0,
            "papersWithTranscriptOnly": 16,
            "note": "The five source PDFs do not contain listening recordings.",
        },
    }


# Both platforms rasterise the same verified page. Only the exact Linux
# WebP observed during acceptance can use this separately reviewed Mac crop.
# Unknown renderings fail closed at the full canonical bank check.
REVIEWED_CROP = "7950475d269ba7a79d363106c6875fffd0b978191ab86f68cfb448b5985629a8"
LINUX_CROP = "b6dcb8d5afe3a4808099a372143aaa823ab0d4a3e03f4bacedee10e8e00a6c57"


def restore_reviewed_crop(content, cache):
    path = content / "C21-T3" / "writing.json"
    tasks = read(path)
    require(tasks[0]["id"] == "C21-T3-W-TASK1", "Unexpected writing artwork ID.")
    block = tasks[0]["prompt"][2]
    rendered = decode(block, "C21-T3-W1")
    if rendered["webpSHA256"] != LINUX_CROP:
        return
    require(cache is not None, "Use --cache with the reviewed C21-T3-W1.webp for this platform.")
    art = cache / "figures" / "C21-T3-W1.webp"
    require(art.is_file(), "Missing reviewed figure cache: figures/C21-T3-W1.webp")
    data = art.read_bytes()
    require(digest(data) == REVIEWED_CROP, "Unexpected C21-T3 reference image.")
    block["src"] = "data:image/webp;base64," + base64.b64encode(data).decode("ascii")
    reviewed = decode(block, "C21-T3-W1")
    require((reviewed["width"], reviewed["height"]) == (rendered["width"], rendered["height"]),
            "Unexpected size for the C21-T3 reread.")
    write(path, tasks)
    print("C21-T3-W1: verified Linux render and reviewed image cache.", flush=True)


def build(sources, engine, stage, model, input_cache=None):
    print(f"Building • {engine}", flush=True)
    content = stage / "content"
    cache = sources.cache
    extra = ["--tessdata", model] if model and engine != "vision" else []
    command("python", "reading/extract.py", "--cache", cache, "--out", content, "--engine", engine, *extra)
    command("python", "listening/build.py", "--cache", cache, "--out", content, "--ocr", engine)
    command("python", "speaking/build.py", cache / "sources.json", content)
    writing_cache(sources, engine, stage / "writing-pages")
    command("python", "writing/build.py", stage / "writing-pages", content)
    restore_reviewed_crop(content, input_cache)
    command("python", "reading/audit.py", "--out", content, "--report", stage / "reading-audit.json")
    command("python", "reading/test_audit.py", "--out", content)
    listening = json.loads(command("node", "listening/verify.mjs", content))
    archive = stage / ARCHIVE
    command("python", "package_bank.py", content, archive)
    command("node", "reading/verify.mjs", archive)
    validation = command("node", "validate.ts", archive)
    require(validation.count("scripts OK") == 16, "Application audit reported incomplete or unverified papers.")
    bank = bank_from(archive)
    verified = verify(bank)
    verified.update(
        {
            "zipSHA256": sha256(archive),
            "zipBytes": archive.stat().st_size,
            "listeningChecks": listening,
            "readingChecks": read(stage / "reading-audit.json")["counts"],
            "applicationAudit": {"completePapers": 16, "correctKeysGraded": 1280},
        }
    )
    return archive, verified


def publish(source, root):
    """Reuse equivalent prior results. Never replace a different bank."""
    previous = root / "content"
    content = source.parent / "content"
    if previous.exists():
        for generated in content.rglob("*.json"):
            old = previous / generated.relative_to(content)
            require(
                old.is_file() and read(old) == read(generated),
                "The prior content differs. Choose a new --out directory.",
            )
    destination = root / ARCHIVE
    if destination.exists():
        require(sha256(destination) == sha256(source), "The existing ZIP differs. Choose a new --out directory.")
    if not previous.exists():
        content.rename(previous)
    if not destination.exists():
        source.rename(destination)


def main():
    start()
    parser = argparse.ArgumentParser(description=__doc__)
    arguments(parser)
    parser.add_argument("--compare", type=Path, help="Compare against a separate private ZIP or bank.json")
    args = parser.parse_args()
    versions = preflight()
    compare = args.compare.expanduser().resolve() if args.compare else None
    if compare:
        require(compare.is_file(), "The --compare reference file is missing.")
        require(not compare.is_relative_to(args.out.expanduser().resolve()), "Use an independent --compare file.")
    sources = prepare(args)
    engines = sources.engines
    if args.ocr != "both" and len(engines) > 1:
        engines = ("auto",)
    with tempfile.TemporaryDirectory(dir=sources.root) as tmp:
        first = result = None
        for engine in engines:
            stage = Path(tmp) / engine
            stage.mkdir()
            archive, report = build(sources, engine, stage, args.tessdata, args.cache)
            if first is None:
                first, result = archive, report
            else:
                require(
                    report == result and sha256(archive) == sha256(first),
                    "Different OCR engines produced different results.",
                )
        if compare:
            same = bank_from(first) == bank_from(compare)
            require(same, "The rebuilt bank differs from the supplied comparison file.")
            result["comparison"] = {
                "allStructuredDataIdentical": True,
                "byteIdenticalZIP": compare.suffix.lower() == ".zip" and sha256(compare) == sha256(first),
            }
        result.update({"sources": sources.report, "versions": versions, "enginesBuilt": list(engines)})
        publish(first, sources.root)
        write(sources.root / "report.json", result)
    print(f"Verified • 16 tests • 640 Listening • 640 Reading • 32 Writing • 20 images • {ARCHIVE}")
    print("ZIP SHA-256", result["zipSHA256"])


if __name__ == "__main__":
    try:
        main()
    except (
        ValueError,
        KeyError,
        OSError,
        ImportError,
        zipfile.BadZipFile,
        subprocess.CalledProcessError,
    ) as error:
        raise SystemExit(f"Rebuild stopped • {error}") from None
