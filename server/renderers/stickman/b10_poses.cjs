const fs=require('fs');
const {walkPose,joint,step,mix,win}=require('./b10_motion.cjs');
const R=Math.PI/180;
const arm=(p,a,b)=>{const q=[p[0]+49*Math.sin(a*R),p[1]+49*Math.cos(a*R)];return [p,q,[q[0]+48*Math.sin(b*R),q[1]+48*Math.cos(b*R)]]};
const poses={idle:[-5,13,-11,2],point:[75,85,-15,3],think:[32,151,-12,4],reach:[55,85,-12,3],open:[-48,-65,48,65],sad:[-8,0,-8,0]};
const spec=JSON.parse(fs.readFileSync(process.argv[2],'utf8')), fps=24, frames=[];
for(let n=0;n<Math.round(spec.durationSeconds*fps);n++){
 const t=n/fps,s=spec.shots.find(x=>x.start<=t&&t<x.end);
 if(!s)throw Error('B10 shot gap');
 const local=t-s.start, phase=local/(s.end-s.start);
 const walk=s.pose==='walk', times=walk?[0,.42,.84,1.26,1.68,2.1,2.52]:[10,11];
 const w=walkPose({times,start:0,floor:0,stride:55,facing:1},walk?Math.min(local,2.8):0);
 const hip=w.hip, shoulder=[hip[0]+Math.sin(phase*Math.PI*2)*1.8,hip[1]-70];
 const head=[shoulder[0]+Math.sin(phase*Math.PI)*2,shoulder[1]-34];
 const base=poses[walk?'idle':(s.pose||'idle')];
 const from=poses[s.fromPose||'idle'];
 const k=step(phase,0,.45);
 const a=base.map((v,i)=>mix(from[i],v,k));
 frames.push({hip,shoulder,head,legs:w.legs,near:arm(shoulder,a[0],a[1]),far:arm(shoulder,a[2],a[3]),shot:spec.shots.indexOf(s),phase});
}
process.stdout.write(JSON.stringify(frames));
