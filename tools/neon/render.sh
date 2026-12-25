#!/bin/bash
# Rend un projet neon puis normalise a -14 LUFS : bash tools/neon/render.sh <id>
# Portable : fonctionne en session cloud et sur PC (Git Bash / macOS / Linux).
set -euo pipefail
R="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PY=$(command -v python3 || command -v python)
BROWSER=()
[ -x /opt/pw-browsers/chromium_headless_shell ] && BROWSER=(--browser-executable=/opt/pw-browsers/chromium_headless_shell)
# WebGL (carte 3D, halos lumineux) : "gl": "swangle" dans script.json (rendu logiciel, sans GPU)
GL=$("$PY" -c "import json,sys;print(json.load(open(sys.argv[1])).get('gl',''))" "$R/projects/$1/script.json" 2>/dev/null || true)
GLARG=(); [ -n "$GL" ] && GLARG=(--gl="$GL")
cd "$R/remotion"
mkdir -p out/neon "$R/out/neon"
npx remotion render "neon-$1" "out/neon/$1.mp4" ${BROWSER[@]+"${BROWSER[@]}"} ${GLARG[@]+"${GLARG[@]}"} --concurrency=2 --log=error
cd "$R" && "$PY" -I clip_pipeline.py normalize "remotion/out/neon/$1.mp4" --out out/neon | tail -1
