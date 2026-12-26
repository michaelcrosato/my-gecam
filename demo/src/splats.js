import * as THREE from 'three/webgpu'
import { Fn, wgslFn, texture, uniform, uniformArray, attribute, varyingProperty, cameraIndex, cameraViewMatrix, cameraProjectionMatrix, int } from 'three/tsl'

// A recording made of soft coloured blobs ("Gaussian splats") that each live for a moment and drift while they do.
// Every blob is placed for every exposure on its own, so hands, flames and the camera itself blur the way they should.
export const MAXN = 16
const HALF = (() => {
  const t = new Float32Array(65536)
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023
    t[h] = e === 0 ? s * f * 2 ** -24 : e === 31 ? 0 : s * 2 ** (e - 15) * (1 + f / 1024)
  }
  return t
})()

// the file: one column after the other, 16-bit ones as two planes of bytes
export async function unpack(gz, meta) {
  const raw = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = meta.n, c = {}
  let o = 0
  for (const [name, k, bytes, diff] of meta.layout) {
    const a = (c[name] = bytes === 2 ? new Uint16Array(n * k) : new Uint8Array(n * k))
    for (let j = 0; j < k; j++) {
      if (bytes === 2) {
        for (let i = 0, p = 0; i < n; i++) {
          let v = raw[o + i] | (raw[o + n + i] << 8)
          if (diff) v = p = (p + v) & 65535
          a[i * k + j] = v
        }
        o += 2 * n
      } else {
        for (let i = 0; i < n; i++) a[i * k + j] = raw[o + i]
        o += n
      }
    }
  }
  return meta.box ? body(c, n, meta, raw.subarray(o)) : cloud(c, n, meta)
}
const dress = (T, g, c, i) => {
  const q = c.chol, i6 = i * 6
  T[g] = q[i6] | (q[i6 + 1] << 16)                                        // L00 L10
  T[g + 1] = q[i6 + 2] | (q[i6 + 3] << 16)                                // L11 L20
  T[g + 2] = q[i6 + 4] | (q[i6 + 5] << 16)                                // L21 L22
  let s = 0
  for (let j = 0; j < 6; j++) s += HALF[q[i6 + j]] ** 2
  return 2.6 * Math.sqrt(s)
}
const rgb = (a, i) => a[i * 3] | (a[i * 3 + 1] << 8) | (a[i * 3 + 2] << 16)

