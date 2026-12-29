import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { rasterOf, RASTER } from '../city/build';
import { decodeRoads, decodeSheet, KIND, PER, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { CELL, Ground, SIDE, Streets } from '../city/people/ground';
import { LINK, SORT, Ways } from '../city/people/ways';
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
  let east: Ways, west: Ways;
  beforeAll(() => {
    streets = new Streets(decodeRoads(bytes('roads')));
    east = survey(-2);
    west = survey(-3);
  }, 15000);

  it('leaves room for the crossing over the west side street in both walking surveys', () => {
    for (const w of [east, west]) {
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

  it('joins the gallery between its two walls to the town at both ends, clear of traffic', () => {
    for (const w of [east, west]) {
      const { ground: g } = w;
      expect(g.passages).toHaveLength(w === east ? 2 : 1);
      // Locate the open strip by its midpoint in the actual tiled passage.
      const q = w.x.findIndex((x, k) => !w.gap(k) && Math.abs(x + g.x0 + 923) < 0.6 && Math.abs(w.z[k] + g.z0 - 680.72) < 0.25);
      expect(q).toBeGreaterThanOrEqual(0);
      const r = w.ring[q], a = w.at[r], b = w.at[r + 1] - 1;
      expect(w.round[r]).toBe(0);
      expect(b - a).toBeGreaterThan(44);
      const links = w.links.filter(l => w.ring[l.g] === r || w.ring[l.h] === r);
      expect(links.map(l => [l.kind, l.g, l.out])).toEqual([[LINK.end, a, -1], [LINK.end, b, 1]]);
      let unsafe = 0, least = Infinity;
      const check = (x: number, z: number) => {
        least = Math.min(least, g.clear(x, z));
        const k = g.kindAt(x, z);
        if (g.inUse(x, z) || !(k === KIND.tiled || k === KIND.pavement || k === KIND.tarred || k === KIND.road)) unsafe++;
      };
      for (const l of links) {
        expect(w.ring[l.h]).toBeLessThan(w.twins);
        expect(w.gap(l.h)).toBe(false);
        for (let j = 0; j <= 32; j++) check(l.ax + (l.bx - l.ax) * j / 32, l.az + (l.bz - l.az) * j / 32);
      }
      for (let k = a; k < b; k++) {
        expect(w.gap(k)).toBe(false);
        expect(w.sort[k]).toBe(SORT.pavement);
        expect(w.twin[k]).toBe(-1);
        for (const d of [-1, -0.5, 0, 0.5, 1]) {
          const p = (m: number) => [w.x[m] + w.nx[m] * d * w.b[m], w.z[m] + w.nz[m] * d * w.b[m]];
          const [x, z] = p(k), [u, v] = p(k + 1);
          for (let j = 0; j <= 8; j++) check(x + (u - x) * j / 8, z + (v - z) * j / 8);
        }
      }
      expect(unsafe).toBe(0);
      expect(least).toBeGreaterThan(0.35);
    }
  });

  it('finishes the turn on the outer walk before heading east alongside the low wall', () => {
    for (const w of [east, west]) {
      const g = w.ground;
      const l = w.links.find(l => l.kind === LINK.end && l.out === 1 &&
        Math.hypot(l.ax + g.x0 + 901, l.az + g.z0 - 683) < 2)!;
      // A walker leaving this link rounds the turn towards a point
      // four samples along the kerb. Trace both sides of a pair.
      const h = l.h + 4;
      expect(w.ring[h]).toBe(w.ring[l.h]);
      const o = (w.lo[h] + w.hi[h]) / 2;
      let least = Infinity;
      for (let j = 0; j <= 80; j++) for (const d of [-.38, 0, .38]) {
        const x = l.ax + (w.x[h] + w.nx[h] * o - l.ax) * j / 80;
        const z = l.az + (w.z[h] + w.nz[h] * o - l.az) * j / 80 + d;
        least = Math.min(least, g.clear(x, z));
      }
      expect(least).toBeGreaterThan(.35);
    }
  });

  it('retains the kerb survey and drops both connections if the passage is obstructed', () => {
    const g = new Ground(-2, 1, sheet, streets);
    // The same survey now has a second passage under 角筈ガード.
    // Compare just the gallery with the kerbs, as before.
    const p = g.passages.find(a => a.z[0] + g.z0 < 700)!;
    g.passages.length = 0;
    g.passages.push(p);
    const open = new Ways(g, streets);
    g.passages.length = 0;
    const kerbs = new Ways(g, streets);
    expect(open.twins).toBe(kerbs.twins);
    expect(open.links.slice(0, -2)).toEqual(kerbs.links);
    expect(open.n).toBeGreaterThan(kerbs.n);
    // An obstruction at the east mouth. No changes to the original
    // survey, just the cells at the end of the new set of waypoints.
    g.passages.push(p);
    const x = p.x[p.x.length - 1], z = p.z[p.z.length - 1];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++)
      g.kinds[(Math.floor(z / CELL) + j) * (SIDE / CELL) + Math.floor(x / CELL) + i] = KIND.void;
    const closed = new Ways(g, streets);
    for (let k = kerbs.n; k < closed.n; k++) expect(closed.gap(k)).toBe(true);
    expect(closed.links.some(l => l.g >= kerbs.n || l.h >= kerbs.n)).toBe(false);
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
