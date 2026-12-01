#!/bin/bash
# Simule la grille du profil TikTok : recadrage central 3:4 + compteur de vues en bas a gauche.
# bash tools/neon/grid_preview.sh sortie.png miniature1.png [miniature2.png ...]
set -euo pipefail
out=$1; shift; n=$#; args=(); fl=""
for i in $(seq 0 $((n-1))); do
  fl+="[$i]crop=1080:1440:0:240,scale=360:480,drawbox=x=0:y=430:w=360:h=50:color=black@0.35:t=fill,drawtext=text='▷ 754':x=14:y=444:fontsize=24:fontcolor=white:fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf,pad=372:480:6:0[v$i];"
done
for i in $(seq 0 $((n-1))); do fl+="[v$i]"; done
ffmpeg -v error -y $(for f in "$@"; do printf -- "-i %s " "$f"; done) -filter_complex "${fl}hstack=inputs=$n" "$out"
