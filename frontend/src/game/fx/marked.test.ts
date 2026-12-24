import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// (the smoke's texture is drawn on a canvas: none in Node)
vi.mock('../render/textures', () => ({ makeSmokeTexture: () => new THREE.Texture() }));

import { SkidMarks, TireSmoke } from './TireEffects';
import { ExhaustFX, newExhaustState } from './Exhaust';
import { GunFx } from './GunFx';
import type { Shell } from '../weapons/ballistics';
import { List } from '../city/things/ThingsView';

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
    const slots = smoke as unknown as { pool: Pooled; plane: THREE.InstancedBufferAttribute };
    const check = watch([...slots.pool.attributes, slots.plane]);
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
    const check = watch([g.attributes.position as THREE.BufferAttribute, g.attributes.trace as THREE.BufferAttribute]);
    let changed = 0;
    for (let f = 0; f < 200; f++) {
      skid.add(f % 2, v(f * 0.2, 0, 0), v(0, 1, 0), 0.8, 0.11, false);
      if (f === 100) skid.break(0);
      changed += check();
    }
    skid.clear();
    changed += check();
    expect(changed).toBeGreaterThan(100);
  });

  it('exhaust: every value written is marked', () => {
    const fx = new ExhaustFX();
    const pools = fx as unknown as { puffs: Pooled };
    const check = watch([...pools.puffs.attributes, ...fx.flames.attributes]);
    const s = newExhaustState();
    let changed = 0;
    for (let f = 0; f < 300; f++) {
      // (full throttle, then snapped shut at high revs: backfires)
      const throttle = f % 40 < 30 ? 1 : 0;
      fx.update(1 / 60);
      fx.emit(s, [{ position: v(0, 0.4, -2), axis: v(0, 0, -1), radius: 0.04 }], new THREE.Matrix4(), v(0, 0, 3), throttle, 0.9, true, 1 / 60);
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

  it('the lists of the town’s loose things: every value written is marked', () => {
    const list = new List('things', new THREE.BufferGeometry(), new THREE.Material(), 64), pick = list.mesh.geometry.getAttribute('pick') as THREE.InstancedBufferAttribute, check = watch([pick]);
    let changed = 0;
    for (let f = 0; f < 200; f++) {
      list.n = 0;
      // (more than there is room for now and then, and nothing at all)
      if (f % 9) for (let i = 0; i < (f * 7) % 31; i++) list.add(1 + ((f + i) % 50), Uint16Array.from([i, f % 13, 3]));
      list.commit();
      expect(list.mesh.geometry.instanceCount).toBe(list.n);
      expect(list.n).toBeGreaterThan(0);
      changed += check();
    }
    expect(changed).toBeGreaterThan(1000);
  });
});

describe('a trail left by the tyres', () => {
  function trail(hz: number, spray: boolean, strength = 1, seconds = 0.4) {
    // Each pool seeds its own sequence, independent of three.js identifiers.
    const smoke = new TireSmoke();
    smoke.emit(v(9_015, 32, -3_100), v(20, -1, 8), strength, spray);
    for (let f = 0; f < Math.round(seconds * hz); f++) smoke.update(1 / hz);
    const pool = (smoke as unknown as { pool: Pooled }).pool.attributes;
    return [...pool[0].array.slice(0, 3), pool[1].getX(0), pool[2].getX(0)];
  }

  for (const spray of [false, true]) {
    it(`keeps the same trajectory, diameter and opacity at 20–240 Hz (${spray ? 'spray' : 'smoke'})`, () => {
      const ref = trail(60, spray);
      expect(ref[4]).toBeGreaterThan(0.01);
      for (const hz of [20, 30, 120, 240]) {
        const got = trail(hz, spray);
        for (let i = 0; i < got.length; i++) expect(got[i]).toBeCloseTo(ref[i], 4);
      }
      expect(trail(60, spray, 0)[4]).toBe(0);
      expect(trail(60, spray, 0.25)[4]).toBeCloseTo(ref[4] / 4, 7);
      expect(trail(20, spray, 1, 3.2)[4]).toBe(0);
    });
  }

  it('settles water before the smoke dissipates', () => {
    const smoke = trail(60, false, 1, 1.2), mist = trail(60, true, 1, 1.2);
    expect(smoke[4]).toBeGreaterThan(0);
    expect(mist[4]).toBe(0);
    expect(mist[1]).toBeLessThan(smoke[1]);
  });

  it('preserves count and spacing without grouping weak spray at high frame rates', () => {
    const run = (hz: number) => {
      const smoke = new TireSmoke();
      const wheel = { contactPoint: v(0, 0, 0), contactNormal: v(0, 1, 0) };
      const velocity = v(20, 0, 0);
      for (let t = 1; t <= hz / 2; t++) {
        wheel.contactPoint.x = 20 * t / hz;
        smoke.update(1 / hz);
        smoke.trail(1, wheel, velocity, 47, 0.07, true, 1 / hz);
      }
      const [p, , a] = (smoke as unknown as { pool: Pooled }).pool.attributes;
      expect(a.getX(22)).toBeGreaterThan(0);
      expect(a.getX(23)).toBe(0);
      return Array.from({ length: 23 }, (_, i) => p.getX(i));
    };
    const fast = run(240), slow = run(20);
    for (let i = 0; i < fast.length; i++) expect(slow[i]).toBeCloseTo(fast[i], 4);
  });

  it('spreads multiple births in a long frame across the wheel’s path', () => {
    const smoke = new TireSmoke();
    smoke.trail(2, { contactPoint: v(100, 0, 0), contactNormal: v(0, 1, 0) }, v(45, 0, 0), 40, 0.25, true, 0.1);
    const [p, , a] = (smoke as unknown as { pool: Pooled }).pool.attributes;
    for (let i = 1; i < 4; i++) {
      expect(p.getX(i)).toBeGreaterThan(p.getX(i - 1) + 0.75);
      expect(a.getX(i)).toBeGreaterThan(a.getX(i - 1));
    }
    expect(p.getX(0)).toBeGreaterThan(95.5);
    expect(p.getX(3)).toBe(100);
    expect(a.getX(3)).toBeGreaterThan(0);
    expect(a.getX(4)).toBe(0);
  });
});
