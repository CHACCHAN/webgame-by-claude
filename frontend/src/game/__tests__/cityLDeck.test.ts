import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, RASTER } from '../city/build';
import { coversOf } from '../city/covers';
import { decodeRoads, decodeSheet, KIND, SHEET, TILE } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { addLDeck } from '../city/lDeck';
import { BRIDGE, HALF, LIFT, NORTH, WEST, hasLDeck, lDeckAt, lDeckBodies, meets,
  threshold, top } from '../city/lDeckPlan';
import { Solids, type Buffers, type V3 } from '../city/mesh';
import { Ground, Streets } from '../city/people/ground';
import { withStations } from '../city/stations';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const sheet = withStations(decodeSheet(read('-3_1'))), tile = sheet.tiles[11]!;
const unchanged = structuredClone(sheet);
// One centimetre on a corner inside the east parapet selects the same
// L Tower with its wall closed, with no other shape or placement change.
unchanged.tiles[11]!.buildings[16].roofs[14].ring[0]++;
const bytes = (v: ArrayBufferView) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);

function model(near: boolean) {
  const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(),
    stops: [], names: new Map(), glows: [], corner: [-1152, 768] };
  addLDeck(out, near);
  return { mesh: out.solids.buffers(), stops: out.stops };
}

// Independent vertical sections through the actual emitted triangles.
// Use the face winding to distinguish the soffit from the paving.
function section(mesh: Buffers) {
  const p = mesh.attributes.position.array, ix = mesh.index;
  const planes: Record<'x' | 'y' | 'z' | 'dx' | 'dy' | 'dz' | 'ex' | 'ey' | 'ez' | 'ny', number>[] = [];
  let bad = 0;
  for (let j = 0; j < ix.length; j += 3) {
    const a = ix[j] * 3, b = ix[j + 1] * 3, c = ix[j + 2] * 3;
    const x = p[a], y = p[a + 1], z = p[a + 2];
    const dx = p[b] - x, dy = p[b + 1] - y, dz = p[b + 2] - z;
    const ex = p[c] - x, ey = p[c + 1] - y, ez = p[c + 2] - z;
    const nx = dy * ez - dz * ey, ny = dz * ex - dx * ez, nz = dx * ey - dy * ex;
    if (!(Math.hypot(nx, ny, nz) > 1e-6)) bad++;
    if (Math.abs(ny) < .000001) continue;
    planes.push({ x, y, z, dx, dy, dz, ex, ey, ez, ny });
  }
  expect(bad).toBe(0);
  return (x: number, z: number, up = true) => {
    const heights: number[] = [];
    for (const f of planes) {
      if ((f.ny > 0) !== up) continue;
      const u = ((z - f.z) * f.ex - (x - f.x) * f.ez) / f.ny;
      const v = ((x - f.x) * f.dz - (z - f.z) * f.dx) / f.ny;
      // The sample is in double precision. The emitted endpoints are
      // rounded to float32, up to 4 micrometres here. Allow 10 µm
      // normal to each edge, even on the 95 mm expansion joints.
      const eps = .00001 / Math.abs(f.ny);
      if (u >= -eps * Math.hypot(f.ex, f.ez) && v >= -eps * Math.hypot(f.dx, f.dz) &&
          u + v < 1 + eps * Math.hypot(f.ex - f.dx, f.ez - f.dz)) heights.push(f.y + f.dy * u + f.ey * v);
    }
    return heights;
  };
}

