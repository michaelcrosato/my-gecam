import { modelNormalMatrix, modelWorldMatrixInverse, renderGroup, uniform } from 'three/tsl';
import { type BufferAttribute, type BufferGeometry, type Camera, type InstancedMesh, type InterleavedBufferAttribute, type Material, type Matrix4, Mesh, type Object3D, type Scene, type Texture, type WebGPURenderer } from 'three/webgpu';

/**
 * Draws again what is as it was in the last picture, straight from what the card has already. For every single thing three.js looks up its shader, asks some twenty values for news, compares them with what it sent last and
 * looks through forty properties of its material; in a house of two hundred things that is most of the processor's time for a picture, and all but ten of them have not moved. So there are three ways:
 *
 *   again   nothing is asked and nothing sent. For what has stood in one place for two pictures (the second tells the shutter that it does not move any more) and has the same shape, material and pictures as before, down to
 *           every value that its shader asks of thing and material.
 *   moved   its values are worked out and sent, but nobody looks for another shader. For what has only moved, or shines brighter, and for bodies with a skeleton.
 *   whole   three.js' own way (`renderObject`): the first time, and when shape, material or number of copies is another one; always for whoever wants to be called before or after.
 *
 * Values that are the same for all things, the camera's above all, belong into the `renderGroup` of three.js: they are sent once for each picture. A `uniform()` in no group is kept for each thing by itself, and whoever has one
 * is taken for something that may always have changed; so is whoever asks a thing for something that has not been made known with `ofThing`.
 */
export class StillDraws {
  private renderer: any;
  private known = new WeakMap<Object3D, Draw[]>();
  /** Values of materials, looked at once for each picture. */
  private looks = new WeakMap<Material, Look>();
  private kinds = new WeakMap<object, Kind>();
  /** In which picture the values that all share were sent last, for each set of them. */
  private sent = new WeakMap<object, number>();
  /** Values that say nothing new as long as a thing stands still. */
  private calm: Set<unknown>;
  /** How often shapes and pictures have been taken off the card. Whoever drew something before that looks once more whether all of his is still there. */
  private losses = 0;
  private readonly lost = (): void => { this.losses++; };
  private heard = new WeakSet<object>();
  private hears(x: { addEventListener(type: 'dispose', f: () => void): void }): void { if (!this.heard.has(x)) { this.heard.add(x); x.addEventListener('dispose', this.lost); } }
  /** Everything goes three.js' own way: for tests, which hold the two against each other. */
  whole = false;
  /** Of the last picture: how many went which way. */
  readonly stats = { again: 0, moved: 0, whole: 0 };
  /** Where a thing was in the last picture of the camera that is drawing now. */
  private was: (o: Object3D) => Matrix4 | undefined;

  constructor(renderer: WebGPURenderer, calm: readonly unknown[], was: (o: Object3D) => Matrix4 | undefined) { this.renderer = renderer; this.calm = new Set([modelNormalMatrix, modelWorldMatrixInverse, ...calm]); this.was = was; }

