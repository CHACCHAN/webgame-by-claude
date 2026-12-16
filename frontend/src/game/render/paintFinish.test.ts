import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { CAR_SPECS, VEHICLE_ORDER } from '../vehicle/carSpecs';
import { COLORS } from '../vehicle/paints';
import { createCarMaterials, FINISH, paintFinish } from './CarModel';

/**
 * A material's part of a shader's key, by three.js' own `RenderObject.getMaterialCacheKey` (a number counts as zero
 * or not; on WebGPU), for an object without geometry: what a change of paint can change. (Imported from three's
 * sources at run time: the package's types do not declare that module.)
 */
async function keyOf() {
  const at = 'three/src/renderers/common/RenderObject.js';
  const { default: RenderObject } = await import(/* @vite-ignore */ at);
  const own = RenderObject.prototype.getMaterialCacheKey as (this: unknown) => number;
  return (m: THREE.Material) => own.call({ object: { receiveShadow: true }, material: m, renderer: { backend: { isWebGPUBackend: true } }, clippingContextCacheKey: '', context: { id: 0 } });
}

describe('paint finishes', () => {
  it('are numbers on one shader: every swatch of every vehicle, a change of swatch, bare metal and the two-tone', async () => {
    const key = await keyOf();
    for (const r of Object.values(FINISH)) for (const v of Object.values(r)) expect(v).toBeGreaterThan(0);
    const keys = new Set<number>();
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
    // (the key does tell a number at zero from one that is not: a clear coat of 0 would be another shader)
    const bare = createCarMaterials(CAR_SPECS[VEHICLE_ORDER[0]]).paint as THREE.MeshPhysicalMaterial;
    const before = key(bare);
    bare.clearcoat = 0;
    expect(key(bare)).not.toBe(before);
  });
});
