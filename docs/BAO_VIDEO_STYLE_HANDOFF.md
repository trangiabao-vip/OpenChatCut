# Bao Studio Video Style Handoff

Updated: 2026-12-30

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
| Media auth fix | Prepared, not live | PR #6, commit 8f8d69b8, appends the tenant token to embedded media URLs and restores DOM patches on unmount. |
| Production deployment | Not done for this fix | Do not claim live until the exact preview/commit is checked and production is approved and verified. |

## Verified live failure

Target: https://ai.baobaooo.com/#tab=edit

Run on the shared VPS Playwright CLI:

- My Media was empty.
- Upload interaction displayed Nhập media thất bại; hãy thử lại.
- Requests to https://taovideoai-api.bao-trangia012.workers.dev/api/bao-edit/media/uploads/... returned 401.
- Fetch/XHR API calls had a bearer token, but media element requests (video, audio, img, source) did not.

## Current code change

PR: https://github.com/trangiabao-vip/OpenChatCut/pull/6

Branch: codex/bao-media-auth-fix-pr4

Commit: 8f8d69b8

Change: src/baoEmbed.tsx rewrites /media/... URLs to the Bao Worker with ?token=..., patches src setters and setAttribute, and restores the patches during unmount.

## Verification already run

- npm run verify:bao-edit passed on the separate bridge worktree.
- git diff --check passed for the embed fix.
- TypeScript/build checks still report unrelated baseline errors; do not call those checks fully green.
- npm run build:bao-embed currently stops at an unrelated missing onnxruntime-web WASM import in beatThis.worker.ts.
- No production deploy has been performed for PR #6.

## Next agent sequence

1. Read this file, AGENTS.md, and /root/.hermes/BAO_WORKSPACE_RULES.md.
2. Inspect PR #6 and its exact head SHA; keep unrelated untracked style-library assets untouched.
3. Build a clean preview from PR #6 using the repository runbook.
4. Verify that preview with the shared VPS Playwright context, including media upload/listing and the absence of the 401.
5. If preview passes, request/record Bao's production approval, deploy by the documented runbook, and verify https://ai.baobaooo.com/#tab=edit with Playwright CLI.
6. Only after media/auth is fixed, continue the style renderer work and verify one customer-content MP4 per renderer group before expanding coverage.

## Non-goals for the next step

Do not treat a successful build, HTTP 200, a catalog count, or a previously generated sample MP4 as proof that the live customer flow works. Do not deploy from temporary or historical checkouts.