  /** For `Renderer.setRenderObjectFunction`, for as long as the G-buffer is drawn. */
  readonly draw = (object: Object3D, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: any, lights: unknown, clipping: unknown, pass: string | null): void => {
    const r = this.renderer, context = r._currentRenderContext, list = this.known.get(object); let d: Draw | undefined; if (list) for (const x of list) if (x.group === group && x.context === context) { d = x; break; }
    if (d?.ro && !this.whole && same(d, object, geometry, material)) {
      const { ro } = d, stands = this.stands(d, object, material, camera); if (stands || object.matrixWorld.determinant() < 0 === d.turned) {
      ro.camera = camera; ro.group = group; // three.js keeps one of each for all cameras, and for all parts of a thing that have the same material, and asks it whose picture this is and which part
      if (stands) {
        const id = r._nodes.nodeFrame.renderId; for (const g of d.shared) if (this.sent.get(g) !== id) { r._nodes.updateForRender(ro); r._bindings.updateSharedForRender(ro); for (const s of d.shared) this.sent.set(s, id); break; }
        this.stats.again++;
      } else { if (d.fed) r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); r._bindings.updateForRender(ro); this.remember(d, object, material, camera); this.stats.moved++; }
      r.backend.draw(ro, r.info); return;
      }
    }
    r.renderObject(object, scene, camera, geometry, material, group, lights, clipping, pass); this.stats.whole++;
    const mesh = object as Mesh; if (!mesh.isMesh || (mesh as any).isBatchedMesh || mesh.morphTargetInfluences?.length || object.onBeforeRender !== NOTHING || object.onAfterRender !== DONE) { if (d) d.ro = null; return; } // what such a function has changed must not be kept for when it is gone
    // What that has left behind is used from the next picture on.
    const ro = r._objects.get(object, material, scene, camera, lights, context, clipping, pass), kind = this.kind(ro); if (kind.called || !r._pipelines.isReady(ro)) return;
    if (!d) { d = { group, context, at: new Float64Array(16), versions: [], shown: [], laid: [], told: [] } as unknown as Draw; if (list) list.push(d); else this.known.set(object, [d]); }
    const im = object as InstancedMesh, groups = ro.getBindings() as Bound[], lists = listed(geometry); if (im.isInstancedMesh) { lists.push(im.instanceMatrix); if (im.instanceColor) lists.push(im.instanceColor); }
    if (d.ro !== ro) { const gone = ro.onDispose, mine = d; ro.onDispose = (): void => { if (mine.ro === ro) mine.ro = null; gone?.(); }; } // whatever it was made of has been taken away
    Object.assign(d, { ro, kind, geometry, material, version: material.version, row: material.userData.gid, side: material.side, writes: writesOf(material), name: object.userData.gid, count: im.count, color: im.instanceColor, matrices: im.instanceMatrix, lists, start: geometry.drawRange.start, end: geometry.drawRange.count,
      shared: groups.filter((g) => g.bindings.some((b) => b.isNodeUniformsGroup && b.groupNode.shared)), pictures: [...new Set(groups.flatMap((g) => g.bindings.filter((b) => b.isSampledTexture).map((b) => b.texture!)))] });
    this.hears(geometry); for (const t of d.pictures) this.hears(t); this.remember(d, object, material, camera);
  };

  /** What it was like when its values were last sent. Written over what was remembered before: no lists are made here. */
  private remember(d: Draw, o: Object3D, m: Material, camera: Camera): void {
    const M = o.matrixWorld.elements, P = this.was(o)?.elements ?? M, { at, kind, lists, versions, pictures, shown, laid } = d; let rests = kind.still; for (let i = 0; i < 16; i++) { at[i] = M[i]; if (M[i] !== P[i]) rests = false; } d.rests = rests; d.fed = false; d.losses = this.losses; d.camera = camera;
    for (let i = 0; i < lists.length; i++) versions[i] = lists[i]!.version; for (let i = 0; i < pictures.length; i++) shown[i] = pictures[i]!.version;
    if (kind.bent) for (let i = 0, k = 0; i < pictures.length; i++, k += 7) { const { offset: a, repeat: b, center: c, rotation } = pictures[i]!; laid[k] = a.x; laid[k + 1] = a.y; laid[k + 2] = b.x; laid[k + 3] = b.y; laid[k + 4] = rotation; laid[k + 5] = c.x; laid[k + 6] = c.y; }
    d.turned = o.matrixWorld.determinant() < 0; if (kind.things.length) tell(o, kind.things, d.told); const look = this.look(m, kind); d.look = look; d.seen = look.version;
  }
  /** Is all of it on the card already? */
  private stands(d: Draw, o: Object3D, m: Material, camera: Camera): boolean {
    if (d.losses !== this.losses) { d.fed = true; return false; } const { lists, versions } = d; for (let i = 0; i < lists.length; i++) if (lists[i]!.version !== versions[i]) { d.fed = true; return false; }
    if (!d.rests) return false; const M = o.matrixWorld.elements, { at, pictures, shown, laid, told, kind } = d;
    for (let i = 0; i < 16; i++) if (at[i] !== M[i]) return false;
    if (d.camera !== camera) { const P = this.was(o)?.elements; if (P) for (let i = 0; i < 16; i++) if (P[i] !== M[i]) return false; d.camera = camera; } // since the last picture of this one, which may be older, it has moved
    for (let i = 0; i < pictures.length; i++) if (pictures[i]!.version !== shown[i]) return false;
    if (kind.bent) for (let i = 0, k = 0; i < pictures.length; i++, k += 7) { const { offset: a, repeat: b, center: c, rotation, matrixAutoUpdate: own } = pictures[i]!; if (!own /* somebody writes it himself, and tells nobody */ || a.x !== laid[k] || a.y !== laid[k + 1] || b.x !== laid[k + 2] || b.y !== laid[k + 3] || rotation !== laid[k + 4] || c.x !== laid[k + 5] || c.y !== laid[k + 6]) return false; }
    if (kind.things.length) { const now = tell(o, kind.things, SCRATCH); if (now.length !== told.length) return false; for (let i = 0; i < told.length; i++) if (now[i] !== told[i]) return false; }
    const look = this.look(m, kind); return look === d.look && look.version === d.seen;
  }

  /** What the shader of a thing asks for, looked at once. */
  private kind(ro: any): Kind {
    const state = ro.getNodeBuilderState(); let k = this.kinds.get(state); if (k) return k; const asks = new Set<string>(), things = new Set<string>(); let still = !ro.getIndirect?.(), bent = false;
    for (const n of state.updateNodes) {
      const often = n.getUpdateType(this.renderer._nodes.nodeFrame); if (n.isUniformGroup || often === 'none' || this.calm.has(n) || n.type === 'ModelNode') continue; const thing = THINGS.get(n as object);
      if (often !== 'object') { if (!n.groupNode?.shared) still = false; } // another value in every picture, for each thing by itself
      else if (n.type === 'MaterialReferenceNode') asks.add(n.property); else if (thing) (thing.startsWith('.') ? asks : things).add(thing); else if (n.value?.isMatrix3) bent = true; /* how a picture is laid over the shape */ else still = false;
    }
    const all = new Set<unknown>(state.updateNodes.flatMap((n: any) => [n, n.node, n.uniformNode, n._uniformNode])); // a reference keeps its value in a node of its own
    for (const g of ro.getBindings() as Bound[]) for (const b of g.bindings) { if (b.isStorageBuffer) still = false; else if (b.isNodeUniformsGroup && !b.groupNode.shared) for (const u of b.uniforms) if (!all.has(u.nodeUniform.node) && THINGS.get(u.nodeUniform.node as object) !== FIXED) still = false; } // a number that somebody may set at any time
    k = { called: state.updateBeforeNodes.length > 0 || state.updateAfterNodes.length > 0, still, bent, asks: [...asks], things: [...things] }; this.kinds.set(state, k); return k;
  }

  /** The values a shader asks of a material: another number as soon as one of them has changed. */
  private look(m: Material, { asks }: Kind): Look {
    const id = this.renderer.info.render.calls; let l = this.looks.get(m); if (l && l.at === id && l.of.has(asks)) return l;
    if (!l || !l.of.has(asks)) { const all = [...new Set([...(l?.asks ?? []), ...asks])]; this.looks.set(m, (l = { asks: all, of: (l?.of ?? new Set()).add(asks), numbers: new Float64Array(all.length * 3).fill(NaN), others: [], version: 0, at: -1 })); }
    l.at = id; const { numbers: N, others: O } = l, all = l.asks; let news = false;
    for (let i = 0, k = 0; i < all.length; i++, k += 3) {
      const key = all[i]!, v = key[0] === '.' ? m.userData[key.slice(1)] : (m as any)[key];
      if (typeof v === 'number') { if (N[k] !== v) { N[k] = v; news = true; } }
      else if (v?.isColor) { if (N[k] !== v.r || N[k + 1] !== v.g || N[k + 2] !== v.b) { N[k] = v.r; N[k + 1] = v.g; N[k + 2] = v.b; news = true; } }
      else if (v?.isVector2) { if (N[k] !== v.x || N[k + 1] !== v.y) { N[k] = v.x; N[k + 1] = v.y; news = true; } }
      else if (O[i] !== v) { O[i] = v; news = true; }
    }
    if (news) l.version++; return l;
  }
}

