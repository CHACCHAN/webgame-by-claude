import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { KIND, USE, decodeRoads, decodeSheet, type Sheet } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { Solids } from '../city/mesh';
import { addArcade } from '../city/omoide';
import { FRONT_NUMBERS } from '../city/rooms/fronts';
import { SHOP } from '../city/signs';
import { omePavement, X, Z } from '../city/omePlan';
import { arcadeOf, columnAt, openArcade, entranceShops } from '../city/omoidePlan';
import { BODY, BUILT, CELL, Ground, SIDE, Streets } from '../city/people/ground';
import { Ways } from '../city/people/ways';
import { withStations } from '../city/stations';

const dir = 'public/city/shinjuku/';
const bytes = (name: string) => gunzipSync(readFileSync(dir + name + '.bin'));
const edge = (s: Sheet) => s.tiles[4]!.buildings[25];
const parts = (s: Sheet) => [4,8].map(k => arcadeOf(s.tiles[k]!)!);
const indices = [4,8];

function blank(): HouseOut {
  return { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [], glows: [], names: new Map() };
}

// A different town index makes the local correction inapplicable.
// Restore the index before building so all the other details agree.
function prior(raw: Sheet) {
  const s = structuredClone(raw);
  edge(s).town++;
  withStations(s);
  edge(s).town--;
  return s;
}

