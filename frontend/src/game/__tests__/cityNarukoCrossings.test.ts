import { expect, it } from 'vitest';
import { citySheet, readCity } from '../../../tools/city/plant-survey';
import { RASTER, rasterOf } from '../city/build';
import { decodeRoads, KIND, type Tile } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { laneColours } from '../city/laneColours';
import { narukoCrossings } from '../city/narukoCrossings';
import { Layer, MARK, paintRoad, tactile } from '../city/paving';

const corner = [-2048, 384] as const;
const { tile: raw, h } = tileOf(citySheet('-4_0'), 12);
const tile: Tile = { ...raw!, borders: straightened(raw!.borders) };
const laid = letDown(tile), mesh = triangulate(tile, h, laid);
const layer = () => new Layer(mesh, () => [0, 1, 0]);

it('recognises one tiled junction and leaves the bars, kerb drops and lane axes for the workers intact', () => {
  const before = JSON.stringify([tile.lines, tile.bars]);
  const l = layer(), changed = narukoCrossings(l, tile, corner)!;
  expect(JSON.stringify([tile.lines, tile.bars])).toBe(before);
  expect(changed.road.bars).toEqual(tile.bars.slice(5));
  expect(changed.road.lines.flatMap((v, i) => v !== tile.lines[i] ? [i] : [])).toEqual([16, 18, 28, 35]);
  expect(changed.walk.bars.flatMap((b, i) => b !== tile.bars[i] ? [i] : [])).toEqual([3]);
  expect(narukoCrossings(l, tile, [-1920, 384])).toBeUndefined();
  for (const i of [0, 3, 4, 12, 13, 15]) {
    const bars = tile.bars.slice();
    bars[i] = { ...bars[i], x: bars[i].x + 1 };
    expect(narukoCrossings(l, { ...tile, bars }, corner)).toBeUndefined();
  }
  for (const i of [16, 18, 28, 35]) {
    const lines = tile.lines.slice();
    lines[i] = { ...lines[i], pts: lines[i].pts.slice(2) };
    expect(narukoCrossings(l, { ...tile, lines }, corner)).toBeUndefined();
  }
  const other = layer();
  narukoCrossings(other, tile, corner);
  expect(l.pos).toEqual(other.pos);
});

// Measured independently of the ground mesh. Each end of the three crossings
// has its own kerb, with a refuge in the middle of the first two.
const axes = [
  [-1970.462, 444.725, -1978.189, 465.204, 6.10],
  [-1936.789, 457.141, -1944.872, 478.725, 6.11],
  [-1970.454, 474.776, -1955.018, 480.635, 5.96],
].map(([a, b, endX, endZ, width]) => {
  const length = Math.hypot(endX - a, endZ - b), u = (endX - a) / length, v = (endZ - b) / length;
  const x = a - corner[0], z = b - corner[1];
  const point = (t: number, d: number) => [x + u * t - v * d, z + v * t + u * d] as const;
  return { x, z, u, v, length, width, point };
});

// Read the affine stripe coordinate from the three vertices, as the shader
// sees it. A gap across the centre of the whole field shifts it by 45 cm.
function ink(l: Layer, x: number, z: number) {
  for (let i = 0; i < l.index.length; i += 3) {
    const a = l.index[i], b = l.index[i + 1], c = l.index[i + 2];
    const X = l.pos[3 * a], Z = l.pos[3 * a + 2];
    const dx = l.pos[3 * b] - X, dz = l.pos[3 * b + 2] - Z;
    const ex = l.pos[3 * c] - X, ez = l.pos[3 * c + 2] - Z, det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-10) continue;
    const p = ((x - X) * ez - (z - Z) * ex) / det, q = ((z - Z) * dx - (x - X) * dz) / det;
    if (p < -1e-6 || q < -1e-6 || p + q > 1.000001) continue;
    const u = (1 - p - q) * l.at[2 * a] + p * l.at[2 * b] + q * l.at[2 * c];
    const phase = u / .9 + (l.area[4 * a + 2] > .5 ? .5 : 0);
    return Math.abs(phase - Math.round(phase));
  }
}

it('fits all 65 bright centres and their skew to asphalt, with unpainted refuges and gaps', () => {
  const l = layer();
  narukoCrossings(l, tile, corner);
  expect(l.area.every((n, i) => i % 4 === 0 ? n === KIND.road : i % 4 !== 1 || n === MARK.zebra)).toBe(true);
  let hit = 0;
  for (const [arm, first, pitch, skew, count] of [
    [0, -.209, .903, .015, 12], [0, 12.081, .898, .025, 12],
    [1, -.264, .905, 0, 14], [1, 15.932, .913, -.005, 8],
    [2, -.038, .911, .157, 19],
  ]) {
    const { width, point } = axes[arm];
    for (let k = 0; k < count; k++) {
      let samples = 0;
      for (const d of [-2.9, -1.5, 0, 1.5, 2.9]) {
        const t = first + k * pitch - skew * d;
        const on = ink(l, ...point(t, d));
        if (on !== undefined) {
          expect(on).toBeLessThan(.001);
          samples++;
        }
        if (k + 1 === count) continue;
        const off = ink(l, ...point(t + pitch / 2, d));
        if (off !== undefined) expect(off).toBeGreaterThan(.499);
      }
      expect(samples).toBeGreaterThan(0);
      hit += samples;
    }
    const middle = first + pitch * Math.floor(count / 2);
    for (const side of [-1, 1]) {
      expect(ink(l, ...point(middle, (width / 2 + .01) * side))).toBeUndefined();
      expect(ink(l, ...point(middle, (width / 2 - .01) * side))).toBeDefined();
    }
  }
  expect(hit).toBeGreaterThan(315);
  for (const d of [-2.9, 0, 2.9]) {
    expect(ink(l, ...axes[0].point(11, d))).toBeUndefined();
    expect(ink(l, ...axes[1].point(14, d))).toBeUndefined();
  }
});

