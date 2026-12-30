---
name: doorless-stickman-director
description: Create customer-content videos with the pinned Stickman Video Director repository and its exact style-specific workflows. Use for any selected A1-A10 or B1-B10 Stickman style.
---

# Stickman Video Director integration

This skill routes the selected style to its upstream workflow. It does not apply one shared SVG or one shared renderer to all styles.

## Pinned source and execution

Use the exact public repository commit recorded by the application source pack:

- Repository: https://github.com/doorlessai/stickman-video-director
- Commit: 3503241e51c3eeb2566a22f6adb92796934ca7d8
- Execute upstream scripts in the isolated run_code E2B sandbox. Never execute generated project code in the application server process.
- Bootstrap a shallow partial clone at that commit. Sparse-checkout only the selected style's references, scripts, workflow examples, and assets. Do not fetch the complete showcase archive when a selected style needs only a subset.
- Run commands with an explicit timeoutMs. The application supports up to 60 minutes per E2B run. The active E2B plan may impose a lower limit.
- For successful MP4 output, pass its sandbox path in mediaOutputs. The server imports it into /media/uploads, checks the MP4 container, and probes duration and frame dimensions.
- Pass one editable project archive in artifactOutputs. Include authored project code, scene data, assets, timing, audio provenance, and the pinned source commit. Never return a large video as text in outputs.

## Read the selected reference first

Use load_skill with name=doorless-stickman-director and file=references/<name>.
The bundled upstream text is available without a network request. The files
retain their original relative links, which refer to the pinned upstream
repository. Read references/b-style-installed-workflow.md and the one matching
the selected B style, then load any further relevant upstream files by their
paths. For A styles, load references/mode-execution-boundaries.md and the selected A reference. A1 uses a1-prompt-structure.md, A2 uses a1-a5-direction.md, A3 uses prehistoric-dark-comedy.md, A4 uses cozy-storytelling.md, A5 uses historical-cartoon.md, A6 uses amber-noir.md, A7 uses a7-prompt-contract.md, A8 uses a8-production-guide.md, A9 uses a9-voxel-sandbox.md, and A10 uses a10-paper-stop-motion.md.

## Sandbox persistence

Each run_code call starts a fresh sandbox. Save the authored project as a ZIP
with artifactOutputs before ending a call that must be resumed. On the next
call, pass files=[{path:'project.zip', url:the returned project URL}], extract
it, and continue from that project. Bootstrap the pinned source again when
needed. Keep the ZIP outside the extracted project to avoid recursive archives.
Use outputs only for small text. Do not assume files persist between calls.

## Workflow

1. Read the exact selected sourceStyleId, user brief, selected ratio, duration, language, and supplied assets. Preserve prior approvals and choices.
2. For B1-B3, B5-B7, B9 and B10, prefer submit_styled_video_render with the authored sourceProjectJson described below. For other routes, use run_code to clone the pinned commit and read the shared workflow plus the exact selected style reference. Follow the style-specific workflow command or instructions from the upstream Skill. Do not assume every style uses autopilot.mjs.
3. Write a new project for the customer's story. Use the selected style's native project format, artwork rules, staging, captions, audio, and QA. Never reuse a showcase film as the scene background or copy its story choreography.
4. Respect the upstream approval gates. A generated asset, sample, or passing technical check is not user approval. Do not fill approval, actual-review, listening, image-source, or licensing records with invented evidence.
5. Run the upstream validation and render commands for the selected style. Review the exact encoded result for the actual story, captions, audio, framing, and continuity. Keep the candidate status pending when any required review has not happened.
6. After run_code succeeds, call create_styled_video_scenes with the selected style and storyboard, then submit_styled_video_render with that same style, duration and scenes plus renderedVideoUrl from mediaOutputs[0].url, renderedVideoRenderer, and sourceProjectUrl from artifactOutputs[0].url. This creates a separate Bao project with scene clips referencing the verified MP4 and stores the source ZIP link in its description. Return the editor and ZIP links. For a later content or voice edit, reopen the ZIP with run_code files=[{path: 'project.zip', url: sourceProjectUrl}], extract it, change the native source and rerender. Timeline clips reference a flattened MP4; text and voice inside it require rebuilding the source.

