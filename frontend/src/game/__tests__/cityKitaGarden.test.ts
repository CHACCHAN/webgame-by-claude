import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeSheet, RUN } from '../city/format';
import { tileOf } from '../city/ground';
import { Walls } from '../city/houses';
import { addKitaGarden, kitaGarden } from '../city/kitaGarden';
import { Solids, STUFF, Wires } from '../city/mesh';
import { azaleas, STREET_TREES, THING } from '../city/planting';
import { Closed } from '../city/people/closed';
import { withStations } from '../city/stations';
import { addRun, type StreetOut } from '../city/street';

const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-3_1.bin'))));
const corner = [-1408, 768] as const;
const { tile, h } = tileOf(sheet, 9);
const run = tile!.runs[37], seed = Math.imul(-3 * 4096 + 64 + 9, 0x9e3779b1) ^ (37 * 104729);
const y = (x: number, z: number) => h.at(100 * x, 100 * z) / 100 + .12;

function placed(planted: boolean, ordinary = false) {
  const street: StreetOut = { planted, low: new Solids(), tall: new Solids(), wires: new Wires(), faces: new Walls(),
    boards: { plates: [], guides: [] }, posts: [], lamps: [] };
  const things: number[] = [];
  if (ordinary) {
    addRun(street, run, y, seed);
    if (planted) azaleas(run, y, seed, things);
  } else addKitaGarden(street, run, y, seed, things);
  return { ...street, things };
}

// Distance to the surveyed fence polyline, including the bend by
// the first panel. The people worker reserves 30 cm on each side.
function fromHedge(x: number, z: number) {
  let least = Infinity;
  for (let i = 2; i < run.pts.length; i += 2) {
    const ax = run.pts[i - 2] / 100, az = run.pts[i - 1] / 100;
    const dx = run.pts[i] / 100 - ax, dz = run.pts[i + 1] / 100 - az;
    const u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    least = Math.min(least, Math.hypot(x - ax - dx * u, z - az - dz * u));
  }
  return least;
}

