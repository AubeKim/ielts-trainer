"""Rebuild the four *original* English practice tracks locally. No text is uploaded.

CLI (see README.md for model files):
    python synthesise.py --cache ./tmp/speech --output ./tmp/ORIG-T1
Generated cue positions come from the sample count before MP3 gapless encoding.
"""

import argparse
import dataclasses
import hashlib
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from imageio_ffmpeg import get_ffmpeg_exe

HERE = Path(__file__).resolve().parent
SR = 24_000
MODEL = "kokoro-v1.0.onnx"
VOICES = "voices-v1.0.bin"
DIGESTS = {
    MODEL: "beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a",
    VOICES: "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
# Role, primary voice, complement, share of primary and relative speed.
PROFILES = {
    "N": ("Announcer", "bf_isabella", "bf_emma", 0.65, 0.845),
    "T": ("Tom", "bm_george", "bm_fable", 0.85, 0.985),
    "H": ("Helen", "af_heart", "af_kore", 0.84, 0.78),
    "R": ("Ruth", "bf_emma", "bf_lily", 0.86, 0.755),
    "M": ("Maya", "af_bella", "af_heart", 0.72, 0.895),
    "J": ("James", "bm_daniel", "bm_george", 0.64, 0.93),
    "L": ("Lecturer", "bm_fable", "bm_lewis", 0.85, 0.81),
}


@dataclasses.dataclass
class Line:
    who: str
    text: str
    gap: float
    spoken: str


def source(n):
    rows = (HERE / f"part{n}.txt").read_text(encoding="utf8").splitlines()
    for row in rows:
        if not row.strip() or row.lstrip().startswith("#"):
            continue
        who, text, gap, spoken = (row.split("|") + ["", ""])[:4]
        if who not in PROFILES or not text:
            raise ValueError(f"Bad role or empty text: {row}")
        yield Line(who, text, float(gap or -1), spoken or text)


def sha(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def id_for(line):
    role, a, b, mix, speed = PROFILES[line.who]
    params = ("original-v1", MODEL, a, b, mix, speed, line.spoken)
    return hashlib.sha256(json.dumps(params, ensure_ascii=False).encode()).hexdigest()[:26]


class Engine:
    """One local session. The release-v1.1 export expects speed in float32."""

    def __init__(self, path):
        from kokoro_onnx.tokenizer import Tokenizer
        from onnxruntime import InferenceSession, SessionOptions

        for filename, checksum in DIGESTS.items():
            f = path / filename
            if not f.is_file() or sha(f) != checksum:
                raise RuntimeError(f"Missing model file or invalid SHA-256: {f}. See README.md.")
        opt = SessionOptions()
        opt.log_severity_level = 3
        opt.intra_op_num_threads = 1
        opt.inter_op_num_threads = 1
        opt.enable_mem_pattern = False
        opt.enable_cpu_mem_arena = False
        self.ses = InferenceSession(
            str(path / MODEL), sess_options=opt, providers=["CPUExecutionProvider"]
        )
        self.voices = np.load(path / VOICES, allow_pickle=False)
        self.tokenizer = Tokenizer()
        self.styles = {}

    def render(self, line):
        role, a, b, mix, speed = PROFILES[line.who]
        ph = self.tokenizer.phonemize(line.spoken, "en-gb" if a[0] == "b" else "en-us")
        ids = self.tokenizer.tokenize(ph)
        if not 1 <= len(ids) < 510:
            raise ValueError(f"Unexpected length {len(ids)}: {line.spoken}")
        if line.who not in self.styles:
            self.styles[line.who] = self.voices[a] * mix + self.voices[b] * (1 - mix)
        y = self.ses.run(
            None,
            {
                "input_ids": np.array([[0, *ids, 0]], dtype=np.int64),
                "style": self.styles[line.who][len(ids)].reshape(1, -1).astype(np.float32),
                "speed": np.array([speed], dtype=np.float32),
            },
        )[0].reshape(-1)
        if not np.all(np.isfinite(y)) or np.max(np.abs(y)) < 0.005:
            raise ValueError(f"Invalid audio for {line.spoken!r}")
        # Leave breathing room on either side of the voiced interval.
        frame = SR // 100
        level = np.sqrt(np.mean(y[: len(y) // frame * frame].reshape(-1, frame) ** 2, axis=1))
        active = np.flatnonzero(level > max(0.00115, level.max() * 0.006))
        i = max(0, (active[0] - 7) * frame)
        j = min(len(y), (active[-1] + 12) * frame)
        y = y[i:j].copy()
        # Gentle speech leveling, not silence normalization.
        rms = np.sqrt(np.mean(level[level > max(0.004, level.max() * 0.03)] ** 2))
        y *= np.clip(0.090 / rms, 0.5, 2.1)
        y[:96] *= np.linspace(0, 1, 96)
        y[-96:] *= np.linspace(1, 0, 96)
        idx = np.abs(y) > 0.64
        y[idx] = np.sign(y[idx]) * (0.64 + 0.16 * np.tanh((np.abs(y[idx]) - 0.64) / 0.16))
        return np.round(y * 32767).astype("<i2").tobytes(), ph


def render(n, opt, engine):
    lines = list(source(n))
    if not lines or lines[-1].who != "N":
        raise ValueError(f"Incomplete part {n}")
    clips = opt.cache / "clips"
    clips.mkdir(parents=True, exist_ok=True)
    opt.output.mkdir(parents=True, exist_ok=True)
    timings = []
    voices = []
    pos = 0
    assembled = []
    wordcount = 0
    for i, line in enumerate(lines):
        name = PROFILES[line.who][0]
        uid = id_for(line)
        clip = clips / (uid + ".s16")
        phon = clips / (uid + ".ipa")
        if not clip.exists() or not phon.exists() or clip.stat().st_size == 0:
            if engine is None:
                engine = Engine(opt.cache)
            samples, phones = engine.render(line)
            # Atomic cache write for resumable builds.
            tmp = clip.with_suffix(".tmp")
            tmp.write_bytes(samples)
            tmp.replace(clip)
            phon.write_text(phones, encoding="utf8")
            print(
                f"P{n} {i + 1:3}/{len(lines)}  {name:<10} {len(samples) / 2 / SR:4.2f}s  {line.text}",
                flush=True,
            )
        words = len(re.findall(r"\b[\w'-]+", line.text))
        wordcount += words
        if clip.stat().st_size % 2 or clip.stat().st_size < SR * 0.15:
            raise ValueError(f"Truncated clip: {clip}")
        if i == 0:
            pos = round(0.32 * SR)
            assembled.append(pos)
        start = round(pos / SR, 4)
        pos += clip.stat().st_size // 2
        assembled.append(clip)
        end = round(pos / SR, 4)
        timings.append(dict(start=start, end=end, text=line.text))
        voices.append(
            dict(
                who=name,
                uid=uid,
                phones=phon.read_text(encoding="utf8"),
                words=words,
                **timings[-1],
            )
        )
        gap = line.gap
        if gap < 0:
            if i + 1 == len(lines):
                gap = 0.55
            elif line.who == "N":
                gap = 0.48
            elif lines[i + 1].who != line.who:
                gap = 0.29
            elif words <= 3:
                gap = 0.13
            elif line.who in "RL":
                gap = 0.33
            else:
                gap = 0.25
        silence = round(gap * SR)
        pos += silence
        assembled.append(silence)
    ffmpeg = get_ffmpeg_exe()
    out = opt.output / f"p{n}.mp3"
    tmp = opt.output / f"p{n}.pending.mp3"
    args = [
        ffmpeg,
        "-y",
        "-loglevel",
        "error",
        "-f",
        "s16le",
        "-ar",
        str(SR),
        "-ac",
        "1",
        "-i",
        "pipe:0",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "64k",
        "-compression_level",
        "1",
        "-write_xing",
        "1",
        "-id3v2_version",
        "3",
        "-metadata",
        f"title=Original mock 1 - Listening Part {n} (synthetic)",
        "-metadata",
        "artist=IELTS TRAINER",
        "-metadata",
        "album=Original Practice 1",
        "-metadata",
        "comment=Original script. Local synthetic English speech. No final checking interval.",
        "-metadata",
        f"track={n}/4",
        str(tmp),
    ]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as proc:
        for chunk in assembled:
            proc.stdin.write(b"\x00\x00" * chunk if isinstance(chunk, int) else chunk.read_bytes())
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError(f"MP3 encoder failed for part {n}")
    # Ensure number of decoded audio samples agrees with all timing data.
    total = 0
    with subprocess.Popen(
        [
            ffmpeg,
            "-loglevel",
            "error",
            "-i",
            str(tmp),
            "-f",
            "s16le",
            "-ar",
            str(SR),
            "-ac",
            "1",
            "-",
        ],
        stdout=subprocess.PIPE,
    ) as proc:
        while chunk := proc.stdout.read(1 << 16):
            total += len(chunk)
        if proc.wait() or total != 2 * pos:
            raise RuntimeError(f"Decoded audio mismatch for part {n}. {total / 2} != {pos}")
    tmp.replace(out)
    info = {
        "n": n,
        "sha256": sha(out),
        "fileBytes": out.stat().st_size,
        "sampleRate": SR,
        "samples": pos,
        "seconds": round(pos / SR, 4),
        "words": wordcount,
        "segments": voices,
    }
    (opt.cache / f"part{n}.meta.json").write_text(
        json.dumps(info, ensure_ascii=False, indent=2), encoding="utf8"
    )
    print(
        f"Part {n}: {pos / SR:.2f} seconds, {wordcount} words and {len(timings)} cues.", flush=True
    )
    return engine


def config():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--cache", type=Path, required=True, help="Model directory and local per-line cache"
    )
    parser.add_argument(
        "--output", type=Path, required=True, help="Private staging directory named ORIG-T1"
    )
    parser.add_argument("--parts", nargs="+", type=int, choices=[1, 2, 3, 4], default=[1, 2, 3, 4])
    return parser.parse_args()


if __name__ == "__main__":
    args = config()
    engine = None
    for part in args.parts:
        engine = render(part, args, engine)
