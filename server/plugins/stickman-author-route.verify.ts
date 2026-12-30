import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'vite';
import { localVideoGenerationPlugin } from './local-video-generation.ts';

const vite = await createServer({
  configFile: false,
  logLevel: 'silent',
  appType: 'custom',
  server: { middlewareMode: true },
  plugins: [localVideoGenerationPlugin()],
});
const http = createHttpServer(vite.middlewares);
await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
try {
  const address = http.address();
  assert.ok(address && typeof address !== 'string');
  const scene = {
    kind: 'custom', title: 'Invitation', caption: 'Choose a time',
    visualDirection: 'Two people discuss a calendar', narration: 'Choose a time.',
    illustration: 'conversation', seconds: 3,
    styleId: 'stickman-director-b4', sourceGroup: 'stickman-director',
  };
  const request = (renderMode: string) => fetch('http://127.0.0.1:' + address.port + '/generate/video-local', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ styleId: scene.styleId, sourceGroup: scene.sourceGroup,
      scenes: [scene], renderMode, sourceProjectJson: JSON.stringify({ style: 'B4' }) }),
  });
  const author = await request('author');
  const body = await author.json() as { error?: string };
  assert.equal(author.status, 503);
  assert.match(String(body.error), /renderer is unavailable or failed/);
  const invalid = await request('invalid');
  assert.equal(invalid.status, 400);
  assert.match(String((await invalid.json() as { error?: string }).error), /renderMode/);
} finally {
  await new Promise<void>((resolve) => http.close(() => resolve()));
  await vite.close();
}
console.log('Stickman author route accepts author mode and rejects invalid modes');
