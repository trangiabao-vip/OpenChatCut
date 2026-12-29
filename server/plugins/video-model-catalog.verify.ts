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
