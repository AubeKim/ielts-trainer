"""Resumable local rendering and verification of daily listening lessons."""

import argparse
import copy
import json
import time
from pathlib import Path

from audio import BITRATE, LEAD, encode_mp3, n_words, spacing, verify
from clips import SOURCE, SR, Clips, digest, encode, source, voice, write


def paths(out, day):
    return out / f"{day}.mp3", out / f"{day}.json", out / ".audit" / f"{day}.json"


def complete(out, day, raw):
    audio, timed, meta = paths(out, day)
    try:
        log = json.loads(meta.read_bytes())
        return (
            log["sourceSha256"] == digest(raw)
            and log["bitrate"] == BITRATE
            and log["mp3Sha256"] == voice.sha(audio)
            and log["jsonSha256"] == voice.sha(timed)
        )
    except (OSError, ValueError, KeyError):
        return False


def render(engine, out, path, raw):
    day = path.stem
    doc = source(raw)
    original = copy.deepcopy(doc)
    segments = doc["segments"]
    proofs = {q["proof"] for q in doc["items"]}
    words = n_words(segments)
    factor = 1.0
    best = None
    for _attempt in range(3):
        clips = engine.group(day, segments, factor)
        frames = sum(entry["samples"] for _, entry in clips)
        gaps = spacing(segments, proofs, frames)
        wpm = 60 * words / (LEAD + (frames + sum(gaps)) / SR)
        if best is None or abs(wpm - 150) < abs(best[0] - 150):
            best = (wpm, clips, gaps, factor)
        if 140 <= wpm <= 160:
            break
        factor = round(max(0.84, min(1.18, factor * 150 / wpm)), 3)
        print(f"{day} · adjusting voice pacing after {wpm:.1f} WPM", flush=True)
    _, clips, gaps, factor = best
    audio, timed, meta = paths(out, day)
    pending = out / f".{day}.tmp.mp3"
    encode_mp3(doc, clips, gaps, pending, day)
    result = verify(doc, pending, original)
    body = encode(doc)
    if path.read_bytes() != raw:
        print(day, "source changed, retrying", flush=True)
        return
    result.update(day=day, sourceSha256=digest(raw), jsonSha256=digest(body), speedFactor=factor)
    pending.replace(audio)
    write(timed, body)
    write(meta, encode(result))
    print(
        f"READY {day} · {result['duration']:.2f}s · {result['cues']} cues · {result['wpm']} WPM",
        flush=True,
    )


def check_audit(row, decoded):
    differences = [k for k, value in decoded.items() if row.get(k) != value]
    if not differences:
        return
    if differences == ["pcmSha256"]:
        pairs = json.loads(Path(__file__).with_name("decoder-hashes.json").read_bytes())
        pair = pairs.get(decoded["mp3Sha256"])
        if pair == [row.get("pcmSha256"), decoded["pcmSha256"]]:
            print(row["day"], "verified alternate Linux decoder digest")
            return
    raise ValueError(f"{row['day']} verification mismatch: {differences}")


def main(opt):
    out = opt.output
    out.mkdir(exist_ok=True, parents=True)
    engine = Clips(opt.models, out)
    days = [f"{n:02d}" for n in opt.days]
    stop = time.monotonic() + opt.wait
    seen = {}
    while True:
        pending = []
        rows = []
        for day in days:
            path = opt.source / f"{day}.json"
            if not path.is_file():
                pending.append(day)
                continue
            raw = path.read_bytes()
            if not opt.verify and not complete(out, day, raw):
                render(engine, out, path, raw)
            if not complete(out, day, raw):
                pending.append(day)
                continue
            audio, timed, meta = paths(out, day)
            row = json.loads(meta.read_bytes())
            if opt.verify:
                check = verify(json.loads(timed.read_bytes()), audio, source(raw))
                check_audit(row, check)
                # Duplicate detection must compare PCM decoded on this host.
                row["pcmSha256"] = check["pcmSha256"]
                print(day, "verified", row["wpm"], "WPM")
            for key in ("pcmSha256", "mp3Sha256"):
                if seen.setdefault(row[key], day) != day:
                    raise ValueError(f"Duplicated recording {day} and {seen[row[key]]}")
            rows.append(row)
        if not pending and all(
            complete(out, d, (opt.source / f"{d}.json").read_bytes()) for d in days
        ):
            print(
                "COMPLETE",
                len(rows),
                "recordings",
                sum(r["cues"] for r in rows),
                "cues",
                sum(r["proofCount"] for r in rows),
                "proofs",
                round(sum(r["duration"] for r in rows), 2),
                "seconds",
            )
            print(
                "Outside 140–160 WPM",
                [(r["day"], r["wpm"]) for r in rows if not 140 <= r["wpm"] <= 160],
            )
            return
        if opt.verify or (pending and time.monotonic() >= stop):
            raise SystemExit("Missing or stale lessons: " + ", ".join(pending))
        if pending:
            time.sleep(5)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--models", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--source", type=Path, default=SOURCE)
    p.add_argument("--days", type=int, nargs="+", default=list(range(1, 43)))
    p.add_argument("--wait", type=int, default=0, help="Seconds to wait for late scripts")
    p.add_argument("--verify", action="store_true", help="Verify all outputs, no synthesis")
    main(p.parse_args())
