import assert from 'node:assert/strict';
import { BAO_API_ORIGIN, installBaoApiBridge, rewriteBaoApiUrl, rewriteBaoMediaUrl } from './baoHttpBridge';

const origin = 'https://ai.baobaooo.com';
const upload = rewriteBaoApiUrl('/upload?name=clip.mp4', origin);
assert.ok(upload);
assert.equal(upload.origin, BAO_API_ORIGIN);
assert.equal(upload.pathname, '/api/bao-edit/upload');
assert.equal(upload.search, '?name=clip.mp4');

const presign = rewriteBaoApiUrl('/upload/presign', origin);
assert.ok(presign);
assert.equal(presign.href, `${BAO_API_ORIGIN}/api/bao-edit/upload/presign`);

assert.equal(
  rewriteBaoApiUrl('https://cdn.example.test/upload', origin),
  null,
  'external upload URLs must remain presigned/external',
);
assert.equal(
  rewriteBaoApiUrl('/settings', origin),
  null,
  'non-API shell paths must not be rewritten',
);

const media = rewriteBaoMediaUrl('/media/uploads/demo.mp4', origin, 'test-tenant-token');
assert.ok(media);
assert.equal(media.href, BAO_API_ORIGIN + '/api/bao-edit/media/uploads/demo.mp4?token=test-tenant-token');
assert.equal(rewriteBaoMediaUrl('/assets/demo.mp4', origin, 'test-tenant-token'), null);
assert.equal(rewriteBaoMediaUrl('/media/uploads/demo.mp4', origin, ''), null);

class FakeXhr {
  opened: [string, string | URL, boolean, string | null | undefined, string | null | undefined] | null = null;
  headers = new Map<string, string>();
  body: XMLHttpRequestBodyInit | null | undefined;
  open(method: string, url: string | URL, async = true, username?: string | null, password?: string | null): void {
    this.headers.clear();
    this.opened = [method, url, async, username, password];
  }
  setRequestHeader(name: string, value: string): void { this.headers.set(name.toLowerCase(), value); }
  send(body?: XMLHttpRequestBodyInit | null): void { this.body = body; }
}

const globals = globalThis as unknown as { window: Window | undefined; XMLHttpRequest: typeof XMLHttpRequest | undefined };
const previousWindow = globals.window;
const previousXhr = globals.XMLHttpRequest;
const fakeWindow = {
  location: { origin, href: origin + '/#tab=edit' },
  fetch: async () => new Response(null, { status: 200 }),
} as unknown as Window;
globals.window = fakeWindow;
globals.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
try {
  const restore = installBaoApiBridge(() => 'test-tenant-token');
  const xhr = new FakeXhr();
  xhr.open('POST', '/upload?name=clip.mp4', true);
  xhr.send('media-bytes');
  assert.ok(xhr.opened);
  assert.equal(String(xhr.opened[1]), BAO_API_ORIGIN + '/api/bao-edit/upload?name=clip.mp4');
  assert.equal(xhr.headers.get('authorization'), 'Bearer test-tenant-token');
  assert.equal(xhr.headers.get('x-bao-tenant-request'), '1');
  assert.equal(xhr.body, 'media-bytes');
  xhr.open('GET', 'https://cdn.example.test/upload');
  xhr.send();
  assert.equal(xhr.headers.size, 0, 'reusing an XHR for an external URL must not leak tenant headers');
  restore();
} finally {
  if (previousWindow) globals.window = previousWindow;
  else globals.window = undefined;
  if (previousXhr) globals.XMLHttpRequest = previousXhr;
  else globals.XMLHttpRequest = undefined;
}

console.log('baoHttpBridge.verify OK');
