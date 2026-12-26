// Takes a body out of my-gecam's library (Microsoft Rocketbox, MIT) as plain numbers: its skin with the bones each point hangs on, and
// its joints, arms held out, in metres, in the order of the 55 joints that clips.mjs uses. It only reads the engine.
//   node --experimental-strip-types skin.mjs man_checked_shirt rig_man.json
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
let root = process.env.ENGINE || path.dirname(fileURLToPath(import.meta.url))
while (!process.env.ENGINE && !fs.existsSync(path.join(root, 'engine/src/people/rig.ts'))) {
  const up = path.dirname(root)
  if (up === root) throw new Error('set ENGINE to the my-gecam folder')
  root = up
}
const { JOINTS } = await import(pathToFileURL(path.join(root, 'engine/src/people/rig.ts')).href),
  { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js')
await MeshoptDecoder.ready
const fingers = (s) => [...['Index', 'Middle', 'Little', 'Ring'].flatMap((n) => ['Proximal', 'Intermediate', 'Distal'].map((k) => s + n + k)), s + 'ThumbMetacarpal', s + 'ThumbProximal', s + 'ThumbDistal'],
  MAP = ['hips', 'leftUpperLeg', 'rightUpperLeg', 'spine', 'leftLowerLeg', 'rightLowerLeg', 'chest', 'leftFoot', 'rightFoot', 'upperChest', 'leftToes', 'rightToes', 'neck', 'leftShoulder', 'rightShoulder', 'head', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand', 'jaw', 'leftEye', 'rightEye', ...fingers('left'), ...fingers('right')]

const [name, to] = process.argv.slice(2),
  file = fs.readFileSync(path.join(root, `library/people/${name}.glb`)),
  jl = file.readUInt32LE(12),
  g = JSON.parse(file.subarray(20, 20 + jl).toString()),
  bin = file.subarray(20 + jl + 8),
  views = g.bufferViews.map((v) => {
    const x = v.extensions?.EXT_meshopt_compression || v.extensions?.KHR_meshopt_compression
    if (!x) return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)
    const out = new Uint8Array(x.count * x.byteStride)
    MeshoptDecoder.decodeGltfBuffer(out, x.count, x.byteStride, new Uint8Array(bin.subarray(x.byteOffset || 0, (x.byteOffset || 0) + x.byteLength)), x.mode, x.filter)
    return out
  }),
  KIND = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] },
  SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 },
  read = (i) => {
    const a = g.accessors[i],
      [T, top] = KIND[a.componentType],
      n = SIZE[a.type],
      v = views[a.bufferView],
      stride = g.bufferViews[a.bufferView].byteStride || g.bufferViews[a.bufferView].extensions?.EXT_meshopt_compression?.byteStride || n * T.BYTES_PER_ELEMENT,
      out = new Float64Array(a.count * n),
      bytes = new Uint8Array(v)
    for (let k = 0; k < a.count; k++) {
      const s = new T(bytes.slice((a.byteOffset || 0) + k * stride, (a.byteOffset || 0) + k * stride + n * T.BYTES_PER_ELEMENT).buffer)
      for (let c = 0; c < n; c++) out[k * n + c] = a.normalized ? s[c] / top : s[c]
    }
    return out
  }
const V = [], W = [], F = [], names = []
let G = null, unit = 2
for (const n of g.nodes) if (n.extras?.hip) unit = n.extras.unit ?? 2
g.nodes.forEach((n) => {
  if (n.mesh === undefined || n.skin === undefined) return
  const mesh = g.meshes[n.mesh], label = (n.name || mesh.name || '').replace(/^mesh_/, '')
  if (/^far_|hair|glasses|gear/.test(label)) return
  const skin = g.skins[n.skin], inv = read(skin.inverseBindMatrices), order = skin.joints.map((j) => JOINTS.indexOf(g.nodes[j].name))
  if (!G) {
    // where every joint is when nothing is turned: that is with the arms held out
    const node = JOINTS.map((m) => g.nodes.findIndex((x) => x.name === m)), up = node.map((k) => g.nodes.findIndex((x) => x.children?.includes(k)))
    G = []
    JOINTS.forEach((_, k) => {
      const t = g.nodes[node[k]].translation || [0, 0, 0], u = node.indexOf(up[k])
      G.push(u < 0 ? [...t] : t.map((v, c) => v + G[u][c]))
    })
  }
  for (const p of mesh.primitives) {
    const P = read(p.attributes.POSITION), Ji = read(p.attributes.JOINTS_0), Wi = read(p.attributes.WEIGHTS_0), I = p.indices === undefined ? Array.from({ length: P.length / 3 }, (_, k) => k) : read(p.indices), base = V.length
    for (let k = 0; k < P.length / 3; k++) {
      const w = new Array(55).fill(0), at = [0, 0, 0]
      let sum = 0
      for (let c = 0; c < 4; c++) {
        const v = Wi[k * 4 + c]
        if (!v) continue
        const b = Ji[k * 4 + c], e = inv.subarray(b * 16, b * 16 + 16), T = G[order[b]], nm = JOINTS[order[b]]
        for (let r = 0; r < 3; r++) at[r] += v * (e[r] * P[k * 3] + e[4 + r] * P[k * 3 + 1] + e[8 + r] * P[k * 3 + 2] + e[12 + r] + T[r])
        let m = MAP.indexOf(nm)
        if (m < 0) m = /lipBottom|LipBottom|tongue/.test(nm) ? 22 : 15 // the joints of the face belong to the head, the lower lip to the jaw
        w[m] += v
        sum += v
      }
      V.push(at.map((v) => v / sum))
      W.push(w.map((v) => +(v / sum).toFixed(4)))
    }
    for (const k of I) F.push(base + k)
    names.push([label, P.length / 3])
  }
})
const joints = MAP.map((m) => G[JOINTS.indexOf(m)])
const lo = [0, 1, 2].map((c) => Math.min(...V.map((v) => v[c]))), hi = [0, 1, 2].map((c) => Math.max(...V.map((v) => v[c])))
console.log(name, 'unit', unit, 'from', lo.map((v) => +v.toFixed(3)), 'to', hi.map((v) => +v.toFixed(3)), names.map((n) => n.join(' ')).join(', '))
console.log('joints: hips', joints[0].map((v) => +v.toFixed(3)), 'head', joints[15].map((v) => +v.toFixed(3)), 'left hand', joints[20].map((v) => +v.toFixed(3)), 'left foot', joints[7].map((v) => +v.toFixed(3)))
fs.writeFileSync(to, JSON.stringify({ name, V: V.map((v) => v.map((x) => +x.toFixed(5))), F, W, J: joints.map((v) => v.map((x) => +x.toFixed(5))) }))
