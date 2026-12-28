import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const output = resolve('dist/embed');
const iconPath = join(output, 'openchatcut-icon.png');
assert.ok((await stat(iconPath)).size > 1_000, 'the embedded OpenChatCut icon must be emitted beside the embed');

async function filesUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesUnder(path));
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(path);
  }
  return files;
}

const javascript = await Promise.all((await filesUnder(output)).map(async (path) => ({
  path,
  source: await readFile(path, 'utf8'),
})));
const entry = javascript.find(({ path }) => path === join(output, 'bao-embed.js'));
assert.ok(entry?.source.includes('baoHttpBridge'), 'the embed entry must load the shared Bao API bridge');
assert.ok(javascript.some(({ path, source }) => path.includes('baoHttpBridge-')
  && source.includes('XMLHttpRequest') && source.includes('x-bao-tenant-request')),
  'the built bridge must rewrite XHR uploads and attach tenant headers');
assert.ok(javascript.some(({ source }) => source.includes('/embed/openchatcut-icon.png')),
  'the embed must reference the icon under its hosted /embed base path');

console.log('verify-bao-embed-assets OK');