/** Shape, material, copies: is it the same draw? */
function same(d: Draw, o: Object3D, g: BufferGeometry, m: Material): boolean {
  const im = o as InstancedMesh; if (o.onBeforeRender !== NOTHING || o.onAfterRender !== DONE || d.material !== m || d.version !== m.version || d.side !== m.side || d.writes !== writesOf(m) || d.geometry !== g || d.row !== m.userData.gid || d.name !== o.userData.gid || d.count !== im.count || d.color !== im.instanceColor || d.matrices !== im.instanceMatrix || g.drawRange.start !== d.start || g.drawRange.count !== d.end) return false;
  let i = 0; if (g.index && d.lists[i++] !== g.index) return false; for (const k in g.attributes) if (d.lists[i++] !== watched(g.attributes[k])) return false; return true;
}
type Watched = { version: number };
const watched = (a: BufferAttribute | InterleavedBufferAttribute): Watched => ((a as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as InterleavedBufferAttribute).data : a) as Watched;
/** What three.js notices about a material without being told: it takes another pipeline for it. */
const writesOf = (m: Material): number => (m.colorWrite ? 1 : 0) + (m.depthWrite ? 2 : 0) + (m.depthTest ? 4 : 0);
const listed = (g: BufferGeometry): Watched[] => { const all: Watched[] = g.index ? [g.index] : []; for (const k in g.attributes) all.push(watched(g.attributes[k])); return all; };
const SCRATCH: number[] = [];

