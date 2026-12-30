# Bao Studio Video Style Handoff

Updated: 2026-12-30

## Active work — OpenChatCut draft PR #8

Read [VIDEO_CODING_AGENT.md](../VIDEO_CODING_AGENT.md) first. Worktree
/root/workspace/.worktrees/bao-video-coding-agent, branch codex/video-coding-agent.
The B10 pilot uses a fresh QuickJS WASM context per program inside the server
process (8 MiB VM allocation limit, 100 ms interrupt deadline). This is a
prototype. Move it to a separate resource-limited worker before public rollout.
The existing renderer validates native shots. Explicit JSON still works.

Run node --import tsx server/plugins/b10-program.verify.ts and
node --import tsx server/plugins/stickman-b10-scenes.verify.ts from this tree.
CPU checks passed for a 4s landscape Vietnamese invitation edited from 18 to
19 using the archived program. Sampled grayscale mean differences at 1s and
3s were 0 and 0.878. Both files had audio. Existing scene tests passed both
aspects. The program test retains files under public/media/uploads in this
private worktree. No production deployment. Live Edit showed empty Media của tôi.

Next implement owner-scoped revision storage and retrieval by the chat tool,
then test the author route through chat on the exact preview, reopen and play
both versions. Check speech and verify vertical program rendering. Keep the
prior UI fixes and renderer coverage below distinct from this pilot.

## Current objective

Make Bao Studio's Edit tab accept customer content, build a new scene with the selected video style, render an MP4, and show the result in My Media. Every completion claim must be checked on the public UI with the shared Playwright CLI runner on baobao-vps.

## Status matrix

| Area | Status | Evidence / remaining work |
| --- | --- | --- |
| Existing 226 styles and the added Explainer/Stickman catalog | Implemented in work branches | Catalog and preview assets exist in the style-library changes. Full production catalog still needs a preview check. |
| Style picker with name, description, and preview | Partial | Live UI can show a selected style, but the complete catalog has not been rechecked after the latest branch. |
| Free chat input | Implemented | Chat textbox is visible in the live Edit tab. |
| Shared storyboard / Scene JSON / style adapter flow | Partial | Code paths exist, but end-to-end verification is not complete for every group. |
| Content-driven rendering | Partial | Some native renderer paths create new scenes; this is not proof that all 133 Explainer styles use their authored upstream renderer. |
| Upstream build-film, TTS, Foley/SFX, captions, and readcheck | Incomplete | Must be wired and verified on a customer-content render. |
| 16:9 and 9:16 output | Incomplete | Must be rendered and checked for representative styles. |
| Chat edits after a render | Unverified | Need render, send an edit instruction, rerender, and compare the changed scene/output. |
| Media/auth bridge | Failing on live | Playwright CLI reproduced GET .../api/bao-edit/media/uploads/<id>.bin => 401; My Media stayed empty and upload showed Nhập media thất bại; hãy thử lại. |
| Media auth fix | Prepared, not live | PR #6 and 1trusd PR #42 use authorization headers. Original draft 8f8d69b8 was superseded. |
| Production deployment | Not done for this fix | Do not claim live until the exact preview/commit is checked and production is approved and verified. |

## Verified live failure

Target: https://ai.baobaooo.com/#tab=edit

Run on the shared VPS Playwright CLI:

- My Media was empty.
- Upload interaction displayed Nhập media thất bại; hãy thử lại.
- Requests to https://taovideoai-api.bao-trangia012.workers.dev/api/bao-edit/media/uploads/... returned 401.
- Fetch/XHR API calls had a bearer token, but media element requests (video, audio, img, source) did not.

## Latest verified work

- OpenChatCut PR #6 on codex/bao-media-auth-fix-pr4, implementation 801ed8e6. Earlier token query patch superseded. Never ship 8f8d69b8 alone. TypeScript and embed build passed at 40e8642a after linking the missing onnxruntime-web dependency in the VPS worktree. Final scene changes tested with tsx server/plugins/stickman-b10-scenes.verify.ts.
- Catalog groups are 99 Lemo, 35 Art Motion, 43 Harness, 39 Animation, 10 Motion Pack, 20 Stickman, 133 Explainer. Stickman A1-A10 require external models. CPU only per Bao, no paid provider authorization.
- Two CPU B10 renders in output/bao42 on this VPS worktree. Each is 20s H.264/AAC, 960x540 or 540x960, plus editable archive. Four Vietnamese captions checked visually. Direct renderer input, not chat. Separate scene test checked common JSON in both ratios and archived pose/caption.
- Shell PR https://github.com/trangiabao-vip/1trusd/pull/42 at 180324bdd3401f4b1dc88605d890c72fff18f716 uses the pinned archive with the media fix only. Its installer previously assumed any MutationObserver authenticated media. Upload fallback XHR went to Firebase. CLI on resolved preview confirmed Worker upload, reload and hover playback of 20s portrait at 0.508s, landscape at 0.618s, readyState 4. Early 2s sample needed relinking and played at 0.569s. Runner scripts in /opt/hermes-playwright/bao42-*.js. Always resolve preview anew before running. My Media is project-specific. Preview used Example project, not the laptop project.
- No approval or production deploy. Review PR #42 with Bao first. Blob playback downloads whole files. Validate large files and immediate reload during pending upload. Recheck production only after explicit approval. PR #42 does not release PR #6 server features.
- Next integrate a reviewed editor and server preview for #6. Verify chat create, timeline, reopen, edit caption and narration, rerender, compare changed scene. Verify cross-device persistence. Continue native rendering, audio, readcheck and 379 x 2 coverage. Distinguish blocked model cases from passes. Never execute arbitrary user HTML in a logged-in browser. Keep CPU-only rendering and avoid a second browser.