describe('Kita-dori, six directory bays in the clipped hedge', () => {
  it('requires the entire surveyed fence at this corner', () => {
    expect(tile!.runs.filter(r => kitaGarden(r, corner))).toEqual([run]);
    expect(kitaGarden(run, [-1280, 768])).toBe(false);
    expect(kitaGarden(run, [-1408, 896])).toBe(false);
    expect(kitaGarden({ ...run, t: RUN.hedge }, corner)).toBe(false);
    expect(kitaGarden({ ...run, p: 1 }, corner)).toBe(false);
    expect(kitaGarden({ ...run, level: 1 }, corner)).toBe(false);
    expect(kitaGarden({ ...run, pts: run.pts.slice(2) }, corner)).toBe(false);
    run.pts.forEach((_, i) => {
      const pts = run.pts.slice();
      pts[i] += 1;
      expect(kitaGarden({ ...run, pts }, corner)).toBe(false);
    });
  });

  it('only raises three post tops and keeps the same pedestrian obstacles at either detail', () => {
    for (const planted of [false, true]) {
      const before = placed(planted, true).posts, after = placed(planted).posts;
      expect(after.length).toBe(before.length);
      const raised: number[] = [];
      for (let i = 0; i < before.length; i++) {
        if (before[i] === after[i]) continue;
        expect(i % 4).toBe(3);
        const x = after[i - 3], z = after[i - 2];
        expect(Math.hypot(x - 27.6, z - 40.3)).toBeLessThan(2.25);
        expect(after[i] + y(x, z)).toBeCloseTo(40.57, 5);
        raised.push(i);
      }
      expect(raised).toHaveLength(3);
      const closed = (posts: number[]) => {
        const tile = { x: 0, z: 0, data: { posts: Float32Array.from(posts), stops: new Float32Array() } };
        const area = new Closed(() => tile, y);
        return Array.from({ length: 256 }, (_, k) => area.at(24.25 + k % 16 / 2, 36.25 + Math.floor(k / 16) / 2));
      };
      expect(closed(after)).toEqual(closed(before));
    }
  });

  it('keeps the whole upright case inside the existing fence and all 20 faces unlit', () => {
    const a = placed(true), b = placed(false), board = a.faces.buffers();
    expect(a.lamps).toHaveLength(0);
    expect(b.lamps).toHaveLength(0);
    expect(board).toEqual(b.faces.buffers());
    expect(board.index.length).toBe(20 * 6);
    const { face, normal, position } = board.attributes;
    for (let i = 0; i < position.array.length / 3; i++) {
      expect(fromHedge(position.array[i * 3], position.array[i * 3 + 2])).toBeLessThan(.3);
      expect(face.array[i * 4 + 2]).toBe(0);
      expect(normal.array[i * 4]).toBeLessThan(-110);
    }
    for (const mesh of [a.low, a.tall]) {
      const { look, position: p } = mesh.buffers().attributes;
      let checked = 0;
      for (let i = 0; i < p.array.length / 3; i++) {
        if (![STUFF.paint, STUFF.metal].some(k => k === look.array[i * 4 + 3])) continue;
        expect(fromHedge(p.array[i * 3], p.array[i * 3 + 2])).toBeLessThan(.3);
        checked++;
      }
      expect(checked).toBeGreaterThan(48);
    }
  });

  it('keeps the backing and three legs when the close-up trim is hidden', () => {
    for (const planted of [false, true]) {
      const { position: p, look } = placed(planted).tall.buffers().attributes;
      const feet = new Set<number>();
      let sheet = 0;
      for (let i = 0; i < p.array.length / 3; i++) {
        const stuff = look.array[4 * i + 3], y = p.array[3 * i + 1];
        if (stuff === STUFF.paint && y > 40.5) sheet++;
        if (stuff === STUFF.metal && y < 39) feet.add(y);
      }
      expect(sheet).toBeGreaterThanOrEqual(8);
      expect(feet.size).toBe(3);
    }
  });

  it('seats the three legs inside the cabinet without breaking the front trim', () => {
    for (const planted of [false, true]) {
      const { position: p, look } = placed(planted).tall.buffers().attributes;
      let corners = 0;
      for (let i = 0; i < p.array.length / 3; i++) {
        if (look.array[4 * i + 3] !== STUFF.metal || p.array[3 * i + 1] >= 39.1) continue;
        const x = p.array[3 * i] - 27, z = p.array[3 * i + 2] - 38.93;
        const v = (z * 2.92 - x * 8.37) / Math.hypot(2.92, 8.37);
        expect(v).toBeGreaterThan(-.23);
        expect(v).toBeLessThan(-.12);
        corners++;
      }
      expect(corners).toBe(3 * 4 * 2);
    }
  });

  it('keeps the adjacent rows and clips the plants below the lowest plate', () => {
    const a = placed(true), b = placed(true, true);
    expect(a.things.length).toBe(b.things.length);
    expect(placed(false).things).toEqual([]);
    let clipped = 0;
    for (let i = 0; i < a.things.length; i += THING) {
      const row = a.things.slice(i, i + THING), old = b.things.slice(i, i + THING);
      if (row[6] === old[6]) {
        expect(row).toEqual(old);
        continue;
      }
      clipped++;
      expect(fromHedge(row[1], row[3])).toBeLessThan(.3);
      const plant = STREET_TREES[row[5] >> 3];
      expect(row[2] + row[6] * plant.tall).toBeLessThan(39.46);
      // The outer bevel starts at v=.26, reserve 2 cm for sway.
      const v = ((row[3] - 38.93) * 2.92 - (row[1] - 27) * 8.37) / Math.hypot(2.92, 8.37);
      expect(v + row[6] * row[7] * plant.reach).toBeLessThan(.24);
    }
    expect(clipped).toBeGreaterThan(10);
  });
});
