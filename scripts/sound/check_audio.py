"""Decode the MP3 tracks and audit all original cues. --asr optionally compares offline speech recognition."""

import argparse
import difflib
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from imageio_ffmpeg import get_ffmpeg_exe
from synthesise import sha

ASR_SHA = "a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002"


def decode(audio, rate=24_000):
    data = subprocess.run(
        [
            get_ffmpeg_exe(),
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-i",
            str(audio),
            "-map",
            "0:a:0",
            "-ac",
            "1",
            "-ar",
            str(rate),
            "-f",
            "f32le",
            "-",
        ],
        stdout=subprocess.PIPE,
        check=True,
    )
    return np.frombuffer(data.stdout, dtype="<f4")


def check(meta, track):
    assert track.stat().st_size == meta["fileBytes"] and sha(track) == meta["sha256"]
    rate = meta["sampleRate"]
    y = decode(track, rate)
    assert len(y) == meta["samples"] and np.isfinite(y).all()
    peak = float(np.max(np.abs(y)))
    assert 0.05 < peak < 0.999, (track, peak)
    levels = []
    gaps = []
    prev = 0
    for cue in meta["segments"]:
        a, b = [round(cue[k] * rate) for k in ("start", "end")]
        assert prev <= a < b <= len(y), (track, cue)
        segment = y[a:b]
        level = 20 * np.log10(float(np.sqrt(np.mean(segment**2))) + 1e-12)
        assert -38 < level < -10, (track, cue, level)
        levels.append(level)
        if a - prev > 15 * rate:
            assert np.max(np.abs(y[prev + rate : a - rate])) < 0.002
            gaps.append(round((a - prev) / rate, 3))
        prev = b
    if len(y) - prev > 15 * rate:
        gaps.append(round((len(y) - prev) / rate, 3))
    assert gaps == {1: [28, 27, 30], 2: [30, 30, 30], 3: [35, 35, 30], 4: [55]}[meta["n"]], gaps
    assert len(y) - prev <= rate * 0.6 if meta["n"] == 4 else True
    result = dict(
        n=meta["n"],
        seconds=meta["seconds"],
        words=meta["words"],
        bytes=meta["fileBytes"],
        cues=len(levels),
        longPauses=gaps,
        peakDBFS=round(20 * np.log10(peak), 3),
        quietestCueRMS=round(min(levels), 3),
        loudestCueRMS=round(max(levels), 3),
        sha256=meta["sha256"],
    )
    print(json.dumps(result, ensure_ascii=False), flush=True)
    return result


def recognizer(path):
    if not path.is_file() or sha(path) != ASR_SHA:
        raise RuntimeError("Missing or invalid ggml-base.en.bin file. See README.md.")
    from pywhispercpp.model import Model

    return Model(
        str(path.resolve()),
        n_threads=1,
        context_params=dict(use_gpu=False),
        language="en",
        no_context=True,
        print_progress=False,
        print_realtime=False,
        print_timestamps=False,
        temperature=0.0,
        temperature_inc=0.0,
        redirect_whispercpp_logs_to=None,
    )


def asr_batch(model, track, meta, folder):
    y = decode(track, 16_000)

    def blocks():
        chunks = []
        for i, cue in enumerate(meta["segments"]):
            if chunks and (
                cue["end"] - chunks[0][1]["start"] > 27 or cue["start"] - chunks[-1][1]["end"] > 1.0
            ):
                yield chunks
                chunks = []
            chunks.append((i + 1, cue))
        if chunks:
            yield chunks

    results = []
    for group in blocks():
        start = round(group[0][1]["start"] * 16000)
        end = round(group[-1][1]["end"] * 16000)
        expected = " ".join(c["text"] for i, c in group)
        samples = np.pad(y[start:end], (3000, 3800))
        heard = " ".join(s.text.strip() for s in model.transcribe(samples))
        x = re.findall(r"[a-z0-9]+", expected.lower())
        z = re.findall(r"[a-z0-9]+", heard.lower())
        op = difflib.SequenceMatcher(a=x, b=z, autojunk=False).get_opcodes()
        changes = [
            (" ".join(x[i:j]), " ".join(z[k:stop])) for tag, i, j, k, stop in op if tag != "equal"
        ]
        data = {
            "from": group[0][0],
            "to": group[-1][0],
            "expected": expected,
            "recognised": heard,
            "inspect": changes,
        }
        print(f"Part {meta['n']}, cues {data['from']}–{data['to']} | {changes}", flush=True)
        results.append(data)
    (folder / f"p{meta['n']}.asr.json").write_text(
        json.dumps(results, indent=2, ensure_ascii=False), encoding="utf8"
    )
    return results


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--cache", type=Path, required=True)
    ap.add_argument("--output", type=Path, required=True)
    ap.add_argument(
        "--asr",
        action="store_true",
        help="Use local base.en for a second pass. This does not edit answer keys.",
    )
    ap.add_argument("--parts", nargs="+", type=int, choices=[1, 2, 3, 4], default=[1, 2, 3, 4])
    args = ap.parse_args()
    checks = []
    engine = None
    for n in args.parts:
        metadata = json.loads((args.cache / f"part{n}.meta.json").read_text(encoding="utf8"))
        track = args.output / f"p{n}.mp3"
        checks.append(check(metadata, track))
        if args.asr:
            if engine is None:
                engine = recognizer(args.cache / "ggml-base.en.bin")
            asr_batch(engine, track, metadata, args.cache)
    assert len({c["sha256"] for c in checks}) == len(checks)
    if sorted(args.parts) == [1, 2, 3, 4]:
        (args.cache / "audit.json").write_text(
            json.dumps(checks, indent=2, ensure_ascii=False), encoding="utf8"
        )
