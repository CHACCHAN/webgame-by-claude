import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bakeShade, litUnder, shadeAt, shadeScene, SHADE_SIZE, type ShadeField, type ShadeLand } from './farShade';
import { LightRig } from './LightRig';

/** a plain 3 km × 3 km wide with whatever stands on it */
const land = (heightAt: (x: number, z: number) => number): ShadeLand => ({ near: { x0: -1500, z0: -1500, cell: 4, nx: 751, nz: 751 }, heightAt });
const light = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
/** how much light the ground (or a point `up` above it) gets: [the land's shade only, with trees and roofs] */
const lit = (f: ShadeField, ground: (x: number, z: number) => number, x: number, z: number, up = 0) => {
  const [a, b, canopy] = shadeAt(f, x, z);
  const y = ground(x, z) + up;
  return [litUnder(f, a, y), litUnder(f, b, y) * canopy];
};

describe('the far shade', () => {
  it('leaves level ground in the light, whatever the light\'s height', () => {
    const flat = () => 100;
    for (const dir of [light(0.82, 0.16, 0.55), light(0.38, 0.5, 0.78), light(-0.3, 0.9, 0.1), light(0, 0.3, -1)]) {
      const f = bakeShade(shadeScene(land(flat), []), dir);
      for (const [x, z] of [[0, 0], [-1400, 900], [1490, -1490], [333, -777]]) expect(lit(f, flat, x, z)).toEqual([1, 1]);
    }
  });

  it('throws a ridge\'s shadow as long as the light is low, on the side away from it', () => {
    // a ridge 60 m high along z at x = 0, the light from +x, 15° up: the shadow reaches 60 / tan 15° = 224 m to −x
    const ridge = (x: number) => 60 * Math.max(0, 1 - Math.abs(x) / 30);
    const dir = light(Math.cos(0.2618), Math.sin(0.2618), 0);
    const f = bakeShade(shadeScene(land(ridge), []), dir);
    const g = (x: number) => ridge(x);
    expect(lit(f, g, -100, 0)[0]).toBe(0);
    expect(lit(f, g, -200, 40)[0]).toBe(0);
    expect(lit(f, g, -260, 0)[0]).toBe(1);
    expect(lit(f, g, 100, 0)[0]).toBe(1);
    // the slope that faces the light is lit, the one that faces away is not
    expect(lit(f, g, 15, 0)[0]).toBe(1);
    expect(lit(f, g, -15, 0)[0]).toBe(0);
    // a point high enough above the shaded ground sees the light again (60 m ridge, 100 m behind it: above 33 m)
    expect(lit(f, g, -100, 0, 20)[0]).toBe(0);
    expect(lit(f, g, -100, 0, 40)[0]).toBe(1);
  });

  it('runs the same along the other axis and diagonally', () => {
    const hill = (x: number, z: number) => 50 * Math.max(0, 1 - Math.hypot(x, z) / 40);
    for (const a of [0.5, 1.2, 2.4, 3.9, 5.5]) {
      const dir = light(Math.cos(a) * Math.cos(0.3), Math.sin(0.3), Math.sin(a) * Math.cos(0.3));
      const f = bakeShade(shadeScene(land(hill), []), dir);
      // 100 m behind the hill (50 m high, the light 17° up: 160 m of shadow), and as far in front of it
      expect(lit(f, hill, -Math.cos(a) * 100, -Math.sin(a) * 100)[0]).toBeLessThan(0.05);
      expect(lit(f, hill, Math.cos(a) * 100, Math.sin(a) * 100)[0]).toBe(1);
      expect(lit(f, hill, -Math.cos(a) * 220, -Math.sin(a) * 220)[0]).toBe(1);
    }
  });

  it('keeps trees and roofs out of the land\'s own shade', () => {
    const flat = () => 0;
    const dir = light(1, 0.5, 0);
    // a tree 14 m tall at the origin, a roof 6 m up over a strip of road further on
    const scene = shadeScene(land(flat), [{ x: 0, z: 0, r: 4, top: 14 }], [200, -6, 260, -6, 260, 6, 200, 6, 6]);
    const f = bakeShade(scene, dir);
    // the tree's shadow lies towards −x, about 28 m long: a share of the light is left in it
    const under = lit(f, flat, -12, 0);
    expect(under[0]).toBe(1);
    expect(under[1]).toBeGreaterThan(0.02);
    expect(under[1]).toBeLessThan(0.5);
    expect(lit(f, flat, -60, 0)).toEqual([1, 1]);
    expect(lit(f, flat, 12, 0)[1]).toBe(1);
    // under the roof it is dark, on top of it light
    expect(lit(f, flat, 230, 0)).toEqual([1, 0]);
    expect(lit(f, flat, 230, 0, 7)[1]).toBe(1);
    expect(lit(f, flat, 230, 40)[1]).toBe(1);
  });

  it('preserves Float32 rounding when an oblique roof shadow passes from row to row', () => {
    const n = SHADE_SIZE, mid = n >> 1;
    const scene = shadeScene({ near: { x0: 0, z0: 0, cell: 1, nx: n + 1, nz: n + 1 }, heightAt: () => 100 }, []);
    scene.all[mid * n + mid] = scene.hi = 100.5;
    const { data } = bakeShade(scene, light(1, 0.3, 0.2));
    const roof = (x: number, z: number) => data[4 * ((mid + z) * n + mid + x) + 2];
    // One cell back, the roof raises 99.7 m to 100.1 m and 99.8 m. As Float32s
    // the two differences are just above four and one decimetres respectively.
    expect([roof(-1, 0), roof(-1, -1), roof(-2, 0), roof(-3, 0)]).toEqual([5, 2, 1, 0]);
  });

  it('finds a crown shadow beyond a ridge at the last interpolation neighbour', () => {
    const n = SHADE_SIZE, mid = n >> 1;
    const scene = shadeScene({ near: { x0: 0, z0: 0, cell: 1, nx: n + 1, nz: n + 1 }, heightAt: () => 140 }, []);
    // Looking along x, the group z = 16…31 reaches z = 31.5…46.5 after 31 steps.
    // Only the second neighbour of the last ray can reach the low patch at z = 47.
    for (const z of [16, 31]) {
      const i = z * n + mid;
      scene.land[i] = scene.all[i] = 100;
      scene.cover[i] = 1;
      scene.crown[i] = z === 16 ? 101 : 110;
    }
    const low = 47 * n + mid - 31;
    scene.land[low] = scene.all[low] = scene.lo = 50;
    const { data } = bakeShade(scene, light(1, 0.25, -0.5));
    expect(data[4 * low + 3]).toBe(166); // half of a full crown's 70% shade
    expect(data[4 * (low - n) + 3]).toBe(255);
    expect(data[4 * low + 2]).toBe(0);
  });

  it('rounds overlapping crowns in source order in both directions and keeps the first bake', () => {
    const n = SHADE_SIZE, mid = n >> 1;
    const scene = shadeScene({ near: { x0: 0, z0: 0, cell: 1, nx: n + 1, nz: n + 1 }, heightAt: () => 0 }, []);
    for (const [z, cover] of [[mid, 25 / 255], [mid + 1, 204 / 255]]) {
      scene.cover[z * n + mid] = cover;
      scene.crown[z * n + mid] = 20;
    }
    // Two multiplications at the half-byte boundary. Reversing the two Float32 stores gives 105.
    const ahead = bakeShade(scene, light(0, 0.5, 1));
    const behind = bakeShade(scene, light(0, 0.5, -1));
    const alpha = (z: number) => 4 * (z * n + mid) + 3;
    expect(ahead.data[alpha(mid - 5)]).toBe(104);
    expect(behind.data[alpha(mid + 5)]).toBe(104);
    expect(ahead.data[alpha(mid + 5)]).toBe(255);
    expect(behind.data[alpha(mid - 5)]).toBe(255);
  });

  it('leaves as much light behind a row of trees as their crowns let through', () => {
    const flat = () => 0;
    // a row along z, a tree every 8 m, crowns 2.5 m in radius, the sun low across the row
    const row = Array.from({ length: 60 }, (_, k) => ({ x: 0, z: -240 + k * 8, r: 2.5, top: 15 }));
    const f = bakeShade(shadeScene(land(flat), row), light(1, 0.16, 0));
    let sum = 0, least = 1, n = 0;
    for (let z = -100; z < 100; z += 1) {
      const l = lit(f, flat, -20, z)[1];
      sum += l, least = Math.min(least, l), n++;
    }
    // stripes: neither a solid shadow nor none (crowns cover 5 of every 8 m)
    expect(sum / n).toBeGreaterThan(0.3);
    expect(sum / n).toBeLessThan(0.8);
    expect(least).toBeLessThan(0.5);
    // beyond the shadow's end (15 m / 0.16 = 94 m) the ground is in the light again
    expect(lit(f, flat, -110, 0)[1]).toBe(1);
  });

  it('can leave the land\'s own shadow out and keep the roofs\' and the trees\'', () => {
    const ridge = (x: number) => 60 * Math.max(0, 1 - Math.abs(x) / 30);
    const scene = shadeScene(land(ridge), [{ x: -400, z: 0, r: 4, top: 14 }], [-220, -6, -180, -6, -180, 6, -220, 6, 6]);
    const f = bakeShade(scene, light(Math.cos(0.2618), Math.sin(0.2618), 0), false);
    const g = (x: number) => ridge(x);
    // behind the ridge, where its shadow lay: in the light, on the ground and above it
    expect(lit(f, g, -100, 0)).toEqual([1, 1]);
    expect(lit(f, g, -15, 0)).toEqual([1, 1]);
    expect(lit(f, g, -100, 0, 20)).toEqual([1, 1]);
    // under the roof dark, on it light; behind the tree a share
    expect(lit(f, g, -200, 0)).toEqual([1, 0]);
    expect(lit(f, g, -200, 0, 7)[1]).toBe(1);
    expect(lit(f, g, -410, 0)[1]).toBeLessThan(0.6);
    expect(lit(f, g, -410, 0)[0]).toBe(1);
  });

  it('takes the far land\'s skyline for what lies beyond the grid', () => {
    // a wall of mountains outside the grid, to the east, 600 m high
    const far = (x: number) => (x > 2000 ? 600 : 0);
    const f = bakeShade(shadeScene(land(far), []), light(1, 0.25, 0));
    // 600 m / 0.258 = 2.3 km of shadow from x = 2000: all the grid's east, not its west end
    expect(lit(f, far, 1000, 0)[0]).toBe(0);
    expect(lit(f, far, 0, 0)[0]).toBe(0);
    expect(lit(f, far, -1000, 0)[0]).toBe(1);
  });
});

