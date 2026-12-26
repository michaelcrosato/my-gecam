import { BufferAttribute, BufferGeometry, Sphere } from 'three/webgpu';

/**
 * Two of three.js' own questions about a shape, answered straight from its numbers instead of corner by corner through objects: how large a ball it fits into, and which way its corners
 * face. A world asks them some hundred times while it is being built. The answers are the same to the last bit (tests/start.test.ts); shapes that are packed, woven or bent go the usual way.
 */
const plain = (a: BufferAttribute | undefined): Float32Array | null => (a?.isBufferAttribute && a.itemSize === 3 && !a.normalized && a.array instanceof Float32Array ? a.array : null);
const sphere = BufferGeometry.prototype.computeBoundingSphere, normals = BufferGeometry.prototype.computeVertexNormals;
/** three.js' own two, to hold these against. */
export const own = { sphere, normals };

BufferGeometry.prototype.computeBoundingSphere = function (this: BufferGeometry): void {
  const at = this.attributes.position as BufferAttribute | undefined, p = plain(at); if (!p || !at!.count || this.morphAttributes.position) return sphere.call(this);
  const n = at!.count * 3; let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
  const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5; let far = 0;
  for (let i = 0; i < n; i += 3) { const x = cx - p[i], y = cy - p[i + 1], z = cz - p[i + 2]; far = Math.max(far, x * x + y * y + z * z); }
  if (Number.isNaN(far)) return sphere.call(this); // it says so
  this.boundingSphere ??= new Sphere(); this.boundingSphere.center.set(cx, cy, cz); this.boundingSphere.radius = Math.sqrt(far);
};
BufferGeometry.prototype.computeVertexNormals = function (this: BufferGeometry): void {
  const p = plain(this.attributes.position as BufferAttribute | undefined), I = this.index?.array; if (!p || !I || this.attributes.normal) return normals.call(this);
  const N = new Float32Array((this.attributes.position as BufferAttribute).count * 3), at = new BufferAttribute(N, 3);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2], vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const ax = N[a] + x, ay = N[a + 1] + y, az = N[a + 2] + z, bx = N[b] + x, by = N[b + 1] + y, bz = N[b + 2] + z, dx = N[c] + x, dy = N[c + 1] + y, dz = N[c + 2] + z; // all three are read before any is written, as there
    N[a] = ax; N[a + 1] = ay; N[a + 2] = az; N[b] = bx; N[b + 1] = by; N[b + 2] = bz; N[c] = dx; N[c + 1] = dy; N[c + 2] = dz;
  }
  for (let i = 0; i < N.length; i += 3) { const x = N[i], y = N[i + 1], z = N[i + 2], k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); N[i] = x * k; N[i + 1] = y * k; N[i + 2] = z * k; }
  this.setAttribute('normal', at); at.needsUpdate = true;
};
