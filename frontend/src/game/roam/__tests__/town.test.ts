import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeRoads, type CityIndex } from '../../city/format';
import { SHINJUKU } from '../../city/shinjuku';
import { Track } from '../../track/Track';
import { placeId, RoamTown } from '../RoamTown';
import { fakePlaces, fakeRoads } from './fakeTown';

const square = [[-50, -50, 1650, -50, 1650, 1650, -50, 1650]];
const index = { towns: [{ name: '一丁目', x: 400, z: 400, r: 200 }], border: square, places: fakePlaces } as unknown as CityIndex;

describe('RoamTown', () => {
  const town = RoamTown.of({ index, roads: fakeRoads() });

  it('is made once for the same files', () => {
    expect(RoamTown.of({ index, roads: null })).toBe(town);
  });

  it('lists what can be found: stations, parks and sights inside, each reachable from a street', () => {
    expect(town.finds.map((f) => f.name)).toEqual(['東の駅', '西の公園', '南の社', '北の碑']);
    for (const f of town.finds) expect(town.net.nearest(f.x, f.z, { max: f.r })).not.toBeNull();
    expect(new Set(town.finds.map((f) => f.id)).size).toBe(town.finds.length);
    expect(placeId('station', '新宿駅')).toMatch(/^[0-9a-z]{4,7}$/);
    expect(placeId('station', '新宿駅')).not.toBe(placeId('sight', '新宿駅'));
  });

  it('puts a vehicle down in a lane, beside a junction and not in it, looking the way it was', () => {
    const b = town.berth(300, 803, { heading: -Math.PI / 2 })!;
    expect(b.heading).toBeCloseTo(-Math.PI / 2, 9);
    expect(b.z).toBeGreaterThan(800);
    const at = town.berth(401, 800, { heading: Math.PI / 2 })!;
    expect(Math.abs(at.x - 400)).toBeGreaterThan(8);
    expect(town.berth(-3000, 0)).toBeNull();
  });

  it('finds the way back in from outside the ward', () => {
    const b = town.berthInside(3000, 900)!;
    expect(town.ward.inside(b.x, b.z)).toBe(true);
    const near = town.berthInside(1000, 1700)!;
    expect(Math.hypot(near.x - 1000, near.z - 1700)).toBeLessThan(300);
  });

  it('knows how far the road goes straight on: over junctions to the end of the avenue, not past a street that ends there', () => {
    expect(town.openAhead({ x: 300, z: 797, heading: Math.PI / 2 }, 400)).toBe(400);
    // (the avenue ends at x = 1600)
    expect(town.openAhead({ x: 1540, z: 797, heading: Math.PI / 2 }, 400)).toBeLessThanOrEqual(66);
    expect(town.openAhead({ x: 1540, z: 797, heading: Math.PI / 2 }, 400)).toBeGreaterThan(48);
    // (aslant: over the kerb soon)
    expect(town.openAhead({ x: 300, z: 797, heading: Math.PI / 2 + 0.5 }, 400)).toBeLessThan(24);
  });

  it('lets a newcomer begin with the road open ahead, not all on one spot', () => {
    const at = Array.from({ length: 20 }, () => town.arrival(800, 800)!);
    for (const b of at) expect(town.openAhead(b)).toBe(90);
    expect(new Set(at.map((b) => `${Math.round(b.x)},${Math.round(b.z)}`)).size).toBeGreaterThan(8);
    expect(town.arrival(-3000, 0)).toBeNull();
  });

  it('names the street one is on, and none beside it', () => {
    expect(town.streetAt(300, 797, Math.PI / 2)?.name).toBe('大通り');
    expect(town.streetAt(300, 820, 0)).toBeNull();
  });

  it('knows where a named junction is: in the middle of its signals', () => {
    const roads = fakeRoads(), at = roads.nodes.findIndex((n) => Math.abs(n.x / 10 - 800) < 1 && Math.abs(n.z / 10 - 800) < 1);
    expect(at).toBeGreaterThanOrEqual(0);
    roads.nodes[at] = { ...roads.nodes[at], signal: 5 };
    const named = { ...index, crossings: { 中央五丁目: [5], どこにもない: [7] } } as unknown as CityIndex, t = new RoamTown(named, roads);
    expect(t.crossings).toEqual([{ name: '中央五丁目', x: roads.nodes[at].x / 10, z: roads.nodes[at].z / 10 }]);
    expect(t.crossingAt(820, 790, 70)?.name).toBe('中央五丁目');
    expect(t.crossingAt(900, 790, 70)).toBeNull();
    // (an older index has none)
    expect(town.crossings).toEqual([]);
  });
});

const dir = new URL('../../../../public/city/shinjuku/', import.meta.url).pathname;
const START = new Track(SHINJUKU).pointAt(SHINJUKU.startS ?? 0, 0);
describe.runIf(existsSync(`${dir}index.json`))('Shinjuku', () => {
  const shinjuku = () => {
    const raw = readFileSync(`${dir}roads.bin`), bin = raw[0] === 0x1f ? gunzipSync(raw) : raw;
    return new RoamTown(JSON.parse(readFileSync(`${dir}index.json`, 'utf8')) as CityIndex, decodeRoads(new Uint8Array(bin)));
  };

  it('lets newcomers begin on straight streets around 靖国通り', () => {
    // (where the garage stands: `SHINJUKU`'s start on 靖国通り)
    const t = shinjuku(), at = Array.from({ length: 60 }, () => t.arrival(START.x, START.z)!);
    for (const b of at) expect(t.openAhead(b), `${Math.round(b.x)}, ${Math.round(b.z)}`).toBeGreaterThanOrEqual(72);
    expect(new Set(at.map((b) => `${Math.round(b.x / 5)},${Math.round(b.z / 5)}`)).size).toBeGreaterThan(20);
  });

  it('has places to find all over the ward, a berth near each, and a way in from every corner', () => {
    const t = shinjuku();
    expect(t.finds.length).toBeGreaterThan(80);
    expect(new Set(t.finds.map((f) => f.id)).size).toBe(t.finds.length);
    for (const f of t.finds) {
      const b = t.berth(f.x, f.z);
      expect(b, f.name).not.toBeNull();
      expect(Math.hypot(b!.x - f.x, b!.z - f.z), f.name).toBeLessThan(f.r + 90);
    }
    for (const [x, z] of [[4000, 3400], [-4000, 3400], [-4000, -3400], [4000, -3400], [0, -3500], [3300, 0]]) {
      const b = t.berthInside(x, z);
      expect(b && t.ward.inside(b.x, b.z)).toBe(true);
    }
  });
});
