import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { decodeRoads, decodeSheet, GLYPH, GLYPH_SIZE, KIND, PART } from '../city/format';
import { addGyoenTunnel } from '../city/gyoenTunnel';
import { tileOf, triangulate, type Mesh2 } from '../city/ground';
import { GYOEN_GRADE_POINTS, gradeGyoenMouth, gyoenApproach, gyoenLimit, joinGyoenCut } from '../city/gyoenTunnelLot';
import { Solids, type Buffers } from '../city/mesh';
import { decodeParks, withParks } from '../city/parks';
import { MARK } from '../city/paving';
import { withStations } from '../city/stations';
import { addPortals, frontsOf } from '../city/tunnels';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const roads = decodeRoads(read('roads'));
const sh = withParks(withStations(decodeSheet(read('0_2'))), decodeParks(read('parks')));
const tile = sh.tiles[15]!, f = frontsOf(tile.parts)[0];
const near = (k: number, finer: boolean) => buildNear(sh, k, () => .3,
  { tops: null, key: [0, 1, 0], depths: false, finer }, undefined, true, true, finer, finer ? { roads } : undefined)!;

// Check the actual triangles passed to the physics engine, including
// coincident vertices on the other side of each of the two joints.
function seams(g: Buffers, start: number, shift: number) {
  const p = g.attributes.position.array, kind = g.attributes.area.array;
  const edges = [[43.35, 6.42, 33.24, 44.47, 14.36, 33.23], [41.41, 7.01, 33.2, 42.49, 14.63, 33.2]];
  const joins: number[][][] = [[], []];
  const tri: number[][] = [];
  const vertex = (j: number) => [p[3 * j] - shift, p[3 * j + 2] - shift, p[3 * j + 1]];
  for (let i = start; i < g.index.length; i += 3) {
    if (kind[g.index[i] * 4] !== KIND.road) continue;
    const pts = [vertex(g.index[i]), vertex(g.index[i + 1]), vertex(g.index[i + 2])];
    if (pts.every(([x]) => x > 59) || pts.every(([x]) => x < 40) ||
      pts.every(([, z]) => z > 16) || pts.every(([, z]) => z < 5)) continue;
    const [[a, b, h], [c, d, j], [e, z, k]] = pts;
    const det = (c - a) * (z - b) - (d - b) * (e - a);
    if (Math.abs(det) < 1e-9) continue;
    tri.push([a, b, h, c, d, j, e, z, k, det]);
    for (let n = 0; n < 3; n++) {
      const pair = [...pts[n], ...pts[(n + 1) % 3]];
      for (const [which, edge] of edges.entries()) {
        for (const offset of [0, 3]) if (pair.every((v, r) => Math.abs(v - edge[(r + offset) % 6]) < .00003)) {
          joins[which].push(pair);
        }
      }
    }
  }
  for (const pair of joins) {
    expect(pair.length).toBe(2);
    expect(pair[0]).toEqual([...pair[1].slice(3), ...pair[1].slice(0, 3)]);
  }
  // A 5 cm grid over the lanes, from before the slit to inside the
  // tunnel. Do not count the earth several metres above the asphalt.
  function surface(u: number, v: number) {
    const x = f.x - f.dz * u + f.dx * v, z = f.z + f.dx * u + f.dz * v;
    for (const [a, b, h, c, d, l, e, w, m, det] of tri) {
      const s = ((x - a) * (w - b) - (z - b) * (e - a)) / det;
      const t = ((z - b) * (c - a) - (x - a) * (d - b)) / det;
      if (s < -1e-6 || t < -1e-6 || s + t > 1.000001) continue;
      return h + s * (l - h) + t * (m - h);
    }
  }
  let holes = 0, high = 0;
  for (let i = 0; i <= 138; i++) for (let j = 0; j <= 75; j++) {
    const y = surface(-9 + i * .05, -.45 + j * .05);
    if (y === undefined) holes++;
    else if (Math.abs(y - 33.23) > .13) high++;
  }
  // Additional samples of the gutter and the lanes on the approach.
  // The lattice put a 26 cm hollow across both lanes around x = 50 m.
  let greatest = 0;
  for (let i = 0; i < 13; i++) {
    let last = 0;
    for (let j = 0; j <= 230; j++) {
      const v = -1 - j * .05;
      const y = surface(-9.25 - .042 * v + .1 * i, v);
      if (y === undefined) holes++;
      else {
        if (y < 33.19 || y > 33.32) high++;
        if (last) greatest = Math.max(greatest, Math.abs(y - last));
        last = y;
      }
    }
  }
  for (const u of [-7.5, -6.5, -5.5, -4.5, -3.5, -2.5]) {
    const y = surface(u, -5.6);
    expect(y).toBeGreaterThan(33.21);
    expect(y).toBeLessThan(33.32);
  }
  expect(greatest).toBeLessThan(.006);
  expect({ holes, high }).toEqual({ holes: 0, high: 0 });
}

