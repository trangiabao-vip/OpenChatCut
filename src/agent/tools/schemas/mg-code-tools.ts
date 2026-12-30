import type { AgentToolSchema } from '../../tool-schema';

export const MG_CODE_TOOL_SCHEMAS: AgentToolSchema[] = [
  {
    name: 'read_video_revision',
    description: 'Reopen a saved B10 revision by ID before editing. Returns editable scenes, source, timeline and video URL.',
    input_schema: { type: 'object', properties: { revisionId: { type: 'string' } },
      required: ['revisionId'], additionalProperties: false },
  },
  {
    name: 'submit_styled_video_render',
    description: 'Render the supplied selected-style scene plan to a local MP4, save it in My Media and Results, and create a separate editable project with one timeline clip per scene. Add the media to the current project without changing its timeline. Narration and captions are baked into the MP4. No GPU or paid video provider is used.',
    input_schema: {
      type: 'object',
      properties: {
        parentRevisionId: { type: 'string', description: 'For B10 edits use the revisionId from read_video_revision. Send all scenes. Omit sourceProjectJson to reuse its program.' },
        styleId: { type: 'string', description: 'The exact selected style ID.' },
        renderMode: { type: 'string', enum: ['content','author','source'], description: 'content creates new customer scenes (default); source runs the pinned upstream swatch for parity diagnostics.' },
        sourceGroup: { type: 'string', description: 'The source style group returned by create_styled_video_scenes; pass it unchanged.' },
        durationSeconds: { type: 'number', minimum: 1, maximum: 180, description: 'Exact target duration. The scene durations must sum to this value.' },
        aspect: { type: 'string', enum: ['16:9','9:16'], description: 'Output aspect ratio. Explainer renders this aspect through the selected upstream style.' },
        sourceHtml: { type: 'string', maxLength: 400000, description: 'Complete customer-authored upstream Explainer HTML. The renderer still runs upstream build-film and readcheck.' },
        sourceProjectJson: { type: 'string', maxLength: 400000, description: 'Stickman native project JSON. B4/B8 use style, nativeProject, files (relative filename to uploaded media URL), mode preview/render with actual artwork and required approvals. B6 uses style B6 with native Studio 62 tracks and shots (start, beat, set, camera, objects). B5 uses style B5, contiguous shots with start/end, caption and events [{type: figure/phone/cup/book/eyes/dog/arrow/box/label,keys:[[localSeconds,x,y,scale,rotation?,opacity?]]}]. B10 accepts style B10 with program (JS function body returning one visual override per scene with pose, no timing or captions) or contiguous shots with start/end, pose (idle/point/think/reach/open/sad/walk), fromPose (optional), setting (room/street/study), palette (warm/cool/day), facing (-1/1), actorX (0..1), caption. B1-B3 use upstream shots and layers with optional embeddedAssets. B7 uses style B7 and at least four contiguous shots with start, end, pose (idle/reach/shield/brace/map/sad/point), look (-1 or 1), palette (night/warm/day), prop (calendar/phone/book/door), accessory (cap/satchel), optional hip, propPosition and caption. For B9 use style B9 and contiguous shots with start, end, caption and paths, each with points in board coordinates. Author new shots for the user story.' },
        renderedVideoUrl: { type: 'string', description: 'Already-rendered, server-verified MP4 URL returned by run_code mediaOutputs. Stickman-only handoff: pass this to register the upstream-rendered film and create the editable Bao project/timeline without rendering a generic adapter.' },
        renderedVideoRenderer: { type: 'string', maxLength: 160, description: 'Exact upstream renderer label reported by run_code for this selected style.' },
        renderedVideoWidth: { type: 'integer', minimum: 1, maximum: 7680 },
        renderedVideoHeight: { type: 'integer', minimum: 1, maximum: 7680 },
        sourceProjectUrl: { type: 'string', description: 'Editable project ZIP URL returned by run_code artifactOutputs. Saved with the generated project so a future chat can reopen the upstream source.' },
        scenes: {
          type: 'array', minItems: 1, maxItems: 12,
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['chat','choices','steps','comparison','timeline','diagram','character_action','custom'] },
              assets: { type: 'array', maxItems: 8, items: { type: 'object' } },
              data: { type: 'object' },
              title: { type: 'string', maxLength: 65 },
              caption: { type: 'string', maxLength: 125 },
              visualDirection: { type: 'string', maxLength: 180, description: 'Specific subject action, composition and style-specific marks for this shot.' },
              narration: { type: 'string', maxLength: 220, description: 'Narration spoken during this scene in the requested language.' },
              language: { type: 'string', enum: ['vi','en','zh','ja','ko','es','fr','de'], description: 'Narration language code; default vi.' },
              soundCue: { type: 'string', maxLength: 100, description: 'Optional tactile sound cue, described for local synthesis.' },
              illustration: { type: 'string', enum: ['globe','conversation','people','document','compass','heart','airplane','passport','suitcase','rings','map_pin','home','phone','calendar','checklist','handshake','envelope','coin','family','certificate','ticket','bridge','clock','book','flower','shield','camera','train','courthouse','lightbulb','chart'] },
              seconds: { type: 'number', minimum: 1, maximum: 15 },
            },
            required: ['title','caption','visualDirection','narration','illustration','seconds'],
          },
        },
      },
      required: ['styleId','durationSeconds','scenes'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_styled_video_scenes',
    description: 'Create a narrated storyboard for the exact selected style and source group. Include a clear visualDirection, narration, illustration and exact scene duration, then submit that same styleId, sourceGroup and scene plan to the local renderer.',
    input_schema: {
      type: 'object',
      properties: {
        styleId: { type: 'string', description: 'The exact selected style ID from BAO_VIDEO_STYLE_SELECTION.' },
        renderMode: { type: 'string', enum: ['content','author','source'], description: 'content creates new customer scenes (default); source runs the pinned upstream swatch for parity diagnostics.' },
        sourceGroup: { type: 'string', description: 'The source group for the selected style, when it is returned by the scene planner.' },
        durationSeconds: { type: 'number', minimum: 1, maximum: 180, description: 'Exact requested total video duration in seconds.' },
        scenes: {
          type: 'array', minItems: 1, maxItems: 12,
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['chat','choices','steps','comparison','timeline','diagram','character_action','custom'] },
              assets: { type: 'array', maxItems: 8, items: { type: 'object' } },
              data: { type: 'object' },
              title: { type: 'string', description: 'Short scene heading.' },
              caption: { type: 'string', description: 'One short explanatory sentence.' },
              visualDirection: { type: 'string', description: 'Specific visible action, composition and style-specific marks.' },
              narration: { type: 'string', description: 'One short narration sentence in the requested language.' },
              language: { type: 'string', enum: ['vi','en','zh','ja','ko','es','fr','de'], description: 'Narration language code; default vi.' },
              soundCue: { type: 'string', description: 'Optional short local sound cue.' },
              illustration: { type: 'string', enum: ['globe','conversation','people','document','compass','heart','airplane','passport','suitcase','rings','map_pin','home','phone','calendar','checklist','handshake','envelope','coin','family','certificate','ticket','bridge','clock','book','flower','shield','camera','train','courthouse','lightbulb','chart'] },
              seconds: { type: 'number', minimum: 1, maximum: 15 },
            },
            required: ['title','caption','visualDirection','narration','illustration','seconds'],
          },
        },
      },
      required: ['styleId','durationSeconds','scenes'],
    },
  },
  {
    name: 'create_motion_graphic_from_code',
    description: [
      'Create a new Motion Graphic asset from inline React/JSX code.',
      'Required: code, name, width, height. Duration via durationInFrames or durationInSeconds.',
      'The COMPLETE JSX must be in this single call — no declare-first-fill-later; a call without code is rejected.',
      'Code must pass the local MG sandbox (same as edit_asset). Does not auto-place on the timeline —',
      'use edit_item / add_motion_graphic / manage_media_pool to place after.',
    ].join(' '),
    input_schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Complete pure-JavaScript JSX component. Must include a top-level declaration such as const Scene = ({ item }) => { const frame = useCurrentFrame(); const rootStyle = { position: \"absolute\", inset: 0, backgroundColor: \"transparent\" }; return <div style={rootStyle}>...</div>; }; (component name may vary). No import/export/TypeScript. Do not send only a function body.' },
        name: { type: 'string', description: 'Asset display name.' },
        width: { type: 'number', description: 'Natural box width in pixels.' },
        height: { type: 'number', description: 'Natural box height in pixels.' },
        durationInFrames: {
          type: 'number',
          description: 'Duration in timeline frames (mutually exclusive with durationInSeconds).',
        },
        durationInSeconds: {
          type: 'number',
          description: 'Duration in seconds (mutually exclusive with durationInFrames).',
        },
        description: { type: 'string', description: 'Optional human description (stored in props).' },
        properties: {
          type: 'array',
          description: 'Editable props: { key, label?, type?, defaultValue }[].',
          items: {},
        },
        projectId: { type: 'string', description: 'Ignored; the active project is used.' },
      },
      required: ['code', 'name', 'width', 'height'],
    },
  },
];

export const MG_CODE_TOOL_NAMES = new Set(MG_CODE_TOOL_SCHEMAS.map((t) => t.name));
