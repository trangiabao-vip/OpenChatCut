import fs from 'node:fs';
const catalog = JSON.parse(fs.readFileSync(new URL('../../src/library/wanVideoCatalog.json', import.meta.url), 'utf8'));
const expected = {
  frameModels: ['ltx2_25_22B', 'ltx2_25_22B_distilled', 'minimax_h3_fl2va_pdd'],
  ingredientModels: ['minimax_h3_singularity_v2', 'minimax_h3_ref2va_hyperflow', 'ltx2_25_22B_msr'],
};
for (const [group, ids] of Object.entries(expected)) {
  const actual = new Set(catalog[group].map((model) => model.modelType));
  for (const id of ids) if (!actual.has(id)) throw new Error(`${group} missing ${id}`);
}
console.log('video model catalog OK');

import assert from 'node:assert/strict';
import { refSchema, refModes } from './ref2va.ts';
const mixed = { refImagePaths: ['background', 'boat'], refVideoPaths: ['motion'], refAudioPaths: ['ambient'], settings: {video_prompt_type: 'KI'} };
for (const id of expected.ingredientModels.slice(0, 2)) {
  const schema = refSchema(id, {metadata: {media_inputs: {}}});
  assert.equal(schema.metadata.media_inputs.image.multiple_references, true);
  assert.equal(schema.metadata.media_inputs.image.background, true);
  assert.equal(schema.metadata.media_inputs.video.reference, true);
  assert.equal(schema.metadata.media_inputs.audio.reference, true);
  assert.ok(schema.setting_values.video_prompt_type.image_ref_choices.choices.some((x: {value: string}) => x.value === 'KI'));
  assert.ok(schema.resolution_choices.some((x: {value: string}) => x.value === '576x320'));
  assert.deepEqual(refModes(id, mixed), {video_prompt_type: 'KIV-U', audio_prompt_type: 'A'});
  assert.equal(refSchema(id, {metadata:{media_inputs:{audio:{reference:false}}}}).metadata.media_inputs.audio.reference, false);
  assert.throws(() => refModes(id, {refAudioPaths: ['1','2','3','4']}));
}
for (const id of [...expected.frameModels, 'ltx2_25_22B_msr']) {
  assert.deepEqual(refModes(id, mixed), {});
  assert.deepEqual(refSchema(id, {}), {});
}

import { uploadVideoReference } from '../../src/components/chat/uploadVideoReference.ts';
const originalFetch = globalThis.fetch;
try {
  for (const [name, type] of [['first & last.png', 'image/png'], ['boat.mp4', 'video/mp4'], ['audio.wav', 'audio/wav']]) {
    const file = new File([new Uint8Array([0, 255, 34, 13])], name, {type});
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/upload?name=' + encodeURIComponent(name));
      assert.equal(init?.body, file);
      return Response.json({path: '/media/uploads/' + name});
    };
    await uploadVideoReference(file);
  }
} finally {
  globalThis.fetch = originalFetch;
}
