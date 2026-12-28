import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { uploadDir } from '../media-dir.ts';
import { VIDEO_STYLES } from '../../src/library/videoStyleCatalog.ts';
import { renderNativeStyledScenes } from './native-style-engine.ts';

process.env.OPENCHATCUT_DEV_PROFILE_ID = randomUUID();
process.env.OPENCHATCUT_DATA_DIR = join('/tmp', 'occ-source-adapter-verify-' + process.pid);
process.env.OPENCHATCUT_FFMPEG = '/usr/bin/ffmpeg';
process.env.OPENCHATCUT_FFPROBE = '/usr/bin/ffprobe';
const scenes = (styleId: string, sourceGroup: string) => [{
  title: 'Hẹn đi chơi lần đầu',
  caption: 'Mời cô ấy bằng một lời rủ rõ ràng và nhẹ nhàng.',
  visualDirection: 'Tin nhắn hiện theo nhịp; thời gian và địa điểm được nhấn rõ.',
  narration: 'Hãy rủ đi chơi bằng một đề nghị cụ thể và tôn trọng.',
  illustration: 'conversation', seconds: 2, styleId, sourceGroup, language: 'vi',
}];
const cases = [
  ['doorless-explainer-012-social-thread-viral', 'doorless-explainer', 'ExplainerVideo/SceneAdapter/social-thread-viral'],
  ['stickman-director-b1', 'stickman-director', 'StickmanVideoDirector/SceneAdapter/B1'],
] as const;
for (const [styleId, group, renderer] of cases) {
  assert.ok(VIDEO_STYLES.some((style) => style.id === styleId), styleId + ': catalog entry missing');
  const result = await renderNativeStyledScenes(styleId, group, scenes(styleId, group), 2);
  assert.equal(result.sourceRenderer, renderer);
  assert.deepEqual([result.width, result.height], [1280, 720]);
  const outputPath = join(uploadDir(), basename(result.url));
  try {
    const bytes = await readFile(outputPath);
    assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
    assert.ok((await stat(outputPath)).size > 10000);
    const probe = JSON.parse(execFileSync('/usr/bin/ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-show_entries', 'stream=codec_type,codec_name,width,height', '-of', 'json', outputPath], { encoding: 'utf8' }));
    const video = probe.streams.find((stream: any) => stream.codec_type === 'video');
    const audio = probe.streams.find((stream: any) => stream.codec_type === 'audio');
    assert.deepEqual([video.codec_name, video.width, video.height], ['h264', 1280, 720]);
    assert.equal(audio.codec_name, 'aac');
    assert.ok(Number(probe.format.duration) >= 1.9 && Number(probe.format.duration) <= 2.1);
  } finally { await rm(outputPath, { force: true }); }
}
console.log('source style adapter checks passed for Explainer and Stickman with shared Scene JSON');
