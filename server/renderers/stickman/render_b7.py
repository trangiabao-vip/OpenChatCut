import json
import math
import subprocess
import sys
from PIL import Image, ImageDraw
from b7_pixel_primitives import make_pose, draw_actor, upscale, localized_glyphs, draw_caption

def prop(draw, kind, x, y, phase):
    ink, cream, teal = "#080e1c", "#fff0cc", "#71c4c0"
    x, y = round(x), round(y)
    if kind == "calendar":
        draw.rectangle((x,y,x+18,y+17), fill=cream, outline=ink)
        draw.line((x+1,y+4,x+17,y+4), fill=teal, width=2)
        for a in range(3):
            for b in range(2):
                draw.point((x+4+a*5,y+8+b*5),fill=ink)
    elif kind == "phone":
        draw.rounded_rectangle((x,y,x+8,y+15),radius=2,fill=ink,outline=teal)
        draw.rectangle((x+2,y+3,x+6,y+11),fill=cream)
    elif kind == "book":
        draw.polygon([(x,y),(x+9,y+3),(x+18,y),(x+18,y+12),(x+9,y+15),(x,y+12)],fill=cream,outline=ink)
        draw.line((x+9,y+3,x+9,y+15),fill=teal)
    elif kind == "door":
        draw.rectangle((x,y,x+13,y+30),fill=ink,outline=teal,width=2)
        draw.point((x+10,y+17),fill=cream)
    else:
        raise ValueError("Unsupported B7 prop")

def frame(shot, width, height, phase, caption):
    palettes = {
      "night": ("#18263c","#263e57","#344c64"),
      "warm": ("#634636","#795841","#956d4b"),
      "day": ("#375a68","#477889","#65969a")
    }
    sky,wall,floor=palettes[shot.get("palette","night")]
    im=Image.new("RGB",(width,height),sky)
    d=ImageDraw.Draw(im)
    ground=round(height*.73)
    d.rectangle((0,round(height*.27),width,ground),fill=wall)
    d.rectangle((0,ground,width,height),fill=floor)
    for x in range(-width,width*2,24):
        d.line((x,ground,round(width/2+(x-width/2)*1.6),height),fill=wall)
    for x in range(8,width,36):
        d.line((x,round(height*.28),x,ground),fill=floor)
    side=shot.get("look",1)
    hip=shot.get("hip",[width*.36,ground-18])
    if len(hip)!=2: raise ValueError("B7 hip must contain two coordinates")
    lean=.07*math.sin(phase*math.pi*2)
    mode=shot.get("pose","point")
    pose=make_pose(tuple(hip),mode=mode,look=side,lean=lean)
    draw_actor(im,pose,look=side,expression=shot.get("expression","happy"),blink=.47<phase<.50)
    hx,hy=pose["head"]
    accessory=shot.get("accessory","cap")
    if accessory=="cap":
        d.line((round(hx-4),round(hy-5),round(hx+4),round(hy-5)),fill="#71c4c0",width=2)
    elif accessory=="satchel":
        x,y=map(round,pose["hip"])
        d.rectangle((x-5,y-3,x-1,y+2),fill="#b48250",outline="#080e1c")
    else: raise ValueError("Unsupported B7 accessory")
    px,py=shot.get("propPosition",[width*.70,ground-16])
    prop(d,shot.get("prop","calendar"),px,py,phase)
    if caption:
        glyphs=localized_glyphs(caption,font="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",pixels=9)
        draw_caption(im,caption.upper(),y=height-15,margin=8,glyphs=glyphs)
    return im

spec=json.load(open(sys.argv[1],encoding="utf-8"))
w,h=(180,320) if spec["aspect"]=="9:16" else (320,180)
scale=6 if spec["aspect"]=="9:16" else 4
fps=24
cmd=[sys.argv[3],"-nostdin","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{w}x{h}","-r",str(fps),"-i","-","-vf",f"scale={w*scale}:{h*scale}:flags=neighbor","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p",sys.argv[2]]
p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
try:
    shots=spec["shots"]
    total=round(spec["durationSeconds"]*fps)
    for n in range(total):
        t=n/fps
        shot=next((s for s in shots if s["start"]<=t<s["end"]),None)
        if shot is None: raise ValueError("B7 shots must cover the entire timeline")
        phase=(t-shot["start"])/(shot["end"]-shot["start"])
        im=frame(shot,w,h,phase,shot.get("caption",""))
        p.stdin.write(im.tobytes())
finally:
    p.stdin.close()
if p.wait()!=0: raise RuntimeError("B7 encoding failed")
