import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CAR_SPECS, VEHICLE_ORDER } from '../vehicle/carSpecs';
import { COLORS, paintFinishOf } from '../vehicle/paints';
import { createCarMaterials, deep, FINISH, paintFinish, paintParts, pigment, schemePartNames } from './CarModel';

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
    // (which paints show flakes close by is a number beside the recipe, taken back with the paint)
    const grained = createCarMaterials(CAR_SPECS.r34).paint;
    for (const c of COLORS.r34) {
      paintFinish(grained, CAR_SPECS.r34, c);
      expect(grained.userData.flakes > 0, c).toBe(['metallic', 'pearl'].includes(paintFinishOf(CAR_SPECS.r34, c).finish));
    }
    // (the key does tell a number at zero from one that is not: a clear coat of 0 would be another shader)
    const bare = createCarMaterials(CAR_SPECS[VEHICLE_ORDER[0]]).paint as THREE.MeshPhysicalMaterial;
    const before = key(bare);
    bare.clearcoat = 0;
    expect(key(bare)).not.toBe(before);
  });

  it("recolours a scheme's other parts and puts the model's own back, on the same shader", async () => {
    const key = await keyOf();
    expect([...schemePartNames(CAR_SPECS.hayate)]).toEqual(['accent']);
    expect(new Set(schemePartNames(CAR_SPECS.nsr250r))).toEqual(new Set(['rim', 'livery_red', 'accent2']));
    expect(schemePartNames(CAR_SPECS.supra).size).toBe(0);
    // the AE86: its two-tones' lower body is the live `accent` paint
    const mats = createCarMaterials(CAR_SPECS.hayate);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), mats.accent));
    const accent = mats.accent as THREE.MeshPhysicalMaterial;
    const own = accent.color.getHexString();
    const keys = new Set([key(accent)]);
    for (const c of [...COLORS.hayate, ...COLORS.hayate]) {
      paintParts(root, CAR_SPECS.hayate, c);
      keys.add(key(accent));
      const part = paintFinishOf(CAR_SPECS.hayate, c).parts?.accent;
      expect(accent.color.getHexString(), c).toBe(part ? deep(new THREE.Color(typeof part === 'string' ? part : part.color)).getHexString() : own);
      expect(accent.metalness, c).toBe(part ? FINISH.metallic.metalness : FINISH.solid.metalness);
    }
    expect([...keys]).toHaveLength(1);
    // (what lies under a coat is purer than the swatch: a blue's other channels fall behind, a silver stays as it is)
    const blue = deep(new THREE.Color('#2f4fa6')), swatch = new THREE.Color('#2f4fa6'), silver = deep(new THREE.Color('#c9ccd0'));
    expect(blue.r / blue.b).toBeLessThan((swatch.r / swatch.b) / 2);
    expect(silver.r / new THREE.Color('#c9ccd0').r).toBeGreaterThan(0.9);
    // the NSR's graphics and wheels (the model's own materials, cloned per vehicle)
    const red = new THREE.MeshStandardMaterial({ name: 'livery_red', color: '#c8161d' });
    const rim = new THREE.MeshStandardMaterial({ name: 'rim', color: '#c8161d' });
    const bike = new THREE.Group();
    bike.add(new THREE.Mesh(new THREE.BoxGeometry(), [red, rim]));
    paintParts(bike, CAR_SPECS.nsr250r, '#1c4fa0');
    expect(red.color.getHexString()).toBe(new THREE.Color('#1c4fa0').getHexString());
    expect(rim.color.getHexString()).toBe(new THREE.Color('#e4e5e3').getHexString());
    paintParts(bike, CAR_SPECS.nsr250r, '#c8161d');
    expect(rim.color.getHexString(), 'the model\'s own red wheels').toBe(new THREE.Color('#c8161d').getHexString());
    // the blue scheme's body is white, its swatch the stripes' blue
    const body = createCarMaterials(CAR_SPECS.nsr250r, '#1c4fa0').paint;
    expect(body.color.getHexString()).toBe(pigment(new THREE.Color('#e9eaec')).getHexString());
    // a solid's layer under the coat gives back less than its swatch has: a red a third of the red light, a white four fifths
    expect(pigment(new THREE.Color('#c8102e')).r).toBeCloseTo(0.34, 1);
    expect(body.color.r).toBeGreaterThan(0.7);
    expect(body.color.r).toBeLessThan(0.82);
  });
});
