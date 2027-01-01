import { type BufferGeometry, ClampToEdgeWrapping, Color, type Group, type Material, type Mesh, MeshStandardMaterial, type Object3D, RepeatWrapping, SRGBColorSpace, Texture } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { aside, type Asked } from '../core/aside.ts';
import { Assets, type LibraryItem } from '../core/assets.ts';
import { askBody } from '../light/bvh/shapes.ts';
import type { Surface } from '../contract.ts';

/** A loaded model: clone it, never change it. */
export interface Prefab { item: LibraryItem; scene: Group; size: [number, number, number]; ground?: Surface; /** What each of its cut-outs covers. */ covers?: number[] }
/** A tiling material and how many metres one repeat covers. */
export interface Tile { item: LibraryItem; material: MeshStandardMaterial; metres: number; covers?: number[] }
/** A photographed flat with the light it gives off at night. */
export interface Flat { item: LibraryItem; color: Texture; glow: Texture | null; size: [number, number]; nits: number }

const mime = (path: string) => (path.endsWith('.avif') ? 'image/avif' : path.endsWith('.webp') ? 'image/webp' : path.endsWith('.png') ? 'image/png' : 'image/jpeg');
/** Even where the browser unpacks a picture by itself, taking it in keeps the thread that asked for it busy: with hundreds of them a helper should. */
const far = aside('pictures', () => {
  const unpack = (bytes: ArrayBuffer, type: string): Promise<ImageBitmap> => createImageBitmap(new Blob([bytes], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'none' });
  /** How much of a picture is there and not cut out: how much light a leaf card or lace curtain stops. */
  const cover = (im: ImageBitmap): number => {
    const g = new OffscreenCanvas(32, 32).getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data;
    let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i] > 110 ? 1 : 0; return Math.max(0.04, s / 1024);
  };
  return { unpack, cut: async (bytes: ArrayBuffer, type: string): Promise<{ im: ImageBitmap; cover: number }> => { const im = await unpack(bytes, type); return { im, cover: cover(im) }; }, pixels: async (bytes: ArrayBuffer, type: string): Promise<{ data: Uint8Array<ArrayBuffer>; width: number; height: number }> => {
    const im = await unpack(bytes, type), { width, height } = im, g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0); im.close(); return { data: new Uint8Array(g.getImageData(0, 0, width, height).data.buffer), width, height };
  } };
});
const parcel = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, type: string) => (): [[ArrayBuffer, string], Transferable[]] => { const own = bytes.slice(), b = own instanceof ArrayBuffer ? own : own.buffer; return [[b, type], [b]]; };
/** While a game starts nobody waits for a picture, but for many other things. */
const unpack = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, type: string): Asked<ImageBitmap> => far('unpack', bytes.byteLength, parcel(bytes, type), Assets.hurry ? 2 : 0);
/** A picture as numbers, RGBA. */
export const pixels = (bytes: Uint8Array<ArrayBuffer>, path: string): Promise<{ data: Uint8Array<ArrayBuffer>; width: number; height: number }> => far('pixels', bytes.byteLength, parcel(bytes, mime(path))).result;
export async function image(bytes: Uint8Array<ArrayBuffer>, path: string): Promise<ImageBitmap> { return far('unpack', bytes.byteLength, parcel(bytes, mime(path))).result; }
/** What the pictures of cut-outs cover, by the picture. */
const covers = new WeakMap<ImageBitmap, number>();
const cutOut = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, type: string): Asked<ImageBitmap> => { const a = far('cut', bytes.byteLength, parcel(bytes, type)); return { ...a, result: a.result.then(({ im, cover }) => { covers.set(im, cover); return im; }) }; };
const coverOf = (t: Texture | null | undefined): number => covers.get(t?.image as ImageBitmap) ?? 0.5;
const coming = new WeakMap<object, Asked<ImageBitmap>>();
/** The picture of a texture as soon as it can be unpacked: whoever builds with its pixels asks here. */
export async function pictured(t: Texture): Promise<ImageBitmap> { const a = coming.get(t.source); a?.now(); return a ? a.result : (t.image as ImageBitmap); }
/** Gives a texture its picture. While a game starts nobody waits for that: it comes while the world is being built (`Assets.complete`). */
async function fill(t: Texture, a: Asked<ImageBitmap>): Promise<void> {
  coming.set(t.source, a); const there = a.result.then((im) => { t.image = im; t.needsUpdate = true; coming.delete(t.source); }); if (Assets.hurry) Assets.owe(there, t.source); else await there;
}
/** One picture of a thing. `of`: the thing's id, for what is said if the browser cannot read it: with a picture of one's own that happens easily, and nobody else could tell which one it is. */
export async function texture(bytes: Uint8Array<ArrayBuffer>, path: string, o: { srgb?: boolean; tile?: boolean; cut?: boolean; of?: string } = {}): Promise<Texture> {
  const t = new Texture();
  t.flipY = false;
  t.wrapS = t.wrapT = o.tile ? RepeatWrapping : ClampToEdgeWrapping;
  t.anisotropy = 8;
  if (o.srgb) t.colorSpace = SRGBColorSpace;
  t.userData.keep = true;
  const { hurry } = Assets, a = (o.cut ? cutOut : unpack)(bytes, mime(path));
  await fill(t, { ...a, result: a.result.catch((e) => { const why = new Error(`the browser cannot read its picture ${path.split('/').pop()} (${e?.message ?? e})\n  Fix: save it once more as PNG, JPEG, WebP or AVIF, and look at it in a browser.`); throw hurry && o.of ? Assets.failed(o.of, why) : why; }) }); // if somebody waits for it he adds the name himself
  return t;
}

