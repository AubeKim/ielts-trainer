"""Resumable, single-threaded local speech synthesis for the daily listening scripts."""

import hashlib
import json
import os
import re
import sys
from pathlib import Path

for variable in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "NUMEXPR_NUM_THREADS",
    "VECLIB_MAXIMUM_THREADS",
):
    os.environ[variable] = "1"

HERE = Path(__file__).resolve().parent
SOUND = HERE.parents[1] / "sound"
SOURCE = HERE.parent / "listening"
sys.path.insert(0, str(SOUND))
sys.dont_write_bytecode = True

import synthesise as voice  # noqa: E402

SR = voice.SR
ENGINE_HASH = voice.sha(SOUND / "synthesise.py")
PROFILES = voice.PROFILES.copy()
# Base tempo calibrated by character. Keep the same timbres across the series.
SPEED = {"R": 0.765, "H": 0.80, "N": 0.855, "T": 0.965, "M": 0.825, "J": 0.875, "L": 0.855}
WORD = re.compile(r"[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*")


def encode(data):
    return json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False).encode("utf-8") + b"\n"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write(path, data):
    path.parent.mkdir(exist_ok=True, parents=True)
    pending = path.with_suffix(path.suffix + ".tmp")
    pending.write_bytes(data)
    pending.replace(path)


def source(source_bytes):
    doc = json.loads(source_bytes)
    segments = doc["segments"]
    items = doc["items"]
    if not segments or len(items) != 6:
        raise ValueError("Expected speech segments and six questions")
    for n, seg in enumerate(segments, 1):
        if seg.get("voice") not in SPEED or not WORD.search(seg["text"]):
            raise ValueError(f"Unknown voice or empty text in segment {n}")
        if "gap" in seg and not 0 <= seg["gap"] <= 60:
            raise ValueError(f"Invalid pause in segment {n}")
        if "spoken" in seg and not WORD.search(seg["spoken"]):
            raise ValueError(f"Invalid pronunciation override in segment {n}")
    for n, item in enumerate(items, 1):
        if not isinstance(item["proof"], int) or not 0 <= item["proof"] < len(segments):
            raise ValueError(f"Evidence out of range at question {n}")
    return doc


class Clips:
    def __init__(self, models, folder):
        self.models = models
        self.cache = folder / ".clips"
        self.engine = None
        self.count = 0

    def clip(self, segment, factor=1.0):
        role = segment["voice"]
        text = segment["text"]
        spoken = (segment.get("spoken") or text).replace("’", "'").replace("—", ", ")
        speed = round(SPEED[role] * factor, 4)
        profile = (*PROFILES[role][:4], speed)
        voice.PROFILES[role] = profile
        key = digest(encode([ENGINE_HASH, voice.DIGESTS, role, profile, spoken]))
        path = self.cache / (key + ".pcm")
        note = path.with_suffix(".json")
        if path.is_file() and note.is_file():
            try:
                meta = json.loads(note.read_bytes())
                if path.stat().st_size == meta["samples"] * 2 and voice.sha(path) == meta["sha256"]:
                    return path, meta
            except (KeyError, ValueError, OSError):
                pass
        if self.engine is None:
            self.engine = voice.Engine(self.models)
        data, phonemes = self.engine.render(voice.Line(role, text, 0, spoken))
        samples = len(data) // 2
        if len(data) % 2 or not SR * 0.20 < samples < SR * 80:
            raise ValueError(f"Implausible clip for {role}, {text}")
        meta = {"sha256": digest(data), "samples": samples, "speed": speed, "phonemes": phonemes}
        write(path, data)
        write(note, encode(meta))
        self.count += 1
        return path, meta

    def group(self, day, segments, factor=1.0):
        clips = []
        for i, segment in enumerate(segments, 1):
            previous = self.count
            path, info = self.clip(segment, factor)
            if previous != self.count:
                print(
                    f"{day} · {i:02}/{len(segments):02} · {segment['voice']} · {info['samples'] / SR:5.2f}s",
                    flush=True,
                )
            clips.append((path, info))
        return clips
