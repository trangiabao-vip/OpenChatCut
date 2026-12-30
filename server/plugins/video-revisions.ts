import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { currentTenant } from '../bao-tenant-context.ts';
import { runtimeProfile } from '../runtime-profile.ts';
import type { validateStyledScenes } from './styled-video-render.ts';

type Plan = {
  styleId: string; sourceGroup: string; aspect: string; scenes: ReturnType<typeof validateStyledScenes>;
  sourceProjectJson?: string;
};
type Output = { url: string; durationSeconds: number; sourceProjectUrl?: string };
type Revision = Plan & Output & {
  revisionId: string; parentRevisionId?: string; createdAt: string;
  timeline: { index: number; start: number; end: number }[];
};

function directory() {
  const id = currentTenant()?.userId;
  if (!id || !Number.isSafeInteger(id) || id < 1) throw new Error('Authenticated tenant required');
  return join(runtimeProfile().rootDir, 'video-revisions-v1');
}

export async function getRevision(id: unknown): Promise<Revision | undefined> {
  const root = directory();
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) return;
  try {
    return JSON.parse(await readFile(join(root, id + '.json'), 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
}

// Parallel edits create sibling revisions. No request overwrites another edit.
export async function saveRevision(plan: Plan, result: Output, parentRevisionId?: string) {
  const root = directory();
  if (parentRevisionId !== undefined) {
    const parent = await getRevision(parentRevisionId);
    if (!parent || parent.styleId !== plan.styleId || parent.sourceGroup !== plan.sourceGroup)
      throw new Error('Invalid parent revision');
  }
  const revisionId = randomUUID();
  let end = 0;
  const timeline = plan.scenes.map(({seconds}, index) => {
    const start = end;
    end += seconds;
    return {index, start, end};
  });
  const record: Revision = { ...plan, revisionId, parentRevisionId, createdAt: new Date().toISOString(),
    timeline, url: result.url, durationSeconds: result.durationSeconds, sourceProjectUrl: result.sourceProjectUrl };
  await mkdir(root, { recursive: true, mode: 0o700 });
  const path = join(root, revisionId + '.json');
  await writeFile(path + '.tmp', JSON.stringify(record), {flag:'wx', mode:0o600});
  await rename(path + '.tmp', path);
  return revisionId;
}
