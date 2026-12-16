import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RETRO, RETRO_DAY, retroLevel, retroOf, retroreflective } from './retroreflect';
import { PRESETS } from './Environment';
import { LensShapes } from './structureMaterials';

describe('retroreflectors', () => {
  it('say what they are in the shader key, so a plain material never shares their shader', () => {
    const plain = new THREE.MeshStandardMaterial();
    const sheet = retroreflective(new THREE.MeshStandardMaterial(), 'sheet');
    const lens = retroreflective(new THREE.MeshStandardMaterial(), 'lens');
    const keys = new Set([plain, sheet, lens].map((m) => m.customProgramCacheKey()));
    expect(keys.size).toBe(3);
    expect(retroOf(plain)).toBeUndefined();
    expect(retroOf(sheet)?.kind).toBe('sheet');
    expect(retroOf(lens)?.kind).toBe('lens');
    // a share of its own (a sign atlas with sheeting in some places only) is another shader too
    const share = { isNode: true, id: 101 };
    const own = retroreflective(new THREE.MeshStandardMaterial(), 'sheet', share);
    expect(own.customProgramCacheKey()).not.toBe(sheet.customProgramCacheKey());
    // and one share another's: the shader read the first one built, whatever the second said
    const other = retroreflective(new THREE.MeshStandardMaterial(), 'sheet', { isNode: true, id: 102 });
    expect(other.customProgramCacheKey()).not.toBe(own.customProgramCacheKey());
    expect(retroreflective(new THREE.MeshStandardMaterial(), 'sheet', share).customProgramCacheKey()).toBe(own.customProgramCacheKey());
  });

  it('are stronger and narrower in a lens than in sheeting', () => {
    expect(RETRO.lens.gain).toBeGreaterThan(RETRO.sheet.gain);
    expect(RETRO.lens.width).toBeLessThan(RETRO.sheet.width);
    // (the lobe is half at 0.64 × width: under a degree for both, as measured sheeting and cube corners are)
    for (const k of [RETRO.sheet, RETRO.lens]) expect((0.64 * k.width * 180) / Math.PI).toBeLessThan(1);
  });

  it('return next to nothing by day, when the lamps are running lights', () => {
    expect(RETRO.level).toBe(1);
    expect(RETRO_DAY).toBeGreaterThan(0);
    // (at 1e-2 a blue gantry sign 100 m ahead at dawn still moved 19 of 255, a real one a few per cent)
    expect(RETRO_DAY).toBeLessThanOrEqual(1e-3);
    // full by night and in rain (the lamps are lit), the day's at dawn (running lights)
    expect(retroLevel(PRESETS.night.lampsOn)).toBe(1);
    expect(retroLevel(PRESETS.rain.lampsOn)).toBe(1);
    expect(retroLevel(PRESETS.dawn.lampsOn)).toBe(RETRO_DAY);
  });

  it("lens shapes face the way they are given, with their middle and size on every vertex", () => {
    const lenses = new LensShapes();
    const facing = new THREE.Vector3(0.6, 0, -0.8);
    const centre = new THREE.Vector3(10, 1, -4);
    lenses.rect(centre, facing, 0.04, 0.18, [1, 1, 1]);
    lenses.disc(centre.clone().add(new THREE.Vector3(0, 0.3, 0)), facing, 0.03, [1, 0.5, 0]);
    const mesh = lenses.mesh(new THREE.MeshBasicMaterial(), 'reflectors')!;
    const g = mesh.geometry;
    const pos = g.attributes.position, nor = g.attributes.normal, at = g.attributes.lensAt, size = g.attributes.lensSize;
    expect(pos.count).toBe(4 + 13);
    for (let i = 0; i < pos.count; i++) {
      expect(new THREE.Vector3().fromBufferAttribute(nor, i).distanceTo(facing)).toBeLessThan(1e-6);
      // every vertex lies in its lens' plane, within its size of the middle
      const p = new THREE.Vector3().fromBufferAttribute(pos, i), c = new THREE.Vector3().fromBufferAttribute(at, i);
      expect(Math.abs(p.clone().sub(c).dot(facing))).toBeLessThan(1e-6);
      expect(p.distanceTo(c)).toBeLessThanOrEqual(Math.hypot(size.getX(i), size.getY(i)) / 2 + 1e-6);
    }
    // counter-clockwise seen from the front: every triangle's own normal is the facing
    const idx = g.index!;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < idx.count; t += 3) {
      a.fromBufferAttribute(pos, idx.getX(t));
      b.fromBufferAttribute(pos, idx.getX(t + 1));
      c.fromBufferAttribute(pos, idx.getX(t + 2));
      expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(facing)).toBeGreaterThan(0);
    }
    // no lens, no mesh (an empty one must not reach the scene)
    expect(new LensShapes().mesh(new THREE.MeshBasicMaterial(), 'none')).toBeNull();
  });
});
