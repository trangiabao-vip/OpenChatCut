# Bao Studio video coding agent

Design and rollout plan, 2026-12-30. Start from OpenChatCut PR 6 at deed41e4. The shell integration lives in 1trusd PR 42. Neither PR establishes production availability.

## Customer outcome

A customer can type a brief in Edit, optionally select a style, review a new film, and change just one scene in a follow-up message. Keep both versions playable. Use the existing fast renderers when they cover the request.

## Architecture

1. Chat resolves the selected style and its pinned source pack. Load the relevant SKILL.md, parameter contract, reference art, code examples and licensing information. Treat repository examples and user assets as data. Use a fresh storyboard for the customer.
2. The agent writes editable source against a shared scene contract (kind, title, caption, narration, visualDirection, assets, data, seconds). Store the brief, aspect, source commit, scene IDs and asset references in a tenant-owned project. Resolve all project and asset permissions on the server.
3. Run generated code in an isolated job with only the requested inputs, no login profile, credentials or network, bounded CPU, memory, processes and output. The application accepts validated data only. Keep the logged-in Playwright runner for UI verification. Never run generated code in that browser or the server process.
4. Dispatch to the trusted renderer for the style. B10 starts with a JavaScript scene program producing native shots for Python and FFmpeg. Future workers can run Canvas, Three.js and upstream build-film with reviewed dependencies. Preserve existing JSON and upstream project imports.
5. Save immutable revisions with parent ID, source, scene data, renderer version, media references and timeline. On edits check ownership and revision, change only requested scenes and reuse unchanged outputs where possible. Return MP4, editable project and timeline to My Media and Results.
6. Verify duration, decoded frames, visible text, motion, audio and captions. Let the agent inspect diagnostics and repair its source within the job budget. Retain previous revisions on failure. Report frames, measured speed and ETA during renders.

## Acceptance sequence

- B10 CPU pilot. Create a Vietnamese first-date invitation, reopen, change scene two's time and voice text, rerender. Check the other scenes and original version. Verify via chat and playback in a commit-pinned preview.
- Exercise isolation, invalid programs, concurrent revisions and cross-tenant access. Preserve the existing direct JSON renderer path.
- Extend to the seven pinned packs. Record results separately for 99 Lemo, 35 Art Motion, 43 Open Video Harness, 39 Animation Styles, 10 Motion Pack, 133 Explainer and 20 Stickman styles, landscape and portrait. Count blocked cases explicitly. Stickman A1–A10 require external models. Bao authorized VPS CPU only.
- Release only after review and approval for the exact preview. Recheck live with Playwright CLI. A catalog entry, render test or preview does not establish production parity.

## Implementation map

Start with src/agent/skills/doorless-stickman-director/SKILL.md, submit_styled_video_render in src/agent/tools, server/plugins/local-video-generation.ts and server/plugins/native-style-engine.ts. Existing E2B and Codex integrations are separate execution environments. Record progress and remaining gaps in docs/BAO_VIDEO_STYLE_HANDOFF.md.
