import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CarVisual } from '../../render/CarVisual';
import { HEADLIGHT, type BeamLamps } from '../../render/LightRig';
import { CAR_SPECS, type CarId } from '../../vehicle/carSpecs';
import { FLASH, flashLevel, flashTime } from '../flash';

describe('headlights flashed at somebody', () => {
  /** the moments the light comes on, and how long it is more than half there */
  const read = (times: number, step = 0.001) => {
    const on: number[] = [];
    let lit = 0, was = false;
    for (let t = -0.1; t < 2; t += step) {
      const now = (flashLevel(t, times) ?? 0) > 0.5;
      if (now) lit += step;
      if (now && !was) on.push(t);
      was = now;
    }
    return { on, lit };
  };

  it('is three flashes for a request and two for a yes, 120 ms each and as far apart', () => {
    for (const times of [FLASH.ask, FLASH.yes]) {
      const { on, lit } = read(times);
      expect(on).toHaveLength(times);
      for (let k = 1; k < on.length; k++) expect(on[k] - on[k - 1]).toBeCloseTo(FLASH.on + FLASH.off, 2);
      expect(lit / times).toBeGreaterThan(0.1);
      expect(lit / times).toBeLessThan(0.15);
      // no more than three in any second (a picture that flickers faster is dangerous to some)
      expect(on.filter((t) => t < on[0] + 1).length).toBeLessThanOrEqual(3);
    }
    expect([FLASH.ask, FLASH.yes]).toEqual([3, 2]);
  });

  it('has an end, and nothing before it begins', () => {
    expect(flashLevel(-0.001, 3)).toBeNull();
    expect(flashLevel(0, 3)).not.toBeNull();
    expect(flashLevel(flashTime(3) - 0.001, 3)).toBeLessThan(0.1);
    expect(flashLevel(flashTime(3), 3)).toBeNull();
    expect(flashLevel(0.05, 0)).toBeNull();
    expect(flashLevel(NaN, 3)).toBeNull();
  });
});

// (a tank's stand-in needs a canvas: not in Node)
describe("a vehicle's lamps while they are flashed", () => {
  const lamps = () => ({ color: new THREE.Color(), bodyUp: new THREE.Vector3(), near: 0, dip: 0 }) as BeamLamps;
  const at = new THREE.Vector3(), to = new THREE.Vector3();
  const stood = (id: CarId, light: number) => {
    const v = new CarVisual(CAR_SPECS[id], { headlights: true, shadows: false, rideHeight: 0 });
    new THREE.Group().add(v.root).updateMatrixWorld(true);
    v.setHeadlights(light, true);
    const read = () => {
      const l = lamps();
      return { level: v.headlight(at, to, l), dip: l.dip, glow: v.rig.materials.headlight.emissiveIntensity };
    };
    return { v, read };
  };

  it('are whole main beam in a flash and dipped between two, at night, and as they were after it', () => {
    for (const id of ['r34', 'nsr250r', 'e235', 'roach'] as CarId[]) {
      const { v, read } = stood(id, 1);
      // behind somebody: dipped
      for (let k = 0; k < 60; k++) v.dip(true, 1 / 60);
      const before = read();
      v.flash(1);
      const on = read();
      v.flash(0);
      const off = read();
      v.flash(null);
      expect(read(), id).toEqual(before);
      expect(on.dip, id).toBe(0);
      expect(off.dip, id).toBe(1);
      expect(on.level, id).toBeGreaterThan(2 * off.level);
      expect(on.glow, id).toBeGreaterThan(2 * before.glow);
      expect(off.glow, id).toBeLessThan(before.glow);
    }
  });

  it('throw a beam for the length of a flash by day, weaker than at night', () => {
    const { v, read } = stood('r34', 0.6);
    const before = read(), night = stood('r34', 1).read();
    v.flash(1);
    const on = read();
    expect(on.level).toBeGreaterThan(3 * before.level);
    expect(on.level).toBeLessThan(night.level);
    expect(on.glow).toBeGreaterThan(2 * before.glow);
    v.flash(0);
    expect(read().level).toBeCloseTo(before.level, 6);
    v.flash(null);
    expect(read()).toEqual(before);
    expect(HEADLIGHT.intensity).toBeGreaterThan(0);
  });

  it('never let a number of a material go to or from nothing (three.js would build another shader)', () => {
    for (const id of ['hayate', 'shiden', 'r34', 'ninjah2', 'e5', 'roach'] as CarId[]) for (const light of [1, 0.6]) {
      const { v } = stood(id, light), numbers = () => {
        const all: boolean[] = [];
        v.rig.root.traverse((o) => {
          for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) if ('emissiveIntensity' in m) all.push((m as THREE.MeshStandardMaterial).emissiveIntensity > 0);
        });
        return all.join();
      };
      const before = numbers();
      for (const on of [0, 0.4, 1, 0, null]) {
        v.flash(on);
        expect(numbers(), `${id} ${light} ${on}`).toBe(before);
      }
    }
  });
});
