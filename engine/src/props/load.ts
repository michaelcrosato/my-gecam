import { type BufferGeometry, ClampToEdgeWrapping, Color, type Group, type Material, type Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Texture } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Assets, type LibraryItem } from '../core/assets.ts';
import type { Surface } from '../contract.ts';

/** A loaded model: clone it, never change it. */
export interface Prefab { item: LibraryItem; scene: Group; size: [number, number, number]; ground?: Surface }
/** A tiling material and how many metres one repeat covers. */
export interface Tile { item: LibraryItem; material: MeshStandardMaterial; metres: number }
/** A photographed flat with the light it gives off at night. */
export interface Flat { item: LibraryItem; color: Texture; glow: Texture | null; size: [number, number]; nits: number }

const mime = (path: string) => (path.endsWith('.avif') ? 'image/avif' : path.endsWith('.webp') ? 'image/webp' : path.endsWith('.png') ? 'image/png' : 'image/jpeg');
export async function image(bytes: Uint8Array<ArrayBuffer>, path: string): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([bytes], { type: mime(path) }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'none' });
}
export async function texture(bytes: Uint8Array<ArrayBuffer>, path: string, o: { srgb?: boolean; tile?: boolean } = {}): Promise<Texture> {
  const t = new Texture(await image(bytes, path));
  t.flipY = false;
  t.wrapS = t.wrapT = o.tile ? RepeatWrapping : ClampToEdgeWrapping;
  t.anisotropy = 8;
  if (o.srgb) t.colorSpace = SRGBColorSpace;
  t.userData.keep = true;
  t.needsUpdate = true;
  return t;
}
/** Average alpha of a picture: how much light a leaf card or lace curtain stops. */
export function coverOf(t: Texture | null | undefined): number {
  const im = t?.image as ImageBitmap | undefined;
  if (!im || typeof OffscreenCanvas === 'undefined') return 0.5;
  const c = new OffscreenCanvas(32, 32), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let s = 0;
  for (let i = 3; i < d.length; i += 4) s += d[i] > 110 ? 1 : 0;
  return Math.max(0.04, s / 1024);
}

let gltf: GLTFLoader | null = null;
/** GLB bytes to a three.js group, with materials prepared for traced light. */
export async function glb(bytes: Uint8Array<ArrayBuffer>): Promise<Group> {
  gltf ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const r = await gltf.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
  r.scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.geometry.userData.keep = true; for (const x of Array.isArray(m.material) ? m.material : [m.material]) prepare(x, m.geometry); } });
  return r.scene as unknown as Group;
}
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
  Assets.loader('model', async (item, get): Promise<Prefab> => {
    const scene = await glb(await get('model')), special = item.data?.surfaces as Record<string, object> | undefined;
    if (special) scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) for (const x of Array.isArray(m.material) ? m.material : [m.material]) { const s = special[x.name] ?? special['*']; if (s) x.userData.surface = { ...x.userData.surface, ...s }; } });
    return { item, scene, size: item.data?.size ?? [1, 1, 1], ground: item.data?.surface };
  });
  Assets.loader('material', async (item, get): Promise<Tile> => {
    const f = item.files, [color, normal, orm] = await Promise.all((['color', 'normal', 'orm'] as const).map(async (k) => (f[k] ? texture(await get(k), f[k], { srgb: k === 'color', tile: true }) : null)));
    const m = new MeshStandardMaterial({ map: color, normalMap: normal, roughnessMap: orm, metalnessMap: item.data?.metal ? orm : null, roughness: orm ? 1 : item.data?.rough ?? 0.85, metalness: item.data?.metal ? 1 : 0, color: new Color(item.data?.tint ?? 0xffffff) });
    if (item.data?.normalScale) m.normalScale.setScalar(item.data.normalScale);
    m.userData.ground = item.data?.surface;
    if (item.data?.light) m.userData.surface = item.data.light;
    if (item.data?.cut) { m.alphaTest = 0.45; m.side = 2; m.userData.cover = coverOf(color); }
    return { item, material: m, metres: item.data?.metres ?? 1 };
  });
  // Panoramas go straight to the graphics card, with smaller copies for soft light.
  Assets.loader('backdrop', async (item, get) => {
    const im = await image(await get('image'), item.files.image), d = (globalThis as any).__gecamDevice as GPUDevice, mips = 5;
    const t = d.createTexture({ label: item.id, size: [im.width, im.height], format: 'rgba8unorm-srgb', mipLevelCount: mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    for (let i = 0, w = im.width, h = im.height; i < mips; i++, w >>= 1, h >>= 1) d.queue.copyExternalImageToTexture({ source: i ? await createImageBitmap(im, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' }) : im }, { texture: t, mipLevel: i, colorSpace: 'srgb' }, [w, h]);
    return { texture: t, nits: item.data?.nits ?? 4000, heading: 0, sun: item.data?.sun };
  });
  Assets.loader('picture', async (item, get): Promise<Flat> => ({ item, color: await texture(await get('color'), item.files.color, { srgb: true }), glow: item.files.glow ? await texture(await get('glow'), item.files.glow, { srgb: true }) : null, size: item.data?.size ?? [1, 1], nits: item.data?.nits ?? 120 }));
}
