import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rain, rainSpeed } from './Rain';
import { RainShafts, RAIN_PER_LAMP, SHAFTS } from './rainShafts';

const lamp = (x: number, z: number, y = 7.5) => ({ position: new THREE.Vector3(x, y, z), color: new THREE.Color() });
const eye = new THREE.Vector3(0, 2, 0), fwd = new THREE.Vector3(0, 0, 1);
const clear = new Float32Array();

describe('rain in distant street lights', () => {
  it('keeps the two ends of each drop at the same fall speed, independent of starting height and fixture slot', () => {
    expect(rainSpeed(0)).toBe(4);
    expect(rainSpeed(Math.sqrt(1 / 3))).toBeCloseTo(7);
    expect(rainSpeed(1)).toBeCloseTo(8.8);
    const geometry = new Rain().mesh.geometry;
    const { seed, position } = geometry.attributes;
    let mismatch = 0, total = 0, sy = 0, sv = 0, cross = 0;
    const near = geometry.drawRange.count;
    for (let i = 0; i < position.count; i += 2) {
      const speed = position.getZ(i), y = seed.getY(i);
      if (speed < 4 || speed > 8.801 || speed !== position.getZ(i + 1)) mismatch++;
      if (i >= near && speed !== position.getZ(near + (i - near) % (2 * RAIN_PER_LAMP))) mismatch++;
      if (i >= near) continue;
      sy += y;
      sv += speed;
      cross += speed * y;
      total++;
    }
    expect(mismatch).toBe(0);
    expect(Math.abs(cross / total - sy * sv / (total * total))).toBeLessThan(0.015);
  });

  it('skips near, behind, out of range and sheltered lights, even outside the near roof bank', () => {
    const pool = new RainShafts();
    const roof = new Float32Array([-3, 76, -3, 86, 4, 86, 4, 76, 8]);
    pool.setStreet([lamp(0, 1), lamp(0, 100), lamp(0, -30), lamp(0, 80), lamp(6, 78), lamp(-4, 45)], roof);
    expect(pool.pick(eye, fwd)).toBe(1);
    expect(pool.fixtures[0].x).toBe(-4);
    expect(pool.fixtures[0].z).toBe(45);
    expect(pool.pick(eye, fwd.clone().negate())).toBe(1);
    expect(pool.fixtures[0].z).toBe(-30);
    pool.setStreet([], clear);
    expect(pool.pick(eye, fwd)).toBe(0);
  });

  it('keeps a fixture’s phase when the camera passes the preceding one and reuses every slot', () => {
    const pool = new RainShafts();
    pool.setStreet(Array.from({ length: SHAFTS + 2 }, (_, i) => lamp(0, 17 + 10 * i)), clear);
    expect(pool.pick(eye, fwd)).toBe(SHAFTS);
    const second = pool.fixtures[1].clone();
    expect(pool.pick(new THREE.Vector3(0, 2, 9), fwd)).toBe(SHAFTS);
    expect(pool.fixtures[0]).toEqual(second);
  });

  it('adds only visible showers to the near draw, with matching seeds per slot and no work at low', () => {
    const rain = new Rain();
    rain.setCovers(clear, [lamp(0, 35), lamp(0, 62)]);
    rain.setIntensity(1);
    const geometry = rain.mesh.geometry;
    const { seed } = geometry.attributes;
    const near = geometry.drawRange.count;
    rain.setShare(1, true);
    rain.update(1, eye, fwd);
    expect(geometry.drawRange.count).toBe(near + RAIN_PER_LAMP * 4);
    const end = near + RAIN_PER_LAMP * 2;
    expect(seed.array.slice(near * 3, end * 3)).toEqual(seed.array.slice(end * 3, geometry.drawRange.count * 3));
    rain.update(1.02, eye, fwd.clone().negate());
    expect(geometry.drawRange.count).toBe(near);
    rain.setShare(0.5);
    rain.update(1.04, eye, fwd);
    expect(geometry.drawRange.count).toBe(near / 2);
    rain.setIntensity(0);
    expect(rain.mesh.visible).toBe(false);
  });
});
