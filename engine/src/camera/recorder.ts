import { type ComputePass, Gpu, type Uniforms } from '../gpu/gpu.ts';
import type { PerspectiveCamera } from 'three/webgpu';
import { Faces, type Head, type Hides } from './faces.ts';
import { bendOf, type Shape, slopes, TV } from './frame.ts';
import type { CameraModel } from './models.ts';
import * as S from './shaders.ts';

/** What the renderer hands over: scene light (linear, times `preExposure`), distance along the view axis, and motion. */
export interface Take {
  color: GPUTexture;
  /** rgba32float: xy = way back to where the point was in the last picture, in pixels of this texture; w = metres along the view axis. */
  motion: GPUTexture;
  /** How much wider than the lens the scene was rendered (1.1 = 10% margin all round for distortion and blur). */
  overscan: number;
  preExposure: number;
  /** Pictures a second that this camera gets. Among several on one screen, and in the corner of a picture, that may be every other one of what its machine would take: `motion` then spans twice the time, but the shutter is open no longer than ever. */
  rate: number;
  /** Hot air over the ground, 0..1, and how far the camera looks up, in radians. */
  heat?: number;
  pitch?: number;
  /** Whose faces are not to be shown, and how: the heads, the camera that sees them, the G-buffer's ids and the material table that says which of them are faces. */
  faces?: { heads: readonly Head[]; as: Hides; camera: PerspectiveCamera; ids: GPUTexture; mats: GPUBuffer };
}

/** The camera's settings for one picture, decided by its own electronics. */
export interface Settings {
  /** Light multiplier: scene cd/m2 to video level. */
  exposure: number;
  /** Total gain in use, dB. */
  gain: number;
  /** Red, green, blue balance. */
  balance: [number, number, number];
  aperture: number;
  /** Focal length in mm. */
  focal: number;
  /** Focus distance in metres. */
  focus: number;
  /** Field of view in radians across a 4:3 picture; what another shape shows of it: `slopes` in frame.ts. */
  fov: number;
  shutter: number;
  /** Extra tape damage 0..1. */
  damage: number;
}

const MHZ = 13.5;

const biquad = (f: number, q: number) => {
  const w = (2 * Math.PI * Math.min(f, 6.2)) / MHZ, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a;
  return { b0: (1 - c) / 2 / n, b1: (1 - c) / n, a1: (-2 * c) / n, a2: (1 - a) / n };
};
const onePole = (f: number) => 1 - Math.exp((-2 * Math.PI * f) / MHZ);
/** Lens scatter as a sum of wider and wider blurs: the wide tail is what veils night scenes around lamps. The share of what is left that each keeps for itself. */
const SCATTER = [0.42, 0.36, 0.34, 0.36, 0.42, 0.55, 1];
/** The same for pixels that are finer (+) or coarser (-) by so many halvings: light strays as far on the lens as ever, whatever it is drawn with. */
function scattered(by: number): number[] {
  const each: number[] = [], k = Math.min(1, Math.abs(by)), last = SCATTER.length - 1; let left = 1; for (const own of SCATTER) { each.push(left * own); left *= 1 - own; }
  const moved = each.map(() => 0); each.forEach((w, i) => { moved[i] += w * (1 - k); moved[Math.min(last, Math.max(0, i + Math.sign(by)))] += w * k; });
  left = 1; return moved.map((w, i) => { const own = i === last || left <= w ? 1 : w / left; left -= w; return own; });
}
/** Lines and samples of the shape everything here was measured in, and how near to its edges a second picture stands. */
const LINES = TV.lines, SAMPLES = TV.samples;
type Pair = readonly [number, number];
export interface Place { top: Pair; foot: Pair; y: Pair }
const EDGES: Place = { top: [0.045, 1 - 0.045], foot: [0.045, 1 - 0.045], y: [0.045, 1 - 0.045] };

