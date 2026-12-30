const {sin,cos,PI,hypot,sqrt,min,max}=Math; const R=PI/180;
const sat=x=>min(1,max(0,x)), ease=x=>(x=sat(x),x*x*(3-2*x)),step=(t,a,b)=>ease((t-a)/(b-a)),win=(t,a,b,c,d)=>step(t,a,b)*(1-step(t,c,d)),mix=(a,b,t)=>a+(b-a)*t;
const near0=13,L=56,S=61,top=76,U=49,V=48;
const dist=(a,b)=>hypot(a[0]-b[0],a[1]-b[1]),to=(p,l,deg)=>[p[0]+l*sin(deg*R),p[1]+l*cos(deg*R)]
function joint(a,b,r,s,side,id){
 const d=dist(a,b)
 if(!(Math.abs(r-s)+.002<d&&d<r+s-.002))throw Error(JSON.stringify({id,a,b,d,r,s}))
 const along=(r*r-s*s+d*d)/(2*d), off=side*sqrt(r*r-along*along),x=(b[0]-a[0])/d,y=(b[1]-a[1])/d
 return [a[0]+along*x-off*y,a[1]+along*y+off*x]
}
// Roll the rounded heel or the tip about a fixed world-space pivot.
function roll(x,a){
 const p=a>0?7:-3,rad=R*a
 return [x+p-p*cos(rad),-6-p*sin(rad),a]
}
function foot(x,t,steps){
 for(let [l,h,next] of steps){
  if(t<l)return roll(x,0)
  let leave=l+.16*(h-l)
  if(t<leave)return roll(x,24*step(t,l,leave))
  if(t<h){
   let q=(t-leave)/(h-leave),u=ease(q),a=roll(x,24),b=roll(next,-14)
   return [mix(a[0],b[0],u),mix(a[1],b[1],u)-sin(PI*q)**2*13-4*sin(PI*q),mix(a[2],b[2],u)]
  }
  if(t<h+.075)return roll(next,-14*(1-step(t,h,h+.075)))
  x=next
 }
 return roll(x,0)
}
function walking(tr,t){
 const {times:T,stride}=tr,steps=[[],[]],n=T.length-1,contacts=[0],xx=[-near0,near0]
 let center=0,rise=0,weight=0,sway=0
 for(let j=0;j<n;j++){
  const f=j%2,dx=j===n-1?26:stride
  xx[f]=xx[1-f]+dx
  steps[f].push([T[j]+(j?0.018:0),T[j+1],xx[f]])
  contacts.push((xx[0]+xx[1])/2)
 }
 if(n>0){
  const end=T[n]+.24
  contacts[n]-=min(13,stride*.22)
  contacts.push((xx[0]+xx[1])/2)
  const times=T.concat(end),i=min(n,times.slice(1).filter(v=>v<=t).length)
  let duration=times[i+1]-times[i],u=sat((t-times[i])/duration)
  const v=k=>k===0||k===n+1?0:(contacts[k+1]-contacts[k-1])/(times[k+1]-times[k-1])
  center=mix(contacts[i],contacts[i+1],ease(u))+duration*(v(i)*u*(1-u)**2-v(i+1)*u*u*(1-u))
  for(let j=1;j<=n;j++)rise+=win(t,T[j]-.24,T[j]+.02,T[j]+.024,T[j]+.29)*(j===n?3.5:6.3)
  weight=win(t,T[0]-.15,T[0]+.23,T[n]-.12,end+.08)
  sway=(i===n?1-ease(u):1)*cos(PI*(i+u))*weight
 }
 const feet=[foot(-near0,t,steps[0]),foot(near0,t,steps[1])]
 // Plan the pelvis height inside BOTH support arcs. The IK below never shortens or reaches past a bone.
 const height=feet.reduce((y,[x,y0])=>{let limit=sqrt((L+S-.65)**2-(center-x)**2)-y0;return .5*(limit+y-sqrt((limit-y)**2+.22))},121.45-rise)
 return {center,feet,weight,sway,height}
}
// Transfer to a different shot. Times are lift-off followed by the successive plants.
function walkPose({times,start,floor,stride,facing=1,scale=1},t) {
 if (!Array.isArray(times)||times.length<2||times.some((x,j)=>!Number.isFinite(x)||(j&&x-times[j-1]<=.095))||
     ![start,floor,stride,t,scale].every(Number.isFinite)||!(scale>0&&stride>0)||![1,-1].includes(facing))
    throw Error('Use ordered contacts with room for toe-off and landing, finite anchors, facing ±1 and positive stride/scale')
 const {center,height,feet,weight,sway}=walking({times,stride},t)
 const world=([x,y])=>[start+x*scale*facing,floor+y*scale]
 const hip=[center,-height]
 const legs=feet.map((p,j)=>[hip,joint(hip,p,L,S,-1,['walk',j,t]),p].map(world))
 const soles=feet.map(p=>[-3,7].map(v=>world([p[0]+v*cos(p[2]*R),p[1]+v*sin(p[2]*R)+6])))
 const gap=soles.map(a=>floor-max(...a.map(p=>p[1])))
 if (absMin(gap)>1e-5) throw Error('Check foot pivots and ground at '+t)
 return {hip:world(hip),legs,soles,gap,weight,sway,angles:feet.map(p=>p[2]*facing)}
}
function absMin(gaps){return Math.abs(Math.min(...gaps))}

module.exports={walkPose,joint,dist,step,win,mix};
