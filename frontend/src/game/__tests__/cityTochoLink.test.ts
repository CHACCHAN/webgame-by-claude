import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, RASTER } from '../city/build';
import { decodeRoads, decodeSheet, KIND, TILE, PROP, type Building, type Sheet } from '../city/format';
import { Ground, Streets, BUILT } from '../city/people/ground';
import { withStations } from '../city/stations';
import { addTochoDeck } from '../city/tochoDeck';
import { crownWall, keepTreeClearance } from '../city/treeCanopy';
import { Solids } from '../city/mesh';
import { isTochoDeck, raiseTochoLink } from '../city/tochoLink';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const link = (s: Sheet) => s.tiles[7]!.buildings[8];
const file = () => decodeSheet(read('-4_2'));
const full = () => withStations(file());

describe('the covered walkway between the two government buildings', () => {
  it('keeps the exact surveyed height and roof and reclassifies just the one span', () => {
    const s = file(), before = structuredClone(s);
    expect(link(s).build).toBe(2);
    raiseTochoLink(s);
    raiseTochoLink(s);
    const oldRing = link(before).ring.slice();
    keepTreeClearance(link(before));
    link(before).build = 3;
    expect(crownWall(structuredClone(link(s)))).toEqual(oldRing);
    expect(s.tiles.map(t => t?.buildings)).toEqual(before.tiles.map(t => t?.buildings));
    expect(link(full())).toEqual(link(s));
  });

  it('keeps the light posts and the short hedge on the pavement, and turns only those two arms', () => {
    const s = file(), t = s.tiles[7]!;
    const old = t.props.map(p => ({ ...p }));
    raiseTochoLink(s);
    const turned = t.props.filter((p, i) => p.a !== old[i].a);
    expect(turned.map(p => [p.t, p.x, p.z, p.a])).toEqual([[PROP.lamp, 1371, 11005, 160], [PROP.lamp, 1050, 8910, 240]]);
    expect(t.props.map((p, i) => ({ ...p, a: old[i].a }))).toEqual(old);
    const surf = buildNear(s, 7, () => .4)!;
    const cell = (x: number) => Math.floor(x * RASTER / (TILE * 100));
    const paved = (x: number, z: number) => (surf.kinds[cell(z) * RASTER + cell(x)] & 127) === KIND.pavement;
    for (const p of turned) expect(paved(p.x, p.z)).toBe(true);
    // A two-metre hedge behind the kerb, just beyond the loose flower trough.
    const [x, z, u, v] = t.runs[6].pts;
    expect([x, z, u, v]).toEqual([761, 9001, 957, 8961]);
    for (let i = 0; i <= 10; i++) {
      for (const side of [-1, 1]) expect(paved(x + (u - x) * i / 10 + 7 * side, z + (v - z) * i / 10 + 35 * side)).toBe(true);
    }
  });

  it('does nothing for another sheet, an absent tile or a replacement building', () => {
    const s = file();
    raiseTochoLink({ ...s, j: 1 });
    raiseTochoLink({ ...s, i: -3 });
    raiseTochoLink({ ...s, tiles: [] });
    const b = link(s);
    expect(b.build).toBe(2);
    b.ring[0]++;
    raiseTochoLink(s);
    expect(b.build).toBe(2);
  });

  it('uses just the two curved deck outlines and puts both floors above the soffit', () => {
    const s = full();
    const decks = s.tiles.flatMap(t => t?.buildings.filter(isTochoDeck) ?? []);
    expect(decks).toEqual([s.tiles[7]!.buildings[5], s.tiles[7]!.buildings[9]]);
    for (const b of decks) {
      const v = new Solids();
      addTochoDeck(v, b.ring.map(x => x / 100));
      const p = v.buffers().attributes.position.array;
      const y = Array.from(p).filter((_, i) => i % 3 === 1);
      const soffit = link(s).base / 10 + 5;
      expect(Math.min(...y)).toBeCloseTo(soffit - .03);
      expect(Math.max(...y)).toBeCloseTo(47.83);
      expect(y.filter(h => Math.abs(h - soffit) < .001)).toHaveLength(b.ring.length / 2 + 2 * (b.ring.length / 2 - 1));
      b.ring[1]++;
      expect(isTochoDeck(b)).toBe(false);
    }
  });

  it('keeps the road mesh and removes the four collision walls from the span', () => {
    // Hold the road profile fixed on both sides of this comparison.
    // The separate Fureai test checks the lower street in withStations.
    const s = file();
    raiseTochoLink(s);
    const tile = (sheet: Sheet) => buildNear(sheet, 7, () => 0.4)!;
    const current = tile(s);
    const previous = tile(file());
    expect(current.posts.length).toBe(previous.posts.length);
    expect(current.stops.length).toBe(previous.stops.length - 4 * 6);
    const bytes = (v: ArrayBufferView) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    expect(bytes(current.posts).equals(bytes(previous.posts))).toBe(true);
    expect(bytes(current.feet).equals(bytes(previous.feet))).toBe(true);
    expect(bytes(current.kinds).equals(bytes(previous.kinds))).toBe(true);
    expect(bytes(current.raise).equals(bytes(previous.raise))).toBe(true);
    expect(current.points).toBe(previous.points);
    expect(current.solid).toBe(previous.solid);
    const surface = (t: typeof current) => ({
      index: bytes(t.ground.index.subarray(t.ground.index.length - t.solid)),
      position: bytes(t.ground.attributes.position.array.subarray(0, 3 * t.points)),
    });
    expect(surface(current).index.equals(surface(previous).index)).toBe(true);
    expect(surface(current).position.equals(surface(previous).position)).toBe(true);
  });

  it('gives people the street surface and the same driveable lane as the town', () => {
    const streets = new Streets(decodeRoads(read('roads')));
    const probe = (s: Sheet, b: Building) => {
      const g = new Ground(-4, 2, (x, z) => x === -4 && z === 2 ? s : null, streets);
      const x = -1639 - g.x0, z = 1254 - g.z0;
      return { solid: g.kindAt(x, z) === BUILT, mapped: g.houses.includes(b), traffic: g.inUse(x, z) };
    };
    const s = full();
    expect(probe(s, link(s))).toEqual({ solid: false, mapped: false, traffic: true });
    link(s).build = 2;
    expect(probe(s, link(s)).solid).toBe(true);
  });
});
