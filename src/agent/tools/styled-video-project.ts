import type { TimelineItem } from '../../editor/clipTypes';
import type { MediaAsset } from '../../editor/mediaTypes';
import { createProject, docFromTimeline, loadProject } from '../../persist/projectStore';
import { buildEditorUrl } from './project-tools';

type StyledProjectScene = { title: string; seconds: number; caption?: string; narration?: string; visualDirection?: string; language?: string };

/** Persist a rendered MP4 as an editable project with one timeline clip per planned scene. */
export async function createStyledVideoProject(input: {
  styleId: string;
  styleName: string;
  sourceGroup: string;
  videoUrl: string;
  durationSeconds: number;
  width: number;
  height: number;
  scenes: StyledProjectScene[];
  revisionId?: string;
  sourceProjectUrl?: string;
  renderer?: string;
}): Promise<{ projectId: string; projectName: string; editorUrl: string; clipCount: number; asset: MediaAsset }> {
  if (!input.videoUrl.startsWith('/media/uploads/')) throw new Error('Rendered video URL is not a local media upload.');
  if (!Number.isInteger(input.width) || input.width < 1 || !Number.isInteger(input.height) || input.height < 1) {
    throw new Error('Rendered video dimensions are invalid.');
  }
  if (!input.scenes.length || input.scenes.some((scene) => !scene.title.trim() || !Number.isInteger(scene.seconds) || scene.seconds < 1)) {
    throw new Error('Scene list cannot be used to build an editable project.');
  }
  const fps = 30;
  const durationInFrames = input.durationSeconds * fps;
  const sceneFrames = input.scenes.reduce((sum, scene) => sum + scene.seconds * fps, 0);
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 1 || sceneFrames !== durationInFrames) {
    throw new Error('Scene durations do not match the rendered project duration.');
  }

  const assetId = crypto.randomUUID();
  const fileName = `${input.styleName}.mp4`;
  const asset: MediaAsset = {
    id: assetId,
    name: fileName,
    sourceFilename: fileName,
    kind: 'video',
    src: input.videoUrl,
    durationInFrames,
    width: input.width,
    height: input.height,
    ...(input.sourceProjectUrl ? {
      props: {
        stickmanSource: {
          revisionId: input.revisionId,
          projectUrl: input.sourceProjectUrl,
          styleId: input.styleId,
          sourceGroup: input.sourceGroup,
          renderer: input.renderer,
          sourceCommit: '3503241e51c3eeb2566a22f6adb92796934ca7d8',
          scenes: input.scenes.map(({ title, seconds, caption, narration, visualDirection, language }) => ({
            title, seconds, caption, narration, visualDirection, language,
          })),
        },
      },
    } : {}),
  };
  let startFrame = 0;
  const items: TimelineItem[] = input.scenes.map((scene, index) => {
    const frames = scene.seconds * fps;
    const item: TimelineItem = {
      id: crypto.randomUUID(),
      track: 'track_v1',
      startFrame,
      durationInFrames: frames,
      name: `${String(index + 1).padStart(2, '0')} · ${scene.title}`,
      kind: 'video',
      src: input.videoUrl,
      sourceFilename: fileName,
      sourceAssetId: assetId,
      srcInFrame: startFrame,
    };
    startFrame += frames;
    return item;
  });
  const doc = docFromTimeline({
    fps,
    width: input.width,
    height: input.height,
    items,
    trackOrder: ['track_v1'],
    tracks: { track_v1: { kind: 'video', name: 'Video' } },
    assets: [asset],
    selectedId: items[0]?.id ?? null,
  }, 'Generated video');
  const projectName = `${input.styleName} · ${input.scenes[0]!.title}`;
  const meta = await createProject(projectName, doc, {
    description: 'Generated from customer storyboard / ' + input.sourceGroup + '/' + input.styleId + ' / ' + input.durationSeconds + 's / ' + (input.renderer ?? 'Bao Studio renderer') + '. Scene clips reference the rendered MP4; captions and narration are baked into the video.' + (input.sourceProjectUrl ? ' Editable upstream project: ' + input.sourceProjectUrl : ''),
  });
  const persisted = await loadProject(meta.id);
  const timeline = persisted?.timelines.find((candidate) => candidate.id === persisted.activeTimelineId);
  if (!persisted || persisted.assets.length !== 1 || timeline?.items.length !== items.length) {
    throw new Error('The rendered project was created but its saved timeline did not pass read-back verification.');
  }
  if (timeline.items.some((item, index) => item.src !== input.videoUrl || item.startFrame !== items[index]?.startFrame
    || item.durationInFrames !== items[index]?.durationInFrames || item.srcInFrame !== items[index]?.srcInFrame || item.name !== items[index]?.name)) {
    throw new Error('The saved scene clips do not map to the rendered MP4 correctly.');
  }
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`bao.video-style.selection:${meta.id}`, JSON.stringify({
        styleCategory: input.sourceGroup,
        visualStyleId: input.styleId,
      }));
    }
  } catch { /* The saved project and media remain usable if browser preference storage is unavailable. */ }
  return {
    projectId: meta.id,
    projectName: meta.name,
    editorUrl: buildEditorUrl(meta.id),
    clipCount: items.length,
    asset,
  };
}