## Style routes

### B1-B3

Use the shared B1-B3 native manifest renderer. Author a new project.json per request with the exact B style, its own scenes, poses, props, and motion. Follow the native portrait contract separately for 9:16. B1 assets and poses must not leak into B2 or B3. The Bao direct renderer can render B1-B3 JSON, but use the upstream workflow when the requested result requires its full build, review, and delivery pipeline.

### B4

Use the B4 survival-storytelling workflow and its style-locked artwork route. Author new story artwork and scenes. Complete the separate picture and typography review tracks. If no suitable image-generation tool or user-approved static artwork is available, stop before animation and state the missing input.

### B5

Use character-explainer.mjs, not the B1-B4 manifest renderer. Start from a neutral new-story project, then author scene/stage.cjs, project events, production manifest, timing, captions, sound, and the current story's assets. Inspect code before --trusted-code. Obtain the required static character/style approval before animation. Encode only the actual authored project and keep visual acceptance pending until the candidate has been reviewed.

### B6

Use the B6 Studio 62 or documented legacy B6 workflow selected by the upstream Skill. Keep its project, ratio, art assets, motion review, caption contract, and sound plan in that style's native format. Do not alias B6 to the B1-B4 manifest renderer.

### B7

Use submit_styled_video_render with sourceProjectJson containing style B7 and
at least four contiguous shots. Each shot has start, end, pose, look, palette,
prop, accessory, optional hip and propPosition in logical pixels, and a short
caption. Supported poses are idle, reach, shield, brace, map, sad, point.
Palettes are night, warm, day. Props are calendar, phone, book, door.
Accessories are cap or satchel. Landscape is 320×180 and portrait is 180×320.
Compose distinct shots from the customer's story. The renderer uses the
upstream pixel primitives and saves the authored source archive. Review the
actual result for composition, motion and text. The current renderer supports
a limited set of props and poses.

### B8

Use the B8 drawing-asset workflow and its own layered animation renderer. New character poses require the specified reference-conditioned artwork. Use an available authorized image tool and preserve the artwork source and approval record. If that tool or approved artwork is unavailable, do not substitute code-drawn characters.

### B9

Use submit_styled_video_render with sourceProjectJson containing style B9 and
contiguous shots. Each shot has start, end, caption and paths. Each path has
an id and points as [x,y] pairs in a 1280×720 landscape or 1080×1920 portrait
board. Optional color is an RGB array and width is in board pixels. Author
paths that draw the customer's objects in causal order. The native sketch kit
draws one path at a time and displays the pen cursor. Captions use the native
handwriting alphabet. Supply reviewed glyph strokes in glyphs for unsupported
characters. Check the actual output and source archive.

### B10

Use the B10 project-local Python renderer, selected palette/ratio reference, semantic caption timeline, and B10 action/performance review. The shared autopilot.mjs init renderer has no B10 dispatch.

### A1-A10

These are Model Engine styles, not Code Engine renderers. Follow the selected A style's prompt, reference, continuity, and acceptance contracts. First prepare the storyboard and independent shot prompts with the selected style's frozen anchors, reference roles, aspect, duration, sound and continuity. Reuse any existing choices. When the user has approved production and selected a configured provider, use ToolSearch to activate submit_video and track_progress, submit each shot with supported settings and reference inputs, and inspect the actual results. Check the selected provider's model schema before submitting. Preserve source clips and assemble the approved ranges in the editor. Report missing reference assets or provider capability precisely. Do not silently incur provider charges or substitute a B renderer.

## Repair and delivery

