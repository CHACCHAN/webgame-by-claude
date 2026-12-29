import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { rasterOf, RASTER } from '../city/build';
import { decodeRoads, decodeSheet, KIND, PER, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { Ground, Streets } from '../city/people/ground';
import { LINK, Ways } from '../city/people/ways';
import { withStations } from '../city/stations';

const pack = 'public/city/shinjuku/';
const bytes = (name: string) => gunzipSync(readFileSync(pack + name + '.bin'));
const sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const name = i + '_' + j;
  if (!sheets.has(name)) sheets.set(name, existsSync(pack + name + '.bin') ? withStations(decodeSheet(bytes(name))) : null);
  return sheets.get(name)!;
};

describe.runIf(existsSync(pack + 'index.json'))('the approaches to the walks under 新宿大ガード', () => {
  let streets: Streets;
  const survey = (i: number) => new Ways(new Ground(i, 1, sheet, streets), streets);
  let east: Ways;
  beforeAll(() => {
    streets = new Streets(decodeRoads(bytes('roads')));
    east = survey(-2);
  }, 15000);

  it('leaves room for the crossing over the west side street in both walking surveys', () => {
    for (const w of [east, survey(-3)]) {
      const { x0, z0 } = w.ground;
      const routes = w.links.filter(l => l.kind === LINK.mouth &&
        Math.hypot(x0 + l.ax + 958.8, z0 + l.az - 685.62) < 1 &&
        Math.hypot(x0 + l.bx + 940.5, z0 + l.bz - 685.7) < 1);
      expect(routes).toHaveLength(1);
      const l = routes[0];
      expect(l.wide).toBeGreaterThanOrEqual(1);
      let clear = Infinity;
      for (let i = 0; i <= 100; i++) {
        const x = l.ax + (l.bx - l.ax) * i / 100, z = l.az + (l.bz - l.az) * i / 100;
        clear = Math.min(clear, w.ground.clear(x, z));
      }
      expect(clear).toBeGreaterThan(0.55);
    }
  }, 15000);

  it('takes the SE bend past the pointed strip on the same paving as the rendered ground', () => {
    const w = east, { ground: g } = w;
    const { tile, h } = tileOf(sheet(-2, 1)!, PER + 1);
    const near = { ...tile!, borders: straightened(tile!.borders) };
    const f = rasterOf(triangulate(near, h, letDown(near)), h);
    // The tip at (371,10175) cm lands exactly on a row of cell centres.
    for (let j = 7; j < 23; j++) {
      const kind = f.kinds[203 * RASTER + j] & 127;
      expect(kind).toBe(KIND.pavement);
      expect(g.kindAt(-895.75 + j / 2 - g.x0, 741.75 - g.z0)).toBe(kind);
    }
    let points = 0;
    for (let q = 0; q < w.n; q++) {
      const x = w.x[q] + g.x0, z = w.z[q] + g.z0;
      if (x < -888 || x > -883 || z < 739 || z > 745) continue;
      expect(w.gap(q)).toBe(false);
      points++;
    }
    expect(points).toBeGreaterThanOrEqual(8);
  });
});
