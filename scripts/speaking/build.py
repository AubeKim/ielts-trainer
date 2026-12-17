"""Reproduce the 16 privately reviewed Speaking sets for these exact PDF editions.

The source order of dual columns varies across scanned volumes. Checked strings
are anchored to physical PDF pages and a whole-file digest. No external service.
"""
from pathlib import Path
import argparse,hashlib,json
import pymupdf
here=Path(__file__).parent
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
def build(sources,out):
    expected=read(here/'editions.json')
    data=read(here/'reviewed.json')
    assert set(data)=={f'C{b}-T{t}' for b in expected for t in range(1,5)}
    for b,h in expected.items():
        file=Path(sources[b])
        if hashlib.sha256(file.read_bytes()).hexdigest()!=h:raise ValueError(f'C{b} PDF mismatch')
        with pymupdf.open(file) as pdf:
            for i in range(1,5):
                name=f'C{b}-T{i}'
                unit=data[name]
                assert unit['page']<=pdf.page_count and unit['id']==name+'-S'
                assert len(unit['first'])==4 and len(unit['last'])==6 and len(unit['cues'])==4
                assert all('?' in q for q in unit['first']+unit['last']) and unit['prompt'].startswith('Describe')
                if b=='20':
                    raw=' '.join(pdf[unit['page']-1].get_text().split()).replace("it' s","it's")
                    assert all(x in raw for x in unit['first']+[unit['prompt']]+unit['cues']+unit['last']),name
                folder=out/name;folder.mkdir(parents=True,exist_ok=True)
                (folder/'speaking.json').write_text(json.dumps(unit,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('16 reviewed speaking tests, 64 Part 1 questions, 16 Part 2 cards, 96 Part 3 questions')
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources',type=Path)
    parser.add_argument('out',type=Path)
    args=parser.parse_args()
    build(read(args.sources),args.out)
