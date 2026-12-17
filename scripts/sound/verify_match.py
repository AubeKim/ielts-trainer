"""Reproduce the local retrieval and audio regression checks with original audio only.

Examples, from the project root:
    python scripts/sound/verify_match.py
    python scripts/sound/verify_match.py --bank work/private.zip --asr work/speech/ggml-base.en.bin

--bank only adds local searchable transcripts as candidates. It never writes out their text.
"""

import argparse
import subprocess
import tempfile
import zipfile
from pathlib import Path

from check_audio import recognizer
from imageio_ffmpeg import get_ffmpeg_exe
from match_audio import TranscriptIndex, inspect, lexical, read_bank


def index_tests(banks, index):
    unique = {}
    for bank in banks:
        for paper, parts in read_bank(bank):
            for part in parts:
                words = lexical(part.get("transcript", ""))
                key = (paper, part["n"])
                if key in unique and words != unique[key]:
                    raise ValueError(f"{key} 有多个不同的原文版本，请只保留一个")
                unique[key] = words
    for drop in (False, True):
        tried = 0
        missed = []
        for (paper, number), words in unique.items():
            for fraction in (0.18, 0.43, 0.75):
                start = int(len(words) * fraction)
                sample = words[start : start + 59]
                if drop:
                    sample = [word for n, word in enumerate(sample) if n % 7]
                guess = index.closest(" ".join(sample))
                tried += 1
                if not guess or (guess["paper"], guess["part"]) != (paper, number):
                    missed.append((paper, number, fraction))
        print("每七个词删除一个" if drop else "原文片段", tried - len(missed), "/", tried)
        if missed:
            raise AssertionError(f"未能定位的片段，按试卷、Part 和原文相对位置列出 {missed}")


def encode(target, sources, *, short=False):
    args = [get_ffmpeg_exe(), "-nostdin", "-v", "error", "-n"]
    for source in sources:
        args += ["-i", str(source)]
    if short:
        args += ["-t", "11"]
    else:
        streams = "".join(f"[{i}:a:0]" for i in range(len(sources)))
        args += [
            "-filter_complex",
            streams + f"concat=n={len(sources)}:v=0:a=1[all]",
            "-map",
            "[all]",
        ]
    subprocess.run([*args, "-vn", "-threads", "1", str(target)], check=True)


def audio_tests(root, original, index, weights):
    tracks = []
    with zipfile.ZipFile(original) as book:
        for n in range(1, 5):
            item = book.getinfo(f"audio/ORIG-T1/p{n}.mp3")
            if not 10000 < item.file_size < 60 << 20:
                raise ValueError("原创录音文件尺寸异常")
            track = root / f"p{n}.mp3"
            track.write_bytes(book.read(item))
            tracks.append(track)

    for ext in (
        "mp3",
        "m4a",
        "aac",
        "wav",
        "ogg",
        "flac",
        "opus",
        "aiff",
        "webm",
        "mp4",
    ):
        fragment = root / f"Cambridge IELTS 20 Test 1 Part 3.{ext}"
        encode(fragment, tracks[:1], short=True)
        row = inspect(fragment, fragment.name, "", index, None)
        assert row["nameHint"]["slot"] == "C20-T1-P3" and abs(row["seconds"] - 11) < 0.25
        print("片段解码通过", ext, row["seconds"])

    if weights:
        whole = root / "ORIG-T1.mp3"
        encode(whole, tracks)
        model = recognizer(weights)
        cases = [(p, "ORIG-T1/" + p.name, f"P{n}") for n, p in enumerate(tracks, 1)]
        cases += [(whole, whole.name, "FULL"), (tracks[1], "C20-T1-P1.mp3", "P2")]
        for track, label, expected in cases:
            row = inspect(track, label, "", index, model)
            print(label, row["status"], row.get("speechHint"), flush=True)
            assert row["speechHint"] == f"ORIG-T1-{expected}", row
            assert row["status"] == ("编号冲突" if label.startswith("C20") else "语音抽样匹配")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original", type=Path, default=Path("public/original.zip"))
    parser.add_argument("--bank", type=Path, action="append", default=[])
    parser.add_argument("--asr", type=Path)
    opt = parser.parse_args()
    sources = [opt.original, *opt.bank]
    candidates = TranscriptIndex(sources)
    index_tests(sources, candidates)
    with tempfile.TemporaryDirectory() as working:
        audio_tests(Path(working), opt.original, candidates, opt.asr)
