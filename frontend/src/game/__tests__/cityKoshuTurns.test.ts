import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { decodeRoads, decodeSheet } from '../city/format';
import { withStations } from '../city/stations';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku/';
it.skipIf(!existsSync(pack + 'roads.bin'))('carries all three through lanes across the short joint on Koshu-kaido', () => {
  const read = (f: string) => gunzipSync(readFileSync(pack + f + '.bin'));
  const roads = decodeRoads(read('roads')), web = weave(roads), marks = new Marks();
  for (const name of ['-3_2', '-2_2']) marks.add(name, withStations(decodeSheet(read(name))));
  const tracks = new Tracks(web, roads, marks);
  const pose = (e: number, u: number, by = 0) => tracks.pose(e, u, by, [0, 0, 0, 1]);
  const lanes: number[] = [];
  for (let e = web.lanes; e < web.n; e++) {
    const a = web.from[e], b = web.to[e];
    const p = web.runs[web.runOf[a]].pieces.at(-1)!, q = web.runs[web.runOf[b]].pieces[0];
    if (p.street !== 15072 || q.street !== 15067 || p.back || q.back) continue;
    const slot = web.slotOf[a], length = web.length[e];
    expect(web.slotOf[b]).toBe(slot);
    expect(length).toBeLessThan(.3);
    // The incoming and outgoing centres are offset, by as much as
    // 65 cm. Their short diagonal must never become the car's heading.
    const left = pose(a, web.length[a]), right = pose(b, 0, web.aside[e]);
    for (let i = 0; i <= 8; i++) {
      const [x, z, dx, dz] = pose(e, length * i / 8);
      expect(Math.hypot(dx, dz)).toBeCloseTo(1, 8);
      for (const [u, v, fx, fz] of [left, right]) {
        expect(dx * fx + dz * fz).toBeGreaterThan(.998);
        expect(Math.hypot(x - u, z - v)).toBeLessThan(.67);
      }
      if (!i) expect(Math.hypot(x - left[0], z - left[1])).toBeLessThan(.001);
      if (i === 8) expect(Math.hypot(x - right[0], z - right[1])).toBeLessThan(.001);
    }
    expect(tracks.movedOver(b, 1, 1, web.aside[e])).toBe(false);
    lanes[slot] = e;
  }
  expect(lanes.filter(Number.isInteger)).toHaveLength(3);
  for (let i = 0; i <= 8; i++) {
    const centres = lanes.map(e => pose(e, web.length[e] * i / 8));
    for (let n = 1; n < centres.length; n++) {
      const [x, z, dx, dz] = centres[n - 1], [u, v] = centres[n];
      expect((v - z) * dx - (u - x) * dz).toBeGreaterThan(2.45);
    }
  }
});
