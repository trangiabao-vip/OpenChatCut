// Server-side proxy to an e2b cloud sandbox. Holds E2B_API_KEY (never shipped to the
// browser) and exposes POST /e2b/run: write optional input files, run one shell command,
// read optional output files, return stdout/stderr/exitCode. This is our own sandbox for
// running skill-shipped scripts (ffmpeg / node / python) — the portable stand-in for the
// native Agent Skills code-execution container, which our relay can't reach. The sandbox
// cannot touch the editor; results come back and the agent applies them via local tools.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { Sandbox } from '@e2b/code-interpreter';

import { isSafeUploadName, resolveUploadFile, uploadDir } from '../media-dir.ts';
import { PRODUCT_ASSETS_DIR, resolveProductAsset } from '../product-assets.ts';
import { safePublicFetch } from '../safe-public-fetch.ts';
import { ffprobeBin } from '../media-binaries.ts';


const MAX_FETCH = 200_000_000; // cap bytes pulled into the sandbox
const MAX_MEDIA_OUTPUT = 200_000_000;
let alphaSeq = 0; // filename disambiguator for transcoded outputs

// Resolve a file's bytes to write into the sandbox: inline `content`, a local
// product asset (`/fonts/...` under assets/), a user upload (`/media/uploads/...`),
// or a public http(s) URL. Path-traversal guarded.
export async function resolveE2bFileBytes(file: E2bFile): Promise<string | ArrayBuffer> {
  if (file.content !== undefined) return file.content;
  const url = file.url;
  if (!url) throw new Error(`file ${file.path} needs content or url`);
  if (url.startsWith('/')) {
    const clean = url.replace(/^\/+/, '');
    // User uploads (may live outside public/ via MEDIA_DIR)
    if (clean.startsWith('media/uploads/')) {
      const name = clean.slice('media/uploads/'.length);
      if (!isSafeUploadName(name)) throw new Error(`illegal local path ${url}`);
      const hit = resolveUploadFile(name);
      if (!hit) throw new Error(`local media not found: ${name}`);
      const data = await readFile(hit);
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    }
    // Product-bundled static files under assets/ (same URL as when they lived in public/)
    const product = resolveProductAsset('/' + clean);
    if (product) {
      const data = await readFile(product);
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    }
    throw new Error(`local path not found: ${url} (looked in uploads + ${PRODUCT_ASSETS_DIR})`);
  }
  if (!/^https?:\/\//.test(url)) throw new Error(`unsupported url ${url}`);
  const response = await safePublicFetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`fetch ${url} failed (${response.status})`);
  const buf = await response.arrayBuffer();
  if (buf.byteLength > MAX_FETCH) throw new Error(`fetched file too large (${buf.byteLength} bytes)`);
  return buf;
}

interface E2bOptions {
  apiKey: string;
  /** e2b template id/name; omit → SDK default (code-interpreter, no ffmpeg). Set to a
   *  custom template (e.g. one with ffmpeg baked in) via E2B_TEMPLATE in .env.local. */
  template?: string;
}

interface E2bFile {
  path: string;
  content?: string; // inline text content
  url?: string; // OR fetch bytes: /media/... (local public dir) or http(s)://
}

interface E2bRequest {
  command: string;
  files?: E2bFile[];
  outputs?: string[];
  mediaOutputs?: string[];
  artifactOutputs?: string[];
  timeoutMs?: number;
}

const MAX_BODY = 25_000_000; // allow small media files written into the sandbox
// E2B allows one hour on Hobby and longer on Pro; use the portable one-hour ceiling.
const MAX_TIMEOUT = 60 * 60_000;

function safeOutputPath(value: string): string {
  const path = value.trim();
  const segments = path.split('/');
  if (!path || path.startsWith('/') || path.includes('\\') || path.length > 240
    || segments.some((part) => !part || part === '.' || part === '..' || !/^[A-Za-z0-9_.-]+$/.test(part))) {
    throw new Error('invalid output path: ' + value);
  }
  return path;
}