describe('the shadow map\'s place', () => {
  const rig = () => new LightRig({ shadows: true, shadowMapSize: 2048, headlightShadows: false });
  const sun = light(0.82, 0.16, 0.55);

  it('lies ahead of the camera, and the light looks at its middle', () => {
    const r = rig();
    const { at, half } = r.keyMap;
    const eye = new THREE.Vector3(120, 300, -40);
    r.aimKey(eye, new THREE.Vector3(0, -0.2, 1).normalize(), sun);
    expect(at.z - eye.z).toBeGreaterThan(half * 0.5);
    expect(at.z - eye.z).toBeLessThan(half * 0.6);
    expect(Math.abs(at.x - eye.x)).toBeLessThan(0.2);
    expect(r.key.target.position.equals(at)).toBe(true);
    expect(r.key.position.clone().sub(at).normalize().distanceTo(sun)).toBeLessThan(1e-6);
    // straight down: around the camera
    r.aimKey(eye, new THREE.Vector3(0, -1, 0), sun);
    expect(at.distanceTo(eye)).toBeLessThan(0.2);
  });

  it('moves in whole texels along the map\'s own axes', () => {
    const r = rig();
    const { at, x, y, half } = r.keyMap;
    const texel = (2 * half) / 2048;
    const ahead = new THREE.Vector3(1, 0, 0);
    for (let k = 0; k < 40; k++) {
      r.aimKey(new THREE.Vector3(k * 0.731, 50 + k * 0.01, k * -0.377), ahead, sun);
      for (const axis of [x, y]) {
        const steps = at.dot(axis) / texel;
        expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-3);
      }
      // the axes are the shadow camera's: across the light, at right angles to each other
      expect(Math.abs(x.dot(sun))).toBeLessThan(1e-6);
      expect(Math.abs(y.dot(sun))).toBeLessThan(1e-6);
      expect(Math.abs(x.dot(y))).toBeLessThan(1e-6);
    }
  });
});

