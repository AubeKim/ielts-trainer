"""Audit authored writing guides and graphics against the structured bank."""
import base64, io, json, re, sys
from pathlib import Path
from PIL import Image

A = Path(__file__).resolve().parent
CONTENT = Path(sys.argv[1]) if len(sys.argv)>1 else A.parents[3]/'work/content'
papers = [f'C{b}-T{i}' for b in range(18,22) for i in range(1,5)] + ['ORIG-T1']
# Topic markers in task order, for detecting swapped teaching text even with intact IDs.
anchors = [
 ('马来西亚','科学'), ('家庭','资格'), ('入口','乡村'), ('镍','老龄'),
 ('乒乓球','竞争'), ('游艇','周末'), ('纤维素','储蓄'), ('芭蕾','超市'),
 ('曼哈顿','供水'), ('谷仓','假期'), ('借阅','飞机'), ('纺纱','时尚'),
 ('制造业','住房'), ('咖啡','剧院'), ('迎风','实习'), ('满意','小学'), ('科技园','乐器')]
def check(ok, where):
    if not ok:
        raise ValueError(where)

def row(d, ident, anchor):
    check(type(d) is dict and set(d)==set('id target plan evidence trap model revise'.split()),ident+' schema')
    check(d['id']==ident,ident+' ID')
    for k in ('target','trap','model','revise'):
        check(type(d[k]) is str and d[k].strip(),ident+' '+k)
    for k in ('plan','evidence'):
        v=d[k]
        check(type(v) is list and len(v)>=(3 if k=='plan' else 2),ident+' '+k)
        check(all(type(x) is str and x.strip() for x in v) and len(set(v))==len(v),ident+' items')
    check(len(d['plan'])<=5,ident+' plan')
    check(all(re.search('[一-鿿]',x) for x in [d['target'],d['trap'],d['revise'],*d['plan'],*d['evidence']]),ident+' Chinese')
    check(anchor in str(d),ident+' topic')
    check('次日' in d['revise'] and re.search('遮|盖|不看|合上',d['revise']),ident+' revision')
    check(len(d['model'].split())>=20 and not re.search('[一-鿿]',d['model']),ident+' English')

def run():
    out=A/'writing'
    check({f.name for f in out.glob('*.json')}=={k+'.json' for k in papers},'inventory')
    seen=set()
    images=tables=0
    for k,topics in zip(papers,anchors,strict=True):
        qs=json.loads((CONTENT/k/'writing.json').read_bytes())
        data=json.loads((out/(k+'.json')).read_text())
        check(type(data) is list and len(data)==len(qs)==2,k)
        for i,(q,d,topic) in enumerate(zip(qs,data,topics,strict=True),1):
            ident=q['id']
            check(ident==f'{k}-W-TASK{i}' and q['n']==i,ident)
            row(d,ident,topic)
            for key in ('id','target','trap','model','revise'):
                check(d[key] not in seen,ident+' duplicate '+key)
                seen.add(d[key])
            if i==1:
                n=0
                for p in q['prompt']:
                    if isinstance(p,str): continue
                    if p['type']=='image':
                        with Image.open(io.BytesIO(base64.b64decode(p['src'].split(',',1)[1],validate=True))) as im:
                            im.load()
                        images+=1
                        n+=1
                    if p['type']=='table':
                        check(p['rows'] and all(len(r)==len(p['headers']) for r in p['rows']),k)
                        tables+=1
                        n+=1
                check(n>0,k+' missing graphic')
        print(k,*[d['target'][:10] for d in data])
    check((images,tables)==(16,5),'graphics count')
    for invalid in [dict(d,id='wrong'),dict(d,plan=['一','二']),dict(d,evidence='wrong'),dict(d,model=''),dict(d,revise='重写'),dict(data[0],id=ident)]:
        try:
            row(invalid,ident,topic)
        except ValueError:
            continue
        raise RuntimeError('invalid fixture accepted')
    print('PASS 17 files, 34 tasks, 16 images, 5 tables, 6 negative tests')
if __name__=='__main__':
    run()
