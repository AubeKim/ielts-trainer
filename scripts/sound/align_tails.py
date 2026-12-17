"""Re-encode only legacy short MP3 terminal packets, using the original PCM.
The source is read-only. Produce separate files and a before/after audit.
"""
from pathlib import Path
import argparse
import json
import subprocess
from imageio_ffmpeg import get_ffmpeg_exe
from narrate import SR, material, render, sha, id_for
from pack_narrations import verify, check


class NoSynth:
    def render(self, line):
        raise ValueError("Original PCM unavailable for " + id_for(line))


def decode(path):
    command = [get_ffmpeg_exe(), '-nostdin', '-v', 'error', '-xerror', '-threads', '1',
               '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 's16le', 'pipe:1']
    return subprocess.check_output(command)


def align(test, part, folder, content, out):
    src = folder / test / f'n{part}.mp3'
    meta = json.loads(src.with_suffix('.json').read_bytes())
    total = round(meta['duration'] * SR)
    remainder = total % 576
    if not 0 < remainder < 47:
        return
    check(sha(src) == meta['hash'], str(src))
    text = json.loads((content / test / 'listening.json').read_bytes())[part-1]['transcript']
    key, lines = material(test, part, text)
    check(key == meta['build'], 'Transcript changed')
    before = decode(src)
    delta = len(before)//2 - total
    check(delta in (0, 47-remainder), 'Unexpected terminal packet')
    check(not any(before[2*total:]), 'Surplus is not silence')
    render(NoSynth(), out, test, part, text, lines, key, folder/'clips')
    new, _, dest = verify(out, test, part, text)
    check(new['cues'] == meta['cues'], 'Cue shift')
    after = decode(dest)
    check(len(after)//2 == total + 288 - remainder, 'Invalid new sample count')
    check(before[:total*2] == after[:total*2] and not any(after[total*2:]), 'Decoded voice change')
    return dict(id=meta['id'], old=meta['hash'], new=new['hash'], oldSamples=total,
                excess=delta, addedSilence=288-remainder, cues=len(new['cues']), equalPCM=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('audio','content','out'):
        parser.add_argument('--'+name, type=Path, required=True)
    opt = parser.parse_args()
    check(not opt.out.exists(), 'Choose a new staging folder')
    opt.out.mkdir(parents=True)
    rows = []
    for path in sorted(opt.audio.glob('C??-T?/n?.json')):
        row = align(path.parent.name, int(path.stem[1]), opt.audio, opt.content, opt.out)
        if row:
            rows.append(row)
    (opt.out/'audit.json').write_text(json.dumps(rows, indent=2)+'\n')
    print('Aligned', len(rows), 'parts, no changes to voice, text or cue positions.')


if __name__ == '__main__':
    main()
