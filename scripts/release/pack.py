"""Build separate app, private and recovery archives from a clean, tested main.
No remote access. No recursive packaging of the working directory.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import zipfile
from pathlib import Path

from restore import BASE, PROJECT, MEDIA, GIT, check, sha, safe, verified

ROOT = Path(__file__).resolve().parents[2]
H = ROOT.parents[1]
BANK = "outputs/题库/剑桥雅思18-21-个人题库.zip"
DOCS = "README INSTALL_ANDROID IMPORT_GUIDE PROGRESS UI_REFERENCE TEST_REPORT CONTENT_REPORT KNOWN_ISSUES CHANGELOG".split()
START = ["启动 IELTS Trainer.command", "首次安装到 Android.command", "scripts/serve.mjs",
         "scripts/android.mjs", "scripts/qr.cjs", "scripts/QR-LICENSE.txt"]
MODELS = "kokoro-v1.0.onnx voices-v1.0.bin ggml-base.en.bin".split()
PAPERS = [f"C{b}-T{t}" for b in range(18, 22) for t in range(1, 5)]


def git(*args):
    return subprocess.check_output(["git", "--no-optional-locks", *args], cwd=ROOT, text=True).strip()


def encoded(x):
    return (json.dumps(x, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode()


def regular(p):
    check(p.is_file() and p.absolute() == p.resolve(), "Expected plain file " + str(p))
    return p


def check_dist():
    dist = ROOT / "dist"
    worker = (dist / "sw.js").read_text()
    m = re.match(r"const BUILD='([0-9a-f]{16})', FILES=(\{.*?\});\n", worker, re.S)
    check(m, "Missing worker asset table")
    table = json.loads(m.group(2))
    names = {p.relative_to(dist).as_posix() for p in dist.rglob("*") if not p.is_dir()}
    check(names == set(table) | {"sw.js", "local-catalog.json"}, "Dist inventory mismatch")
    check(json.loads((dist / "local-catalog.json").read_bytes()) == {}, "Catalog is not empty")
    for path in names:
        check(re.fullmatch(r"index\.html|manifest\.webmanifest|local-catalog\.json|original\.zip|licenses\.txt|"
                           r"sw\.js|(?:icon-192|icon-512|maskable-512)\.png|assets/[\w.-]+\.(?:css|js)|"
                           r"daily/(?:modules\.json|\d\d\.mp3)", path), path)
        f = regular(dist / path)
        if path in table:
            check(sha(f) == table[path], "Build differs from service worker " + path)
        if (ROOT / "public" / path).exists():
            check(sha(f) == sha(ROOT / "public" / path), "Public asset changed " + path)
    lessons = json.loads((dist / "daily/modules.json").read_bytes())
    check([r["n"] for r in lessons] == list(range(1, 43)), "42 lessons required")
    check({n for n in names if n.endswith(".mp3")} == {f"daily/{n:02}.mp3" for n in range(1, 43)}, "MP3 set")
    with zipfile.ZipFile(dist / "original.zip") as z:
        check([p["id"] for p in json.loads(z.read("bank.json"))["papers"]] == ["ORIG-T1"], "Built-in bank")
        check(z.testzip() is None, "Built-in ZIP")
    return m.group(1), {p: dist / p for p in names}


def tracked():
    check(git("branch", "--show-current") == "main" and not git("status", "--porcelain"),
          "Please commit the reviewed source and use clean main")
    result = {}
    for entry in git("ls-tree", "-r", "-z", "HEAD").strip("\0").split("\0"):
        info, name = entry.split("\t", 1)
        mode, kind, digest = info.split()
        check(kind == "blob" and mode in ("100644", "100755"), name)
        safe(name)
        check(name.split("/")[0] in ["src", "tests", "docs", "scripts", "screenshots", "references", "public",
                   ".gitignore", "AGENTS.md", "CLOUD_HANDOFF.md", "package.json", "package-lock.json",
                   "tsconfig.json", "vite.config.ts", "index.html", *START[:2], *[n + ".md" for n in DOCS]], name)
        check(not re.search(r"\.pdf$|\.env(?:\.|$)|\.pem$|\.bin$|\.onnx$|\.key$|(?:^|/)(?:private|materials)/",
                            name, re.I), name)
        if name.endswith((".mp3", ".zip")):
            check(re.fullmatch(r"public/(?:original\.zip|daily/[0-9]{2}\.mp3)", name), name)
        f = regular(ROOT / name)
        data = f.read_bytes()
        check(hashlib.sha1(b"blob " + str(len(data)).encode() + b"\x00" + data).hexdigest() == digest,
              "Tracked file differs " + name)
        result[name] = f
    for name in [*START, *[n + ".md" for n in DOCS]]:
        check(name in result, "Missing " + name)
    return result


def data_sources():
    paths = ["private/sources/" + n for n in ("18.pdf", "19.pdf", "20.pdf", "21.pdf", "other.pdf", "sources.json")]
    paths += [BANK, MEDIA, "work/content/rubrics.json", "records/linux-audio-readback.json"]
    for paper in PAPERS + ["ORIG-T1"]:
        for name in ["reading", "listening", "writing"] + (["speaking"] if paper in PAPERS else []):
            paths.append(f"work/content/{paper}/{name}.json")
        for part in range(1, 5):
            if paper in PAPERS:
                paths.append(f"work/narrate/{paper}/n{part}.json")
            else:
                paths.append(f"work/content/{paper}/p{part}.mp3")
    for i in range(1, 43):
        for folder in ("", ".audit/"):
            paths.append(f"work/daily/audio/{folder}{i:02}.json")
        info = json.loads((H / paths[-1]).read_bytes())
        check(info["mp3Sha256"] == sha(ROOT / f"public/daily/{i:02}.mp3"), "Daily audit mismatch")
    pdf = H / "work/rebuild/dual/pdf"
    cache = sorted(p.relative_to(pdf).as_posix() for p in pdf.rglob("*") if not p.is_dir())
    for name in cache:
        check(re.fullmatch(r"sources\.json|figures/C21-T3-W1\.webp|(?:18|19|20|21|other)/"
                           r"\d{3}\.(?:txt|ocr\.json|tess\.json)", name), "Unknown OCR file " + name)
        paths.append("work/rebuild/dual/pdf/" + name)
    check(len(cache) == 870, "Incomplete OCR cache")
    with zipfile.ZipFile(H / BANK) as bank, zipfile.ZipFile(H / MEDIA) as audio:
        check(sorted(x["id"] for x in json.loads(bank.read("bank.json"))["papers"]) == PAPERS, "Private bank")
        clips = json.loads(audio.read("media.json"))
        check(len(clips) == 64 and all(t["narrated"] and t["synthetic"] and not t["verified"] for t in clips),
              "Missing or misclassified narration")
        check(audio.testzip() is None and bank.testzip() is None, "Damaged personal ZIP")
    return {p: regular(H / p) for p in paths}


def write_archive(file, entries, meta=None, prefix=""):
    tmp = file.with_suffix(".pending")
    check(not tmp.exists() and not file.exists(), "Use a fresh output directory " + str(file))
    hashes = {}
    with zipfile.ZipFile(tmp, "x", allowZip64=True) as z:
        def add(name, data, executable=False):
            entry = zipfile.ZipInfo(safe(prefix + name), (2026, 12, 18, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (stat.S_IFREG | (0o755 if executable else 0o644)) << 16
            keep = name.endswith((".mp3", ".zip", ".bundle", ".png", ".webp", ".pdf", ".onnx", ".bin"))
            z.writestr(entry, data, compress_type=zipfile.ZIP_STORED if keep else zipfile.ZIP_DEFLATED)
        for name, value in sorted(entries.items()):
            safe(name)
            data = value if isinstance(value, bytes) else regular(value).read_bytes()
            add(name, data, isinstance(value, Path) and bool(value.stat().st_mode & 0o111))
            hashes[name] = hashlib.sha256(data).hexdigest()
            del data
        if meta is not None:
            add("MANIFEST.json", encoded(dict(meta, format=1, files=hashes)))
    with zipfile.ZipFile(tmp) as z:
        if meta is not None:
            verified(z, prefix)
        else:
            check(z.testzip() is None and len(z.namelist()) == len(hashes), file)
    tmp.rename(file)
    print(file.name, file.stat().st_size, len(hashes), "files verified", flush=True)


def qa_files(qa):
    result = {}
    for f in qa.rglob("*"):
        if f.is_dir():
            continue
        name = f.relative_to(qa).as_posix()
        check(re.fullmatch(r"(screenshots|comparisons)/[A-Za-z0-9_-]+\.png|[A-Za-z0-9_-]+\.(json|txt|md)", name),
              "Check QA file " + name)
        result[name] = regular(f)
    return result


def build(dest, qa, with_models):
    source = tracked()
    version, dist = check_dist()
    private = data_sources()
    evidence = qa_files(qa)
    meta = dict(commit=git("rev-parse", "HEAD"), tree=git("rev-parse", "HEAD^{tree}"), build=version)
    report = json.loads(evidence["browser-results.json"].read_bytes())
    check(report["build"] == version and not report["errors"] and len(report["suites"]) >= 12 and
          all(s["pass"] for s in report["suites"]), "Retest current build")
    print("Release", meta, flush=True)
    dest.mkdir(parents=True, exist_ok=False)
    bundle = dest / Path(GIT).name
    git("bundle", "create", str(bundle), "main")
    git("bundle", "verify", str(bundle))
    check(git("bundle", "list-heads", str(bundle)).split()[0] == meta["commit"], "Wrong bundle ref")
    shutil.copyfile(ROOT / "scripts/release/restore.py", dest / "restore.py")
    write_archive(dest / "IELTS-PWA.zip", dist)
    write_archive(dest / "IELTS-Source.zip", {"IELTS-Trainer/" + n: p for n, p in source.items()})
    write_archive(dest / "IELTS-QA.zip", evidence, prefix="QA/")
    runtime = {name: source[name] for name in [*START, *[n + ".md" for n in DOCS]]}
    for doc in ("scripts/sound/SOURCES.md", "scripts/sound/README.md", "scripts/sound/AUDIT.md", "scripts/REBUILD.md"):
        runtime[doc] = source[doc]
    runtime.update({"dist/" + name: p for name, p in dist.items()})
    app = {"IELTS-Trainer/" + n: p for n, p in runtime.items()}
    for n in (BANK, MEDIA):
        app[n.removeprefix("outputs/")] = private[n]
    write_archive(dest / "IELTS-Ready.zip", app)
    full = {**private, GIT: bundle, "restore.py": dest / "restore.py"}
    full.update({PROJECT + n: p for n, p in {**source, **runtime}.items()})
    full.update({"QA/" + n: p for n, p in evidence.items()})
    write_archive(dest / "IELTS-Private-Backup.zip", full, meta, BASE)
    if with_models:
        sys.path.insert(0, str(ROOT / "scripts/sound"))
        from get_models import MODELS as expected
        models = {"work/sound/" + n: H / "work/sound" / n for n in MODELS}
        for name, _, digest in expected["voice"] + expected["verify"]:
            check(sha(models["work/sound/" + name]) == digest, name)
        write_archive(dest / "IELTS-Local-Models.zip", models, meta, "IELTS-Models/")
    hashes = [sha(f) + "  " + f.name for f in sorted(dest.iterdir()) if f.is_file()]
    (dest / "SHA256SUMS.txt").write_text("\n".join(hashes) + "\n", encoding="utf-8")
    print("All archives verified", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="new, private output directory")
    parser.add_argument("--qa", type=Path, required=True, help="reviewed test reports and screenshots")
    parser.add_argument("--models", action="store_true", help="separate local model archive")
    args = parser.parse_args()
    check(H / PROJECT == ROOT and not args.out.resolve().is_relative_to(ROOT), "Use the handoff layout")
    build(args.out.resolve(), args.qa.resolve(), args.models)
