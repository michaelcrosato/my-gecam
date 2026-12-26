import { type ComputePass, Gpu, type Uniforms } from '../gpu/gpu.ts';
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
  /** Hot air over the ground, 0..1, and how far the camera looks up, in radians. */
  heat?: number;
  pitch?: number;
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
  /** Horizontal field of view in radians. */
  fov: number;
  shutter: number;
  /** Extra tape damage 0..1. */
  damage: number;
}

export const WIDTH = 720;
export const HEIGHT = 480;
const MHZ = 13.5;

const biquad = (f: number, q: number) => {
  const w = (2 * Math.PI * Math.min(f, 6.2)) / MHZ, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a;
  return { b0: (1 - c) / 2 / n, b1: (1 - c) / n, a1: (-2 * c) / n, a2: (1 - a) / n };
};
const onePole = (f: number) => 1 - Math.exp((-2 * Math.PI * f) / MHZ);

export class Recorder {
  /** The finished picture, 720x480 RGB. */
  readonly picture: GPUTexture;
  /** Text and captions burned in by the camera or the studio (premultiplied RGBA, 720x480). */
  readonly titles: GPUTexture;
  private t: Record<string, GPUTexture> = {};
  private glare: GPUTexture[] = [];
  private glareUp: GPUTexture[] = [];
  private glareU: Uniforms<{ own: number; below: number }>[] = [];
  private p: Record<string, ComputePass> = {};
  private samp: GPUSampler;
  private columns: GPUBuffer;
  private meterBuf: GPUBuffer;
  private meterFree: GPUBuffer[];
  private present: GPURenderPipeline;
  private presentU: GPUBuffer;
  private presentBind?: { key: GPUTexture; g: GPUBindGroup };
  private u;
  private flip = 0;
  /** Latest light-meter reading: 32x24 cells of 8 numbers (see METER), or undefined before the first one arrives. */
  meter?: Float32Array;
  /** The exposure that reading was taken with. */
  meterExposure = 0;
  /** Number of the picture it was taken from. */
  meterIndex = -1;
  private lastExposure = 0;
  private gpu: Gpu;
  private model: CameraModel;