/**
 * Reads models. three.js gives every picture in them an address and fetches it from there, which for the hundreds of a game takes the page's thread longer than all the rest: here
 * they are unpacked from where they lie, and a texture does not wait for its picture. Only cut-outs do, if `count`: how much light they stop is counted in it. A picture that cannot be
 * read does not keep the game from starting: the material does without, and the console says in which thing (the path that is given to `parse`).
 */
export function reader(count = false): GLTFLoader {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register((parser: any) => {
    const { materials = [], textures = [], images = [] } = parser.json, usual = parser.loadImageSource.bind(parser), source = (i?: number) => { const t = textures[i!]; return t?.extensions?.EXT_texture_avif?.source ?? t?.extensions?.EXT_texture_webp?.source ?? t?.source; };
    const cut = new Set(!count ? [] : materials.filter((m: any) => (m.alphaMode ?? 'OPAQUE') !== 'OPAQUE').map((m: any) => source(m.pbrMetallicRoughness?.baseColorTexture?.index)));
    /** What stands in for one that cannot be read: an even surface, no glow of its own, and else what the material says itself. */
    const none = (n: number): string => { const is = (of: (m: any) => { index: number } | undefined): boolean => materials.some((m: any) => source(of(m)?.index) === n); return is((m) => m.normalTexture) ? '#8080ff' : is((m) => m.emissiveTexture) && !is((m) => m.pbrMetallicRoughness?.baseColorTexture) ? '#000' : '#fff'; };
    parser.loadImageSource = (n: number) => usual(n, { isKTX2Loader: true, parse: (bytes: ArrayBuffer, done: (t: Texture) => void, failed: (e: unknown) => void) => { // the one way on which it hands over bytes
      const t = new Texture(), a = (cut.has(n) ? cutOut : unpack)(bytes, images[n].mimeType), p = { ...a, result: a.result.catch((e) => { console.warn(`"${parser.options.path || 'a model'}" does without one of its pictures (${images[n].name || `number ${n + 1} of ${images.length}`}): the browser cannot read it (${e?.message ?? e}).`); return plain(none(n)); }) };
      fill(t, p).then(() => (cut.has(n) ? p.result : null)).then(() => done(t), failed);
    } });
    return { name: 'gecam_pictures' };
  });
}
/** One point of one colour, instead of a picture that cannot be read. */
const plain = (colour: string): ImageBitmap => { const c = new OffscreenCanvas(1, 1), g = c.getContext('2d')!; g.fillStyle = colour; g.fillRect(0, 0, 1, 1); return c.transferToImageBitmap(); };
const readers: GLTFLoader[] = [];
/** GLB bytes to a three.js group, with materials prepared for traced light. `covers`: what its cut-outs cover, if somebody has counted it already. `id`: whose they are. */
export async function glb(bytes: Uint8Array<ArrayBuffer>, covers?: readonly number[], id = ''): Promise<Group> {
  await MeshoptDecoder.ready;
  const r = await (readers[+!covers] ??= reader(!covers)).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, id);
  r.scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.geometry.userData.keep = true; for (const x of Array.isArray(m.material) ? m.material : [m.material]) prepare(x, m.geometry); } });
  if (covers) cutOuts(r.scene).forEach((m, i) => { m.userData.cover = covers[i]; });
  return r.scene as unknown as Group;
}
/** Its materials with holes in them, always in the same order. */
function cutOuts(scene: Object3D): Material[] { const out = new Set<Material>(); scene.traverse((o) => { if ((o as Mesh).isMesh) for (const m of [(o as Mesh).material].flat()) if (m.alphaTest > 0) out.add(m); }); return [...out]; }
const seen = new WeakSet<Material>();
function prepare(m: Material, g: BufferGeometry): void {
  if (seen.has(m)) return;
  seen.add(m);
  const a = m as MeshStandardMaterial & { transmission?: number };
  for (const t of [a.map, a.normalMap, a.roughnessMap, a.emissiveMap]) if (t) t.anisotropy = 8;
  if (a.transmission && a.transmission > 0) { m.userData.glass = true; a.roughness = Math.min(a.roughness, 0.15); }
  else if (m.transparent) { m.transparent = false; m.alphaTest = 0.45; m.depthWrite = true; } // blended cards become cut-outs: the tape cannot tell, and light can. They came without depth: what lies behind would draw over them
  if (m.alphaTest > 0) { m.userData.cover = coverOf(a.map); m.side = 2; }
  if (!g.attributes.normal) g.computeVertexNormals();
  keep(m);
}
/** Library things outlive a run: a new world must not free them. */
function keep(m: Material): void { m.userData.keep = true; for (const k in m) { const t = (m as any)[k]; if (t?.isTexture) t.userData.keep = true; } }

