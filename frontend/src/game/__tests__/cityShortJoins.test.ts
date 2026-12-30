import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { decodeRoads, decodeSheet } from '../city/format';
import { withStations } from '../city/stations';
import { TURN, weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku/';
it.skipIf(!existsSync(pack + 'roads.bin'))('carries straight headings across short links without flattening the actual turns', () => {
  const bytes = (name: string) => gunzipSync(readFileSync(pack + name + '.bin'));
  const roads = decodeRoads(bytes('roads')), web = weave(roads), marks = new Marks();
  const sheets: string[] = JSON.parse(readFileSync(pack + 'index.json', 'utf8')).sheets;
  for (const name of sheets) marks.add(name, withStations(decodeSheet(bytes(name))));
  const tracks = new Tracks(web, roads, marks);
  const pose = (e: number, s: number, by = 0) => tracks.pose(e, s, by, [0, 0, 0, 1]);
  const before = web.aside.slice();
  let checked = 0, corners = 0;
  const fitted = new Set<number>();
  for (let e = web.lanes; e < web.n; e++) {
    const length = web.length[e];
    if (length >= 1.5) continue;
    const a = web.from[e], b = web.to[e], r = web.runs[web.runOf[a]], t = web.runs[web.runOf[b]];
    const p = r.pieces.at(-1)!, q = t.pieces[0], first = pose(a, web.length[a]), by = tracks.entry(e, web.aside[e]);
    const last = pose(b, 0, by), mid = pose(e, length / 2);
    // Short enough to have just one chord, but physically a right turn.
    if (p.street === 6376 && q.street === 6847 && web.moves.turn[web.moveOf[e]] === TURN.right) {
      expect(mid[2] * last[2] + mid[3] * last[3]).toBeLessThan(.5);
      corners++;
    }
    if (r.to[2] * t.from[2] + r.to[3] * t.from[3] <= .985) continue;
    const left = pose(e, 0), right = pose(e, length);
    expect(Math.hypot(left[0] - first[0], left[1] - first[1]), 'entry ' + e).toBeLessThan(.001);
    expect(Math.hypot(right[0] - last[0], right[1] - last[1]), 'exit ' + e).toBeLessThan(.001);
    for (const f of [left, mid, right]) {
      expect(Math.hypot(f[2], f[3])).toBeCloseTo(1, 8);
      expect(f[2] * t.from[2] + f[3] * t.from[3]).toBeGreaterThan(.999);
    }
    if (by !== web.aside[e]) {
      fitted.add(p.street);
      // The same width on a different move, or another shift on this
      // one, must not get the fitted offset.
      expect(tracks.entry(e, web.aside[e] + .5)).toBe(web.aside[e] + .5);
    }
    if (p.street === 15743 && q.street === 15394) {
      const [x, z] = last, [u, v, dx, dz] = t.from;
      const across = (z - v) * dx - (x - u) * dz;
      expect(across).toBeGreaterThan(-6.2);
      expect(across).toBeLessThan(5.4);
    }
    checked++;
  }
  expect(checked).toBeGreaterThan(350);
  expect(corners).toBeGreaterThan(0);
  expect([...fitted].sort((a, b) => a - b)).toEqual([65, 4960, 9311, 11897, 12126, 14136, 15497, 17128, 17708, 18055]);
  expect(web.aside).toEqual(before);
}, 30000);