// Sample the centre and two sides of each solid line where the
// original survey changed levels before reaching the actual cut.
function stripes(g: Buffers) {
  const a = g.attributes.area.array, p = g.attributes.position.array, uv = g.attributes.at.array;
  const vertex = (i: number) => [p[3 * i], p[3 * i + 2], uv[2 * i]];
  const tris: number[][] = [];
  for (let i = 0; i < g.index.length; i += 3) {
    const j = g.index[i], mark = a[4 * j + 1];
    if (mark !== MARK.yellow && mark !== MARK.white) continue;
    if (p[3 * j + 1] < 33 || p[3 * j + 1] > 33.45 || p[3 * j + 2] > 20) continue;
    const [x, z, u] = vertex(j), [b, c, v] = vertex(g.index[i + 1]), [d, e, w] = vertex(g.index[i + 2]);
    const det = (b - x) * (e - z) - (c - z) * (d - x);
    if (Math.abs(det) > 1e-9) tris.push([mark, x, z, u, b - x, c - z, v - u, d - x, e - z, w - u, det]);
  }
  function painted(x: number, z: number, colour: number) {
    return tris.some(([mark, a, b, u, r, s, v, c, d, w, det]) => {
      if (mark !== colour) return false;
      const i = ((x - a) * d - (z - b) * c) / det, j = (r * (z - b) - s * (x - a)) / det;
      return i >= -1e-6 && j >= -1e-6 && i + j <= 1.000001 && Math.abs(u + v * i + w * j) <= .075;
    });
  }
  const runs = [
    [MARK.yellow, 4983, 954, 4293, 1065],
    [MARK.white, 5175, 1253, 5038, 1281, 4538, 1369, 4044, 1445],
    [MARK.white, 5020, 603, 4929, 622, 4543, 693, 4147, 754],
  ];
  for (const [mark, ...pts] of runs) {
    let misses = 0;
    for (let i = 2; i < pts.length; i += 2) {
      const a = pts[i - 2], b = pts[i - 1], r = pts[i] - a, s = pts[i + 1] - b, l = Math.hypot(r, s);
      for (let j = 0; j < 100; j++) for (const off of [-6, 0, 6]) {
        const t = (j + .5) / 100;
        if (!painted((a + r * t + s / l * off) / 100, (b + s * t - r / l * off) / 100, mark)) misses++;
      }
    }
    expect(misses).toBe(0);
  }
}

function marking(g: Buffers, z0: number) {
  const a = g.attributes.area.array, p = g.attributes.position.array, uv = g.attributes.at.array;
  const end = new Set<string>();
  let area = 0;
  for (let i = 0; i < g.index.length; i += 3) {
    const j = g.index[i];
    if (a[4 * j + 1] !== MARK.glyph || a[4 * j + 2] !== Math.round(255 * GLYPH.limit60 / 64)) continue;
    const q = Array.from(g.index.slice(i, i + 3), (k) =>
      [p[3 * k] + 384, p[3 * k + 2] + z0, p[3 * k + 1], uv[2 * k], uv[2 * k + 1]]);
    if (q.some(([x, z]) => Math.hypot(x - 478.02, z - 1407.97) > 2)) continue;
    const [A, B, C] = q;
    area += Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2;
    for (const v of q) if (Math.abs(v[1] - 1408) < .00001) end.add(v.map((x) => Math.round(1e4 * x)).join(','));
  }
  return { area, end };
}

