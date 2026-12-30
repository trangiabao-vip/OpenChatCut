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

## Tiến độ triển khai theo PR #8

| Hạng mục | Trạng thái | Điều kiện tiếp theo |
|---|---|---|
| Chat tự do, danh mục 379 style | Đã có nền tảng | Kiểm tra xuyên suốt từng nhóm |
| Đọc skill, storyboard, Scene JSON | Một phần | Xác nhận chọn đúng nguồn và nội dung mới |
| Viết và chạy mã | Thử nghiệm B10 | Tách khỏi tiến trình máy chủ, chặn vượt tài nguyên |
| Renderer | Đã thử CPU B10 | Mở rộng Three.js, Canvas, Python theo từng repo |
| Voice, caption | Một phần | Kiểm tra đồng bộ, bổ sung Foley và SFX |
| Kiểm tra và tự sửa | Chưa đủ | Kiểm tra khung hình, âm thanh, chữ, giới hạn lượt sửa |
| MP4, lưu mã | Đã thử B10 | Giữ bản trước, mở lại để sửa |
| Phiên bản, timeline và sửa qua chat | Đang làm | Phân quyền, lưu từng lần sửa, xem lại hai bản |
| My Media | Chưa đạt trên live | Xem được video trong tab Edit |
| Kiểm chứng 7 nhóm | Chưa đạt | Ghi bằng chứng từng style, từng tỷ lệ và các trường hợp bị chặn |

Thứ tự thực hiện gồm cách ly mã, lưu phiên bản, nối chat và phát lại, kiểm tra và sửa lỗi,
mở rộng renderer, kiểm tra từng nhóm, rồi duyệt preview trước khi phát hành.
Chỉ chạy CPU VPS. Không gọi dịch vụ trả phí hoặc deploy khi chưa có phê duyệt.

### Kiểm chứng B10 trên VPS, ngày 30/12/2026

- Đã tách QuickJS khỏi tiến trình máy chủ. Tiến trình con nhận JSON, không nhận biến môi trường của máy chủ. Giới hạn bộ nhớ QuickJS 8 MiB, thời gian thực thi mã 100 ms và giới hạn tiến trình con 4 giây. Đây chưa phải container riêng.
- Đã lưu phiên bản theo tài khoản, mã nguồn, thời gian từng cảnh và liên kết bản trước. Hai lần sửa đồng thời tạo hai nhánh riêng. Công cụ read_video_revision mở lại bản gốc. ID phiên bản được lưu trong dữ liệu media của dự án.
- Đã chạy submit_styled_video_render qua HTTP trên VPS, đọc phiên bản, đổi giờ hẹn 18 thành 19 và tạo hai dự án có hai clip mỗi dự án. Kiểm tra lại dữ liệu đã lưu, từ chối đọc/sửa khác tài khoản, kiểm tra danh sách Kết quả và lệnh thêm vào Media bằng môi trường kiểm thử. Chưa xác minh qua hội thoại với mô hình hoặc giao diện preview.
- Đã kiểm tra video B10 ngang và dọc, kiểm tra tỷ lệ, thời lượng, chuyển động, khung trống và tín hiệu âm thanh từng cảnh. Tự điều chỉnh tốc độ đọc trong giới hạn, yêu cầu sửa lời khi quá dài. Chưa xác minh ngữ nghĩa giọng đọc hoặc mọi kiểu chồng chữ.
- Đã tìm thấy hai lỗi trong luồng cũ. Danh sách chỉ nhận tên styled-* và thao tác tạo dự án riêng không thêm media vào dự án đang mở. Đã sửa trên nhánh PR. Playwright trên live vẫn ghi nhận Media của tôi trống.
- Chưa triển khai production. PR #8 chưa có preview backend. Worker của shell chuyển yêu cầu tới máy chủ Edit production. Phải có đích backend preview cách ly và bản nhúng tương ứng trước khi kiểm tra trình duyệt. Không dùng preview #42 làm bằng chứng cho #8.

## Deploy blocker found 2026-12-30

The live openchatcut service is running from /srv/workspaces/.worktrees/edit-ref2va-submit-20261230 on branch codex/edit-ref2va-submit-20261230. PR #8 is based on codex/bao-media-auth-fix-pr4. A cherry-pick into the live branch conflicts in the native renderer, local video route, tool schemas and deleted upstream Stickman files. The cherry-pick was aborted and the live worktree was left unchanged. Do not deploy PR #8 by replacing this branch.

Shell PR #44 preview resolves to commit 55fbb16 at the pinned Firebase URL. Its static and preview workflows pass. Playwright loads the document title but the body is empty under the shared authenticated profile and the console shows repeated Worker 502/network changes. It cannot serve as an acceptance result. The shell preview also points at the production Worker and therefore cannot test PR #8 backend features.

Next work must build a compatibility patch from the live branch, or create a separate authenticated backend preview. Merge the B10 revision changes incrementally after preserving the live renderer and route APIs. Run the service build and its real tenant-authenticated API test before restart. Only then retest the pinned shell preview and dispatch production.
