import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { uploadDir } from '../media-dir.ts';
import { renderContentDrivenStyledScenes } from './native-style-engine.ts';

process.env.OPENCHATCUT_DEV_PROFILE_ID = randomUUID();
process.env.OPENCHATCUT_DATA_DIR = join('/tmp', 'occ-stickman-source-' + process.pid);
process.env.OPENCHATCUT_FFMPEG = '/usr/bin/ffmpeg';
process.env.OPENCHATCUT_FFPROBE = '/usr/bin/ffprobe';
const style = process.argv[2] || 'B1';
const styleId = 'stickman-director-' + style.toLowerCase();
const sourceGroup = 'stickman-director';
const plate='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="380" viewBox="0 0 600 380"><rect width="600" height="380" fill="#eee4cf"/><path d="M20 290 Q220 265 580 290 L580 365 L20 365Z" fill="#bb9171" stroke="#302820" stroke-width="4"/><path d="M130 90L250 85L254 210L135 214Z" fill="#a9bca6" stroke="#302820" stroke-width="5"/><path d="M192 88L195 211 M132 150L252 147" stroke="#302820" stroke-width="4"/></svg>';
const layers = style === 'B1' ? [
  {type:'text',text:'Pick a time',x:95,y:110,size:58,bold:true},
  {type:'pose',pose:1,x:720,y:35,w:445}
] : style === 'B2' ? [
  {type:'image',path:'@bao/plate',x:80,y:70,w:600},
  {type:'text',text:'Pick a time',x:740,y:180,size:48,bold:true}
] : [
  {type:'path',id:'calendar',commands:[['M',180,180],['L',470,180],['L',470,460],['L',180,460],['Z']],fill:'#eeeeee',stroke:'#ffffff',lineWidth:5},
  {type:'text',text:'PICK A TIME',x:650,y:180,size:50,bold:true}
];
const source = {style,...(style==='B2'?{embeddedAssets:{plate}}:{}),shots:[{start:0,end:2,layers}]};
const result = await renderContentDrivenStyledScenes(styleId, sourceGroup, {
  aspect: '16:9', renderMode: 'author', sourceProjectJson: JSON.stringify(source),
  scenes: [{ styleId, sourceGroup, kind: 'custom', title: 'Choose a time',
    caption: 'Choose a time', visualDirection: 'A figure presents a calendar',
    narration: 'Choose a time.', language: 'en', illustration: 'calendar', seconds: 2 }],
}, 2);
assert.ok('sourceProjectUrl' in result && typeof result.sourceProjectUrl === 'string');
const archive = join(uploadDir(), basename(result.sourceProjectUrl));
const video = join(uploadDir(), basename(result.url));
try {
  assert.equal((await readFile(video)).toString('ascii', 4, 8), 'ftyp');
  const stored = JSON.parse(execFileSync('unzip', ['-p', archive, 'source-project.json'], { encoding: 'utf8' }));
  assert.deepEqual(stored, source);
  const manifest = JSON.parse(execFileSync('unzip', ['-p', archive, 'manifest.json'], { encoding: 'utf8' }));
  assert.equal(manifest.styleId, styleId);
  assert.equal(manifest.sourceId, style);
} finally {
  await rm(archive, { force: true });
  await rm(video, { force: true });
}
console.log('Stickman native render preserves editable source archive');
