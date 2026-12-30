import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkB10 } from './b10-quality.ts';

const dir=await mkdtemp(join(tmpdir(),'bao-quality-'));
const file=join(dir,'sample.mp4');
try {
  for (const [picture, sound, expected] of [
    ['color=black:s=160x90','sine', /blank/],
    ['smptebars=s=160x90','sine', /movement/],
    ['testsrc2=s=160x90','anullsrc', /speech/],
  ] as const) {
    execFileSync('ffmpeg',['-y','-v','error','-f','lavfi','-i',picture,'-f','lavfi','-i',sound,'-t','2',file]);
    await assert.rejects(checkB10(file,[{seconds:2}]),expected);
  }
  console.log('Rejected blank, frozen and silent samples');
} finally {await rm(dir,{recursive:true,force:true});}
