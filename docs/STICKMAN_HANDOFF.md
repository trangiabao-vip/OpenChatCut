# Stickman integration handoff

## Source and branch

Work on codex/stickman-style-native-project-20261230, PR #4. The upstream
Stickman source is pinned at 3503241e51c3eeb2566a22f6adb92796934ca7d8.

## Implemented

- B1–B3 use authored native project JSON and the pinned Code Engine.
- B5 uses upstream artwork primitives with an original geometric presenter
  and authored visual event keyframes. Complex likeness and full upstream
  gesture/voice review remain separate.
- B6 uses the actual Studio 62 C++/WebGPU renderer. VPS llvmpipe Vulkan
  successfully rendered a 1080p sample on CPU. Run
  scripts/setup-stickman-b6.sh on the target after installing the pinned
  source submodule. B6_PYTHON can override the Python interpreter.
- B7 uses upstream pixel primitives, B9 uses the upstream sketch kit and
  B10 uses extracted upstream gait/IK and caption functions. Each has its
  own authored scene format and source archive. B10 backgrounds and poses
  are limited local implementations.
- B4/B8 accept native project data and actual uploaded story files, and
  dispatch to their respective upstream workflows. Preview is a candidate.
  Full rendering requires the upstream genuine approval/review records.
- The source ZIP is attached to the generated project for follow-up edits.
  The Bao timeline contains flattened video clips. Rebuild the native source
  to change baked text, voice or animation.

## Remaining acceptance work

- B4/B8 need new story artwork, original provenance and real approvals.
  No suitable image-generation tool was available in this session. The
  native artwork bridge has not been verified with an approved full project.
- A1–A10 use the upstream Model Engine workflow. A configured provider,
  selected model, reference inputs where required and authorized spending
  are necessary for actual generated clips. The skill retains the existing
  run_code / submit_video / track_progress handoff. No paid generation was
  authorized or performed.
- B1–B3 and B5–B7/B9–B10 have engineering render tests. They do not prove
  full visual parity, source-level artistic acceptance or complete sound
  design. In particular B5/B7/B9/B10 are limited native-primitive adapters.
- Verify the exact PR preview through the shared VPS Playwright runner when
  the preview is available, including editing and re-rendering a source
  project. Production deployment requires Bao's explicit approval.

## Verification

Run npx tsc --noEmit --pretty false, npm run verify:server-tool-catalog,
and the stickman-b5/b6/b7/b9/b10-render.verify.ts tests with npx tsx.
Run the existing Stickman route, source archive, skill loading and tool
handoff tests. Inspect actual videos for motion, framing, captions and
sound. Check git diff --check. The B6 CPU render may take longer than
ordinary previews.
