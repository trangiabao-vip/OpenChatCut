import { readFileSync } from 'node:fs';

const ids = new Set(['minimax_h3_singularity_v2', 'minimax_h3_ref2va_hyperflow']);
const catalog = JSON.parse(readFileSync(new URL('../../src/library/wanVideoCatalog.json', import.meta.url), 'utf8'));

export function refSchema(id: string, schema: Record<string, any>) {
  if (!ids.has(id)) return schema;
  const model = catalog.ingredientModels.find((m: {modelType: string}) => m.modelType === id);
  if (!model) return schema;
  const meta = schema.metadata ?? {};
  const roles = meta.media_inputs ?? {};
  const modes = schema.setting_values?.video_prompt_type ?? {};
  return {
    ...schema,
    metadata: { ...meta, media_inputs: {
      ...roles,
      image: roles.image ?? { multiple_references: model.multipleReferences, background: model.supportsBackground },
      video: roles.video ?? { reference: model.supportsVideoReference },
      audio: roles.audio ?? { reference: model.supportsAudioReference },
    } },
    setting_values: { ...schema.setting_values, video_prompt_type: {
      ...modes, image_ref_choices: modes.image_ref_choices ?? { choices: model.modes },
    } },
    resolution_choices: schema.resolution_choices?.length ? schema.resolution_choices : model.resolutions,
  };
}

export function refModes(id: string, input: {
  refImagePaths?: string[], refVideoPaths?: string[], refAudioPaths?: string[],
  settings?: {video_prompt_type?: unknown} | Record<string, unknown>,
}) {
  if (!ids.has(id)) return {};
  const videos = input.refVideoPaths?.length ?? 0;
  const audio = input.refAudioPaths?.length ?? 0;
  if (videos > 3 || audio > 3) throw new Error('Ref2VA supports up to three videos and three audio references.');
  const images = input.refImagePaths?.length ? (input.settings?.video_prompt_type === 'KI' ? 'KI' : 'I') : '';
  return {
    video_prompt_type: images + ['', 'V-U', 'V+-U', 'V+*-U'][videos],
    audio_prompt_type: ['', 'A', 'AB', 'ABD'][audio],
  };
}
