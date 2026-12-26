import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { kindStamp } from '../../../../tools/traffic-fleet-stamp';
import { CARS, TOWN } from './fleet';
import { readFleet } from './fleetFile';
import { CORNERS, FACES, corner, onBox, readWrap, size, triangles } from './wrap';

const DIR = path.join(__dirname, '../../../../public/models/traffic');

describe.each([['wrap', CARS], ['town', TOWN]] as const)('the traffic from afar (%s)', (name, fleet) => {
  const wrap = readWrap(new Uint8Array(fs.readFileSync(path.join(DIR, `${name}.bin`))));

  beforeAll(() => MeshoptDecoder.ready);

  it('is made from the models that are there now, and has every kind that drives', () => {
    const stamp = createHash('sha256'), whole = fleet.some((k) => k.whole) ? readFleet(new Uint8Array(fs.readFileSync(path.join(DIR, 'fleet.bin'))), MeshoptDecoder) : null, atlas = whole && fs.readFileSync(path.join(DIR, 'fleet.webp')), own = (id: string) => (fleet.find((k) => k.id === id)?.whole ? whole!.head.kinds.findIndex((k) => k.id === id) : -1);
    for (const id of wrap.ids) stamp.update(id).update(own(id) >= 0 ? kindStamp(whole!, own(id), atlas!) : fs.readFileSync(path.join(DIR, `${id}.glb`)));
    expect(wrap.stamp, `run npx tsx tools/traffic-wrap.ts ${name}`).toBe(stamp.digest('hex'));
    for (const k of fleet) expect(wrap.ids, k.id).toContain(k.id);
    // (and a picture of each that can be told from the others of its kind)
    let next = wrap.ids.length;
    for (const id of wrap.ids) {
      if (own(id) >= 0) {
        expect(wrap.looks?.[id], id).toBeUndefined();
        continue;
      }
      const b = fs.readFileSync(path.join(DIR, `${id}.glb`)), n = (JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()).scenes[0].extras?.looks as number | undefined) ?? 1;
      expect(wrap.looks?.[id], id).toEqual(n > 1 ? [next, n] : undefined);
      next += n - 1;
    }
  });

  it('is as big as the vehicles are', () => {
    for (const k of fleet) {
      const i = wrap.ids.indexOf(k.id), at = (c: number, q: number) => wrap.shape[6 * (i * CORNERS + c) + q] / 1000, all = Array.from({ length: CORNERS }, (_, c) => c);
      const long = Math.max(...all.map((c) => at(c, 2))) - Math.min(...all.map((c) => at(c, 2))), wide = Math.max(...all.map((c) => at(c, 0))) - Math.min(...all.map((c) => at(c, 0)));
      expect(Math.abs(long - k.length), `${k.id} is ${long} m long`).toBeLessThan(0.35);
      expect(Math.abs(wide - k.width), `${k.id} is ${wide} m wide`).toBeLessThan(0.45);
    }
  });
});

describe('the box the vehicles are wrapped in', () => {
  it('has its faces outward', () => {
    // (every triangle looks away from its middle)
    const b = { w: 1, h: 1, z0: -1, z1: 1 }, p: number[][] = [];
    for (let f = 0; f < FACES; f++) for (let v = 0; v <= size(f)[1]; v++) for (let u = 0; u <= size(f)[0]; u++) p[corner(f, u, v)] = onBox(f, u / size(f)[0], v / size(f)[1], b);
    for (const s of [1, 4]) {
      const t = triangles(s);
      for (let i = 0; i < t.length; i += 3) {
        const [a, c, d] = [p[t[i]], p[t[i + 1]], p[t[i + 2]]], e = c.map((x, q) => x - a[q]), g = d.map((x, q) => x - a[q]);
        const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
        expect(n[0] * a[0] + n[1] * (a[1] - 0.5) + n[2] * a[2]).toBeGreaterThan(0);
      }
    }
  });
});
