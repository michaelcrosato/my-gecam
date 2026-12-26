import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, type Object3D, SRGBColorSpace } from 'three/webgpu';
import { fit, type Ink } from '../ui/lettering.ts';

/** Pixels across one side of the cube: on tape it is seldom as large as that. */
const SIDE = 128;
/** What the printer made for the station: its channel in white on a blue disc, or its letters in blue across the whole side. */
export function print(c: Ink, station: string): void {
  const few = [...station].length < 3; c.fillStyle = '#e4e3dd'; c.fillRect(0, 0, SIDE, SIDE); c.fillStyle = '#1f3f95'; if (few) { c.beginPath(); c.arc(SIDE / 2, SIDE / 2, SIDE * 0.39, 0, 7); c.fill(); c.fillStyle = '#f2f1ea'; }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; const f = fit(c, station, 'broadcast', SIDE * (few ? 0.68 : 0.6), SIDE * (few ? 0.56 : 0.86), { min: SIDE * 0.3 });
  c.save(); c.translate(SIDE / 2, SIDE / 2 + f.size * 0.36); c.transform(f.squeeze, 0, -0.17, 1, 0, 0); c.fillText(station, 0, 0); c.restore();
}
/** Whose sign it is, for one run: every reporter of the station carries the same. */
export class StationSign {
  private readonly station: string; private made: MeshStandardMaterial | null = null;
  constructor(station: string) { this.station = station; }
  /** Puts it on the blank cube of a microphone, on all four sides, upright when the microphone points up. Without a canvas, in tests, the cube stays blank. */
  on(microphone: Object3D): void {
    if (typeof OffscreenCanvas === 'undefined') return; const blank: Mesh[] = []; microphone.traverse((o) => { const m = o as Mesh; if (m.isMesh && (m.material as { name?: string }).name === 'flag') blank.push(m); });
    for (const m of blank) {
      m.geometry.computeBoundingBox(); const box = m.geometry.boundingBox!, size = box.max.clone().sub(box.min).multiplyScalar(1.02), cube = new Mesh(new BoxGeometry(size.x, size.y, size.z), this.material); box.getCenter(cube.position); cube.name = 'station sign'; m.add(cube);
    }
  }
  private get material(): MeshStandardMaterial {
    if (this.made) return this.made; const sheet = new OffscreenCanvas(SIDE, SIDE); print(sheet.getContext('2d')!, this.station);
    const map = new CanvasTexture(sheet as unknown as HTMLCanvasElement); map.colorSpace = SRGBColorSpace; map.anisotropy = 8; return (this.made = new MeshStandardMaterial({ map, roughness: 0.6 }));
  }
}
