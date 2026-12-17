"""Render our geometric IT monogram into the manifest's local icons."""
from PIL import Image,ImageDraw
from pathlib import Path
out=Path(__file__).resolve().parents[1]/'public'
for size,mask in [(192,False),(512,False),(512,True)]:
    dim=2048
    art=Image.new('RGBA',(dim,dim),'#d71f3e' if mask else (0,0,0,0))
    draw=ImageDraw.Draw(art)
    if not mask: draw.rounded_rectangle((24,24,dim-24,dim-24),radius=422,fill='#d71f3e')
    scale=dim*(.57 if mask else .67)/32
    def pos(t):return int((t-16)*scale+dim/2)
    for box in [(1,3,7,29),(10,3,31,9),(17.5,12,23.5,29),(10,12,14.5,29)]:
        draw.rectangle(tuple(map(pos,box)),fill='#ffffff')
    art.resize((size,size),Image.Resampling.LANCZOS).save(out/(('maskable-' if mask else 'icon-')+str(size)+'.png'))
