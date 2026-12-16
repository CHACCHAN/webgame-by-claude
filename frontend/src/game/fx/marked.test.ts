import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// (the smoke's texture is drawn on a canvas: none in Node)
vi.mock('../render/textures', () => ({ makeSmokeTexture: () => new THREE.Texture() }));

import { SkidMarks, TireSmoke } from './TireEffects';
import { ExhaustFX, newExhaustState } from './Exhaust';
import { GunFx } from './GunFx';
import type { Shell } from '../weapons/ballistics';

/**
 * The particles and skid marks send only what they mark (`markChanged`): a value written without a mark would stay
 * as the GPU last had it, and the particle would stand still or never go out, without a word. Each step below is
 * checked: every value that changed lies in a marked range.
 */
function watch(attrs: readonly THREE.BufferAttribute[]) {
  let before = attrs.map((a) => (a.array as Float32Array).slice());
  return () => {
    let changed = 0;
    attrs.forEach((a, k) => {
      const now = a.array as Float32Array;
      for (let i = 0; i < now.length; i++) {
        if (Object.is(now[i], before[k][i])) continue;
        changed++;
        expect(a.updateRanges.some((r) => i >= r.start && i < r.start + r.count), `value ${i} of attribute ${k} written without a mark`).toBe(true);
      }
      // (as the upload does)
      a.clearUpdateRanges();
    });
    before = attrs.map((a) => (a.array as Float32Array).slice());
    return changed;
  };
}

type Pooled = { attributes: readonly THREE.InstancedBufferAttribute[] };
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('marked uploads of the particles', () => {
  it('tyre smoke: every value written is marked', () => {
    const smoke = new TireSmoke();
    const check = watch((smoke as unknown as { pool: Pooled }).pool.attributes);
    let changed = 0;
    for (let f = 0; f < 400; f++) {
      if (f < 120) smoke.emit(v(f * 0.1, 0, 0), v(20, 0, 0), 1);
      smoke.update(1 / 60);
      changed += check();
    }
    smoke.clear();
    changed += check();
    expect(changed).toBeGreaterThan(1000);
  });

  it('skid marks: every value written is marked', () => {
    const skid = new SkidMarks(2);
    const g = skid.mesh.geometry;
    const check = watch([g.attributes.position as THREE.BufferAttribute, g.attributes.alpha as THREE.BufferAttribute]);
    let changed = 0;
    for (let f = 0; f < 200; f++) {
      skid.add(f % 2, v(f * 0.2, 0, 0), v(0, 1, 0), v(1, 0, 0), 0.8);
      if (f === 100) skid.break(0);
      changed += check();
    }
    skid.clear();
    changed += check();
    expect(changed).toBeGreaterThan(100);
  });

  it('exhaust: every value written is marked', () => {
    const fx = new ExhaustFX();
    const pools = fx as unknown as { puffs: { sprites: Pooled }; flames: { sprites: Pooled } };
    const check = watch([...pools.puffs.sprites.attributes, ...pools.flames.sprites.attributes]);
    const s = newExhaustState();
    let changed = 0;
    for (let f = 0; f < 300; f++) {
      // (full throttle, then snapped shut at high revs: backfires)
      const throttle = f % 40 < 30 ? 1 : 0;
      fx.emit(s, v(0, 0.4, -2), v(0, 0, -1), v(0, 0, 3), throttle, 0.9, true, 1 / 60);
      fx.update(1 / 60);
      changed += check();
    }
    fx.clear();
    changed += check();
    expect(changed).toBeGreaterThan(1000);
  });

  it('a gun’s smoke, fire and tracers: every value written is marked', () => {
    const fx = new GunFx();
    const pools = fx as unknown as { smoke: { sprites: Pooled }; fire: { sprites: Pooled }; tracers: Pooled };
    const check = watch([...pools.smoke.sprites.attributes, ...pools.fire.sprites.attributes, ...pools.tracers.attributes]);
    const shell: Shell = { owner: 0, shot: 1, p: v(0, 2, 0), v: v(0, 0, 1700), k: 0, age: 0, flown: 0, prev: v(0, 2, 0) };
    let changed = 0;
    for (let f = 0; f < 240; f++) {
      if (f === 5) fx.shot(v(0, 2, 0), v(0, 0, 1), v(0, 0, 3), 120);
      if (f === 40) fx.impact(v(0, 0, 60), f % 2 === 0);
      const shells = f > 5 && f < 40 ? [shell] : [];
      shell.prev.copy(shell.p);
      shell.p.z += 28;
      shell.flown += 28;
      fx.update(1 / 60, shells, 0.5, v(0, 3, -6));
      changed += check();
    }
    fx.clear();
    changed += check();
    expect(changed).toBeGreaterThan(300);
  });
});