function safeMediaOutputPath(value: string): string {
  const path = safeOutputPath(value);
  if (posix.extname(path).toLowerCase() !== '.mp4') throw new Error('media output must use an MP4 filename');
  return path;
}

function safeProjectOutputPath(value: string): string {
  const path = safeOutputPath(value);
  if (posix.extname(path).toLowerCase() !== '.zip') throw new Error('project archive must use a ZIP filename');
  return path;
}

async function probeMp4(path: string): Promise<{ durationSeconds: number; width: number; height: number; videoCodec: string; audio: boolean }> {
  return new Promise((resolve, reject) => execFile(ffprobeBin(), [
    '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height', '-of', 'json', path,
  ], { timeout: 30_000, maxBuffer: 1_000_000 }, (error, stdout) => {
    try {
      const parsed = JSON.parse(String(stdout)) as {
        format?: { duration?: string };
        streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number }>;
      };
      const video = parsed.streams?.find((stream) => stream.codec_type === 'video');
      const durationSeconds = Number(parsed.format?.duration);
      if (error || !video || !Number.isFinite(durationSeconds) || durationSeconds <= 0
        || durationSeconds > 3_600 || !Number.isInteger(video.width) || !Number.isInteger(video.height)) {
        reject(error ?? new Error('Rendered media must contain a valid video stream and duration.'));
        return;
      }
      resolve({
        durationSeconds,
        width: Number(video.width),
        height: Number(video.height),
        videoCodec: String(video.codec_name ?? 'unknown'),
        audio: Boolean(parsed.streams?.some((stream) => stream.codec_type === 'audio')),
      });
    } catch (cause) {
      reject(cause);
    }
  }));
}

async function validateProjectZip(path: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    execFile('unzip', ['-tqq', path], { timeout: 30_000, maxBuffer: 1_000_000 }, (error) => {
      if (error) reject(new Error('Project output is not a valid ZIP archive.'));
      else resolve();
    });
  });
}

export async function publishE2bProjectOutput(
  sourcePath: string,
  bytes: Uint8Array | ArrayBuffer,
  directory = uploadDir(),
): Promise<{ url: string; sizeBytes: number; kind: 'project-archive' }> {
  const safePath = safeProjectOutputPath(sourcePath);
  const data = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
  if (!safePath.toLowerCase().endsWith('.zip') || data.byteLength < 4 || data.byteLength > MAX_MEDIA_OUTPUT
    || data[0] !== 0x50 || data[1] !== 0x4b || ![0x03, 0x05, 0x07].includes(data[2]!)) {
    throw new Error('Project output must be a ZIP archive under 200 MB.');
  }
  await mkdir(directory, { recursive: true });
  const name = 'agent-project-' + randomUUID() + '.zip';
  const target = join(directory, name);
  await writeFile(target, data, { flag: 'wx' });
  try {
    await validateProjectZip(target);
  } catch (error) {
    await rm(target, { force: true }).catch(() => {});
    throw error;
  }
  return { url: '/media/uploads/' + name, sizeBytes: data.byteLength, kind: 'project-archive' };
}

export async function publishE2bMp4Output(
  sourcePath: string,
  bytes: Uint8Array | ArrayBuffer,
  directory = uploadDir(),
): Promise<{ url: string; sizeBytes: number; durationSeconds: number; width: number; height: number; videoCodec: string; audio: boolean }> {
  const safePath = safeMediaOutputPath(sourcePath);
  const data = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
  if (data.byteLength < 16 || data.byteLength > MAX_MEDIA_OUTPUT || data.toString('ascii', 4, 8) !== 'ftyp') {
    throw new Error('Rendered media output must be an MP4 file under 200 MB.');
  }
  const dir = directory;
  await mkdir(dir, { recursive: true });
  const name = 'agent-render-' + randomUUID() + '.mp4';
  const target = join(dir, name);
  await writeFile(target, data, { flag: 'wx' });
  try {
    const media = await probeMp4(target);
    return { url: '/media/uploads/' + name, sizeBytes: data.byteLength, ...media };
  } catch (error) {
    await rm(target, { force: true }).catch(() => {});
    throw new Error('Could not import ' + safePath + ': ' + (error instanceof Error ? error.message : String(error)));
  }
}

