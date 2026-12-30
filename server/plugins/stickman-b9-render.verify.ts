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
const styleId = 'stickman-director-b9';
const sourceGroup = 'stickman-director';
const source = {
  style: 'B9',
  shots: [{ start: 0, end: 2, caption: 'Pick a time', paths: [
    { id: 'calendar', points: [[200,180],[400,180],[400,360],[200,360],[200,180]] },
    { id: 'line', points: [[200,220],[400,220]], color: [184,41,36] },
    { id: 'check', points: [[260,290],[280,310],[330,260]] },
  ] }],
};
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
  assert.equal(manifest.sourceId, 'B9');
} finally {
  await rm(archive, { force: true });
  await rm(video, { force: true });
}
console.log('Stickman B9 sketch render preserves editable source archive');
