import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { fleetStamp } from '../../../../tools/traffic-fleet-stamp';
import { MOTORWAY, TOWN } from './fleet';
import { PLACE, STRIDE, readFleet, type Fleet } from './fleetFile';
import { buildFrom } from './TrafficView';

const FILE = path.join(__dirname, '../../../../public/models/traffic/fleet.bin'), ALL = [...TOWN, ...MOTORWAY.filter((k) => k.id === 'lorry')];
let fleet: Fleet;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  fleet = readFleet(new Uint8Array(gunzipSync(fs.readFileSync(FILE))), MeshoptDecoder);
});

/** a kind's corners at one level: place, normal, what each is made of, the wheel it belongs to (0: the body) */
function corners(id: string, lod: number) {
  const k = fleet.head.kinds.findIndex((q) => q.id === id), r = fleet.ranges[k][lod], { corners: c, head } = fleet;
  return { kind: head.kinds[k], range: r, list: Array.from({ length: r.corners }, (_, i) => {
    const o = STRIDE * (r.corner + i);
    return { p: [c[o] / PLACE, c[o + 1] / PLACE, c[o + 2] / PLACE], look: head.names[c[o + 3]], n: [c[o + 4], c[o + 5], c[o + 6]].map((x) => x / 32767), node: c[o + 11] & 7, pick: c[o + 11] >> 3 };
  }) };
}

describe("the town's vehicles in one file (tools/blender/fleet)", () => {
  it('is made from the scripts that are there now', () => {
    expect(fleet.head.stamp, 'run BLENDER=<bin> npx tsx tools/traffic-fleet.ts, then npx tsx tools/traffic-wrap.ts town').toBe(fleetStamp());
    for (const k of ALL) expect(fleet.head.kinds.map((q) => q.id), k.id).toContain(k.id);
    expect(fs.statSync(FILE).size).toBeLessThan(4_500_000);
  });

  it.each(ALL)('$id has the size the traffic reckons with, stands on its four wheels and is light from a dozen metres on', (k) => {
    const { list, kind, range } = corners(k.id, 0), body = list.filter((c) => (c.look === 'paint' || c.look === 'green') && c.p[1] < 0.8), span = (q: number, l = list) => [Math.min(...l.map((c) => c.p[q])), Math.max(...l.map((c) => c.p[q]))];
    const [z0, z1] = span(2), [x0, x1] = span(0), [w0, w1] = span(0, body), [y0] = span(1);
    expect(Math.abs(z1 - z0 - k.length)).toBeLessThan(k.heavy ? 0.35 : 0.12);
    // (the mirrors stand out at the sides, over the doors' handles)
    expect(Math.abs(w1 - w0 - k.width)).toBeLessThan(0.3);
    expect(x1 - x0).toBeLessThan(k.width + 0.75);
    expect(Math.abs(y0)).toBeLessThan(0.012);
    expect(Math.abs(kind.wheel.R - k.wheel!)).toBeLessThan(0.004);
    // each wheel's corners lie round its hub, and none of the body's stand in for them (a lorry's rear wheels are twins)
    const twins = k.heavy;
    kind.wheel.at.forEach(([x, y, z], i, all) => {
      // (a scooter's two stand twice in the list)
      if (i && all[i - 1].every((q, j) => q === [x, y, z][j])) return;
      const own = list.filter((c) => c.node === i + 1);
      expect(own.length).toBeGreaterThan(200);
      for (const c of own) if (Math.hypot(c.p[1] - y, c.p[2] - z) > kind.wheel.R + 0.012 || Math.abs(c.p[0] - x) > kind.wheel.w * (twins ? 2.3 : 1)) throw new Error(`a corner of wheel ${i} lies at ${c.p}`);
    });
    // (a bus has twenty people on their seats behind its panes, a lorry twelve tyres; of either one or two are near at a time)
    const long = k.length > 10 ? 2 : 1;
    expect(range.count / 3).toBeLessThan(45_000 * long);
    expect(corners(k.id, 1).range.count / 3).toBeLessThan(14_000 * long);
  });

  it.each(ALL)('$id has its lamps at its ends, left and right alike, somebody at the wheel and glass before him', (k) => {
    const { list, kind, range } = corners(k.id, 0), sides = kind.glare.map(([x, , z]) => `${Math.sign(x)}${Math.sign(z)}`), at = new Set(list.map((c) => c.look.replace('_lit', '')));
    expect(sides).toEqual(['11', '-11', '1-1', '-1-1', '11', '-11', '1-1', '-1-1']);
    const rides = k.id === 'scooter';
    for (const look of [...(rides ? ['visor', 'helmet'] : ['glass', 'rubber', 'cabin']), 'skin', 'tyre', 'plate', 'amber']) expect(at, look).toContain(look);
    // (what its lean is worked out from: with nought the scooter was nowhere, and the whole picture black)
    const b = buildFrom(kind, k);
    expect(b.track).toBeGreaterThan(0.2), expect(b.front - b.rear).toBeGreaterThan(1);
    expect(range.panes).toBeGreaterThan(rides ? 8 : 30);
    // (the panes are the last of each list: they are drawn after everything else)
    const { index, corners: c, head } = fleet, pane = (i: number) => head.looks[c[STRIDE * index[i] + 3]].see > 0;
    for (const r of fleet.ranges[head.kinds.indexOf(kind)]) for (let i = r.first; i < r.first + r.count; i += 3) if (pane(i) !== i >= r.first + r.count - r.panes) throw new Error(`triangle ${i} is on the wrong side`);
  });
});
