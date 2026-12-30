import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, type NearTile } from '../city/build';
import { PER, SHEET, TILE, decodeSheet } from '../city/format';
import { STUFF, Solids, type Buffers } from '../city/mesh';
import { landmarksOf } from '../city/landmarks';
import { Walls, lookFor } from '../city/houses';
import { guardWest, westBlock, westEdge } from '../city/guardWest';
import { screenFrame } from '../city/visionScreenFrame';
import { addYanagi } from '../city/yanagi';
import { yanagiAt } from '../city/yanagiPlan';
import { addArcade } from '../city/omoide';
import { eastLink } from '../city/eastLinkPlan';
import { addEastLink } from '../city/eastLinks';
import { Plane } from '../city/shops';
import { firstCounter } from '../city/omoideShops';
import { arcadeOf } from '../city/omoidePlan';
import { withStations } from '../city/stations';
import { MARK } from '../city/paving';

const PACK = `${process.cwd()}/public/city/shinjuku`;
/** the tile of the pack a place of the town lies in */
const tileAt = (x: number, z: number): NearTile => {
  const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), k = Math.floor((z - j * SHEET) / TILE) * PER + Math.floor((x - i * SHEET) / TILE);
  return buildNear(decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`))), k, () => 0.3)!;
};

interface Face {
  v: number[];
  n: number[];
  d: number;
}
/** the triangles of a mesh that `of` picks by the four numbers their first corner has in `name` */
const faces = (b: Buffers, name = '', of: (q: ArrayLike<number>, o: number) => boolean = () => true) => {
  const p = b.attributes.position.array, q = b.attributes[name]?.array ?? [], out: Face[] = [];
  for (let i = 0; i < b.index.length; i += 3) {
    if (!of(q, 4 * b.index[i])) continue;
    const v = [0, 1, 2].flatMap((c) => [0, 1, 2].map((a) => p[3 * b.index[i + c] + a])), [ax, ay, az, bx, by, bz] = [3, 4, 5, 6, 7, 8].map((c) => v[c] - v[c % 3]);
    const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(...n);
    if (l > 2e-3) out.push({ v, n: n.map((c) => c / l), d: (n[0] * v[0] + n[1] * v[1] + n[2] * v[2]) / l });
  }
  return out;
};
/** the part of the triangle `P` (x, y …) inside the triangle `T`, m² */
const common = (P: number[], T: number[]) => {
  const way = Math.sign((T[2] - T[0]) * (T[5] - T[1]) - (T[4] - T[0]) * (T[3] - T[1]));
  for (let e = 0; e < 3 && P.length; e++) {
    const x = T[2 * e], y = T[2 * e + 1], dx = T[(2 * e + 2) % 6] - x, dy = T[(2 * e + 3) % 6] - y, Q: number[] = [];
    for (let i = 0; i < P.length; i += 2) {
      const [px, py, qx, qy] = [P[i], P[i + 1], P[(i + 2) % P.length], P[(i + 3) % P.length]], a = way * (dx * (py - y) - dy * (px - x)), b = way * (dx * (qy - y) - dy * (qx - x));
      if (a >= 0) Q.push(px, py);
      if (a >= 0 !== b >= 0) Q.push(px + ((qx - px) * a) / (a - b), py + ((qy - py) * a) / (a - b));
    }
    P = Q;
  }
  let s = 0;
  for (let i = 0; i < P.length; i += 2) s += P[i] * P[(i + 3) % P.length] - P[(i + 2) % P.length] * P[i + 1];
  return Math.abs(s / 2);
};
/** m² where a face of `A` and one of `B` look the same way out of one plane (closer than `gap` m): which of the two is seen there changes from pixel to pixel */
const shared = (A: Face[], B: Face[], gap: number) => {
  const by = [...B].sort((a, b) => a.d - b.d);
  let area = 0;
  for (const a of A) {
    let lo = 0;
    for (let hi = by.length; lo < hi; ) {
      const m = (lo + hi) >> 1;
      if (by[m].d < a.d - 0.02) lo = m + 1;
      else hi = m;
    }
    for (; lo < by.length && by[lo].d < a.d + 0.02; lo++) {
      const b = by[lo];
      if (a === b || a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] < 0.99999) continue;
      if ([0, 3, 6].some((c) => Math.abs(a.n[0] * b.v[c] + a.n[1] * b.v[c + 1] + a.n[2] * b.v[c + 2] - a.d) > gap)) continue;
      // (seen along the axis the plane faces most)
      const k = a.n.map(Math.abs).indexOf(Math.max(...a.n.map(Math.abs))), flat = (v: number[]) => [0, 3, 6].flatMap((c) => [v[c + ((k + 1) % 3)], v[c + ((k + 2) % 3)]]);
      area += common(flat(a.v), flat(b.v)) / Math.abs(a.n[k]);
    }
  }
  return area;
};

describe.skipIf(!existsSync(`${PACK}/index.json`))('two things of the town never show through each other out of one plane', () => {
  it('keeps the frames and parapets of the three overhead links separate', () => {
    let checked = 0;
    for (const key of ['-2_1', '-2_2']) {
      const sheet = withStations(decodeSheet(gunzipSync(readFileSync(`${PACK}/${key}.bin`))));
      for (const t of sheet.tiles) for (const b of t?.buildings ?? []) {
        const link = eastLink(b);
        if (!link) continue;
        for (const near of [false, true]) {
          const s = new Solids();
          addEastLink(s, link, b.ring.map(v => v / 100), near);
          const parts = faces(s.buffers());
          expect(shared(parts, parts, .003), link).toBeLessThan(.001);
          checked++;
        }
      }
    }
    expect(checked).toBe(6);
  });

  it('a gable end and the wall it reaches down over', () => {
    const t = tileAt(-3127, -3050.2), gables = faces(t.solids, 'look', (q, o) => q[o + 3] === STUFF.siding);
    expect(gables.length).toBeGreaterThan(10);
    expect(shared(gables, faces(t.walls), 0.005)).toBeLessThan(0.1);
  });

  it('the outer leaves at the ends of a hedge and its body', () => {
    // (their undersides both lie in the ground)
    const t = tileAt(-2051.2, -839.2), of = (b: Buffers, stuff: number) => faces(b, 'look', (q, o) => q[o + 3] === stuff).filter((f) => f.n[1] > -0.5), body = of(t.solids, STUFF.leaf);
    expect(body.length).toBeGreaterThan(10);
    expect(shared(body, of(t.little, STUFF.sprig), 0.005)).toBeLessThan(0.1);
  });

  it('two pipes on one wall', () => {
    const t = tileAt(-7.6, -439.2), of = (stuff: number) => faces(t.little, 'look', (q, o) => q[o + 3] === stuff), walled = of(STUFF.plaster);
    expect(walled.length).toBeGreaterThan(10);
    expect(shared(walled, of(STUFF.paint), 0.005)).toBeLessThan(0.1);
  });

  it('one gutter and the next one round a corner', () => {
    const t = tileAt(-2048.3, -550.1), gutters = faces(t.ground, 'area', (q, o) => q[o + 1] === MARK.gutter);
    expect(gutters.length).toBeGreaterThan(100);
    expect(shared(gutters, gutters, 0.00005)).toBeLessThan(0.5);
  });

  it('one cut closed in the asphalt and another', () => {
    const t = tileAt(-374.1, -267.8), cuts = faces(t.ground, 'area', (q, o) => q[o + 1] === MARK.patch || q[o + 1] === MARK.tar);
    expect(cuts.length).toBeGreaterThan(100);
    expect(shared(cuts, cuts, 0.00005)).toBeLessThan(0.1);
  });

  it('the station screens and their continuous band have no double skins', () => {
    const frames = new Solids(), windows = new Walls();
    for (const s of landmarksOf('/city/shinjuku').screens) if (s.mount) screenFrame(frames, s, -1024, 640, windows);
    const boards = faces(frames.buffers()).concat(faces(windows.buffers()));
    expect(boards.length).toBeGreaterThan(0);
    expect(shared(boards, boards, 0.005)).toBeLessThan(0.001);
  });

  it('separates the lettering of the western signs from their steelwork', () => {
    let checked = 0;
    for (const plain of [true, false]) for (const sheet of ['-2_1', '-3_1']) {
      for (const tile of decodeSheet(gunzipSync(readFileSync(`${PACK}/${sheet}.bin`))).tiles) {
        for (const b of tile?.buildings ?? []) {
          const id = westBlock(b);
          if (!id) continue;
          const solids = new Solids(plain), walls = new Walls();
          guardWest({ solids, walls, low: new Solids(), stops: [], glows: [], names: new Map() },
            b, b.ring.map((v) => v / 100), lookFor(b, 0.95), true);
          // Like-coloured strokes join at the corners of painted letters.
          // A stroke sharing a plane with a different colour would flicker.
          const mesh = solids.buffers(), q = mesh.attributes.look.array;
          const paintAt = (o: number) => q[o] + 256 * q[o + 1] + 65536 * q[o + 2] + 16777216 * q[o + 3];
          const colours = new Set<number>();
          for (let o = 0; o < q.length; o += 4) colours.add(paintAt(o));
          const other = faces(walls.buffers());
          let area = shared(other, other, 0.005);
          for (const colour of colours) {
            const group = faces(mesh, 'look', (_, o) => paintAt(o) === colour);
            area += shared(group, other, 0.005);
            other.push(...group);
          }
          expect(area, id).toBeLessThan(0.001);
          checked++;
        }
      }
    }
    expect(checked).toBe(24);
  });

  it('separates the coloured panels and lettering at the entrances to 思い出横丁 and 柳通り', () => {
    const sheet = withStations(decodeSheet(gunzipSync(readFileSync(`${PACK}/-2_1.bin`))));
    for (const k of [4,8]) for (const plain of [true,false]) {
      const a = arcadeOf(sheet.tiles[k]!)!, solids = new Solids(plain), low = new Solids(plain);
      const walls = new Walls();
      const out = { solids, low, walls, stops: [], glows: [], names: new Map() };
      const ground = () => k === 4 ? 33 : 36;
      addArcade(out,a,ground);
      addYanagi(out,yanagiAt(sheet.tiles[k]!)!,ground);
      if (k === 4) {
        const b = sheet.tiles[k]!.buildings[3], h = lookFor(b,0.3).ground;
        for (const i of [0,4] as const) {
          const f = westEdge(b.ring.map(v => v/100),i);
          firstCounter(out,new Plane(f.ax,f.az,f.bx,f.bz,b.base/10,f.L),i,h,-1.2);
        }
      }
      const by = new Map<number,Face[]>();
      for (const mesh of [solids.buffers(),low.buffers()]) {
        const q = mesh.attributes.look.array;
        const colour = (o: number) => q[o] + 256 * q[o+1] + 65536 * q[o+2] + 16777216 * q[o+3];
        for (let o = 0; o < q.length; o += 4) if (!by.has(colour(o))) by.set(colour(o), []);
        for (const [id,group] of by) group.push(...faces(mesh,'look',(_,o) => colour(o) === id));
      }
      // Single-colour lettering can join itself. Check it against every
      // other colour and against the housings, frame and little fittings.
      const seen = faces(walls.buffers());
      let area = 0;
      const marks: string[] = [];
      for (const [id,group] of by) {
        const overlap = shared(group,seen,0.005);
        if (overlap > 0.00001) {
          const hit = group.find(f => shared([f],seen,0.005) > 0.000001);
          marks.push(id.toString(16) + ' at ' + hit?.v.slice(0,3).map(q => q.toFixed(3)) + ' area ' + overlap.toFixed(5));
        }
        area += overlap;
        seen.push(...group);
      }
      expect(area, 'tile ' + k + ' ' + marks.join(', ')).toBeLessThan(0.001);
    }
  });

  // Each of these stood two looks in one plane where a player sees it (12-31): the corners of the Grand Tower, soffits at Yotsuya and over
  // 靖国通り, the returns of the Keio Plaza, the edges of the Marue and West stores, the fire museum's canopy. `at` = a box round the place, m in the tile;
  // `only` = one look against all others (behind the tower's cheeks its floors and glass end in one plane, where nobody sees them).
  it.each([
    ['Grand Tower, north corner', -4, 0, 14, [54, 34, 27, 55, 212, 28], '38,52,64'],
    ['Grand Tower, south corner', -4, 0, 14, [15.5, 34, 122, 16.5, 212, 122.6], '38,52,64'],
    ['Yotsuya, west entrance', 0, 2, 11, [-11, 44.8, 88, -4, 45.2, 102]],
    ['Yotsuya, east soffits', 0, 2, 11, [60, 36, 99, 76, 39.1, 109]],
    ['Yasukuni, exchange', -2, 1, 6, [10, 37, 38, 26, 37.4, 61]],
    ['Yasukuni, pilaster', -2, 1, 5, [70, 38, 34, 71, 69, 35.4]],
    ['Keio Plaza, south end', -3, 2, 1, [-22, 45, 107, -14, 198, 111]],
    ['Marue, west edge', -2, 1, 15, [79, 37, 79, 80, 74.5, 80.5]],
    ['Marue, east edge', -2, 1, 15, [140, 42, 113, 141, 74.5, 114]],
    ['West store, fins', -2, 2, 0, [44, 43, -26, 58, 71.5, -14]],
    ['Fire museum, canopy', 1, 2, 11, [-16, 39.5, 37, 15, 39.8, 43]],
  ] as [string, number, number, number, number[], string?][])('shows one look at a time: %s', (_, i, j, k, at, only?: string) => {
    const tile = buildNear(withStations(decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`)))), k, () => 0.3)!;
    const inside = (f: Face) => [0, 1, 2].every((a) => Math.max(f.v[a], f.v[a + 3], f.v[a + 6]) > at[a] && Math.min(f.v[a], f.v[a + 3], f.v[a + 6]) < at[a + 3]);
    // By colour, as the lettering above: faces of one paint may join.
    const looks = new Map<string, Face[]>();
    const sort = (mesh: Buffers, name: string) => {
      const q = mesh.attributes[name].array, seen = new Set<string>(), of = (o: number) => name + [0, 1, 2, 3].map((c) => q[o + c]);
      for (let c = 0; c < mesh.index.length; c += 3) seen.add(of(4 * mesh.index[c]));
      for (const id of seen) looks.set(id, faces(mesh, name, (_q, o) => of(o) === id).filter(inside));
    };
    sort(tile.solids, 'look');
    looks.set('walls', faces(tile.walls).filter(inside));
    const seen: Face[] = [];
    let area = 0, count = 0;
    for (const [id, group] of looks) {
      if (!only) area += shared(group, seen, 0.003);
      else if (id.startsWith(`look${only}`)) area += shared(group, [...looks].flatMap(([other, f]) => (other === id ? [] : f)), 0.003);
      seen.push(...group);
      count += group.length;
    }
    expect(count).toBeGreaterThan(10);
    // (2.3 m² of the tower: the ends of the lobby's mullions, 20 mm behind the cheeks)
    expect(area).toBeLessThan(only ? 2.5 : 0.3);
  });
});
