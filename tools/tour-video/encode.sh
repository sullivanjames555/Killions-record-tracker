#!/bin/bash
# one file per scene, same settings, a short fade through the brand green at each cut
d="$1"; name=$(basename "$d"); n=$(ls "$d" | wc -l); dur=$(python3 -c "print($n/30)"); out=$(python3 -c "print(max(0,$n/30-0.35))")
ffmpeg -v error -y -framerate 30 -i "$d/%05d.jpg" -vf "format=yuv420p,fade=t=in:st=0:d=0.35:color=0x1A3826,fade=t=out:st=$out:d=0.35:color=0x1A3826" \
  -c:v libx264 -crf 20 -preset veryfast -pix_fmt yuv420p -r 30 -movflags +faststart "scenes/$name.tmp.mp4" && mv "scenes/$name.tmp.mp4" "scenes/$name.mp4" && echo "$name ok $dur s"
