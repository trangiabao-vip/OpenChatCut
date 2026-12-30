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
const styleId = 'stickman-director-b6';
const sourceGroup = 'stickman-director';
const source = {
  style: 'B6',
  tracks: {},
  shots: [{start:0,beat:'Present the choice',set:'street',
    camera:{aim:[0,0,1],distance:6,span:3},
    objects:[{actor:'fay',face:'smile',at:[0,0,0]},{shape:'box',at:[.7,0,.5],size:[.2,.2,.2]}]}],
};
const result = await renderContentDrivenStyledScenes(styleId, sourceGroup, {
  aspect: '16:9', renderMode: 'author', sourceProjectJson: JSON.stringify(source),
  scenes: [{ styleId, sourceGroup, kind: 'custom', title: 'Choose a time',
    caption: 'Choose a time', visualDirection: 'A figure presents a calendar',
    narration: 'Choose a time.', language: 'en', illustration: 'calendar', seconds: 1 }],
}, 1);
assert.ok('sourceProjectUrl' in result && typeof result.sourceProjectUrl === 'string');
const archive = join(uploadDir(), basename(result.sourceProjectUrl));
const video = join(uploadDir(), basename(result.url));
try {
  assert.equal((await readFile(video)).toString('ascii', 4, 8), 'ftyp');
  const stored = JSON.parse(execFileSync('unzip', ['-p', archive, 'source-project.json'], { encoding: 'utf8' }));
  assert.deepEqual(stored, source);
  const manifest = JSON.parse(execFileSync('unzip', ['-p', archive, 'manifest.json'], { encoding: 'utf8' }));
  assert.equal(manifest.styleId, styleId);
  assert.equal(manifest.sourceId, 'B6');
} finally {
  await rm(archive, { force: true });
  await rm(video, { force: true });
}
console.log('Stickman B6 Studio 62 render preserves editable source archive');