async function readJson(req: IncomingMessage): Promise<E2bRequest> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += bytes.length;
    if (total > MAX_BODY) throw new Error('request body too large');
    chunks.push(bytes);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as E2bRequest;
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

// e2b throws CommandExitError on a non-zero exit — that's a normal result (the command
// ran and failed), so pull stdout/stderr/exitCode off it rather than treating it as an
// infra error. Re-throw anything without an exitCode (connection/sandbox failure).
function asCommandResult(error: unknown): { stdout: string; stderr: string; exitCode: number } {
  const e = error as { stdout?: string; stderr?: string; exitCode?: number };
  if (typeof e.exitCode === 'number') return { stdout: e.stdout ?? '', stderr: e.stderr ?? '', exitCode: e.exitCode };
  throw error;
}

function createSandbox(options: E2bOptions, timeoutMs: number): Promise<Sandbox> {
  const createOpts = { apiKey: options.apiKey, timeoutMs: Math.min(timeoutMs, MAX_TIMEOUT) };
  return options.template ? Sandbox.create(options.template, createOpts) : Sandbox.create(createOpts);
}

// Body of POST /e2b/transcode-alpha: { source } is a /media/... path or public URL.
interface TranscodeRequest { source?: string; timeoutMs?: number }

export function e2bPlugin(options: E2bOptions): Plugin {
  return {
    name: 'openchatcut-e2b',
    configureServer(server) {
      server.middlewares.use('/e2b/run', async (req, res) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'method not allowed — use POST' }); return; }
        let sandbox: Sandbox | undefined;
        try {
          if (!options.apiKey) throw new Error('e2b sandbox is not configured. Set E2B_API_KEY in .env.local.');
          const input = await readJson(req);
          const command = String(input.command ?? '').trim();
          if (!command) throw new Error('command is required');
          const timeoutMs = Number.isFinite(input.timeoutMs)
            ? Math.max(1_000, Math.min(MAX_TIMEOUT, Math.floor(input.timeoutMs!)))
            : 120_000;
          const mediaOutputs = input.mediaOutputs ?? [];
          const artifactOutputs = input.artifactOutputs ?? [];
          if (!Array.isArray(mediaOutputs) || mediaOutputs.length > 1) throw new Error('request at most one MP4 media output per run');
          if (!Array.isArray(artifactOutputs) || artifactOutputs.length > 1) throw new Error('request at most one project archive per run');
          const safeOutputs = mediaOutputs.map((path) => safeMediaOutputPath(String(path)));
          const safeArtifacts = artifactOutputs.map((path) => safeProjectOutputPath(String(path)));

          sandbox = await createSandbox(options, timeoutMs);
          for (const file of input.files ?? []) {
            await sandbox.files.write(file.path, await resolveE2bFileBytes(file));
          }

          let result: { stdout: string; stderr: string; exitCode: number };
          try {
            const r = await sandbox.commands.run(command, { timeoutMs });
            result = { stdout: r.stdout, stderr: r.stderr, exitCode: r.exitCode ?? 0 };
          } catch (error) {
            result = asCommandResult(error);
          }

          const outputs: Record<string, string> = {};
          for (const path of input.outputs ?? []) {
            try { outputs[path] = await sandbox.files.read(path); } catch { outputs[path] = ''; }
          }

          const importedMedia: Array<Record<string, unknown>> = [];
          const importedArtifacts: Array<Record<string, unknown>> = [];
          if (result.exitCode === 0) {
            for (const path of safeOutputs) {
              const bytes = await sandbox.files.read(path, { format: 'bytes' });
              importedMedia.push({ sourcePath: path, ...(await publishE2bMp4Output(path, bytes)) });
            }
            for (const path of safeArtifacts) {
              const bytes = await sandbox.files.read(path, { format: 'bytes' });
              importedArtifacts.push({ sourcePath: path, ...(await publishE2bProjectOutput(path, bytes)) });
            }
          }
          sendJson(res, 200, { ...result, outputs, mediaOutputs: importedMedia, artifactOutputs: importedArtifacts });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          server.config.logger.error(`[e2b] ${message}`);
          sendJson(res, 400, { error: message });
        } finally {
          if (sandbox) { try { await sandbox.kill(); } catch { /* sandbox already gone */ } }
        }
      });

      // POST /e2b/transcode-alpha { source } — transcode a rendered clip (a transparent
      // ProRes .mov under /media, or a public URL) to a VP9 alpha WebM using the sandbox's
      // ffmpeg (this env's local ffmpeg can't encode alpha webm — see clipExport.ts). The
      // webm is read back as BYTES (binary-safe) and written to media/uploads; returns its
      // path. This is the "bake to video = bake to an alpha webm" step that local ffmpeg can't do.
      server.middlewares.use('/e2b/transcode-alpha', async (req, res) => {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'method not allowed — use POST' }); return; }
        let sandbox: Sandbox | undefined;
        try {
          if (!options.apiKey) throw new Error('e2b sandbox is not configured. Set E2B_API_KEY in .env.local.');
          const input = (await readJson(req)) as unknown as TranscodeRequest;
          const source = String(input.source ?? '').trim();
          if (!source) throw new Error('source is required');
          const bytes = await resolveE2bFileBytes({ path: 'in.media', url: source });
          if (typeof bytes === 'string') throw new Error('source must be a media file (path or url), not inline text');

          sandbox = await createSandbox(options, input.timeoutMs ?? 240_000);
          await sandbox.files.write('in.media', bytes);
          // -auto-alt-ref 0 is required for VP9 alpha (alt-ref frames drop the alpha plane);
          // -metadata alpha_mode=1 tags the WebM so players read the separate alpha stream
          // (VP9 alpha rides a side stream — the main pix_fmt stays yuv420p, which is normal).
          const cmd = 'ffmpeg -y -i in.media -an -c:v libvpx-vp9 -pix_fmt yuva420p -metadata:s:v:0 alpha_mode=1 -auto-alt-ref 0 -b:v 3M -deadline good -cpu-used 4 -row-mt 1 out.webm';
          try {
            await sandbox.commands.run(cmd, { timeoutMs: Math.min(input.timeoutMs ?? 240_000, MAX_TIMEOUT) });
          } catch (error) {
            const r = asCommandResult(error); // non-zero exit → surface ffmpeg's stderr
            throw new Error(`ffmpeg vp9-alpha failed (exit ${r.exitCode}): ${r.stderr.slice(-400)}`);
          }
          const webm = await sandbox.files.read('out.webm', { format: 'bytes' });
          if (!webm || webm.byteLength === 0) throw new Error('transcode produced an empty file');

          const fname = `mgalpha_${Date.now().toString(36)}_${alphaSeq++}.webm`;
          const dir = uploadDir();
          await mkdir(dir, { recursive: true });
          await writeFile(join(dir, fname), Buffer.from(webm));
          sendJson(res, 200, { ok: true, path: `/media/uploads/${fname}`, bytes: webm.byteLength, transparent: true });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          server.config.logger.error(`[e2b transcode-alpha] ${message}`);
          sendJson(res, 400, { error: message });
        } finally {
          if (sandbox) { try { await sandbox.kill(); } catch { /* sandbox already gone */ } }
        }
      });
    },
  };
}
