import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.OPENCHATCUT_DATA_DIR = await mkdtemp(join(tmpdir(), 'bao-revision-'));
process.env.OPENCHATCUT_FFMPEG = '/usr/bin/ffmpeg';
process.env.OPENCHATCUT_FFPROBE = '/usr/bin/ffprobe';
const {runWithTenant} = await import('../bao-tenant-context.ts');
const { uploadDir } = await import('../media-dir.ts');
const {localVideoGenerationPlugin} = await import('./local-video-generation.ts');
const {getRevision,saveRevision} = await import('./video-revisions.ts');
let handle!: RequestListener;
const configure = localVideoGenerationPlugin().configureServer as Function;
configure({config:{logger:console},middlewares:{use(path:string, callback:RequestListener){
  if (path === '/generate/video-local') handle = callback;
}}});
const owner = {userId:101,email:''};
const originalFetch = globalThis.fetch;
const server = createServer((req,res) => {
  const userId = Number(req.headers['test-owner']);
  if (userId) runWithTenant({userId,email:''},()=>handle(req,res));
  else handle(req,res);
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
try {
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = 'http://127.0.0.1:' + address.port + '/generate/video-local';
  async function call(id='', body?:unknown, tenant=101, status=200) {
    const res = await fetch(url+(id?'?revisionId='+encodeURIComponent(id):''), {
      headers:{'test-owner':String(tenant)},method:body?'POST':'GET',body:JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status,status,JSON.stringify(data).slice(0,300));
    return data;
  }
  const styleId='stickman-director-b10',sourceGroup='stickman-director';
  const scenes=['Cà phê nhé?', '18 giờ nhé?'].map(caption=>({styleId,sourceGroup,kind:'custom',title:caption,
    caption,visualDirection:'Cafe',narration:caption,language:'vi',seconds:2,illustration:'calendar'}));
  const sourceProjectJson=JSON.stringify({style:'B10',program:"return scenes.map((s,i)=>({pose:i?'point':'think'}))"});
  // Bridge browser-relative requests to this loopback test server and tenant files.
  const {execMgCodeTool} = await import('../../src/agent/tools/mg-code-tools.ts');
  const {loadProject,deleteProject} = await import('../../src/persist/projectStore.ts');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{setItem(){}}}});
  globalThis.fetch = async (input,init) => {
    const path = String(input);
    if (path.startsWith('/media/uploads/')) {
      const file = runWithTenant(owner,()=>join(uploadDir(),basename(path)));
      return new Response(new Uint8Array((await readFile(file)).subarray(0,16)),{
        status:206,headers:{'content-type':'video/mp4'}});
    }
    if (!path.startsWith('/generate/video-local')) return originalFetch(input,init);
    const headers = new Headers(init?.headers);
    headers.set('test-owner','101');
    return originalFetch(new URL(path,url),{...init,headers});
  };
  const pool: string[] = [];
  const context = { getProjectId:()=> 'test-project',commands:{addAsset:(asset:{src:string})=>pool.push(asset.src)} };
  const tool = async (name:string,args:Record<string,unknown>) => {
    const output = await execMgCodeTool(name,args,context as never) as Record<string,any>;
    assert.ok(!output.error,output.error);
    return output;
  };
  const first=await tool('submit_styled_video_render',{styleId,sourceGroup,scenes,sourceProjectJson,aspect:'16:9',durationSeconds:4});
  assert.ok(first.revisionId);
  const original=await tool('read_video_revision',{revisionId:first.revisionId});
  assert.equal(original.sourceProjectJson,sourceProjectJson);
  await call(first.revisionId,undefined,102,404);
  await call(first.revisionId,undefined,0,401);
  await call('../bad',undefined,101,404);
  const edit={styleId,sourceGroup,parentRevisionId:first.revisionId,scenes:[original.scenes[0],
    {...original.scenes[1],caption:'19 giờ nhé?',narration:'19 giờ nhé?'}]};
  await call('',edit,102,404);
  const next=await tool('submit_styled_video_render',{...edit,durationSeconds:4});
  assert.notEqual(first.projectId,next.projectId);
  assert.deepEqual(pool,[first.downloadUrl,next.downloadUrl]);
  assert.deepEqual((await call()).videos.map((v:{path:string})=>v.path),[next.downloadUrl,first.downloadUrl]);
  assert.deepEqual((await call('',undefined,102)).videos,[]);
  for (const result of [first,next]) {
    assert.equal(result.sceneClipCount,2,result.projectError);
    const saved = await loadProject(result.projectId);
    const source = saved?.assets[0]?.props?.stickmanSource as Record<string,unknown>;
    assert.equal(source.revisionId,result.revisionId);
    assert.equal(saved?.assets[0]?.src,result.downloadUrl);
    await deleteProject(result.projectId);
  }
  const updated=(await call(next.revisionId)).revision;
  assert.equal(updated.parentRevisionId,first.revisionId);
  assert.equal(updated.sourceProjectJson,sourceProjectJson);
  assert.equal(updated.timeline[1].start,2);
  assert.deepEqual(updated.scenes[0],original.scenes[0]);
  assert.equal(updated.scenes[1].caption,'19 giờ nhé?');
  assert.deepEqual((await call(first.revisionId)).revision,original);
  assert.notEqual(updated.url,original.url);
  await runWithTenant(owner,async()=>{
    for (const v of [original,updated]) assert.ok((await stat(join(uploadDir(),basename(v.url)))).size>1000);
    const parent=await getRevision(first.revisionId);
    assert.ok(parent);
    const ids=await Promise.all([1,2].map(()=>saveRevision(parent,parent,parent.revisionId)));
    assert.notEqual(ids[0],ids[1]);
  });
  console.log('PASS two renders, ownership, immutable versions, timeline and sibling edits',process.env.OPENCHATCUT_DATA_DIR);
} finally { globalThis.fetch=originalFetch; server.close(); }
