import { drawings } from '../../library/styledSceneArtwork';
import { VIDEO_STYLES } from '../../library/videoStyleCatalog';
import type { AgentContext } from '../context';
import { createStyledVideoProject } from './styled-video-project';

type Scene = { kind?: string; title: string; caption: string; visualDirection: string; narration: string; assets?: Array<{ type: string; label?: string; text?: string; role?: string }>; data?: Record<string, unknown>; soundCue?: string; language?: string; illustration: string; seconds: number };
type StyledScene = Scene & { styleId: string; sourceGroup?: string };

type CatalogStyle = (typeof VIDEO_STYLES)[number] & { sourceGroup?: string; sourceDetails?: unknown };

function styleSlug(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function selectedStyle(styleId: string, sourceGroup?: string): CatalogStyle | undefined {
  const requested = styleId.trim();
  const exact = VIDEO_STYLES.find((style) => style.id === requested) as CatalogStyle | undefined;
  if (exact) return exact;
  const slug = styleSlug(requested);
  if (!slug) return undefined;
  const candidates = VIDEO_STYLES.filter((style) => {
    const catalog = style as CatalogStyle;
    if (sourceGroup && String(catalog.sourceGroup ?? '') !== sourceGroup) return false;
    const sourceSlug = catalog.sourceDetails && typeof catalog.sourceDetails === 'object'
      ? styleSlug(String((catalog.sourceDetails as Record<string, unknown>).slug ?? ''))
      : '';
    return styleSlug(catalog.name) === slug
      || sourceSlug === slug
      || catalog.id.endsWith('-' + slug);
  }) as CatalogStyle[];
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** Validate an LLM-authored scene plan without touching the user's timeline. */
export async function createStyledVideoScenes(args: Record<string, unknown>, _ctx: AgentContext): Promise<unknown> {
  const requestedStyleId = String(args.styleId ?? '');
  const requestedSourceGroup = args.sourceGroup == null ? undefined : String(args.sourceGroup);
  const style = selectedStyle(requestedStyleId, requestedSourceGroup);
  if (!style) return { error: 'Choose a valid styleId from the selected style.' };
  const styleId = style.id;
  const sourceGroup = style.sourceGroup;
  if (args.sourceGroup != null && String(args.sourceGroup) !== String(sourceGroup ?? 'lemo-opuscar')) return { error: 'The selected source group does not match this style. Recreate the scene plan from the selected style.' };
  if (!Array.isArray(args.scenes) || args.scenes.length < 1 || args.scenes.length > 12) return { error: 'Provide 1 to 12 scenes.' };
  const durationSeconds = Number(args.durationSeconds);
  if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 180) return { error: 'Provide the exact requested video duration in whole seconds (1 to 180).' };
  const scenes: StyledScene[] = [];
  for (const value of args.scenes) {
    if (!value || typeof value !== 'object') return { error: 'Invalid scene.' };
    const scene = value as Record<string, unknown>;
    const kind = String(scene.kind ?? 'custom');
    const title = String(scene.title ?? '').trim();
    const caption = String(scene.caption ?? '').trim();
    const illustration = String(scene.illustration ?? '');
    const visualDirection = String(scene.visualDirection ?? '').trim();
    const narration = String(scene.narration ?? '').trim();
    const soundCue = String(scene.soundCue ?? '').trim();
    const language = String(scene.language ?? 'vi');
    if (!['vi','en','zh','ja','ko','es','fr','de'].includes(language)) return { error: 'Choose a supported narration language.' };
    const seconds = Number(scene.seconds);
    if (!title || title.length > 65 || !caption || caption.length > 125 || !visualDirection || visualDirection.length > 180 || !narration || narration.length > 220 || soundCue.length > 100 || !drawings[illustration]
      || !Number.isFinite(seconds) || seconds < 1 || seconds > 15) {
      return { error: 'Each scene needs a short title, caption, valid illustration and 1 to 15 seconds.' };
    }
scenes.push({ kind, title, caption, visualDirection, narration,
      assets: Array.isArray(scene.assets) ? scene.assets as Scene['assets'] : [],
      data: scene.data && typeof scene.data === 'object' && !Array.isArray(scene.data) ? scene.data as Record<string, unknown> : {},
      ...(soundCue ? { soundCue } : {}), language, illustration, seconds, styleId, sourceGroup });
  }
  const sceneDuration = scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  if (sceneDuration !== durationSeconds) return { error: 'Scene durations total ' + sceneDuration + 's; the requested duration is ' + durationSeconds + 's. Adjust the scenes and retry.' };
  return {
    ok: true,
    styleId,
    sourceGroup: sourceGroup ?? 'lemo-opuscar',
    sourceStyleId: style.sourceDetails && typeof style.sourceDetails === 'object' ? String((style.sourceDetails as Record<string, unknown>).id ?? styleId) : styleId,
    scenes,
    durationSeconds,
    ...(sourceGroup === 'stickman-director' && /^stickman-director-a(?:10|[1-9])$/.test(styleId) ? {
      modelHandoff: {
        styleId,
        sourceCommit: '3503241e51c3eeb2566a22f6adb92796934ca7d8',
        status: 'storyboard-ready',
        aspect: args.aspect === '9:16' ? '9:16' : '16:9',
        shots: scenes.map((scene, index) => ({
          shot: index + 1,
          seconds: scene.seconds,
          scene: scene.visualDirection,
          narration: scene.narration,
          caption: scene.caption,
        })),
        next: 'Load the selected A style reference, expand each shot into a standalone prompt with its required visual anchors and reference roles, then use submit_video only with the chosen configured model and authorized production. Track each job and assemble the reviewed clips.',
      },
    } : {}),
    next: sourceGroup === 'stickman-director'
      ? 'Load the doorless-stickman-director skill and use the exact selected upstream workflow at the pinned commit. Run customer-authored code only in the E2B run_code sandbox. For B1-B10, preserve the style-native project and QA route, return MP4 through mediaOutputs and an editable project ZIP through artifactOutputs, then import the MP4 to the active project timeline. Never use a showcase video as a background or fall back to a generic SVG. Respect B4/B8 image-source requirements and user approval gates. A1-A10 are external Model Engine styles and require an explicit model choice and configured provider.'
      : 'Call submit_styled_video_render with this exact styleId, sourceGroup, and scenes array.',
  };
}


/** Render the supplied scene plan locally and save the verified MP4 as a media asset. */
export async function renderStyledVideo(args: Record<string, unknown>, ctx: AgentContext): Promise<unknown> {
  const projectId = ctx.getProjectId?.();
  const requestedStyleId = String(args.styleId ?? '');
  const requestedSourceGroup = args.sourceGroup == null ? undefined : String(args.sourceGroup);
  const style = selectedStyle(requestedStyleId, requestedSourceGroup);
  if (!style) return { error: 'The selected style is invalid. Select a style again.' };
  const styleId = style.id;
  const sourceGroup = style.sourceGroup;
  if (args.sourceGroup != null && String(args.sourceGroup) !== String(sourceGroup ?? 'lemo-opuscar')) return { error: 'The selected source group does not match this style. Recreate the scene plan before rendering.' };
  if (!Array.isArray(args.scenes) || args.scenes.length < 1 || args.scenes.length > 12) return { error: 'The scene plan is missing or invalid. Create the styled scenes first.' };
  const durationSeconds = Number(args.durationSeconds);
  if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 180) return { error: 'The exact requested duration is missing or invalid.' };
  const scenes: StyledScene[] = args.scenes.map((value) => {
    const scene = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    return {
      kind: String(scene.kind ?? 'custom'),
      title: String(scene.title ?? '').trim(),
      caption: String(scene.caption ?? '').trim(),
      visualDirection: String(scene.visualDirection ?? '').trim(),
      narration: String(scene.narration ?? '').trim(),
      assets: Array.isArray(scene.assets) ? scene.assets as Scene['assets'] : [],
      data: scene.data && typeof scene.data === 'object' && !Array.isArray(scene.data) ? scene.data as Record<string, unknown> : {},
      language: String(scene.language ?? 'vi'),
      ...(String(scene.soundCue ?? '').trim() ? { soundCue: String(scene.soundCue).trim() } : {}),
      illustration: String(scene.illustration ?? ''),
      seconds: Number(scene.seconds),
      styleId,
      sourceGroup,
    };
  });
  if (scenes.some((scene) => !scene.title || scene.title.length > 65 || !scene.caption || scene.caption.length > 125
    || !scene.visualDirection || scene.visualDirection.length > 180 || !scene.narration || scene.narration.length > 220 || (scene.soundCue?.length ?? 0) > 100 || !drawings[scene.illustration] || !Number.isFinite(scene.seconds) || scene.seconds < 1 || scene.seconds > 15)) {
    return { error: 'The scene plan contains invalid details. Recreate the scenes before rendering.' };
  }
  const plannedDuration = scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  if (plannedDuration !== durationSeconds) return { error: 'Scene durations total ' + plannedDuration + 's, but the requested video is ' + durationSeconds + 's.' };
  const startedAt = Date.now();
  try {
    ctx.onToolProgress?.('Rendering this style on the VPS CPU…');
    // Bound the renderer request and response body so a broken local renderer
    // settles the Agent tool instead of leaving its run pending indefinitely.
    const renderTimeoutMs = sourceGroup === 'doorless-explainer'
      ? (() => {
        // Explainer's WebGL fallback renders the upstream film timeline, not only
        // the customer's trimmed duration. Measure in frames: the VPS SwiftShader
        // benchmark is ~0.37 captured frames/sec across a full 24-second style.
        const upstreamDurationSeconds = Math.max(24, durationSeconds);
        const renderFps = 15;
        const expectedFrames = upstreamDurationSeconds * renderFps;
        const measuredFramesPerSecond = 0.37;
        const safetyFactor = 2;
        return Math.ceil((expectedFrames / measuredFramesPerSecond) * safetyFactor * 1000);
      })()
      : sourceGroup === 'stickman-director'
        ? Math.min(55 * 60_000, Math.max(120_000, durationSeconds * 20_000))
        : Math.min(8 * 60_000, Math.max(120_000, durationSeconds * 4_000));
    const renderController = new AbortController();
    const renderTimer = setTimeout(() => renderController.abort(
      new DOMException('Local renderer timed out', 'TimeoutError'),
    ), renderTimeoutMs);
    let response: Response | null = null;
    let result: { revisionId?: string; ok?: boolean; url?: string; renderer?: string; durationSeconds?: number; sizeBytes?: number | null; width?: number; height?: number; sourceProjectUrl?: string; error?: string };
    const upstreamVideoUrl = typeof args.renderedVideoUrl === 'string' ? args.renderedVideoUrl.trim() : '';
    const upstreamHandoff = sourceGroup === 'stickman-director' && upstreamVideoUrl.length > 0;
    if (upstreamHandoff && (typeof args.sourceProjectUrl !== 'string'
      || !/^\/media\/uploads\/agent-project-[a-f0-9-]+\.zip$/.test(args.sourceProjectUrl))) {
      clearTimeout(renderTimer);
      return { error: 'A verified upstream project ZIP URL is required to preserve editable Stickman source.' };
    }
    if (upstreamVideoUrl && (!upstreamHandoff || !/^\/media\/uploads\/agent-render-[a-f0-9-]+\.mp4$/.test(upstreamVideoUrl))) {
      clearTimeout(renderTimer);
      return { error: 'The upstream MP4 URL must be a server-verified Stickman mediaOutputs URL.' };
    }
    if (upstreamHandoff) {
      const probeResponse = await fetch('/api/probe-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: upstreamVideoUrl }),
        signal: renderController.signal,
      });
      const probeBody = await probeResponse.json() as { probe?: unknown; error?: string };
      if (!probeResponse.ok || !probeBody.probe) {
        return { error: probeBody.error ?? 'Could not probe the upstream MP4.' };
      }
      const { parseProbe } = await import('../../../shared/media-probe');
      const probe = parseProbe(probeBody.probe);
      if (!probe.hasVideoTrack || !probe.durationSeconds || !probe.width || !probe.height) {
        return { error: 'The upstream MP4 has no valid video metadata.' };
      }
      result = { ok: true, url: upstreamVideoUrl, renderer: String(args.renderedVideoRenderer ?? 'StickmanVideoDirector upstream Code Engine'), durationSeconds: probe.durationSeconds, sizeBytes: null, width: probe.width, height: probe.height };
    } else try {
      response = await fetch('/generate/video-local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentRevisionId: args.parentRevisionId, styleId, sourceGroup: sourceGroup ?? 'lemo-opuscar', scenes, aspect: args.aspect ?? (args.parentRevisionId ? undefined : '16:9'), sourceHtml: typeof args.sourceHtml === 'string' ? args.sourceHtml : undefined, sourceProjectJson: typeof args.sourceProjectJson === 'string' ? args.sourceProjectJson : undefined, renderMode: typeof args.sourceProjectJson === 'string' ? 'author' : String(args.renderMode ?? 'content') }),
        signal: renderController.signal,
      });
      result = await response.json() as typeof result;
    } finally {
      clearTimeout(renderTimer);
    }
    clearTimeout(renderTimer);
    if ((!upstreamHandoff && !response?.ok) || !result.ok || !result.url?.startsWith('/media/uploads/') || !result.durationSeconds) {
      return { error: result.error ?? 'Local video rendering failed.' };
    }
    if (Math.abs(result.durationSeconds - durationSeconds) > 0.25) {
      return { error: 'Renderer output duration mismatch: requested ' + durationSeconds + 's, got ' + result.durationSeconds + 's.' };
    }
    ctx.onToolProgress?.('Checking the MP4 and saving it to Results…');
    const verifyController = new AbortController();
    const verifyTimer = setTimeout(() => verifyController.abort(
      new DOMException('MP4 verification timed out', 'TimeoutError'),
    ), 15_000);
    let check: Response;
    let signature: Uint8Array;
    try {
      check = await fetch(result.url, {
        headers: { Range: 'bytes=0-15' },
        signal: verifyController.signal,
      });
      signature = new Uint8Array(await check.arrayBuffer());
    } finally {
      clearTimeout(verifyTimer);
    }
    if (!check.ok || !check.headers.get('content-type')?.includes('video/mp4') ||
        String.fromCharCode(...signature.slice(4,8)) !== 'ftyp') return { error: 'Rendered file is not a valid MP4.' };
    const styleName = VIDEO_STYLES.find((style) => style.id === styleId)!.name;
    const renderer = result.renderer ?? 'OpenChatCut local renderer';
    const finishedAt = Date.now();
    if (projectId) {
      const { appendCreationLog } = await import('../../export/creationLog');
      try {
        appendCreationLog(projectId, { jobId: crypto.randomUUID(), projectId, label: styleName + '.mp4', targetPath: result.url,
          phase: 'completed', startedAt, finishedAt, elapsedMs: finishedAt-startedAt,
          detail: (sourceGroup ?? 'lemo-opuscar') + ' · ' + styleId + ((result.height ?? 0) > (result.width ?? 0) ? ' · 9:16 · ' : ' · 16:9 · ') + result.durationSeconds + 's', renderEngine: upstreamHandoff ? 'upstream-code' : 'local-code',
          engineLabel: renderer + ' · ' + (sourceGroup ?? 'lemo-opuscar') + ' style rules', outputSize: result.sizeBytes ?? null,
          processedFrames: Math.round(result.durationSeconds * 30), totalFrames: Math.round(result.durationSeconds * 30),
          progressDetail: null, qaStatus: 'MP4 signature verified', error: null, costUsd: 0,
          costNote: 'Render trên VPS — không phát sinh phí API video' });
      } catch { /* A local history write must not hide a verified server result. */ }
    }
    let project: Awaited<ReturnType<typeof createStyledVideoProject>> | null = null;
    let projectError: string | null = null;
    try {
      project = await createStyledVideoProject({
        styleId,
        styleName,
        sourceGroup: sourceGroup ?? 'lemo-opuscar',
        revisionId: result.revisionId,
        videoUrl: result.url,
        durationSeconds,
        width: Number.isInteger(result.width) && (result.width ?? 0) > 0 ? result.width! : 1280,
        height: Number.isInteger(result.height) && (result.height ?? 0) > 0 ? result.height! : 720,
        scenes,
        ...(upstreamHandoff && typeof args.sourceProjectUrl === 'string'
          ? { sourceProjectUrl: args.sourceProjectUrl }
          : result.sourceProjectUrl ? { sourceProjectUrl: result.sourceProjectUrl } : {}),
        ...(sourceGroup === 'stickman-director' ? { renderer } : {}),
      });
    } catch (error) {
      projectError = error instanceof Error ? error.message : String(error);
    }
    let addedToMedia = false;
    let mediaError: string | undefined;
    if (project && projectId && ctx.getProjectId?.() === projectId && ctx.commands?.addAsset) {
      try {
        ctx.commands.addAsset({ ...project.asset, id: crypto.randomUUID() });
        addedToMedia = true;
      } catch (error) {
        mediaError = error instanceof Error ? error.message : String(error);
      }
    }
    return { ok: true, status: 'completed', addedToMedia, mediaError, styleId, styleName, sourceGroup: sourceGroup ?? 'lemo-opuscar', renderer,
      revisionId: result.revisionId, downloadUrl: result.url, durationSeconds: result.durationSeconds,
      sizeBytes: result.sizeBytes ?? null,
      ...(project ? { projectId: project.projectId, projectName: project.projectName, editorUrl: project.editorUrl, sceneClipCount: project.clipCount } : {}),
      ...(projectError ? { projectError } : {}),
      ...(upstreamHandoff && typeof args.sourceProjectUrl === 'string'
        ? { sourceProjectUrl: args.sourceProjectUrl }
        : result.sourceProjectUrl ? { sourceProjectUrl: result.sourceProjectUrl } : {}),
      note: project
        ? `Verified MP4 saved. A new editable project contains ${project.clipCount} timeline clips, one per scene; narration and captions are baked into the MP4. The original timeline was left unchanged.`
        : 'Verified MP4 saved, but the separate editable project could not be verified: ' + (projectError ?? 'unknown project error') };

  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      return { error: message.includes('MP4 verification')
        ? 'MP4 was rendered, but file verification timed out. Check Results before retrying.'
        : 'Local style renderer timed out. Check Results before retrying to avoid creating a duplicate video.' };
    }
    return { error: message };
  }
}
