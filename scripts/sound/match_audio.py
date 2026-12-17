"""Audit user-owned listening tracks locally. No downloads, uploads or edits to originals.

File/track names are hints only. With --asr and --bank, independent speech samples
are compared with the relevant transcripts. This tool reports likely matches and
flags conflicts. It does not certify a recording's authenticity or its licensing.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import unicodedata
import zipfile
from collections import Counter
from pathlib import Path, PurePosixPath

import numpy as np
from imageio_ffmpeg import get_ffmpeg_exe

AUDIO = {
    ".mp3",
    ".m4a",
    ".aac",
    ".wav",
    ".aiff",
    ".aif",
    ".flac",
    ".opus",
    ".ogg",
    ".oga",
    ".m4b",
    ".mp4",
    ".webm",
}
RATE = 16000
MAX_SEC = 75 * 60
MAX_BYTES = 600 << 20
MAX_JSON = 160 << 20


def folded(text):
    return unicodedata.normalize("NFKC", text).casefold()


def lexical(text):
    text = (
        unicodedata.normalize("NFKD", folded(text).replace("’", "'"))
        .encode("ascii", "ignore")
        .decode()
    )
    text = re.sub(r"(?m)^\s*[a-z\s()0-9/.-]{1,39}:\s*", "", text)
    return re.findall(r"[a-z0-9]+", text)


def grams(words, k=3):
    return {tuple(words[i : i + k]) for i in range(len(words) - k + 1)}


def slot(paper, part):
    return f"{paper}-P{part}" if part else paper + "-FULL"


def infer(name: str, seconds: float, hint: str = ""):
    """Infer an initial slot without silently turning a numbered track into a test."""
    text = folded(name.replace("\\", "/")).replace("–", "-").replace("—", "-")
    text = text[: text.rfind(".")] if "." in text.rsplit("/", 1)[-1] else text
    notes = []

    def unique(pattern, fallback=None):
        values = list(dict.fromkeys(re.findall(pattern, text, flags=re.I)))
        if len(values) > 1:
            notes.append("文件夹和文件名给出了冲突编号")
        return values[-1] if values else fallback

    field = "[\\s._/-]*"
    book = unique(
        r"(?:剑桥雅思|剑桥|劍橋|剑|劍|cambridge(?:[ _-]*ielts)?|camb?|book|ielts|(?:^|[^a-z])c)"
        + field
        + r"(1[89]|2[01])(?!\d)"
    )
    if not book:
        book = unique(r"(?:^|/)(1[89]|2[01])(?=[ _.\-/]|$)")
    b = (
        "ORIG"
        if re.search(r"(?:^|[^a-z])orig(?:inal)?(?=$|[_ .\-/]|t\d)", text)
        else ("C" + book if book else "")
    )
    t = unique(r"(?:^|[^a-z])t(?:est)?" + field + r"0*([1-4])(?!\d)") or unique(
        r"第?\s*0*([1-4])\s*套"
    )
    part = unique(r"(?:^|[^a-z])(?:p(?:art)?|s(?:ection)?)" + field + r"0*([0-4])(?!\d)") or unique(
        r"第?\s*0*([1-4])\s*(?:段|部分)"
    )
    track = unique(r"(?:^|[^a-z])(?:track|cd)" + field + r"0*(\d{1,2})(?!\d)")
    # Compact numeric convention, e.g. C20-1-3 or 20/01/03.
    triple = re.search(r"(?<!\d)(1[89]|2[01])[ _.\-/]+0*([1-4])[ _.\-/]+0*([1-4])(?:$|[^\d])", text)
    if triple and not t and not part:
        b, t, part = "C" + triple[1], triple[2], triple[3]
    if hint:
        base, _, test = hint.partition("-T")
        if (b and b != base) or (test and t and test != t):
            notes.append("文件名称与指定范围冲突")
        b = b or base
        t = t or test
    short = re.fullmatch(r"0*([1-4])", text.split("/")[-1])
    if not part and short and b and t and seconds < 17 * 60:
        part = short[1]
    if not part and (seconds > 17 * 60 or re.search(r"full|whole|整卷|全套", text)):
        part = "0"
    if not part and track:
        notes.append("仅有 Track 编号，未据此推算 Part")
    if part == "0" and seconds < 17 * 60:
        notes.append("标为整套但时长过短，请检查是否截断")
    if part and part != "0" and seconds > 17 * 60:
        notes.append("标为单段但时长接近整套，请核对")
    result = {
        "book": b or None,
        "test": int(t) if t else None,
        "part": int(part) if part is not None else None,
        "track": int(track) if track else None,
    }
    result["slot"] = slot(f"{b}-T{t}", int(part)) if b and t and part is not None else None
    return result, notes


def read_bank(path: Path):
    if path.is_dir():
        for p in sorted(path.glob("*/listening.json")):
            if not p.is_symlink() and p.stat().st_size <= MAX_JSON:
                yield p.parent.name, json.loads(p.read_text(encoding="utf8"))
        return
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as book:
            header = book.getinfo("bank.json")
            if header.file_size > MAX_JSON:
                raise ValueError("题库 JSON 超过读取上限")
            value = json.loads(book.read(header))
    elif path.stat().st_size <= MAX_JSON:
        value = json.loads(path.read_text(encoding="utf8"))
    else:
        raise ValueError("题库 JSON 超过读取上限")
    if isinstance(value, list):
        yield path.parent.name, value
    else:
        for paper in value["papers"]:
            yield paper["id"], paper["listening"]


class TranscriptIndex:
    def __init__(self, paths):
        self.items = {}
        self.titles = {}
        self.signatures = {}
        self.freq = Counter()
        for path in paths:
            for paper, parts in read_bank(path):
                self.titles[slot(paper, 0)] = " / ".join(str(p.get("title", "")) for p in parts)
                raw = [str(p.get("transcript", "")) for p in parts]
                self.signatures[slot(paper, 0)] = hashlib.sha256(
                    json.dumps(raw, ensure_ascii=False).encode()
                ).hexdigest()
                for part in parts:
                    self.signatures[slot(paper, int(part["n"]))] = hashlib.sha256(
                        str(part.get("transcript", "")).encode()
                    ).hexdigest()
                    self.titles[slot(paper, int(part["n"]))] = str(part.get("title", ""))
                    words = lexical(part.get("transcript", ""))
                    if len(words) < 20:
                        continue
                    ident = (paper, int(part["n"]))
                    self.items[ident] = grams(words)
        for phrases in self.items.values():
            self.freq.update(phrases)

    def closest(self, speech):
        phrases = grams(lexical(speech))
        if not self.items or len(phrases) < 8:
            return None
        ranked = []
        for ident, doc in self.items.items():
            overlap = phrases & doc
            # Repeated narrator instructions carry little or no identifying weight.
            weighted = sum(1 / self.freq[g] for g in overlap if self.freq[g] < 5)
            ranked.append((weighted / len(phrases), len(overlap), ident))
        ranked.sort(reverse=True)
        score, count, (paper, n) = ranked[0]
        margin = score - (ranked[1][0] if len(ranked) > 1 else 0)
        if count < 6 or score < 0.18 or margin < 0.10:
            return None
        return dict(paper=paper, part=n, score=round(score, 3), hits=count)


def phrases(text):
    clean = " ".join(lexical(text))
    markers = []
    checks = {
        "可能含纸笔版誊写提示": r"transfer (?:your |the )?answers|(?:ten|10) minutes? (?:in which )?to (?:copy|transfer|write|put)|answer sheets?",
        "可能已含两分钟检查提示": r"(?:two|2) minutes? (?:in which )?to (?:check|review|look (?:through|at)|go over)",
        "可能含重复播放或额外练习说明": r"(?:hear|play) (?:it|the recording|the section|each recording|each part) (?:twice|again)|repeat the recording|listen (?:to the recording )?again|second listening",
        "含考前说明或示例，请听开头确认": r"example has been done|audio test|sound check|adjust (?:the|your) volume|before the test|practice example",
    }
    for message, pattern in checks.items():
        if re.search(pattern, clean):
            markers.append(message)
    return markers


def samples(seconds: float, full: bool):
    window = min(seconds, 25.0)
    if seconds < 75:
        return [("片首", 0, window), ("片尾", max(0, seconds - window), seconds)]
    # Standalone parts often have a second 30–40 second pre-reading gap just
    # after halfway. Sample well inside each half, away from that gap.
    offsets = [0.10, 0.18, 0.35, 0.42, 0.59, 0.68, 0.83, 0.92] if full else [0.28, 0.74]
    result = [("片首", 0, window)]
    for frac in offsets:
        a = max(0, min(seconds - window, seconds * frac - window / 2))
        result.append(("正文", a, a + window))
    # Penultimate window catches instructions followed by a 30 s pause.
    if seconds > 130:
        result.append(("近结尾", seconds - 55, seconds - 30))
    result.append(("片尾", seconds - window, seconds))
    return result


def decide(matches, full):
    sequence = [(x["paper"], x["part"]) for x in matches if x]
    if not sequence:
        return None
    if full:
        if len({k[0] for k in sequence}) != 1:
            return None
        groups = list(dict.fromkeys(n for paper, n in sequence))
        if groups != [1, 2, 3, 4] or any(
            a[1] > b[1] for a, b in zip(sequence, sequence[1:], strict=False)
        ):
            return None
        return slot(sequence[0][0], 0)
    if len(sequence) < 2 or len(set(sequence)) != 1:
        return None
    return slot(*sequence[0])


def digest(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def audio_info(path: Path, pcm):
    args = [
        get_ffmpeg_exe(),
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        str(path.resolve()),
        "-t",
        str(MAX_SEC + 1),
        "-map",
        "0:a:0",
        "-ac",
        "1",
        "-ar",
        str(RATE),
        "-threads",
        "1",
        "-f",
        "s16le",
        "pipe:1",
    ]
    h = hashlib.sha256()
    size = 0
    peak = 0.0
    energy = 0.0
    first = None
    last = 0
    active_samples = 0
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
        while chunk := proc.stdout.read(1 << 16):
            size += len(chunk)
            h.update(chunk)
            if pcm is not None:
                pcm.write(chunk)
            window = np.frombuffer(chunk, dtype="<i2").astype(np.float32) / 32768.0
            peak = max(peak, float(np.max(np.abs(window), initial=0)))
            energy += float(np.sum(window**2, dtype=np.float64))
            # Locate the last active phrase, including files with recorded quiet check time.
            above = np.flatnonzero(np.abs(window) > 0.006)
            active_samples += len(above)
            if len(above):
                pos = size // 2 - len(window)
                if first is None:
                    first = pos + int(above[0])
                last = pos + int(above[-1]) + 1
        if proc.wait():
            raise ValueError("解码失败或文件截断")
    if not size:
        raise ValueError("没有可播放的音频流")
    duration = size / 2 / RATE
    if duration > MAX_SEC:
        raise ValueError("长度超过 75 分钟，请检查文件类型")
    if peak < 0.003 or energy / (size / 2) < 1e-8 or active_samples < min(RATE, size / 400):
        raise ValueError("音频为空或接近全静音")
    return {
        "seconds": round(duration, 3),
        "pcmDigest": h.hexdigest(),
        "peakDBFS": round(float(20 * np.log10(peak)), 2),
        "leadingQuietSec": round((first or 0) / RATE, 2),
        "trailingQuietSec": round(max(0, duration - last / RATE), 2),
    }


def evidence(model, pcm, index, seconds, full):
    info = []
    flags = []
    for kind, a, b in samples(seconds, full):
        pcm.seek(round(a * RATE) * 2)
        buf = pcm.read(round((b - a) * RATE) * 2)
        data = np.frombuffer(buf, dtype="<i2").astype(np.float32) / 32768.0
        if len(data) < RATE * 0.45 or np.max(np.abs(data)) < 0.003:
            continue
        transcript = " ".join(s.text.strip() for s in model.transcribe(data))
        flags.extend(phrases(transcript))
        info.append(
            {
                "start": round(a, 2),
                "end": round(b, 2),
                "where": kind,
                "match": index.closest(transcript),
            }
        )
    return info, list(dict.fromkeys(flags))


def files(inputs, logs):
    for base in inputs:
        if base.is_symlink():
            logs.append("已跳过符号链接 " + base.name)
            continue
        paths = sorted(base.rglob("*")) if base.is_dir() else [base]
        for local in paths:
            if not local.is_file() or local.is_symlink():
                continue
            label = local.relative_to(base.parent).as_posix() if base.is_dir() else local.name
            if not base.is_dir() and re.fullmatch(
                r"(?:C(?:18|19|20|21)|ORIG)-T[1-4]", base.parent.name, re.I
            ):
                label = base.parent.name + "/" + label
            if local.suffix.lower() in AUDIO:
                yield local, label
            elif local.suffix.lower() == ".zip":
                try:
                    with zipfile.ZipFile(local) as z:
                        batch = [
                            i
                            for i in z.infolist()
                            if not i.is_dir()
                            and PurePosixPath(i.filename).suffix.lower() in AUDIO
                            and not i.filename.startswith("__MACOSX/")
                        ]
                        if len(batch) > 500 or sum(i.file_size for i in batch) > 5 << 30:
                            logs.append("已跳过超大压缩包 " + label)
                            continue
                        for i in batch:
                            name = label + "/" + i.filename
                            if not 0 < i.file_size <= MAX_BYTES or i.flag_bits & 1:
                                logs.append("已跳过空文件、超大文件或加密条目 " + name)
                                continue
                            with tempfile.TemporaryDirectory() as d:
                                target = Path(d) / (
                                    "audio" + PurePosixPath(i.filename).suffix.lower()
                                )
                                with z.open(i) as r, target.open("wb") as w:
                                    shutil.copyfileobj(r, w)
                                yield target, name
                except (zipfile.BadZipFile, RuntimeError, NotImplementedError, OSError) as exc:
                    logs.append("无法读取压缩包 " + label + " · " + type(exc).__name__)


def inspect(path, name, hint, index, model):
    record = {"file": name, "status": "待核对", "warnings": []}
    size = path.stat().st_size
    if not 0 < size <= MAX_BYTES:
        raise ValueError("文件为空或超过 600 MiB")
    record.update(bytes=size, sha256=digest(path))
    with tempfile.TemporaryFile() as temp:
        record.update(audio_info(path, temp if model is not None else None))
        seconds = record["seconds"]
        guess, warn = infer(name, seconds, hint)
        record["nameHint"] = guess
        if index.titles.get(guess["slot"]):
            record["nameTopic"] = index.titles[guess["slot"]]
        if seconds < 90:
            warn.append("不足 90 秒，可能是片段或设备测试音")
        record["warnings"] = warn
        if record["trailingQuietSec"] >= 85:
            warn.append("尾部有较长安静时段，可能已经录入检查或誊写时间")
        if not model:
            record["status"] = "仅核对文件名和解码"
            return record
        active = (
            seconds - record["trailingQuietSec"] if record["trailingQuietSec"] > 10 else seconds
        )
        matches, flags = evidence(model, temp, index, active, seconds > 17 * 60)
        record["sampleChecks"] = matches
        warn.extend(flags)
        detected = decide([m["match"] for m in matches if m["where"] == "正文"], seconds > 17 * 60)
        record["speechHint"] = detected
        if detected:
            record["scriptHash"] = index.signatures[detected]
        if index.titles.get(detected):
            record["speechTopic"] = index.titles[detected]
        if not detected:
            warn.append("未取得足够且一致的原文匹配证据")
            return record
        paper, tag = detected.rsplit("-", 1)
        if not re.fullmatch(r"[A-Za-z0-9_-]{2,72}", paper):
            raise ValueError("题库中的试卷 ID 无效")
        b, _, t = paper.partition("-T")
        part = 0 if tag == "FULL" else int(tag[1:])
        if (
            (guess["book"] and guess["book"] != b)
            or (guess["test"] and str(guess["test"]) != t)
            or (guess["part"] is not None and guess["part"] != part)
        ):
            warn.append("语音与编号不符，可能错位")
            record["status"] = "编号冲突"
        elif not warn:
            record["status"] = "语音抽样匹配"
    return record


def run(opt):
    idx = TranscriptIndex(opt.bank)
    if opt.asr:
        if not idx.items:
            raise ValueError("使用语音核对时，请提供带听力原文的 --bank")
        from check_audio import recognizer

        model = recognizer(opt.asr)
    else:
        model = None
    sha_seen = {}
    pcm_seen = {}
    by_slot = {}
    log = []
    reports = []
    for path, name in files(opt.audio, log):
        try:
            row = inspect(path, name, opt.hint, idx, model)
            for db, key in ((sha_seen, "sha256"), (pcm_seen, "pcmDigest")):
                if row[key] in db:
                    row["duplicateOf"] = db[row[key]]
                    row["status"] = "重复音频"
                    row["warnings"].append("文件内容重复" if key == "sha256" else "解码后音频重复")
                    break
                db[row[key]] = name
            if row.get("speechHint") and "duplicateOf" not in row:
                s = row["speechHint"]
                if s in by_slot:
                    for conflict in (by_slot[s], row):
                        conflict["warnings"].append("同一位置有多个不同的候选文件")
                        conflict["status"] = "候选冲突"
                else:
                    by_slot[s] = row
        except (ValueError, OSError, RuntimeError) as exc:
            row = {"file": name, "status": "无法使用", "warnings": [str(exc)]}
        reports.append(row)
    report = {
        "checking": "语音抽样与文件核对" if model else "仅核对文件与解码，未检查语音内容",
        "notice": "抽样结果不证明录音来源或没有额外提示。请在训练前试听开头、各段交界和结尾。",
        "files": reports,
        "warnings": log,
    }
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "audio", nargs="+", type=Path, help="Local files, directories or ZIP archives"
    )
    parser.add_argument(
        "--hint", default="", help="Book/test hint for unnamed folders, e.g. C20-T1"
    )
    parser.add_argument(
        "--bank", action="append", default=[], type=Path, help="bank.json, bank zip or staging root"
    )
    parser.add_argument(
        "--asr", type=Path, help="Use local ggml-base.en.bin for transcript comparison"
    )
    parser.add_argument("--report", type=Path, help="Write to a NEW UTF-8 JSON report")
    args = parser.parse_args()
    if args.hint and not re.fullmatch(r"(?:ORIG|C(?:1[89]|2[01]))(?:-T[1-4])?", args.hint):
        parser.error("Invalid --hint, expected C20 or C20-T1")
    if any(not p.exists() for p in args.audio + args.bank):
        parser.error("One or more paths do not exist.")
    if args.report and args.report.exists():
        parser.error("Report already exists, choose another file.")
    report = run(args)
    body = json.dumps(report, ensure_ascii=False, indent=2)
    if args.report:
        with args.report.open("x", encoding="utf8") as fd:
            fd.write(body + "\n")
        for item in report["files"]:
            candidate = item.get("speechHint") or item.get("nameHint", {}).get("slot") or "未定位"
            topic = item.get("speechTopic") or item.get("nameTopic") or ""
            print(" · ".join(v for v in [item["status"], candidate, topic, item["file"]] if v))
        print(f"{len(report['files'])} 个音频条目。核查报告保存在 {args.report}")
    else:
        print(body)
