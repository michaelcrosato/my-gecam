import { Box3, Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import { type Closed, type Grasp, mirrored, unpack } from '../vehicles/grip.ts';
import { FITS } from './fits.ts';

/**
 * Hands that really close round things: for every thing it has been worked out beforehand (library/make/things/fits.ts) where the palm lies on it and how far each finger bends until its skin touches, for hands as men and as women have them.
 * A fit is told from the thing's own `grip`: where the hand is, seen from there, as a right hand; a left one is its mirror image.
 */
export interface Fitted { /** Where the hand is, in the space of the thing. */ readonly hand: Matrix4; readonly closed: Closed }
type Side = 'left' | 'right';
const known = new Map<string, Grasp | null>(), X = new Vector3(), Y = new Vector3(), Z = new Vector3(), P = new Vector3(), C = new Vector3(), box = new Box3(), inv = new Matrix4();
const fitOf = (key: string): Grasp | null => { let g = known.get(key); if (g === undefined) known.set(key, (g = Object.hasOwn(FITS, key) ? unpack(FITS[key]!) : null)); return g; };
/** Kinds of hold that are a fist round a handle: a thick handle has its middle farther from the palm, and `grip` lies on the palm's side of it. */
const FIST = /^(club|pole|push|mic|torch|umbrella)$/, LIES = /^(cup|flat|ball|camera|radio)$/;
/**
 * The mark for the hand that takes it. A `grip` is made for a right hand. A left one closes round a handle from the other side; what lies in the hand has to lie on its palm as well: a mug is turned until its ear is on the left, a book is
 * taken by its other edge, and on the back of a remote control the thumb changes sides, for it still points ahead.
 */
export function sided(o: Object3D, grip: Matrix4, side: Side, hold: string, radius = 0.012): Matrix4 {
  if (side === 'right' || !(FIST.test(hold) || LIES.test(hold))) return grip; if (FIST.test(hold)) return grip.clone().multiply(new Matrix4().makeTranslation(2 * (0.012 - radius), 0, 0));
  grip.extractBasis(X, Y, Z); P.setFromMatrixPosition(grip).addScaledVector(X, radius - 0.012); // its middle, there
  if (hold === 'flat' && Math.abs(Z.z) > 0.7 && Math.abs(Y.y) < 0.5) Y.negate(); // it lies along the hand
  else { o.updateWorldMatrix(true, true); inv.copy(o.matrixWorld).invert(); box.setFromObject(o).applyMatrix4(inv).getCenter(C); P.addScaledVector(Z, -2 * C.subVectors(P, C).dot(Z)); Z.negate(); }
  P.addScaledVector(X, 0.012 - radius); return new Matrix4().makeBasis(X.negate(), Y, Z).setPosition(P);
}
/** How a hand of that build (`HandSkin.kind`) holds a thing; `mark` is its mark for that hand (`sided`), in the space of the thing. Null where nobody has worked it out. */
export function fitted(id: string, build: string, side: Side, mark: Matrix4, second = false): Fitted | null {
  const g = fitOf(`${build} ${id}${second ? ' 2' : ''}`); return g && { hand: mark.clone().multiply(side === 'right' ? g.hand : mirrored(g.hand)), closed: g.closed };
}
