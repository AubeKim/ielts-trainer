"""Make a private import ZIP from an existing bank and a local speech-audit report.

Only includes unambiguous speech matches. No imported track is marked verified
and the user should check the audio and its boundaries in the app before a mock.
"""

import argparse
import hashlib
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

from match_audio import TranscriptIndex, decide, files

EXTENSIONS = {".mp3", ".m4a", ".mp4", ".wav", ".aac", ".ogg", ".opus", ".webm", ".flac"}
APP = Path(__file__).resolve().parents[2]


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def get_bank(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as source:
            names = source.namelist()
            # Select question content only. Never copy a backup’s history, settings or media.
            if source.getinfo("bank.json").file_size > 100 * 1024**2:
                raise ValueError("题库超过导入限制")
            body = source.read("bank.json")
            if "checksums.json" in names:
                if source.getinfo("checksums.json").file_size > 2 * 1024**2:
                    raise ValueError("哈希清单异常")
                expected = json.loads(source.read("checksums.json")).get("bank.json")
                if hashlib.sha256(body).hexdigest() != expected:
                    raise ValueError("题库哈希核验失败")
    else:
        if path.stat().st_size > 100 * 1024**2:
            raise ValueError("题库超过导入限制")
        body = path.read_bytes()
    bank = json.loads(body)
    if not isinstance(bank, dict) or bank.get("version") != 1 or not bank.get("papers"):
        raise ValueError("请输入版本 1 的个人题库 ZIP 或 JSON")
    return bank


def build(opt):
    dest = opt.output.resolve()
    if dest.exists() or opt.output.is_symlink():
        raise FileExistsError("输出文件已存在，请更换文件名")
    if dest.suffix.lower() != ".zip":
        raise ValueError("输出请使用 .zip 后缀")
    if any(dest.is_relative_to(APP / folder) for folder in ("public", "dist")):
        raise ValueError("请将私人教材放在应用目录之外")
    bank = get_bank(opt.bank)
    papers = {p["id"]: p for p in bank["papers"]}
    if len(papers) != len(bank["papers"]):
        raise ValueError("试卷 ID 重复")
    index = TranscriptIndex([opt.bank])
    report = json.loads(opt.report.read_text(encoding="utf-8"))
    picks = {}
    tracked = set()
    used_hash = set()
    skipped = []
    for row in report["files"]:
        if row.get("status") != "语音抽样匹配" or row.get("warnings") or row.get("duplicateOf"):
            skipped.append(row["file"])
            continue
        label = row["speechHint"]
        paper, tag = label.rsplit("-", 1)
        if paper not in papers or opt.book and papers[paper].get("book") != opt.book:
            skipped.append(row["file"])
            continue
        if paper == "ORIG-T1" or papers[paper].get("source") not in ("custom", "cambridge"):
            skipped.append(row["file"])
            continue
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{1,70}", paper) or not re.fullmatch(
            r"FULL|P[1-4]", tag
        ):
            raise ValueError("录音目标编号不合法")
        evidence = [s.get("match") for s in row.get("sampleChecks", []) if s.get("where") == "正文"]
        if (
            decide(evidence, tag == "FULL") != label
            or not row.get("scriptHash")
            or row["scriptHash"] != index.signatures.get(label)
        ):
            raise ValueError("语音证据或原文已变化，请重新核对 " + label)
        suffix = Path(row["file"]).suffix.lower()
        if suffix not in EXTENSIONS:
            skipped.append(row["file"])
            continue
        part = 0 if tag == "FULL" else int(tag[1])
        target = f"audio/{paper}/p{part}{suffix}"
        if label in tracked or row["sha256"] in used_hash or row["file"] in picks:
            raise ValueError("重复槽位或录音，请重新核对")
        tracked.add(label)
        used_hash.add(row["sha256"])
        picks[row["file"]] = (target, row["sha256"], paper)
    if not picks:
        raise ValueError("没有可自动打包的个人录音。请核对语音报告，或在应用内手动导入")
    using = {rec[2] for rec in picks.values()}
    payload = encoded(
        {
            "version": 1,
            "title": "IELTS TRAINER · 个人听力资源",
            "papers": [v for k, v in papers.items() if k in using],
        }
    )
    hashes = {"bank.json": hashlib.sha256(payload).hexdigest()}
    size = len(payload)
    dest.parent.mkdir(parents=True, exist_ok=True)
    logs = []
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        pending = Path(tmp) / "pending.bin"
        with zipfile.ZipFile(pending, "x") as out:
            out.writestr("bank.json", payload, compress_type=zipfile.ZIP_DEFLATED)
            for path, name in files(opt.audio, logs):
                if name not in picks:
                    continue
                target, expected, _ = picks[name]
                if target in hashes:
                    raise ValueError("发现多个同名源文件 " + name)
                size += path.stat().st_size
                if size > 1490 * 1024**2:
                    raise ValueError("打包体积过大，请用 --book 分册打包")
                digest = hashlib.sha256()
                with path.open("rb") as src, out.open(target, "w") as stream:
                    while chunk := src.read(1 << 20):
                        digest.update(chunk)
                        stream.write(chunk)
                if digest.hexdigest() != expected:
                    raise ValueError("文件内容已变更，请重新核对 " + name)
                hashes[target] = expected
            if len(hashes) != len(picks) + 1:
                raise ValueError("缺少报告中的源文件，请使用与核查时相同的音频路径")
            out.writestr("checksums.json", encoded(hashes), compress_type=zipfile.ZIP_DEFLATED)
        with zipfile.ZipFile(pending) as archive:
            if archive.testzip():
                raise ValueError("打包回读失败")
        with pending.open("rb") as src, dest.open("xb") as stream:
            try:
                shutil.copyfileobj(src, stream, 1 << 20)
            except Exception:
                dest.unlink(missing_ok=True)
                raise
    print(f"已打包 {len(using)} 套中的 {len(picks)} 个录音文件，跳过 {len(skipped)} 个条目。")
    print(f"私人导入包已保存到 {dest}。请在应用内试听、确认关联和分段后再进入模拟考试。")
    return hashes


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "audio",
        nargs="+",
        type=Path,
        help="Same files, ZIPs or directories passed to match_audio.py",
    )
    parser.add_argument(
        "--bank", type=Path, required=True, help="One plain question bank ZIP or JSON"
    )
    parser.add_argument(
        "--report", type=Path, required=True, help="Local JSON from match_audio.py --asr"
    )
    parser.add_argument("--book", help="Optional book filter, for example C20")
    parser.add_argument(
        "--output", type=Path, required=True, help="A new private ZIP outside public and dist"
    )
    config = parser.parse_args()
    try:
        build(config)
    except (ValueError, OSError, KeyError, zipfile.BadZipFile) as exc:
        parser.error(str(exc))