// a place, or a whole recording: blobs in the world. Without times of their own they are simply always there
function cloud(c, n, meta) {
  const pos = new Float32Array(n * 3), drift = c.drift && new Float32Array(n * 3), tm = c.tm && new Float32Array(n), st = c.tm && new Float32Array(n), rad = new Float32Array(n), S = meta.squeeze || 1.5
  const W = 4096, H = Math.ceil(n / 1024), T = new Uint32Array(W * H * 4), F = new Float32Array(T.buffer)
  for (let i = 0; i < n; i++) {
    const i3 = i * 3, g = i * 16
    let x = (c.pos[i3] / 65535 - 0.5) * 4 * S, y = (c.pos[i3 + 1] / 65535 - 0.5) * 4 * S, z = (c.pos[i3 + 2] / 65535 - 0.5) * 4 * S
    const r = Math.hypot(x, y, z)
    if (r > S) { const k = (S * S) / Math.max(1e-3, 2 * S - r) / r; x *= k; y *= k; z *= k }
    pos[i3] = F[g] = x; pos[i3 + 1] = F[g + 1] = y; pos[i3 + 2] = F[g + 2] = z
    if (tm) {
      for (let j = 0; j < 3; j++) drift[i3 + j] = HALF[c.drift[i3 + j]]
      tm[i] = (c.tm[i] / 65535) * 16 - 7
      st[i] = HALF[c.st[i]]
      T[g + 3] = c.tm[i] | (c.st[i] << 16)
      T[g + 8] = c.drift[i3] | (c.drift[i3 + 1] << 16)
    }
    rad[i] = dress(T, g + 4, c, i)
    T[g + 7] = c.a[i] | (rgb(c.c0, i) << 8)
    let moves = 0
    if (c.b1) for (let j = 0; j < 3; j++) moves |= c.b1[i3 + j] | c.b2[i3 + j]
    T[g + 9] = (tm ? c.drift[i3 + 2] : 0) | (c.boost[i] << 16) | (moves ? 1 << 24 : 0)
    T[g + 10] = rgb(c.gx, i)
    T[g + 11] = rgb(c.gy, i)
    if (c.nor) T[g + 14] = rgb(c.nor, i)
    if (moves) { T[g + 12] = rgb(c.b1, i); T[g + 13] = rgb(c.b2, i) }
  }
  return { n, T, W, H, ground: meta.ground, sort: { n, pos, drift, tm, st, rad } }
}
// somebody made of blobs that hang on a skeleton, four bones each, standing with his arms out
function body(c, n, meta, rest) {
  const pos = new Float32Array(n * 3), rad = new Float32Array(n), bw = new Float32Array(n * 4), W = 4096, H = Math.ceil(n / 1024), T = new Uint32Array(W * H * 4), F = new Float32Array(T.buffer)
  for (let i = 0; i < n; i++) {
    const g = i * 16
    for (let j = 0; j < 3; j++) pos[i * 3 + j] = F[g + j] = (c.pos[i * 3 + j] / 65535 - 0.5) * 2 * meta.box
    T[g + 3] = c.bi[i * 4] | (c.bi[i * 4 + 1] << 8) | (c.bi[i * 4 + 2] << 16) | (c.bi[i * 4 + 3] << 24)
    rad[i] = dress(T, g + 4, c, i)
    T[g + 7] = c.a[i] | (rgb(c.c0, i) << 8)
    T[g + 8] = c.bw[i * 4] | (c.bw[i * 4 + 1] << 8) | (c.bw[i * 4 + 2] << 16) | (c.bw[i * 4 + 3] << 24)
    T[g + 9] = rgb(c.nor, i)
    if (c.part) T[g + 10] = c.part[i]
    for (let j = 0; j < 4; j++) bw[i * 4 + j] = c.bw[i * 4 + j] / 255
  }
  const moves = {}
  for (const k in meta.clips) {
    const m = meta.clips[k], N = m.n * 220, q = new Float32Array(N), b = rest.subarray(m.at, m.at + 2 * N)
    for (let ch = 0, o = 0; ch < 220; ch++) for (let f = 0, p = 0; f < m.n; f++, o++) { p = (p + (b[o] | (b[o + N] << 8))) & 65535; q[f * 220 + ch] = (p > 32767 ? p - 65536 : p) / 32767 }
    moves[k] = { n: m.n, q, h: m.h, speed: m.speed, hip: m.hip }
  }
  return { n, T, W, H, moves, J: meta.J, parents: meta.parents, sole: meta.sole, sort: { n, pos, rad, bi: c.bi, bw } }
}

// farthest first. It runs in a worker, so it can't use anything from outside itself.
export function makeSorter(d) {
  const { n, pos, drift, tm, st, rad, body } = d, all = n + (body ? body.n : 0), Z = new Float32Array(all), id = new Uint32Array(all), cnt = new Uint32Array(65537)
  return (v, out, bones) => {
    const [ex, ey, ez, rx, ry, rz, ux, uy, uz, fx, fy, fz, kx, ky, t, m0] = v, sx = Math.hypot(1, kx), sy = Math.hypot(1, ky)
    let m = 0, lo = 1e9, hi = 0
    const take = (x, y, z, R, i) => {
      const w = x * fx + y * fy + z * fz
      if (w < 0.05) return
      const X = x * rx + y * ry + z * rz
      if ((X < 0 ? -X : X) - kx * w > R * sx) return
      const Y = x * ux + y * uy + z * uz
      if ((Y < 0 ? -Y : Y) - ky * w > R * sy) return
      Z[m] = w; id[m++] = i
      if (w < lo) lo = w
      if (w > hi) hi = w
    }
    if (tm) for (let i = 0, j = 0; i < n; i++, j += 3) {
      const dt = t - tm[i]
      if ((dt < 0 ? -dt : dt) > 2.448 * st[i] + m0) continue
      take(pos[j] + drift[j] * dt - ex, pos[j + 1] + drift[j + 1] * dt - ey, pos[j + 2] + drift[j + 2] * dt - ez, rad[i], i)
    }
    else for (let i = 0, j = 0; i < n; i++, j += 3) take(pos[j] - ex, pos[j + 1] - ey, pos[j + 2] - ez, rad[i], i)
    if (body) {
      const { pos: P, bi, bw } = body, B = bones
      for (let i = 0; i < body.n; i++) {
        const a = P[i * 3], b = P[i * 3 + 1], c = P[i * 3 + 2]
        let x = 0, y = 0, z = 0
        for (let k = 0; k < 4; k++) {
          const w = bw[i * 4 + k]
          if (!w) continue
          const o = bi[i * 4 + k] * 12
          x += w * (B[o] * a + B[o + 1] * b + B[o + 2] * c + B[o + 3]); y += w * (B[o + 4] * a + B[o + 5] * b + B[o + 6] * c + B[o + 7]); z += w * (B[o + 8] * a + B[o + 9] * b + B[o + 10] * c + B[o + 11])
        }
        take(x - ex, y - ey, z - ez, body.rad[i], n + i)
      }
    }
    cnt.fill(0)
    const k = 65535 / Math.max(1e-6, hi - lo)
    for (let i = 0; i < m; i++) cnt[(((hi - Z[i]) * k) | 0) + 1]++
    for (let i = 1; i < 65537; i++) cnt[i] += cnt[i - 1]
    for (let i = 0; i < m; i++) out[cnt[((hi - Z[i]) * k) | 0]++] = id[i]
    return m
  }
}

