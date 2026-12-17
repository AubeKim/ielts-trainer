"""Identify the five local PDFs and prepare a private, resumable page cache.

Run directly for the source/OCR stage only. rebuild.py also calls prepare().
No network requests, no changes to PDF files or to an imported OCR cache.
"""

from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from functools import cache
from pathlib import Path

import pymupdf

SCRIPTS = Path(__file__).resolve().parent
PROJECT = SCRIPTS.parent
BOOKS = ("18", "19", "20", "21")
SCANS = ("18", "19", "21")
PAGES = {"18": 147, "19": 138, "20": 183, "21": 146, "other": 9}
REVIEW = json.loads((SCRIPTS / "reading/reviewed.json").read_text(encoding="utf-8"))
SHA = {**REVIEW["sourceSHA256"], "other": "e3c88943ef92d98988ce4db454fd7fa8d8435f0b25e9ec667e3720a5c1168d1b"}
PATTERNS = {
    "18": ("*剑桥*18*.pdf", "*ielts*18*.pdf"),
    "19": ("*剑桥*19*.pdf", "*ielts*19*.pdf"),
    "20": ("*剑桥*20*.pdf", "*ielts*20*.pdf"),
    "21": ("*剑桥*21*.pdf", "*ielts*21*.pdf"),
    "other": ("8c5c5aec-0572-4934-9c02-127a600d8e7f*.pdf", "*writing*band*descriptor*.pdf"),
}
SUFFIX = {"vision": "ocr", "tesseract": "tess"}
MARKER = ".ielts-private-rebuild"
MODEL = "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"


@dataclass
class SourceSet:
    root: Path
    files: dict[str, Path]
    engines: tuple[str, ...]
    report: dict

    @property
    def cache(self):
        return self.root / "pdf"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, data):
    """Atomic replacement within the selected private build directory."""
    if not isinstance(data, str):
        data = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as handle:
        handle.write(data)
        tmp = Path(handle.name)
    tmp.replace(path)


def workdir(path, cache):
    path = path.expanduser().resolve()
    require(not path.is_relative_to(PROJECT), "Choose a private --out directory outside the PWA project.")
    if cache:
        cache = cache.expanduser().resolve()
        require(cache.is_dir(), "The supplied --cache directory is missing.")
        require(
            not path.is_relative_to(cache) and not cache.is_relative_to(path),
            "Keep --out and the read-only --cache separate.",
        )
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    marker = path / MARKER
    if any(path.iterdir()):
        require(
            marker.is_file() and marker.read_text(encoding="utf-8") == "v1\n",
            "Refusing to overwrite an unrelated directory. Select an empty --out.",
        )
        require(
            not any(p.is_symlink() for p in path.rglob("*")), "The private directory contains a symbolic link."
        )
    else:
        write(marker, "v1\n")
    return path


def arguments(parser):
    parser.add_argument(
        "--out",
        type=Path,
        default=PROJECT.parent / "private-rebuild",
        help="New or previously initialized private output directory",
    )
    parser.add_argument(
        "--downloads",
        type=Path,
        default=Path.home() / "Downloads",
        help="Directory to search for the five original files, non-recursively",
    )
    parser.add_argument("--sources", type=Path, help="Local JSON map of 18,19,20,21,other to PDF paths")
    parser.add_argument(
        "--source",
        action="append",
        default=[],
        metavar="KEY=PDF",
        help="Explicit PDF path for a book number or 'other'. May be repeated.",
    )
    parser.add_argument("--cache", type=Path, help="Read-only OCR cache with numbered subdirectories")
    parser.add_argument(
        "--ocr",
        "--engine",
        choices=["auto", "cache", "vision", "tesseract", "both"],
        default="auto",
        help="auto reuses existing data or performs serial local recognition",
    )
    parser.add_argument("--batch", type=int, default=24, help="OCR pages per progress checkpoint")
    parser.add_argument("--tessdata", type=Path, help="Folder containing the local English eng.traineddata model")


def start():
    if not __debug__ or sys.version_info < (3, 11) or os.getenv("PYTHONOPTIMIZE"):
        raise SystemExit("Use Python 3.11 or newer, without -O or PYTHONOPTIMIZE.")
    sys.dont_write_bytecode = True
    os.environ.update(PYTHONDONTWRITEBYTECODE="1", PYTHONUTF8="1", OMP_THREAD_LIMIT="1")
    if hasattr(os, "nice"):
        try:
            os.nice(8)  # Keep the foreground browser responsive during OCR.
        except OSError:
            pass


def source_map(file):
    values = read(file)
    require(
        isinstance(values, dict)
        and set(values).issubset(PAGES)
        and all(isinstance(s, str) and s.strip() for s in values.values()),
        "Expected local PDF paths with keys 18, 19, 20, 21 and other.",
    )
    return {k: (file.parent / Path(v).expanduser()).resolve() for k, v in values.items()}


