#!/bin/bash
# Makes library/people and library/clips again from the original downloads. Safe to repeat: what is there is kept.
#   mkdir ~/people-work && cd ~/people-work && bash <repo>/library/make/people/rebuild.sh
# Needs git, curl, unzip, node and blender 4.5 or later. About 6 GB of downloads, half an hour of work.
set -e; HERE="$(cd "$(dirname "$0")" && pwd)"; UA='gecam-library/1.0'; mkdir -p dl/{cmu/bvh,ual,100style} tmp out
[ -d node_modules/sharp ] || npm install --no-save sharp @gltf-transform/core @gltf-transform/extensions meshoptimizer >/dev/null
# 1. Microsoft Rocketbox, MIT: a partial clone, then only the people and movements that are used
[ -d dl/rocketbox/.git ] || git clone -q --filter=blob:none --no-checkout --depth 1 https://github.com/microsoft/Microsoft-Rocketbox.git dl/rocketbox
( cd dl/rocketbox; git config gc.auto 0; git ls-tree -r --name-only HEAD > ../../tmp/files.txt
  { node -p 'Object.values(JSON.parse(require("fs").readFileSync(process.argv[1]))).map((c)=>"/"+c.from+"/").concat(["/Police_Male_03/","/Female_Adult_01/","/Female_Adult_08/"]).join("\n")' "$HERE/cast.json" | sort -u | grep -Ff - ../../tmp/files.txt | grep -iE '\.(fbx|tga)$'
    sed -E 's#^([a-z]+)/(.*)#Assets/Animations/all_animations_max_motextr_\1/\2.max.fbx#' "$HERE/rocketbox_clips.txt"; echo LICENSE.md; } > ../../tmp/want.txt
  xargs -a ../../tmp/want.txt -d '\n' git checkout -q HEAD -- )
# 2. Quaternius Universal Animation Library 1 and 2, CC0
for i in 1:universal_animation_librarystandard 2:universal_animation_library_2standard; do n=${i%%:*}; [ -d dl/ual/u$n ] || { curl -sSf -A "$UA" -o dl/ual/ual$n.zip "https://opengameart.org/sites/default/files/${i#*:}.zip"; unzip -qo dl/ual/ual$n.zip -d dl/ual/u$n; }; done
# 3. CMU motion capture, from the BVH mirror
takes() { node -p 'const fs=require("fs"),[h,s]=process.argv.slice(1),all=["jobs.json",...fs.readdirSync(h+"/moves").filter((f)=>f.endsWith(".json")).map((f)=>"moves/"+f)].flatMap((f)=>JSON.parse(fs.readFileSync(h+"/"+f)));[...new Set(all.filter((j)=>j.set===s).map((j)=>j.file))].join("\n")' "$HERE" "$1"; } # of the first packs and of the catalogue
takes cmu | sort -u | while read -r f; do d=$(printf %03d "$((10#${f%%_*}))"); [ -s "dl/cmu/bvh/$f.bvh" ] || curl -sSf -A "$UA" -o "dl/cmu/bvh/$f.bvh" "https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/$d/$f.bvh"; done
# 4. 100STYLE, CC BY 4.0: single files out of the 1.5 GB archive
L=$({ echo Neutral_ID; takes style; } | sort -u | paste -sd'|') # Neutral_ID: how the actor stands, which retarget.mjs takes for upright
[ -n "$(ls dl/100style 2>/dev/null)" ] || node "$HERE/zip_range.mjs" https://zenodo.org/api/records/8127870/files/100STYLE.zip/content get dl/100style "^100STYLE/[^/]+/($L)\.bvh$"
# 5. Bodies and movements on one skeleton
B="blender -b --factory-startup -noaudio --python"; F() { find dl/rocketbox/Assets/Avatars -type d -name "$1" | head -1; }
node -p '[...new Set(Object.values(JSON.parse(require("fs").readFileSync(process.argv[1]))).map((c)=>c.from).concat(["Police_Male_03","Female_Adult_08"]))].join("\n")' "$HERE/cast.json" | while read -r n; do F "$n"; done | xargs -n 16 $B "$HERE/extract_avatar.py" -- tmp/raw
$B "$HERE/binds.py" -- tmp/binds.json "$(F Police_Male_03)/Export/Police_Male_03.fbx" "$(F Female_Adult_01)/Export/Female_Adult_01.fbx"
sed -E 's#^([a-z]+)/(.*)#dl/rocketbox/Assets/Animations/all_animations_max_motextr_\1/\2.max.fbx#' "$HERE/rocketbox_clips.txt" | xargs -d '\n' -n 16 $B "$HERE/extract_clip.py" -- tmp/rawclips tmp/binds.json
node "$HERE/retarget.mjs" "$HERE/jobs.json" tmp/rawfinal
node "$HERE/contacts.mjs" tmp/rawclips,tmp/rawfinal out/contacts.json
node "$HERE/pack_motions.mjs" tmp/rawclips,tmp/rawfinal out/contacts.json
node "$HERE/build_people.mjs" tmp/raw dl/rocketbox --jobs 4
node "$HERE/thumbs.mjs"; node "$HERE/write_index.mjs"
# 6. The catalogue of movements: moves/*.json -> library/clips/more_*.motions. What comes straight out of CMU and 100STYLE is made anew. All else stays as it is in the packs, for much of it was mended by hand and is nowhere else;
#    to cut something anew out of the newer sources (piano, guitar, cyclists, acted scenes ...): sources/README.md
node "$HERE/more.mjs"; node "$HERE/licences.mjs"