/** Registers the loaders. Called once by the props part. */
export function registerLoaders(): void {
  // data.surfaces: { materialName or '*': Surface } says how its materials treat light (lampshade, curtain, mirror, ...).
  const model = async (item: LibraryItem, get: (name: string) => Promise<Uint8Array<ArrayBuffer>>): Promise<Prefab> => {
    const scene = await glb(await get('model'), item.covers, item.id), special = item.data?.surfaces as Record<string, object> | undefined;
    if (item.met) Assets.shapes(scene).forEach((g, i) => { if (item.met![i] === '1') askBody(g); }); // the first world stands bodies on them as soon as it has them
    if (special) scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) for (const x of Array.isArray(m.material) ? m.material : [m.material]) { const s = special[x.name] ?? special['*']; if (s) x.userData.surface = { ...x.userData.surface, ...s }; } });
    const cut = cutOuts(scene); return { item, scene, size: item.data?.size ?? [1, 1, 1], ground: item.data?.surface, covers: cut.length ? cut.map((m) => m.userData.cover) : undefined };
  };
  Assets.loader('model', model);
  Assets.loader('material', async (item, get): Promise<Tile> => {
    const f = item.files, [color, normal, orm] = await Promise.all((['color', 'normal', 'orm'] as const).map(async (k) => (f[k] ? texture(await get(k), f[k], { of: item.id, srgb: k === 'color', tile: true, cut: k === 'color' && !!item.data?.cut && !item.covers }) : null)));
    const m = new MeshStandardMaterial({ map: color, normalMap: normal, roughnessMap: orm, metalnessMap: item.data?.metal ? orm : null, roughness: orm ? 1 : item.data?.rough ?? 0.85, metalness: item.data?.metal ? 1 : 0, color: new Color(item.data?.tint ?? 0xffffff) });
    if (item.data?.normalScale) m.normalScale.setScalar(item.data.normalScale);
    m.userData.ground = item.data?.surface;
    if (item.data?.light) m.userData.surface = item.data.light;
    if (item.data?.cut) { if (color && !item.covers) await pictured(color); m.alphaTest = 0.45; m.side = 2; m.userData.cover = item.covers?.[0] ?? coverOf(color); }
    return { item, material: m, metres: item.data?.metres ?? 1, covers: item.data?.cut ? [m.userData.cover] : undefined };
  });
  // Panoramas go straight to the graphics card, with smaller copies for soft light.
  Assets.loader('backdrop', async (item, get) => {
    const im = await image(await get('image'), item.files.image), d = (globalThis as any).__gecamDevice as GPUDevice, mips = 5;
    const t = d.createTexture({ label: item.id, size: [im.width, im.height], format: 'rgba8unorm-srgb', mipLevelCount: mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    for (let i = 0, w = im.width, h = im.height; i < mips; i++, w >>= 1, h >>= 1) d.queue.copyExternalImageToTexture({ source: i ? await createImageBitmap(im, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' }) : im }, { texture: t, mipLevel: i, colorSpace: 'srgb' }, [w, h]);
    return { texture: t, nits: item.data?.nits ?? 4000, heading: 0, sun: item.data?.sun };
  });
  Assets.loader('picture', async (item, get): Promise<Flat> => ({ item, color: await texture(await get('color'), item.files.color, { of: item.id, srgb: true }), glow: item.files.glow ? await texture(await get('glow'), item.files.glow, { of: item.id, srgb: true }) : null, size: item.data?.size ?? [1, 1], nits: item.data?.nits ?? 120 }));
}