describe('the east portal of 新宿御苑トンネル', () => {
  it('only repairs the surveyed cut, without writing through to the stream', () => {
    const original = structuredClone(tile);
    const fixed = joinGyoenCut(sh, 15, tile);
    expect(fixed).not.toBe(tile);
    const painted = gyoenApproach(fixed);
    expect(painted.lines.filter((q, i) => q !== tile.lines[i])).toHaveLength(3);
    expect(tile.lines).toEqual(original.lines);
    expect(gyoenApproach(painted).lines).toEqual(painted.lines);
    const moved = structuredClone(fixed);
    for (const q of moved.lines) if (q.level !== 0) q.pts[0]++;
    expect(gyoenApproach(moved).lines).toEqual(moved.lines);
    expect(tile.borders).toEqual(original.borders);
    expect(tile.floors[0].borders).toEqual(original.floors[0].borders);
    expect(joinGyoenCut(sh, 15, fixed)).toBe(fixed);
    expect(joinGyoenCut(sh, 11, tile)).toBe(tile);
    expect(joinGyoenCut({ ...sh, i: -1 }, 15, tile)).toBe(tile);
    const changed = structuredClone(tile);
    changed.parts.find((p) => p.t === PART.portal)!.pts[0]++;
    expect(joinGyoenCut(sh, 15, changed)).toBe(changed);
    const replotted = structuredClone(tile);
    replotted.floors[0].borders.find((b) => b.pts[0] === 4335 && b.pts.length === 4)!.pts[1]++;
    expect(joinGyoenCut(sh, 15, replotted)).toBe(replotted);
    const copy = gyoenLimit(sh, 15, tile)!;
    expect(copy).toEqual({ x: 9402, z: -3, a: 201, g: GLYPH.limit60, level: 0 });
    expect(gyoenLimit(sh, 15, { ...tile, glyphs: [...tile.glyphs, copy] })).toBeUndefined();
    expect(gyoenLimit(sh, 11, tile)).toBeUndefined();
  });

  it.each([false, true])('keeps the cut closed and the two halves of the 60 registered, fine=%s', (finer) => {
    const south = near(15, finer), north = near(11, finer);
    seams(south.ground, south.ground.index.length - south.solid, 0);
    stripes(south.ground);
    const top = marking(north.ground, 1280), bottom = marking(south.ground, 1408);
    const [w, h] = GLYPH_SIZE[GLYPH.limit60];
    expect(top.area + bottom.area).toBeCloseTo(w * h, 4);
    expect(top.end.size).toBe(2);
    expect(top.end).toEqual(bottom.end);
  });

  it('keeps the coarse mesh boundary and leaves the neighbouring tile alone', () => {
    const t = joinGyoenCut(sh, 15, tile), { h } = tileOf(sh, 15);
    const opts = { fine: 14, coarse: 30, flat: true };
    const before = triangulate(t, h, opts), after = triangulate(t, h, { ...opts, points: GYOEN_GRADE_POINTS });
    gradeGyoenMouth(after);
    const edge = (m: Mesh2) => Array.from(m.x, (x, i) => [x, m.z[i], m.y[i]])
      .filter(([x, z]) => x === 0 || z === 0 || x === 12800 || z === 12800).sort();
    expect(after.lost).toBe(before.lost);
    expect(edge(after)).toEqual(edge(before));
    const inside = new Set(Array.from(after.x, (x, i) => x + ',' + after.z[i]));
    for (let i = 0; i < GYOEN_GRADE_POINTS.length; i += 2) {
      expect(inside.has(GYOEN_GRADE_POINTS.slice(i, i + 2).join(','))).toBe(true);
    }
    const north = tileOf(sh, 11);
    const a = triangulate(north.tile!, north.h, opts), b = triangulate(north.tile!, north.h, { ...opts, points: [] });
    for (const key of ['x', 'z', 'y', 'tri', 'kind'] as const) expect(b[key]).toEqual(a[key]);
  });

  it('also shares both edges in the coarse sheet', () => {
    const tiles = sh.tiles.map((t, i) => i === 15 ? t : null);
    seams(buildFar({ ...sh, tiles }, () => .3).ground, 0, 384);
  });
});

