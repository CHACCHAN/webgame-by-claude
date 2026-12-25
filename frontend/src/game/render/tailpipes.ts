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

// The bores in the shipped GLBs, after quantisation.
// Metres in the moving shell / bike chassis. The bounds of the silencer
// do not locate the mouth, especially on a twin or upswept exhaust.
const mouths: Partial<Record<CarId, readonly Outlet[]>> = {
  hayate: [outlet(0.4203, 0.3037, -2.2021, 0.0184, 0, -0.05)],
  raijin: [outlet(0.4565, 0.296, -2.292, 0.0445, 0, -0.02)],
  shiden: [outlet(-0.5385, 0.335, -2.156, 0.0285, 0, -0.02), outlet(-0.4685, 0.323, -2.17, 0.0285, 0, -0.02)],
  supra: [outlet(0.516, 0.286, -2.242, 0.0405, 0, -0.0165)],
  r34: [outlet(0.4, 0.339, -2.302, 0.0435, 0, 0.02)],
  s15: [outlet(0.366, 0.293, -2.14, 0.0326, 0, -0.01), outlet(0.4505, 0.293, -2.14, 0.0326, 0, -0.01)],
  nsr250r: [-0.17, 0.17].map(x => outlet(x, 0.7339, -0.9291, 0.016, 0, 0.5873, -0.8094)),
  ninjah2: [outlet(-0.215, 0.6069, -0.7902, 0.017, -0.074, 0.4027, -0.9123), outlet(-0.2163, 0.5703, -0.8062, 0.017, -0.074, 0.4027, -0.9123)],
  hayabusa: [-1, 1].map(i => outlet(i * 0.2562, 0.5301, -1.1058, 0.0242, i * 0.0176, 0.2783, -0.9603)),
};

export function tailpipes(id: CarId): readonly Outlet[] {
  return mouths[id] ?? [];
}
