import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ffmpegBin } from '../media-binaries.ts';

const execute = promisify(execFile);

// Sample actual decoded picture and sound before publishing either artifact.
export async function checkB10(file: string, scenes: {seconds:number}[]) {
  const decode = async (args: string[]) => (await execute(ffmpegBin(),
    ['-nostdin','-v','error','-xerror','-i',file,...args,'pipe:1'],
    {encoding:'buffer',maxBuffer:12*1024*1024,timeout:60000})).stdout;
  const pictures = await decode(['-map','0:v:0','-vf','fps=4,scale=96:54','-pix_fmt','gray','-f','rawvideo']);
  const audio = await decode(['-map','0:a:0','-ac','1','-ar','8000','-f','s16le']);
  const size = 96*54;
  let t = 0;
  for (const [i,scene] of scenes.entries()) {
    const end = t + scene.seconds;
    let motion = false;
    for (let f=Math.round(t*4); f<Math.round(end*4); f++) {
      const frame = pictures.subarray(f*size,(f+1)*size);
      if (frame.length !== size || Math.max(...frame)-Math.min(...frame)<20)
        throw new Error('B10 blank or missing picture in scene ' + (i+1));
      if (f>Math.round(t*4) && frame.some((v,j)=>Math.abs(v-pictures[(f-1)*size+j]!)>8)) motion=true;
    }
    if (!motion) throw new Error('B10 no visible movement in scene ' + (i+1));
    let audible = 0;
    for (let j=Math.round(t*8000)*2;j<Math.min(audio.length-1,Math.round(end*8000)*2);j+=2)
      if (Math.abs(audio.readInt16LE(j))>128) audible++;
    if (audible<80) throw new Error('B10 missing speech signal in scene ' + (i+1));
    t=end;
  }
}
