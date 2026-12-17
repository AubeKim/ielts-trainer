"""Match the optional private read-along pack to exact transcript bytes.
All bodies are hashed. Decode the delivered MP3s and check every annotated time
range. This detects missing files, unvoiced segments, source drift and swaps.
These checks do not certify natural pronunciation or fidelity to a recording.
"""
from pathlib import Path
import argparse,hashlib,json,sys,subprocess,zipfile,statistics
from imageio_ffmpeg import get_ffmpeg_exe
import numpy as np
from narrate import material, rawsha, single_line, SR

def filehash(path):
    with path.open('rb') as src:
        return hashlib.file_digest(src,'sha256').hexdigest()
def enc(data):
    return json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
def check(ok,reason):
    if not ok: raise ValueError(reason)
def verify(folder,test,part,source):
    slug=test+'-N'+str(part)
    f=folder/test/f'n{part}.mp3'
    meta=json.loads(f.with_suffix('.json').read_text(encoding='utf-8'))
    key,lines=material(test,part,source)
    check(meta.pop('build')==key and meta['sourceHash']==rawsha(source),slug+' outdated material')
    check(meta['id']==slug and meta['paperId']==test and meta['part']==part,slug+' binding')
    check(meta['hash']==filehash(f) and meta['bytes']==f.stat().st_size,slug+' bytes')
    check(not meta['verified'] and meta['synthetic'] and meta['narrated'] and not meta['review'],slug+' mode')
    frames=subprocess.run([get_ffmpeg_exe(),'-nostdin','-v','error','-xerror','-i',str(f),'-ac','1','-ar',str(SR),'-f','s16le','pipe:1'],check=True,capture_output=True)
    samples=np.frombuffer(frames.stdout,dtype='<i2')
    length=len(samples)/SR
    check(len(samples)==round(meta['duration']*SR) and length>45 and meta['duration']==meta['end'] and not meta['start'],slug+' length')
    cues=meta['cues']
    check(len(cues)==len(lines) and single_line(' '.join(t['text'] for t in cues))==single_line(source),slug+' text')
    prev=0
    energy=[]
    rates=[]
    flags=[]
    for i,(cue,line) in enumerate(zip(cues,lines)):
        a,b=cue['start'],cue['end']
        check(cue['text']==line.text and 0<=prev<=a<b<=length+.1,slug+' transcript offset '+str(i))
        prev=b
        clip=samples[round(a*SR):round(b*SR)].astype(np.float32)
        rms=float(np.sqrt((clip*clip).mean()))
        energy.append(rms)
        words=len(line.spoken.split())
        rate=words*60/(b-a)
        if words>=8:rates.append(rate)
        check(b-a>.18 and rms>20 and np.abs(clip).max()>200,slug+' silent cue '+str(i))
        if (words>=8 and (rate>262 or rate<72)) or b-a>35 or rms<180:
            flags.append(dict(i=i+1,wpm=round(rate,1),seconds=round(b-a,2),rms=round(rms)))
    row=dict(id=slug,cues=len(cues),seconds=round(length,3),bytes=f.stat().st_size,
              weakestRMS=round(min(energy)),medianLineWPM=round(statistics.median(rates),1),inspect=flags,sha256=meta['hash'],sourceHash=meta['sourceHash'])
    return meta,row,f
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--content',type=Path,required=True)
    parser.add_argument('--audio',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--audit',type=Path,required=True)
    parser.add_argument('--only',nargs='+')
    opts=parser.parse_args()
    ids=[f'C{b}-T{t}' for b in (18,19,20,21) for t in range(1,5)]
    if opts.only:
        check(set(opts.only)<=set(ids),'unknown paper')
        ids=list(dict.fromkeys(opts.only))
    report=[];tracks=[];sums={};files={}
    for test in ids:
        source=json.loads((opts.content/test/'listening.json').read_text(encoding='utf-8'))
        check([p['n'] for p in source]==[1,2,3,4],test+' missing parts')
        for p in source:
            meta,row,f=verify(opts.audio,test,p['n'],p['transcript'])
            check(meta['hash'] not in sums.values(),row['id']+' duplicate')
            name='audio/'+test+'/'+f.name
            sums[name]=meta['hash'];files[name]=f
            report.append(row);tracks.append(meta)
            print(row['id'],row['cues'],row['seconds'],'flags',len(row['inspect']))
    media=enc(tracks)
    sums['media.json']=hashlib.sha256(media).hexdigest()
    opts.out.parent.mkdir(parents=True,exist_ok=True)
    tmp=opts.out.with_suffix('.tmp')
    with zipfile.ZipFile(tmp,'w') as archive:
        for name,value in [('media.json',media),('checksums.json',enc(sums)),*files.items()]:
            info=zipfile.ZipInfo(name,date_time=(2026,1,1,0,0,0))
            archive.writestr(info,value.read_bytes() if isinstance(value,Path) else value,
                              compress_type=zipfile.ZIP_DEFLATED if name.endswith('.json') else zipfile.ZIP_STORED)
    with zipfile.ZipFile(tmp) as archive:
        check(not archive.testzip(),'CRC error')
        for name,h in sums.items():
            check(hashlib.sha256(archive.read(name)).hexdigest()==h,name+' post-pack mismatch')
    tmp.replace(opts.out)
    totals=dict(tracks=len(report),segments=sum(r['cues'] for r in report),seconds=round(sum(r['seconds'] for r in report),3),
        flags=sum(len(r['inspect'])for r in report),sha256=filehash(opts.out),bytes=opts.out.stat().st_size)
    opts.audit.parent.mkdir(parents=True,exist_ok=True)
    opts.audit.write_text(json.dumps({'summary':totals,'checks':report},ensure_ascii=False,indent=2),encoding='utf-8')
    print(totals)
if __name__=='__main__':main()
