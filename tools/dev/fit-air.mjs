// Twilight in full spectrum against three channels: which Rayleigh and ozone numbers give the colours a camera sees?
const X = { 400: .01, 410: .02, 420: .03, 430: .06, 440: .125, 450: .17, 460: .35, 470: .36, 480: .72, 490: .76, 500: 1.2, 510: 1.6, 520: 1.8, 530: 2.7, 540: 2.9, 550: 3.3, 560: 3.9, 570: 4.6, 580: 4.6, 590: 4.5, 600: 5.1, 610: 4.7, 620: 4.0, 630: 3.6, 640: 2.9, 650: 2.5, 660: 2.1, 670: 1.7, 680: 1.35, 690: 1.1, 700: .9 };
const L = Object.keys(X).map(Number), oz = (l) => X[l] * 0.57e-3, ray = (l) => 13.558e-3 * (550 / l) ** 4.08;
const g = (x, m, a, b) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
const cmf = (l) => [1.056 * g(l, 599.8, .0264, .0323) + .362 * g(l, 442, .0624, .0374) - .065 * g(l, 501.1, .049, .0382), .821 * g(l, 568.8, .0213, .0247) + .286 * g(l, 530.9, .0613, .0322), 1.217 * g(l, 437, .0845, .0278) + .681 * g(l, 459, .0385, .0725)];
const planck = (l) => (1 / l ** 5) / (Math.exp(1.4388e7 / (l * 5800)) - 1) * 1e14;
const rgb = ([x, y, z]) => [3.2406 * x - 1.5372 * y - .4986 * z, -.9689 * x + 1.8758 * y + .0415 * z, .0557 * x - .204 * y + 1.057 * z];
const R0 = 6360, R1 = 6460;
function optical(h, mu) { // Rayleigh and ozone lengths up to space, or null if the ground is in the way
  const r = R0 + h, b = r * mu, ground = b * b - r * r + R0 * R0; if (mu < 0 && ground > 0) return null; const t = -b + Math.sqrt(b * b - r * r + R1 * R1), n = 120; let a = 0, o = 0, m = 0;
  for (let i = 0; i < n; i++) { const s = t * (i + .5) / n, x = Math.sqrt(r * r + s * s + 2 * s * b) - R0; a += Math.exp(-x / 8) * t / n; o += Math.max(0, 1 - Math.abs(x - 25) / 15) * t / n; m += Math.exp(-x / 1.2) * t / n; } return [a, o, m];
}
function path(alt, el, away) { // points along a view ray: scattering weight and the lengths to eye plus sun
  const e = el * Math.PI / 180, a = alt * Math.PI / 180, d = [Math.cos(e) * (away ? -1 : 1), Math.sin(e)], s = [Math.cos(a), Math.sin(a)], pts = []; let A = 0, O = 0, M = 0; const b = R0 * d[1], t = -b + Math.sqrt(b * b - R0 * R0 + R1 * R1), n = 160; let last = 0;
  for (let i = 0; i < n; i++) { const u = ((i + 1) / n) ** 2 * t, dt = u - last, m = last + dt / 2; last = u; const p = [d[0] * m, R0 + d[1] * m], r = Math.hypot(...p), h = r - R0, mu = (p[0] * s[0] + p[1] * s[1]) / r, k = optical(h, mu), ra = Math.exp(-h / 8), o = Math.max(0, 1 - Math.abs(h - 25) / 15), me = Math.exp(-h / 1.2);
    A += ra * dt; O += o * dt; M += me * dt; if (k) pts.push([ra * dt, A + k[0], O + k[1], M + k[2]]); } return pts;
}
const mie = 4.4e-3 * 1.5, sum = (pts, r, o) => pts.reduce((s, [w, A, O, M]) => s + w * r * Math.exp(-A * r - O * o - M * mie), 0);
const white = [0, 0, 0]; for (const l of L) cmf(l).forEach((c, i) => white[i] += c * planck(l)); const W = rgb(white);
const cases = []; for (const alt of [40, 10, 3, 0, -2, -4, -6]) for (const [el, away] of [[90, false], [25, true]]) cases.push({ alt, el, pts: path(alt, el, away) });
for (const c of cases) { const xyz = [0, 0, 0]; for (const l of L) { const v = sum(c.pts, ray(l), oz(l)) * planck(l); cmf(l).forEach((k, i) => xyz[i] += k * v); } c.true = rgb(xyz).map((v, i) => v / W[i]); }
const model = (c, r, o) => r.map((x, i) => sum(c.pts, x, o[i])), hue = (v) => { const m = Math.max(...v); return v.map((x) => (x / m).toFixed(2)).join(' '); };
const err = (r, o) => cases.reduce((s, c) => { const m = model(c, r, o), a = Math.log(m[0] / m[1]) - Math.log(Math.max(.02, c.true[0] / c.true[1])), b = Math.log(m[2] / m[1]) - Math.log(c.true[2] / c.true[1]); return s + a * a + b * b; }, 0);
const old = [[5.802e-3, 13.558e-3, 33.1e-3], [.65e-3, 1.881e-3, .085e-3]];
let best = old.map((v) => [...v]), e = err(...best); console.log('old error', e.toFixed(3));
const fit = (which) => { let b = old.map((v) => [...v]), e = err(...b); for (let step = .5; step > .004; step *= .7) for (let k = 0; k < 12; k++) for (const [j, i] of which) for (const f of [1 + step, 1 / (1 + step)]) { const t = b.map((v) => [...v]); t[j][i] *= f; const x = err(...t); if (x < e) { e = x; b = t; } } return [b, e]; };
const [o1, e1] = fit([[1, 0], [1, 1], [1, 2]]), [o2, e2] = fit([[1, 0], [1, 1], [1, 2], [0, 0], [0, 1], [0, 2]]);
const show = (n, b, e) => console.log(n, 'error', e.toFixed(3), 'rayleigh', b[0].map((x) => (x * 1e3).toFixed(2)).join(' '), 'ozone', b[1].map((x) => (x * 1e3).toFixed(3)).join(' '));
show('ozone only', o1, e1); show('both', o2, e2);
for (const c of cases) console.log(`sun ${String(c.alt).padStart(3)}, looking ${c.el}: true ${hue(c.true)} | old ${hue(model(c, ...old))} | ozone ${hue(model(c, ...o1))} | both ${hue(model(c, ...o2))}`);
console.log('\nThe sun itself');
const sunCases = [0.3, 1, 2, 4, 8, 15, 30, 60].map((alt) => { const k = optical(0.05, Math.sin(alt * Math.PI / 180)), xyz = [0, 0, 0]; for (const l of L) { const v = Math.exp(-k[0] * ray(l) - k[1] * oz(l)) * planck(l); cmf(l).forEach((q, i) => xyz[i] += q * v); } return { alt, k, true: rgb(xyz).map((v, i) => v / W[i]) }; });
const dir = (c, r, o) => r.map((x, i) => Math.exp(-c.k[0] * x - c.k[1] * o[i])), f3 = (v) => v.map((x) => x.toFixed(3)).join(' ');
for (const c of sunCases) console.log(`sun ${c.alt}: true ${f3(c.true)} | old ${f3(dir(c, ...old))} | both ${f3(dir(c, ...o2))}`);
