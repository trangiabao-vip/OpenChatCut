import type { AgentToolSchema } from '../../tool-schema';

export const RUN_CODE_TOOL_SCHEMAS: AgentToolSchema[] = [
  {
    name: 'run_code',
    description:
      'Run a shell command in an isolated Linux sandbox (e2b) — use for skill-shipped scripts, ffmpeg/ffprobe media probing/transcoding, or node/python. Optionally write input files (files[]), read text outputs (outputs[]), import a verified MP4 (mediaOutputs[]), and persist a project ZIP (artifactOutputs[]). The sandbox cannot touch the editor timeline; apply any result with the editor tools. Call this when a loaded skill instructs you to run a script or command. '
      + 'Do not use for flex crop, keep-only-region jobs, or measuring clip edges (use edit_item transform.crop). The user does not need to forbid this tool in the prompt. If sandbox is not in configured capabilities, do not call this tool.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        command: { type: 'string', description: 'Shell command to run, e.g. "ffmpeg -version" or "node process-media.mjs in.mp4".' },
        files: {
          type: 'array',
          description: 'Input files to write into the sandbox before running. Each item gives a target path plus either inline content OR a url to fetch: a local media-pool/asset url like "/media/uploads/x.mp4" (served from the app) or a public "https://…" url. Use this to bring real media in for ffprobe/ffmpeg. (A public URL can also be probed directly by passing it to ffprobe without files.)',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              path: { type: 'string' },
              content: { type: 'string' },
              url: { type: 'string' },
            },
            required: ['path'],
          },
        },
        outputs: { type: 'array', description: 'Small text paths to read back after running.', items: { type: 'string' } },
        mediaOutputs: { type: 'array', maxItems: 1, description: 'One MP4 path to import into Bao Studio Media after a successful command. The server verifies the MP4 container and probes duration and dimensions, then returns a /media/uploads URL. Use this instead of reading video bytes into chat.', items: { type: 'string' } },
        artifactOutputs: { type: 'array', maxItems: 1, description: 'One ZIP project archive path to persist in Bao Studio uploads after a successful command. Keep generated scene code, timing files, assets and the exact upstream commit inside so a later edit can reopen the project in a new sandbox.', items: { type: 'string' } },
        timeoutMs: { type: 'number', minimum: 1000, maximum: 3600000, description: 'Maximum sandbox and command runtime in milliseconds. E2B plans cap one run at one hour or less. Increase it for repo install and CPU rendering when needed.' },
      },
      required: ['command'],
    },
  },
];

export const RUN_CODE_TOOL_NAMES = new Set(RUN_CODE_TOOL_SCHEMAS.map((t) => t.name));
