import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { line } from '../city/bridges';
import { floorAt, storeys } from '../city/floors';
import { decodeSheet, encodeSheet, NONE, SIDE_POINTS, type Sheet } from '../city/format';
import { fitNishiGrade } from '../city/nishiJctGrade';
import { withStations } from '../city/stations';

const pack = 'public/city/shinjuku';
const sheet = (j: number) => decodeSheet(gunzipSync(readFileSync(`${pack}/-5_${j}.bin`)));
const tile = (s: Sheet) => s.tiles[s.j === 3 ? 15 : 3]!;
const ids = [7, 10];
const decks = (s: Sheet) => ids.map(id => tile(s).floors.find(f => f.id === id)!);

describe.runIf(existsSync(pack + '/index.json'))('西新宿JCT across the Route 4 expansion joint', () => {
  it('fits only the surveyed decks, their joints, two boxes, two screens and one lamp', () => {
    for (const j of [3, 4]) {
      const s = sheet(j), old = sheet(j);
      fitNishiGrade(s);
      const live = Buffer.from(encodeSheet(s));
      expect(live.equals(encodeSheet(old))).toBe(false);
      fitNishiGrade(s);
      expect(live.equals(encodeSheet(s))).toBe(true);
      const [a, b] = decks(s);
      const edge = b.borders[j === 3 ? 2 : 1];
      expect(a.borders[2].pts).toEqual(edge.pts);
      expect(a.borders[2].y).toEqual(edge.y);
      const before = decks(old);
      for (const [i, f] of [a, b].entries()) {
        expect(f.y.every((y, k) => (y === NONE) === (before[i].y[k] === NONE))).toBe(true);
        tile(s).floors[tile(s).floors.indexOf(f)] = before[i];
      }
      if (j === 4) {
        const q = tile(s).floors.findIndex(f => f.id === 8);
        tile(s).floors[q] = tile(old).floors[q];
        for (const i of [15, 16, 28, 31, 35, 43, 44]) tile(s).parts[i] = tile(old).parts[i];
      }
      expect(Buffer.from(encodeSheet(s)).equals(encodeSheet(old))).toBe(true);

      const other = sheet(j);
      decks(other)[1].borders[j === 3 ? 2 : 1].pts[0]++;
      const revised = Buffer.from(encodeSheet(other));
      fitNishiGrade(other);
      expect(revised.equals(encodeSheet(other))).toBe(true);
    }
  });

  it('joins the rising ramp to the same line on the common deck', () => {
    const source = sheet(4);
    const [old] = decks(source), upper = tile(source).floors.find(f => f.id === 8)!;
    const s = withStations(sheet(4)), a = decks(s)[0], b = tile(s).floors.find(f => f.id === 8)!;
    expect(a.borders[6].pts).toEqual(upper.borders[2].pts);
    expect(a.borders[6].y).toEqual(b.borders[2].y);
    expect(a.borders[7].pts.slice(0,2)).toEqual(b.borders[2].pts.slice(-2));
    for (const edge of [a.borders[8],a.borders[9]]) expect(edge.pts.slice(0,2)).toEqual(b.borders[2].pts.slice(0,2));
    expect(b.y.slice(0,SIDE_POINTS)).toEqual(upper.y.slice(0,SIDE_POINTS));
    expect(b.y.every((y,i) => (y === NONE) === (upper.y[i] === NONE))).toBe(true);

    const other = sheet(4), changed = tile(other).floors.find(f => f.id === 8)!;
    changed.borders[2].pts[0]++;
    const before = changed.y.slice();
    fitNishiGrade(other);
    expect(decks(other)[0].borders[6]).toEqual(old.borders[6]);
    expect(changed.y).toEqual(before);
    expect(decks(other)[0].borders[2]).toEqual(a.borders[2]); // independent outbound repair
  });

  it('carries the wheels through the rising deck joint and keeps the other road below it', () => {
    const s = withStations(sheet(4)), corner: [number,number] = [-2176,2048];
    const near = storeys(tile(s),corner,0), far = storeys(tile(s),corner,0,{ fine:14, coarse:30, flat:true });
    for (const { floor, g } of [...near,...far]) if (floor.id === 7 || floor.id === 8) expect(g.lost).toBe(0);
    const pair = near.filter(q => q.floor.id === 7 || q.floor.id === 8);
    const h = (u: number, d: number) => {
      const x = 39.30+.7555*u+.6552*d, z = 10.97-.6552*u+.7555*d;
      let y = -Infinity;
      for (const f of pair) y = Math.max(y, floorAt(f.cells,x,z) ?? -Infinity);
      if (!Number.isFinite(y)) throw Error('Missing wheel support at '+[u,d]);
      return y;
    };
    let rise = 0, pitch = 0;
    for (let i=-72; i<=72; i++) {
      const d = i*.05;
      for (let j=-180; j<=164; j++) {
        const u = j*.05, y = h(u,d);
        rise = Math.max(rise, Math.abs(h(u+.05,d)-y));
        pitch = Math.max(pitch, Math.abs(h(u+1,d)-y));
      }
    }
    expect(rise).toBeLessThan(.006);
    expect(pitch).toBeLessThan(.08);

    // Keep the through lane on the same side of the fork: test a
    // 1.36 m strip around its left wheel and both tracks further right.
    let step = 0, grade = 0;
    for (const centre of [6.25,8.60,9.55]) {
      for (let k=-17; k<=17; k++) {
        const at = (s: number) => h(s,centre + k*.04 + .052*s);
        for (let j=-480; j<=400; j++) {
          const u = j*.05;
          step = Math.max(step, Math.abs(at(u+.05)-at(u)));
          grade = Math.max(grade, Math.abs(at(u+1)-at(u)));
        }
      }
    }
    expect(step).toBeLessThan(.008);
    expect(grade).toBeLessThan(.075);
  });

  it('leaves room for the deck above the eight box girders', () => {
    const t = tile(withStations(sheet(4))), near = storeys(t,[-2176,2048],0);
    for (const index of [11,12,17,18,20,21,22,23]) {
      const deck = near.find(f => f.floor.id === (index < 20 ? 7 : 8))!;
      const part = t.parts[index], { x,z,y,nx,nz } = line(part.pts);
      const width = part.p[1]/20;
      let gap = Infinity, checks = 0;
      for (let i=1; i<x.length; i++) {
        const n = Math.ceil(Math.hypot(x[i]-x[i-1],z[i]-z[i-1])/.1);
        for (let j=0; j<=n; j++) {
          const at = (v: number[]) => v[i-1] + j/n*(v[i]-v[i-1]);
          for (let k=-10; k<=10; k++) {
            const d = width*k/10;
            const road = floorAt(deck.cells,at(x)+d*at(nx),at(z)+d*at(nz));
            if (road === null) continue;
            gap = Math.min(gap,road-at(y));
            checks++;
          }
        }
      }
      expect(checks).toBeGreaterThan(300);
      expect(gap).toBeGreaterThan(.13);
    }
  });

  it('keeps the lattice and the ends of the joint together at the tile boundary', () => {
    const north = decks(withStations(sheet(3))), south = decks(withStations(sheet(4)));
    for (const [i, f] of north.entries()) {
      expect(f.y.slice(-SIDE_POINTS)).toEqual(south[i].y.slice(0, SIDE_POINTS));
      const a = f.borders[2], b = south[i].borders[i ? 1 : 2];
      expect(a.pts.slice(-2)).toEqual([b.pts[0], 12800]);
      expect(b.pts[1]).toBe(0);
      expect(a.y!.slice(-2)).toEqual(b.y!.slice(0, 2));
    }
  });

  it('supports both wheel tracks over the whole transition and clears the steel boxes', () => {
    const s = [3, 4].map(j => withStations(sheet(j)));
    const floors = s.map((q, i) => {
      const corner: [number, number] = [-2176, 1920 + i * 128];
      const near = storeys(tile(q), corner, 0), far = storeys(tile(q), corner, 0, { fine: 14, coarse: 30, flat: true });
      for (const { floor, g } of [...near, ...far]) if (ids.includes(floor.id)) expect(g.lost).toBe(0);
      return near.filter(f => ids.includes(f.floor.id)).map(f => f.cells);
    });
    const surface = (x: number, z: number) => {
      const i = z < 2048 ? 0 : 1;
      let y = -Infinity;
      for (const f of floors[i]) y = Math.max(y, floorAt(f, x + 2176, z - 1920 - i * 128) ?? -Infinity);
      if (!Number.isFinite(y)) throw Error('Lost the deck at ' + [x, z]);
      return y;
    };
    const h = (at: number, d: number) => surface(-2091.57 - .791985 * at - .61054 * d, 2054.56 + .61054 * at - .791985 * d);
    let step = 0, slope = 0, cross = 0;
    for (const d of [-1.55, 1.725, 6.025, 9.3]) {
      for (let k = -440; k <= 600; k++) {
        const a = k * .05;
        step = Math.max(step, Math.abs(h(a + .025, d) - h(a - .025, d)));
        slope = Math.max(slope, Math.abs(h(a + .5, d) - h(a - .5, d)));
        for (const w of [.42, 1.6]) cross = Math.max(cross, Math.abs(h(a, d + w / 2) - h(a, d - w / 2)) / w);
      }
    }
    expect(step).toBeLessThan(.02);
    expect(slope).toBeLessThan(.06);
    expect(cross).toBeLessThan(.075);
    const parts = tile(s[1]).parts;
    let gap = Infinity;
    for (const p of [parts[15], parts[16]]) {
      const { x, z, y, nx, nz } = line(p.pts);
      for (let i = 1; i < x.length; i++) {
        const n = Math.ceil(Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]) / .1);
        for (let j = 0; j <= n; j++) {
          const at = (v: number[]) => v[i - 1] + j / n * (v[i] - v[i - 1]);
          for (const d of [-.95, 0, .95]) gap = Math.min(gap, surface(at(x) + d * at(nx) - 2176, at(z) + d * at(nz) + 2048) - at(y));
        }
      }
    }
    expect(gap).toBeGreaterThan(.11);
    const [x, z, y] = parts[35].pts;
    expect(Math.abs(surface(x / 100 - 2176, z / 100 + 2048) - y / 100)).toBeLessThan(.02);
  });
});
