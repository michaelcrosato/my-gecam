/** The room under the lid of a boot, in the car's own space, metres. Measured on the models by library/make/vehicles/boots.ts, which writes this file. */
export interface BootRoom { /** The level place luggage stands on, and what it has to be lifted over. */ readonly floor: number; readonly sill: number; /** z of its end at the back and of its end towards the seats; how far it goes to either side. */ readonly back: number; readonly front: number; readonly half: number; /** How high the lid is when it is shut: z, y, z, y ... from the back to the front. */ readonly lid: readonly number[]; /** A gate that lies flat behind it when it is open, so long. */ readonly gate?: number }
/** Cars that are not here have no place for more than a handbag: a hatch with its shelf in, a sports car. */
export const BOOTS: Readonly<Record<string, BootRoom>> = {
  sedan_us: { floor: 0.55, back: 2.29, front: 1.5, half: 0.61, sill: 0.55, lid: [2.27, 0.88, 2.12, 0.89, 1.97, 0.9, 1.82, 0.92, 1.67, 0.93, 1.52, 0.94] },
  sedan_us_old: { floor: 0.51, back: 2.17, front: 1.43, half: 0.58, sill: 0.71, lid: [2.15, 0.82, 2, 0.84, 1.85, 0.85, 1.75, 0.86, 1.6, 0.87, 1.45, 0.88] },
  wagon_us: { floor: 0.55, back: 2.28, front: 1.64, half: 0.5, sill: 0.55, lid: [2.26, 0.87, 2.16, 0.88, 2.01, 0.96, 1.91, 1.03, 1.76, 1.23, 1.66, 1.28] },
  sedan_jp: { floor: 0.58, back: 2.01, front: 1.62, half: 0.6, sill: 0.8, lid: [1.99, 0.88, 1.94, 0.88, 1.84, 0.89, 1.79, 0.89, 1.69, 0.9, 1.64, 0.9] },
  coupe_jp: { floor: 0.4, back: 2.1, front: 1.66, half: 0.61, sill: 0.91, lid: [2.08, 0.9, 1.98, 0.91, 1.93, 0.91, 1.83, 0.92, 1.78, 0.91, 1.68, 0.91] },
  gt_jp: { floor: 0.4, back: 1.93, front: 1.54, half: 0.6, sill: 1.11, lid: [1.91, 0.95, 1.86, 0.95, 1.76, 0.95, 1.71, 0.96, 1.61, 0.95, 1.56, 0.95] },
  sedan_eu: { floor: 0.55, back: 2.22, front: 1.53, half: 0.6, sill: 0.96, lid: [2.2, 0.95, 2.05, 0.96, 1.95, 0.96, 1.8, 0.97, 1.7, 0.97, 1.55, 0.97] },
  police_us: { floor: 0.55, back: 2.29, front: 1.5, half: 0.61, sill: 0.55, lid: [2.27, 0.88, 2.12, 0.89, 1.97, 0.9, 1.82, 0.92, 1.67, 0.93, 1.52, 0.94] },
  police_jp: { floor: 0.55, back: 2.18, front: 1.49, half: 0.6, sill: 0.94, lid: [2.16, 0.94, 2.01, 0.95, 1.91, 0.95, 1.76, 0.95, 1.66, 0.95, 1.51, 0.95] },
  taxi_us: { floor: 0.62, back: 2.35, front: 1.81, half: 0.69, sill: 0.76, lid: [2.33, 1.02, 2.23, 1.07, 2.13, 1.1, 2.03, 1.11, 1.93, 1.12, 1.83, 1.13] },
  taxi_jp: { floor: 0.55, back: 2.2, front: 1.51, half: 0.6, sill: 0.94, lid: [2.18, 0.94, 2.03, 0.95, 1.93, 0.95, 1.78, 0.95, 1.68, 0.95, 1.53, 0.95] },
  van_us: { floor: 0.63, back: 2.3, front: 0.86, half: 0.53, sill: 0.64, lid: [2.28, 1.44, 1.98, 1.92, 1.73, 1.93, 1.43, 1.93, 1.18, 1.93, 0.88, 1.93] },
  pickup_us: { floor: 0.65, back: 2.46, front: 0.37, half: 0.53, sill: 0.65, lid: [2.44, 1.17, 2.04, 2.6, 1.64, 2.6, 1.19, 2.6, 0.79, 2.6, 0.39, 1.85], gate: 0.52 },
  truck_jp: { floor: 0.9, back: 2.89, front: 0.35, half: 0.69, sill: 0.9, lid: [2.87, 2.6, 2.37, 2.6, 1.87, 2.6, 1.37, 2.6, 0.87, 2.6, 0.37, 2.6] },
  ambulance_us: { floor: 0.58, back: 2.43, front: 0.04, half: 0.53, sill: 0.59, lid: [2.41, 1.39, 1.96, 1.88, 1.46, 1.88, 1.01, 1.88, 0.51, 1.88, 0.06, 1.88] },
};
