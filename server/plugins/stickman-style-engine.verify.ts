import assert from 'node:assert/strict';
import { renderContentDrivenStyledScenes } from './native-style-engine.ts';

const scene = { kind: 'custom', title: 'Mời đi chơi', caption: 'Lời mời cụ thể', visualDirection: 'Một người đưa lịch hẹn cho người kia', narration: 'Hãy mời rõ ngày giờ.', language: 'vi', illustration: 'conversation', seconds: 3 };
const render = (style: string, sourceProjectJson: string) => renderContentDrivenStyledScenes(
  'stickman-director-' + style.toLowerCase(),
  'stickman-director',
  { scenes: [{ ...scene, styleId: 'stickman-director-' + style.toLowerCase(), sourceGroup: 'stickman-director' }], aspect: '16:9', sourceProjectJson, renderMode: 'author' },
  3,
);

await assert.rejects(() => render('b3', JSON.stringify({ style: 'B2', shots: [{ start: 0, end: 3, layers: [{ type: 'text', text: 'x' }] }] })), /must match selected style B3/);
await assert.rejects(() => render('b2', JSON.stringify({ style: 'B2', shots: [{ start: 0, end: 3, layers: [{ type: 'image', path: '@bao/missing' }] }] })), /declared @bao SVG assets/);
await assert.rejects(() => render('b2', JSON.stringify({ style: 'B2', embeddedAssets: { scene: '<svg><script>alert(1)</script></svg>' }, shots: [{ start: 0, end: 3, layers: [{ type: 'image', path: '@bao/scene' }] }] })), /self-contained SVG source/);
await assert.rejects(() => render('b4', JSON.stringify({ style: 'B4', shots: [] })), /B4 requires a nativeProject and files containing the actual story artwork/);
await assert.rejects(() => render('b5', JSON.stringify({ style: 'B5', shots: [] })), /B5 requires authored visual events/);
console.log('Stickman upstream route guards passed');
