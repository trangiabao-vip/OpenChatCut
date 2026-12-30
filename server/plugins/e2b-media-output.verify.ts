import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegBin } from '../media-binaries.ts';
import { publishE2bMp4Output, publishE2bProjectOutput } from './e2b.ts';

const temp = await mkdtemp(join(tmpdir(), 'e2b-media-output-verify-'));
try {
  const source = join(temp, 'source.mp4');
  execFileSync(ffmpegBin(), [
    '-nostdin', '-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=navy:s=96x64:r=10:d=0.5',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5',
    '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
    '-movflags', '+faststart', source,
  ], { stdio: 'ignore' });
  const bytes = await readFile(source);
  const result = await publishE2bMp4Output('output/film.mp4', bytes, temp);
  assert.equal(result.width, 96);
  assert.equal(result.height, 64);
  assert.equal(result.audio, true);
  assert.equal(result.videoCodec, 'h264');
  assert.ok(result.durationSeconds > 0);
  assert.ok(result.url.startsWith('/media/uploads/agent-render-'));
  await assert.rejects(
    publishE2bMp4Output('../escape.mp4', bytes, temp),
    /invalid output path/,
  );
  await assert.rejects(
    publishE2bMp4Output('fake.mp4', Buffer.from('not an mp4'), temp),
    /must be an MP4 file/,
  );
  const zipPath = join(temp, 'fixture.zip');
  execFileSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1], \"w\"); z.writestr(\"scene.json\", \"{}\"); z.close()', zipPath]);
  const zip = await readFile(zipPath);
  const project = await publishE2bProjectOutput('project.zip', zip, temp);
  assert.equal(project.kind, 'project-archive');
  assert.ok(project.url.endsWith('.zip'));
  await assert.rejects(
    publishE2bProjectOutput('fake.zip', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]), temp),
    /valid ZIP archive/,
  );
  await assert.rejects(
    publishE2bProjectOutput('../escape.zip', zip, temp),
    /invalid output path/,
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}
console.log('E2B MP4 output checks passed');