const COLUMNS = `let l0 = unpack2x16float(b.x); let l1 = unpack2x16float(b.y); let l2 = unpack2x16float(b.z); M0 = vec3f(l0.x, l0.y, l1.y); M1 = vec3f(0.0, l1.x, l2.x); M2 = vec3f(0.0, 0.0, l2.y);`
const COLOUR = `col = vec3f(vec3u((b.w >> 8u) & 255u, (b.w >> 16u) & 255u, b.w >> 24u)) * (1.5 / 255.0) - 0.2; let gx = unpack4x8snorm(c.z).xyz * 0.4; let gy = unpack4x8snorm(c.w).xyz * 0.4; col += gx * eye.x + gy * eye.y;`
const RECORDING = `
  let a = textureLoad(geo, at, 0); let b = textureLoad(geo, at + vec2i(1, 0), 0);
  let dt = t - (f32(a.w & 65535u) * (16.0 / 65535.0) - 7.0); let st = max(unpack2x16float(a.w).y, 0.0005); let mg = exp(-0.5 * dt * dt / (st * st)); al = f32(b.w & 255u) / 255.0 * mg; if (mg < 0.05 || al < 0.0045) { return o; }
  let c = textureLoad(geo, at + vec2i(2, 0), 0); let dr = vec3f(unpack2x16float(c.x), unpack2x16float(c.y).x); P = bitcast<vec3f>(a.xyz) + dr * dt; P2 = P + dr * dT; ${COLUMNS} ${COLOUR}
  if (((c.y >> 24u) & 1u) == 1u) { let g = textureLoad(geo, at + vec2i(3, 0), 0); let ph = 6.2831853 * dt; col += (cos(ph) - 1.0) * unpack4x8snorm(g.x).xyz * 0.4 + (cos(2.0 * ph) - 1.0) * unpack4x8snorm(g.y).xyz * 0.4; }
  col = max(col, vec3f(0.0)) * (1.0 + gain * f32((c.y >> 16u) & 255u) / 255.0);`
// a lamp on the camera: falls off with distance, stays inside its cone, and he throws a shadow (his limbs are capsules)
const LAMP = (n, shadow) => `
    if (lampA.w > 0.0) { let N = normalize(unpack4x8snorm(${n}).xyz); let L = lampA.xyz - P; let d2 = dot(L, L); let l = L / sqrt(d2); let cone = smoothstep(lampB.w, lampB.w + 0.10, dot(-l, lampB.xyz)); var lit = cone * max(dot(N, l) * 0.92 + 0.08, 0.0) * lampA.w / d2;
      ${shadow ? `if (lit > 0.004) { for (var i = 0; i < 14; i++) { let a = textureLoad(bones, vec2i(16 + i * 2, 2), 0); let e = textureLoad(bones, vec2i(17 + i * 2, 2), 0).xyz - a.xyz; let w0 = P - a.xyz; let A = d2; let B = dot(L, e); let C = dot(e, e); let D = dot(L, w0); let E = dot(e, w0); let den = max(A * C - B * B, 1e-6);
        var s = clamp((B * E - C * D) / den, 0.0, 1.0); let u = clamp((B * s + E) / C, 0.0, 1.0); s = clamp((B * u - D) / A, 0.0, 1.0); let gap = length(w0 + L * s - e * u) - a.w; lit *= smoothstep(-0.012, 0.012 + 0.05 * s, gap); } }` : ''}
      col = pow(pow(max(col, vec3f(0.0)), vec3f(2.2)) * (lit * lampC.rgb + lampC.w), vec3f(0.4545)); }`
