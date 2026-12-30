# Stickman integration handoff

## Branch and source

Work on codex/stickman-style-native-project-20261230. The starting point is
f0bca7d3, the Explainer parity work branch. The Stickman source pack is pinned
at 3503241e51c3eeb2566a22f6adb92796934ca7d8.

## Implemented

- B1–B3 accept authored native project JSON and use the pinned Code Engine.
- The bundled Stickman skill directs chat to the selected upstream workflow.
- Selected upstream reference texts and their MIT license are bundled with the
  skill. Each sandbox call starts fresh. Preserve the authored project ZIP
  between calls and reopen it through run_code files.
- The generated media asset stores stickmanSource with the source ZIP URL,
  style and storyboard. read_project exposes it for follow-up chat edits.
- The existing run_code bridge can return a probed MP4 and a validated project
  ZIP. The styled video handoff creates a separate Bao timeline referencing the
  MP4 and records the source ZIP link in the project description.
- The timeline contains clips from the rendered film. Editing baked text,
  animation or voice requires reopening the source ZIP and rendering again.

## Remaining work

- B4–B10 have distinct upstream workflows. The skill describes them, but
  automatic style-specific authoring and end-to-end renders have not been
  demonstrated. B4/B8 need suitable artwork and upstream review records.
  B5 needs character approval. A1–A10 need a configured external model and
  an explicit model choice.
- Verify an actual run_code invocation with the configured E2B environment,
  including dependencies, project ZIP and MP4 handoff. E2B may incur usage costs.
- Verify the chat flow in the matching Bao Studio preview, including a change
  to narration or text followed by a source rebuild. The local B1–B3 samples
  are engineering samples, not proof of parity for every style.
- The existing Explainer work is in the base history. Its batch renders and
  visual review remain separate from the Stickman checks.

## Verification

Run npx tsc --noEmit --pretty false, npx tsx
server/plugins/e2b-media-output.verify.ts, npx tsx
server/plugins/stickman-style-engine.verify.ts, npx tsx
src/agent/tools/styled-video-scenes.verify.ts, npx tsx
src/agent/skills/skill-loading.verify.ts, and npm run
verify:server-tool-catalog. Check git diff --check. For a Bao Studio preview,
resolve the URL from the matching PR and use the shared VPS Playwright runner.
