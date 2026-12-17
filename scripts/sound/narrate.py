"""Generate an optional, private read-along aid strictly from local transcripts.

No announcements, missing words, personal information or timings are inferred
as official audio. Labels are display text. Rendering never contacts a server.
The app refuses to use these files for strict exams or band estimates.
"""
from pathlib import Path
import argparse, json, os, re, subprocess, hashlib, zipfile, time
from imageio_ffmpeg import get_ffmpeg_exe
import numpy as np
from num2words import num2words
from synthesise import Engine, Line, sha, SR, id_for

VERSION='reading-aloud-1'
SPEAKER=re.compile(r'^([A-Za-z][A-Za-z ()/\d-]{1,55}):\s+')
WOMEN=set("SADIE CHANTAL MICHELLE BREDA JULIE LIA SALLY MARIE BELLA SHANNON JENNY CLARE CHARLOTTE JANE LUCY NADIA TAMMY MADDY MIA ROSIE MAYA SANDRA TAMARA SHELLEY HEATHER".split())
WOMEN.add("WOMAN")
WORD_RE=re.compile(r"[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*")
def rawsha(text):
    return hashlib.sha256(text.encode()).hexdigest()
def single_line(text):
    return ' '.join(text.split())
def voice_for(test,part,label,index):
    # Artificial reading voices alternate by speaker; no real person is imitated.
    if label=='Narrator/Instructor':
        return 'N'
    if 'TUTOR'==label:
        return 'N'
    if label=='PRESENTER':
        return 'J' if test=='C19-T3' else 'H'
    if label.startswith("Student "):
        return "H" if label.endswith('1') else "T"
    if label=='Speaker 2 (Friend)':
        return 'R' if test=='C20-T2' else 'T'
    if any(w in WOMEN for w in re.findall('[A-Z]+',label.upper())):
        return 'M' if part==3 else 'R' if part==2 else 'H'
    if part in (1,3):
        return 'J' if part==3 else 'T'
    return ('L','R','J','M')[(index+part)%4]
def english(n):
    return num2words(int(n),lang='en').replace(',','')
def number(m):
    num=m.group()
    if num[-1].isalpha() and num[-2:].lower() in {'th','rd','nd','st'}:
        return num2words(int(num[:-2]),to='ordinal',lang='en')
    if num.endswith('s'):
        dec=english(num[2:-1])
        return english(num[:2])+' '+(dec[:-1]+'ies' if dec.endswith('y') else 'hundreds')
    if len(num)==4 and num[:2] in ('17','18','19') and num[2:]!='00':
        return english(num[:2])+(' oh ' if num[2]=='0' else ' ')+english(num[2:])
    return english(num)
def spoken_form(line):
    s=re.sub(r'\[[^\]]*\]',', ',line).strip(', ')
    # Spellings, postcode, email and prices are expressed as words for the
    # offline phonemizer only. Text used for studying stays exactly as printed.
    replacements={
        '-200 degrees':'minus two hundred degrees', 'dan1068@market.com':'dan one zero six eight at market dot com',
        'DW30 7YZ':'D, W, three, zero, seven, Y, Z','T347':'T, three, four, seven',
        'World War II':'World War two','Napoleon III':'Napoleon the third',
        'M-A double R-O-W-F-I-E-L-D':'M, A, double R, O, W, F, I, E, L, D',
        'R double O T S':'R, double O, T, S','3-D':'three D','3D':'three D',
    }
    for k,v in replacements.items():
        s=s.replace(k,v)
    s=re.sub(r'\b[A-Z](?:[ -][A-Z]){2,}\b',lambda m:', '.join(re.split(r'[ -]',m.group())),s)
    s=re.sub(r'\b(?:IT|PLA|HDPE|DNA|HR|NHA|PPE|QBF|VIP|UK|USA|GDP|PR|DIY|ID|CV|TV)\b',lambda m:' '.join(m.group()),s)
    s=re.sub(r'(?<=\d),(?=\d{3}\b)','',s)
    s=re.sub(r'([£$])(\d+)(?:\.(\d\d))?',lambda m:english(m[2])+(' pounds' if m[1]=='£' else ' dollars')+(' '+english(m[3]) if m[3] else ''),s)
    s=re.sub(r'\b(2|3|5|10|12)[.:]30\b',lambda m:english(m[1])+' thirty',s)
    s=re.sub(r'\b(\d+)\.(\d+)\b',lambda m:english(m[1])+' point '+' '.join(english(n) for n in m[2]),s)
    s=re.sub(r'(\d)(?=am|pm|K\b)',r'\1 ',s)
    s=re.sub(r'(?<=\d)-(?=\d)',' to ',s)
    s=re.sub(r'\d{4}s|\d+(?:st|nd|rd|th)?',number,s)
    s=s.replace('…','...').replace('’',"'").replace('–',' - ').replace('—',' - ')
    return single_line(s)
def split_text(text):
    # Preserve the source and avoid splitting common abbreviations.
    sentences=[]
    for phrase in re.split(r'(?<=[.!?…])\s+(?=[“\u2018"A-Z0-9])',text):
        if sentences and re.search(r'\b(?:Mrs?|Dr|Ms|St|Prof|e\.g|i\.e)\.$',sentences[-1]):
            sentences[-1]+=' '+phrase
        else:
            sentences.append(phrase)
    for phrase in sentences:
        while len(phrase)>224:
            commas=[m.end() for m in re.finditer(r'[,;:](?=\s)| -(?=\s)',phrase[:213]) if m.end()>85]
            idx=commas[-1] if commas else phrase.rfind(' ',110,205)
            if idx<1: raise ValueError('Long unrecognised segment')
            yield phrase[:idx]
            phrase=phrase[idx:].strip()
        if phrase: yield phrase
