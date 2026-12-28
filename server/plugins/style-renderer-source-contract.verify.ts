
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VIDEO_STYLES, VIDEO_STYLE_GROUPS } from '../../src/library/videoStyleCatalog.ts';

const root = process.cwd();
const allowed = new Set(['lemo-opuscar', 'motion-pack', 'open-video-harness', 'animation-styles', 'art-motion', 'doorless-explainer', 'stickman-director']);
const counts = new Map<string, number>();
for (const style of VIDEO_STYLES as any[]) {
  const group = String(style.sourceGroup ?? 'lemo-opuscar');
  assert.ok(allowed.has(group), style.id + ': unknown source group ' + group);
  counts.set(group, (counts.get(group) ?? 0) + 1);
  assert.ok(style.sourceDetails, style.id + ': missing sourceDetails');
  assert.ok(style.sourceRepositoryPath, style.id + ': missing sourceRepositoryPath');
}
const lemoStyles = (VIDEO_STYLES as any[]).filter((style) => style.sourceGroup === 'lemo-opuscar');
assert.equal(lemoStyles.length, 99);
const explainerStyles = (VIDEO_STYLES as any[]).filter((style) => style.sourceGroup === 'doorless-explainer');
assert.equal(explainerStyles.length, 133);
for (const style of explainerStyles) {
  assert.match(String(style.sourceDetails?.slug ?? ''), /^[a-z0-9-]+$/);
  assert.match(String(style.sourcePreviewUrl ?? ''), /raw\.githubusercontent\.com\/doorlessai\/explainer-video\/.+\/docs\/thumbnails\/covers\/\d{3}-[a-z0-9-]+\.jpg$/);
}
const stickmanStyles = (VIDEO_STYLES as any[]).filter((style) => style.sourceGroup === 'stickman-director');
assert.equal(stickmanStyles.length, 20);
for (const style of stickmanStyles) {
  assert.match(String(style.sourceDetails?.sourceStyleId ?? ''), /^[AB]\d+$/);
  assert.match(String(style.sourcePreviewUrl ?? ''), /^https:\/\/cdn\.jsdelivr\.net\/gh\/doorlessai\/stickman-video-director@.+\.gif$/);
}
for (const style of lemoStyles) {
  assert.match(String(style.sourceDetails?.slug ?? ''), /^[a-z0-9-]+$/);
  assert.match(String(style.sourcePreviewUrl ?? ''), /^https:\/\/lemomo-ai\.github\.io\/lemo-opuscar-films\/.+\.mp4$/);
}
assert.equal(VIDEO_STYLES.length, 379);
for (const group of VIDEO_STYLE_GROUPS as any[]) {
  assert.equal(counts.get(group.id) ?? 0, group.count, group.id + ': catalog count mismatch');
}
const required: Record<string, string> = {
  'lemo-opuscar': 'core/render/video.mjs',
  'art-motion': 'scripts/engine/render.py',
  'open-video-harness': 'tools/swatch_render.py',
  'animation-styles': 'src/catalog.ts',
  'motion-pack': 'tools/mp.mjs',
  'doorless-explainer': '../explainer-video/core/render/readcheck.mjs',
  'stickman-director': '../stickman-video-director/skills/directing-stickman-videos/SKILL.md',
};
for (const [group, file] of Object.entries(required)) {
  const packPath = group === 'doorless-explainer' ? join(root, 'vendor/style-packs/explainer-video', 'core/render/readcheck.mjs')
    : group === 'stickman-director' ? join(root, 'vendor/style-packs/stickman-video-director', 'skills/directing-stickman-videos/SKILL.md')
    : join(root, 'vendor/style-packs', group, file);
  await access(packPath);
}
const route = await readFile(join(root, 'server/plugins/local-video-generation.ts'), 'utf8');
assert.match(route, /Source style renderer failed/);
assert.doesNotMatch(route, /OpenChatCut CPU style fallback/);
assert.doesNotMatch(route, /requestedGroup === 'lemo-opuscar'\)\s*\{\s*const result = await renderStyledScenes/);
console.log(JSON.stringify({ ok: true, styles: VIDEO_STYLES.length, counts: Object.fromEntries(counts), sourcePacks: Object.keys(required) }));
