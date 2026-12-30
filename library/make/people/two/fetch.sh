#!/bin/bash
# What two.mjs and dance.mjs cut from. In the work folder, after rebuild.sh has made tmp/raw and tmp/rawclips:   bash <repo>/library/make/people/two/fetch.sh && node <repo>/library/make/people/two/two.mjs && node <repo>/library/make/people/two/dance.mjs
# The takes of CMU come here one by one, from the mirror that rebuild.sh uses; the other sources and the raw clips that are cut again (h1_...) come from ../sources. What is there is kept.
set -e; HERE="$(cd "$(dirname "$0")" && pwd)"; mkdir -p dl/cmu/bvh tmp/tg tmp/new
grep -ohE '\b[0-9]{2,3}_[0-9]{2}\b' "$HERE/two.mjs" "$HERE/dance.mjs" | sort -u | while read -r f; do [ -s "dl/cmu/bvh/$f.bvh" ] || curl -sSf -A gecam-library/1.0 -o "dl/cmu/bvh/$f.bvh" "https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/$(printf %03d "$((10#${f%%_*}))")/$f.bvh"; done
bash "$HERE/../sources/fetch.sh" robomocap harmony4d deepdance sam
node "$HERE/../sources/make.mjs" $(node "$HERE/dance.mjs" --needs) $(grep -ohE "\bh1_[a-z0-9_]*[a-z0-9]" "$HERE/two.mjs" "$HERE/dance.mjs" | grep -v '^h1_loop$' | sed -E 's/_[ab]$//' | sort -u)
