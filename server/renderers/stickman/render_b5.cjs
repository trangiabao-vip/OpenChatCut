const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const sharp=require('sharp');
const art=require('../../../vendor/style-packs/stickman-video-director/skills/directing-stickman-videos/scripts/b5-art-kit.cjs');
const spec=JSON.parse(fs.readFileSync(process.argv[2],'utf8')), portrait=spec.aspect==='9:16';
const W=portrait?540:960,H=portrait?960:540,VW=portrait?720:1280,VH=portrait?1280:720;
const ink=art.INK,red=art.RED,paper=art.PAPER;
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const assets={figure:e=>art.figure({pose:e.figurePose||'stand',look:e.look||0,expression:e.expression||'smile'}),
 phone:e=>art.drawings.phone(e.lit!==false),cup:e=>art.drawings.cup(e.filled!==false),
 book:()=>art.book(),eyes:()=>art.drawings.eyes(),dog:e=>art.dog({pose:e.dogPose||'ready',tail:e.tail||0})};
function state(keys,t){
 if(t<=keys[0][0])return keys[0].slice(1);
 for(let i=1;i<keys.length;i++)if(t<=keys[i][0]){
  let a=keys[i-1],b=keys[i],u=(t-a[0])/(b[0]-a[0]);u=u*u*(3-2*u);
  return b.slice(1).map((v,j)=>a[j+1]+(v-a[j+1])*u);
 }
 return keys.at(-1).slice(1);
}
function frame(t){
 const s=spec.shots.find(q=>q.start<=t&&t<q.end);if(!s)throw Error('B5 shot gap');
 const local=t-s.start;
 const stageW=portrait?VW:910,stageH=portrait?850:565;
 let scene='';
 for(const e of s.events){
  const [x,y,z,r=0,o=1]=state(e.keys,local);
  if(e.type==='label'){
   scene+=`<text x="${x}" y="${y}" font-size="${z}" font-family="DejaVu Sans" font-weight="bold" fill="${red}" opacity="${o}">${esc(e.text||'')}</text>`;continue;
  }
  if(e.type==='arrow'){
   scene+=art.G(x,y,z,r,art.P('M-55 0H45M24-22L48 0L24 22',9,'none',red),o);continue;
  }
  if(e.type==='box'){
   scene+=art.G(x,y,z,r,art.P('M-55-40H55V40H-55Z',8,red),o);continue;
  }
  const make=assets[e.type];if(!make)throw Error('Unknown B5 artwork');
  scene+=art.place(make(e),{x,y,scale:z,rotation:r,opacity:o});
 }
 const px=portrait?610:1080,py=portrait?1095:510,ps=portrait?.68:.91;
 const presenter=art.place(art.figure({pose:'stand',look:-.7}),{x:px,y:py,scale:ps,rotation:Math.sin(t*3)*1.2});
 const mouthX=px,mouthY=py-169*ps,amp=.5+.5*Math.sin(t*18)*Math.sin(t*7);
 const mouth=`<ellipse cx="${mouthX}" cy="${mouthY}" rx="${15*ps}" ry="${(3+7*amp)*ps}" fill="${ink}"/>`;
 const caption=esc(s.caption||'');
 const capY=portrait?1215:672,capSize=portrait?30:29;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${VW} ${VH}"><rect width="100%" height="100%" fill="${paper}"/>
 <path d="M32 24H${VW-32}M32 ${VH-28}H${VW-32}" stroke="#aaa399" stroke-width="2"/>
 <path d="M32 24H180" stroke="${red}" stroke-width="6"/>
 <g transform="translate(28 56)"><rect width="${stageW-56}" height="${stageH-30}" rx="12" fill="#f5f1e9" stroke="${ink}" stroke-width="3"/><g transform="translate(28 24)">${scene}</g></g>
 ${presenter}${mouth}<text x="${VW/2}" y="${capY}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="${capSize}" fill="${ink}">${caption}</text></svg>`;
}
async function main(){
 const fps=24,ff=spawn(process.argv[4],['-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,'-r',String(fps),'-i','-','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',process.argv[3]],{stdio:['pipe','ignore','inherit']});
 const done=new Promise((resolve,reject)=>{ff.on('error',reject);ff.on('close',c=>c===0?resolve():reject(Error('ffmpeg '+c)))});
 try{for(let n=0;n<Math.round(spec.durationSeconds*fps);n++){
  const buf=await sharp(Buffer.from(frame(n/fps))).removeAlpha().raw().toBuffer();
  if(!ff.stdin.write(buf))await new Promise((resolve,reject)=>{ff.stdin.once('drain',resolve);ff.stdin.once('error',reject)});
 }}finally{ff.stdin.end()}
 await done;
}
main().catch(e=>{console.error(e);process.exitCode=1});