def identify(args, output):
    @cache
    def fingerprint(path):
        return sha256(path) if path.is_file() else None

    fixed = source_map(args.sources.expanduser().resolve()) if args.sources else {}
    for pair in args.source:
        name, sep, value = pair.partition("=")
        require(name in PAGES and sep and value, "--source expects 18=path.pdf or other=path.pdf")
        fixed[name] = Path(value).expanduser().resolve()

    # Maps in caches are hints. Explicit paths must match exactly, with no silent fallback.
    hints = []
    for path in [args.cache, output / "pdf"]:
        if path and (path.expanduser() / "sources.json").is_file():
            hints.append(source_map(path.expanduser().resolve() / "sources.json"))
    folder = args.downloads.expanduser()
    candidates = None
    result = {}
    report = {}
    for key, pages in PAGES.items():
        choices = [fixed[key]] if key in fixed else [m[key] for m in hints if key in m]
        if key not in fixed and not any(fingerprint(p) == SHA[key] for p in choices):
            if candidates is None:
                candidates = sorted(folder.iterdir()) if folder.is_dir() else []
            choices += [
                p.resolve()
                for p in candidates
                if any(fnmatch.fnmatchcase(p.name.casefold(), pat) for pat in PATTERNS[key])
            ]
        for pdf in dict.fromkeys(choices):
            if fingerprint(pdf) != SHA[key]:
                continue
            with pymupdf.open(pdf) as doc:
                require(
                    doc.is_pdf and not doc.needs_pass and len(doc) == pages,
                    f"{key} must be the reviewed, unencrypted {pages}-page PDF.",
                )
                if key == "other":
                    require(
                        "IELTS Writing Band Descriptors" in doc.metadata["title"],
                        "Unexpected Writing descriptors file.",
                    )
                report[key] = {
                    "pages": pages,
                    "sha256": SHA[key],
                    "embeddedFiles": len(doc.embfile_names()),
                    "content": "Writing descriptors" if key == "other" else f"Academic {key}",
                }
            result[key] = pdf
            print(f"PDF {key} • {pages} pages • SHA-256 verified", flush=True)
            break
        require(
            key in result,
            f"Missing or different PDF {key} ({pages} pages). "
            f"Specify the reviewed edition with --source {key}=FILE.pdf.",
        )
    return result, report


def required_pages():
    """Only OCR pages used by the subject templates. C20 and descriptors have native text."""
    plan = {key: set() for key in SCANS}
    for key in SCANS:
        tasks = read(SCRIPTS / "writing" / f"{key}.json")
        for t in range(1, 5):
            name = f"C{key}-T{t}"
            listening = read(SCRIPTS / "listening/rules" / f"{name}.json")
            require(listening["pdfSHA256"] == SHA[key], f"{name} has conflicting source identities.")
            plan[key].update(listening["pages"])
            part = REVIEW["papers"][name]
            for first, last in part["passagePageRanges"]:
                plan[key].update(range(first, last + 1))
            plan[key].add(part["keyPage"])
            plan[key].update(tasks[t - 1]["pages"])
        require(min(plan[key]) >= 1 and max(plan[key]) <= PAGES[key], f"Invalid page map for {key}")
    return {key: sorted(pages) for key, pages in plan.items()}


def valid_ocr(path):
    if not path.is_file():
        return False
    try:
        lines = read(path)
        return (
            bool(lines)
            and isinstance(lines, list)
            and all(
                isinstance(row, dict)
                and isinstance(row.get("text"), str)
                and all(isinstance(row.get(k), (int, float)) for k in ("x", "y", "w", "h"))
                for row in lines
            )
        )
    except (OSError, UnicodeError, json.JSONDecodeError):
        return False


def import_cache(plan, folder, imported, engine):
    missing = {}
    for key, numbers in plan.items():
        pending = []
        dest = folder / key
        dest.mkdir(exist_ok=True, parents=True)
        for n in numbers:
            name = f"{n:03}.{SUFFIX[engine]}.json"
            target = dest / name
            if valid_ocr(target):
                continue
            previous = imported / key / name if imported else None
            if previous and valid_ocr(previous):
                write(target, previous.read_text(encoding="utf-8"))
            else:
                pending.append(n)
        if pending:
            missing[key] = pending
    return missing


def batches(missing, batch):
    for key, pages in missing.items():
        for i in range(0, len(pages), batch):
            yield key, pages[i : i + batch]