// a still place with somebody in it. Where he stands less of the sky reaches the ground, which is all the shadow there is in the shade
const YARD = `
  let root = textureLoad(bones, vec2i(0, 2), 0);
  if (id < first) {
    let a = textureLoad(geo, at, 0); let b = textureLoad(geo, at + vec2i(1, 0), 0); let c = textureLoad(geo, at + vec2i(2, 0), 0); al = f32(b.w & 255u) / 255.0; P = bitcast<vec3f>(a.xyz); P2 = P; ${COLUMNS} ${COLOUR}
    col = max(col, vec3f(0.0)) * tintA * (1.0 + gain * f32((c.y >> 16u) & 255u) / 255.0);
    let h = P - root.xyz; if (dot(h.xz, h.xz) < 4.0 && P.y < root.w + 0.22) { var oc = 0.0; for (var i = 1; i < 11; i++) { let bl = textureLoad(bones, vec2i(i, 2), 0); let d = bl.xyz - P; let r2 = bl.w * bl.w; let l2 = max(dot(d, d), r2); oc += 1.5 * r2 / l2 * clamp(d.y / sqrt(l2) + 0.12, 0.0, 1.0); if (i < 5) { oc += 0.42 * exp(-dot(d.xz, d.xz) / 0.016) * smoothstep(0.30, 0.03, bl.y - root.w); } } col *= pow(clamp(1.0 - oc, 0.07, 1.0), 0.5); }
    ${LAMP('textureLoad(geo, at + vec2i(3, 0), 0).z', true)}
  } else {
    let k = id - first; let bt = vec2i(i32(k & 1023u) * 4, i32(k >> 10u)); let a = textureLoad(bodyT, bt, 0); let b = textureLoad(bodyT, bt + vec2i(1, 0), 0); let e = textureLoad(bodyT, bt + vec2i(2, 0), 0);
    if ((e.z & 255u) == 2u) { return o; } al = f32(b.w & 255u) / 255.0; var A0 = vec4f(0.0); var A1 = vec4f(0.0); var A2 = vec4f(0.0); var B0 = vec4f(0.0); var B1 = vec4f(0.0); var B2 = vec4f(0.0); let w = unpack4x8unorm(e.x);
    for (var i = 0; i < 4; i++) { if (w[i] <= 0.0) { continue; } let j = i32((a.w >> (8u * u32(i))) & 255u) * 3; A0 += w[i] * textureLoad(bones, vec2i(j, 0), 0); A1 += w[i] * textureLoad(bones, vec2i(j + 1, 0), 0); A2 += w[i] * textureLoad(bones, vec2i(j + 2, 0), 0); B0 += w[i] * textureLoad(bones, vec2i(j, 1), 0); B1 += w[i] * textureLoad(bones, vec2i(j + 1, 1), 0); B2 += w[i] * textureLoad(bones, vec2i(j + 2, 1), 0); }
    let x = vec4f(bitcast<vec3f>(a.xyz), 1.0); let p = vec3f(dot(A0, x), dot(A1, x), dot(A2, x)); let q = vec3f(dot(B0, x), dot(B1, x), dot(B2, x)); P = mix(p, q, t); P2 = mix(p, q, t + dT); ${COLUMNS}
    let R = transpose(mat3x3f(B0.xyz, B1.xyz, B2.xyz)); M0 = R * M0; M1 = R * M1; M2 = R * M2;
    col = vec3f(vec3u((b.w >> 8u) & 255u, (b.w >> 16u) & 255u, b.w >> 24u)) / 255.0 * tintB; col *= mix(0.74, 1.0, smoothstep(0.0, 0.55, P.y - root.w));
    ${LAMP('e.y', false).replace('normalize(unpack4x8snorm(e.y).xyz)', 'normalize(R * unpack4x8snorm(e.y).xyz)')}
  }`
