import { getQuickJS } from 'quickjs-emscripten';
import { readFileSync } from 'node:fs';

async function main() {
  const {program, input} = JSON.parse(readFileSync(0, 'utf8'));
  const js = await getQuickJS();
  const vm = js.newContext();
  let raw;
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
  process.stdout.write(raw);
}
main().catch(() => { process.exitCode = 1; });