describe('the near map', () => {
  const sun = light(0.82, 0.16, 0.55);
  const rig = (contactShadows: boolean) => new LightRig({ shadows: true, shadowMapSize: 4096, headlightShadows: false, contactShadows });

  it('is there with contact shadows only, as no light of the set', () => {
    expect(rig(false).near).toBeNull();
    const near = rig(true).near!;
    expect((near.light as unknown as THREE.Light).isLight).toBeUndefined();
    expect(near.light.castShadow).toBe(true);
  });

  it('goes with the shown car, in whole texels of its own, and before the eye without one', () => {
    const r = rig(true), near = r.near!, eye = new THREE.Vector3(10, 100, 10), ahead = new THREE.Vector3(0, 0, 1);
    r.shown.on = true;
    r.shown.at.set(11, 98.5, 17);
    r.aimKey(eye, ahead, sun);
    expect(near.map.at.distanceTo(r.shown.at)).toBeLessThan(5);
    expect(near.light.target.position.equals(near.map.at)).toBe(true);
    const texel = (2 * near.map.half) / near.light.shadow.mapSize.x;
    for (const axis of [near.map.x, near.map.y]) {
      const steps = near.map.at.dot(axis) / texel;
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-3);
    }
    // (a car far off, in the replay's long shots: what is before the eye)
    r.shown.at.set(11, 98.5, 170);
    r.aimKey(eye, ahead, sun);
    expect(near.map.at.distanceTo(eye)).toBeLessThan(near.map.half);
  });

  it('is drawn only when the light\'s own map is', () => {
    const r = rig(true), eye = new THREE.Vector3(), ahead = new THREE.Vector3(0, 0, 1);
    r.key.shadow.autoUpdate = false;
    r.aimKey(eye, ahead, sun);
    expect(r.near!.light.shadow.autoUpdate).toBe(false);
    r.key.shadow.autoUpdate = true;
    r.near!.light.shadow.needsUpdate = false;
    r.aimKey(eye, ahead, sun);
    expect(r.near!.light.shadow.autoUpdate).toBe(true);
    expect(r.near!.light.shadow.needsUpdate).toBe(true);
  });
});
