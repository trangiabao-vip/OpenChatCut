#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
pack="$root/vendor/style-packs/stickman-video-director"
base="skills/directing-stickman-videos/assets/b6/studio"
expected=3503241e51c3eeb2566a22f6adb92796934ca7d8
test "$(git -C "$pack" rev-parse HEAD)" = "$expected" || { echo 'Pinned Stickman source is required'; exit 1; }
if test "$(git -C "$pack" config --bool core.sparseCheckout || true)" = true; then
  git -C "$pack" sparse-checkout add "/$base/art/**" "/$base/src/**" "/$base/bin/linux-x64.so" "/$base/studio.py" "/$base/director.py" "/$base/build.py" "/$base/requirements.txt" "/$base/engine.json" "/$base/verify.py"
fi
test -f "$pack/$base/studio.py"
uv_bin="${UV_BIN:-/root/.local/bin/uv}"
venv="${B6_VENV:-/root/.local/share/bao-stickman-b6-20261230}"
if ! test -x "$venv/bin/python"; then
  "$uv_bin" venv --python /usr/bin/python3 "$venv"
fi
"$uv_bin" pip install --python "$venv/bin/python" -r "$pack/$base/requirements.txt"
cd "$pack/skills/directing-stickman-videos"
B6_PYTHON="$venv/bin/python" VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" node scripts/autopilot.mjs doctor --style B6
