"""Combine independently built listening, reading and writing data. No original PDF is included."""
from pathlib import Path
import json,sys,hashlib,zipfile,argparse
parser=argparse.ArgumentParser()
parser.add_argument('content',type=Path)
parser.add_argument('destination',type=Path)
parser.add_argument('ids',nargs='*')
parser.add_argument('--original',action='store_true')
args=parser.parse_args()
root=args.content
ids=args.ids or (['ORIG-T1'] if args.original else [f'C{b}-T{t}' for b in [20,21,19,18] for t in range(1,5)])
enc=lambda obj:json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode('utf-8')
load=lambda path:json.loads(path.read_text(encoding='utf-8'))
data=dict(version=1,title='IELTS Trainer · '+('原创模拟' if args.original else '个人学术类题库'),papers=[])
if not args.original and (root/'rubrics.json').exists():data['rubrics']=load(root/'rubrics.json')
files={}
for name in ids:
    folder=root/name; book,t=name.split('-T');test=int(t)
    title=('原创模拟 · Test ' if args.original else 'Cambridge IELTS '+book[1:]+' · Test ')+t
    p=dict(id=name,book=book,test=test,title=title,source='original' if args.original else 'cambridge')
    for s in ['reading','listening','writing']:
        p[s]=load(folder/(s+'.json'))
    if (folder/'speaking.json').exists():
        p['speaking']=load(folder/'speaking.json')
    supplements={}
    for section in ['reading','listening','writing']:
        reviewed=Path(__file__).resolve().parent/'coaching'/section/(name+'.json')
        if reviewed.exists():supplements[section]=load(reviewed)
    if supplements:p['guides']=supplements
    data['papers'].append(p)
    for audio in sorted(folder.glob('p[0-4].mp3')):files[f'audio/{name}/{audio.name}']=audio.read_bytes()
files['bank.json']=enc(data)
files['checksums.json']=enc({k:hashlib.sha256(v).hexdigest() for k,v in files.items()})
dest=args.destination;dest.parent.mkdir(exist_ok=True,parents=True)
if dest.suffix=='.json':dest.write_bytes(files['bank.json'])
else:
    with zipfile.ZipFile(dest,'w') as archive:
        for name,value in files.items():
            info=zipfile.ZipInfo(name,date_time=(2026,1,1,0,0,0))
            archive.writestr(info,value,compress_type=zipfile.ZIP_DEFLATED if name.endswith('.json') else zipfile.ZIP_STORED)
print(dest,len(ids),'tests',dest.stat().st_size,'bytes',hashlib.sha256(dest.read_bytes()).hexdigest())
