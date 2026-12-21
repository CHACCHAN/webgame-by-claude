import * as THREE from 'three';
import { expect, it } from 'vitest';
import { flagCloth, foldFlag, windSleeve } from './airfieldWind';

it('keeps the hoist fixed, both faces out and every strip inextensible through a gust', () => {
  const cloth = flagCloth(0.5, 0.125, 0.25, 0.125);
  const { position: p, normal: n, uv } = cloth.attributes;
  const half = p.count / 2;
  const last = new THREE.Vector3(), v = new THREE.Vector3();
  let shortest = Infinity, longest = 0, tilt = 1, error = 0, fly = 0;
  for (let frame = 0; frame < 120; frame++) {
    foldFlag(cloth, frame * 0.067);
    let length = 0;
    for (let i = 0; i < half; i++) {
      v.fromBufferAttribute(p, i);
      error = Math.max(error, last.fromBufferAttribute(p, i + half).distanceTo(v),
        Math.abs(uv.getX(i + half) - uv.getX(i)), Math.abs(uv.getY(i + half) - uv.getY(i)));
      if (uv.getX(i) === 0.5) {
        error = Math.max(error, Math.abs(v.x - 0.126), Math.abs(v.z));
        length = 0;
      } else length += last.fromBufferAttribute(p, i - 1).distanceTo(v);
      if (uv.getX(i) === 0.75) {
        shortest = Math.min(length, shortest);
        longest = Math.max(length, longest);
        fly = Math.max(fly, Math.abs(v.z));
      }
      tilt = Math.min(tilt, n.getZ(i), -n.getZ(i + half));
    }
  }
  expect(error).toBeLessThan(1e-6);
  expect(shortest).toBeCloseTo(2.38 * 1.9, 5);
  expect(longest).toBeCloseTo(shortest, 5);
  expect(tilt).toBeGreaterThan(0.55);
  expect(fly).toBeGreaterThan(0.2);
});

it('joins all five windsock bands and reaches the swivel in a single batch', () => {
  const sleeve = windSleeve();
  expect(sleeve.groups).toHaveLength(0);
  const p = sleeve.attributes.position;
  let gap = Infinity;
  const seams = new Map<number, Set<string>>();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    gap = Math.min(gap, Math.hypot(x, y, z));
    const index = Math.round((x - 0.65) / 0.81);
    if (index < 1 || index > 4 || Math.abs(x - 0.65 - index * 0.81) > 1e-4) continue;
    const color = sleeve.attributes.color.getY(i);
    const key = Math.round(color * 100);
    if (!seams.has(key)) seams.set(key, new Set());
    seams.get(key)!.add([x, y, z].map(v => v.toFixed(5)).join('/'));
  }
  expect(gap).toBeLessThan(0.01);
  expect(seams.size).toBe(2);
  const [orange, white] = seams.values();
  expect(orange.size).toBeGreaterThanOrEqual(4 * 20);
  expect(orange).toEqual(white);
});