export class Recorder {
  /** The finished picture, RGB. As many samples and lines as its shape has; another texture after `resize`. */
  picture!: GPUTexture;
  /** Text and captions burned in by the camera or the studio (premultiplied RGBA), sample by sample. */
  titles!: GPUTexture;
  /** What shape it records. */
  shape: Shape = TV;
  /**
   * A tape's line does not reach the edges of its picture, and a film has the rounded rim of its gate. Whoever watches it in a window has a television in front of him, which hides
   * both: then the picture runs on to the very edge.
   */
  open = false;
  private t: Record<string, GPUTexture> = {};
  private glare: GPUTexture[] = [];
  private glareUp: GPUTexture[] = [];
  private glareU: Uniforms<{ own: number; below: number }>[] = [];
  private p: Record<string, ComputePass> = {};
  private faces: Faces;
  private samp: GPUSampler;
  private columns!: GPUBuffer;
  private meterBuf: GPUBuffer;
  private meterFree: GPUBuffer[];
  /** By the format of what is drawn on: the canvas, a texture for a clip. */
  private present = new Map<GPUTextureFormat, GPURenderPipeline>();
  private presentU: GPUBuffer;
  /** What has been shown there before: a divided screen and its clip take turns between two targets, and a cut between two pictures. */
  private shown = new Map<GPURenderPipeline, WeakMap<GPUTexture, GPUBindGroup>>();
  private u;
  private flip = 0;
  /** Latest light-meter reading: 32x24 cells of 8 numbers (see METER) over the 4:3 middle of the picture, or undefined before the first one arrives. */
  meter?: Float32Array;
  /** The exposure that reading was taken with. */
  meterExposure = 0;
  /** Number of the picture it was taken from. */
  meterIndex = -1;
  private lastExposure = 0;
  /** Readings take turns in these: whoever sees another list than last time knows that there is news. */
  private sheets = [0, 1, 2, 3].map(() => new Float32Array(32 * 24 * 8)); private sheet = 0; // one more than can be on their way: three that come at once must not end with the list he knows
  private gpu: Gpu;
  /** Makes what has the size of the light passes, and what has that of the tape. */
  private anew: (fn: () => void) => void;
  private tape: (fn: () => void) => void;
  /** What only some machines need: a tape its fields, an old tube what it still glows with. Next to nothing for the others. */
  private extras: (fn: () => void) => void;
  private has = { samples: 0, lines: 0, tape: false, tube: false };
  /** Its picture has just been made anew, and nothing has been recorded in it: it cannot be shown, whoever's turn it is. */
  blank = true;
  private model: CameraModel;
  /** Pixels of the light passes, and how many a television would get: what is measured in pixels is measured there. */
  private size: readonly [number, number] = [0, 0];
  private tv: readonly [number, number];