// Read the finished mesh in the coordinate system used by the
// survey. Count only downward-facing triangles for the soffit
// and the outward face of each side of the pier.
function faces(g: Buffers, view: 'up' | 'left' | 'right' | 'front') {
  const p = g.attributes.position.array;
  function vertex(k: number) {
    const x = p[k * 3] - f.x, z = p[k * 3 + 2] - f.z, h = p[k * 3 + 1] - f.y;
    const u = f.dx * z - f.dz * x, v = f.dx * x + f.dz * z;
    if (view === 'up') return [u, -v, h];
    if (view === 'front') return [u, h, v];
    return [view === 'right' ? v : -v, h, u];
  }
  const triangles: number[][] = [];
  for (let i = 0; i < g.index.length; i += 3) {
    const [a, b, h] = vertex(g.index[i]), [c, d, y] = vertex(g.index[i + 1]), [e, w, z] = vertex(g.index[i + 2]);
    const det = (c - a) * (w - b) - (d - b) * (e - a);
    if (det > 1e-6) triangles.push([a, b, h, c, d, y, e, w, z, det]);
  }
  return (x: number, y: number, lo: number, hi: number) => {
    for (const [a, b, h, c, d, g, e, w, z, det] of triangles) {
      const s = ((x - a) * (w - b) - (y - b) * (e - a)) / det;
      const t = ((y - b) * (c - a) - (x - a) * (d - b)) / det;
      const value = h + s * (g - h) + t * (z - h);
      if (s >= -1e-6 && t >= -1e-6 && s + t <= 1.000001 && value >= lo && value <= hi) return true;
    }
    return false;
  };
}

describe('the twin mouth at Yotsuya', () => {
  it('ignores a similar double portal and a changed survey', () => {
    const out = { solids: new Solids(), low: new Solids(), stops: [], corner: [384, 1408] as const };
    expect(addGyoenTunnel({ ...out, corner: [384, 1280] }, f, false)).toBe(false);
    expect(addGyoenTunnel(out, { ...f, x: f.x + .01 }, false)).toBe(false);
    expect(addGyoenTunnel(out, { ...f, open: f.open.slice(0, 1) }, false)).toBe(false);
    expect(out.stops).toHaveLength(0);
    expect(out.solids.count + out.low.count).toBe(0);
  });

  for (const far of [false, true]) it('covers the lanes and joins the centre wall, far=' + far, () => {
    const out = { solids: new Solids(), low: new Solids(), stops: [] as number[], corner: [384, 1408] as const };
    addPortals(out, [f], () => 0, far);
    const g = out.solids.buffers(), small = out.low.buffers();
    expect((g.index.length + small.index.length) / 3).toBeLessThan(far ? 400 : 4000);
    expect(small.index.length === 0).toBe(far);
    expect(out.stops.length / 6).toBe(far ? 0 : 19);
    const up = faces(g, 'up'), left = faces(g, 'left'), right = faces(g, 'right'), front = faces(g, 'front');
    let holes = 0;
    for (let i = 0; i <= 146; i++) for (let k = 0; k < 51; k++) {
      const u = 1.96 + i * .05, v = .18 + k * .05;
      if (!up(-u, -v, 4.29, 5.4)) holes++;
      if (v < 1.65 && !up(u, -v, 4.84, 5.4)) holes++;
    }
    for (let i = 0; i <= 55; i++) for (let j = 0; j <= 80; j++) {
      const v = .17 + i * .05, h = .6 + j * .05;
      if (!left(-v, h, -1.91, -1.89) || !right(v, h, 1.89, 1.91)) holes++;
    }
    // No earth visible through the retaining wall at the road's
    // left. At five heights, check the facing in front of the bank.
    const bank = joinGyoenCut(sh, 15, tile).borders.find((b) => b.pts[0] === 4778 && b.pts[1] === 1385)!;
    for (let i = 4; i < bank.pts.length - 2; i += 2) {
      const x = bank.pts[i] / 100 - f.x, z = bank.pts[i + 1] / 100 - f.z;
      const u = f.dx * z - f.dz * x, v = f.dx * x + f.dz * z, top = bank.y![i] / 100 - f.y;
      for (let j = 0; j < 5; j++) if (!right(v, 1.6 + (top - 1.6) * j / 4, u + .035, u + .11)) holes++;
    }
    expect(holes).toBe(0);
    expect(front(0, 4.9, -.4, -.38)).toBe(true);
    expect(front(-10.87, 7.95, -.94, -.92)).toBe(true);
    if (!far) expect(faces(small, 'front')(0, 7.41, -1.05, -1)).toBe(true);
  });
});
