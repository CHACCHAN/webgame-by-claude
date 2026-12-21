import * as THREE from 'three';
import { expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { SHOULDER } from '../track/roadGeometry';
import { Track } from '../track/Track';
import { plainRailSpans } from './TrackScenery';

it.each(['oboro-downhill', 'kirifuri-lakeside'] as const)('terminates the W-beam in the two bridge posts on %s', id => {
  const track = new Track(COURSES[id].design);
  const bridges = track.zoneRanges('bridge'), [a, b] = bridges[0];
  expect(plainRailSpans(track, a, b, 1, bridges)).toHaveLength(0);
  for (const side of [-1, 1]) {
    const pieces = plainRailSpans(track, a - 11, b + 9, side, bridges);
    expect(pieces).toHaveLength(2);
    for (const [piece, s] of [[pieces[0], a], [pieces[1], b]] as const) {
      const pos = piece.attributes.position;
      const edge = track.pointAt(s, side * (track.width[s] / 2 + SHOULDER));
      for (let i = 0; i < 6; i++) {
        const q = new THREE.Vector3().fromBufferAttribute(pos, s === a ? pos.count - 6 + i : i);
        const d = q.sub(edge).dot(track.getRight(s)) * side;
        expect(q.y).toBeLessThan(0.73);
        expect(d).toBeGreaterThan(0.07);
        expect(d).toBeLessThan(0.35);
      }
    }
  }
});