  constructor(gpu: Gpu, model: CameraModel, tv: readonly [number, number], canvasFormat: GPUTextureFormat) {
    this.gpu = gpu; this.anew = gpu.renewable(); this.tape = gpu.renewable(); this.extras = gpu.renewable();
    this.model = model; this.tv = tv;
    const d = gpu.device;
    const u = (this.u = {
      dof: gpu.uniforms('dof', { size: [...tv], focus: 5, k: 0, maxR: 22, count: 240, frame: 0, aspect: 1 }),
      blur: gpu.uniforms('blur', { size: [...tv], shutter: 1, frame: 0, taps: 128, pad: 0 }),
      meter: gpu.uniforms('meter window', { at: [0, 0], cell: [22, 20], overscan: 1, aspect: 4 / 3, bend: 0 }),
      lens: gpu.uniforms('lens', { aspect: 4 / 3, overscan: 1, k1: 0, k2: 0, keep: 0, fringe: 0, scatter: 0, ghost: 0, tan2: 0, vignette: 0, exposure: 1, heat: 0, filterTint: [1, 1, 1], cells: 10, tan: 1, pitch: 0, time: 0 }),
      elec: gpu.uniforms('elec', { balance: [1, 1, 1], frame: 0, chips: 1, shot: 0, read: 0, well: 3, pattern: 0, colorNoise: 1, smear: 0, dark: 0, lag: 0, comet: 0, knee: 0.8, kneeSlope: 0.2, whiteClip: 1.05, pedestal: 0, gamma: 0.45, toe: 4.5, toeEnd: 0.018, saturation: 1, night: 0 }),
      field: gpu.uniforms('field', { inset: [0, 0, 0, 0], shape: 1.3333, border: 1, flip: 0, parity: 0, detailH: 0, detailV: 0, detailClip: 0.12, coring: 0.012, detailWidth: 2, whiteClip: 1.06 }),
      tape: gpu.uniforms('tape', { lp: [0, 0], lpA: [0, 0], frame: 0, emph: 3, emphA: 0.056, playA: 0.7, peak: 0.5, noise: 0, darkClip: -0.6, brightClip: 1.9, streak: 0, chromaA: 0.2, chromaNoise: 0, chromaNoiseA: 0.06, phase: 0, jitter: 0, wobble: 0, wander: 0, bend: 0, switchLines: 0, switchShift: 0, dropouts: 0, dropLevel: 1, blankL: 0, blankR: 0, lagY: 0, lagC: 0, hiss: 0.75, perField: 262.5 }),
      play: gpu.uniforms('play', { parity: 0, comb: 0.5, comb2: 0.05, weave: 1, contrast: 1, bright: 0, color: 1, lines: 0.25 }),
      film: gpu.uniforms('film', { balance: [1, 1, 1], frame: 0, time: 0, contrast: 1, base: 0.05, white: 0.9, mono: 1, grain: 0.1, grainSize: 2, halation: 0, weave: 0, flicker: 0, dust: 0, scratch: 0, gate: 5, saturation: 1, area: 1 }),
      copy: gpu.uniforms('copy', { quant: 0.03, slope: 0.15, dead: 0.17, panic: 0.03, keep: 1, overscan: 1, aspect: 4 / 3, bend: 0 }),
    });
    this.samp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.meterBuf = gpu.buffer('meter', 32 * 24 * 32);
    this.meterFree = [0, 1, 2].map(() => gpu.buffer('meter back', 32 * 24 * 32, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ));
    this.glareU = SCATTER.map((own, i) => { const g = gpu.uniforms('glareU' + i, { own, below: 1 - own }); g.upload(); return g; });
    this.p = {
      dof: gpu.pass('dof', S.DOF(u.dof.wgsl('DofU'))), tiles: gpu.pass('tiles', S.TILES), tilesNear: gpu.pass('tilesNear', S.TILES_NEAR),
      blur: gpu.pass('blur', S.BLUR(u.blur.wgsl('BlurU'))), down: gpu.pass('glareDown', S.GLARE_DOWN), up: gpu.pass('glareUp', S.GLARE_UP),
      expose: gpu.pass('expose', S.EXPOSE(u.lens.wgsl('LensU'))), columns: gpu.pass('columns', S.COLUMNS), meter: gpu.pass('meter', S.METER(u.meter.wgsl('MeterU'))),
      elec: gpu.pass('electronics', S.ELECTRONICS(u.elec.wgsl('ElecU'))), field: gpu.pass('field', S.FIELD(u.field.wgsl('FieldU'))),
      tape: gpu.pass('tape', S.TAPE(u.tape.wgsl('TapeU'))), play: gpu.pass('playback', S.PLAYBACK(u.play.wgsl('PlayU'))), film: gpu.pass('film', S.FILM(u.film.wgsl('FilmU'))),
      copy: gpu.pass('copy', S.COPY(u.copy.wgsl('CopyU'))), deblock: gpu.pass('deblock', S.DEBLOCK(u.copy.wgsl('CopyU'))),
    };
    this.present.set(canvasFormat, this.onto(canvasFormat));
    this.faces = new Faces(gpu, u.lens.wgsl('LensU'));
    this.presentU = gpu.own(d.createBuffer({ label: 'present', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  }

  /**
   * Makes everything that has the size of the picture: for the first time, or anew for another shape, and what was there goes back to the card. No shader is compiled for it, and the machine remembers what it knew.
   * Where only the light changes, the tape runs on: its last pictures stay, and so does the sheet others write their titles on.
   */
  resize(shape: Shape, size: readonly [number, number]): void {
    const { gpu } = this, [rw, rh] = size, { samples, lines } = shape, T = (n: string, w: number, h: number, f: GPUTextureFormat = 'rgba16float') => (this.t[n] = gpu.texture(n, w, h, f)), tiles = [Math.ceil(rw / 20), Math.ceil(rh / 20)] as const, runs = !!this.picture && samples === this.shape.samples && lines === this.shape.lines;
    this.shape = shape; this.size = size;
    this.anew(() => {
      T('focused', rw, rh); T('shuttered', rw, rh); T('tilesA', ...tiles); T('tilesB', ...tiles); let w = rw, h = rh; this.glare = []; this.glareUp = [];
      for (let i = 0; i < SCATTER.length; i++) { w = Math.max(4, w >> 1); h = Math.max(3, h >> 1); this.glare.push(gpu.texture('glare' + i, w, h, 'rgba16float')); this.glareUp.push(gpu.texture('glareUp' + i, w, h, 'rgba16float')); }
    });
    if (runs) return;
    this.tape(() => {
      for (const n of ['photo', 'video', 'master', 'coded', 'ref0', 'ref1']) T(n, samples, lines);
      this.picture = T('picture', samples, lines); this.blank = true;
      this.titles = gpu.texture('titles', samples, lines, 'rgba8unorm', { usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    });
    this.equip(); this.fresh = true; // nothing has been recorded in this shape yet
  }
  private equip(): void {
    const { samples, lines } = this.shape, { film, sensor } = this.model, tape = !film, tube = tape && sensor.lag > 0, h = this.has; if (h.samples === samples && h.lines === lines && h.tape === tape && h.tube === tube) return; this.has = { samples, lines, tape, tube }; this.fresh = true;
    this.extras(() => {
      for (const n of ['field', 'play0', 'play1']) this.t[n] = this.gpu.texture(n, tape ? samples : 1, tape ? lines / 2 : 1, 'rgba16float'); for (const n of ['lag0', 'lag1']) this.t[n] = this.gpu.texture(n, tube ? samples : 1, tube ? lines : 1, 'rgba16float');
      this.columns = this.gpu.buffer('columns', (tape ? samples : 1) * 16);
    });
  }

  /** The next picture comes from another place: nothing of the last one stays in the tube, in the comb filter or in the copy. */
  cut(): void { this.fresh = true; this.faces.cut(); }
  private fresh = true;
  /** 1 while the infra-red mode is on. */
  night = 0;
  private inset: { texture: GPUTexture; rect: [number, number, number, number]; border: boolean; on: () => boolean; shown?: () => boolean; mirrored?: () => boolean } | null = null;
  /** In whose corners a second picture stands, in shares of width and height: between which edges at the top and at the foot, and between which lines. Whoever writes on the picture knows best what is free. */
  place: Place = EDGES;
  /** The camera with this picture is gone; one that has taken its place meanwhile stays. */
  dropInset(texture: GPUTexture): void { if (this.inset?.texture === texture) this.inset = null; }
  /** Another camera's picture in a corner, mixed in before the tape. `size` is its share of a television's width, and it is as large in every window; an upright one gives it two fifths of its width at most. */
  setInset(o: { texture: GPUTexture; corner: () => 'tl' | 'tr' | 'bl' | 'br'; size: number; border: boolean; on: () => boolean; shown?: () => boolean; mirrored?: () => boolean } | null): void {
    if (!o) { this.inset = null; return; }
    const me = this;
    this.inset = { texture: o.texture, get rect(): [number, number, number, number] {
      const c = o.corner(), { aspect } = me.shape, { y: [y0, y1] } = me.place, [x0, x1] = c[0] === 't' ? me.place.top : me.place.foot, w = Math.min(o.size * (TV.aspect / aspect), aspect < TV.aspect ? (x1 - x0) * 0.4 : 1), h = w * (aspect / TV.aspect), x = c[1] === 'l' ? x0 : x1 - w, y = c[0] === 't' ? y0 : y1 - h;
      return [x, y, x + w, y + h];
    }, border: o.border, on: o.on, shown: o.shown, mirrored: o.mirrored };
  }

  setModel(model: CameraModel): void { this.model = model; this.equip(); }
  /** By how many halvings the pixels are finer than a television's, as the scatter of the lens is set for now. */
  private finer = 0;

  /** Looks over the picture before it is taken, and before the air in it is lit: how fast things move in each tile of 20 pixels and around it, and how near and how far they are. */
  scout(enc: GPUCommandEncoder, motion: GPUTexture): GPUTexture {
    const { p, t } = this, size = [t.tilesA.width, t.tilesA.height]; p.tiles.run(enc, { motion, dst: t.tilesA }, size); p.tilesNear.run(enc, { tiles: t.tilesA, dst: t.tilesB }, size); return t.tilesB;
  }

  /** Records one picture; `scout` has looked it over. `index` counts pictures; `time` is in seconds. */
  record(enc: GPUCommandEncoder, shot: Take, set: Settings, index: number, time: number): void {
    this.equip(); this.blank = false; // a game may turn the machine it uses into another one
    const { u, p, t, model } = this, { lens, sensor, electronics: el } = model;
    this.lastExposure = set.exposure; const open = Math.min(1, set.shutter * shot.rate); // for this share of the time since its last picture light came in: what moves is smeared over as much of its way
    const fresh = this.fresh; this.fresh = false; if (fresh) this.skip = true;
    const [rw, rh] = this.size, { aspect, samples, lines } = this.shape, S0 = [rw, rh], S1 = [samples, lines], tan = Math.tan(set.fov / 2), { y: high } = slopes(this.shape, set.fov);
    // How many times finer than in the picture that fills a television a pixel is on the sensor, down the picture; and whether there are enough of them for many samples to be seen.
    const finer = (tan * 0.75 * rh) / (high * this.tv[1]), fine = rw * rh > 3e5;
    // Circle of confusion radius in rendered pixels: A*f*(1/focus - 1/z), A = f/N.
    const focalM = set.focal / 1000, k = ((focalM / set.aperture) * focalM * 0.5) / (lens.sensor / 1000) * ((this.tv[0] * finer) / shot.overscan);
    let img = shot.color;
    const worst = k * Math.max(1 / set.focus, Math.abs(1 / set.focus - 1 / 0.6));
    if (worst > 0.7) {
      u.dof.set({ size: [rw, rh], count: fine ? 240 : 90, focus: set.focus, k, frame: index, maxR: 24, aspect: (rw / rh) / aspect }).upload();
      p.dof.run(enc, { U: u.dof.buffer, src: img, motion: shot.motion, tiles: t.tilesB, dst: t.focused }, S0);
      img = t.focused;
    }
    u.blur.set({ size: [rw, rh], taps: fine ? 128 : 32, shutter: open, frame: index }).upload();
    p.blur.run(enc, { U: u.blur.buffer, src: img, motion: shot.motion, tiles: t.tilesB, dst: t.shuttered }, S0);
    img = t.shuttered;
    const by = Math.log2(finer); if (Math.abs(by - this.finer) > 0.01) { this.finer = by; scattered(by).forEach((own, i) => this.glareU[i].set({ own, below: 1 - own }).upload()); }
    for (let i = 0; i < 7; i++) p.down.run(enc, { src: i ? this.glare[i - 1] : img, samp: this.samp, dst: this.glare[i] }, [this.glare[i].width, this.glare[i].height]);
    for (let i = 5; i >= 0; i--) p.up.run(enc, { U: this.glareU[i].buffer, src: this.glare[i], below: i === 5 ? this.glare[6] : this.glareUp[i + 1], samp: this.samp, dst: this.glareUp[i] }, [this.glare[i].width, this.glare[i].height]);
    const wideness = Math.min(1, tan / Math.tan((lens.fov * Math.PI) / 360)), bend = bendOf(lens, set.fov);
    const gain = 10 ** (set.gain / 20);
    u.lens.set({ // bent, tinted and darkened by how far it is from the middle to the corner of what is seen
      aspect, overscan: shot.overscan, k1: bend, k2: bend * 0.25, keep: 0, fringe: lens.fringe, scatter: lens.scatter, ghost: lens.ghost,
      tan2: tan * tan * 1.56 * 0.6, vignette: lens.vignette * (0.4 + 0.6 * wideness), exposure: set.exposure / shot.preExposure,
      // How far light strays in turbulent air over hot ground: about 85 microradians after 300 m. Its eddies are about 12 cm wide, half way out.
      heat: ((shot.heat ?? 0) * 1.15e-5) / high, cells: Math.min(45, Math.max(3, (high * set.focus * 0.5) / 0.12)), tan: high, pitch: shot.pitch ?? 0, time: time % 600,
    }).upload();
    p.expose.run(enc, { U: u.lens.buffer, src: img, glare: this.glareUp[0], wide: this.glareUp[3], samp: this.samp, dst: t.photo, motion: shot.motion }, S1);
    const f = shot.faces, hides = f ? this.faces.plan(f.heads, f.as, f.camera, this.shape, set.fov, bend, open, index) : 0; if (f && hides) this.faces.count(enc, u.lens.buffer, f.ids, f.mats, t.photo);
    // The light meter looks at the middle, as much of it as a television would show: a wide window does not darken the picture because of the sky beside it.
    const mw = aspect > TV.aspect ? (samples * TV.aspect) / aspect : samples, mh = aspect > TV.aspect ? lines : (lines * aspect) / TV.aspect, cell = [Math.floor(mw / 32), Math.floor(mh / 24)];
    u.meter.set({ at: [Math.floor((samples - mw) / 2), Math.floor((lines - mh) / 2)], cell, overscan: shot.overscan, aspect, bend }).upload();
    p.meter.run(enc, { U: u.meter.buffer, photo: t.photo, cells: this.meterBuf, motion: shot.motion }, [32, 24]);
    if (model.film) {
      const f = model.film;
      u.film.set({ balance: set.balance, frame: index, time, contrast: f.contrast, base: f.base, white: f.white, mono: +f.mono, grain: f.grain, grainSize: f.grainSize, halation: f.halation, weave: f.weave, flicker: f.flicker, dust: f.dust, scratch: f.scratch, saturation: el.saturation, gate: this.open ? -20 : 5, area: (samples * lines) / (SAMPLES * LINES) }).upload();
      if (hides) this.faces.film(enc, t.photo, t.video);
      p.film.run(enc, { U: u.film.buffer, photo: hides ? t.video : t.photo, halo: this.glareUp[1], titles: this.titles, samp: this.samp, dst: t.master }, S1);
      this.copy(enc, shot, index, set.fov);
      return;
    }
    p.columns.run(enc, { photo: t.photo, columns: this.columns }, [samples], [16]);
    const e0 = sensor.electrons / gain, lagA = this.flip ? t.lag0 : t.lag1, lagB = this.flip ? t.lag1 : t.lag0;
    u.elec.set({
      balance: set.balance, frame: index, chips: sensor.chips, shot: 1 / e0, read: sensor.read / e0, well: Math.max(1.15, sensor.well / Math.sqrt(gain)), pattern: 0.0006 * gain, colorNoise: sensor.colorNoise,
      night: this.night, smear: sensor.smear, dark: 0.00015 * gain, lag: fresh ? Math.min(1e-6, sensor.lag) : sensor.lag, /* the first picture after a cut glows with nothing, but the next one with this */ comet: fresh ? 0 : sensor.comet, knee: el.knee, kneeSlope: el.kneeSlope, whiteClip: el.whiteClip, pedestal: el.pedestal, gamma: el.gamma, saturation: el.saturation * (1 - el.dusk * Math.min(1, Math.max(0, (set.gain - 8) / 16))),
    }).upload();
    p.elec.run(enc, { U: u.elec.buffer, photo: t.photo, columns: this.columns, lagIn: lagA, lagOut: lagB, dst: t.video }, S1);
    const parity = index & 1, tp = model.tape!;
    const box = this.inset, ins = box && (box.shown ?? box.on)() ? box : null; // whoever writes makes room for it as soon as it is on; it is shown when it has something to show
    u.field.set({ inset: ins ? ins.rect : [0, 0, 0, 0], shape: aspect === TV.aspect ? 1.3333 : aspect, border: ins?.border ? 1 : 0, flip: ins?.mirrored?.() ? 1 : 0, parity, detailH: el.detail[0], detailV: el.detail[1], detailWidth: el.detailWidth, whiteClip: el.whiteClip }).upload();
    p.field.run(enc, { U: u.field.buffer, video: t.video, titles: this.titles, inset: ins?.texture ?? t.tilesA, dst: t.field, F: this.faces.box, level: this.faces.level }, [samples, lines / 2]);
    const q = biquad(tp.luma * 1.12, 0.78), late = MHZ / (0.78 * Math.PI * tp.luma * 1.12) + 0.5, bad = 1 + set.damage * 6;
    u.tape.set({
      lp: [q.b0, q.b1], lpA: [q.a1, q.a2], frame: index, playA: onePole(Math.max(1.7, tp.luma * 1.05)), peak: tp.peak, noise: tp.noise * 3.4 * Math.sqrt(bad), streak: tp.noise * tp.streak, hiss: tp.hiss,
      chromaA: onePole(tp.chroma * 1.9), chromaNoise: tp.chromaNoise * Math.sqrt(bad), chromaNoiseA: onePole(0.16 + tp.chroma * 0.2), phase: tp.phase * Math.sqrt(bad),
      jitter: tp.jitter * bad, wobble: tp.wobble * bad, wander: tp.wander * Math.sqrt(bad), bend: tp.bend * bad, switchLines: tp.switchLines * (1 + set.damage), switchShift: tp.switchShift,
      // A longer line takes more tape: flakes are missing as often per second of signal, not per line.
      dropouts: tp.dropouts * bad * bad * (samples / SAMPLES), dropLevel: 1.6, blankL: this.open ? -1e3 : tp.border[0], blankR: this.open ? -1e3 : tp.border[1], perField: (262.5 * lines) / LINES,
      // Both filters are taken back out; what is left between them is chromaDelay. A smeared edge is seen where its filter peaks.
      lagY: Math.round(late), lagC: Math.max(0, Math.round(2 / onePole(tp.chroma * 1.9) - 2 + Math.round(late) - late - tp.chromaDelay)),
    }).upload();
    const now = this.flip ? t.play0 : t.play1, before = this.flip ? t.play1 : t.play0;
    p.tape.run(enc, { U: u.tape.buffer, field: t.field, dst: now }, [lines / 2], [64]);
    u.play.set({ parity, comb2: fresh ? 0 : 0.045, weave: fresh ? 0 : 1, lines: tp.lines, bright: tp.lift, contrast: 1 - tp.lift * 0.9 }).upload();
    p.play.run(enc, { U: u.play.buffer, now, before, dst: t.master }, S1);
    this.copy(enc, shot, index, set.fov);
    this.flip ^= 1;
  }

  private copyFlip = 0;
  private skip = false;
  private copy(enc: GPUCommandEncoder, shot: Take, index: number, fov: number): void {
    const { u, p, t } = this, c = this.model.copy, S1: [number, number] = [this.shape.samples, this.shape.lines];
    if (!(c.quant > 0)) { enc.copyTextureToTexture({ texture: t.master }, { texture: this.picture }, S1); this.skip = true; return; } // nobody has copied it: this is the tape itself
    const before = this.copyFlip ? t.ref0 : t.ref1, after = this.copyFlip ? t.ref1 : t.ref0;
    this.copyFlip ^= 1;
    u.copy.set({ quant: Math.max(0.002, c.quant), slope: c.slope, keep: index === 0 || this.skip ? 0 : c.keep, overscan: shot.overscan, aspect: this.shape.aspect, bend: bendOf(this.model.lens, fov) }).upload();
    this.skip = false;
    p.copy.run(enc, { U: u.copy.buffer, src: t.master, before, motion: shot.motion, samp: this.samp, dst: t.coded }, S1);
    p.deblock.run(enc, { U: u.copy.buffer, src: t.coded, dst: after, picture: this.picture }, S1);
  }

  /** Starts copying the light meter back; `meter` updates a couple of pictures later, like a real servo's delay. */
  readMeter(enc: GPUCommandEncoder, index: number): (() => Promise<void>) | undefined {
    const b = this.meterFree.pop();
    if (!b) return;
    enc.copyBufferToBuffer(this.meterBuf, 0, b, 0, 32 * 24 * 32);
    const exposure = this.lastExposure;
    return async () => {
      try { await b.mapAsync(GPUMapMode.READ); } catch (e) { if ((e as Error).name === 'AbortError') return; throw e; } // this camera was taken away while its meter was still being read
      if (index > this.meterIndex) { // nobody promises that they come back in their order: an older one says nothing new
        this.meterExposure = exposure; this.meterIndex = index; const to = (this.meter = this.sheets[(this.sheet = (this.sheet + 1) % this.sheets.length)]!); to.set(new Float32Array(b.getMappedRange()));
      }
      b.unmap();
      this.meterFree.push(b);
    };
  }

  /**
   * Puts the picture on all of the target. Where that has another shape, because a window has just been pulled and the next picture is still to come, it is stretched for that moment.
   * `part`: only on these pixels of it, one of several; the first of them clears what is left between them. `picture`: another one than the latest.
   */
  show(enc: GPUCommandEncoder, target: GPUTexture, fade = 1, part: { at: readonly [number, number, number, number]; first: boolean; picture?: GPUTexture } | null = null): void {
    const d = this.gpu.device, { samples, lines } = this.shape, [x, y, w, h] = part?.at ?? [0, 0, target.width, target.height], picture = part?.picture ?? this.picture, { format } = target;
    d.queue.writeBuffer(this.presentU, 0, new Float32Array([x, y, w, h, samples, lines, fade, 0])); let to = this.present.get(format); if (!to) this.present.set(format, (to = this.onto(format)));
    let all = this.shown.get(to); if (!all) this.shown.set(to, (all = new WeakMap())); let bound = all.get(picture);
    if (!bound) all.set(picture, (bound = d.createBindGroup({ layout: to.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.presentU } }, { binding: 1, resource: picture.createView() }] })));
    const r = enc.beginRenderPass({ label: 'present', colorAttachments: [{ view: target.createView(), loadOp: part && !part.first ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    if (part) r.setScissorRect(x, y, w, h); r.setPipeline(to); r.setBindGroup(0, bound); r.draw(3); r.end();
  }
  private onto(format: GPUTextureFormat): GPURenderPipeline { const d = this.gpu.device, m = d.createShaderModule({ label: 'present', code: S.PRESENT }); return d.createRenderPipeline({ label: 'present', layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format }] } }); }
}
