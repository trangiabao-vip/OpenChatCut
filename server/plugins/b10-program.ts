import { getQuickJS } from 'quickjs-emscripten';

const fields = new Set(['pose', 'fromPose', 'setting', 'palette', 'actorX', 'facing']);

// Only JSON crosses the VM boundary. No host functions, module loader or file handles.
export async function compileB10(program: unknown, scenes: unknown[], base: { shots: object[] }) {
  if (typeof program !== 'string' || !program.trim() || program.length > 16384
    || scenes.length < 1 || scenes.length > 24 || scenes.length !== base.shots.length) {
    throw new Error('Invalid B10 program or scene count');
  }
  const input = JSON.stringify(scenes);
  if (input.length > 400000) throw new Error('B10 scene input too large');
  const js = await getQuickJS();
  const vm = js.newContext();
  let raw: string;
  try {
    vm.runtime.setMemoryLimit(8 * 1024 * 1024);
    vm.runtime.setMaxStackSize(256 * 1024);
    const deadline = performance.now() + 100;
    vm.runtime.setInterruptHandler(() => performance.now() > deadline);
    const result = vm.evalCode(
      'JSON.stringify((function(scenes){"use strict";\n' + program +
      '\n})(JSON.parse(' + JSON.stringify(input) + ')))', 'shots.js', { type: 'global' });
    if (result.error) {
      result.error.dispose();
      throw new Error('B10 program failed or exceeded its execution budget');
    }
    try {
      if (vm.typeof(result.value) !== 'string') throw new Error('Expected B10 shot array');
      raw = vm.getString(result.value);
    } finally { result.value.dispose(); }
  } finally { vm.dispose(); }
  if (raw.length > 16384) throw new Error('B10 shot output too large');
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
