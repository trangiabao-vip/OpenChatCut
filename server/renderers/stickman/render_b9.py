import json
import subprocess
import sys
from PIL import Image, ImageDraw
from b9_sketch_kit import SerialPen, draw_stroke, draw_cursor, paint_b9_caption
from b9_check_stroke_schedule import check_schedule

spec=json.load(open(sys.argv[1],encoding="utf-8"))
w,h=(1080,1920) if spec["aspect"]=="9:16" else (1280,720)
fps=24
scenes=[]
for index,shot in enumerate(spec["shots"]):
    start,end=shot["start"],shot["end"]
    paths=shot["paths"]
    if not paths: raise ValueError("B9 needs authored pen paths")
    strokes=[]
    pen=SerialPen(strokes,index,start)
    span=(end-start)*0.82
    step=span/len(paths)
    for j,path in enumerate(paths):
        pen.advance_to(start+j*step)
        points=path["points"]
        if len(points)<2 or any(not (0<=x<=w and 0<=y<=h-100) for x,y in points):
            raise ValueError("B9 path is outside the board")
        pen.add_path(str(path.get("id",j)),points,step*0.86,lift=0,
                     color=tuple(path.get("color",[22,22,22])),width=float(path.get("width",3)),
                     role="contour",wobble=0.3)
    scenes.append((shot,strokes))
    report=check_schedule(strokes)
    if report["status"]!="pass": raise ValueError("B9 pen strokes overlap")
cmd=[sys.argv[3],"-nostdin","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{w}x{h}","-r",str(fps),"-i","-","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p",sys.argv[2]]
p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
try:
    for n in range(round(spec["durationSeconds"]*fps)):
        t=n/fps
        pair=next(((shot,strokes) for shot,strokes in scenes if shot["start"]<=t<shot["end"]),None)
        if pair is None: raise ValueError("B9 shots must cover the timeline")
        shot,strokes=pair
        im=Image.new("RGB",(w,h),"#fefefc")
        d=ImageDraw.Draw(im)
        tip=None
        for stroke in strokes:
            active=draw_stroke(d,stroke,t,ss=1)
            if active is not None: tip=active
        if tip: draw_cursor(d,*tip,ss=1)
        if shot.get("caption"): paint_b9_caption(im,shot["caption"],glyphs=spec.get("glyphs"))
        p.stdin.write(im.tobytes())
finally:
    p.stdin.close()
if p.wait()!=0: raise RuntimeError("B9 encoding failed")
