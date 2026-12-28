import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { uploadDir } from '../media-dir.ts';
import { VIDEO_STYLES } from '../../src/library/videoStyleCatalog.ts';
import { renderContentDrivenStyledScenes } from './native-style-engine.ts';

process.env.OPENCHATCUT_DEV_PROFILE_ID = randomUUID();
process.env.OPENCHATCUT_DATA_DIR = join('/tmp', 'occ-content-driven-smoke-' + process.pid);
process.env.OPENCHATCUT_FFMPEG = '/usr/bin/ffmpeg';
process.env.OPENCHATCUT_FFPROBE = '/usr/bin/ffprobe';

const representatives = new Map<string, (typeof VIDEO_STYLES)[number]>();
for (const style of VIDEO_STYLES) {
  const group = String((style as any).sourceGroup ?? 'lemo-opuscar');
  const sourceId = String((style as any).sourceDetails?.sourceStyleId ?? '');
  if (!representatives.has(group) || (group === 'stickman-director' && sourceId === 'B1')) representatives.set(group, style);
}
assert.equal(representatives.size, 7, 'expected all seven source groups');

const scenePlan = (style: (typeof VIDEO_STYLES)[number]) => {
  const group = String((style as any).sourceGroup ?? 'lemo-opuscar');
  return [
    {
      kind: 'chat',
      title: 'Lời mời cụ thể',
      caption: 'Mời đi chơi bằng thời gian và địa điểm rõ ràng.',
      visualDirection: 'Tin nhắn xuất hiện từng dòng; lịch và địa điểm được nhấn bằng màu chủ đạo.',
      narration: 'Mời đi chơi bằng thời gian và địa điểm rõ ràng.',
      illustration: 'conversation',
      assets: [{ type: 'phone', label: 'Tin nhắn' }],
      data: { messages: ['Chiều thứ Bảy đi cà phê nhé?', 'Quán gần công viên, 3 giờ'] },
      seconds: 1,
      styleId: style.id,
      sourceGroup: group,
      language: 'vi',
    },
    {
      kind: 'choices',
      title: 'Tạo cảm giác thoải mái',
      caption: 'Để người ấy có quyền chọn, cuộc hẹn sẽ tự nhiên hơn.',
      visualDirection: 'Hai lựa chọn hiện thành thẻ; chuyển động camera nhẹ sang cảnh kết luận.',
      narration: 'Để người ấy có quyền chọn, cuộc hẹn sẽ tự nhiên hơn.',
      illustration: 'rings',
      assets: [{ type: 'calendar', label: 'Lịch' }],
      data: { choices: ['Thứ Bảy · 15:00', 'Chủ Nhật · 10:00'] },
      seconds: 1,
      styleId: style.id,
      sourceGroup: group,
      language: 'vi',
    },
  ];
};

const results: Array<Record<string, unknown>> = [];
for (const [group, style] of representatives) {
  const rendered = await renderContentDrivenStyledScenes(style.id, group, scenePlan(style), 2);
  assert.equal(rendered.renderer, 'ContentDrivenStyle');
  assert.equal(rendered.sceneModel, 'shared-scene-json-v1');
  const sourceId = String((style as any).sourceDetails?.sourceStyleId ?? (style as any).sourceDetails?.slug ?? style.id);
  assert.equal(rendered.styleAdapter, group + '/' + sourceId);
  if (group === 'stickman-director' && sourceId === 'B1') assert.equal(rendered.sourceRenderer, 'StickmanVideoDirector/B1/CodeEngine');
  const path = join(uploadDir(), basename(rendered.url));
  try {
    const bytes = await readFile(path);
    assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
    assert.ok((await stat(path)).size > 10_000);
    const probe = JSON.parse(execFileSync('/usr/bin/ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration',
      '-show_entries', 'stream=codec_type,codec_name,width,height',
      '-of', 'json', path,
    ], { encoding: 'utf8' })) as { format: { duration: string }; streams: Array<any> };
    const video = probe.streams.find((stream) => stream.codec_type === 'video');
    const audio = probe.streams.find((stream) => stream.codec_type === 'audio');
    assert.equal(video?.codec_name, 'h264');
    assert.deepEqual([video?.width, video?.height], [1280, 720]);
    assert.equal(audio?.codec_name, 'aac');
    assert.ok(Number(probe.format.duration) >= 1.9 && Number(probe.format.duration) <= 2.1);
    const frame0 = execFileSync('/usr/bin/ffmpeg', ['-nostdin','-v','error','-ss','0.1','-i',path,'-frames:v','1','-f','md5','-'], { encoding: 'utf8' }).trim();
    const frame1 = execFileSync('/usr/bin/ffmpeg', ['-nostdin','-v','error','-ss','1.1','-i',path,'-frames:v','1','-f','md5','-'], { encoding: 'utf8' }).trim();
    assert.notEqual(frame0, frame1, group + ': scenes did not change visually');
    results.push({ group, styleId: style.id, renderer: rendered.renderer, sourceRenderer: rendered.sourceRenderer, durationSeconds: Number(probe.format.duration) });
  } finally {
    await rm(path, { force: true });
  }
}
console.log(JSON.stringify({ ok: true, mode: 'content', groups: results }, null, 2));