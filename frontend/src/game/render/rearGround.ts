import * as THREE from 'three';
import { Fn, If, Loop, dot, int, normalWorldGeometry, positionWorld, renderGroup, smoothstep, uniform, vec3 } from 'three/tsl';
import { LAMP_SHARE } from './lampShare';
import { renderTable } from './renderTable';
import type { Vec4 } from './tslNoise';

// Irradiance at one metre, in the street lamps' units. The lenses are
// deliberately dimmed for display, and a dark lens atlas can need an
// extra gain. Neither correction belongs in the return on the ground.
export const REAR_LIGHT = { lit: 0.39, brake: 2.8, reverse: 4.9, flash: 1.0 };
type Lamp = 'lit' | 'brake' | 'reverse';
export type RearLamp = (at: THREE.Vector3, back: THREE.Vector3, kind: Lamp) => void;
export type FlashImage = (at: THREE.Vector3, back: THREE.Vector3, colour: THREE.Color, radius: number) => void;

interface Carrier {
  rearLamps(add: RearLamp): void;
}
export interface Flashes {
  images(add: FlashImage): void;
}

const limit = 8;
const entries = Array.from({ length: 3 * limit }, () => new THREE.Vector4());
const rows = renderTable(entries);
const count = uniform(0, 'int').setGroup(renderGroup);
const red = new THREE.Color(1, 0.011, 0.005), white = new THREE.Color(1, 0.94, 0.79);

/** Followed car first, then the nearest rivals. The short flash also
 * throws light towards the bumper. Its solid angle scales with area. */
export function rearLightSources(cars: readonly Carrier[], eye: THREE.Vector3, flashes?: Flashes) {
  let n = 0;
  const add = (at: THREE.Vector3, back: THREE.Vector3, tint: THREE.Color, power: number, flame: boolean) => {
    if (n === limit) return;
    const fade = 1 - THREE.MathUtils.smoothstep(at.distanceToSquared(eye), 32 ** 2, 55 ** 2);
    if (fade <= 0 || power <= 0) return;
    entries[3 * n].set(at.x, at.y, at.z, power * fade * LAMP_SHARE.rear);
    entries[3 * n + 1].set(back.x, back.y, back.z, flame ? 1 : 0);
    entries[3 * n + 2].set(tint.r, tint.g, tint.b, 0);
    n++;
  };
  const lamp: RearLamp = (at, back, kind) => add(at, back, kind === 'reverse' ? white : red, REAR_LIGHT[kind], false);
  cars[0]?.rearLamps(lamp);
  flashes?.images((at, back, tint, radius) => add(at, back, tint, REAR_LIGHT.flash * 12 * radius * radius, true));
  for (let i = 1; i < cars.length && n < limit; i++) cars[i].rearLamps(lamp);
  count.value = n;
  return n;
}

/** Broad, soft rear lobes on the ground. No light through the rear panel
 * or floor. The wet film adds its own view-dependent image separately. */
export const rearIrradiance = Fn(() => {
  const sum = vec3(0).toVar();
  const normal = normalWorldGeometry.toVar();
  Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => {
    const k = i.mul(3);
    const first = (rows.element(k) as unknown as Vec4).toVar();
    const to = first.xyz.sub(positionWorld).toVar();
    const d2 = dot(to, to).toVar();
    If(d2.lessThan(36), () => {
      const facing = (rows.element(k.add(1)) as unknown as Vec4).toVar();
      const tint = (rows.element(k.add(2)) as unknown as Vec4).xyz;
      const along = dot(facing.xyz, to).negate().toVar();
      const inv = d2.add(0.018).sqrt().reciprocal().toVar();
      // (a lens sends most of its light straight back and less and less downwards. Up to 12-25 it was all or nothing within half a
      // metre: a red band began across the road with a straight edge behind the bumper)
      const forward = along.mul(inv).add(facing.w.mul(0.82)).clamp().pow2();
      const clear = smoothstep(-0.02, 0.32, along.add(facing.w.mul(0.31)));
      const incidence = dot(to, normal).mul(inv).clamp();
      const gain = incidence.mul(forward).mul(clear).mul(smoothstep(9, 36, d2).oneMinus());
      sum.addAssign(tint.mul(first.w.mul(gain).div(d2.add(0.018))));
    });
  });
  return sum;
})();