const projection = (find, more) => wgslFn(/* wgsl */ `
fn splat(id: u32, corner: vec2f, geo: texture_2d<u32>, V: mat4x4f, U: mat4x4f, Pm: mat4x4f, t: f32, dT: f32, size: vec2f, eye: vec2f, lens: vec2f, gain: vec3f${more}) -> mat4x4f {
  var o = mat4x4f(vec4f(0.0, 0.0, 2.0, 1.0), vec4f(0.0), vec4f(0.0), vec4f(0.0)); let at = vec2i(i32(id & 1023u) * 4, i32(id >> 10u));
  var P: vec3f; var P2: vec3f; var M0: vec3f; var M1: vec3f; var M2: vec3f; var al: f32; var col: vec3f;
  ${find}
  let v = (V * vec4f(P, 1.0)).xyz; let z = -v.z; if (z < 0.05) { return o; }
  let s = vec2f(Pm[0][0], Pm[1][1]) * 0.5 * size; let ndc = (Pm * vec4f(v, 1.0)).xy / z; let q = clamp(v.xy / z, -1.3 / vec2f(Pm[0][0], Pm[1][1]) - 0.1, 1.3 / vec2f(Pm[0][0], Pm[1][1]) + 0.1);
  // how the blob's own axes land on the picture
  let rx = vec3f(V[0].x, V[1].x, V[2].x); let ry = vec3f(V[0].y, V[1].y, V[2].y); let rz = vec3f(V[0].z, V[1].z, V[2].z); let u = s.x / z * (rx + q.x * rz); let w = s.y / z * (ry + q.y * rz);
  let au = vec3f(dot(M0, u), dot(M1, u), dot(M2, u)); let aw = vec3f(dot(M0, w), dot(M1, w), dot(M2, w));
  var A = dot(au, au) + 0.16; var B = dot(au, aw); var C = dot(aw, aw) + 0.16; let d0 = A * C - B * B;
  // the way it moves until the next exposure, and the part of the lens this exposure stands for, are both added as blur
  let v2 = (U * vec4f(P2, 1.0)).xyz; let mv = clamp((v2.xy / max(-v2.z, 0.05) - v.xy / z) * s, vec2f(-90.0), vec2f(90.0)); let rd = lens.x * abs(1.0 / z - 1.0 / lens.y) * s;
  A += mv.x * mv.x / 12.0 + rd.x * rd.x * 0.25; B += mv.x * mv.y / 12.0; C += mv.y * mv.y / 12.0 + rd.y * rd.y * 0.25; al *= sqrt(max(d0, 1e-6) / max(A * C - B * B, 1e-6)); if (al < 0.0045) { return o; }
  let h = 0.5 * (A - C); let r = length(vec2f(h, B)); let m = 0.5 * (A + C); let sg = sqrt(vec2f(m + r, max(m - r, 0.05)));
  var ax = select(vec2f(B, r - h), vec2f(h + r, B), h >= 0.0); ax = select(vec2f(1.0, 0.0), normalize(ax), r > 1e-6);
  let e = min(3.0, sqrt(2.0 * log(max(255.0 * al, 1.01)))) * corner; let px = e.x * sg.x * ax + e.y * sg.y * vec2f(-ax.y, ax.x);
  let pos = ndc + px / (0.5 * size); if (any(abs(ndc) > 1.0 + 3.0 * vec2f(sg.x) / (0.5 * size))) { return o; }
  o[0] = vec4f(pos, 0.5, 1.0); o[1] = vec4f(col, al); o[2] = vec4f(e, 0.0, 0.0); return o;
}`)
const recordingFn = projection(RECORDING, ''), yardFn = projection(YARD, ', first: u32, bodyT: texture_2d<u32>, bones: texture_2d<f32>, tintA: vec3f, tintB: vec3f, lampA: vec4f, lampB: vec4f, lampC: vec4f')
const dotFn = wgslFn(/* wgsl */ `
fn dotOf(c: vec4f, o: vec2f) -> vec4f { let a = min(0.99, c.a * exp(-0.5 * dot(o, o))); return vec4f(c.rgb * a, a); }`)