/** A number, vector or matrix for shaders that is the same for every thing in a picture: time, wind, what the camera sees. It is sent once and not with each of them. `ours`: behind what three.js has there itself, in every world (`ORDER` in tools/lib/bundle.mjs). */
export const forAll = (value: unknown): any => Object.assign((uniform as any)(value).setGroup(renderGroup), { ours: 1 });
/** One that never changes, but differs from one material to the next, which share a shader all the same. */
export const fixed = (value: unknown): any => ofThing((uniform as any)(value), FIXED);
const FIXED = '';
/** Which value of a thing's `userData` a shader's `uniform().onObjectUpdate(...)` shows, or of its material's with a dot before it. */
const THINGS = new WeakMap<object, string>();
export function ofThing<T extends object>(node: T, key: string): T { THINGS.set(node, key); return node; }
/** Those values as plain numbers: they may be numbers, colours, vectors or a list of these. */
function tell(o: Object3D, keys: readonly string[], out: number[]): number[] { let n = 0; for (let i = 0; i < keys.length; i++) n = put(o.userData[keys[i]!], out, n); out.length = n; return out; }
function put(v: any, out: number[], n: number): number {
  if (v === undefined || v === null) out[n++] = -1e30; else if (typeof v !== 'object') out[n++] = +v; else if (v.isColor) { out[n++] = v.r; out[n++] = v.g; out[n++] = v.b; }
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) n = put(v[i], out, n); else { out[n++] = v.x ?? 0; out[n++] = v.y ?? 0; out[n++] = v.z ?? 0; out[n++] = v.w ?? 0; } return n;
}

interface Bound { bindings: { isNodeUniformsGroup?: boolean; isStorageBuffer?: boolean; isSampledTexture?: boolean; texture?: Texture; groupNode: { shared: boolean }; uniforms: { nodeUniform: { node: unknown } }[] }[] }
/**
 * `called`: something in it wants to be called before or after. `still`: nothing in it is news as long as the thing stands.  `bent`: it asks how its pictures lie.
 * `asks`: what of the material, `things`: what of the thing.
 */
interface Kind { called: boolean; still: boolean; bent: boolean; asks: string[]; things: string[] }
interface Look { asks: string[]; /** Whose questions these are, all together. */ of: Set<readonly string[]>; numbers: Float64Array; others: unknown[]; version: number; at: number }
/** What is remembered of one draw. `rests`: the shutter has been told that it stands still. `fed`: its shape has other numbers. `turned`: it is its own mirror image, and its front is where the back was. */
interface Draw {
  group: unknown; context: unknown; ro: any; /** Whose picture it was drawn into last. */ camera: Camera; kind: Kind; geometry: BufferGeometry; material: Material; version: number; side: number; writes: number; turned: boolean; look: Look; seen: number; row: unknown; name: unknown; shared: Bound[]; told: number[]; fed: boolean; losses: number;
  lists: Watched[]; versions: number[]; pictures: Texture[]; shown: number[]; laid: number[]; color: unknown; matrices: unknown; count: number | undefined; start: number; end: number; at: Float64Array; rests: boolean;
}
const PLAIN = new Mesh(), NOTHING = PLAIN.onBeforeRender, DONE = PLAIN.onAfterRender;