def vision(files, folder, missing, batch):
    require(
        sys.platform == "darwin" and shutil.which("swiftc"),
        "Apple Vision requires macOS and swiftc. Supply an OCR cache or use Tesseract.",
    )
    with tempfile.TemporaryDirectory(dir=folder.parent) as temp:
        private = Path(temp)
        app = private / "vision"
        env = dict(os.environ, TMPDIR=temp, CLANG_MODULE_CACHE_PATH=str(private / "modules"))
        print("Compiling the local Vision reader. The first compilation can take a minute.", flush=True)
        subprocess.run(
            [
                "swiftc",
                "-j",
                "1",
                "-module-cache-path",
                str(private / "modules"),
                str(SCRIPTS / "vision.swift"),
                "-o",
                str(app),
            ],
            check=True,
            env=env,
        )
        for key, pages in batches(missing, batch):
            print(f"Vision C{key} • {pages[0]}–{pages[-1]} ({len(pages)} pages)", flush=True)
            tmp = private / key
            subprocess.run(
                [str(app), str(files[key]), str(tmp), "3.35", *map(str, pages)],
                stdout=subprocess.DEVNULL,
                env=env,
                check=True,
            )
            for n in pages:
                generated = tmp / f"{n:03}.ocr.json"
                require(valid_ocr(generated), f"Vision did not identify C{key} page {n}.")
                generated.replace(folder / key / generated.name)


def tesseract(files, folder, missing, batch, model):
    require(
        model and (model / "eng.traineddata").is_file(),
        "Provide --tessdata pointing to a folder containing eng.traineddata.",
    )
    if sha256(model / "eng.traineddata") != MODEL:
        print(
            "Different English model detected. Source layout and final bank checks must still match.",
            file=sys.stderr,
        )
    import tesserocr as tess
    from tesseract_ocr import page_ocr

    with tess.PyTessBaseAPI(path=str(model), lang="eng", psm=tess.PSM.AUTO) as api:
        for key, pages in batches(missing, batch):
            print(f"Tesseract C{key} • {pages[0]}–{pages[-1]} ({len(pages)} pages)", flush=True)
            with pymupdf.open(files[key]) as doc:
                for n in pages:
                    lines = page_ocr(doc[n - 1], api)
                    require(lines, f"Tesseract did not identify C{key} page {n}.")
                    write(folder / key / f"{n:03}.tess.json", lines)


def prepare(args):
    require(1 <= args.batch <= 150, "--batch must be between 1 and 150 pages.")
    root = workdir(args.out, args.cache)
    if args.tessdata:
        args.tessdata = args.tessdata.expanduser().resolve()
        require((args.tessdata / "eng.traineddata").is_file(), "Missing eng.traineddata in --tessdata.")
    files, identities = identify(args, root)
    folder = root / "pdf"
    write(folder / "sources.json", {k: str(v) for k, v in files.items()})
    for key in ("20", "other"):
        with pymupdf.open(files[key]) as pdf:
            for n, page in enumerate(pdf, 1):
                write(folder / key / f"{n:03}.txt", page.get_text())
    plan = required_pages()
    count = sum(map(len, plan.values()))
    imported = args.cache.expanduser().resolve() if args.cache else None
    wanted = tuple(SUFFIX) if args.ocr in ("auto", "both", "cache") else (args.ocr,)
    missing = {engine: import_cache(plan, folder, imported, engine) for engine in wanted}
    available = tuple(engine for engine in wanted if not missing[engine])
    if args.ocr == "cache":
        require(available, "At least one complete Vision or Tesseract cache is required in cache mode.")
    elif args.ocr == "auto" and not available:
        preferred = "vision" if sys.platform == "darwin" and shutil.which("swiftc") else "tesseract"
        available = (preferred,)
    elif args.ocr not in ("auto", "cache"):
        available = wanted
    if "tesseract" in available and missing["tesseract"]:
        require(
            args.tessdata and (args.tessdata / "eng.traineddata").is_file(),
            "Provide --tessdata pointing to a folder containing eng.traineddata.",
        )
        import tesserocr  # noqa: F401
    stats = {}
    for engine in available:
        todo = missing[engine]
        generated = sum(map(len, todo.values()))
        if generated:
            if engine == "vision":
                vision(files, folder, todo, args.batch)
            else:
                tesseract(files, folder, todo, args.batch, args.tessdata)
        stats[engine] = {"recognized": generated, "reused": count - generated}
        print(f"{engine} • {count} pages • {generated} new • {count - generated} reused", flush=True)
    report = {
        "files": identities,
        "nativeTextPages": PAGES["20"] + PAGES["other"],
        "scanPages": {key: len(v) for key, v in plan.items()},
        "ocr": stats,
    }
    write(root / "sources-report.json", report)
    return SourceSet(root, files, available, report)


if __name__ == "__main__":
    start()
    parser = argparse.ArgumentParser(description=__doc__)
    arguments(parser)
    try:
        prepare(parser.parse_args())
    except (ValueError, OSError, ImportError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Source preparation stopped • {error}") from None
