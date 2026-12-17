"""Secondary OCR pass. Inputs are absolute paths of PDFs from provided sources.json."""
import json,sys,os
from pathlib import Path
import pymupdf
from PIL import Image
import tesserocr as tess

def page_ocr(page,api):
    pix=page.get_pixmap(matrix=pymupdf.Matrix(3,3),colorspace=pymupdf.csGRAY)
    image=Image.frombytes("L",(pix.width,pix.height),pix.samples)
    api.SetImage(image)
    api.SetSourceResolution(216)
    api.Recognize()
    it=api.GetIterator()
    a=[]
    if it:
        for line in tess.iterate_level(it,tess.RIL.TEXTLINE):
            bbox=line.BoundingBox(tess.RIL.TEXTLINE)
            if not bbox: continue
            x,y,r,b=bbox
            t=line.GetUTF8Text(tess.RIL.TEXTLINE)
            if t.strip(): a.append(dict(x=x/pix.width,y=y/pix.height,w=(r-x)/pix.width,h=(b-y)/pix.height,text=t.strip(),confidence=line.Confidence(tess.RIL.TEXTLINE)/100))
    return sorted(a,key=lambda e:e['y'])
if __name__=='__main__':
    root=Path(sys.argv[1]); sources=json.loads((root/'sources.json').read_text())
    suffix=sys.argv[3] if len(sys.argv)>3 else 'tess'
    with tess.PyTessBaseAPI(path=sys.argv[2],lang='eng',psm=tess.PSM.AUTO) as api:
        for book in ['18','19','21']:
            doc=pymupdf.open(sources[book])
            (root/book).mkdir(exist_ok=True)
            for i in [*range(118,min(138,len(doc))),*range(118),*range(138,len(doc))]:
                dest=root/book/f'{i+1:03}.{suffix}.json'
                if dest.exists():continue
                a=page_ocr(doc[i],api)
                if not dest.exists(): dest.write_text(json.dumps(a,ensure_ascii=False))
                print(book,i+1,len(a),flush=True)
