import { checkB10 } from './b10-quality.ts';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnMediaProcess } from '../media-process.ts';
import { uploadDir } from '../media-dir.ts';
import { ffmpegBin, ffprobeBin } from '../media-binaries.ts';
import { VIDEO_STYLES } from '../../src/library/videoStyleCatalog.ts';
import { styledSceneSvg } from './styled-video-render.ts';
import type { validateStyledScenes } from './styled-video-render.ts';

type Scene = ReturnType<typeof validateStyledScenes>[number];
type CatalogStyle = { id: string; name: string; sourceGroup?: string; sourceDetails?: Record<string, any> };
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PACKS = join(ROOT, 'vendor/style-packs');

function selected(styleId: string): CatalogStyle {
  const style = VIDEO_STYLES.find((item) => item.id === styleId) as CatalogStyle | undefined;
  if (!style) throw new Error('Phong cách được chọn không còn trong danh mục.');
  return style;
}

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}, timeoutMs = 12 * 60_000): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawnMediaProcess(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform === 'linux' });
    let output = '';
    child.stdout?.on('data', (chunk: Buffer) => { output = (output + chunk.toString()).slice(-4000); });
    child.stderr?.on('data', (chunk: Buffer) => { output = (output + chunk.toString()).slice(-4000); });
    let timedOut = false;
    const signalTree = (signal: NodeJS.Signals) => {
      if (process.platform === 'linux' && child.pid) { try { process.kill(-child.pid, signal); return; } catch { /* fall back to the direct child */ } }
      child.kill(signal);
    };
    const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; signalTree('SIGTERM'); setTimeout(() => signalTree('SIGKILL'), 5000).unref(); }, timeoutMs) : undefined;
    child.once('error', (error) => { clearTimeout(timer); rejectPromise(error); });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (timedOut) rejectPromise(new Error(`${command} timed out after ${Math.round(timeoutMs / 1000)} seconds`));
      else if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${command} stopped with code ${code}: ${output}`));
    });
  });
}

function probe(file: string): Promise<{ durationSeconds: number; width: number; height: number }> {
  return new Promise((resolvePromise, rejectPromise) => execFile(ffprobeBin(), [
    '-v','error','-select_streams','v:0','-show_entries','stream=width,height','-show_entries','format=duration','-of','json',file,
  ], { timeout: 30_000 }, (error, stdout) => {
    try {
      const result = JSON.parse(String(stdout)) as { format?: { duration?: string }; streams?: Array<{ width?: number; height?: number }> };
      const durationSeconds = Number.parseFloat(String(result.format?.duration ?? ''));
      const width = Number(result.streams?.[0]?.width);
      const height = Number(result.streams?.[0]?.height);
      if (error || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
        rejectPromise(error ?? new Error('ffprobe did not find valid video duration and dimensions'));
      } else resolvePromise({ durationSeconds, width, height });
    } catch (cause) { rejectPromise(cause); }
  }));
}

async function publish(file: string, prefix: string): Promise<{ url: string; durationSeconds: number; sizeBytes: number; width: number; height: number }> {
  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  const bytes = await readFile(file);
  const name = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,8)}.mp4`;
  const media = await probe(file);
  await writeFile(join(dir, name), bytes, { flag: 'wx' });
  return { url: '/media/uploads/' + name, durationSeconds: Math.round(media.durationSeconds * 100) / 100, sizeBytes: bytes.length,
    width: media.width, height: media.height };
}

async function burnSceneCaptions(input: string, scenes: Scene[], duration: number, work: string, prefix: string, loop = false) {
  const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
  await access(font);
  let start = 0;
  const filters: string[] = [];
  for (const [index, scene] of scenes.entries()) {
    const end = Math.min(duration, start + scene.seconds);
    const file = join(work, `caption-${index}.txt`);
    const words = scene.caption.replace(/\r?\n/g, ' ').trim().split(/\s+/);
    const captionLines: string[] = [];
    for (const word of words) {
      const last = captionLines.length - 1;
      // Keep overlays inside the safe area on both 720p and 1080p source renders;
      // character-count 32 clipped long Vietnamese words in Motion Pack samples.
      if (last < 0 || `${captionLines[last]} ${word}`.trim().length > 22) captionLines.push(word);
      else captionLines[last] += ` ${word}`;
    }
    await writeFile(file, captionLines.join('\n'), 'utf8');
    // Paths are generated under a colon-free temporary directory; drawtext reads UTF-8
    // from a file so punctuation in customer captions never becomes filter syntax.
    filters.push(`drawtext=fontfile=${font}:textfile=${file}:expansion=none:fontcolor=white:fontsize=h/27:borderw=3:bordercolor=black:x=(w-text_w)/2:y=h-text_h-48:enable='between(t\\,${start}\\,${end})'`);
    start = end;
  }
  const output = join(work, `${prefix}-captions.mp4`);
  await run(ffmpegBin(), [
    '-nostdin','-v','error','-y', ...(loop ? ['-stream_loop','-1'] : []), '-i',input,
    '-t',String(duration),'-vf',filters.join(','),'-map','0:v:0','-map','0:a:0?','-c:v','libx264','-preset','veryfast','-crf','24',
    '-c:a','aac','-b:a','128k',
    '-pix_fmt','yuv420p','-movflags','+faststart',output,
  ], work);
  return output;
}

async function addSceneNarration(input: string, scenes: Scene[], duration: number, work: string, prefix: string) {
  const voices: Record<string, string> = { vi:'vi-vn-x-south', en:'en-us', zh:'zh', ja:'ja', ko:'ko', es:'es', fr:'fr', de:'de' };
  const args = ['-nostdin','-v','error','-y','-i',input];
  const tempos: number[] = [];
  for (const [index, scene] of scenes.entries()) {
    const voice = join(work, `${prefix}-narration-${index}.wav`);
    await run('/usr/bin/espeak-ng',['-v',voices[scene.language ?? 'vi'] ?? voices.vi!,'-s','185','-a','150','-w',voice,scene.narration],work);
    if (prefix === 'stickman-b10') {
      const length = await new Promise<number>((ok, fail) => execFile(ffprobeBin(),
        ['-v','error','-show_entries','format=duration','-of','csv=p=0',voice],
        {timeout:10000},(error,out)=>error ? fail(error) : ok(Number(out))));
      const tempo = Math.max(1, length / (scene.seconds - .04));
      if (!Number.isFinite(tempo) || tempo > 1.6)
        throw new Error('Shorten narration or extend B10 scene ' + (index+1));
      tempos.push(tempo);
    }
    args.push('-i',voice);
  }
  const hasSourceAudio = await new Promise<boolean>((resolvePromise) => execFile(ffprobeBin(),
    ['-v','error','-select_streams','a:0','-show_entries','stream=codec_type','-of','csv=p=0',input],
    { timeout:30_000 }, (_error, stdout) => resolvePromise(String(stdout).trim().length > 0)));
  let start = 0;
  const filters: string[] = [];
  for (const [index, scene] of scenes.entries()) {
    const delay = Math.round(start * 1000);
    const fit = tempos[index] ? `atempo=${tempos[index]},atrim=duration=${scene.seconds},` : '';
    filters.push(`[${index + 1}:a]${fit}adelay=${delay}|${delay},apad=whole_dur=${duration}[voice${index}]`);
    start += scene.seconds;
  }
  const voiceInputs = scenes.map((_, index) => `[voice${index}]`).join('');
  const mixInputs = hasSourceAudio ? `[0:a]volume=0.25[bed];${voiceInputs}[bed]` : voiceInputs;
  const totalInputs = scenes.length + (hasSourceAudio ? 1 : 0);
  filters.push(`${mixInputs}amix=inputs=${totalInputs}:duration=longest:normalize=0,alimiter=limit=0.95[a]`);
  const output = join(work,`${prefix}-narrated.mp4`);
  args.push('-filter_complex',filters.join(';'),'-map','0:v:0','-map','[a]','-t',String(duration),
    '-c:v','copy','-c:a','aac','-b:a','128k','-movflags','+faststart',output);
  await run(ffmpegBin(),args,work);
  return output;
}

async function publishSourceSceneVideo(input: string, scenes: Scene[], duration: number, work: string, prefix: string, loop = false) {
  const captioned = await burnSceneCaptions(input,scenes,duration,work,prefix,loop);
  return publish(await addSceneNarration(captioned,scenes,duration,work,prefix),prefix);
}

