import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { SHOULDER } from '../track/roadGeometry';
import { roofSpans } from './roadside';
import { buildRockshed } from './TrackScenery';

it.each(['oboro-downhill', 'kirifuri-lakeside'] as const)('closes both plain portals and clears the warning board on %s', id => {
  const track = new Track(COURSES[id].design), group = new THREE.Group();
  const sides = { left: { valley: new Uint8Array(track.count) }, right: { valley: new Uint8Array(track.count).fill(1) } };
  buildRockshed(track, sides, group, new THREE.MeshStandardMaterial(), [], [], []);
  const [a, b] = roofSpans(track)[0];
  for (const [s, dir] of [[a, 1], [b, -1]]) {
    const d = track.getFwd(s).multiplyScalar(dir);
    for (const x of [-4, 0, 4]) {
      const p = track.pointAt(s, x);
      p.y += 6.1;
      const hit = new THREE.Raycaster(p.addScaledVector(d, -1), d, 0, 2).intersectObject(group);
      expect(hit[0]?.distance).toBeCloseTo(1, 3);
    }
    const board = track.pointAt(s, track.width[s] / 2 + SHOULDER + 0.32);
    board.y += 2.1;
    expect(new THREE.Raycaster(board.addScaledVector(d, -1), d, 0, 1).intersectObject(group)).toHaveLength(0);
  }
  const col = track.pointAt(a + 7, track.width[a + 7] / 2 + SHOULDER + 0.45);
  col.y -= 1;
  const foot = new THREE.Raycaster(col, new THREE.Vector3(0, 1, 0), 0, 0.25).intersectObject(group);
  expect(foot[0]?.distance).toBeCloseTo(0.1, 3);
});
