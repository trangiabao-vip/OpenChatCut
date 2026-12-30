import json, math, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageColor
from b10_captions import draw_caption

spec=json.load(open(sys.argv[1],encoding='utf8'))
poses=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('b10_poses.cjs')),sys.argv[1]]))
w,h=(540,960) if spec['aspect']=='9:16' else (960,540)
S=2
palettes={
 'warm':('#302737','#88634e','#d79b64','#4a3440','#ffdb9b'),
 'cool':('#16243b','#3c5673','#638bac','#24354e','#b1e4ff'),
 'day':('#344d57','#8eaa9b','#d9c3a1','#536d68','#ffe5af')}
def background(s):
 colors=palettes[s.get('palette','warm')]
 a,b,c,f,light=colors
 im=Image.new('RGB',(w,h));d=ImageDraw.Draw(im)
 aa=ImageColor.getrgb(a);bb=ImageColor.getrgb(b)
 for y in range(h):
  k=y/h
  d.line((0,y,w,y),fill=tuple(round(aa[i]*(1-k)+bb[i]*k) for i in range(3)))
 ground=round(h*.77)
 d.rectangle((0,ground,w,h),fill=f)
 for x in range(-w,w*2,max(30,w//12)):
  d.line((x,ground,w/2+(x-w/2)*1.6,h),fill=b,width=2)
 d.line((0,ground,w,ground),fill=c,width=3)
 setting=s.get('setting','room')
 if setting=='room':
  x,y,ww,hh=int(w*.60),int(h*.26),int(w*.32),int(h*.34)
  d.rounded_rectangle((x,y,x+ww,y+hh),radius=8,fill=f,outline=c,width=4)
  d.rectangle((x+8,y+8,x+ww-8,y+hh-8),fill=b)
  d.ellipse((x+ww*.57,y+hh*.13,x+ww*.80,y+hh*.35),fill=light)
  for i in range(7):
   xx=x+10+i*(ww-20)/7
   d.rectangle((xx,y+hh*(.58+(i%3)*.07),xx+(ww-20)/8,y+hh-9),fill=f)
  d.line((x+ww/2,y+8,x+ww/2,y+hh-8),fill=c,width=4)
  d.line((x+8,y+hh*.51,x+ww-8,y+hh*.51),fill=c,width=4)
 elif setting=='street':
  for i in range(7):
   x=i*w/7; top=h*(.28+(i%3)*.07)
   d.rectangle((x,top,x+w/7-3,ground),fill=f,outline=b,width=2)
   for yy in range(int(top+12),ground-8,max(16,h//23)):
    d.rectangle((x+9,yy,x+w/7-12,yy+7),fill=c)
 elif setting=='study':
  d.rectangle((w*.60,h*.30,w*.93,ground),fill=f,outline=c,width=4)
  for yy in [h*.43,h*.56,h*.69]:
   d.line((w*.60,yy,w*.93,yy),fill=c,width=4)
   for i in range(5):
    xx=w*(.62+i*.055)
    d.rectangle((xx,yy-h*(.075+(i%2)*.025),xx+w*.035,yy-3),fill=b if i%2 else c)
 else: raise ValueError('Unknown B10 setting')
 return im

def actor(im,p,s):
 d=ImageDraw.Draw(im)
 scale=h*S*.40/221
 facing=s.get('facing',1)
 x=w*S*float(s.get('actorX',.35));floor=h*S*.77
 def point(q):return (x+q[0]*scale*facing,floor+q[1]*scale)
 hip=point(p['hip']); head=point(p['head'])
 d.ellipse((hip[0]-scale*45,floor-scale*3,hip[0]+scale*45,floor+scale*5),fill='#222b37')
 def line(points,color,thick):
  pts=[point(q) for q in points];r=thick*scale/2
  d.line(pts,fill=color,width=max(1,round(2*r)),joint='curve')
  for xx,yy in pts:d.ellipse((xx-r,yy-r,xx+r,yy+r),fill=color)
 rear='#d2dfeb';front='#fff8e9'
 line(p['legs'][1],rear,18.5);line(p['far'],rear,16.5)
 line(p['legs'][0],front,18.5)
 line([p['hip'],p['shoulder']],front,24)
 line([p['shoulder'],p['head']],front,15.2)
 line(p['near'],front,16.8)
 r=28*scale
 d.ellipse((head[0]-r,head[1]-r,head[0]+r,head[1]+r),fill=front)
 if s.get('scarf',False):
  line([p['shoulder'],[p['shoulder'][0]-20,p['shoulder'][1]+16]],'#f39754',10)

cmd=[sys.argv[3],'-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r','24','-i','-','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',sys.argv[2]]
proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
cache={}
try:
 for p in poses:
  i=p['shot'];s=spec['shots'][i]
  if i not in cache:cache[i]=background(s)
  im=cache[i].copy()
  # Supersample the actual strokes, then filter only the occupied rectangle.
  layer=Image.new('RGBA',(w*S,h*S),(0,0,0,0))
  actor(layer,p,s)
  bounds=layer.getbbox()
  if not bounds: raise ValueError('Actor outside the frame')
  x0,y0,x1,y1=bounds
  left,top=max(0,x0//S-4),max(0,y0//S-4)
  right,bottom=min(w,x1//S+5),min(h,y1//S+5)
  patch=layer.crop((left*S,top*S,right*S,bottom*S))
  patch=patch.resize((right-left,bottom-top),Image.Resampling.LANCZOS)
  im.paste(patch,(left,top),patch)
  if s.get('caption'):
   text=s['caption']
   draw_caption(im,p['phase'],0,1,[[(text,'base')]])
  proc.stdin.write(im.tobytes())
finally:proc.stdin.close()
if proc.wait()!=0:raise RuntimeError('B10 encoding failed')
