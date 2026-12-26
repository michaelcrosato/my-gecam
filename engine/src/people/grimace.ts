import { J, qmul, type Skeleton80 } from './rig.ts';

/**
 * The shapes of a face as movements of its joints: how far the jaw turns, in degrees, then the way of each joint in tenths of a millimetre (left, up, forward). Joints with a
 * capital are on both sides, here the left one. Taken from the shapes of the library's heads, which are the same for all of them; the joints give them back to within a tenth.
 * People made of blobs have no shapes, only joints: with this they speak, blink and frown like everybody else.
 */
const SHAPES: Record<string, string> = {
  viseme_PP: '0, lipBottom 0 18 -14, LipBottom 0 25 -23, lipTop 0 -27 -17, MouthCorner 0 28 -1',
  viseme_FF: '0, lipBottom 0 -9 -10, tongue 0 78 78, LipBottom 0 43 -10, lipTop 0 40 0, MouthCorner 0 12 0, Masseter 0 11 2',
  viseme_TH: '0.8, lipBottom 0 -78 -1, tongue 0 52 108, LipBottom 30 -58 0, lipTop 0 16 0, MouthCorner 26 -4 0',
  viseme_DD: '3.5, lipBottom 0 -69 -24, tongue 0 9 0, LipBottom 0 -56 -21, lipTop 0 21 0, LipTop -1 -32 0, MouthCorner -32 -33 -1',
  viseme_kk: '0.5, lipBottom 0 -67 1, tongue 0 7 1, LipBottom 0 -62 1, lipTop 0 12 0, LipTop 0 12 0',
  viseme_CH: '0.6, lipBottom 0 -78 33, tongue 0 8 1, LipBottom -1 -61 -6, lipTop 0 46 59, LipTop -15 9 51, MouthCorner -22 1 0',
  viseme_SS: '0.2, lipBottom 0 -50 0, LipBottom 2 -18 0, LipTop 1 9 0, MouthCorner 68 39 -61',
  viseme_nn: '0.5, lipBottom 0 -73 24, LipBottom 26 -32 19, lipTop 0 23 0, LipTop 1 -9 0, MouthCorner -33 2 1',
  viseme_RR: '0.2, lipBottom 0 -40 15, LipBottom 0 -17 1, lipTop 0 -19 0, LipTop 0 -30 0, MouthCorner -24 0 0',
  viseme_aa: '14.1, lipBottom 0 36 -42, tongue 0 -1 -25, LipBottom -2 38 -36, lipTop 0 17 0, LipTop -33 -18 1, MouthCorner -66 -26 -11, Nasolabial -1 -54 3, Masseter -46 0 -11, Cheek 0 -12 1, nose 0 -9 -1',
  viseme_E: '2.3, lipBottom 0 -21 -39, LipBottom 45 11 -108, MouthCorner 2 28 -71',
  viseme_ih: '2.4, lipBottom 0 -36 -4, LipBottom 0 -21 -5, LipTop 0 -18 0, MouthCorner 0 -6 -42',
  viseme_oh: '6.4, lipBottom 0 -19 -8, LipBottom 0 3 -7, lipTop 0 -16 0, LipTop -37 -30 0, MouthCorner -95 -46 -1, Nasolabial -65 -2 0, Masseter -44 1 -2, Cheek -42 0 0',
  viseme_ou: '0, lipBottom 0 -5 45, LipBottom -16 15 0, lipTop 0 17 42, LipTop -16 -12 2, MouthCorner -26 0 0',
  blinkLeft: '0, leftLidTop 0 -110 0',
  blinkRight: '0, rightLidTop 0 -110 -6',
  eyesWide: '0, LidTop 0 37 0',
  eyesSquint: '0, LidTop 0 -40 0, LidBottom 0 49 0',
  browInnerUp: '0, BrowInner 0 49 0, browMiddle 0 131 0',
  browOuterUp: '0, BrowInner 0 37 0, BrowOuter 0 88 0, browMiddle 0 38 0',
  browDown: '0, BrowInner -152 -117 3, BrowOuter -12 -51 65, browMiddle 0 -80 -22',
  jawOpen: '10.6, lipBottom 0 15 -2, LipBottom 0 10 -2, Masseter 0 -9 3',
  smile: '0, LipTop 0 13 0, MouthCorner 80 56 0',
  frown: '0, lipBottom 0 21 6, LipBottom 0 17 3, LipTop 0 -31 0, MouthCorner 0 -86 0, Nasolabial 0 -40 0, Masseter 0 -49 0',
  mouthStretch: '0.1, lipBottom 0 16 0, LipBottom 2 16 0, lipTop 0 -70 0, LipTop 0 -65 1, MouthCorner 46 -93 -35, Nasolabial 1 -87 -3, nose 0 -22 1',
  noseSneer: '0, lipTop 0 24 0, LipTop 0 23 0, Nasolabial 0 93 -22, Cheek 0 34 48, BrowInner -34 -51 0, browMiddle 0 -67 0, nose 0 67 -4',
  upperLipUp: '0, lipTop 0 24 0, Cheek 0 0 20',
  lipPress: '0, lipBottom 0 32 0, LipBottom -1 40 0, lipTop 0 -22 0, LipTop 0 -30 1, MouthCorner -44 -2 -1, Nasolabial -1 -23 -1',
};
interface Way { turn: number; moves: [joint: number, x: number, y: number, z: number][] }
let ways: [string, Way][] | null = null;
const read = (): [string, Way][] => Object.entries(SHAPES).map(([name, text]) => {
  const [turn, ...rest] = text.split(', '), moves: Way['moves'] = []; for (const r of rest) { const [n, x, y, z] = r.split(' '), v = [+x, +y, +z].map((k) => k / 1e4); if (/^[A-Z]/.test(n)) moves.push([J['left' + n], v[0], v[1], v[2]], [J['right' + n], -v[0], v[1], v[2]]); else moves.push([J[n], v[0], v[1], v[2]]); }
  return [name, { turn: (+turn * Math.PI) / 180, moves }];
});
const r4 = new Float64Array(4), q4 = new Float64Array(4);

/** Puts a face on: `now` holds each shape's strength, 0..1. Returns how far the mouth is open, 0..1. Call it before the skeleton is solved. */
export function grimace(sk: Skeleton80, now: Readonly<Record<string, number>>, size = 1): number {
  let turn = 0; for (const [name, w] of (ways ??= read())) { const k = now[name]; if (!(k > 0.003)) continue; turn += w.turn * k; for (const [j, x, y, z] of w.moves) { const o = j * 3, s = k * size; sk.t[o] += x * s; sk.t[o + 1] += y * s; sk.t[o + 2] += z * s; } }
  const o = J.jaw * 4; if (turn) { r4[0] = Math.sin(turn / 2); r4[1] = r4[2] = 0; r4[3] = Math.cos(turn / 2); qmul(q4, 0, r4, 0, sk.q, o); sk.q.set(q4, o); }
  const all = 2 * Math.asin(Math.max(-1, Math.min(1, sk.q[o] * Math.sign(sk.q[o + 3] || 1)))), u = Math.min(1, Math.max(0, (all - 0.02) / 0.07)); return u * u * (3 - 2 * u); // the movement may have opened it, too
}
