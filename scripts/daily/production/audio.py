"""Lossless segment timing, CBR encoding and independent decode checks."""

import math
import subprocess

from clips import SR, WORD, digest, voice
from imageio_ffmpeg import get_ffmpeg_exe

import numpy as np

BITRATE = 56000
LEAD = 0.28
TRAIL = 0.46


def n_words(segments):
    return sum(len(WORD.findall(row["text"])) for row in segments)


def spacing(segments, evidence, samples):
    """Use brief breath pauses, with a little more space after an evidence sentence."""
    words = n_words(segments)
    pauses = []
    unlocked = []
    for i, seg in enumerate(segments):
        if "gap" in seg:
            pause = float(seg["gap"])
        elif i + 1 == len(segments):
            pause = TRAIL
        else:
            change = segments[i + 1]["voice"] != seg["voice"]
            pause = 0.31 if change else 0.24
            if i in evidence:
                pause += 0.11
            if len(WORD.findall(seg["text"])) <= 4:
                pause -= 0.08
            if seg["text"].endswith("?") and change:
                pause -= 0.04
            unlocked.append(i)
        pauses.append(pause)
    # Aim for the natural range while retaining speakers' relative pacing.
    duration = samples / SR + LEAD + sum(pauses)
    wpm = words * 60 / duration
    if unlocked and not 145 <= wpm <= 156:
        target = 146 if wpm < 145 else 155
        extra = (words * 60 / target - duration) / len(unlocked)
        for i in unlocked:
            pauses[i] = max(0.14, pauses[i] + min(0.16, max(-0.07, extra)))
    gaps = [round(SR * gap) for gap in pauses]
    # At 24 kHz MP3 uses 576 samples per frame. With 1105 samples of
    # encoder+decoder delay, a final remainder of 1..46 can require more
    # than one frame of discard padding. Some readers trim only one frame.
    # Pad the final silence to the next half-frame in this narrow case.
    # Do not move any speech or relax the decoded sample count assertion.
    remainder = (round(LEAD * SR) + samples + sum(gaps)) % 576
    if 0 < remainder < 47:
        gaps[-1] += 288 - remainder
    return gaps


def commands():
    return [
        get_ffmpeg_exe(),
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-threads",
        "1",
        "-filter_threads",
        "1",
        "-filter_complex_threads",
        "1",
    ]


def encode_mp3(doc, clips, gaps, dest, day):
    args = [
        *commands(),
        "-y",
        "-f",
        "s16le",
        "-ar",
        str(SR),
        "-ac",
        "1",
        "-i",
        "pipe:0",
        "-c:a",
        "libmp3lame",
        "-threads",
        "1",
        "-b:a",
        str(BITRATE),
        "-compression_level",
        "1",
        "-write_xing",
        "1",
        "-id3v2_version",
        "3",
        "-metadata",
        f"title=Day {day} - {doc['title']}",
        "-metadata",
        "artist=IELTS TRAINER",
        "-metadata",
        "album=Daily Listening",
        "-metadata",
        "comment=Original English practice. Locally synthesised voices.",
        "-metadata",
        f"track={int(day)}/42",
        str(dest),
    ]
    pos = round(LEAD * SR)
    with subprocess.Popen(args, stdin=subprocess.PIPE) as proc:
        with proc.stdin as stream:
            stream.write(b"\0\0" * pos)
            for segment, (path, info), end_gap in zip(doc["segments"], clips, gaps, strict=True):
                segment["start"] = round(pos / SR, 6)
                stream.write(path.read_bytes())
                pos += info["samples"]
                segment["end"] = round(pos / SR, 6)
                stream.write(b"\0\0" * end_gap)
                pos += end_gap
        if proc.wait():
            raise ValueError(f"Encoding failed, day {day}")
    doc["duration"] = round(pos / SR, 6)


def read_pcm(path, rate=SR):
    payload = subprocess.run(
        [
            *commands(),
            "-i",
            str(path.resolve()),
            "-map",
            "0:a:0",
            "-threads",
            "1",
            "-ac",
            "1",
            "-ar",
            str(rate),
            "-f",
            "s16le",
            "pipe:1",
        ],
        check=True,
        stdout=subprocess.PIPE,
    ).stdout
    return np.frombuffer(payload, dtype="<i2")


