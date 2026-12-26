import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { inKirifuriTown, KIRIFURI_TOWN as town } from '../track/kirifuriTown';
import { KIRIFURI_LAKESIDE } from '../track/courseDesign';
import { CALDERA } from '../track/landforms';
import { buildTerrain } from '../track/terrain';
import { Track } from '../track/Track';
import { gpuBytes } from './gpuBytes';
import { gardens } from './townGardens';
import { townCables, townPoles } from './townWires';
import { COVER_SETS, TREE_SETS } from './vegetationPlanting';
import { villageYards } from './villageYards';

const mesh = villageYards(true), p = mesh.geometry.attributes.position;
(mesh.material as THREE.Material).side = THREE.DoubleSide;
const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
const over = (x: number, z: number, high: number) => {
  ray.set(new THREE.Vector3(x, town.level + high, z), down), ray.far = high - 0.25;
  return ray.intersectObject(mesh).length;
};

describe('the yards of the village by the lake', () => {
  it('keeps to the village and costs little', () => {
    for (let i = 0; i < p.count; i++) {
      expect(inKirifuriTown(p.getX(i), p.getZ(i), 0.5)).toBe(true);
      expect(p.getY(i)).toBeGreaterThan(town.level - 0.2), expect(p.getY(i)).toBeLessThan(town.level + 26);
    }
    expect(gpuBytes(mesh)).toBeLessThan(900000);
  });

  it('turns every face outwards', () => {
    const n = mesh.geometry.attributes.normal, t = mesh.geometry.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    for (let i = 0; i < t.count; i += 3) {
      const k = [0, 1, 2].map((j) => t.getX(i + j));
      a.fromBufferAttribute(p, k[0]), b.fromBufferAttribute(p, k[1]), c.fromBufferAttribute(p, k[2]);
      m.crossVectors(b.sub(a), c.sub(a));
      expect(m.dot(new THREE.Vector3().fromBufferAttribute(n, k[0])), `${i} at ${[p.getX(k[0]), p.getY(k[0]), p.getZ(k[0])]}`).toBeGreaterThan(0);
    }
  });

  it('leaves the lane, the doors, the paths, the poles and wires and the gardens free', () => {
    const hits: string[] = [];
    const free = (what: string, x: number, z: number, high = 2) => over(x, z, high) && hits.push(`${what} ${x.toFixed(1)}, ${z.toFixed(1)}`);
    for (let x = -150; x < -62; x += 0.7) for (const v of [-4.4, -3.2, 0, 3.2, 4.4]) free('lane', x, 1003 + v, 4);
    for (const h of town.houses) {
      const co = Math.cos(h.yaw), s = Math.sin(h.yaw);
      for (const [x, z] of [[2.4, 4.3], [2.4, 5.5], [2.4, 6.6], [3.3, -5], [5.3, -5], [1.2, -5.6]]) free('door', h.x + x * co + z * s, h.z - x * s + z * co);
    }
    for (let z = 984; z < 998; z += 0.5) free('path', town.hotel.x + 26.7, z);
    for (const { frame } of townPoles) {
      const q = new THREE.Vector3().setFromMatrixPosition(frame);
      for (const [u, v] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) free('pole', q.x + u, q.z + v, 9);
    }
    for (const { points } of townCables()) for (let i = 1; i < points.length; i++) for (let t = 0; t < 1; t += 0.05) {
      const q = points[i - 1].clone().lerp(points[i], t);
      ray.set(q.clone().setY(q.y + 0.4), down), ray.far = 0.8;
      if (ray.intersectObject(mesh).length) hits.push(`wire ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
    }
    const track = new Track(KIRIFURI_LAKESIDE), terrain = buildTerrain(track, CALDERA);
    for (const ids of [COVER_SETS.touge, TREE_SETS.touge]) for (const { species, x, z, scale, girth } of gardens(terrain, ids)) {
      const r = (ids[species] === 'yabu' ? 1.2 : 0.4) * scale * girth;
      for (const [u, v] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (over(x + u, z + v, 3)) { hits.push(`${ids[species]} ${x.toFixed(1)}, ${z.toFixed(1)}`); break; }
    }
    expect(hits).toEqual([]);
  });
});