def script(test,part,text):
    v=voice_for(test,part,'',int(test[1:3])+int(test[-1]))
    pending=''
    for i,full in enumerate(text.splitlines()):
        line=full.strip()
        if not line: continue
        if line.startswith('[Source transcript incomplete.'):
            pending+=line+' '
            continue
        match=SPEAKER.match(line)
        title=''
        if match:
            name=match[1]
            v=voice_for(test,part,name,int(test[1:3])+int(test[-1]))
            title=match[0]
            line=line[match.end():]
        elif not i and test=='C20-T1' and part==2:
            v='N'
        pieces=list(split_text(line))
        for j,segment in enumerate(pieces):
            shown=pending+title+segment
            title='';pending=''
            spoken=spoken_form(segment)
            if not WORD_RE.search(spoken):
                pending=shown+' '
                continue
            yield Line(v,shown,0.42 if j==len(pieces)-1 else 0.235,spoken)
    if pending.strip():raise ValueError('Dangling non-spoken segment at end')
def material(test,part,text):
    lines=list(script(test,part,text))
    recon=single_line(' '.join(t.text for t in lines))
    if recon!=single_line(text):raise ValueError('Text reconstruction failed '+test+'/'+str(part))
    if any(':' in t.spoken and re.search('^(?:Speaker|MAN|WOMAN|Lecturer)',t.spoken) for t in lines):
        raise ValueError('Unexpected label')
    if not all(len(t.spoken)<420 for t in lines):raise ValueError('Long sentence')
    key=rawsha(json.dumps([VERSION,rawsha(text),*[id_for(t) for t in lines]]))
    return key,lines
def render(engine,out,test,part,source,lines,key,clips):
    dest=out/test;dest.mkdir(exist_ok=True,parents=True)
    file=dest/f'n{part}.mp3'
    meta=dest/f'n{part}.json'
    if meta.exists() and file.exists():
        old=json.loads(meta.read_text())
        if old.get('build')==key and old.get('hash')==sha(file):
            print(test,part,'cached',flush=True)
            return
    blocks=[b'\x00'*(2*int(.35*SR))]
    at=len(blocks[0])//2
    cues=[]
    for index,line in enumerate(lines):
        clip=clips/(id_for(line)+'.pcm')
        if not clip.exists():
            samples,phones=engine.render(line)
            if len(samples)<int(SR*.19):raise ValueError('Empty speech segment')
            tmp=clip.with_suffix('.'+str(os.getpid())+'.tmp')
            tmp.write_bytes(samples);tmp.replace(clip)
        samples=clip.read_bytes()
        stop=at+len(samples)//2
        cues.append(dict(start=round(at/SR,4),end=round(stop/SR,4),text=line.text))
        padding=int(line.gap*SR)
        blocks.extend([samples,b'\x00'*(padding*2)])
        at=stop+padding
        if (index+1)%25==0:print(test,part,index+1,len(lines),flush=True)
    # MPEG-2 Layer III uses 576 samples per frame at 24 kHz. A final
    # remainder of 1..46 can leave surplus samples after FFmpeg trimming.
    # Extend only the last silent gap; cue positions stay sample-identical.
    remainder=at%576
    if 0<remainder<47:
        pad=288-remainder
        blocks.append(bytes(2*pad))
        at+=pad
    args=[get_ffmpeg_exe(),'-nostdin','-v','error','-y','-f','s16le','-ar',str(SR),'-ac','1','-i','pipe:0',
          '-c:a','libmp3lame','-b:a','56k','-map_metadata','-1','-metadata','title=Synthesized study narration - '+test+' Part '+str(part),
          '-metadata','artist=IELTS TRAINER - Synthetic speech','-write_xing','1','-id3v2_version','3',str(file)]
    subprocess.run(args,input=b''.join(blocks),check=True)
    data=dict(id=test+'-N'+str(part),paperId=test,part=part,name=test+f'-synthetic-reading-P{part}.mp3',
              type='audio/mpeg',duration=at/SR,start=0,end=at/SR,breaks=[],review=0,hash=sha(file),bytes=file.stat().st_size,
              synthetic=True,verified=False,narrated=True,sourceHash=rawsha(source),build=key,cues=cues)
    meta.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
    print(test,part,'finished',len(cues),round(at/SR,2),flush=True)
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--content',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--models',type=Path)
    parser.add_argument('--slice',default='0/1',help='0/2 or 1/2 for parallel processes')
    parser.add_argument('--only',nargs='*')
    parser.add_argument('--check',action='store_true')
    a=parser.parse_args()
    clips=a.out/'clips';clips.mkdir(exist_ok=True,parents=True)
    jobs=[]
    bucket,count=map(int,a.slice.split('/'))
    for b in [20,21,19,18]:
        for n in [1,2,3,4]:
            test=f'C{b}-T{n}'
            if a.only and test not in a.only:continue
            for part in json.loads((a.content/test/'listening.json').read_text()):
                source=part['transcript']
                key,lines=material(test,part['n'],source)
                jobs.append((test,part['n'],source,lines,key))
    jobs=jobs[bucket::count]
    print('Validated',len(jobs),'texts,',sum(len(j[3]) for j in jobs),'segments',flush=True)
    if a.check:return
    engine=Engine(a.models)
    for test,n,text,lines,key in jobs:
        render(engine,a.out,test,n,text,lines,key,clips)
if __name__=='__main__':main()
