"""Reproducibly combine handwritten teaching materials and timed original recordings."""
from pathlib import Path
import argparse, re, json, shutil, hashlib, os
HERE=Path(__file__).resolve().parent
PROJECT=HERE.parent.parent
def split(row,n):
    cols=[x.strip() for x in row.split('|')]
    if len(cols)!=n or not all(cols):raise ValueError('Malformed lesson card '+row[:65])
    return cols
def word(row):
    en,zh,example=split(row,3)
    return dict(phrase=en,meaning=zh,example=example)
def output():
    result={}
    for chunk in re.split(r'(?m)^## ',(HERE/'output/lessons.txt').read_text(encoding='utf-8')):
        if not chunk.strip():continue
        n,*rows=chunk.strip().splitlines()
        assert len(rows)==14 and all(i.strip() for i in rows) and n not in result,(n,len(rows))
        result[n]=dict(task=rows[0],focus=rows[1],words=[word(v) for v in rows[2:5]],frame=word(rows[5]),model=rows[6],reason=rows[7],speak=dict(warmup=rows[8],prompt=rows[9],clues=split(rows[10],3),phrase=word(rows[11]),model=rows[12],follow=rows[13]))
    return result
def load(path):return json.loads(path.read_text(encoding='utf-8'))
def review_listening(key,lesson):
    # Apply editorial corrections after audio verification. Never alter the
    # recording, its transcript, cue boundaries or archived source digests.
    for day,number,field,before,after in load(HERE/'listening-edits.json'):
        if day!=key:continue
        if not (number==0 and field=='title' or 1<=number<=6 and field in ('proof','prompt','answers')):
            raise ValueError(f'Unsupported change in {day} Q{number}')
        target=lesson['items'][number-1] if number else lesson
        if target[field]!=before:raise ValueError(f'Stale correction in {day} Q{number}')
        target[field]=after
    return lesson

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--audio',type=Path,required=True)
    parser.add_argument('--out',type=Path,default=PROJECT/'public'/'daily')
    parser.add_argument('--preview',type=int,default=42)
    a=parser.parse_args()
    lessons=output()
    assert a.preview<=len(lessons) and 1<=a.preview<=42,len(lessons)
    labels=load(HERE/'competencies.json')
    topics=load(HERE/'topics.json')
    units=[]
    for i,(name,english) in enumerate(topics[:a.preview],1):
        key=f'{i:02d}'
        r=load(HERE/f'reading/{key}.json')
        t=load(a.audio/f'{key}.json')
        source=load(HERE/f'listening/{key}.json')
        clip=a.audio/f'{key}.mp3'
        assert clip.stat().st_size>50000 and t['duration']>30
        assert t['items']==source['items'] and [x['text'] for x in t['segments']]==[x['text'] for x in source['segments']],key
        assert len(t['items'])==len(r['items'])==6
        t.update({field:source[field] for field in ('title','format','intro')})
        review_listening(key,t)
        for skill,mat in [('L',t),('R',r)]:
            tags=labels[key][skill]
            assert len(tags)==6 and all(tags)
            for q,grp in zip(mat['items'],tags):q['goals']=grp
        for mat,base in [(t,'segments'),(r,'paragraphs')]:
            for q in mat['items']:
                assert q['answers'] and q['why'] and 0<=q['proof']<len(mat[base])
                if q['kind'] in ('match','choice'):assert set(q['answers'])<={v['key'] for v in q['options']}
                if q['kind']=='gap':assert q['limit']>0 and '____' in q['prompt']
        units.append(dict(n=i,topic=name,en=english,listening=t,reading=r,output=lessons[key]))
    assert len({u['output']['task'] for u in units})==len(units)
    assert len({u['output']['speak']['prompt'] for u in units})==len(units)
    a.out.mkdir(exist_ok=True,parents=True)
    for u in units:
        filename=f"{u['n']:02}.mp3"
        shutil.copyfile(a.audio/filename,a.out/filename)
    body=json.dumps(units,ensure_ascii=False,separators=(',',':')).encode()
    (a.out/'modules.json').write_bytes(body)
    print(json.dumps(dict(units=len(units),questions=len(units)*12,examples=len(units)*5,sha256=hashlib.sha256(body).hexdigest(),audio=round(sum(u['listening']['duration'] for u in units),1),cues=sum(len(u['listening']['segments']) for u in units))))
if __name__=='__main__':main()
