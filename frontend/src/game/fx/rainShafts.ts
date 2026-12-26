import * as THREE from 'three';
import type { FieldLamp } from '../render/lampField';

/** Extra rain only in the illuminated part of the distant street. One pool feeds a tail
 * of the existing LineSegments draw. Slots may reorder without moving any streak. */
export const SHAFTS = 5, RAIN_PER_LAMP = 768, SHAFT_RADIUS = 6;
const OUTER = 91, INNER = 14;
const DELTA = new THREE.Vector3();

/** Skip the roof and its immediate edges. The nearby drops use the precise roof
 * polygons. Far lamps need this test too, outside the nearby roof uniform bank. */
function sheltered(p: THREE.Vector3, roofs: Float32Array) {
  for (let i = 0; i < roofs.length; i += 9) {
    if (p.y - 9 > roofs[i + 8]) continue;
    const x0 = Math.min(roofs[i], roofs[i + 2], roofs[i + 4], roofs[i + 6]);
    const x1 = Math.max(roofs[i], roofs[i + 2], roofs[i + 4], roofs[i + 6]);
    const z0 = Math.min(roofs[i + 1], roofs[i + 3], roofs[i + 5], roofs[i + 7]);
    const z1 = Math.max(roofs[i + 1], roofs[i + 3], roofs[i + 5], roofs[i + 7]);
    const dx = Math.max(x0 - p.x, p.x - x1, 0), dz = Math.max(z0 - p.z, p.z - z1, 0);
    if (dx * dx + dz * dz < SHAFT_RADIUS ** 2) return true;
  }
  return false;
}

export class RainShafts {
  readonly fixtures = Array.from({ length: SHAFTS }, () => new THREE.Vector4());
  private outside: { p: THREE.Vector3; seed: number; score: number }[] = [];
  private candidates: typeof this.outside = [];

  setStreet(lamps: readonly FieldLamp[], roofs: Float32Array) {
    this.outside = lamps.filter(({ position }) => !sheltered(position, roofs))
      .map(({ position: p }, i) => ({ p, seed: (i + 1) * 0.61803399 % 1, score: 0 }));
    this.candidates.length = 0;
  }

  pick(eye: THREE.Vector3, forward: THREE.Vector3) {
    const near = this.candidates;
    near.length = 0;
    for (const lamp of this.outside) {
      DELTA.subVectors(lamp.p, eye);
      const d2 = DELTA.lengthSq();
      if (d2 > OUTER ** 2 || d2 < INNER ** 2) continue;
      const front = DELTA.dot(forward);
      if (front < 0.25 * Math.sqrt(d2) - SHAFT_RADIUS) continue;
      lamp.score = d2 / Math.max(front, 1);
      near.push(lamp);
    }
    if (near.length > SHAFTS) near.sort((a, b) => a.score - b.score);
    const count = Math.min(SHAFTS, near.length);
    for (let j = 0; j < count; j++) {
      const { p, seed } = near[j];
      this.fixtures[j].set(p.x, p.y, p.z, seed);
    }
    return count;
  }
}