async function renderLemoOpuscar(style: CatalogStyle, scenes: Scene[], duration: number) {
  const root = join(PACKS, 'lemo-opuscar');
  const slug = String(style.sourceDetails?.slug ?? '');
  const demo = join(root, 'styles', slug, 'demo');
  await access(join(demo, 'index.html'));
  const work = await mkdtemp(join(tmpdir(), 'occ-lemo-opuscar-'));
  try {
    const output = join(work, 'source.mp4');
    // Lemo publishes one rendered film per style. Use that pinned upstream film as
    // the visual source so the adapter does not silently substitute a generic SVG
    // frame when the demo's optional source assets are absent from the checkout.
    const previewUrl = `https://lemomo-ai.github.io/lemo-opuscar-films/${slug}.mp4`;
    await run('/usr/bin/curl', ['-fsSL', '--retry', '2', '--connect-timeout', '15', '--max-time', '180', '-o', output, previewUrl], root, {}, 4 * 60_000);
    // The source film supplies the exact Lemo visual grammar. Customer scenes are
    // burned as captions and narrated over it; the source video loops/trims to the
    // requested duration without falling back to the generic SVG renderer.
    return { ...(await publishSourceSceneVideo(output, scenes, duration, work, 'lemo-opuscar', true)),
      sourceRenderer: 'Lemo-Opuscar/' + slug + '/official-preview' };
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function renderArtMotion(style: CatalogStyle, scenes: Scene[], duration: number) {
  const root = join(PACKS, 'art-motion', 'scripts/engine');
  const work = await mkdtemp(join(tmpdir(), 'occ-art-motion-'));
  try {
    const details = style.sourceDetails ?? {};
    const sourceStyleId = String(details.sourceStyleId ?? details.id ?? '');
    if (!/^[a-z0-9_]+$/.test(sourceStyleId)) throw new Error(`Art Motion source scene is missing for ${style.id}`);
    const output = join(work, 'render.mp4');
    const uv = process.env.ART_MOTION_UV_BIN || (process.platform === 'linux' ? '/root/.local/bin/uv' : 'uv');
    // Render the pinned upstream scene itself. The former adapter selected one of
    // five generic grammars and therefore did not execute the selected style.
    await run(uv, ['run','--with','playwright','python','render.py','--film','gallery','--solo',sourceStyleId,
      '--no-counter','--from','0','--to',String(duration),'--fps','30','--out',output], root,
      { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || join(process.env.HOME || '/root','.cache/ms-playwright') });
    return await publishSourceSceneVideo(output,scenes,duration,work,'art-motion');
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function renderOpenVideoHarness(style: CatalogStyle, scenes: Scene[], duration: number) {
  const root = join(PACKS, 'open-video-harness');
  const work = await mkdtemp(join(tmpdir(), 'occ-open-video-harness-'));
  try {
    const slug = String(style.sourceDetails?.slug ?? '');
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(`OpenVideoHarness source slug is missing for ${style.id}`);
    const source = join(root, 'styles', slug);
    await access(join(source, 'swatch.js'));
    const prepUv = process.env.OPEN_VIDEO_HARNESS_UV_BIN || (process.platform === 'linux' ? '/root/.local/bin/uv' : 'uv');
    const prepEnv = {
      PATH: dirname(prepUv) + ':' + (process.env.PATH || ''),
      PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || join(process.env.HOME || '/root', '.cache/ms-playwright'),
    };
    // The upstream renderer writes generated custom WAVs under the repository root,
    // while this adapter renders a staged copy. Generate them before copying so
    // relative sfx/*.wav paths in events.json remain available in the stage.
    try {
      const events = await readFile(join(source, 'events.json'), 'utf8');
      if (events.includes(String.fromCharCode(34) + 'sfx/')) {
        await run(prepUv, ['run','-q','--no-project','--with','numpy','--with','scipy','python',
          join(root, 'styles/_swatch/custom_sfx.py'), slug], root, prepEnv, 120_000);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    await cp(source, join(work, slug), { recursive: true });
    const sourceDir = join(work, slug);
    const uv = process.env.OPEN_VIDEO_HARNESS_UV_BIN || (process.platform === 'linux' ? '/root/.local/bin/uv' : 'uv');
    // Execute the selected upstream swatch and its source component. The former adapter drew
    // one generic title-card canvas and ignored the 43 per-style source scenes entirely.
    await run(uv, ['run','--with','playwright','python','tools/swatch_render.py',sourceDir,'--workers','1','--timeout','600'], root,
      { PATH: `${dirname(uv)}:${process.env.PATH || ''}`,
        PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || join(process.env.HOME || '/root','.cache/ms-playwright') }, 12 * 60_000);
    const native = join(sourceDir, 'media', 'swatch.mp4');
    return { ...(await publishSourceSceneVideo(native,scenes,duration,work,'open-video',true)), sourceRenderer: `OpenVideoHarness/${slug}` };
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function renderAnimationStyles(style: CatalogStyle, scenes: Scene[], duration: number) {
  const source = join(PACKS, 'animation-styles'), work = await mkdtemp(join(tmpdir(), 'occ-animation-styles-'));
  try {
    await cp(join(source, 'src'), join(work, 'src'), { recursive: true });
    await symlink(join(source, 'node_modules'), join(work, 'node_modules'), 'dir');
    const nativeId = String(style.sourceDetails?.sourceStyleId ?? '');
    const sceneJson = JSON.stringify(scenes).replaceAll('<', '\\u003c');
    const module = `import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { STYLES } from "../catalog";
const D=${sceneJson};
const SID=${JSON.stringify(nativeId)};
const Entry=STYLES.find((s)=>s.id===SID);
const Native=Entry?.component;
const Starts=D.map((_,i)=>D.slice(0,i).reduce((n,s)=>n+s.seconds*30,0));
export const NativeStyledFilm:React.FC=()=>{const f=useCurrentFrame();let k=0;while(k+1<D.length&&f>=Starts[k+1])k++;const s=D[k];return <AbsoluteFill style={{background:"#101014"}}>
{D.map((item,i)=><Sequence key={i} from={Starts[i]} durationInFrames={item.seconds*30}>{Native?<Native/>:null}</Sequence>)}
<AbsoluteFill style={{justifyContent:"center",padding:"8%",boxSizing:"border-box",background:"linear-gradient(90deg,rgba(0,0,0,.78),rgba(0,0,0,.08))"}}>
<div style={{fontFamily:"Arial,sans-serif",fontWeight:800,fontSize:72,color:"#fff",maxWidth:"86%",lineHeight:1.12,textShadow:"0 3px 18px rgba(0,0,0,.5)"}}>{s.title}</div>
<div style={{fontFamily:"Arial,sans-serif",fontSize:34,color:"#fff",marginTop:34,maxWidth:"82%",lineHeight:1.38,textShadow:"0 2px 14px rgba(0,0,0,.5)"}}>{s.caption}</div>
<div style={{position:"absolute",bottom:82,left:"8%",width:"84%",height:7,background:"rgba(255,255,255,.28)"}}><div style={{height:"100%",width:(100*f/${duration*30})+"%",background:"#ff8650"}}/></div>
</AbsoluteFill></AbsoluteFill>};
`;
    await writeFile(join(work, 'src/films/native-style.tsx'), module);
    await writeFile(join(work, 'src/films/index.ts'), `import type React from "react"; import { NativeStyledFilm } from "./native-style"; export type Film={id:string;component:React.FC;durationInFrames?:number;width?:number;height?:number}; export const FILMS:Film[]=[{id:"native-style",component:NativeStyledFilm,durationInFrames:${duration*30},width:1080,height:1350}];\n`);
    const output = join(work, 'render.mp4');
    await run(join(source, 'node_modules/.bin/remotion'), ['render','src/index.ts','native-style',output,'--codec=h264','--pixel-format=yuv420p','--crf=23','--muted','--scale=1'], work, {}, 12 * 60_000);
    return await publishSourceSceneVideo(output,scenes,duration,work,'animation-style');
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function renderMotionPack(style: CatalogStyle, scenes: Scene[], duration: number) {
  const root = join(PACKS, 'motion-pack'), work = await mkdtemp(join(tmpdir(), 'occ-motion-pack-'));
  try {
    const nativeLength = [10,15,30].find((n) => n >= duration);
    if (!nativeLength) throw new Error('Motion Pack hiện hỗ trợ clip tối đa 30 giây.');
    await run(process.execPath, [join(root,'tools/mp.mjs'),'new','ad',work], root, {}, 60_000);
    const d=style.sourceDetails??{}, palette=d.palette??{}, type=d.type?.presets??{}, tx=d.transitions?.by_reason??{}, sound=d.sound??{};
    const captions=scenes.map(s=>s.caption), proof=scenes.slice(3).map(s=>({text:s.caption,source:'Nội dung khách cung cấp'}));
    const project={
      version:1,template:'ad',aspects:['16:9'],
      brand:{name:(scenes[2]?.title||scenes[0]?.title||style.name).slice(0,40),accent:palette.accent||'#4a18ed',ink:palette.ink||'#111111',paper:palette.paper||'#f5f2ea',muted:palette.muted||'#5d5850',url:'',cta:(scenes.at(-1)?.caption||'Tìm hiểu thêm').slice(0,40)},
      text:{headline:captions[0]||scenes[0]?.title||style.name,problem:captions.slice(1,3),product:scenes[2]?.caption||captions[2]||''},
      claims:proof,
      playbook:{format:'ad',style:String(d.id||style.id)},
      overrides:{ad:{length:nativeLength,aspect:'16:9',plates:false,type:{headline:type.headline||'type/scaleSlam',card:type.card||'type/maskRise',end:type.end||'type/elasticPop',sub:type.sub||'type/blurIn'},
        transitions:{'hook>problem':[tx.EMOTION||'transitions/smash','EMOTION: scene change'],'problem>product':[tx.ENERGY||'transitions/whip','ENERGY: product reveal'],'product>proof':[tx.STORY||'transitions/push','STORY: explain the benefit'],'proof>cta':[tx.RHYTHM||'transitions/dip-to-black','RHYTHM: end card']},music:sound.bed||null}}
    };
    await writeFile(join(work,'project.json'),JSON.stringify(project,null,2));
    const pyBin=process.env.MOTION_PACK_PYTHON_BIN||'/tmp/motion-pack-render-venv/bin';
    const pptr=process.env.PUPPETEER_CORE_DIR||join(PACKS,'open-video-harness/engines/ClaudeAnimationBase/node_modules');
    const versions=await readdir('/root/.cache/hyperframes/chrome/chrome-headless-shell').catch(()=>[]);
    const latest=versions.filter(x=>/^linux-/.test(x)).sort().at(-1);
    const browser=latest?join('/root/.cache/hyperframes/chrome/chrome-headless-shell',latest,'chrome-headless-shell-linux64/chrome-headless-shell'):'';
    const env={PATH:pyBin+':/root/.local/bin:'+process.env.PATH,PUPPETEER_CORE_DIR:pptr,PRODUCER_LOW_MEMORY_MODE:'1',...(browser?{HYPERFRAMES_BROWSER_PATH:browser}:{})};
    await run(process.execPath,[join(root,'tools/mp.mjs'),'render','--dir',work,'--template','ad','--aspect','16:9','--crf','27'],root,env,12*60_000);
    const native=join(work,'renders','ad-16x9.mp4'), output=join(work,'final.mp4');
    if (Math.abs(duration-nativeLength)>0.01) {
      await run(ffmpegBin(),['-nostdin','-v','error','-y','-i',native,'-t',String(duration),'-c:v','libx264','-preset','veryfast','-crf','24','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',output],work);
      return await publishSourceSceneVideo(output,scenes,duration,work,'motion-pack');
    }
    return await publishSourceSceneVideo(native,scenes,duration,work,'motion-pack');
  } finally { await rm(work,{recursive:true,force:true}).catch(()=>{}); }
}



async function archiveStickmanSource(work: string, styleId: string, sourceId: string, aspect: '16:9' | '9:16',
  duration: number, sourceProject: Record<string, unknown>, scenes: Scene[], nativeBundle?: string): Promise<string> {
    // Preserve the authored inputs before the temporary render directory is removed.
    const archive = join(work, 'source.zip');
    await writeFile(join(work, 'source-project.json'), JSON.stringify(sourceProject, null, 2));
    await writeFile(join(work, 'storyboard.json'), JSON.stringify(scenes, null, 2));
    await writeFile(join(work, 'manifest.json'), JSON.stringify({
      styleId, sourceId, aspect, durationSeconds: duration,
      sourceCommit: '3503241e51c3eeb2566a22f6adb92796934ca7d8',
      renderer: 'StickmanVideoDirector/' + sourceId + '/CodeEngine',
      instructions: 'Edit source-project.json and storyboard.json, then submit sourceProjectJson with the same style and scene durations. Embedded SVG assets are retained in source-project.json.',
    }, null, 2));
    if (nativeBundle) await cp(nativeBundle,join(work,'native-project.zip'));
    await run('python3', ['-c',
      "import sys,zipfile,pathlib; root=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED); [z.write(root/n,n) for n in ('source-project.json','storyboard.json','manifest.json','native-project.zip') if (root/n).is_file()]; z.close()",
      work, archive], work);
    const upload = uploadDir();
    await mkdir(upload, { recursive: true });
    const archiveName = 'agent-project-' + randomUUID() + '.zip';
    await writeFile(join(upload, archiveName), await readFile(archive), { flag: 'wx' });
  return '/media/uploads/' + archiveName;
}

async function renderStickmanSketchEngine(style: CatalogStyle, scenes: Scene[], duration: number,
  aspect: '16:9' | '9:16', sourceProject: Record<string, unknown>) {
  if (sourceProject.style !== 'B9' || !Array.isArray(sourceProject.shots)
    || sourceProject.shots.length < 1 || sourceProject.shots.length > 24) {
    throw new Error('B9 requires an authored sketch project.');
  }
  let end = 0;
  for (const shot of sourceProject.shots as Array<Record<string, unknown>>) {
    if (Number(shot.start) !== end || !Number.isFinite(Number(shot.end)) || Number(shot.end) <= end
      || !Array.isArray(shot.paths) || !shot.paths.length) throw new Error('B9 requires contiguous shots with pen paths.');
    end = Number(shot.end);
  }
  if (Math.abs(end - duration) > 0.001) throw new Error('B9 shots must cover the requested duration.');
  const work = await mkdtemp(join(tmpdir(), 'occ-stickman-b9-'));
  try {
    const spec = join(work, 'render.json');
    await writeFile(spec, JSON.stringify({ ...sourceProject, aspect, durationSeconds: duration }));
    const raw = join(work, 'sketch.mp4');
    await run('python3', [join(ROOT, 'server/renderers/stickman/render_b9.py'), spec, raw, ffmpegBin()], work);
    const narrated = await addSceneNarration(raw, scenes, duration, work, 'stickman-b9');
    const rendered = await publish(narrated, 'stickman-b9');
    const sourceProjectUrl = await archiveStickmanSource(work, style.id, 'B9', aspect, duration, sourceProject, scenes);
    return { ...rendered, sourceProjectUrl, sourceRenderer: 'StickmanVideoDirector/B9/SketchKit',
      sceneModel: 'shared-scene-json-v1', styleAdapter: 'stickman-director/B9' };
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function renderStickmanArtworkEngine(style: CatalogStyle, scenes: Scene[], duration: number,
  aspect: '16:9' | '9:16', source: Record<string, unknown>, code: 'B4' | 'B8') {
  if (source.style !== code || !source.nativeProject || typeof source.nativeProject !== 'object'
    || !source.files || typeof source.files !== 'object' || Array.isArray(source.files)) {
    throw new Error(code + ' requires a nativeProject and files containing the actual story artwork and audio.');
  }
  const files=Object.entries(source.files as Record<string,unknown>);
  if (!files.length || files.length>500) throw new Error(code + ' needs a project file bundle.');
  const project=source.nativeProject as Record<string,unknown>;
  if (project.style!==code || (code==='B8' && project.schema_version!==1)) throw new Error('Native project style does not match.');
  const actualDuration=Number(project.duration);
  if (!Number.isFinite(actualDuration) || Math.abs(actualDuration-duration)>.001) throw new Error('Native project duration must match the storyboard.');
  if (!(Number(project.width)>0 && Number(project.height)>0)
    || Math.abs(Number(project.width)/Number(project.height)-(aspect==='16:9'?16/9:9/16))>.002) throw new Error('Native project ratio must match the requested output.');
  const mode=source.mode==='render'?'render':'preview';
  if(code==='B4' && mode==='preview' && duration>60) throw new Error('B4 native previews support up to 60 seconds. Use the approved full render workflow for longer films.');
  const work=await mkdtemp(join(tmpdir(),'occ-stickman-'+code.toLowerCase()+'-'));
  try {
    const dir=join(work,'native'); await mkdir(dir);
    await writeFile(join(dir,'project.json'),JSON.stringify(project,null,2));
    for(const [name,url] of files) {
      if (!/^[a-zA-Z0-9_-]+(?:[./][a-zA-Z0-9_-]+)*$/.test(name) || name==='project.json'
        || typeof url!=='string' || !/^\/media\/uploads\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(url)) {
        throw new Error('Native files must be named project-relative files backed by uploaded media.');
      }
      const target=join(dir,name);await mkdir(dirname(target),{recursive:true});
      await cp(join(uploadDir(),url.split('/').at(-1)!),target);
    }
    const bundle=join(work,'native-input.zip');
    await run('python3',['-c',"import sys,pathlib,zipfile; p=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED); [z.write(f,str(f.relative_to(p))) for f in p.rglob('*') if f.is_file()]; z.close()",dir,bundle],work);
    const root=join(PACKS,'stickman-video-director/skills/directing-stickman-videos');
    const raw=code==='B4'?join(dir,'output',mode==='render'?'film.mp4':'preview.mp4'):join(dir,'output',mode==='render'?'film.mp4':'sample.mp4');
    if(code==='B4') {
      await run('node',[join(root,'scripts/autopilot.mjs'),mode,dir,...(mode==='preview'?['--seconds',String(duration)]:[])],root,{},0);
    } else {
      await mkdir(dirname(raw),{recursive:true});
      await run('python3',[join(root,'scripts/b8_workflow.py'),mode,join(dir,'project.json'),'--output',raw],root,{},0);
    }
    const info=await probe(raw);
    if(Math.abs(info.durationSeconds-duration)>.25) throw new Error(code+' output duration differs from the storyboard.');
    const rendered=await publish(raw,'stickman-'+code.toLowerCase());
    const sourceProjectUrl=await archiveStickmanSource(work,style.id,code,aspect,duration,source,scenes,bundle);
    return {...rendered,sourceProjectUrl,sourceRenderer:'StickmanVideoDirector/'+code+'/'+mode,
      sceneModel:'shared-scene-json-v1',styleAdapter:'stickman-director/'+code};
  } finally {await rm(work,{recursive:true,force:true}).catch(()=>{});}
}

async function renderStickmanStudioEngine(style: CatalogStyle, scenes: Scene[], duration: number,
  aspect: '16:9' | '9:16', sourceProject: Record<string, unknown>) {
  if (sourceProject.style !== 'B6' || !Array.isArray(sourceProject.shots)
    || !sourceProject.shots.length || sourceProject.shots.length > 24 || Math.abs(duration*30-Math.round(duration*30))>0.0001) {
    throw new Error('B6 requires an authored Studio 62 project on the 30 fps frame grid.');
  }
  const studio=join(PACKS,'stickman-video-director/skills/directing-stickman-videos/assets/b6/studio');
  await access(join(studio,'studio.py'));
  const work=await mkdtemp(join(tmpdir(),'occ-stickman-b6-'));
  try {
    const python=process.env.B6_PYTHON || '/root/.local/share/bao-stickman-b6-20261230/bin/python';
    const project=join(work,'project'); await mkdir(project);
    const captions=[]; let cursor=0;
    for (const scene of scenes) {
      const start=cursor;cursor+=scene.seconds;
      captions.push({start:Math.round(start*30)/30,end:Math.round(cursor*30)/30,text:scene.caption});
    }
    await writeFile(join(project,'project.json'),JSON.stringify({style:'B6',renderer:'b6-studio-62',ratio:aspect,duration}));
    await writeFile(join(project,'shots.json'),JSON.stringify({tracks:sourceProject.tracks ?? {},shots:sourceProject.shots}));
    await writeFile(join(project,'captions.json'),JSON.stringify(captions));
    await run(ffmpegBin(),['-nostdin','-v','error','-y','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',String(duration),'-c:a','pcm_s16le',join(project,'mix.wav')],work);
    const raw=join(work,'studio.mp4');
    const env: NodeJS.ProcessEnv={B6_PYTHON:python,FFMPEG:ffmpegBin(),XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR || '/tmp'};
    if (process.platform==='linux') {
      try {await access('/usr/share/vulkan/icd.d/lvp_icd.json');env.VK_ICD_FILENAMES='/usr/share/vulkan/icd.d/lvp_icd.json';} catch {}
    }
    await run(python,[join(studio,'studio.py'),'render',project,'--out',raw],studio,env,0);
    const narrated=await addSceneNarration(raw,scenes,duration,work,'stickman-b6');
    const rendered=await publish(narrated,'stickman-b6');
    const sourceProjectUrl=await archiveStickmanSource(work,style.id,'B6',aspect,duration,sourceProject,scenes);
    return {...rendered,sourceProjectUrl,sourceRenderer:'StickmanVideoDirector/B6/Studio62',
      sceneModel:'shared-scene-json-v1',styleAdapter:'stickman-director/B6'};
  } finally {await rm(work,{recursive:true,force:true}).catch(()=>{});}
}

async function renderStickmanCharacterEngine(style: CatalogStyle, scenes: Scene[], duration: number,
  aspect: '16:9' | '9:16', sourceProject: Record<string, unknown>) {
  if (sourceProject.style !== 'B5' || !Array.isArray(sourceProject.shots)
    || !sourceProject.shots.length || sourceProject.shots.length > 24) throw new Error('B5 requires authored visual events.');
  let end = 0;
  for (const shot of sourceProject.shots as Array<Record<string, any>>) {
    if (!shot || Number(shot.start) !== end || !Number.isFinite(Number(shot.end)) || Number(shot.end) <= end
      || !Array.isArray(shot.events) || !shot.events.length || shot.events.length > 24
      || (shot.caption !== undefined && (typeof shot.caption !== 'string' || shot.caption.length > 55))) {
      throw new Error('B5 requires contiguous shots with authored events and short captions.');
    }
    for (const event of shot.events) {
      if (!['figure','phone','cup','book','eyes','dog','arrow','box','label'].includes(event.type)
        || !Array.isArray(event.keys) || !event.keys.length || event.keys.length > 24
        || event.keys.some((key: unknown, i: number) => !Array.isArray(key) || key.length < 4 || key.length > 6
          || key.some(v => !Number.isFinite(v)) || key[3] <= 0 || (i > 0 && key[0] <= event.keys[i-1][0])) ) {
        throw new Error('B5 events require supported artwork and ordered numeric keyframes.');
      }
      if (event.type === 'figure' && event.figurePose && !['stand','seat','read'].includes(event.figurePose)) throw new Error('Unsupported B5 figure pose.');
      if (event.type === 'dog' && event.dogPose && !['ready','air','land','rest'].includes(event.dogPose)) throw new Error('Unsupported B5 dog pose.');
    }
    end = Number(shot.end);
  }
  if (Math.abs(end-duration)>0.001) throw new Error('B5 shots must cover the requested duration.');
  const work = await mkdtemp(join(tmpdir(), 'occ-stickman-b5-'));
  try {
    const spec = join(work,'render.json'), raw = join(work,'character.mp4');
    await writeFile(spec,JSON.stringify({...sourceProject,aspect,durationSeconds:duration}));
    await run('node',[join(ROOT,'server/renderers/stickman/render_b5.cjs'),spec,raw,ffmpegBin()],work);
    const narrated=await addSceneNarration(raw,scenes,duration,work,'stickman-b5');
    const rendered=await publish(narrated,'stickman-b5');
    const sourceProjectUrl=await archiveStickmanSource(work,style.id,'B5',aspect,duration,sourceProject,scenes);
    return {...rendered,sourceProjectUrl,sourceRenderer:'StickmanVideoDirector/B5/CharacterArtKit',
      sceneModel:'shared-scene-json-v1',styleAdapter:'stickman-director/B5'};
  } finally {await rm(work,{recursive:true,force:true}).catch(()=>{});}
}

export function storyFromScenes(scenes: Scene[]) {
  let end = 0;
  const shots = scenes.map(scene => {
    const start = end;
    end += scene.seconds;
    const direction = (scene.visualDirection + ' ' + scene.title).toLowerCase();
    const setting = /street|outdoor|park|đường|công viên/.test(direction) ? 'street'
      : /study|book|desk|sách|bàn học/.test(direction) ? 'study' : 'room';
    const pose = /walk|đi bộ/.test(direction) ? 'walk'
      : /think|suy nghĩ|nhớ/.test(direction) ? 'think'
      : /point|calendar|chỉ tay|lịch/.test(direction) ? 'point'
      : /sad|buồn/.test(direction) ? 'sad' : 'open';
    return { start, end, setting, pose, caption: scene.caption || scene.title,
      actorX: /on the right|bên phải/.test(direction) ? .65 : .4,
      palette: /night|đêm|cool/.test(direction) ? 'cool' : setting === 'street' ? 'day' : 'warm' };
  });
  return { style: 'B10', shots };
}

async function renderStickmanStoryEngine(style: CatalogStyle, scenes: Scene[], duration: number,
  aspect: '16:9' | '9:16', sourceProject: Record<string, unknown>) {
  if (sourceProject.style !== 'B10' || !Array.isArray(sourceProject.shots)
    || sourceProject.shots.length < 1 || sourceProject.shots.length > 24) {
    throw new Error('B10 requires an authored scene storytelling project.');
  }
  let end = 0;
  for (const raw of sourceProject.shots) {
    const shot = raw as Record<string, unknown>;
    if (!shot || Number(shot.start) !== end || !Number.isFinite(Number(shot.end)) || Number(shot.end) <= end
      || !['idle','point','think','reach','open','sad','walk'].includes(String(shot.pose ?? 'idle'))
      || !['idle','point','think','reach','open','sad'].includes(String(shot.fromPose ?? 'idle'))
      || !['room','street','study'].includes(String(shot.setting ?? 'room'))
      || !['warm','cool','day'].includes(String(shot.palette ?? 'warm'))
      || ![-1,1].includes(Number(shot.facing ?? 1))
      || !Number.isFinite(Number(shot.actorX ?? .35)) || Number(shot.actorX ?? .35) < 0 || Number(shot.actorX ?? .35) > 1
      || (shot.caption !== undefined && (typeof shot.caption !== 'string' || shot.caption.length > 70))) {
      throw new Error('B10 shots must be contiguous and use supported poses, settings and palettes.');
    }
    end = Number(shot.end);
  }
  if (Math.abs(end - duration) > 0.001) throw new Error('B10 shots must cover the requested duration.');
  const work = await mkdtemp(join(tmpdir(), 'occ-stickman-b10-'));
  try {
    const spec = join(work, 'render.json');
    await writeFile(spec, JSON.stringify({ ...sourceProject, aspect, durationSeconds: duration }));
    const raw = join(work, 'story.mp4');
    await run('python3', [join(ROOT, 'server/renderers/stickman/render_b10.py'), spec, raw, ffmpegBin()], work);
    const narrated = await addSceneNarration(raw, scenes, duration, work, 'stickman-b10');
    const info = await probe(narrated);
    if (Math.abs(info.durationSeconds-duration) > .1 ||
        (aspect === '9:16' ? info.height * 9 !== info.width * 16 : info.width * 9 !== info.height * 16))
      throw new Error('B10 output duration or aspect mismatch');
    await checkB10(narrated, scenes);
    const rendered = await publish(narrated, 'stickman-b10');
    const sourceProjectUrl = await archiveStickmanSource(work, style.id, 'B10', aspect, duration, sourceProject, scenes);
    return { ...rendered, sourceProjectUrl, sourceRenderer: 'StickmanVideoDirector/B10/SceneStorytelling',
      sceneModel: 'shared-scene-json-v1', styleAdapter: 'stickman-director/B10' };
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function renderStickmanPixelEngine(style: CatalogStyle, scenes: Scene[], duration: number,
  aspect: '16:9' | '9:16', sourceProject: Record<string, unknown>) {
  if (sourceProject.style !== 'B7' || !Array.isArray(sourceProject.shots)
    || sourceProject.shots.length < 4 || sourceProject.shots.length > 24) {
    throw new Error('B7 requires an authored project with 4 to 24 pixel shots.');
  }
  let end = 0;
  for (const raw of sourceProject.shots) {
    const shot = raw as Record<string, unknown>;
    if (!shot || Number(shot.start) !== end || !Number.isFinite(Number(shot.end)) || Number(shot.end) <= end
      || !['idle','reach','shield','brace','map','sad','point'].includes(String(shot.pose ?? 'point'))
      || !['calendar','phone','book','door'].includes(String(shot.prop ?? 'calendar'))
      || !['night','warm','day'].includes(String(shot.palette ?? 'night'))
      || ![-1,1].includes(Number(shot.look ?? 1))) {
      throw new Error('B7 shots must be contiguous and use supported pixel poses, props and palettes.');
    }
    end = Number(shot.end);
  }
  if (Math.abs(end - duration) > 0.001) throw new Error('B7 shots must cover the requested duration.');
  const work = await mkdtemp(join(tmpdir(), 'occ-stickman-b7-'));
  try {
    const spec = join(work, 'render.json');
    await writeFile(spec, JSON.stringify({ ...sourceProject, aspect, durationSeconds: duration }));
    const raw = join(work, 'pixel.mp4');
    await run('python3', [join(ROOT, 'server/renderers/stickman/render_b7.py'), spec, raw, ffmpegBin()], work);
    const narrated = await addSceneNarration(raw, scenes, duration, work, 'stickman-b7');
    const rendered = await publish(narrated, 'stickman-b7');
    const sourceProjectUrl = await archiveStickmanSource(work, style.id, 'B7', aspect, duration, sourceProject, scenes);
    return { ...rendered, sourceProjectUrl, sourceRenderer: 'StickmanVideoDirector/B7/PixelPrimitives',
      sceneModel: 'shared-scene-json-v1', styleAdapter: 'stickman-director/B7' };
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function renderStickmanCodeEngine(style: CatalogStyle, scenes: Scene[], duration: number, aspect: '16:9' | '9:16', sourceProject: Record<string, unknown>) {
  const root = join(PACKS, 'stickman-video-director');
  const engine = join(root, 'skills/directing-stickman-videos/scripts/autopilot.mjs');
  const details = style.sourceDetails ?? {};
  const sourceId = String(details.sourceStyleId ?? 'B1').toUpperCase();
  if (!['B1', 'B2', 'B3'].includes(sourceId)) throw new Error('Selected Stickman style does not use the shared upstream B1-B4 manifest renderer.');
  if (String(sourceProject.style ?? '').toUpperCase() !== sourceId) throw new Error('Native project style must match selected style ' + sourceId + '.');
  if (!Array.isArray(sourceProject.shots) || sourceProject.shots.length < 1 || sourceProject.shots.length > 24) throw new Error('Native project must contain 1 to 24 authored shots.');
  const embeddedAssets = sourceProject.embeddedAssets && typeof sourceProject.embeddedAssets === 'object' && !Array.isArray(sourceProject.embeddedAssets)
    ? sourceProject.embeddedAssets as Record<string, unknown> : {};
  const assetIds = Object.keys(embeddedAssets);
  if (assetIds.length > 16) throw new Error('A native project may include up to 16 embedded SVG assets.');
  for (const [id, raw] of Object.entries(embeddedAssets)) {
    if (!/^[a-z0-9_-]{1,48}$/i.test(id) || typeof raw !== 'string' || raw.length > 120_000
      || !/^<svg(?:\s|>)/i.test(raw) || /<script|<style|<image|<foreignObject|<!DOCTYPE|<!ENTITY|@import|\bhref\s*=|xlink:href|javascript:|url\s*\(\s*["']?(?:https?:|file:|data:|\/\/)/i.test(raw)) {
      throw new Error('Embedded scene assets must be small, self-contained SVG source with no scripts or external references.');
    }
  }
  const checkPaths = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(checkPaths); return; }
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'path' && typeof child === 'string') {
        const validB1 = sourceId === 'B1' && child.startsWith('@b1/') && !child.includes('..');
        const assetRef = /^@bao\/([a-z0-9_-]{1,48})$/i.exec(child);
        if (!validB1 && (!assetRef || !Object.hasOwn(embeddedAssets, assetRef[1]!))) throw new Error('Native project paths must use selected-style bundled assets or declared @bao SVG assets.');
      }
      checkPaths(child);
    }
  };
  checkPaths(sourceProject);
  const work = await mkdtemp(join(tmpdir(), 'occ-stickman-' + sourceId.toLowerCase() + '-'));
  try {
    const voiceFiles: Array<{ path: string; start: number }> = [];
    const captions: Array<{ start: number; end: number; text: string }> = [];
    const voices: Record<string, string> = {
      vi: 'vi-vn-x-south', en: 'en-us', zh: 'zh', ja: 'ja', ko: 'ko', es: 'es', fr: 'fr', de: 'de',
    };
    let cursor = 0;
    for (const [index, scene] of scenes.entries()) {
      const voice = join(work, 'voice-' + index + '.wav');
      const lang = voices[scene.language ?? 'vi'] ?? voices.vi;
      await run('/usr/bin/espeak-ng', ['-v', lang, '-s', '170', '-a', '150', '-w', voice, scene.narration], work);
      voiceFiles.push({ path: voice, start: cursor });
      captions.push({ start: Math.round((cursor + 0.05) * 1000) / 1000, end: Math.round((cursor + scene.seconds - 0.05) * 1000) / 1000, text: scene.caption });
      cursor += scene.seconds;
    }
    const narrationWav = join(work, 'narration.wav');
    const audioArgs = ['-nostdin', '-v', 'error', '-y'];
    for (const item of voiceFiles) audioArgs.push('-i', item.path);
    const audioFilters = voiceFiles.map((item, index) => {
      const delay = Math.round(item.start * 1000);
      return '[' + index + ':a]adelay=' + delay + '|' + delay + ',apad=whole_dur=' + duration + '[v' + index + ']';
    });
    const mixed = voiceFiles.map((_, index) => '[v' + index + ']').join('');
    audioFilters.push(mixed + 'amix=inputs=' + voiceFiles.length + ':duration=longest:normalize=0,alimiter=limit=0.95[a]');
    audioArgs.push('-filter_complex', audioFilters.join(';'), '-map', '[a]', '-t', String(duration),
      '-ar', '48000', '-ac', '2', narrationWav);
    await run(ffmpegBin(), audioArgs, work);
    const narration = join(work, 'narration.m4a');
    await run(ffmpegBin(), ['-nostdin', '-v', 'error', '-y', '-i', narrationWav, '-c:a', 'aac', '-b:a', '128k', '-t', String(duration), narration], work);
    const ambience = join(work, 'ambience.wav');
    await run(ffmpegBin(), ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi',
      '-i', 'anoisesrc=color=white:amplitude=0.003:duration=' + duration,
      '-ar', '48000', '-ac', '2', ambience], work);

    const width = 1280;
    const height = aspect === '9:16' ? 2276 : 720;
    const project = {
      ...sourceProject, version: 1, style: sourceId, width, height, fps: 30, captionFont: undefined,
      voice: { path: 'narration.m4a', lead: 0, tail: 0, contains_sfx: false },
      captions, sfx: [],
      ambience: [{ path: 'ambience.wav', start: 0, end: duration, gain: 0.04 }],
      captionProfile: 'sample-v2',
    };
    const projectAssets = join(work, 'assets');
    if (Object.keys(embeddedAssets).length) await mkdir(projectAssets, { recursive: true });
    const materializedAssets: Record<string, string> = {};
    for (const [id, svg] of Object.entries(embeddedAssets)) {
      const source = join(projectAssets, id + '.svg');
      const png = join(projectAssets, id + '.png');
      await writeFile(source, svg as string, 'utf8');
      await run(ffmpegBin(), ['-nostdin', '-v', 'error', '-y', '-i', source, '-frames:v', '1', png], work);
      materializedAssets[id] = png;
    }
    const attachAssets = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(attachAssets);
      if (!value || typeof value !== 'object') return value;
      const next = { ...(value as Record<string, unknown>) };
      if (typeof next.path === 'string' && next.path.startsWith('@bao/')) next.path = materializedAssets[next.path.slice(5)];
      for (const [key, child] of Object.entries(next)) next[key] = attachAssets(child);
      return next;
    };
    const projectFile = join(work, 'project.json');
    await writeFile(projectFile, JSON.stringify(attachAssets(project), null, 2), 'utf8');
    await run(process.execPath, [engine, 'preview', projectFile, '--seconds', String(duration), '--replace'], root, {}, 12 * 60_000);
    const output = join(work, 'output', 'preview.mp4');
    const rendered = await publish(output, 'stickman-' + sourceId.toLowerCase());
    const sourceProjectUrl = await archiveStickmanSource(work, style.id, sourceId, aspect, duration, sourceProject, scenes);
    return {
      ...rendered,
      sourceProjectUrl,
      sourceRenderer: 'StickmanVideoDirector/' + sourceId + '/CodeEngine',
      sceneModel: 'shared-scene-json-v1',
      styleAdapter: 'stickman-director/' + sourceId,
    };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}


/**
 * Shared Scene JSON -> source-style adapter for packs that publish style grammar
 * and previews but do not expose a server-side arbitrary-content API. It creates
 * a new scene plate for every customer scene, then applies the selected pack's
 * palette/style metadata through styledSceneSvg before caption/narration muxing.
 */
type ExplainerRenderRequest = {
  scenes: Scene[];
  aspect: '16:9' | '9:16';
  sourceHtml?: string;
  sourceProjectJson?: string;
  renderMode?: 'content' | 'author';
};

async function authorExplainerScene(
  root: string,
  slug: string,
  scenes: Scene[],
  duration: number,
  work: string,
  sourceHtml?: string,
): Promise<{ target: string; styleRecipe: { id: string; title: string; tech: string[]; instructions: string } }> {
  const styleDir = join(root, 'styles', slug);
  const demo = join(styleDir, 'demo', 'index.html');
  const styleJson = JSON.parse(await readFile(join(styleDir, 'style.json'), 'utf8')) as {
    id?: string; titleEn?: string; tech?: string[]; bgm?: string; duration?: number;
  };
  const styleInstructions = await readFile(join(styleDir, 'STYLE.md'), 'utf8');
  const filmDuration = Number(styleJson.duration) > 0 ? Number(styleJson.duration) : duration;
  let html = sourceHtml ?? await readFile(demo, 'utf8');
  if (html.length > 400_000) throw new Error('Explainer scene code exceeds the 400 KB render limit.');
  // Explainer styles use one of three equivalent shot declarations (scenes,
  // shots, or acts). Replace the declaration itself, so the original Three.js /
  // Canvas camera, objects, and animation code remains the selected style's code.
  const replaceArrayDeclaration = (source: string, name: string, value: unknown[]): string | null => {
    const marker = 'const ' + name + ' = [';
    const begin = source.indexOf(marker);
    if (begin < 0) return null;
    const open = begin + marker.length - 1;
    let depth = 0;
    let quote = '';
    let escaped = false;
    let end = -1;
    for (let i = open; i < source.length; i += 1) {
      const ch = source[i]!;
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = '';
        continue;
      }
      if (ch === '"' || ch === "'" || ch === String.fromCharCode(96)) { quote = ch; continue; }
      if (ch === '[') depth += 1;
      else if (ch === ']') {
        depth -= 1;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    if (end < 0) return null;
    const semi = source.indexOf(';', end);
    const stop = semi < 0 ? end : semi + 1;
    return source.slice(0, begin) + 'const ' + name + ' = ' + JSON.stringify(value) + ';' + source.slice(stop);
  };

  const sourceScenes = scenes.length ? scenes : [{
    kind: 'custom', title: styleJson.titleEn ?? slug, caption: '', visualDirection: '',
    narration: '', assets: [], data: {}, illustration: 'abstract', seconds: duration,
    styleId: styleJson.id ?? slug, sourceGroup: 'doorless-explainer', language: 'en',
  } as Scene];
  const chapters = Array.from({ length: 6 }, (_, index) => {
    const scene = sourceScenes[Math.min(index, sourceScenes.length - 1)]!;
    const title = String(scene.title || scene.caption || 'Chapter ' + (index + 1)).replace(/\s+/g, ' ').trim();
    const line = String(scene.caption || scene.visualDirection || scene.narration || title).replace(/\s+/g, ' ').trim();
    return {
      start: Number((filmDuration * index / 6).toFixed(3)),
      end: Number((filmDuration * (index + 1) / 6).toFixed(3)),
      title: title.slice(0, 120),
      line: line.slice(0, 240),
    };
  });
  const narration = sourceScenes.map((scene) => String(scene.narration || scene.caption || scene.title || '').trim())
    .filter(Boolean).join(' ');
  const shotRows = chapters.map((chapter) => [chapter.title, chapter.line]);
  const timedRows = chapters.map((chapter) => [chapter.start, chapter.end, chapter.title, chapter.line]);
  const chapterObjects = chapters.map((chapter) => ({
    start: chapter.start, end: chapter.end, title: chapter.title,
  }));
  const captionObjects = chapters.map((chapter) => ({
    start: chapter.start + 0.12, end: Math.max(chapter.start + 0.13, chapter.end - 0.12), text: chapter.line,
  }));
  const replacements: Array<[string, unknown[]]> = [
    ['scenes', timedRows], ['shots', shotRows], ['acts', shotRows],
    ['chapters', chapterObjects], ['captions', captionObjects],
    ['SCENES', timedRows], ['SHOTS', shotRows], ['CAPTIONS', captionObjects],
  ];
  let replaced = false;
  for (const [name, value] of replacements) {
    const next = replaceArrayDeclaration(html, name, value);
    if (next) { html = next; replaced = true; }
  }
  if (!replaced) {
    const stMarker = 'const st = new ExplainerStage';
    const stageMarker = 'const stage = new ExplainerStage';
    const at = Math.max(html.indexOf(stMarker), html.indexOf(stageMarker));
    if (at < 0) throw new Error('Explainer style ' + slug + ' has no editable scene declaration.');
    html = html.slice(0, at) + 'const shots = ' + JSON.stringify(shotRows) + ';\n' + html.slice(at);
  }
  html = html.replace(
    /id:\s*["'][^"']+["'],\s*title:\s*document\.title,\s*duration:\s*[0-9.]+,\s*fps:/,
    'id: ' + JSON.stringify(slug + '-customer-scene') + ', title: document.title, duration: ' + filmDuration + ', fps:',
  );
  html = html.replace(/((?:st|stage)\.meta\.narration\s*=)[\s\S]*?;/,
    '$1 ' + JSON.stringify(narration) + ';');
  html = html.replace(/st\.meta\.bgm\s*=\s*["'][^"']+["'];/,
    'st.meta.bgm = ' + JSON.stringify(styleJson.bgm || 'editorial_pulse') + ';');
  const recipeComment = '<!-- Bao customer scene authoring: ' + JSON.stringify({
    style: styleJson.id ?? slug,
    title: styleJson.titleEn ?? slug,
    tech: styleJson.tech ?? [],
    source: 'customer-scene-json',
  }) + ' -->\n';
  const target = join(work, 'customer-scene.html');
  await writeFile(target, recipeComment + html, 'utf8');
  return {
    target,
    styleRecipe: {
      id: styleJson.id ?? slug,
      title: styleJson.titleEn ?? slug,
      tech: styleJson.tech ?? [],
      instructions: styleInstructions.slice(0, 12_000),
    },
  };
}

async function ensureExplainerRuntimePatches(root: string): Promise<void> {
  const patches: Array<{ file: string; before: string; after: string }> = [
    {
      file: 'core/render/browser.mjs',
      before: 'export async function launchHeadlessBrowser() {\n',
      after: 'export async function launchHeadlessBrowser() {\n  if (process.env.PLAYWRIGHT_CDP_URL) return chromium.connectOverCDP(process.env.PLAYWRIGHT_CDP_URL);\n',
    },
    {
      file: 'core/render/readcheck.mjs',
      before: 'const ownBrowser = !browserInstance;\n',
      after: 'const ownBrowser = !browserInstance && !process.env.PLAYWRIGHT_CDP_URL;\n',
    },
    {
      file: 'core/render/render-video.mjs',
      before: 'const ownBrowser = !browserInstance;\n',
      after: 'const ownBrowser = !browserInstance && !process.env.PLAYWRIGHT_CDP_URL;\n',
    },
    {
      file: 'core/build-film.mjs',
      before: '  const browser = await launchHeadlessBrowser();\n',
      after: '  const ownBrowser = !process.env.PLAYWRIGHT_CDP_URL;\n  const browser = await launchHeadlessBrowser();\n',
    },
    {
      file: 'core/build-film.mjs',
      before: '    await browser.close();\n',
      after: '    if (ownBrowser) await browser.close();\n',
    },
    {
      file: 'core/render/browser.mjs',
      before: '  if (executablePath) {\n',
      after: '  if (process.env.EXPLAINER_USE_SWIFTSHADER) launchOpts.args.push("--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist");\n  if (executablePath) {\n',
    },
  ];
  for (const patch of patches) {
    const file = join(root, patch.file);
    const current = await readFile(file, 'utf8');
    if (!current.includes(patch.after) && current.includes(patch.before)) {
      await writeFile(file, current.replace(patch.before, patch.after), 'utf8');
    }
  }
  const mixer = join(root, 'core/audio/mix_master.py');
  const currentMixer = await readFile(mixer, 'utf8');
  const fastMixer = currentMixer
    .replace('level = np.convolve(mono_abs, kernel, mode="same")', 'level = signal.fftconvolve(mono_abs, kernel, mode="same")')
    .replace('smooth = np.convolve(active, np.ones(rel_win) / rel_win, mode="same")', 'smooth = signal.fftconvolve(active, np.ones(rel_win) / rel_win, mode="same")');
  if (fastMixer !== currentMixer) await writeFile(mixer, fastMixer, 'utf8');
}

async function renderDoorlessExplainerUpstream(
  style: CatalogStyle,
  scenes: Scene[],
  duration: number,
  aspect: '16:9' | '9:16' = '16:9',
  sourceHtml?: string,
) {
  const root = join(PACKS, 'explainer-video');
  const slug = String(style.sourceDetails?.sourceStyleId ?? style.sourceDetails?.slug ?? '');
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Explainer source slug is missing for ' + style.id);
  await access(join(root, 'styles', slug, 'demo', 'index.html'));
  const work = await mkdtemp(join(tmpdir(), 'occ-explainer-upstream-'));
  let browser: any;
  try {
    const require = createRequire(import.meta.url);
    const playwright = require(process.env.HERMES_PLAYWRIGHT_NODE_MODULES || '/opt/hermes-playwright/node_modules/playwright');
    browser = await playwright.chromium.connectOverCDP(process.env.HERMES_PLAYWRIGHT_CDP || 'http://127.0.0.1:9222');
    await ensureExplainerRuntimePatches(root);
    const upstream = await import('file://' + join(root, 'core/build-film.mjs'));
    const authored = await authorExplainerScene(root, slug, scenes, duration, work, sourceHtml);
    const output = join(work, 'upstream.mp4');
    const previousCdp = process.env.PLAYWRIGHT_CDP_URL;
    const previousPython = process.env.EXPLAINER_PYTHON;
    process.env.PLAYWRIGHT_CDP_URL = process.env.HERMES_PLAYWRIGHT_CDP || 'http://127.0.0.1:9222';
    process.env.EXPLAINER_PYTHON = process.env.EXPLAINER_PYTHON || '/opt/explainer-runtime-venv/bin/python';
    const previousSwiftShader = process.env.EXPLAINER_USE_SWIFTSHADER;
    try {
      try {
        await upstream.buildCompleteFilm({ target: authored.target, aspect, fps: 30, outMp4: output, withVoice: true, skipQa: false });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (!/WebGL|webgl|READY|context|Timeout/i.test(reason)) throw error;
        // Three.js styles need a WebGL context. The shared headless profile can
        // render Canvas styles but has no WebGL device, so retry once in an
        // isolated SwiftShader browser and close it through upstream build-film.
        if (browser?.disconnect) browser.disconnect();
        delete process.env.PLAYWRIGHT_CDP_URL;
        process.env.EXPLAINER_USE_SWIFTSHADER = '1';
        await upstream.buildCompleteFilm({ target: authored.target, aspect, fps: 15, outMp4: output, withVoice: true, skipQa: false });
      }
    } finally {
      if (previousCdp === undefined) delete process.env.PLAYWRIGHT_CDP_URL;
      else process.env.PLAYWRIGHT_CDP_URL = previousCdp;
      if (previousPython === undefined) delete process.env.EXPLAINER_PYTHON;
      else process.env.EXPLAINER_PYTHON = previousPython;
      if (previousSwiftShader === undefined) delete process.env.EXPLAINER_USE_SWIFTSHADER;
      else process.env.EXPLAINER_USE_SWIFTSHADER = previousSwiftShader;
    }
    return { ...(await publishSourceSceneVideo(output, scenes, duration, work, 'explainer-upstream')), sourceRenderer: 'ExplainerVideo/Upstream/' + slug + '/CustomerSceneAuthor' };
  } finally {
    if (browser?.disconnect) browser.disconnect();
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

async function renderContentDrivenAdapter(style: CatalogStyle, sourceGroup: string, scenes: Scene[], duration: number, aspect: '16:9' | '9:16' = '16:9', sourceHtml?: string, sourceProjectJson?: string) {
  const details = style.sourceDetails ?? {};
  const sourceId = String(details.sourceStyleId ?? details.slug ?? style.id);
  if (sourceGroup === 'doorless-explainer') return renderDoorlessExplainerUpstream(style, scenes, duration, aspect, sourceHtml);
  if (sourceGroup === 'stickman-director') {
    const codeId = sourceId.toUpperCase();
    if (codeId.startsWith('A')) throw new Error('Model Engine styles require an external video model; this route is local Code Engine only.');
    if (codeId === 'B4' || codeId === 'B8') {
      if (!sourceProjectJson) throw new Error(codeId + ' requires a native project with actual story artwork.');
      return renderStickmanArtworkEngine(style,scenes,duration,aspect,JSON.parse(sourceProjectJson) as Record<string, unknown>,codeId);
    }
    if (codeId === 'B6') {
      if (!sourceProjectJson) throw new Error('B6 requires an authored Studio 62 project JSON.');
      return renderStickmanStudioEngine(style, scenes, duration, aspect, JSON.parse(sourceProjectJson) as Record<string, unknown>);
    }
    if (codeId === 'B5') {
      if (!sourceProjectJson) throw new Error('B5 requires an authored character project JSON.');
      return renderStickmanCharacterEngine(style, scenes, duration, aspect, JSON.parse(sourceProjectJson) as Record<string, unknown>);
    }
    if (codeId === 'B10') {
      const story = sourceProjectJson ? JSON.parse(sourceProjectJson) : storyFromScenes(scenes);
      if (story?.program !== undefined) {
        if (story.style !== "B10") throw new Error("Expected a B10 program");
        const { compileB10 } = await import("./b10-program.ts");
        const project = await compileB10(story.program, scenes, storyFromScenes(scenes));
        return renderStickmanStoryEngine(style, scenes, duration, aspect, project);
      }
      return renderStickmanStoryEngine(style, scenes, duration, aspect, story);
    }
    if (codeId === 'B9') {
      if (!sourceProjectJson) throw new Error('B9 requires an authored sketch project JSON.');
      return renderStickmanSketchEngine(style, scenes, duration, aspect, JSON.parse(sourceProjectJson) as Record<string, unknown>);
    }
    if (codeId === 'B7') {
      if (!sourceProjectJson) throw new Error('B7 requires an authored pixel project JSON.');
      return renderStickmanPixelEngine(style, scenes, duration, aspect, JSON.parse(sourceProjectJson) as Record<string, unknown>);
    }
    if (!['B1', 'B2', 'B3'].includes(codeId)) throw new Error(codeId === 'B4' ? 'B4 requires generated story artwork checked against the upstream visual lock, and that artwork route is not connected here.' : 'Selected Stickman style has a separate upstream project workflow not wired into this renderer. No generic SVG fallback is allowed.');
    if (!sourceProjectJson) throw new Error('Stickman requires a complete customer-authored native project JSON.');
    return renderStickmanCodeEngine(style, scenes, duration, aspect, JSON.parse(sourceProjectJson) as Record<string, unknown>);
  }
  const work = await mkdtemp(join(tmpdir(), 'occ-' + sourceGroup + '-adapter-'));
  try {
    const parts: string[] = [];
    for (const [index, scene] of scenes.entries()) {
      const svg = join(work, 'scene-' + index + '.svg');
      const png = join(work, 'scene-' + index + '.png');
      const mp4 = join(work, 'scene-' + index + '.mp4');
      await writeFile(svg, styledSceneSvg(scene), 'utf8');
      await run(ffmpegBin(), ['-nostdin', '-v', 'error', '-y', '-f', 'image2', '-vcodec', 'librsvg', '-i', svg, '-frames:v', '1', png], work);
      const motion = index % 2 === 0
        ? "zoompan=z='min(1.035,1+on*0.00045)':x='(iw-iw/zoom)/2+on*0.05':y='(ih-ih/zoom)/2':d=1:s=1280x720:fps=30,format=yuv420p"
        : "zoompan=z='min(1.035,1+on*0.00045)':x='(iw-iw/zoom)/2-on*0.05':y='(ih-ih/zoom)/2':d=1:s=1280x720:fps=30,format=yuv420p";
      await run(ffmpegBin(), ['-nostdin', '-v', 'error', '-y', '-loop', '1', '-framerate', '30', '-i', png, '-t', String(scene.seconds), '-vf', motion, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', mp4], work);
      parts.push("file '" + mp4 + "'");
    }
    const list = join(work, 'parts.txt');
    const output = join(work, 'source.mp4');
    await writeFile(list, parts.join('\n') + '\n', 'utf8');
    await run(ffmpegBin(), ['-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', output], work);
    const details = style.sourceDetails ?? {};
    const sourceId = String(details.sourceStyleId ?? details.slug ?? style.id);
    const prefix = sourceGroup === 'doorless-explainer'
      ? 'explainer-adapter'
      : sourceGroup === 'stickman-director'
        ? 'stickman-adapter'
        : 'content-' + sourceGroup;
    const rendered = await publishSourceSceneVideo(output, scenes, duration, work, prefix);
    const sourceRenderer = sourceGroup === 'doorless-explainer'
      ? 'ExplainerVideo/SceneAdapter/' + sourceId
      : sourceGroup === 'stickman-director'
        ? 'StickmanVideoDirector/SceneAdapter/' + sourceId
        : 'ContentDriven/' + sourceGroup + '/' + sourceId;
    return {
      ...rendered,
      sourceRenderer,
      sceneModel: 'shared-scene-json-v1',
      styleAdapter: sourceGroup + '/' + sourceId,
    };
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

export async function renderContentDrivenStyledScenes(styleId: string, sourceGroup: string, input: unknown, duration: number) {
  const style = selected(styleId);
  if ((style.sourceGroup ?? 'lemo-opuscar') !== sourceGroup) throw new Error('Nhóm engine không khớp phong cách đã chọn.');
  const request = Array.isArray(input) ? { scenes: input as Scene[], aspect: '16:9' as const } : (input as ExplainerRenderRequest);
  const scenes = request.scenes;
  const aspect = request.aspect === '9:16' ? '9:16' : '16:9';
  const rendered = await renderContentDrivenAdapter(style, sourceGroup, scenes, duration, aspect, request.sourceHtml, request.sourceProjectJson);
  return {
    ...rendered,
    renderer: rendered.sourceRenderer,
    renderMode: request.renderMode === 'author' ? 'author' : 'content',
  };
}

export async function renderNativeStyledScenes(styleId: string, sourceGroup: string, input: unknown, duration: number) {
  const style=selected(styleId);
  if ((style.sourceGroup??'lemo-opuscar')!==sourceGroup) throw new Error('Nhóm engine không khớp phong cách đã chọn.');
  const scenes=input as Scene[];
  if (sourceGroup==='lemo-opuscar') return { ...await renderLemoOpuscar(style,scenes,duration), renderer:'Lemo-Opuscar' };
  if (sourceGroup==='art-motion') return { ...await renderArtMotion(style,scenes,duration), renderer:'Art Motion' };
  if (sourceGroup==='open-video-harness') return { ...await renderOpenVideoHarness(style,scenes,duration), renderer:'OpenVideoHarness' };
  if (sourceGroup==='animation-styles') return { ...await renderAnimationStyles(style,scenes,duration), renderer:'Animation Styles' };
  if (sourceGroup==='motion-pack') return { ...await renderMotionPack(style,scenes,duration), renderer:'Motion Pack' };
  if (sourceGroup==='doorless-explainer') return { ...await renderContentDrivenAdapter(style,sourceGroup,scenes,duration), renderer:'Doorless Explainer scene adapter' };
  if (sourceGroup==='stickman-director') throw new Error('Use author mode with a native Stickman project JSON.');
  throw new Error('No source renderer is registered for this style group.');
}
