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
const styleId = 'stickman-director-b10';
const sourceGroup = 'stickman-director';
for (const [aspect, caption, direction, expectedPose] of [
  ['16:9', 'Choose a time', 'A figure presents a calendar', 'point'],
  ['9:16', 'Nhớ điều cô ấy thích', 'Suy nghĩ bên kệ sách', 'think'],
] as const) {
  const result = await renderContentDrivenStyledScenes(styleId, sourceGroup, {
    aspect, renderMode: 'content',
    scenes: [{ styleId, sourceGroup, kind: 'custom', title: 'Choose a time',
      caption, visualDirection: direction,
      narration: 'Choose a time.', language: 'en', illustration: 'calendar', seconds: 2 }],
  }, 2);
  assert.ok('sourceProjectUrl' in result && typeof result.sourceProjectUrl === 'string');
  const archive = join(uploadDir(), basename(result.sourceProjectUrl));
  const video = join(uploadDir(), basename(result.url));
  try {
    assert.equal((await readFile(video)).toString('ascii', 4, 8), 'ftyp');
    const stored = JSON.parse(execFileSync('unzip', ['-p', archive, 'source-project.json'], { encoding: 'utf8' }));
    assert.equal(stored.shots[0].caption, caption);
    assert.equal(stored.shots[0].pose, expectedPose);
    const manifest = JSON.parse(execFileSync('unzip', ['-p', archive, 'manifest.json'], { encoding: 'utf8' }));
    assert.equal(manifest.styleId, styleId);
    assert.equal(manifest.sourceId, 'B10');
  } finally {
    await rm(archive, { force: true });
    await rm(video, { force: true });
  }
}
console.log('Stickman B10 storytelling render preserves editable source archive');
