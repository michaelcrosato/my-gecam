#!/bin/bash
# Remakes library/vehicles from nothing: fetches the free models, generates our own cars, makes the distant versions, packs everything.
#   VEHICLE_WORK=/some/folder TOOLS=/folder/with/node_modules library/make/vehicles/make.sh [id ...]
# Needs Blender 5, Python 3 and (in TOOLS) npm install @gltf-transform/core @gltf-transform/extensions meshoptimizer sharp. About 5 minutes.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../.."; export VEHICLE_WORK="${VEHICLE_WORK:-$ROOT/.cache/vehicles}" HERE; RAW="$VEHICLE_WORK/raw"; export RAW; mkdir -p "$RAW" "$VEHICLE_WORK/log" "$VEHICLE_WORK/part"
python3 "$HERE/fetch_sources.py"
gen() { [ -f "$RAW/$1.glb" ] || blender -b --factory-startup --python "$HERE/cargen.py" -- --spec "$1" --out "$RAW/$1.glb" > "$VEHICLE_WORK/log/$1.log" 2>&1 || echo "failed: $1"; }
conv() { [ -f "$RAW/$1.glb" ] || { read -r slug cfg < <(python3 -c "import json;d=json.load(open('$HERE/cars.json'))['$1'];print(d[0],json.dumps(d[1]))"); blender -b --factory-startup --python "$HERE/convert_car.py" -- --slug "$slug" --out "$RAW/$1.glb" --cfg "$cfg" > "$VEHICLE_WORK/log/$1.log" 2>&1 || echo "failed: $1"; }; }
lod() { [ -f "$RAW/$1_lod.glb" ] || blender -b --factory-startup --python "$HERE/make_lod.py" -- --dir "$RAW" --names "$1" > "$VEHICLE_WORK/log/$1_lod.log" 2>&1 || echo "failed: $1 far"; }
export -f gen conv lod
GEN="sedan_eu coupe_jp gt_jp fastback_jp hatch_eu van_us police_jp taxi_jp touring stockcar bus_city fire_engine"; CARS=$(python3 -c "import json;print(' '.join(json.load(open('$HERE/cars.json'))))")
echo $GEN | tr ' ' '\n' | xargs -P 4 -I{} bash -c 'gen {}'; echo $CARS | tr ' ' '\n' | xargs -P 4 -I{} bash -c 'conv {}'; echo $GEN $CARS | tr ' ' '\n' | xargs -P 4 -I{} bash -c 'lod {}'
IDS="$@"; [ -z "$IDS" ] && IDS=$(node -e "import('$HERE/list.mjs').then(m=>console.log(Object.keys(m.VEHICLES).join(' ')))"); rm -f "$VEHICLE_WORK"/part/*.json
echo $IDS | tr ' ' '\n' | PART="$VEHICLE_WORK/part" xargs -P 3 -I{} node "$HERE/pack.mjs" "$RAW" {} 2>&1 | grep -v "^    at" | cut -c1-260
MERGE="$VEHICLE_WORK/part" node "$HERE/pack.mjs" "$RAW"
