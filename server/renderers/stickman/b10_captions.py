"""Warm-v7 kinetic text on a native PIL image. Keep the story and emphasis authored."""
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from b8_captions import caption_face

FONT = Path(__file__).resolve().parent/'Poppins-Bold.ttf'
PALETTE = {'base':'#fafafa','warm':'#ffcb60','cool':'#75d8ff','green':'#79e88b'}

@lru_cache(maxsize=64)
def _card(w,h,rows,face):
    if not 1 <= len(rows) <= 2:
        raise ValueError("Use one or two semantic lines")
    design = w/1080 if h>w else h/1080*.93
    pad, leading = round(24*design), round(100*design)
    body, accent = [ImageFont.truetype(face[0],max(1,round(s*design)),index=face[1]) for s in (78,86)]
    lines=[]
    for row in rows:
        if not ''.join(s for s,_ in row).strip():
            raise ValueError("Empty line")
        runs=[]
        x=0
        for text,kind in row:
            if kind not in PALETTE or '\n' in text:
                raise ValueError("Use semantic rows and base, warm or cool spans")
            font = body if kind=='base' else accent
            runs.append((round(x),text,font,PALETTE[kind]))
            x+=font.getlength(text)
        if x*1.055+2*pad > w*.92:
            raise ValueError("B10 caption exceeds safe width during pop. Rephrase at a natural boundary")
        lines.append((x,runs))
    width=round(max(total for total,_ in lines))+2*pad
    card=Image.new("RGBA",(width,leading*len(lines)+2*pad))
    shadow=Image.new("RGBA",card.size)
    ink,shade=ImageDraw.Draw(card),ImageDraw.Draw(shadow)
    for i,(total,runs) in enumerate(lines):
        y=pad+round((i+.78)*leading)
        for x,text,font,color in runs:
            x+=round((width-total)/2)
            shade.text((x+design,y+4*design),text,font=font,anchor="ls",fill=(0,0,0,190),stroke_width=max(1,round(5*design)))
            ink.text((x,y),text,font=font,anchor="ls",fill=color,stroke_width=max(1,round(2.8*design)),stroke_fill="#27231f")
    return Image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(6*design)),card)

@lru_cache(maxsize=128)
def _layout(w,h,rows):
    face=caption_face(FONT,''.join(s for line in rows for s,k in line))
    try:
        return _card(w,h,rows,face),len(rows)
    except ValueError as err:
        if len(rows)!=1 or len(rows[0])!=1 or 'safe width' not in str(err):
            raise
        text,kind=rows[0][0]
        words=text.split()
        if len(words)<2:
            raise
        font=ImageFont.truetype(face[0],max(1,round(78*(w if h>w else h*.93)/1080)),index=face[1])
        pairs=[(' '.join(words[:i]),' '.join(words[i:])) for i in range(1,len(words))]
        a,b=min(pairs,key=lambda pair:max(map(font.getlength,pair)))
        return _card(w,h,(((a,kind),),((b,kind),)),face),2

def draw_caption(image,t,start,end,rows):
    """Rows of [(text including spaces, 'base' | 'warm' | 'cool'), ...]."""
    if not start<=t<end:
        return
    w,h=image.size
    card,count=_layout(w,h,tuple(tuple(line) for line in rows))
    age=(t-start)/min(.24,end-start)
    scale=1 if age>=1 else 1.055-.155*(1-age/.4)**2 if age<.4 else 1+.055*((1-age)/.6)**2
    size=tuple(round(n*scale) for n in card.size)
    if card.size!=size:
        card=card.resize(size,Image.Resampling.LANCZOS)
    x,y=round((w-card.width)/2),round(h*(.135 if h>w else (.09 if count==1 else .145))-card.height/2)
    if y<0 or x<0:
        raise ValueError("B10 title exceeds native canvas")
    image.paste(card,(x,y),card)