  constructor(gpu: Gpu, model: CameraModel, rw: number, rh: number, canvasFormat: GPUTextureFormat) {
    this.gpu = gpu;
    this.model = model;
    const d = gpu.device;
    const u = (this.u = {
      dof: gpu.uniforms('dof', { size: [rw, rh], focus: 5, k: 0, maxR: 22, count: rw > 600 ? 240 : 90, frame: 0, aspect: 1 }),
      blur: gpu.uniforms('blur', { size: [rw, rh], shutter: 1, frame: 0, taps: rw > 600 ? 128 : 32, pad: 0 }),
      lens: gpu.uniforms('lens', { aspect: 4 / 3, overscan: 1, k1: 0, k2: 0, keep: 0, fringe: 0, scatter: 0, ghost: 0, tan2: 0, vignette: 0, exposure: 1, heat: 0, filterTint: [1, 1, 1], cells: 10, tan: 1, pitch: 0, time: 0 }),
      elec: gpu.uniforms('elec', { balance: [1, 1, 1], frame: 0, chips: 1, shot: 0, read: 0, well: 3, pattern: 0, colorNoise: 1, smear: 0, dark: 0, lag: 0, comet: 0, knee: 0.8, kneeSlope: 0.2, whiteClip: 1.05, pedestal: 0, gamma: 0.45, toe: 4.5, toeEnd: 0.018, saturation: 1, night: 0 }),
      field: gpu.uniforms('field', { inset: [0, 0, 0, 0], border: 1, parity: 0, detailH: 0, detailV: 0, detailClip: 0.12, coring: 0.012, detailWidth: 2, whiteClip: 1.06 }),
      tape: gpu.uniforms('tape', { lp: [0, 0], lpA: [0, 0], frame: 0, emph: 3, emphA: 0.056, playA: 0.7, peak: 0.5, noise: 0, darkClip: -0.6, brightClip: 1.9, streak: 0, chromaA: 0.2, chromaNoise: 0, chromaNoiseA: 0.06, phase: 0, jitter: 0, wobble: 0, wander: 0, bend: 0, switchLines: 0, switchShift: 0, dropouts: 0, dropLevel: 1, blankL: 0, blankR: 0, lagY: 0, lagC: 0, hiss: 0.75 }),
      play: gpu.uniforms('play', { parity: 0, comb: 0.5, comb2: 0.05, weave: 1, contrast: 1, bright: 0, color: 1, lines: 0.25 }),
      film: gpu.uniforms('film', { balance: [1, 1, 1], frame: 0, time: 0, contrast: 1, base: 0.05, white: 0.9, mono: 1, grain: 0.1, grainSize: 2, halation: 0, weave: 0, flicker: 0, dust: 0, scratch: 0, gate: 5, saturation: 1 }),
      copy: gpu.uniforms('copy', { quant: 0.03, slope: 0.15, dead: 0.17, panic: 0.03, keep: 1, overscan: 1 }),
    });
    const T = (n: string, w: number, h: number, f: GPUTextureFormat = 'rgba16float') => (this.t[n] = gpu.texture(n, w, h, f));
    T('focused', rw, rh); T('shuttered', rw, rh);
    T('tilesA', Math.ceil(rw / 20), Math.ceil(rh / 20)); T('tilesB', Math.ceil(rw / 20), Math.ceil(rh / 20));
    T('photo', WIDTH, HEIGHT); T('video', WIDTH, HEIGHT); T('lag0', WIDTH, HEIGHT); T('lag1', WIDTH, HEIGHT);
    T('field', WIDTH, HEIGHT / 2); T('play0', WIDTH, HEIGHT / 2); T('play1', WIDTH, HEIGHT / 2);
    T('master', WIDTH, HEIGHT); T('coded', WIDTH, HEIGHT); T('ref0', WIDTH, HEIGHT); T('ref1', WIDTH, HEIGHT);
    this.picture = T('picture', WIDTH, HEIGHT);
    this.titles = d.createTexture({ label: 'titles', size: [WIDTH, HEIGHT], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    let w = rw, h = rh;
    for (let i = 0; i < 7; i++) {
      w = Math.max(4, w >> 1); h = Math.max(3, h >> 1);
      this.glare.push(gpu.texture('glare' + i, w, h, 'rgba16float'));
      this.glareUp.push(gpu.texture('glareUp' + i, w, h, 'rgba16float'));
      this.glareU.push(gpu.uniforms('glareU' + i, { own: 0.5, below: 0.5 }));
    }
    this.samp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.columns = gpu.buffer('columns', WIDTH * 16);
    this.meterBuf = gpu.buffer('meter', 32 * 24 * 32);
    this.meterFree = [0, 1, 2].map(() => d.createBuffer({ size: 32 * 24 * 32, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }));
    this.p = {
      dof: gpu.pass('dof', S.DOF(u.dof.wgsl('DofU'))), tiles: gpu.pass('tiles', S.TILES), tilesNear: gpu.pass('tilesNear', S.TILES_NEAR),
      blur: gpu.pass('blur', S.BLUR(u.blur.wgsl('BlurU'))), down: gpu.pass('glareDown', S.GLARE_DOWN), up: gpu.pass('glareUp', S.GLARE_UP),
      expose: gpu.pass('expose', S.EXPOSE(u.lens.wgsl('LensU'))), columns: gpu.pass('columns', S.COLUMNS), meter: gpu.pass('meter', S.METER),
      elec: gpu.pass('electronics', S.ELECTRONICS(u.elec.wgsl('ElecU'))), field: gpu.pass('field', S.FIELD(u.field.wgsl('FieldU'))),
      tape: gpu.pass('tape', S.TAPE(u.tape.wgsl('TapeU'))), play: gpu.pass('playback', S.PLAYBACK(u.play.wgsl('PlayU'))), film: gpu.pass('film', S.FILM(u.film.wgsl('FilmU'))),
      copy: gpu.pass('copy', S.COPY(u.copy.wgsl('CopyU'))), deblock: gpu.pass('deblock', S.DEBLOCK(u.copy.wgsl('CopyU'))),
    };
    const m = d.createShaderModule({ label: 'present', code: S.PRESENT });
    this.present = d.createRenderPipeline({ label: 'present', layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: canvasFormat }] } });
    this.presentU = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.setModel(model);
  }

  /** The next picture comes from another place: nothing of the last one stays in the tube, in the comb filter or in the copy. */
  cut(): void { this.fresh = true; }
  private fresh = true;
  /** 1 while the infra-red mode is on. */
  night = 0;
  private inset: { texture: GPUTexture; rect: [number, number, number, number]; border: boolean; on: () => boolean } | null = null;
  /** Another camera's picture in a corner, mixed in before the tape. `size` is its share of the width. */
  setInset(o: { texture: GPUTexture; corner: () => 'tl' | 'tr' | 'bl' | 'br'; size: number; border: boolean; on: () => boolean } | null): void {
    if (!o) { this.inset = null; return; }
    const m = 0.045;
    this.inset = { texture: o.texture, get rect(): [number, number, number, number] { const c = o.corner(), x = c[1] === 'l' ? m : 1 - m - o.size, y = c[0] === 't' ? m : 1 - m - o.size; return [x, y, x + o.size, y + o.size]; }, border: o.border, on: o.on };
  }

  setModel(model: CameraModel): void {
    this.model = model;
    // Lens scatter as a sum of wider and wider blurs: the wide tail is what veils night scenes around lamps.
    const own = [0.42, 0.36, 0.34, 0.36, 0.42, 0.55, 1];
    this.glareU.forEach((g, i) => { g.set({ own: own[i], below: 1 - own[i] }); g.upload(); });
  }

  /** Records one picture. `index` counts pictures; `time` is in seconds. */
  record(enc: GPUCommandEncoder, shot: Take, set: Settings, index: number, time: number): void {
    const { u, p, t, model } = this, { lens, sensor, electronics: el } = model;
    this.lastExposure = set.exposure;
    const fresh = this.fresh; this.fresh = false; if (fresh) this.skip = true;
    const rw = shot.color.width, rh = shot.color.height, S0 = [rw, rh], S1 = [WIDTH, HEIGHT];
    // Circle of confusion radius in rendered pixels: A*f*(1/focus - 1/z), A = f/N.
    const focalM = set.focal / 1000, k = ((focalM / set.aperture) * focalM * 0.5) / (lens.sensor / 1000) * (rw / shot.overscan);
    let img = shot.color;
    p.tiles.run(enc, { motion: shot.motion, dst: t.tilesA }, [t.tilesA.width, t.tilesA.height]);
    p.tilesNear.run(enc, { tiles: t.tilesA, dst: t.tilesB }, [t.tilesA.width, t.tilesA.height]);
    const worst = k * Math.max(1 / set.focus, Math.abs(1 / set.focus - 1 / 0.6));
    if (worst > 0.7) {
      u.dof.set({ focus: set.focus, k, frame: index, maxR: 24, aspect: (rw / rh) / (4 / 3) }).upload();
      p.dof.run(enc, { U: u.dof.buffer, src: img, motion: shot.motion, tiles: t.tilesB, dst: t.focused }, S0);
      img = t.focused;
    }
    u.blur.set({ shutter: Math.min(1, set.shutter * model.rate), frame: index }).upload();
    p.blur.run(enc, { U: u.blur.buffer, src: img, motion: shot.motion, tiles: t.tilesB, dst: t.shuttered }, S0);
    img = t.shuttered;
    for (let i = 0; i < 7; i++) p.down.run(enc, { src: i ? this.glare[i - 1] : img, samp: this.samp, dst: this.glare[i] }, [this.glare[i].width, this.glare[i].height]);
    for (let i = 5; i >= 0; i--) p.up.run(enc, { U: this.glareU[i].buffer, src: this.glare[i], below: i === 5 ? this.glare[6] : this.glareUp[i + 1], samp: this.samp, dst: this.glareUp[i] }, [this.glare[i].width, this.glare[i].height]);
    const tan = Math.tan(set.fov / 2), wideness = Math.min(1, tan / Math.tan((lens.fov * Math.PI) / 360));
    const gain = 10 ** (set.gain / 20);
    u.lens.set({
      overscan: shot.overscan, k1: lens.barrel * wideness, k2: lens.barrel * 0.25 * wideness, keep: 0, fringe: lens.fringe, scatter: lens.scatter, ghost: lens.ghost,
      tan2: tan * tan * 1.56 * 0.6, vignette: lens.vignette * (0.4 + 0.6 * wideness), exposure: set.exposure / shot.preExposure,
      // How far light strays in turbulent air over hot ground: about 85 microradians after 300 m. Its eddies are about 12 cm wide, half way out.
      heat: ((shot.heat ?? 0) * 1.15e-5) / (tan * 0.75), cells: Math.min(45, Math.max(3, (tan * 0.75 * set.focus * 0.5) / 0.12)), tan: tan * 0.75, pitch: shot.pitch ?? 0, time: time % 600,
    }).upload();
    p.expose.run(enc, { U: u.lens.buffer, src: img, glare: this.glareUp[0], wide: this.glareUp[3], samp: this.samp, dst: t.photo, motion: shot.motion }, S1);
    p.meter.run(enc, { photo: t.photo, cells: this.meterBuf, motion: shot.motion }, [32, 24]);
    if (model.film) {
      const f = model.film;
      u.film.set({ balance: set.balance, frame: index, time, contrast: f.contrast, base: f.base, white: f.white, mono: +f.mono, grain: f.grain, grainSize: f.grainSize, halation: f.halation, weave: f.weave, flicker: f.flicker, dust: f.dust, scratch: f.scratch, saturation: el.saturation }).upload();
      p.film.run(enc, { U: u.film.buffer, photo: t.photo, halo: this.glareUp[1], titles: this.titles, samp: this.samp, dst: t.master }, S1);
      this.copy(enc, shot, index);
      return;
    }
    p.columns.run(enc, { photo: t.photo, columns: this.columns }, [WIDTH], [16]);
    const e0 = sensor.electrons / gain, lagA = this.flip ? t.lag0 : t.lag1, lagB = this.flip ? t.lag1 : t.lag0;
    u.elec.set({
      balance: set.balance, frame: index, chips: sensor.chips, shot: 1 / e0, read: sensor.read / e0, well: Math.max(1.15, sensor.well / Math.sqrt(gain)), pattern: 0.0006 * gain, colorNoise: sensor.colorNoise,
      night: this.night, smear: sensor.smear, dark: 0.00015 * gain, lag: fresh ? 0 : sensor.lag, comet: fresh ? 0 : sensor.comet, knee: el.knee, kneeSlope: el.kneeSlope, whiteClip: el.whiteClip, pedestal: el.pedestal, gamma: el.gamma, saturation: el.saturation * (1 - el.dusk * Math.min(1, Math.max(0, (set.gain - 8) / 16))),
    }).upload();
    p.elec.run(enc, { U: u.elec.buffer, photo: t.photo, columns: this.columns, lagIn: lagA, lagOut: lagB, dst: t.video }, S1);
    const parity = index & 1, tp = model.tape!;
    const ins = this.inset?.on() ? this.inset : null;
    u.field.set({ inset: ins ? ins.rect : [0, 0, 0, 0], border: ins?.border ? 1 : 0, parity, detailH: el.detail[0], detailV: el.detail[1], detailWidth: el.detailWidth, whiteClip: el.whiteClip }).upload();
    p.field.run(enc, { U: u.field.buffer, video: t.video, titles: this.titles, inset: ins?.texture ?? t.tilesA, dst: t.field }, [WIDTH, HEIGHT / 2]);
    const q = biquad(tp.luma * 1.12, 0.78), late = MHZ / (0.78 * Math.PI * tp.luma * 1.12) + 0.5, bad = 1 + set.damage * 6;
    u.tape.set({
      lp: [q.b0, q.b1], lpA: [q.a1, q.a2], frame: index, playA: onePole(Math.max(1.7, tp.luma * 1.05)), peak: tp.peak, noise: tp.noise * 3.4 * Math.sqrt(bad), streak: tp.noise * tp.streak, hiss: tp.hiss,
      chromaA: onePole(tp.chroma * 1.9), chromaNoise: tp.chromaNoise * Math.sqrt(bad), chromaNoiseA: onePole(0.16 + tp.chroma * 0.2), phase: tp.phase * Math.sqrt(bad),
      jitter: tp.jitter * bad, wobble: tp.wobble * bad, wander: tp.wander * Math.sqrt(bad), bend: tp.bend * bad, switchLines: tp.switchLines * (1 + set.damage), switchShift: tp.switchShift,
      dropouts: tp.dropouts * bad * bad, dropLevel: 1.6, blankL: tp.border[0], blankR: tp.border[1],
      // Both filters are taken back out; what is left between them is chromaDelay. A smeared edge is seen where its filter peaks.
      lagY: Math.round(late), lagC: Math.max(0, Math.round(2 / onePole(tp.chroma * 1.9) - 2 + Math.round(late) - late - tp.chromaDelay)),
    }).upload();
    const now = this.flip ? t.play0 : t.play1, before = this.flip ? t.play1 : t.play0;
    p.tape.run(enc, { U: u.tape.buffer, field: t.field, dst: now }, [HEIGHT / 2], [1]);
    u.play.set({ parity, comb2: fresh ? 0 : 0.045, weave: fresh ? 0 : 1, lines: tp.lines, bright: tp.lift, contrast: 1 - tp.lift * 0.9 }).upload();
    p.play.run(enc, { U: u.play.buffer, now, before, dst: t.master }, S1);
    this.copy(enc, shot, index);
    this.flip ^= 1;
  }

  private copyFlip = 0;
  private skip = false;
  private copy(enc: GPUCommandEncoder, shot: Take, index: number): void {
    const { u, p, t } = this, c = this.model.copy, S1 = [WIDTH, HEIGHT];
    const before = this.copyFlip ? t.ref0 : t.ref1, after = this.copyFlip ? t.ref1 : t.ref0;
    this.copyFlip ^= 1;
    u.copy.set({ quant: Math.max(0.002, c.quant), slope: c.slope, keep: index === 0 || this.skip ? 0 : c.keep, overscan: 1 / shot.overscan }).upload();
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
      await b.mapAsync(GPUMapMode.READ);
      this.meterExposure = exposure; this.meterIndex = index;
      this.meter = new Float32Array(b.getMappedRange().slice(0));
      b.unmap();
      this.meterFree.push(b);
    };
  }

  show(enc: GPUCommandEncoder, target: GPUTexture, fade = 1): void {
    const d = this.gpu.device, W = target.width, H = target.height;
    const h = Math.min(H, (W * 3) / 4), w = (h * 4) / 3;
    d.queue.writeBuffer(this.presentU, 0, new Float32Array([(W - w) / 2, (H - h) / 2, w, h, WIDTH, HEIGHT, fade, 0]));
    if (this.presentBind?.key !== this.picture) {
      this.presentBind = { key: this.picture, g: d.createBindGroup({ layout: this.present.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.presentU } }, { binding: 1, resource: this.picture.createView() }] }) };
    }
    const r = enc.beginRenderPass({ label: 'present', colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    r.setPipeline(this.present); r.setBindGroup(0, this.presentBind.g); r.draw(3); r.end();
  }
}
