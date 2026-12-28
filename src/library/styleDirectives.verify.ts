import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { VIDEO_STYLES, VIDEO_STYLE_GROUPS, getVideoStyleGroup } from './videoStyleCatalog';
import { STYLE_DIRECTIVES, getStyleDirective, verifyStyleDirectives } from './styleDirectives';
verifyStyleDirectives();
assert.equal(VIDEO_STYLE_GROUPS.reduce((sum, group) => sum + group.count, 0), VIDEO_STYLES.length);
assert.equal(VIDEO_STYLES.length, 379);
assert.equal(STYLE_DIRECTIVES.length, VIDEO_STYLES.length);
assert.equal(new Set(STYLE_DIRECTIVES.map((style) => style.id)).size, VIDEO_STYLES.length);
assert.deepEqual(VIDEO_STYLE_GROUPS.map((group) => VIDEO_STYLES.filter((style) => getVideoStyleGroup(style) === group.id).length), VIDEO_STYLE_GROUPS.map((group) => group.count));
const root = join(process.cwd(), 'vendor/style-packs/lemo-opuscar/styles');
assert.equal(readdirSync(root).filter((name) => name !== '_template' && existsSync(join(root, name, 'STYLE.md'))).length, 99);
for (const style of VIDEO_STYLES) {
  const guide = getStyleDirective(style.id);
  assert.equal(guide.name, style.name);
  assert.ok(guide.agentPrompt.includes(guide.name));
  assert.ok(guide.agentPrompt.includes(guide.id));
  assert.ok(guide.medium.length > 20 && guide.surface.length > 20 && guide.motion.length > 10);
  assert.equal(guide.checks.length, 3);
  if (getVideoStyleGroup(style) === 'lemo-opuscar') {
    const sourceSlug = String(('sourceDetails' in style ? (style as any).sourceDetails?.slug : undefined) ?? style.id);
    const document = readFileSync(join(root, sourceSlug, 'STYLE.md'), 'utf8');
    const demoDocument = readFileSync(join(root, sourceSlug, 'DEMO.md'), 'utf8');
    const demoFrame = readFileSync(join(root, sourceSlug, 'poster.jpg'));
    assert.ok(document.length > 100, 'missing source style guide: ' + style.id);
    assert.ok(demoDocument.length > 100, 'missing demo manifest: ' + style.id);
    assert.ok(demoFrame.length > 100, 'missing source poster: ' + style.id);
  } else {
    assert.ok('sourceGroup' in style && style.sourceRepo, 'missing source repository: ' + style.id);
    assert.ok(style.sourceDocUrl, 'missing source recipe: ' + style.id);
  }
}
assert.throws(() => getStyleDirective('unknown-style'), /Unknown video style/);
console.log('all 379 style playbooks and seven group mappings verified; original 99 per-style guides and demos verified');
