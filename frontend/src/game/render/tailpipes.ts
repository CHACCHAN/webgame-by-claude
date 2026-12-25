import * as THREE from 'three';
import type { CarId } from '../vehicle/carSpecs';

export interface Outlet {
  readonly position: THREE.Vector3;
  readonly axis: THREE.Vector3;
  readonly radius: number;
}

export function outlet(x: number, y: number, z: number, r: number, dx = 0, dy = 0, dz = -1): Outlet {
  return { position: new THREE.Vector3(x, y, z), axis: new THREE.Vector3(dx, dy, dz).normalize(), radius: r };
}

// The bores in the shipped GLBs, after the body fit and quantisation.
// Metres in the moving shell / bike chassis. The bounds of the silencer
// do not locate the mouth, especially on a twin or upswept exhaust.
const mouths: Partial<Record<CarId, readonly Outlet[]>> = {
  hayate: [outlet(0.4203, 0.3037, -2.2021, 0.023, 0.0046, 0.0076)],
  raijin: [outlet(0.4572, 0.2979, -2.2872, 0.0423, 0.0075, 0.0155)],
  shiden: [
    outlet(-0.5115, 0.3307, -2.1848, 0.0290, 0.0259, 0.0581, -0.998),
    outlet(-0.4368, 0.3301, -2.1812, 0.0289, 0.0254, 0.0604, -0.9979),
  ],
  supra: [outlet(0.5138, 0.2627, -2.2305, 0.0414, 0.0057, 0.0058)],
  r34: [outlet(0.5283, 0.2867, -2.2979, 0.0475, 0.0001, 0.0078)],
  s15: [
    outlet(0.3585, 0.2846, -2.1688, 0.0318, -0.0149, 0.004),
    outlet(0.4437, 0.2845, -2.1688, 0.0318, -0.0183, 0.0033),
  ],
  nsr250r: [-0.17, 0.17].map(x => outlet(x, 0.7521, -0.9542, 0.0151, 0, 0.5882, -0.8087)),
  ninjah2: [0.5736, 0.6076].map(y => outlet(-0.216, y, -0.8028, 0.0145, -0.0738, 0.4026, -0.9124)),
  hayabusa: [-1, 1].map(i => outlet(i * 0.2069, 0.5694, -1.0197, 0.0235, i * 0.0414, 0.3061, -0.9511)),
};

// The remodelled cars' and bikes' own (`<id>.next.glb`, carAssets.ts `NEXT_CARS`, BikeModel.ts `NEXT_BIKES`). They take the entry above when they
// become `<id>.glb`.
const nextMouths: Partial<Record<CarId, readonly Outlet[]>> = {
  r34: [outlet(0.4, 0.339, -2.302, 0.0435, 0, 0.02)],
  s15: [outlet(0.366, 0.293, -2.14, 0.0326, 0, -0.01), outlet(0.4505, 0.293, -2.14, 0.0326, 0, -0.01)],
  supra: [outlet(0.516, 0.286, -2.242, 0.0405, 0, -0.0165)],
  hayate: [outlet(0.4203, 0.3037, -2.2021, 0.0184, 0, -0.05)],
  hayabusa: [-1, 1].map(i => outlet(i * 0.2562, 0.5301, -1.1058, 0.0242, i * 0.0176, 0.2783, -0.9603)),
  ninjah2: [outlet(-0.215, 0.6069, -0.7902, 0.017, -0.074, 0.4027, -0.9123), outlet(-0.2163, 0.5703, -0.8062, 0.017, -0.074, 0.4027, -0.9123)],
  nsr250r: [-0.17, 0.17].map(x => outlet(x, 0.7339, -0.9291, 0.016, 0, 0.5873, -0.8094)),
  raijin: [outlet(0.4565, 0.296, -2.292, 0.0445, 0, -0.02)],
  shiden: [outlet(-0.5385, 0.335, -2.156, 0.0285, 0, -0.02), outlet(-0.4685, 0.323, -2.17, 0.0285, 0, -0.02)],
};

export function tailpipes(id: CarId, remodelled = false): readonly Outlet[] {
  return (remodelled && nextMouths[id]) || (mouths[id] ?? []);
}
