import type { Object3D } from 'three/webgpu';

/** What nature has to know of somebody who has built on or beside its land. A yard is a `Claim`; roads bring their own. */
export interface Claimed {
  readonly owner: Object3D;
  /** Height of the claimed ground, and of the country round it (null when it stands on somebody else's land). World space. */
  readonly y: number;
  readonly country: ((x: number, z: number) => number) | null;
  /** Metres to the claimed ground; negative inside it, by how far. */
  out(x: number, z: number): number;
  /** Height of the claimed ground next to a place, where it is not the same everywhere: a road. */
  level?(x: number, z: number): number;
  /** A road: beside it the land gets back to its own height as soon as a bank of 1:2 allows, and what grows there is a verge and no lawn. */
  readonly verge?: boolean;
}
/**
 * A piece of land somebody has built on: the yard of a house, a street, a shop with its car park. Nature yields to it: its land is level
 * there and lies below it, nothing grows through it, and where the building has drawn open country round itself no hill of a wood buries that.
 */
export class Claim implements Claimed {
  readonly owner: Object3D;
  /** Height of the yard, and of the country round it (null when it stands on somebody else's land). World space. */
  readonly y: number;
  readonly country: ((x: number, z: number) => number) | null;
  private rect: readonly [number, number, number, number];
  private c: number; private s: number;
  /** `rect`: x0, z0, x1, z1 in the owner's own space, `y` in the same space; `country` likewise. */
  constructor(owner: Object3D, rect: readonly [number, number, number, number], y: number, country: ((x: number, z: number) => number) | null) {
    this.owner = owner; this.rect = rect; this.y = owner.position.y + y; this.c = Math.cos(owner.rotation.y); this.s = Math.sin(owner.rotation.y);
    this.country = country && ((x, z) => { const [u, v] = this.local(x, z); return owner.position.y + country(u, v); });
  }
  private local(x: number, z: number): [number, number] { const a = x - this.owner.position.x, b = z - this.owner.position.z; return [a * this.c - b * this.s, a * this.s + b * this.c]; }
  /** Metres to the yard; negative inside it, by how far. */
  out(x: number, z: number): number {
    const [u, v] = this.local(x, z), [x0, z0, x1, z1] = this.rect, a = Math.max(x0 - u, u - x1), b = Math.max(z0 - v, v - z1);
    return a <= 0 && b <= 0 ? Math.max(a, b) : Math.hypot(Math.max(a, 0), Math.max(b, 0));
  }
}
