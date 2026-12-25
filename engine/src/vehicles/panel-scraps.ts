import { CanvasTexture, LinearMipmapLinearFilter, MeshStandardMaterial, SRGBColorSpace } from 'three/webgpu';
import type { Kit, P2, P3 } from './flight-kit.ts';

type C2 = OffscreenCanvasRenderingContext2D;
/** The card a pilot has taped to his panel: a heading, and lines of a word and a figure. */
export interface Card { title: string; lines: readonly (readonly [word: string, figure: string])[] }
/** Where each piece lies on the sheet, in pixels: left, top, width, height. */
const W = 768, H = 512, AT = { card: [4, 4, 330, 440], snap: [344, 4, 300, 268], limit: [344, 284, 250, 44], quiet: [344, 336, 170, 34], tape: [344, 380, 200, 46], strip: [560, 380, 90, 36], worn: [4, 470, 740, 26] } as const;
export type Scrap = keyof typeof AT;
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Marker Felt", cursive', TYPE = '"Courier New", Courier, "Liberation Mono", monospace';

/** Everything a pilot keeps on his panel, printed on one sheet: the card with his route, a snapshot, placards, a strip of tape with a word on it. `limit`: what the placard says. */
export function scraps(card: Card, limit: string, seed: number): MeshStandardMaterial {
  let s = seed; const r = () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; }, k = new OffscreenCanvas(W, H), c = k.getContext('2d')!; c.fillStyle = '#141414'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle';
  const piece = (id: Scrap, draw: (w: number, h: number) => void) => { const [x, y, w, h] = AT[id]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); draw(w, h); c.restore(); };
  const stained = (w: number, h: number, color: string) => { c.fillStyle = color; c.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '120,90,40' : '255,250,230'},${0.03 + r() * 0.05})`; c.beginPath(); c.arc(r() * w, r() * h, 10 + r() * 60, 0, 7); c.fill(); } };
  piece('card', (w, h) => {
    stained(w, h, '#cdbd92'); c.strokeStyle = 'rgba(90,70,40,0.35)'; c.lineWidth = 2; for (const y of [h * 0.34, h * 0.67]) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + 3); c.stroke(); } // it has been folded in three
    c.strokeStyle = 'rgba(110,70,30,0.28)'; c.lineWidth = 7; c.beginPath(); c.arc(w * 0.78, h * 0.86, 46, 0.4, 5.6); c.stroke();
    c.fillStyle = '#2a241c'; c.textAlign = 'left'; c.font = `700 46px ${TYPE}`; c.fillText(card.title.slice(0, 11), 20, 40); c.fillRect(18, 66, w - 36, 5);
    const n = Math.max(4, card.lines.length), step = Math.min(70, (h - 92) / n); card.lines.slice(0, 7).forEach(([a, b], i) => { const y = 106 + i * step + r() * 3; c.fillStyle = '#2a241c'; c.font = `700 ${Math.min(40, step * 0.62)}px ${TYPE}`; c.textAlign = 'left'; c.fillText(a, 14, y, w - 28 - (b ? 92 : 0)); c.textAlign = 'right'; c.fillStyle = '#23406e'; c.font = `700 ${Math.min(50, step * 0.8)}px ${HAND}`; c.fillText(b, w - 10, y); }); // typed, the courses in pencil
    c.strokeStyle = 'rgba(150,40,30,0.8)'; c.lineWidth = 4; c.beginPath(); c.moveTo(24, 118); c.quadraticCurveTo(w * 0.4, 126, w * 0.6, 116); c.stroke(); // the first one is done
  });
  piece('snap', (w, h) => {
    c.fillStyle = '#ddd6c2'; c.fillRect(0, 0, w, h); c.beginPath(); c.rect(16, 16, w - 32, h - 58); c.clip(); const g = c.createLinearGradient(0, 16, 0, h - 40); g.addColorStop(0, '#8fa8b4'); g.addColorStop(0.45, '#d8cfae'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#6b7c86'; c.beginPath(); c.moveTo(0, 120); for (const [x, y] of [[50, 74], [92, 104], [140, 52], [196, 110], [236, 84], [300, 128], [300, 268], [0, 268]]) c.lineTo(x, y); c.fill(); c.fillStyle = '#d9d6c8'; c.beginPath(); c.moveTo(140, 52); c.lineTo(122, 80); c.lineTo(142, 74); c.lineTo(160, 84); c.fill();
    c.fillStyle = '#4b5239'; c.fillRect(0, 128, w, 26); c.fillStyle = '#8d8a5c'; c.fillRect(0, 150, w, h); // a lake shore, somebody in a red jacket, and his dog
    c.fillStyle = '#a3372a'; c.beginPath(); c.ellipse(118, 150, 19, 34, 0, 0, 7); c.fill(); c.fillStyle = '#33383f'; c.fillRect(104, 174, 12, 40); c.fillRect(121, 174, 12, 40); c.fillStyle = '#c79c7c'; c.beginPath(); c.arc(118, 108, 11, 0, 7); c.fill(); c.fillStyle = '#3a2a1c'; c.beginPath(); c.arc(118, 102, 12, 3.1, 6.3); c.fill();
    c.fillStyle = '#2b2622'; c.beginPath(); c.ellipse(172, 192, 24, 11, 0, 0, 7); c.fill(); c.beginPath(); c.arc(196, 178, 9, 0, 7); c.fill(); for (const x of [154, 164, 180, 190]) c.fillRect(x, 194, 5, 22); c.fillStyle = 'rgba(220,150,70,0.16)'; c.fillRect(0, 0, w, h);
  });
  const plate = (id: Scrap, text: string, size: number) => piece(id, (w, h) => { c.fillStyle = '#17171a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8d8672'; c.lineWidth = 2; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = '#d8d0ba'; c.textAlign = 'center'; c.font = `700 ${size}px Arial, "Liberation Sans", sans-serif`; c.fillText(text, w / 2, h / 2 + 1, w - 20); });
  plate('limit', limit, 22); plate('quiet', 'NO SMOKING', 20);
  piece('tape', (w, h) => { stained(w, h, '#cfc39c'); c.fillStyle = '#28303f'; c.textAlign = 'center'; c.font = `700 30px ${HAND}`; c.fillText(['STICKS!', 'PULL HARD', 'SLOW', 'OIL 2 QT'][Math.floor(r() * 4)], w / 2, h / 2 + 2); }); piece('strip', (w, h) => stained(w, h, '#c9b98a'));
  piece('worn', (w, h) => { c.fillStyle = '#1b1b1c'; c.fillRect(0, 0, w, h); for (let x = 4; x < w; x += 3 + r() * r() * 70) { const l = 3 + r() * r() * 46, d = 2 + r() * r() * h * 0.7; c.fillStyle = ['#a39d8e', '#8b8679', '#6e6a60'][Math.floor(r() * 3)]; c.beginPath(); c.moveTo(x, h); c.lineTo(x + l * 0.2, h - d); c.lineTo(x + l * 0.7, h - d * 0.8); c.lineTo(x + l, h); c.fill(); x += l; } }); // an edge where the paint has gone
  const t = new CanvasTexture(k as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; return new MeshStandardMaterial({ map: t, roughness: 0.82 });
}
/** Lays a piece on a plate that faces +z: its middle, its height in metres, how far it is turned and how far its loose lower edge stands off. */
export function lay(k: Kit, id: Scrap, x: number, y: number, z: number, high: number, turn = 0, curl = 0): void {
  const [px, py, w, h] = AT[id], wide = (high * w) / h, c = Math.cos(turn), s = Math.sin(turn);
  k.skin('scraps', 2, curl ? 6 : 1, (u, v): P3 => { const a = (u - 0.5) * wide, b = (v - 0.5) * high; return [x + a * c - b * s, y + a * s + b * c, z + curl * (1 - v) ** 2]; }, { uv: (u, v): P2 => [(px + 1 + u * (w - 2)) / W, (py + 1 + (1 - v) * (h - 2)) / H] });
}
