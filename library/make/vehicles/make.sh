#!/bin/bash
# Remakes library/vehicles from nothing: fetches the free models, generates our own cars, makes the distant versions, packs everything.
#   VEHICLE_WORK=/some/folder TOOLS=/folder/with/node_modules [PEOPLE=/folder/with/avatars] library/make/vehicles/make.sh [id ...]
# PEOPLE is what library/make/people/rebuild.sh leaves in out/avatars; with it the drivers' arms and the figures at the wheel are made again too.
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
[ -f "$RAW/motorcycle_70s.glb" ] || { blender -b --factory-startup --python "$HERE/convert_craft.py" -- --only motorcycle_70s > "$VEHICLE_WORK/log/motorcycle_70s.log" 2>&1 && cp "$VEHICLE_WORK/glb/raw/motorcycle_70s.glb" "$RAW/" && lod motorcycle_70s; } || echo "failed: motorcycle_70s"
if [ -n "$PEOPLE" ]; then
  while IFS="|" read -r who name about; do node "$HERE/arms.mjs" "$who" "$name" "$about"; done <<A
$PEOPLE/Male_Adult_10.glb|arms_jacket|Sleeve of a dark sports jacket with light stripes, bare hand: whoever drives fast cars
$PEOPLE/Business_Male_03.glb|arms_suit|Sleeve of a dark suit with a white cuff, bare hand
$PEOPLE/Male_Adult_12.glb|arms_denim|Sleeve of a denim jacket, bare hand: trucks, vans, pickups
$PEOPLE/Male_Adult_20.glb|arms_hoodie|Pushed-up sleeve of a brown sweatshirt, bare forearm
$PEOPLE/Police_Male_03.glb|arms_police|Dark blue uniform sleeve, bare hand
$PEOPLE/Military_Male_06.glb|arms_soldier|Olive field jacket, bare hand
A
  while read -r who name how helmet; do node "$HERE/crew.mjs" "$who" "$name" "$how" $helmet; done <<C
$PEOPLE/Male_Adult_14.glb driver_man driver
$PEOPLE/Female_Adult_01.glb driver_woman driver
$PEOPLE/Wood_Male_01.glb driver_cap driver
$PEOPLE/Business_Male_03.glb driver_suit driver
$PEOPLE/Male_Adult_10.glb driver_jacket driver
$PEOPLE/Male_Adult_12.glb driver_denim driver
$PEOPLE/Male_Adult_20.glb driver_hoodie driver
$PEOPLE/Police_Male_03.glb driver_police driver
$PEOPLE/Military_Male_06.glb driver_soldier driver
$PEOPLE/Male_Adult_10.glb driver_racer driver #dcdad4 #a3231c
$PEOPLE/Male_Adult_20.glb rider_helmet rider #a8aaa8 #1f2a44
C
fi
IDS="$@"; [ -z "$IDS" ] && IDS=$(node -e "import('$HERE/list.mjs').then(m=>console.log(Object.keys(m.VEHICLES).join(' ')))"); rm -f "$VEHICLE_WORK"/part/*.json
echo $IDS | tr ' ' '\n' | PART="$VEHICLE_WORK/part" xargs -P 3 -I{} node "$HERE/pack.mjs" "$RAW" {} 2>&1 | grep -v "^    at" | cut -c1-260
MERGE="$VEHICLE_WORK/part" node "$HERE/pack.mjs" "$RAW"
node "$HERE/doors.ts"
node "$HERE/grips.mjs"
node "$HERE/holds.ts"
node "$HERE/cabins.mjs"
node "$HERE/views.ts"
