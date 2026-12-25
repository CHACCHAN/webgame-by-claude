import * as THREE from 'three';
import { expect, it } from 'vitest';
import { shadeBodies, shadeCount, shadeWeight, type ShadeBody } from '../../render/vehicleShade';
import { TrainShade } from './trainShade';

const LONG = 20, half = new THREE.Vector3(1.48, 1.7, 9.85), middle = new THREE.Vector3(0, 1.95, 0);

/** a train of eight cars along +x, its middle at `s`, 8 m beside the eye */
function frame(shade: TrainShade, s: number, near: ShadeBody[], turn = 1) {
  near.length = 0;
  shade.begin();
  for (let i = 0; i < 8; i++) {
    const x = s + (3.5 - i) * LONG, z = 8;
    shade.offer(100 + i, Math.hypot(x, z), x, 0, z, turn, 0, 0);
  }
  shade.add(near);
}

it('has the three nearest cars of a train in the road\'s list, each as its own body', () => {
  const shade = new TrainShade(middle, half), near: ShadeBody[] = [], eye = new THREE.Vector3();
  frame(shade, 0, near);
  expect(near.length).toBe(3);
  shadeBodies(eye, near);
  // (two have their middles 10 m along, the third is as far off as the fourth: it counts for nothing yet)
  expect(shadeCount()).toBe(3);
  expect([0, 1, 2].map((k) => Math.round(shadeWeight(k) * 100) / 100)).toEqual([1, 1, 0]);
  // its body stands along the track, over the rails
  near[0].root.updateWorldMatrix(true, false);
  const at = new THREE.Vector3(0, 1.95, 9.85).applyMatrix4(near[0].root.matrixWorld);
  expect(Math.abs(at.x - near[0].root.position.x)).toBeCloseTo(9.85, 5);
  expect([at.y, at.z]).toEqual([1.95, 8]);
});

it('lets no car come or go at once while the train goes by', () => {
  const shade = new TrainShade(middle, half), near: ShadeBody[] = [], share = new Map<ShadeBody, { x: number; w: number }>();
  let most = 0, seen = 0;
  for (let s = -200; s <= 200; s += 0.1) {
    frame(shade, s, near);
    seen = Math.max(seen, near.length);
    const now = new Map(near.map((b) => [b, { x: b.root.position.x, w: b.shadeShare! }]));
    for (const [b, { x, w }] of now) {
      const was = share.get(b);
      // the same car goes on in the same body; another one begins at nothing
      if (was && Math.abs(was.x - x) < 1) most = Math.max(most, Math.abs(w - was.w));
      else most = Math.max(most, w);
    }
    for (const [b, { w }] of share) if (!now.has(b)) most = Math.max(most, w);
    share.clear();
    for (const [b, v] of now) share.set(b, v);
  }
  expect(seen).toBe(3);
  expect(most).toBeLessThan(0.05);
  // nothing near: nothing in the list
  shade.begin(), (near.length = 0), shade.add(near);
  expect(near).toEqual([]);
});

it('hides what stands behind a train, not what looks over it or under it', () => {
  const shade = new TrainShade(middle, half), near: ShadeBody[] = [];
  frame(shade, 0, near);
  const eye = { x: -30, y: 1, z: 0 };
  expect(shade.clear(eye, { x: 10, y: 5, z: 40 })).toBe(0);
  // (the same through the join of two cars)
  expect(shade.clear({ x: 0, y: 1, z: 0 }, { x: 0, y: 2, z: 40 })).toBe(0);
  // before it, over its roof, past its end
  expect(shade.clear(eye, { x: 10, y: 5, z: 6 })).toBe(1);
  expect(shade.clear(eye, { x: -30, y: 14, z: 16 })).toBe(1);
  expect(shade.clear({ x: 95, y: 1, z: 0 }, { x: 95, y: 5, z: 40 })).toBe(1);
  // the train goes on: nothing is hidden any more
  shade.begin();
  expect(shade.clear(eye, { x: 10, y: 5, z: 40 })).toBe(1);
});
