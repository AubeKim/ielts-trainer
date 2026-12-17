"""Rebuild Academic writing tasks and private descriptors from source PDFs.
Usage: python scripts/writing/build.py INPUT_ROOT OUTPUT_CONTENT [BOOK ...]
INPUT_ROOT contains sources.json, NN/001.tess.json, NN/001.txt.
The overrides mirror the supplied editions, not an ISBN lookup.
"""
from pathlib import Path
import base64, json,io,sys,re,difflib
import pymupdf as pdf
from PIL import Image
root=Path(sys.argv[1]);out=Path(sys.argv[2])
sources=json.loads((root/'sources.json').read_text())
out.mkdir(parents=True,exist_ok=True)
def write(path,a):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(a,ensure_ascii=False,indent=2)+'\n')
def descriptors():
    doc=pdf.open(sources['other']); result={}
    for task in (1,2):
        desc={};result[str(task)]=desc
        for pn in range(3+(task-1)*4,6+(task-1)*4):
            group=None
            for x,y,r,b,txt,*_ in doc[pn-1].get_text('blocks'):
                if y<115:continue
                t=' '.join(txt.split())
                if x<45:
                    if t[0].isdigit():
                        group=t[0];desc[group]=['']*4
                        if group=='0': desc[group]=[t[2:]]*4
                    continue
                if group is None or t.startswith('(General Training)'):continue
                i=0 if x<250 else 1 if x<500 else 2 if x<730 else 3
                desc[group][i]=(desc[group][i]+'\n'+t).strip()
        assert len(desc)==10 and all(all(x for x in a) for a in desc.values())
    write(out/'rubrics.json',result)
def figure(doc,page,box,alt):
    p=doc[page-1];rect=p.rect
    clip=pdf.Rect(*[val*dim for dim,val in zip((rect.width,rect.height,rect.width,rect.height),box)])
    s=min(3.75,1500/clip.width)
    pix=p.get_pixmap(matrix=pdf.Matrix(s,s),clip=clip)
    image=Image.frombytes('RGB',(pix.width,pix.height),pix.samples)
    dst=io.BytesIO();image.save(dst,format='WEBP',quality=92,method=4)
    return dict(type='image',src='data:image/webp;base64,'+base64.b64encode(dst.getvalue()).decode(),alt=alt)
def table20(doc):
    txt=' '.join(doc[27].get_text().split())
    titles=['New York City (all five districts)','Manhattan','Other districts (Brooklyn, Bronx, Queens, Staten Island)']
    a=[]
    for i,title in enumerate(titles):
        pos=txt.index(title+' Year')
        numbers=re.findall(r'(?<!\d)(?:1800|1900|2000|\d{1,3}(?:,\d{3})+|\d+%)(?!\d)',txt[pos:])
        n=3 if i else 2
        rows=[numbers[j*n:j*n+n] for j in range(3)]
        assert all(r[0]==str(1800+j*100) for j,r in enumerate(rows))
        a.extend([dict(type='title',text=title),dict(type='table',headers=['Year','Population']+(['As percentage (%) of total population'] if i else []),rows=rows)])
    return a
def clean(t):
    return re.sub(r'[^0-9a-z]','',t.lower())
def read(b,p):
    pre=root/b/f'{p:03}'
    if b=='20':return ' '.join(pre.with_suffix('.txt').read_text().split())
    path=pre.with_suffix('.tess.json')
    if not path.exists():path=pre.with_suffix('.ocr.json')
    return ' '.join(e['text'] for e in json.loads(path.read_text()))
def match(t,ocr):
    # Verify the checked transcription is from this physical page, including each question.
    a=clean(t);b=clean(ocr)
    if a in b:return 1
    s=difflib.SequenceMatcher(None,a,b,autojunk=False)
    return round(sum(c.size for c in s.get_matching_blocks())/len(a),3)
def build(b):
    doc=pdf.open(sources[b])
    records=json.loads(Path(__file__).with_name(b+'.json').read_text())
    assert len(records)==4
    for i,r in enumerate(records,1):
        p,q=r['pages'];name='C'+b+'-T'+str(i)
        raw1,raw2=read(b,p),read(b,q)
        fg=r['figure']; scores=[match(r['one'],raw1),*[match(t,raw2) for t in r['two']]]
        print(name,p,q,scores)
        assert min(scores)>.79,(b,i,scores)
        prompt=[r['one'],r.get('summary','Summarise the information by selecting and reporting the main features, and make comparisons where relevant.')]
        if fg=='table': prompt.extend(table20(doc))
        else:
            if r.get('title'): prompt.append({'type':'title','text':r['title']})
            for k,box in enumerate(fg):prompt.append(figure(doc,p+k,box,r['alt'][k]))
        tasks=[dict(n=1,id=name+'-W-TASK1',pages=list(range(p,q)),prompt=prompt),
               dict(n=2,id=name+'-W-TASK2',pages=[q],prompt=[*r['two'],'Give reasons for your answer and include any relevant examples from your own knowledge or experience.'])]
        write(out/name/'writing.json',tasks)
descriptors()
for book in (sys.argv[3:] or ['20','18','19','21']):build(book)
