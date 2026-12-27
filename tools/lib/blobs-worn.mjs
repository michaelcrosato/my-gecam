// Whether the garments of a person of blobs are each of one piece. Games dye them (engine/src/people/look.ts), and a shirt that is blue down to the hip and white below gives him away.
/** Colour as the eye tells it apart; folds change the light more than the colour, so light counts less. */
const seen = (c, i) => { const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116), [r, g, b] = [0, 1, 2].map((k) => { const v = c[i * 3 + k] / 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b); return [(116 * y - 16) / 2.2, 500 * (f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505) - y), 200 * (y - f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089))]; };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Pairs of blobs side by side on one surface, and how far one stands off the other, in metres. */
function neighbours(b, use, reach = 0.018, most = 7) {
  const P = b.place, N = b.normal, W = 128, H = 128, D = 64, first = new Int32Array(W * H * D).fill(-1), next = new Int32Array(b.n), at = new Int32Array(b.n), near = [], out = []; // boxes of `reach`: 2.3 m wide and high, 1.15 m deep
  for (let i = 0; i < b.n; i++) { if (!use[i]) continue; const c = [P[i * 3] / reach + W / 2, P[i * 3 + 1] / reach + 4, P[i * 3 + 2] / reach + D / 2].map((v, k) => Math.min([W, H, D][k] - 2, Math.max(1, Math.floor(v)))); at[i] = (c[0] * H + c[1]) * D + c[2]; next[i] = first[at[i]]; first[at[i]] = i; }
  for (let i = 0; i < b.n; i++) {
    if (!use[i]) continue; const a = i * 3; near.length = 0;
    for (let k = 0; k < 27; k++) for (let j = first[at[i] + (((k % 3) - 1) * H + (Math.floor(k / 3) % 3) - 1) * D + Math.floor(k / 9) - 1]; j >= 0; j = next[j]) {
      const c = j * 3, x = P[c] - P[a], y = P[c + 1] - P[a + 1], z = P[c + 2] - P[a + 2], l = x * x + y * y + z * z; if (j === i || l > reach * reach || N[a] * N[c] + N[a + 1] * N[c + 1] + N[a + 2] * N[c + 2] < 8000) continue;
      const nx = N[a] + N[c], ny = N[a + 1] + N[c + 1], nz = N[a + 2] + N[c + 2]; near.push([l, j, Math.abs(x * nx + y * ny + z * nz) / Math.hypot(nx, ny, nz)]);
    }
    if (near.length > most) near.sort((p, q) => p[0] - q[0]); for (let k = 0; k < near.length && k < most; k++) out.push([i, near[k][1], near[k][2]]);
  }
  return out;
}
/**
 * `split`: so many neighbours of one colour, with no hem between them, lie in the top on one side and in the trousers on the other. A clean line around the waist has up to 600, a ragged one or a coat that is dyed in two
 * colours thousands. `loose`: the share of top and of trousers that lies about in crumbs instead of hanging together. `b`: columns of a file of blobs; `worn`: the garment of each.
 */
export function onePiece(b, worn = b.worn) {
  const use = Uint8Array.from({ length: b.n }, (_, i) => +(b.alpha[i] > 60 && (worn[i] > 0 || b.part[i] === 0))), pairs = neighbours(b, use), root = Int32Array.from({ length: b.n }, (_, i) => i), top = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, border = [];
  for (const p of pairs) if (worn[p[0]] === worn[p[1]]) root[top(p[0])] = top(p[1]); else if (worn[p[0]] * worn[p[1]] === 2) border.push(p);
  const by = new Set(border.flatMap((p) => [p[0], p[1]])), L = []; let around = []; for (let r = 0; r < 2; r++) { around = pairs.filter((p) => by.has(p[0])); for (const p of around) by.add(p[1]); } around = pairs.filter((p) => by.has(p[0])); for (const p of around) for (const i of [p[0], p[1]]) L[i] ??= seen(b.color, i); // only the colours along the border matter
  for (let r = 0; r < 3; r++) { const sum = new Map(); for (const [i, j] of around) { const w = Math.exp(-(far(L[i], L[j]) ** 2) / 60); let s = sum.get(i); if (!s) sum.set(i, (s = [...L[i], 1])); for (let k = 0; k < 3; k++) s[k] += w * L[j][k]; s[3] += w; } for (const [i, s] of sum) L[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; } // smooth within a colour, never across an edge
  let split = 0; for (const [i, j, off] of border) if (far(L[i], L[j]) + 9 * Math.min(1.4, Math.max(0, (off - 0.003) / 0.004)) ** 2 < 4) split++;
  const size = new Int32Array(b.n), all = [0, 0, 0, 0], crumbs = [0, 0, 0, 0]; for (let i = 0; i < b.n; i++) if (use[i]) size[top(i)]++; for (let i = 0; i < b.n; i++) if (use[i]) { all[worn[i]]++; if (size[top(i)] < 40) crumbs[worn[i]]++; }
  return { split, loose: [1, 2].map((k) => crumbs[k] / Math.max(1, all[k])) };
}
