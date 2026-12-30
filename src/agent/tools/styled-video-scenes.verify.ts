import assert from 'node:assert/strict';
import { VIDEO_STYLES } from '../../library/videoStyleCatalog';
import { createStyledVideoScenes, renderStyledVideo } from './styled-video-scenes';
import { activeTimeline } from '../../editor/types';
import { deleteProject, loadProject } from '../../persist/projectStore';

const style = VIDEO_STYLES.find((item) => item.id === 'art-motion-cave-rock-art');
assert.ok(style);
const args = {
  styleId: style.id,
  sourceGroup: 'art-motion',
  durationSeconds: 3,
  scenes: [{
    title: 'Test scene',
    caption: 'One second style smoke test',
    visualDirection: 'Illustrated cave drawing with a moving light',
    narration: 'Hello',
    language: 'en',
    illustration: 'heart',
    seconds: 1,
  }, {
    title: 'Second test scene',
    caption: 'A second editable scene',
    visualDirection: 'A clean closing card',
    narration: 'See you soon',
    language: 'en',
    illustration: 'book',
    seconds: 2,
  }],
};
const aliasPlan = await createStyledVideoScenes({
  styleId: 'deep-space-explainer',
  sourceGroup: 'open-video-harness',
  durationSeconds: 1,
  scenes: [{
    title: 'Alias style',
    caption: 'The selected style slug is normalized.',
    visualDirection: 'Deep space explainer treatment with gold light and blue observers.',
    narration: 'The style ID is normalized before rendering.',
    language: 'en',
    illustration: 'heart',
    seconds: 1,
  }],
}, {} as never) as Record<string, unknown>;
assert.equal(aliasPlan.ok, true);
assert.equal(aliasPlan.styleId, 'open-video-harness-deep-space-explainer');
assert.equal(aliasPlan.sourceGroup, 'open-video-harness');
assert.equal((aliasPlan.scenes as Array<Record<string, unknown>>)[0]?.styleId, 'open-video-harness-deep-space-explainer');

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
const globalValues = globalThis as unknown as Record<string, unknown>;
const originalWindow = globalValues.window;
const savedPreferences = new Map<string, string>();
Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: { setItem: (key: string, value: string) => savedPreferences.set(key, value) } } });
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
        durationSeconds: 3,
        sizeBytes: 12345,
        width: 1280,
        height: 720,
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
  assert.equal(result.sceneClipCount, 2);
  assert.equal(typeof result.editorUrl, 'string');
  const projectId = String(result.projectId);
  assert.deepEqual(JSON.parse(savedPreferences.get(`bao.video-style.selection:${result.projectId}`) ?? 'null'), { styleCategory: 'art-motion', visualStyleId: style.id });
  const saved = await loadProject(projectId);
  assert.ok(saved, 'render tool creates a persisted project');
  assert.equal(saved.assets.length, 1);
  assert.deepEqual([saved.timelines[0]?.width, saved.timelines[0]?.height], [1280, 720]);
  const timeline = activeTimeline(saved);
  assert.deepEqual(timeline.items.map((item) => [item.startFrame, item.durationInFrames, item.srcInFrame]), [[0, 30, 0], [30, 60, 30]]);
  assert.equal(timeline.items.every((item) => item.src === '/media/uploads/style-test.mp4'), true);
  await deleteProject(projectId);
  assert.equal(calls.length, 2);
  assert.equal(new Headers(calls[0]?.init?.headers).get('content-type'), 'application/json');
  assert.equal(new Headers(calls[1]?.init?.headers).get('range'), 'bytes=0-15');
  assert.equal(calls.every((call) => call.init?.signal instanceof AbortSignal), true,
    'both renderer and MP4 verification requests are bounded');
  assert.equal(progress.length, 2);

  const stickman = VIDEO_STYLES.find((item) => item.id === 'stickman-director-b1');
  assert.ok(stickman);
  const upstreamCalls: string[] = [];
  globalThis.fetch = async (input) => {
    upstreamCalls.push(String(input));
    if (String(input) === '/api/probe-media') {
      return Response.json({ probe: { format: { duration: '3' }, streams: [
        { codec_type: 'video', codec_name: 'h264', width: 1280, height: 720 },
        { codec_type: 'audio', codec_name: 'aac' },
      ] } });
    }
    return new Response(new Uint8Array([
      0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70,
      0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0,
    ]), { status: 206, headers: { 'content-type': 'video/mp4' } });
  };
  const upstreamResult = await renderStyledVideo({
    styleId: stickman.id,
    sourceGroup: 'stickman-director',
    durationSeconds: 3,
    renderedVideoUrl: '/media/uploads/agent-render-123e4567-e89b-12d3-a456-426614174000.mp4',
    renderedVideoRenderer: 'StickmanVideoDirector/B1/CodeEngine',
    renderedVideoWidth: 1280,
    renderedVideoHeight: 720,
    sourceProjectUrl: '/media/uploads/agent-project-123e4567-e89b-12d3-a456-426614174000.zip',
    scenes: args.scenes,
  }, ctx) as Record<string, unknown>;
  assert.equal(upstreamResult.ok, true);
  assert.equal(upstreamResult.renderer, 'StickmanVideoDirector/B1/CodeEngine');
  assert.equal(upstreamResult.sceneClipCount, 2);
  const upstreamProject = await loadProject(String(upstreamResult.projectId));
  const source = upstreamProject?.assets[0]?.props?.stickmanSource as Record<string, unknown> | undefined;
  assert.equal(source?.projectUrl, '/media/uploads/agent-project-123e4567-e89b-12d3-a456-426614174000.zip');
  assert.equal(source?.styleId, stickman.id);
  assert.equal((source?.scenes as unknown[])?.length, 2);
  assert.equal(upstreamResult.sourceProjectUrl, '/media/uploads/agent-project-123e4567-e89b-12d3-a456-426614174000.zip');
  assert.deepEqual(upstreamCalls, ['/api/probe-media', '/media/uploads/agent-render-123e4567-e89b-12d3-a456-426614174000.mp4'],
    'native MP4 handoff verifies the upstream output without invoking the generic renderer');
  await deleteProject(String(upstreamResult.projectId));

  globalThis.fetch = async () => {
    throw new DOMException('Local renderer timed out', 'TimeoutError');
  };
  const timeout = await renderStyledVideo(args, { ...ctx, onToolProgress: () => undefined }) as Record<string, unknown>;
  assert.match(String(timeout.error), /timed out/i);
  console.log('styled video tool: verifies MP4, saves a read-back-verified scene timeline project, and settles bounded timeout errors');
} finally {
  globalThis.fetch = originalFetch;
  if (originalWindow === undefined) delete globalValues.window;
  else globalValues.window = originalWindow;
}