export class Splats {
  constructor(scene) {
    this.scene = scene
    this.takes = {}
    this.wait = false
    this.u = {
      time: uniformArray(new Array(MAXN).fill(0), 'float'),
      next: uniformArray(Array.from({ length: MAXN }, () => new THREE.Matrix4()), 'mat4'),
      dT: uniform(0),
      size: uniform(new THREE.Vector2(720, 240)),
      eye: uniform(new THREE.Vector2()),
      lens: uniform(new THREE.Vector2(0, 1)),
      gain: uniform(new THREE.Vector3()),
      first: uniform(0, 'uint'),
      tintA: uniform(new THREE.Vector3(1, 1, 1)),
      tintB: uniform(new THREE.Vector3(1, 1, 1)),
      lampA: uniform(new THREE.Vector4()),
      lampB: uniform(new THREE.Vector4(0, 0, -1, 0.8)),
      lampC: uniform(new THREE.Vector4(1, 1, 1, 0)),
    }
    try {
      const code = `const make=${makeSorter.toString()};const S={};onmessage=e=>{const d=e.data;if(d.add){S[d.add]=make(d.data);return}const o=new Uint32Array(d.buf);const m=S[d.take](d.v,o,d.bones);postMessage({take:d.take,m,buf:d.buf},[d.buf])}`
      this.worker = typeof Worker === 'undefined' ? null : new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
      if (this.worker) {
        this.worker.onmessage = (e) => this.got(e.data)
        this.worker.onerror = (e) => { console.warn('sorting on the main thread', e.message); this.worker = null; this.wait = false }
      }
    } catch { this.worker = null }
  }
  // body: somebody on a skeleton (see body.js) who is drawn, and sorted, together with the place
  add(name, d, who) {
    const all = d.n + (who ? who.d.n : 0), g = new THREE.InstancedBufferGeometry(), order = new THREE.InstancedBufferAttribute(new Uint32Array(all), 1), u = this.u, m = new THREE.NodeMaterial()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 2, 1, 3])
    order.setUsage(THREE.DynamicDrawUsage)
    order.gpuType = THREE.IntType
    g.setAttribute('order', order)
    g.instanceCount = 0
    const data = (k) => {
        const t = new THREE.DataTexture(k.T, k.W, k.H, THREE.RGBAIntegerFormat, THREE.UnsignedIntType)
        t.magFilter = t.minFilter = THREE.NearestFilter
        t.generateMipmaps = false
        t.needsUpdate = true
        return texture(t)
      },
      p = { id: attribute('order', 'uint'), corner: attribute('position', 'vec3').xy, geo: data(d), V: cameraViewMatrix, U: u.next.element(cameraIndex), Pm: cameraProjectionMatrix, t: u.time.element(cameraIndex), dT: u.dT, size: u.size, eye: u.eye, lens: u.lens, gain: u.gain }
    if (who) Object.assign(p, { first: u.first, bodyT: data(who.d), bones: texture(who.tex), tintA: u.tintA, tintB: u.tintB, lampA: u.lampA, lampB: u.lampB, lampC: u.lampC })
    const col = varyingProperty('vec4', 'vCol'), off = varyingProperty('vec2', 'vOff')
    m.vertexNode = Fn(() => {
      const r = (who ? yardFn : recordingFn)(p).toVar()
      col.assign(r.element(int(1)))
      off.assign(r.element(int(2)).xy)
      return r.element(int(0))
    })()
    m.fragmentNode = dotFn({ c: col, o: off })
    m.transparent = true
    m.depthTest = m.depthWrite = false
    m.side = THREE.DoubleSide
    m.fog = m.lights = false
    m.blending = THREE.CustomBlending
    m.blendEquation = THREE.AddEquation
    m.blendSrc = m.blendSrcAlpha = THREE.OneFactor
    m.blendDst = m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.visible = false
    this.scene.add(mesh)
    const s = (this.takes[name] = { mesh, order, n: all, first: d.n, who, sort: null })
    s.data = who ? { ...d.sort, body: who.d.sort } : d.sort
    if (this.worker) this.worker.postMessage({ add: name, data: s.data })
  }
  show(name) {
    this.name = name
    this.u.first.value = this.takes[name].first
    for (const k in this.takes) this.takes[k].mesh.visible = k === name
  }
  got({ take, m, buf }) {
    const s = this.takes[take]
    s.order.array.set(new Uint32Array(buf, 0, m))
    this.set(s, m)
    this.buf = buf
    this.wait = false
  }
  set(s, m) {
    s.order.clearUpdateRanges?.()
    s.order.addUpdateRange(0, Math.max(1, m))
    s.order.needsUpdate = true
    s.mesh.geometry.instanceCount = m
    this.drawn = m
  }
  // v: eye, right, up, forward, half-angles, clip time, slack in time. now = don't wait for the worker
  sortFor(v, now) {
    const s = this.takes[this.name], bones = s.who && s.who.cur
    if (this.worker && !now) {
      if (this.wait) return
      this.wait = true
      const need = Math.max(...Object.values(this.takes).map((k) => k.n)) * 4, buf = this.buf && this.buf.byteLength >= need ? this.buf : new ArrayBuffer(need)
      this.buf = null
      this.worker.postMessage({ take: this.name, v, buf, bones }, [buf])
    } else this.set(s, (s.sort ||= makeSorter(s.data))(v, s.order.array, bones))
  }
}
