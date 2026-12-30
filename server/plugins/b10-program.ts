import { execFile } from 'node:child_process';
import { resolve } from 'node:path';

const fields = new Set(['pose', 'fromPose', 'setting', 'palette', 'actorX', 'facing']);

// Only JSON crosses the VM boundary. No host functions, module loader or file handles.
export async function compileB10(program: unknown, scenes: unknown[], base: { shots: object[] }) {
  if (typeof program !== 'string' || !program.trim() || program.length > 16384
    || scenes.length < 1 || scenes.length > 24 || scenes.length !== base.shots.length) {
    throw new Error('Invalid B10 program or scene count');
  }
  const input = JSON.stringify(scenes);
  if (input.length > 400000) throw new Error('B10 scene input too large');
  const worker = resolve(process.cwd(), 'server/plugins/b10-worker.mjs');
  const raw = await new Promise<string>((accept, reject) => {
    const child = execFile(process.execPath, ['--max-old-space-size=48', worker], {
      timeout: 4000, killSignal: 'SIGKILL', maxBuffer: 65536, env: {}, cwd: '/',
    }, (error, stdout) => {
      if (error) reject(new Error('B10 program failed or exceeded its execution budget'));
      else accept(stdout);
    });
    child.stdin?.on('error', () => reject(new Error('B10 worker input failed')));
    child.stdin?.end(JSON.stringify({program, input}));
  });
  const edits = JSON.parse(raw);
  if (!Array.isArray(edits) || edits.length !== scenes.length) throw new Error('Expected one B10 shot per scene');
  const shots = base.shots.map((shot, i) => {
    const edit = edits[i];
    if (!edit || Array.isArray(edit) || typeof edit !== 'object' || typeof edit.pose !== 'string'
      || Object.entries(edit).some(([key, value]) => !fields.has(key)
        || (key === 'facing' || key === 'actorX' ? !Number.isFinite(value) : typeof value !== 'string'))) {
      throw new Error('Invalid B10 shot fields');
    }
    // The native renderer checks enums and ranges. Timing and copy belong to the storyboard.
    return { ...shot, ...edit };
  });
  return { style: 'B10', program, shots };
}
