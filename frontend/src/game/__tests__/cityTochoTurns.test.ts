import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { decodeRoads, decodeSheet, SHEET } from '../city/format';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku/';
it.skipIf(!existsSync(pack + 'roads.bin'))('keeps cars parallel to the road at the three short joins west of the station', () => {
  const bytes = (name: string) => gunzipSync(readFileSync(pack + name + '.bin'));
  const roads = decodeRoads(bytes('roads')), web = weave(roads), marks = new Marks();
  const { sheets } = JSON.parse(readFileSync(pack + 'index.json', 'utf8')) as { sheets: string[] };
  for (const name of sheets) {
    const [i, j] = name.split('_').map(Number);
    if (Math.hypot((i + .5) * SHEET + 1500, (j + .5) * SHEET - 1000) < SHEET + 250) marks.add(name, decodeSheet(bytes(name)));
  }
  const tracks = new Tracks(web, roads, marks);
  const pose = (e: number, d: number) => tracks.pose(e, d, 0, [0, 0, 0, 1]);
  let left = -1, right = -1;
  const here = new Map([[14114, 14115], [14136, 14118], [14573, 14122]]);
  for (let e = web.lanes; e < web.n; e++) {
    const a = web.from[e], b = web.to[e];
    const from = web.runs[web.runOf[a]].pieces.at(-1)!, to = web.runs[web.runOf[b]].pieces[0];
    if (from.back || to.back || web.slotOf[a] !== web.slotOf[b]) continue;
    if (from.street === 14136 && to.street === 14118) {
      if (web.slotOf[a] === 0) left = e;
      else right = e;
    }
    if (web.slotOf[a] || here.get(from.street) !== to.street) continue;
    for (const f of [0, .25, .5, .75, 1]) {
      const [, , x, z] = pose(e, f * web.length[e]);
      for (const [, , dx, dz] of [pose(a, web.length[a]), pose(b, 0)]) expect(x * dx + z * dz).toBeGreaterThan(.998);
    }
    here.delete(from.street);
  }
  expect([...here.keys()]).toEqual([]);
  for (const e of [left, right]) {
    expect(e).toBeGreaterThan(0);
    const a = web.from[e], b = web.to[e];
    expect(pose(e, 0).slice(0, 2)).toEqual(pose(a, web.length[a]).slice(0, 2));
    expect(pose(e, web.length[e]).slice(0, 2)).toEqual(pose(b, 0).slice(0, 2));
    expect(tracks.movedOver(b, 3, 3, web.aside[e])).toBe(true);
    expect(tracks.movedOver(b, 3, 1, web.aside[e])).toBe(false);
    expect(tracks.movedOver(b, 3, 3, -3)).toBe(false);
  }
  for (let i = -320; i <= 200; i++) {
    const at = (e: number) => i < 0 ? pose(web.from[e], web.length[web.from[e]] + i / 10) : pose(web.to[e], i / 10);
    const [x, z, u, v] = at(left), [p, q] = at(right);
    expect((q - z) * u - (p - x) * v).toBeGreaterThan(2.47);
    if (i >= 21) expect(marks.across(x, z, u, v, 3).find(([, kind]) => kind === 1)?.[0]).toBeLessThan(-1.22);
  }
}, 20000);
