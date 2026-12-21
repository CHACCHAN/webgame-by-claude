import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { roofSpans } from './roadside';
import { buildLampMeshes, type Lamp } from './TrackScenery';

it('mounts lamps on the banked slab or cross beams without moving lamp-field samples', () => {
  for (const id of ['oboro-downhill', 'kirifuri-lakeside'] as const) {
    const track = new Track(COURSES[id].design);
    const lamps: Lamp[] = [], beams = new Set<number>();
    for (const [a, b] of roofSpans(track)) {
      for (let s = a + 2; s < b; s += 5) beams.add(s);
      for (let s = a + 6; s <= b; s += 14) {
        const position = track.getPos(s);
        position.y += 5.45;
        lamps.push({ position, color: new THREE.Color(), s });
      }
    }
    expect(lamps.some(l => beams.has(l.s))).toBe(true);
    const points = lamps.map(l => l.position.clone());
    for (const detailed of [false, true]) {
      const group = new THREE.Group();
      buildLampMeshes(track, lamps, group, [], detailed);
      const mesh = group.children.find(o => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
      expect(mesh.count).toBe(lamps.length);
      lamps.forEach(({ s, position }, i) => {
        expect(position.equals(points[i])).toBe(true);
        const matrix = new THREE.Matrix4();
        mesh.getMatrixAt(i, matrix);
        const normal = track.getUp(s);
        const seat = track.getPos(s);
        seat.y += detailed && beams.has(s) ? 5.2 : 5.6;
        for (const x of [-0.45, 0.45]) for (const z of [-0.15, 0.15]) {
          const top = new THREE.Vector3(x, 0.06, z).applyMatrix4(matrix);
          expect(top.sub(seat).dot(normal)).toBeCloseTo(0.003, 4);
        }
      });
    }
  }
});
