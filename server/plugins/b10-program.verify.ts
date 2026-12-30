import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { uploadDir } from '../media-dir.ts';
import { renderContentDrivenStyledScenes } from './native-style-engine.ts';

process.env.OPENCHATCUT_DEV_PROFILE_ID = randomUUID();
process.env.OPENCHATCUT_DATA_DIR = join('/tmp', 'occ-stickman-source-' + process.pid);
process.env.OPENCHATCUT_FFMPEG = '/usr/bin/ffmpeg';
process.env.OPENCHATCUT_FFPROBE = '/usr/bin/ffprobe';
const styleId = 'stickman-director-b10';
const sourceGroup = 'stickman-director';
import { compileB10 } from './b10-program.ts';

for (const program of ['while(true){}', 'return process.env', 'return require("fs")',
  'return fetch("/")', 'return []', 'return [{pose:"open",caption:"fake"}]']) {
  await assert.rejects(compileB10(program, [{}], { shots: [{}] }), /B10/);
}
const program = "return scenes.map((s,i)=>i===0?{pose:'think',setting:'study'}:{pose:s.caption.includes('19')?'reach':'point',setting:'street',palette:'cool'})";
let sourceProjectJson = JSON.stringify({ style: 'B10', program });
const frames: Buffer[][] = [];
for (const hour of [18, 19]) {
  const scenes = ['Bạn thích cà phê chứ?', 'Hẹn lúc ' + hour + ' giờ nhé?'].map(caption => ({
    styleId, sourceGroup, kind: 'custom' as const, title: caption, caption,
    visualDirection: 'Café', narration: caption, language: 'vi' as const,
    illustration: 'calendar' as const, seconds: 2,
  }));
  const result = await renderContentDrivenStyledScenes(styleId, sourceGroup, {
    aspect: '16:9', renderMode: 'content', scenes, sourceProjectJson,
  }, 4);
  assert.ok('sourceProjectUrl' in result && typeof result.sourceProjectUrl === 'string');
  const archive = join(uploadDir(), basename(result.sourceProjectUrl));
  const video = join(uploadDir(), basename(result.url));
  sourceProjectJson = execFileSync('unzip', ['-p', archive, 'source-project.json'], { encoding: 'utf8' });
  const stored = JSON.parse(sourceProjectJson);
  assert.equal(stored.program, program);
  assert.equal(stored.shots[1].caption, scenes[1]!.caption);
  assert.equal(stored.shots[1].pose, hour === 18 ? 'point' : 'reach');
  assert.equal((await readFile(video)).toString('ascii', 4, 8), 'ftyp');
  const info = JSON.parse(execFileSync('ffprobe', ['-v','error','-show_streams','-show_format','-of','json',video], { encoding:'utf8' }));
  assert.ok(Math.abs(Number(info.format.duration) - 4) < .1);
  assert.ok(info.streams.some((s: {codec_type:string}) => s.codec_type === 'audio'));
  const pair = [1,3].map(time => execFileSync('ffmpeg', ['-v','error','-ss',String(time),'-i',video,'-frames:v','1','-vf','scale=160:90','-pix_fmt','gray','-f','rawvideo','-']));
  for (const frame of pair) assert.ok(frame.length === 14400 && Math.max(...frame)-Math.min(...frame)>50);
  frames.push(pair);
  console.log(video, info.format.duration);
}
const delta = (i: number) => frames[0]![i]!.reduce((sum,x,j)=>sum+Math.abs(x-frames[1]![i]![j]!),0)/14400;
console.log('Scene differences', delta(0), delta(1));
assert.ok(delta(0)<1 && delta(1)>delta(0));