describe('the L Tower public crossing', () => {
  it('requires the matching surveys at both ends and the correct tile', () => {
    expect(hasLDeck(-1152, 768, tile)).toBe(true);
    expect(hasLDeck(-1152, 640, tile)).toBe(false);
    expect(hasLDeck(-1152, 768, unchanged.tiles[11]!)).toBe(false);
    const t = structuredClone(tile);
    t.buildings[14].ring[2]++;
    expect(hasLDeck(-1152, 768, t)).toBe(false);
    expect(hasLDeck(-1152, 768, { ...tile, buildings: [] })).toBe(false);
  });

  it('meets both ends of the oblique opening and both stair landings', () => {
    for (const v of [-HALF, HALF]) {
      const [x, y, z] = threshold(v);
      expect(x).toBeCloseTo(57.2 + 1.69 * (z - 87.58) / 28.21, 8);
      expect(y).toBe(44.3);
      for (const stair of [WEST, NORTH]) {
        const t = Math.sign(v) * stair.half, join = meets(stair, t);
        const end = top(join.along, -HALF), foot = stair.line.p(join.u, t, stair.top);
        for (let k = 0; k < 3; k++) expect(end[k]).toBeCloseTo(foot[k], 7);
        expect(join.u).toBeGreaterThan(stair.flights.at(-1)![0]);
      }
    }
  });

  it.each([false, true])('matches every 50 cm section, keeping the underside open, near = %s', near => {
    const { mesh, stops } = model(near), y = section(mesh);
    expect(stops.length > 0).toBe(near);
    let low = Infinity, n = 0;
    for (let u = 11; u <= 30; u += .5) for (let w = -3.6; w < 3.7; w += .2) {
      const [x, , z] = BRIDGE.p(u, w, 0);
      const deck = 44.287 + .01912 * u;
      if (Math.min(...y(x, z).map(h => Math.abs(h - deck))) < .022) n++;
      low = Math.min(low, ...y(x, z, false));
    }
    expect(n).toBe(39 * 37);
    expect(low).toBeCloseTo(43.34, 4);
  });

  it.each([false, true])('casts shade only below a physical deck, with no height change outside, near = %s', near => {
    const before = coversOf(unchanged), after = coversOf(sheet), y = section(model(near).mesh);
    let n = 0;
    for (let z = 1; z < SHEET; z += 2) for (let x = 1; x < SHEET; x += 2) {
      const here = after.deckAt(x, z);
      if (here === before.deckAt(x, z)) continue;
      const a = x - 3 * TILE, b = z - 2 * TILE;
      expect(lDeckAt(a, b)).toBeCloseTo(here, 4);
      // The grid uses a ramp through stair nosings and the mean rise
      // of the curved canopy. The section must hit the stair or cover.
      expect(Math.min(...y(a, b).map(h => Math.abs(h - here)))).toBeLessThan(.2);
      n++;
    }
    expect(n).toBe(108);
  });

  it('leaves all street objects, lane surfaces and road collisions in place', () => {
    const before = buildNear(unchanged, 11, () => .4)!, after = buildNear(sheet, 11, () => .4)!;
    for (const key of ['posts', 'feet', 'kinds', 'raise'] as const)
      expect(bytes(after[key]).equals(bytes(before[key])), key).toBe(true);
    expect(bytes(after.ground.index).equals(bytes(before.ground.index))).toBe(true);
    expect(bytes(after.ground.attributes.position.array).equals(bytes(before.ground.attributes.position.array))).toBe(true);
    const walls = model(true).stops;
    expect(after.stops.length).toBe(before.stops.length + walls.length);
    const from = after.stops.findIndex((x, i) => i % 6 === 0 && Math.abs(walls[0] - x) < 1e-5 &&
      Math.abs(walls[1] - after.stops[i + 1]) < 1e-5);
    expect(from).toBeGreaterThan(0);
    expect(after.stops.slice(from, from + walls.length)).toEqual(Float32Array.from(walls));
    expect(after.stops.slice(0, from)).toEqual(before.stops.slice(0, from));
    expect(after.stops.slice(from + walls.length)).toEqual(before.stops.slice(from));
    const kinds = new Set<number>();
    lDeckBodies((a, b, c, d) => {
      for (let i = 0; i <= 30; i++) {
        const x = a + (c - a) * i / 30, z = b + (d - b) * i / 30;
        kinds.add(after.kinds[Math.floor(z * 2) * RASTER + Math.floor(x * 2)] & 127);
      }
    });
    expect([...kinds].every(k => k === KIND.pavement || k === KIND.tiled)).toBe(true);
  });

  it('keeps pedestrians out of the solid feet and the carriageway clear', () => {
    const streets = new Streets(decodeRoads(read('roads')));
    const land = new Ground(-3, 1, (i, j) => i === -3 && j === 1 ? sheet : null, streets);
    const kind = ([x, , z]: V3) => land.kindAt(x - 1152 - land.x0, z + 768 - land.z0);
    // The footway itself must remain legible on both sides of the
    // stair. Its solid base is wider than the clearance of a walker
    // (31 cm) at every sample, including corners.
    const room = ([x, , z]: V3) => land.clear(x - 1152 - land.x0, z + 768 - land.z0);
    let samples = 0, widest = -Infinity;
    lDeckBodies(() => {}, ring => {
      for (let i = 0; i < ring.length; i += 2) {
        const u = ring[i], v = ring[i + 1];
        const x = ring[(i + 2) % ring.length], z = ring[(i + 3) % ring.length];
        const mx = (u + ring[(i + ring.length / 2) % ring.length]) / 2;
        const mz = (v + ring[(i + 1 + ring.length / 2) % ring.length]) / 2;
        for (let a = 0; a <= 20; a++) for (let b = 0; b <= 40; b++) {
          const ax = u + (x - u) * b / 40, az = v + (z - v) * b / 40;
          widest = Math.max(widest, room([ax + (mx - ax) * a / 20, 0, az + (mz - az) * a / 20]));
          samples++;
        }
      }
    });
    expect(samples).toBeGreaterThan(40000);
    expect(widest).toBeLessThan(.18);
    for (const p of [LIFT.p(0, 0, 0), WEST.line.p(3, 0, 0), NORTH.line.p(5, 0, 0)]) {
      expect([KIND.pavement, KIND.tiled]).toContain(kind(p));
      expect(room(p)).toBeLessThan(0);
    }
    for (const s of [WEST, NORTH]) expect(kind(s.line.p(11, 0, 0))).toBe(KIND.pavement);
    expect(kind(top(15, 0))).toBe(KIND.road);
  });
});
