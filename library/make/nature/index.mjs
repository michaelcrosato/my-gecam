// Writes library/index/nature.json from the files that are there (maintainers only).
//   node library/make/nature/index.mjs [folder with entries_*.json from terrains.py and backdrops.json]   without it terrains and backdrops keep their entries
// Run it again whenever a model that a place uses was renamed: tests/nature.test.ts tells.
import fs from 'node:fs'; import path from 'node:path';
const L = path.resolve(import.meta.dirname, '../..'), P = 'nature/plants', extra = process.argv[2], items = {}, size = (f) => fs.statSync(path.join(L, f)).size;
const PH = (id) => `https://polyhaven.com/a/${id}`, ACG = (id) => `https://ambientcg.com/a/${id}`, SOURCE = { bark_oak: [ACG('Bark001'), 'Lennart Demes (ambientCG)'], bark_beech: [ACG('Bark007'), 'Lennart Demes (ambientCG)'], bark_dark: [ACG('Bark014'), 'Lennart Demes (ambientCG)'], bark_pine: [PH('pine_bark')], bark_moss: [PH('bark_brown_02')], ground_leaves: [PH('leaves_forest_ground')], ground_litter: [PH('dry_decay_leaves')], ground_rot: [PH('forest_leaves_03')], ground_moss: [PH('forest_leaves_02')], ground_mud: [PH('brown_mud_leaves_01')], ground_grass: [PH('leafy_grass')], ground_dry: [PH('withered_grass')], ground_rock: [PH('rock_face_03')], ground_cliff: [PH('mossy_rock')], ground_gravel: [PH('gravel_floor_02')], ground_stones: [PH('rocky_trail')], ground_sand: [PH('dense_sand')], ground_snow: [PH('snow_02')], ground_furrows: [PH('farm_furrows')], ground_alpine: [PH('aerial_grass_rock')] };
const DRAWN = ['bark_birch', 'spray_fir', 'spray_spruce', 'spray_pine', 'twigs_bare', 'fern', 'grass_green', 'grass_dry'];
for (const f of fs.readdirSync(path.join(L, P)).filter((x) => x.endsWith('.avif') && !x.endsWith('.n.avif')).sort()) {
  const id = f.slice(0, -5), files = { color: `${P}/${f}`, normal: `${P}/${id}.n.avif` }, [source, author] = SOURCE[id] ?? (DRAWN.includes(id) ? ['drawn by library/make/nature/plants.py', 'gecam'] : ['https://ambientcg.com (LeafSet010, 011, 012, 016, 021, 024, 028, 030)', 'Lennart Demes (ambientCG)']);
  items['veg_' + id] = { kind: 'plant', hidden: true, about: `${id.replace(/_/g, ' ')}: picture sheet for generated nature`, tags: ['nature'], files, bytes: size(files.color) + size(files.normal), licence: 'CC0-1.0', author: author ?? 'Poly Haven', source };
}
const plants = Object.keys(items), kit = (name, about, needs) => { items['place:' + name] = { kind: 'kit', hidden: true, about, files: {}, needs: needs.filter((n) => items[n]), bytes: 0, licence: 'CC0-1.0', author: 'gecam', source: 'engine/src/place/nature' }; };
const INDEX = path.join(L, 'index/nature.json'); if (fs.existsSync(INDEX)) for (const [id, it] of Object.entries(JSON.parse(fs.readFileSync(INDEX, 'utf8')))) if (it.kind === 'terrain' || it.kind === 'backdrop') items[id] = it;
for (const f of extra ? fs.readdirSync(extra).filter((x) => /^entries_.*\.json$/.test(x)).sort() : []) Object.assign(items, JSON.parse(fs.readFileSync(path.join(extra, f), 'utf8')));
if (extra && fs.existsSync(path.join(extra, 'backdrops.json'))) Object.assign(items, JSON.parse(fs.readFileSync(path.join(extra, 'backdrops.json'), 'utf8')));
for (const [id, it] of Object.entries(items)) if (it.kind === 'terrain' && extra && fs.existsSync(path.join(extra, `rounds_${id}.json`))) it.data.round = JSON.parse(fs.readFileSync(path.join(extra, `rounds_${id}.json`), 'utf8')); // from rounds.mjs
const wood = plants.filter((p) => /^veg_(bark|spray|twigs|leaf|fern|shrub|grass)/.test(p)), floor = ['leaves', 'litter', 'rot', 'moss', 'mud', 'cliff'].map((n) => 'veg_ground_' + n);
kit('forest', 'woods to walk in', [...wood, ...floor]);
// Models other parts made: only those that exist.
const others = Object.assign({}, ...fs.readdirSync(path.join(L, 'index')).filter((f) => f !== 'nature.json').map((f) => JSON.parse(fs.readFileSync(path.join(L, 'index', f), 'utf8')))), have = (...ids) => ids.filter((i) => others[i]);
kit('wilderness', 'real mountains to fly over', plants);
kit('trees', 'single trees, bushes and hedges', plants.filter((p) => /^veg_(leaf_atlas|twigs_bare|spray_(fir|spruce)|bark_(oak|moss|beech|birch|dark))$/.test(p)));
for (const [n, a, ...more] of [['countryside', 'fields, hedges and lanes', 'barn_red', 'grain_silo', 'hay_bale', 'power_pole_simple'], ['desert', 'sand, rock and scrub'], ['shore', 'beach and dunes'], ['park', 'lawns and old trees', 'bench_street', 'picnic_table', 'swing_set']]) { kit(n, a, plants); items['place:' + n].needs.push(...have(...more)); }
// What undergrowth sounds like when somebody pushes through it.
for (const n of ['forest', 'trees', 'countryside', 'desert', 'shore', 'park']) items['place:' + n].needs.push(...have('crawl_brush', 'twig_snap'));
fs.writeFileSync(INDEX, JSON.stringify(items, null, 1) + '\n');
const sum = (k) => Object.values(items).filter((i) => k(i)).reduce((a, i) => a + i.bytes, 0); console.log(`${Object.keys(items).length} items: plants ${(sum((i) => i.kind === 'plant') / 1e6).toFixed(2)} MB, terrains ${(sum((i) => i.kind === 'terrain') / 1e6).toFixed(2)} MB, backdrops ${(sum((i) => i.kind === 'backdrop') / 1e6).toFixed(2)} MB`);
