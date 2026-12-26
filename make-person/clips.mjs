// Reads my-gecam's recorded movements as turns of the 55 SMPL-X joints, 30 a second. It only reads the engine.
//   node --experimental-strip-types clips.mjs list                                   what there is
//   node --experimental-strip-types clips.mjs moves.json m_walk_slow_01 ...          writes those, for  person.py pack name moves.json
// ENGINE is the my-gecam folder; it is found by itself when this lies in my-gecam/reference/.../make-person
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

let root = process.env.ENGINE || path.dirname(fileURLToPath(import.meta.url))
while (!process.env.ENGINE && !fs.existsSync(path.join(root, 'engine/src/people/clips.ts'))) {
  const up = path.dirname(root)
  if (up === root) throw new Error('set ENGINE to the my-gecam folder')
  root = up
}
const part = (f) => import(pathToFileURL(path.join(root, 'engine/src/people', f)).href)
const { readPack, inflate } = await part('clips.ts'), { J, N } = await part('rig.ts')

// the engine's names, in the order of SMPL-X's joints
const fingers = (s) => [...['Index', 'Middle', 'Little', 'Ring'].flatMap((n) => ['Proximal', 'Intermediate', 'Distal'].map((k) => s + n + k)), s + 'ThumbMetacarpal', s + 'ThumbProximal', s + 'ThumbDistal']
export const MAP = [
  'hips', 'leftUpperLeg', 'rightUpperLeg', 'spine', 'leftLowerLeg', 'rightLowerLeg', 'chest', 'leftFoot', 'rightFoot', 'upperChest', 'leftToes', 'rightToes',
  'neck', 'leftShoulder', 'rightShoulder', 'head', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand',
  'jaw', 'leftEye', 'rightEye', ...fingers('left'), ...fingers('right'),
]

const clips = []
for (const f of fs.readdirSync(path.join(root, 'library/clips')).filter((f) => f.endsWith('.motions'))) clips.push(...readPack(await inflate(new Uint8Array(fs.readFileSync(path.join(root, 'library/clips', f))))))
const [to, ...names] = process.argv.slice(2)
if (!to || to === 'list') {
  for (const c of clips) console.log(`${c.name}  ${c.seconds.toFixed(1)} s${c.loop ? ', loops' : ''}${c.speed ? `, ${c.speed.toFixed(2)} m/s` : ''}`)
} else {
  const out = {}
  for (const name of names) {
    const c = clips.find((x) => x.name === name)
    if (!c) throw new Error(`no movement called ${name}; "list" shows them`)
    const n = Math.round(c.seconds * 30) + 1, q = [], h = []
    for (let i = 0; i < n; i++) {
      const Q = new Float32Array(N * 4), hips = [0, 0, 0], way = [0, 0, 0], t = Math.min(c.seconds, i / 30)
      c.sample(t, 1, Q)
      c.hips(t, 1, 1, hips)
      c.root(t, 1, way)
      for (const m of MAP) {
        const o = J[m] * 4, l = Math.hypot(Q[o], Q[o + 1], Q[o + 2], Q[o + 3]) || 1
        for (let k = 0; k < 4; k++) q.push(+(Q[o + k] / l).toFixed(4)) // x, y, z, w
      }
      h.push(...[...hips, ...way].map((v) => +v.toFixed(4)))
    }
    out[name] = { n, loop: c.loop, cut: c.cut, speed: c.speed, hip: c.hip, q, h }
    console.log(name, n, 'poses')
  }
  fs.writeFileSync(to, JSON.stringify(out))
}
