import { Quaternion, Vector3 } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Game } from '../contract.ts';
import type { Rect } from './room.ts';
import type { Space } from './space.ts';
import { playersOf } from '../core/seats.ts';
import { show, tongue, width } from '../core/tongue.ts';

/** Seconds a name stands: when the picture first comes, and whenever somebody looks for himself. */
const FIRST = 6, AGAIN = 2.4;
/**
 * Which of them am I? Names over the heads of those who share a picture, each in his colour: when it begins, when one pushes the stick he does not need or sets off again after a rest, when
 * he has been put back beside the others. Whoever has got out of the picture has his name at the edge of it, on his side. They lie over the picture and are not on the tape.
 */
export class Marks {
  private readonly g: Game; private readonly root: HTMLElement; private readonly all = new Map<Player, { el: HTMLElement; shown: number }>();
  constructor(g: Game, root: HTMLElement) { this.g = g; this.root = root; }
  /** The names that are up, each with the place its arrow points from and its letters. */
  private up: { x: number; y: number; side: string; long: number }[] = [];
  /** Where they are, in units of this picture: whoever writes something goes round them. */
  taken({ W, H }: Space): Rect[] { return this.up.map(({ x, y, side, long }) => { const w = long * 10.5 + (side ? 14 : 0), x0 = x * W - (side === 'left' ? 0 : side ? w : w / 2), y1 = y * H + (side ? 13 : 0); return { what: 'name', x0, x1: x0 + w, y0: y1 - 26, y1 }; }); }
  frame(dt: number): void {
    this.up.length = 0; const off = { left: 0, right: 0 }, { g } = this, cam = g.cam, t = Math.tan((cam.fov * Math.PI) / 360), back = turn.copy(cam.quaternion).invert();
    for (const p of playersOf(g)) {
      let m = this.all.get(p); if (!m) { const el = document.createElement('div'); el.className = 'mark'; el.style.setProperty('--who', p.color); el.innerHTML = '<b></b><i></i>'; tongue.guide(el.firstElementChild as HTMLElement).textContent = show('who', p.name); this.root.append(el); this.all.set(p, (m = { el, shown: 0 })); }
      const v = p.vehicle as { half?: readonly number[]; position: Vector3 } | null; if (v) at.copy(v.position).setY(v.position.y + (v.half?.[1] ?? 0.8) * 2 + 0.5); else at.copy(p.head).setY(p.head.y + 0.32);
      const seen = cam.inFrame(at, { seen: false }), want = !p.out && p.alive && (g.time < FIRST || g.time - p.sought < AGAIN || !seen); m.shown = Math.min(1, Math.max(0, m.shown + (want ? dt / 0.12 : -dt / 0.35))); m.el.style.opacity = m.shown.toFixed(2); m.el.hidden = !m.shown; if (!m.shown) continue;
      // Out of the picture: on the side to which he has gone.
      let x = seen?.x ?? 0.5, y = seen?.y ?? 0.5, side = ''; if (!seen) { at.sub(cam.position).applyQuaternion(back); const k = at.x / Math.max(0.05, Math.abs(at.z)) / t; side = k < 0 ? 'left' : 'right'; x = 0.5 + Math.min(1, Math.max(-1, at.z > 0 ? Math.sign(at.x || 1) : k)) / 2; }
      if (side) y += 0.075 * off[side as 'left']++; // one under the other
      x = Math.min(0.955, Math.max(0.045, x)); y = Math.min(0.95, Math.max(0.09, y)); this.up.push({ x, y, side, long: width(show('who', p.name)) }); m.el.dataset['side'] = side; Object.assign(m.el.style, { left: `${(x * 100).toFixed(2)}%`, top: `${(y * 100).toFixed(2)}%` });
    }
  }
  clear(): void { for (const m of this.all.values()) m.el.remove(); this.all.clear(); }
}
const at = new Vector3(), turn = new Quaternion();
export const MARK_CSS = `
.mark{position:absolute;transform:translate(-50%,-100%);display:grid;justify-items:center;gap:.12em;font:400 max(calc(var(--u)*3.5),15px)/1 var(--sans);color:var(--who);text-shadow:0 0 .1em #000,0 .06em .2em #000,0 0 .5em #000a;pointer-events:none}
.mark[hidden]{display:none}.mark b{font-weight:400}
.mark i{width:0;height:0;border:.3em solid #0000;border-top:.42em solid var(--who);border-bottom:0;filter:drop-shadow(0 0 .08em #000)}
.mark[data-side=left]{transform:translate(0,-50%);grid-auto-flow:column;align-items:center}.mark[data-side=left] b{order:2}.mark[data-side=left] i{border:.3em solid #0000;border-right:.42em solid var(--who);border-left:0}
.mark[data-side=right]{transform:translate(-100%,-50%);grid-auto-flow:column;align-items:center}.mark[data-side=right] i{border:.3em solid #0000;border-left:.42em solid var(--who);border-right:0}
.whose{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*1.2)}
.whose .offer{display:flex;align-items:center;gap:calc(var(--u)*1.4)}
.whose .offer .prompt{order:2}.whose .offer::before{content:attr(data-who);position:static;height:auto;width:auto;background:none;box-shadow:none;font:400 max(calc(var(--u)*3.6),15px)/1 var(--sans);color:var(--who);text-shadow:0 0 .1em #000,0 .06em .2em #000}
.whose .offer::after{background:var(--who)}
.notice.his{border-inline-start:.28em solid var(--who)}.notice.his b{color:var(--who)}
.over:has(>.ask) .mark,.over:has(>.leaf) .mark{visibility:hidden}
`;
