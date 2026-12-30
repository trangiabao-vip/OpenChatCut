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
const styleId = 'stickman-director-b7';
const sourceGroup = 'stickman-director';
const source = {
  style: 'B7',
  shots: [
    { start: 0, end: 0.5, pose: 'idle', prop: 'phone', palette: 'night', caption: 'A message' },
    { start: 0.5, end: 1, pose: 'point', prop: 'calendar', palette: 'day', caption: 'Pick a time' },
    { start: 1, end: 1.5, pose: 'reach', prop: 'book', palette: 'warm', caption: 'Choose a place' },
    { start: 1.5, end: 2, pose: 'point', prop: 'door', palette: 'day', caption: 'Meet there' },
  ],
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
  assert.equal(manifest.sourceId, 'B7');
} finally {
  await rm(archive, { force: true });
  await rm(video, { force: true });
}
console.log('Stickman B7 pixel render preserves editable source archive');
