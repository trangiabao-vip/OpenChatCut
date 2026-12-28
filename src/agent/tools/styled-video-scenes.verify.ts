import assert from 'node:assert/strict';
import { VIDEO_STYLES } from '../../library/videoStyleCatalog';
import { renderStyledVideo } from './styled-video-scenes';

const style = VIDEO_STYLES.find((item) => item.id === 'art-motion-cave-rock-art');
assert.ok(style);
const args = {
  styleId: style.id,
  sourceGroup: 'art-motion',
  durationSeconds: 1,
  scenes: [{
    title: 'Test scene',
    caption: 'One second style smoke test',
    visualDirection: 'Illustrated cave drawing with a moving light',
    narration: 'Hello',
    language: 'en',
    illustration: 'heart',
    seconds: 1,
  }],
};
const ctx = {
  getDoc: () => ({}) as never,
  getState: () => ({}) as never,
  getCreativeMode: () => null,
  commands: {} as never,
  templates: [],
  audio: [],
  getProjectId: () => 'style-test',
};
const originalFetch = globalThis.fetch;
const calls: Array<{ url: string; init?: RequestInit }> = [];
try {
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === '/generate/video-local') {
      return Response.json({
        ok: true,
        url: '/media/uploads/style-test.mp4',
        renderer: 'OpenChatCut CPU style fallback',
        durationSeconds: 1,
        sizeBytes: 12345,
      });
    }
    return new Response(new Uint8Array([
      0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70,
      0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0,
    ]), { status: 206, headers: { 'content-type': 'video/mp4' } });
  };
  const progress: string[] = [];
  const result = await renderStyledVideo(args, {
    ...ctx,
    onToolProgress: (note) => progress.push(note),
  }) as Record<string, unknown>;
  assert.equal(result.ok, true);
  assert.equal(result.status, 'completed');
  assert.equal(result.styleId, style.id);
  assert.equal(result.sourceGroup, 'art-motion');
  assert.equal(result.renderer, 'OpenChatCut CPU style fallback');
  assert.equal(calls.length, 2);
  assert.equal(new Headers(calls[0]?.init?.headers).get('content-type'), 'application/json');
  assert.equal(new Headers(calls[1]?.init?.headers).get('range'), 'bytes=0-15');
  assert.equal(calls.every((call) => call.init?.signal instanceof AbortSignal), true,
    'both renderer and MP4 verification requests are bounded');
  assert.equal(progress.length, 2);

  const originalWindow = (globalThis as unknown as { window?: unknown }).window;
  (globalThis as unknown as { window: { localStorage: { getItem: () => string; setItem: () => void } } }).window = {
    localStorage: { getItem: () => 'customer-companion', setItem: () => undefined },
  };
  calls.length = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === 'http://127.0.0.1:5199/generate/video-local') {
      return Response.json({
        ok: true, url: '/media/uploads/companion.mp4', renderer: 'OpenChatCut',
        durationSeconds: 1, sizeBytes: 123,
      });
    }
    if (url === 'http://127.0.0.1:5199/media/uploads/companion.mp4') {
      return new Response(new Blob(['mp4'], { type: 'video/mp4' }), { status: 200 });
    }
    if (url.startsWith('/upload?name=')) {
      return Response.json({ path: '/media/uploads/uploaded-companion.mp4' });
    }
    return new Response(new Uint8Array([
      0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70,
      0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0,
    ]), { status: 206, headers: { 'content-type': 'video/mp4' } });
  };
  const companionResult = await renderStyledVideo(args, { ...ctx, onToolProgress: () => undefined }) as Record<string, unknown>;
  assert.equal(companionResult.ok, true);
  assert.equal(companionResult.downloadUrl, '/media/uploads/uploaded-companion.mp4');
  assert.match(String(companionResult.renderer), /customer Companion/);
  assert.deepEqual(calls.map((call) => call.url.startsWith('http://127.0.0.1:5199')
    ? 'companion' : call.url.startsWith('/upload?') ? 'upload' : 'verify'),
    ['companion', 'companion', 'upload', 'verify']);
  if (originalWindow === undefined) delete (globalThis as unknown as { window?: unknown }).window;
  else (globalThis as unknown as { window?: unknown }).window = originalWindow;

  globalThis.fetch = async () => {
    throw new DOMException('Local renderer timed out', 'TimeoutError');
  };
  const timeout = await renderStyledVideo(args, { ...ctx, onToolProgress: () => undefined }) as Record<string, unknown>;
  assert.match(String(timeout.error), /timed out/i);
  console.log('styled video tool: bounded render and MP4 verification return a completed result; timeout returns a clear settled error');
} finally {
  globalThis.fetch = originalFetch;
}
