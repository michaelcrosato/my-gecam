// The sad face of Rocketbox's f_gestic_talk_sad_01 (whose body is that of an excited talker) on the calm body of f_gestic_talk_relaxed_02, with a head that hangs a little, as it does in f_gestic_listen_sad_01.
// Where the face ends before the body does it runs back: a face has no direction. `sad(face, body)` gives the new raw clip; make.mjs reads and writes.
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], HANGS = [['neck', 5], ['head', 6]];
export function sad(face, body) {
  const F = face.face.length, N = body.bones.length, n = body.n, last = face.n - 1, faceD = new Float32Array(n * F * 3), rot = Float32Array.from(body.rot), ease = (i) => { const t = Math.min(i, n - 1 - i) / 30; return t >= 1 ? 1 : t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) { const k = i % (2 * last), j = k <= last ? k : 2 * last - k; for (let x = 0; x < F * 3; x++) faceD[i * F * 3 + x] = face.faceD[j * F * 3 + x]; }
  for (const [bone, deg] of HANGS) { const b = body.bones.indexOf(bone); for (let i = 0; i < n; i++) { const w = (deg * ease(i) * Math.PI) / 360, o = (i * N + b) * 4, q = qmul([Math.sin(w), 0, 0, Math.cos(w)], [rot[o], rot[o + 1], rot[o + 2], rot[o + 3]]); for (let x = 0; x < 4; x++) rot[o + x] = q[x]; } }
  return { ...body, face: face.face, faceD, rot };
}