def mp3_header(path):
    """Read each MPEG-2 Audio Layer III frame. No external ffprobe required."""
    data = path.read_bytes()
    offset = 0
    if data.startswith(b"ID3"):
        size = 0
        for b in data[6:10]:
            size = size * 128 + (b & 127)
        offset = 10 + size
    frames = 0
    while offset < len(data):
        header = int.from_bytes(data[offset : offset + 4], "big")
        if header >> 21 != 0x7FF or (header >> 17) & 15 != 9:
            raise ValueError(f"Unexpected MPEG frame header at byte {offset}")
        kbps = (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0)[
            (header >> 12) & 15
        ]
        rate = (22050, 24000, 16000, 0)[(header >> 10) & 3]
        # LAME's non-audio Info frame may use a larger header slot.
        info = frames == 0 and data[offset + 13 : offset + 17] in (b"Info", b"Xing")
        if (
            not kbps
            or (not info and kbps * 1000 != BITRATE)
            or rate != SR
            or (header >> 6) & 3 != 3
        ):
            raise ValueError(f"Not a {BITRATE}-bit/s, {SR}-Hz mono MP3")
        offset += 72000 * kbps // rate + ((header >> 9) & 1)
        frames += 1
    if offset != len(data) or frames < 2:
        raise ValueError("Missing or incomplete MP3 data")
    return frames


def verify(doc, audio, original):
    """Check all speech, including pauses and every answer's proof index."""
    frames = mp3_header(audio)
    segments = doc["segments"]
    pcm = read_pcm(audio)
    if round(doc["duration"] * SR) != len(pcm):
        raise ValueError("Decoded samples and manifest duration disagree")
    if len(segments) != len(original["segments"]):
        raise ValueError("Stale segment list")
    plain = {k: v for k, v in doc.items() if k != "duration"}
    plain["segments"] = [
        {k: v for k, v in s.items() if k not in ("start", "end")} for s in segments
    ]
    if plain != original:
        raise ValueError("The timed lesson differs from its source")
    levels = []
    rates = []
    pauses = []
    last = 0
    for i, seg in enumerate(segments):
        start, end = round(seg["start"] * SR), round(seg["end"] * SR)
        if not last <= start < end <= len(pcm):
            raise ValueError(f"Cue {i} is not sequential or in range")
        signal = pcm[start:end].astype(np.float32) / 32768
        rms = 20 * math.log10(float(np.sqrt(np.mean(signal**2))) + 1e-12)
        rate = len(WORD.findall(seg["text"])) * 60 * SR / (end - start)
        if not -38 < rms < -10:
            raise ValueError(f"Missing, faint or loud cue {i}, {rms:.2f} dBFS")
        levels.append(round(rms, 3))
        rates.append(round(rate, 1))
        pauses.append((last, start))
        last = end
    pauses.append((last, len(pcm)))
    # Ignore 40 ms on either side of compressed clip boundaries.
    guard = round(0.04 * SR)
    for start, end in pauses:
        if end - start > 2 * guard and np.max(np.abs(pcm[start + guard : end - guard])) > 150:
            raise ValueError("Unexpected signal in an inter-phrase pause")
    peak = max(-int(pcm.min()), int(pcm.max())) / 32768
    if not 0.05 < peak < 1:
        raise ValueError(f"Invalid track peak {peak}")
    words = n_words(segments)
    if not all(0 <= q["proof"] < len(segments) for q in doc["items"]):
        raise ValueError("An answer has no timed evidence")
    return {
        "mp3Sha256": voice.sha(audio),
        "pcmSha256": digest(memoryview(pcm).cast("B")),
        "mp3Bytes": audio.stat().st_size,
        "frames": frames,
        "sampleRate": SR,
        "bitrate": BITRATE,
        "channels": 1,
        "samples": len(pcm),
        "duration": doc["duration"],
        "wordCount": words,
        "wpm": round(60 * words / doc["duration"], 2),
        "roles": sorted({s["voice"] for s in segments}),
        "cues": len(segments),
        "proofCount": len(doc["items"]),
        "peakDBFS": round(20 * math.log10(peak), 3),
        "minRmsDBFS": min(levels),
        "maxRmsDBFS": max(levels),
        "fastOrSlowCues": [i for i, v in enumerate(rates) if v < 78 or v > 229],
    }
