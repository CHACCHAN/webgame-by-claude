import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, RASTER } from '../city/build';
import { coversOf } from '../city/covers';
import { decodeRoads, decodeSheet, KIND, SHEET, TILE } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { addLDeck } from '../city/lDeck';
import { addHalcWalk } from '../city/lDeckFront';
import { EAST_FEET, EAST_WALK, NEXT, SIDE, SIDE_FEET, SIDE_WALK, SOUTH, capAt, halcAt, halcBodies, hasHalcWalk } from '../city/lDeckFrontPlan';
import { BRIDGE, HALF, LANDING, LIFT, NORTH, WEST, hasLDeck, lDeckAt, lDeckBodies, meets,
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
const east = withStations(decodeSheet(read('-2_1'))), oldEast = withStations(decodeSheet(read('-2_1')));
// Rotation only. The trunk of the tree stays in its original place.
oldEast.tiles[8]!.props.find(p => p.x === 738 && p.z === 9347)!.a++;
const bytes = (v: ArrayBufferView) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);

function model(near: boolean, eastern = false) {
  const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(),
    stops: [], names: new Map(), glows: [], corner: [-1152, 768] };
  if (!eastern) addLDeck(out, near);
  addHalcWalk(out, near, eastern);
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
    expect(hasHalcWalk(-1024, 768, east.tiles[8]!)).toBe(true);
    expect(hasHalcWalk(-1024, 768, oldEast.tiles[8]!)).toBe(false);
    expect(hasHalcWalk(-1152, 768, east.tiles[8]!)).toBe(false);
    expect(hasLDeck(-1152, 640, tile)).toBe(false);
    expect(hasLDeck(-1152, 768, unchanged.tiles[11]!)).toBe(false);
    const t = structuredClone(tile);
    t.buildings[14].ring[2]++;
    expect(hasLDeck(-1152, 768, t)).toBe(false);
    expect(hasLDeck(-1152, 768, { ...tile, buildings: [] })).toBe(false);
  });

  it('meets both ends of the oblique opening and both stair landings', () => {
    for (const i of [0, 1]) {
      const [x, y, z] = SIDE_WALK.at(-1)![i];
      expect(EAST_WALK[0][i][0]).toBeCloseTo(x - TILE, 7);
      expect(EAST_WALK[0][i].slice(1)).toEqual([y, z]);
      const p = SOUTH.line.p(SOUTH.arrival!, i ? SOUTH.half : -SOUTH.half, SOUTH.top);
      for (let k = 0; k < 3; k++) expect(EAST_WALK[2 + i][1][k]).toBeCloseTo(p[k], 7);
    }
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

  it.each([false, true])('keeps the HALC lower foot free and follows the measured rises, near = %s', near => {
    const y = section(model(near, true).mesh);
    // The old first riser occupied the cell centred at (-1027, 855).
    expect(halcAt(125, 87)).toBe(0);
    expect(y(-3, 87)).toHaveLength(0);
    const at = (u: number, v: number) => {
      const [x, , z] = NEXT.p(u, v, 0);
      return y(x, z);
    };
    const gap = (u: number, v: number, level: number) => Math.min(...at(u, v).map(q => Math.abs(q - level)));
    let stair = 0, roof = 0, moving = 0;
    // Compare the emitted surfaces with the regressions in l-deck-fit.py.
    for (let i = 0; i < 120; i++) {
      const u = 26.46 + i * .1;
      const expected = Math.min(41.81, 38.574 + (u - 26.202) * .56776) + .59283 * Math.max(0, u - 33.1);
      stair = Math.max(stair, gap(u, 5.38, expected));
    }
    for (let i = 0; i < 180; i++) {
      const u = 22.55 + i * .1;
      const level = 41.945 + .5831 * Math.min(11.008, Math.max(0, u - 25.409));
      roof = Math.max(roof, gap(u, 7.43, level));
      if (u >= 26.4 && u < 36.98) moving = Math.max(moving, gap(u, 7.43, 38.511 + .58013 * (u - 25.953)));
    }
    // One rise at most between a flat tread and the slope of the cloud.
    expect(stair).toBeLessThan(.18);
    expect(roof).toBeLessThan(.1);
    expect(moving).toBeLessThan(.09);
    for (const u of [31.98, 32.52, 33.02]) expect(gap(u, 5.38, 41.81)).toBeLessThan(.00001);
  });

  it('keeps each nosing and tread flush, with just one walking surface', () => {
    const west = section(model(true).mesh), eastSide = section(model(true, true).mesh);
    let checked = 0;
    for (const s of [WEST, NORTH, SOUTH]) {
      const hits = s === SOUTH ? eastSide : west;
      for (let i = 1; i < s.flights.length; i++) {
        const [u, a] = s.flights[i - 1], [v, b, n] = s.flights[i];
        for (let k = 0; k < n; k++) {
          const rise = a + (b - a) * (k + 1) / n, foot = u + (v - u) * k / n;
          // One point in the 52 mm band and one in the stone. Offset
          // sideways to miss the diagonal shared by their triangles.
          for (const t of [.018, .136]) {
            const [x, , z] = s.line.p(foot + t, -.73, rise);
            const y = hits(x, z).filter(l => Math.abs(rise - l) < .1);
            expect(y).toHaveLength(1);
            expect(y[0]).toBeCloseTo(rise, 4);
          }
          checked++;
        }
      }
    }
    expect(checked).toBe(40 + 41 + 38);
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

  it.each([false, true])('carries both girders on all eight transverse heads, near = %s', near => {
    for (const eastSide of [false, true]) {
      const y = section(model(near, eastSide).mesh);
      const frame = eastSide ? NEXT : SIDE;
      for (const [u, v] of eastSide ? EAST_FEET : SIDE_FEET) {
        const at = capAt(eastSide, u);
        expect(v).toBeGreaterThan(frame.v(at(.14)));
        expect(v).toBeLessThan(frame.v(at(.86)));
        for (const r of [.28, .72]) {
          const [x, , z] = at(r);
          const down = y(x, z, false);
          for (const depth of [.96, 1.32])
            expect(Math.min(...down.map(h => Math.abs(LANDING - h - depth)))).toBeLessThan(.0001);
          expect(Math.min(...y(x, z).map(h => Math.abs(LANDING - h - .958)))).toBeLessThan(.0001);
        }
      }
    }
  });

  it('keeps the same level and top area across the patterned paving', () => {
    for (const eastSide of [true, false]) {
      const areas = [true, false].map(near => {
        const { mesh: { attributes, index } } = model(near, eastSide);
        const p = attributes.position.array;
        let area = 0, faces = 0;
        for (let i = 0; i < index.length; i += 3) {
          const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
          if (![a, b, c].every(j => Math.abs(p[j + 1] - LANDING) < .0001)) continue;
          const ny = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
          if (ny <= 0) continue;
          // The last tread reaches this datum only on the near mesh.
          // At distance the stair is one sloping surface per flight.
          const stair = eastSide ? SOUTH : NORTH;
          if ([a, b, c].every(j => {
            const pt: V3 = [p[j], p[j + 1], p[j + 2]];
            return Math.abs(stair.line.v(pt)) < stair.half + .0001 &&
              stair.line.u(pt) >= stair.flights.at(-2)![0] && stair.line.u(pt) <= stair.flights.at(-1)![0] + .0001;
          })) continue;
          area += ny / 2;
          faces++;
        }
        if (near) expect(faces).toBeGreaterThan(1400);
        return area;
      });
      expect(areas[0]).toBeCloseTo(areas[1], 2);
    }
  });

  it.each([false, true])('bridges the old 1.63 m setback up to the store, near = %s', near => {
    for (const eastSide of [false, true]) {
      const sectionAt = section(model(near, eastSide).mesh);
      const frame = eastSide ? NEXT : SIDE;
      for (let u = eastSide ? 22.23 : .23; u < (eastSide ? 62.18 : 22); u += .5) {
        for (const v of [.073, .68, 1.63, 2.21]) {
          const [x, , z] = frame.p(u, v, 0);
          const floor = sectionAt(x, z).filter(h => Math.abs(h - LANDING) < .0001);
          expect(floor.length).toBeGreaterThan(0);
          expect(halcAt(x + (eastSide ? TILE : 0), z)).toBeCloseTo(LANDING, 6);
          // The entrance and shop windows are clear of the old fence.
          expect(sectionAt(x, z).some(h => h > LANDING + .11 && h < LANDING + 2)).toBe(false);
        }
        const [x, , z] = SIDE.p(u, -.01, 0);
        expect(halcAt(x, z)).toBe(0);
      }
    }
  });

  it.each([false, true])('casts shade only below a physical deck, with no height change outside, near = %s', near => {
    const y = section(model(near).mesh), other = section(model(near, true).mesh);
    for (const eastern of [false, true]) {
      const before = coversOf(eastern ? oldEast : unchanged), after = coversOf(eastern ? east : sheet);
      let n = 0;
      for (let z = 1; z < SHEET; z += 2) for (let x = 1; x < SHEET; x += 2) {
        const here = after.deckAt(x, z);
        if (here === before.deckAt(x, z)) continue;
        const a = x - (eastern ? -1 : 3) * TILE, b = z - 2 * TILE;
        expect(lDeckAt(a, b) || halcAt(a, b)).toBeCloseTo(here, 4);
        // The grid uses a ramp through stair nosings and the mean rise
        // of the curved canopy. The section must hit the stair or cover.
        expect(Math.min(...y(a, b).concat(other(a - TILE, b)).map(h => Math.abs(h - here)))).toBeLessThan(.2);
        n++;
      }
      // Include the 12 western and 15 eastern cell centres under
      // the strip of paving that now reaches the store entrance.
      expect(n).toBe(eastern ? 96 : 175);
    }
  });

  it.each([false, true])('retains original walls, posts, and road surfaces, east = %s', eastern => {
    const k = eastern ? 8 : 11;
    const before = buildNear(eastern ? oldEast : unchanged, k, () => .4)!;
    const after = buildNear(eastern ? east : sheet, k, () => .4)!;
    for (const key of ['posts', 'feet', 'kinds', 'raise'] as const)
      expect(bytes(after[key]).equals(bytes(before[key])), key).toBe(true);
    expect(bytes(after.ground.index).equals(bytes(before.ground.index))).toBe(true);
    expect(bytes(after.ground.attributes.position.array).equals(bytes(before.ground.attributes.position.array))).toBe(true);
    const walls = model(true, eastern).stops;
    expect(after.stops.length).toBe(before.stops.length + walls.length);
    const from = after.stops.findIndex((x, i) => i % 6 === 0 && Math.abs(walls[0] - x) < 1e-5 &&
      Math.abs(walls[1] - after.stops[i + 1]) < 1e-5);
    expect(from).toBeGreaterThan(0);
    expect(after.stops.slice(from, from + walls.length)).toEqual(Float32Array.from(walls));
    expect(after.stops.slice(0, from)).toEqual(before.stops.slice(0, from));
    expect(after.stops.slice(from + walls.length)).toEqual(before.stops.slice(from));
    const kinds = new Set<number>();
    const west = eastern ? buildNear(sheet, 11, () => .4)! : after;
    const inspect = (a: number, b: number, c: number, d: number) => {
      for (let i = 0; i <= 30; i++) {
        const x = a + (c - a) * i / 30, z = b + (d - b) * i / 30;
        const page = x < 0 ? west : after;
        kinds.add(page.kinds[Math.floor(z * 2) * RASTER + Math.floor((x < 0 ? x + TILE : x) * 2)] & 127);
      }
    };
    if (!eastern) lDeckBodies(inspect);
    halcBodies(eastern, inspect);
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
