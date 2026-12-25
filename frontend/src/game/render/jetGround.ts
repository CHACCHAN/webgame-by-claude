import * as THREE from 'three';
import { Fn, If, Loop, diffuseColor, dot, int, positionWorld, renderGroup, smoothstep, uniform, vec3 } from 'three/tsl';
import { renderTable } from './renderTable';
import type { CarVisual } from './CarVisual';
import type { Float, Vec4 } from './tslNoise';

// Short, luminous sections of the exhaust. The two ends travel with
// the nozzle, including when the aircraft pitches up to leave the field.
const LIMIT = 6;
const entries = Array.from({ length: LIMIT * 2 }, () => new THREE.Vector4());
const data = renderTable(entries);
const count = uniform(0, 'int').setGroup(renderGroup);
const origin = new THREE.Vector3(), axis = new THREE.Vector3();

/** Followed vehicle first, then nearby cars in order of camera distance. */
export function jetLightSources(cars: readonly Pick<CarVisual, 'rig' | 'root'>[], eye: THREE.Vector3) {
  let n = 0;
  for (const { rig, root } of cars) {
    if (!rig.jet || !root.visible) continue;
    rig.root.updateWorldMatrix(true, false);
    axis.set(0, 0, -1).transformDirection(rig.root.matrixWorld);
    for (const { pos, radius, flame } of rig.jet.nozzles) {
      if (flame.ab < 0.001) continue;
      origin.copy(pos).applyMatrix4(rig.root.matrixWorld);
      const near = 1 - THREE.MathUtils.smoothstep(origin.distanceToSquared(eye), 85 ** 2, 150 ** 2);
      if (near <= 0) continue;
      const end = 4.5 * radius;
      entries[2 * n].set(origin.x, origin.y, origin.z, near * flame.ab * radius);
      entries[2 * n + 1].set(axis.x, axis.y, axis.z, end);
      if (++n === LIMIT) break;
    }
    if (n === LIMIT) break;
  }
  count.value = n;
  return n;
}

/** The diffuse return on pavement and the dry lake. Wet specular
 * images belong to the water film, as for the other moving emitters. */
export const jetWash = Fn(() => {
  const sum = vec3(0).toVar();
  Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => {
    const k = i.mul(2);
    const a = (data.element(k) as unknown as Vec4).toVar();
    const to = a.xyz.sub(positionWorld).toVar();
    const d2 = dot(to, to).toVar();
    If(d2.lessThan(225), () => {
      const line = (data.element(k.add(1)) as unknown as Vec4).toVar();
      const axis = line.xyz, length = line.w;
      // Integrate cos(theta) / distance² over a finite line source.
      // The perpendicular distance includes the finite width of the jet.
      const start = dot(to, axis).toVar();
      const end = start.add(length).toVar();
      const h2 = d2.sub(start.mul(start)).max(0).add(0.18).toVar();
      const cosine = (t: Float) => t.div(t.mul(t).add(h2).sqrt());
      const height = to.y.add(axis.y.mul(length).mul(0.5)).max(0);
      const integral = cosine(end).sub(cosine(start)).max(0).mul(height).div(h2);
      const fade = smoothstep(49, 225, d2).oneMinus();
      sum.addAssign(vec3(1, 0.45, 0.23).mul(integral).mul(fade).mul(a.w));
    });
  });
  return sum.mul(diffuseColor.rgb);
})();