// Triangle overlap by separating axes. Test the actual clipped paint, including
// its antialias margin, so a changed line cannot cross a white stripe unnoticed.
type Point = readonly [number, number];
function triangles(l: Layer) {
  const result: Point[][] = [];
  for (let i = 0; i < l.index.length; i += 3)
    result.push(l.index.slice(i, i + 3).map(j => [l.pos[3 * j], l.pos[3 * j + 2]]));
  return result;
}

function separates(a: Point[], b: Point[], margin = 0) {
  return a.some(([x, z], i) => {
    const [p, q] = a[(i + 1) % a.length];
    const dist = ([u, v]: Point) => (u - x) * (q - z) - (v - z) * (p - x);
    const inside = Math.sign(dist(a[(i + 2) % a.length]));
    const limit = 1e-8 - margin * Math.hypot(x - p, z - q);
    return b.every(point => dist(point) * inside < limit);
  });
}

it('clears the incoming and outgoing edge lines and all three stops', () => {
  const l = layer(), { road } = narukoCrossings(l, tile, corner)!, field = triangles(l);
  const overlaps = (t: Tile) => {
    const paint = layer();
    paintRoad(paint, { lines: t.lines, bars: t.bars.filter(b => !b.zebra), glyphs: t.glyphs });
    return triangles(paint).filter(t => field.some(f => !separates(t, f) && !separates(f, t)));
  };
  expect(overlaps(tile).length).toBeGreaterThan(0);
  expect(overlaps(road)).toHaveLength(0);
});

it('keeps the three bicycle arrows apart and on the carriageway, clear of the stop and edge lines', () => {
  const zebra = layer(), { road, arrow } = narukoCrossings(zebra, tile, corner)!;
  const white = layer(), arrows = layer(), roads = decodeRoads(readCity('roads'));
  paintRoad(white, road);
  const starts: Point[] = [], moved: [number, number, number][] = [];
  laneColours(arrows, roads, ...corner, (x, z, heading) => {
    const target = arrow(x, z, heading);
    if (target) {
      moved.push([...target, heading]);
      expect(arrow(x + 2, z, heading)).toBeUndefined();
      expect(arrow(x, z, heading + .1)).toBeUndefined();
    }
    starts.push(target ?? [x, z]);
    return target;
  });
  expect(moved).toHaveLength(3);
  const crossing = triangles(zebra), lines = triangles(white);
  const banks: Point[][] = [];
  for (let t = 0; t < mesh.kind.length; t++) {
    if (mesh.kind[t] === KIND.road) continue;
    banks.push([0, 1, 2].map(i => {
      const k = mesh.tri[3 * t + i];
      return [mesh.x[k] / 100, mesh.z[k] / 100];
    }));
  }
  for (const [x, z, a] of moved) {
    const next = starts.map(([u, v]) => Math.hypot(x - u, z - v)).sort((a, b) => a - b)[1];
    expect(next).toBeGreaterThan(800);
    expect(next).toBeLessThan(1000);
    const point = (s: number, d: number): Point => [
      (x + s * Math.sin(a) - d * Math.cos(a)) / 100, (z + s * Math.cos(a) + d * Math.sin(a)) / 100,
    ];
    // Cover the full 79 x 154 cm decal, including its transparent fringe.
    const box = [point(-77, 39.5), point(77, 39.5), point(77, -39.5), point(-77, -39.5)];
    const clear = (field: Point[][], margin: number) =>
      field.every(f => separates(f, box, margin) || separates(box, f, margin));
    expect(clear(crossing, .35)).toBe(true);
    expect(clear(lines, .10)).toBe(true);
    expect(clear(banks, .50)).toBe(true);
  }
});

it('fits both tactile warnings on the south arm to the width of the stripes and dropped kerbs', () => {
  const { kinds } = rasterOf(mesh, h), cell = 12800 / RASTER;
  const kind = (x: number, z: number) => kinds[Math.floor(z / cell) * RASTER + Math.floor(x / cell)] & 127;
  const { walk } = narukoCrossings(layer(), tile, corner)!;
  const l = layer(), { x, z, u, v, length, width, point } = axes[2];
  tactile(l, { borders: [], bars: [walk.bars[3]] }, kind);
  expect(l.area.every((n, i) => i % 4 === 0 ? n === KIND.pavement : i % 4 !== 1 || n === MARK.warn)).toBe(true);
  const lows = [Infinity, Infinity], highs = [-Infinity, -Infinity];
  for (let i = 0; i < l.pos.length; i += 3) {
    const dx = l.pos[i] - x, dz = l.pos[i + 2] - z;
    const end = dx * u + dz * v > length / 2 ? 1 : 0, d = -dx * v + dz * u;
    expect(Math.abs(d)).toBeLessThan(width / 2);
    lows[end] = Math.min(lows[end], d);
    highs[end] = Math.max(highs[end], d);
  }
  for (const end of [0, 1]) {
    expect(highs[end] - lows[end]).toBeGreaterThan(2.95);
    for (let i = 0; i <= 60; i++) {
      const d = lows[end] + i / 60 * (highs[end] - lows[end]);
      // The crossing meets the kerb itself. Sampling only pavement cells
      // of the 50 cm raster can miss that line by a quarter of a metre.
      let drop = 0;
      for (let j = -250; j <= 250 && drop <= .95; j++) {
        const [x, z] = point(end * length + j * .01, d);
        drop = Math.max(drop, laid.drops!.at(100 * x, 100 * z));
      }
      expect(drop).toBeGreaterThan(.95);
    }
  }
});
