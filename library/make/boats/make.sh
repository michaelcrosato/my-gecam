#!/bin/bash
# Remakes library/boats and the harbour things of library/models from nothing.
#   BOAT_WORK=<some folder> TOOLS=<folder with node_modules> PYTHON=<python with numpy scipy numba opencv pillow fonttools brotli> library/make/boats/make.sh [boat ...]
# The bollard is a scan and goes its own way: bollard.py says where it comes from and how it is cut.
# Needs Blender 5 for the shadows. A boat takes two to three minutes, all the things four, the packing of the pictures two. The things then go the way of library/make/models: node build.mjs <BOAT_WORK>/raw <id> ...
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; W="${BOAT_WORK:-$HERE/../../../.cache/boats}"; PY="${PYTHON:-python3}"; export BOAT_PHOTOS="$W/photos"; mkdir -p "$W"
"$PY" "$HERE/fetch.py" "$BOAT_PHOTOS"; BOATS="$*"; [ -z "$BOATS" ] && BOATS="fishing rescue skiff cruiser"
for b in $BOATS; do "$PY" "$HERE/build.py" "$b" "$W/$b"; done
node "$HERE/pack.mjs" "$W" $(for b in $BOATS; do echo "boat_$b"; done)
[ -n "$*" ] || "$PY" "$HERE/things.py" "$W/things" "$W/raw"
