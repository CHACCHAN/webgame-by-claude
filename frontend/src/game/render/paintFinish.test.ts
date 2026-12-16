import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import type { NodeMaterial } from 'three/webgpu';
import { CAR_SPECS, VEHICLE_ORDER } from '../vehicle/carSpecs';
import { COLORS } from '../vehicle/paints';
import { createCarMaterials, FINISH, paintFinish } from './CarModel';

/** a material's part of a shader's key as three.js spells it (`RenderObject.getMaterialCacheKey`: a number as zero or not) */
function key(m: THREE.Material) {
  const keys = Object.keys(m);
  for (let p = Object.getPrototypeOf(m); p; p = Object.getPrototypeOf(p)) {
    const d = Object.getOwnPropertyDescriptors(p);
    for (const k in d) if (typeof d[k].get === 'function') keys.push(k);
  }
  let out = (m as NodeMaterial).customProgramCacheKey();
  for (const k of keys) {
    if (/^(is[A-Z]|_)|^(visible|version|uuid|name|opacity|userData)$/.test(k)) continue;
    const v = (m as unknown as Record<string, unknown>)[k];
    const s = v !== null && typeof v === 'number' ? (k === 'side' ? String(v) : v !== 0 ? '1' : '0') : v !== null && typeof v === 'object' ? '{}' : String(v);
    out += `${k}:${s},`;
  }
  return out;
}

describe('paint finishes', () => {
  it('are numbers on one shader: every swatch of every vehicle, a change of swatch, bare metal and the two-tone', () => {
    for (const r of Object.values(FINISH)) for (const v of Object.values(r)) expect(v).toBeGreaterThan(0);
    const keys = new Set<string>();
    for (const id of VEHICLE_ORDER) {
      const spec = CAR_SPECS[id];
      for (const c of COLORS[id]) {
        const mats = createCarMaterials(spec, c);
        keys.add(key(mats.paint));
        keys.add(key(mats.accent));
        // (the car select's change of swatch on a shown vehicle)
        for (const other of COLORS[id]) {
          paintFinish(mats.paint, spec, other);
          keys.add(key(mats.paint));
        }
      }
    }
    expect([...keys]).toHaveLength(1);
  });
});