describe.skipIf(!existsSync(dir + 'index.json'))('思い出横丁, from the corner to the station', () => {
  let raw: Sheet, before: Sheet, after: Sheet;
  beforeAll(() => {
    raw = decodeSheet(bytes('-2_1'));
    before = prior(raw);
    after = withStations(structuredClone(raw));
  });

  it('recognises just the surveyed covered walk, never a similar site or a revised outline', () => {
    expect(edge(raw).build).toBe(2);
    expect(edge(after).build).toBe(3);
    expect(parts(after)[0].house).toBe(edge(after));
    expect(after.tiles[4]!.buildings[3]).toMatchObject({ use: USE.shop, lane: 0.15 });
    const changed: string[] = [];
    before.tiles.forEach((tile, k) => tile?.buildings.forEach((b, i) => {
      if (JSON.stringify(b) !== JSON.stringify(after.tiles[k]!.buildings[i])) changed.push(k + '/' + i);
    }));
    expect(changed).toEqual(['4/3','4/25']);
    for (const alter of [
      (s: Sheet) => s.i++, (s: Sheet) => s.j--, (s: Sheet) => s.tiles[8] = null,
      (s: Sheet) => edge(s).height--, (s: Sheet) => edge(s).base++, (s: Sheet) => edge(s).build--,
      (s: Sheet) => edge(s).use--, (s: Sheet) => edge(s).storeys++,
      (s: Sheet) => s.tiles[4]!.buildings[17].height--, (s: Sheet) => edge(s).town++,
      (s: Sheet) => s.tiles[4]!.buildings[3].use--,
      ...[3,17].flatMap(j => raw.tiles[4]!.buildings[j].ring.map((_,i) => (s: Sheet) => s.tiles[4]!.buildings[j].ring[i]++)),
      ...edge(raw).ring.map((_, i) => (s: Sheet) => edge(s).ring[i]++),
    ]) {
      const s = structuredClone(raw);
      alter(s);
      const saved = structuredClone(edge(s));
      openArcade(s);
      for (const k of indices) if (s.tiles[k]) expect(arcadeOf(s.tiles[k]!)).toBeUndefined();
      expect(edge(s)).toEqual(saved);
    }
  });

  it('adds the two counters only at the matched chamfers', () => {
    const lot = (s: Sheet) => s.tiles[4]!.buildings[3];
    expect(entranceShops(lot(after))).toBe(true);
    expect(entranceShops(lot(before))).toBe(false);
    const s = structuredClone(raw);
    lot(s).ring[11]--;
    openArcade(s);
    expect(entranceShops(lot(s))).toBe(false);
    expect(lot(s).use).toBe(lot(raw).use);
    const rooms = (s: Sheet) => {
      const a = buildNear(s,4,() => 0.3)!.fronts;
      if (!a) throw Error('Missing entrance room data');
      const found: number[] = [];
      for (let k = 0; k < a.length; k += FRONT_NUMBERS) {
        const x = a[k], z = a[k+2];
        if (x > 63 && x < 69 && z > 92 && z < 102 &&
            (a[k+7] === 818 || a[k+7] === 372)) found.push(a[k+8]);
      }
      return found;
    };
    expect(rooms(before)).toEqual([]);
    expect(rooms(after)).toEqual([SHOP.izakaya, SHOP.bank]);
  });

  it('retains the arcade in the resurfaced tile shared with the railway gallery', () => {
    const tile = after.tiles[4]!, paved = omePavement(tile, X, Z);
    expect(paved.borders).not.toBe(tile.borders);
    expect(arcadeOf(paved)?.house).toBe(edge(after));
    expect(arcadeOf(paved)).toBe(arcadeOf(tile));
    expect(arcadeOf(structuredClone(tile))).toBeUndefined();
  });

  it('joins both edges at the boundary in the near and far meshes', () => {
    const [north,south] = parts(after);
    expect(north.frames.at(-1)).toEqual(south.frames[0]);
    for (const a of [north,south]) for (const near of [true,false]) {
      const out = blank(), seam = south.frames[0];
      addArcade(out,a,near ? () => 34 : null);
      const p = out.solids.buffers().attributes.position.array;
      for (const x of [seam[0],seam[2]]) {
        let hits = 0;
        for (let i = 0; i < p.length; i += 3) {
          const delta = Math.hypot(p[i]-1024-x, p[i+1]-seam[4], p[i+2]+a.z0-768);
          if (delta < 0.0001) hits++;
        }
        expect(hits).toBeGreaterThan(0);
      }
      expect(out.stops).toHaveLength(near ? 24 * a.columns.length : 0);
    }
  });

  it('replaces the eleven surveyed walls with four edges at each visible foot and keeps other obstacles', () => {
    const rows = (a: Float32Array) => Array.from({ length: a.length / 6 }, (_, i) => [...a.subarray(6*i,6*i+6)]);
    for (const [i,k] of indices.entries()) {
      const a = buildNear(before, k, () => 0.3)!, b = buildNear(after, k, () => 0.3)!;
      const old = rows(a.stops), now = rows(b.stops), asText = (q: number[]) => q.join(',');
      const compare = (left: number[][], right: number[][]) => {
        const set = new Set(right.map(asText));
        return left.filter(q => !set.has(asText(q)));
      };
      const gone = compare(old, now), added = compare(now, old), tile = parts(after)[i];
      expect(gone).toHaveLength(i === 0 ? 11 : 0);
      for (const [j, q] of gone.entries()) {
        const ring = edge(raw).ring;
        expect(q.slice(0,4)).toEqual([0,1,2,3].map(c => Math.fround(ring[(2*j+c) % ring.length] / 100)));
      }
      expect(added).toHaveLength(i === 0 ? 40 : 32);
      for (const p of tile.columns) {
        const [x,z] = columnAt(p);
        const group = added.filter(([u,v]) => Math.hypot(u-1024-x,v+tile.z0-z) < 0.15);
        expect(group).toHaveLength(4);
        for (const [u,v,r,t,lo,hi] of group) {
          expect(Math.hypot(r-u,t-v)).toBeCloseTo(0.2,4);
          expect(hi-lo).toBeGreaterThan(3.0);
        }
      }
      expect(a.posts).toEqual(b.posts);
      expect(a.feet).toEqual(b.feet);
    }
  });

  it('opens the actual walking raster, keeps the columns out of traffic and restores the lane through to the alley', () => {
    const streets = new Streets(decodeRoads(bytes('roads')));
    const from = (s: Sheet) => new Ground(-2,1,(i,j) => i === -2 && j === 1 ? s : null,streets);
    const a = from(before), b = from(after), n = SIDE / CELL;
    let open = 0, traffic = 0;
    for (let k = 0; k < b.kinds.length; k++) {
      if (b.busy[k] !== a.busy[k]) {
        expect([a.busy[k],b.busy[k],b.kinds[k]]).toEqual([0,1,KIND.road]);
        traffic++;
      }
      if (a.kinds[k] === b.kinds[k]) continue;
      open++;
      const x = (k % n + 0.5)*CELL + b.x0, z = (Math.floor(k/n)+0.5)*CELL + b.z0;
      expect(x >= -971.5 && x <= -944.6 && z >= 725.2 && z <= 807.2).toBe(true);
      expect(a.kinds[k]).toBe(BUILT);
    }
    expect([open,traffic]).toEqual([1172,1]);
    for (const tile of parts(after)) for (const p of tile.columns) {
      const [x,z] = columnAt(p), u = x-b.x0, v = z-b.z0;
      expect(b.kindAt(u,v)).toBe(KIND.pavement);
      expect(b.inUse(u,v)).toBe(false);
      expect(b.clear(u,v)).toBeCloseTo(-0.15,5);
      expect(b.clear(u,v,BODY.post)).toBeGreaterThan(0.5);
    }
    const clear = (g: Ground) => Math.min(...Array.from({ length: 241 }, (_, i) => {
      const z = 723 + i/10;
      return g.clear(-955.7+(z-729.9)*0.106-g.x0,z-g.z0);
    }));
    expect(clear(a)).toBeLessThan(-1);
    expect(clear(b)).toBeGreaterThan(1);
    const count = (g: Ground) => {
      const w = new Ways(g,streets);
      let samples = 0;
      for (let k = 0; k < w.n; k++) {
        const x = w.x[k] + g.x0, z = w.z[k] + g.z0;
        if (!w.gap(k) && x >= -974 && x <= -944 && z >= 725 && z <= 808) samples++;
      }
      return samples;
    };
    expect(count(b)).toBeGreaterThan(count(a));
  }, 30000);
});