- When the native validator fails, use its exact finding to repair the selected project and rerun the affected checks.
- When rendering fails, inspect the command status and source project. Do not report success from a queued command or an output filename.
- Return the MP4 URL, duration, dimensions, selected style ID, renderer, source commit, and project ZIP URL.
- If an upstream route needs a model, image, user approval, account login, or package absent from E2B, report that exact dependency. Continue any work that does not depend on it.

## Editing an existing film

Call read_project and inspect mediaPool.assets[].stickmanSource. It stores the
native project ZIP URL, selected style, source commit and original storyboard.
For projects without revisionId use run_code with files=[{path:'project.zip', url:projectUrl}] to reopen it.
Apply the requested change in the native source, regenerate only the affected
parts where supported, and return a new MP4 and ZIP. Use the same handoff tool
to create the revised Bao project. Keep the previous project available.

### B10
For edits call read_video_revision using the previous revisionId. Pass parentRevisionId, the original aspect and all scenes to submit_styled_video_render. Change only requested fields. Reuse the stored program unless the staging must change. Report the new revisionId.
For new stories prefer submit_styled_video_render with sourceProjectJson like
`{"style":"B10","program":"return scenes.map((s,i)=>({pose:i===0?'think':'point',setting:'study'}))"}`.
Write a fresh JS function body for the brief. It receives scenes and returns one
object per scene with pose and optional fromPose, setting, palette, facing and
actorX as defined below. No imports, network or filesystem. Keep timing, caption
and narration in scenes. For edits reuse the program and change only the requested
scene. When reopening an archive with program and shots, program takes precedence.
For explicit shot lists omit program.

Use submit_styled_video_render with sourceProjectJson containing style B10 and
contiguous shots covering the requested duration. Each shot has start, end,
pose (idle/point/think/reach/open/sad/walk), optional fromPose (excluding walk),
setting (room/street/study), palette (warm/cool/day), facing (-1/1), actorX (0..1)
and a short caption. Author the setting, poses and captions for the customer's
story. The adapter uses upstream gait and caption primitives, with a limited
set of locally authored backgrounds and poses. The upstream full performance
and audio review remains necessary for final artistic acceptance.

### B5 native art-kit candidate
Use sourceProjectJson with style B5 and contiguous shots of start/end,
caption, and events. Events have type figure/phone/cup/book/eyes/dog/arrow/box/label
and keys [[localSeconds,x,y,scale,rotation?,opacity?],...]. Coordinates use
1280x720 landscape or 720x1280 portrait; reserve the right area for the
presenter. Optional figurePose stand/seat/read, dogPose ready/air/land/rest,
look, expression, text (label), lit and filled. Use the upstream B5 art kit
to compose distinct story-specific visual events. This local candidate uses
an original geometric presenter. Obtain approval for a new presenter and
review the encoded story before calling it accepted. Complex likenesses and
full upstream sound/gesture review require the upstream workflow.

### B6 Studio 62
Use sourceProjectJson with style B6, tracks and shots. Each shot uses start,
beat, set, camera and objects in the native Studio 62 schema. Read
references/b6-studio.md and the upstream assets/b6/studio/studio.py Plan
contract. Author new actors, props, camera and shot times for the customer's
story. The server renders the native C++/WebGPU Studio 62 engine, with the
VPS software Vulkan adapter where installed. The Python environment is
configured by B6_PYTHON. Full native motion and sound review is still
required before calling the result accepted.

### B4 and B8 native artwork projects
Use sourceProjectJson with style B4 or B8, nativeProject (the upstream
project.json object), files (a map of relative project filenames to actual
/media/uploads/ URLs), and mode preview or render. Supply the story-specific
art, audio, source receipts and any genuine upstream review/checkpoint files
required by the chosen mode. B4 runs autopilot; B8 runs b8_workflow. Preview
is a candidate. Full render requires the upstream approval records and the
actual authorized scope. Never invent approvals, image-model receipts or
artwork provenance. Preserve the native files in the source ZIP.
