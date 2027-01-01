import { type Box3, type Object3D, Vector3 } from 'three/webgpu';
import type { Surface } from '../contract.ts';

/**
 * Things of the library that stand there loosely, and what they weigh, kilograms: a car does not stop at them, it sends them flying. Whoever wants one that stands fast says `loose: false`,
 * and anything else can be made loose with a weight.
 */
export const LOOSE: Readonly<Record<string, number>> = {
  traffic_cone: 3, road_barrel: 7, barrier_striped: 14, saw_horse: 8, wet_floor_sign: 2, sign_hand_painted: 7, protest_sign: 2,
  cardboard_box: 2, cardboard_box_taped: 3, carton: 3, crate_plastic: 2, crate_wood: 8, milk_crate: 2, beer_crate: 12, fish_crate: 4, fish_crate_full: 16, mail_crate: 4, pallet: 18, lobster_pot: 9,
  trash_can_metal: 8, trash_can_rusty: 9, trash_can_full: 14, trash_bag: 5, wheelie_bin: 14, bin_pedal: 3, bucket: 2, bucket_metal: 2, bucket_bait: 3, mop_bucket: 7, flower_pot: 4, plant_potted: 10, laundry_basket_full: 6, mail_bag: 8,
  chair_plastic: 4, chair_painted: 6, chair_school: 6, chair_broken: 5, chair_tubular_green: 6, dining_chair_cross: 7, folding_chair_orange: 4, folding_chair_camp: 3, stool_wood: 5, stool_light: 3, office_chair: 12, rocking_horse: 9,
  suitcase: 9, suitcase_leather: 6, suitcases_old: 15, toolbox_closed: 9, shopping_cart: 22, bicycle: 14, bicycle_city: 16, wheelchair: 17, wheelchair_old: 18, oil_drum_blue: 18, oil_drum_red: 16, oil_drum_rusty: 17, tyre_old: 9, hay_bale: 18,
};
/** One of them: its weight, its middle and half its size in its own space, and how far it reaches from where it is put down, metres in the world. */
export interface Light { readonly kg: number; readonly at: Vector3; readonly half: Vector3; readonly r: number; readonly surface: Surface }
/** `box`: how large it is in its own space. */
export function lightOf(o: Object3D, box: Box3, kg: number, surface: Surface = 'wood'): Light { const at = new Vector3(), half = new Vector3(); if (!box.isEmpty()) { box.getCenter(at); box.getSize(half).multiplyScalar(0.5); } return { kg, at, half, r: (at.length() + half.length()) * o.matrixWorld.getMaxScaleOnAxis(), surface }; }
