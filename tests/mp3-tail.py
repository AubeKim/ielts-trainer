"""Reproduce the short terminal packet problem using silent PCM and the real encoder."""
import os, sys, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts/daily/production'))
from build import check_audit
from audio import LEAD, SR, spacing, encode_mp3, read_pcm

with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR','.')) as base:
    pcm=Path(base)/'silence.pcm'
    out=Path(base)/'roundtrip.mp3'
    segment={'text':'test','gap':0.46}
    failures=[]
    for residue in (0,1,16,42,46,47,48,100,288,529,575):
        count=SR+(residue-(SR+round(SR*LEAD)+round(segment['gap']*SR)))%576
        pcm.write_bytes(bytes(count*2))
        doc={'segments':[segment],'title':'Check alignment'}
        gaps=spacing([segment],set(),count)
        encode_mp3(doc,[(pcm,dict(samples=count))],gaps,out,'01')
        delta=len(read_pcm(out))-round(doc['duration']*SR)
        print(residue,gaps[0]-round(segment['gap']*SR),delta,flush=True)
        if delta or round(segment['end']*SR)!=round(SR*LEAD)+count:
            failures.append(residue)
    if failures: raise AssertionError(failures)

import json
pairs=json.loads((Path(__file__).resolve().parents[1]/'scripts/daily/production/decoder-hashes.json').read_text())
mp3,(old,new)=next(iter(pairs.items()))
before=dict(day='01',mp3Sha256=mp3,pcmSha256=old,samples=42)
after=dict(before,pcmSha256=new)
check_audit(before,after)
for row,decoded in [(dict(before,pcmSha256='bad'),after),(before,dict(after,samples=41)),
                    (before,dict(after,pcmSha256='bad')),(dict(before,mp3Sha256='bad'),dict(after,mp3Sha256='bad'))]:
    try: check_audit(row,decoded)
    except ValueError: continue
    raise AssertionError('unapproved decoder output')
print('PASS 11 frame boundaries and 4 negative audit tests')
