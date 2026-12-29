// TP02. Split the ground's drawing into adjacent stones in the plane
// of each surveyed triangle. Even a 2 mm relief on a second surface
// fights that triangle in the overhead view. Keep the colliders intact.
import { isLot, KIND } from './format';
import { small, type Buffers } from './mesh';
import { PLAZA } from './tochoStone';

export const PITCH = 5.475 * Math.PI / 180;
const WEST = 6.36;
// Median edges of the steep planted bank beside the road, sampled
// on 113 cross sections of the near ground (normal.y below .92).
const BANK = [3.5, 8] as const, GRASS = 8, PAVEMENT = 9;
const angle = Math.atan2(PLAZA.dz, PLAZA.dx);

export function atPlaza([x, z]: readonly [number, number]) {
  return (x === -1664 || x === -1536) && (z === 1024 || z === 1152);
}

// A convex polygon. Keep both sides of each cut, sharing the point
// where the edge crosses it. e, s in the frame of the Assembly.
interface Point {
  e: number; s: number; y: number;
  nx: number; ny: number; nz: number;
  id: number; tone: number;
}
type Poly = Point[];
function cut(p: Poly, u: number, v: number, h: number): [Poly, Poly] {
  // Most triangles are entirely on one side of a band.
  let lo = Infinity, hi = -Infinity;
  for (const q of p) {
    const d = u * q.e + v * q.s;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  if (hi <= h) return [p, []];
  if (lo >= h) return [[], p];
  const left: Poly = [], right: Poly = [];
  let a = p[p.length - 1], da = u * a.e + v * a.s - h;
  for (const b of p) {
    const db = u * b.e + v * b.s - h;
    if (da * db < 0) {
      const t = da / (da - db);
      const mid = {
        e: a.e + (b.e - a.e) * t, s: a.s + (b.s - a.s) * t, y: a.y + (b.y - a.y) * t,
        nx: a.nx + (b.nx - a.nx) * t, ny: a.ny + (b.ny - a.ny) * t, nz: a.nz + (b.nz - a.nz) * t, id: -1, tone: -1,
      };
      left.push(mid);
      right.push(mid);
    }
    if (db <= 0) left.push(b);
    if (db >= 0) right.push(b);
    a = b;
    da = db;
  }
  return [left, right];
}

// Distance to each chord on the bisector. The inner border beside
// the railings is inferred. The other eight are read on two sections.
const bands = [[21.24, .23], [29.7, .2], [30.5, .16], [31.17, .16], [31.84, .2],
  [42, .16], [48.66, .19], [50.25, .15], [50.9, .16]];
const sector = (i: number) => {
  const a = i * PITCH, axis = (t: number) => [-Math.sin(t), Math.cos(t)] as const;
  return {
    dx: Math.cos(a), dz: Math.sin(a), edge: axis(a + PITCH / 2),
    joints: [-.01, -.0066, .0066, .01].map(t => axis(a + t)),
  };
};
const sectors = Array.from({ length: 33 }, (_, j) => sector(j - 16));
const chords = (b: number[][]) => b.flatMap(([r, w]) => [r - w / 2, r + w / 2]).map(r => r * Math.cos(PITCH / 2));
const full = chords(bands), distant = chords([[21.24, .23], [30.8, .66], [42, .16], [49.94, .42]]);
const radius = PLAZA.radius * Math.cos(PITCH / 2);

export function plazaPaving(g: Buffers, corner: readonly [number, number], count: number) {
  if (!atPlaza(corner)) return;
  const { dx, dz } = PLAZA, ox = PLAZA.x - corner[0], oz = PLAZA.z - corner[1];
  const { position, normal, area, at } = g.attributes, p = position.array, n = normal.array;
  // The distant sheet has a single colour per kind and no at.
  // Pair up strips too fine to resolve and keep the same fan.
  const rings = at ? full : distant;
  const src = g.drawIndex ?? g.index, first = p.length / 3;
  const pos: number[] = [], nor: number[] = [], kind: number[] = [], uv: number[] = [], visible: number[] = [];
  const site = (id: number): Point => {
    const i = id * 3, x = p[i] - ox, z = p[i + 2] - oz;
    return { id, tone: -1, e: x * dx + z * dz, s: z * dx - x * dz, y: p[i + 1], nx: n[i], ny: n[i + 1], nz: n[i + 2] };
  };
  // Shared ground material, with palettes 0 (granite), 2 and 4.
  // A negative palette keeps the original surface at the outer edge.
  let source = 0;
  const add = (q: Point, tone: number) => {
    if (q.tone === tone && q.id >= 0) return q.id;
    const id = first + pos.length / 3;
    pos.push(ox + q.e * dx - q.s * dz, q.y, oz + q.s * dx + q.e * dz);
    nor.push(q.nx, q.ny, q.nz);
    if (tone < 0) {
      for (let j = 0; j < 4; j++) kind.push(area.array[4 * source + j]);
      if (at) uv.push(at.array[2 * source], at.array[2 * source + 1]);
    } else {
      const k = tone === GRASS ? KIND.green : tone === PAVEMENT ? KIND.pavement : !at && tone ? KIND.lot : KIND.tiled;
      kind.push(k, 0, 0, 0);
      if (at) uv.push(angle, (tone + .5) / 8);
    }
    q.id = id;
    q.tone = tone;
    return id;
  };
  const draw = (poly: Poly, tone: number) => {
    if (poly.length < 3) return;
    // Same pale colour as tiled, but no second bank inferred on the
    // distant mesh from its coarsely interpolated slope.
    if (!at && tone === 0 && poly.some(q => q.e < 13)) tone = PAVEMENT;
    const a = add(poly[0], tone);
    let b = add(poly[1], tone);
    for (let j = 2; j < poly.length; j++) {
      const c = add(poly[j], tone);
      visible.push(a, b, c);
      b = c;
    }
  };

  function stones(poly: Poly, i: number) {
    const { dx, dz, joints } = sectors[i];
    let [inside, outside] = cut(poly, dx, dz, radius);
    if (outside.length) {
      // The paving carries on through the rectangular entrance.
      const [north, rest] = cut(outside, 0, 1, -14.95);
      draw(north, -1);
      if (rest.length) {
        const [entry, south] = cut(rest, 0, 1, 14.95);
        draw(entry, 0);
        draw(south, -1);
      }
    }
    if (!inside.length) return;
    const line = (strip: Poly) => {
      if (i !== 0 && i !== 32) for (let m = 0; m < joints.length && strip.length; m++) {
        if (!at && (m === 0 || m === 3)) continue;
        const [a, b] = cut(strip, ...joints[m], 0);
        draw(a, at ? [0, 4, 2, 4][m] : m === 1 ? 0 : 4);
        strip = b;
      }
      draw(strip, 0);
    };
    for (let j = 0; j < rings.length && inside.length; j++) {
      const [a, b] = cut(inside, dx, dz, rings[j]);
      if (!j || j % 2) draw(a, j ? 4 : 0);
      else line(a);
      inside = b;
    }
    line(inside);
  }

  for (let k = 0; k < src.length; k += 3) {
    const a = src[k], b = src[k + 1], c = src[k + 2];
    // Only the original ground, never a deck, a kerb or a road.
    if (a >= count || !isLot(area.array[a * 4])) {
      visible.push(a, b, c);
      continue;
    }
    source = a;
    const P = [site(a), site(b), site(c)];
    if (P.every(q => q.e < (at ? WEST : BANK[0])) || P.every(q => q.e > 66) ||
        P.every(q => q.s < -59) || P.every(q => q.s > 59)) {
      visible.push(a, b, c);
      continue;
    }
    const [west, rest] = cut(P, 1, 0, at ? WEST : BANK[0]);
    draw(west, -1);
    let court = rest;
    if (!at) {
      const [slope, flat] = cut(rest, 1, 0, BANK[1]);
      const [north, tail] = cut(slope, 0, 1, -58);
      const [bank, south] = cut(tail, 0, 1, 58);
      draw(north, -1);
      draw(bank, GRASS);
      draw(south, -1);
      court = flat;
    }
    const [centre, east] = cut(court, 1, 0, 66);
    draw(east, -1);
    if (centre.every(q => q.e * q.e + q.s * q.s < rings[0] ** 2)) {
      draw(centre, 0);
      continue;
    }
    let piece = centre;
    const start = Math.min(...centre.map(q => Math.round(Math.atan2(q.s, q.e) / PITCH) + 16));
    for (let i = Math.max(0, start); i < 32 && piece.length; i++) {
      const [a, b] = cut(piece, ...sectors[i].edge, 0);
      if (a.length) stones(a, i);
      piece = b;
    }
    if (piece.length) stones(piece, 32);
  }
  if (!pos.length) return;
  function append(field: typeof area, extra: number[]) {
    const a = field.array, n = a.length + extra.length;
    const joined = a instanceof Uint8Array ? new Uint8Array(n) : new Float32Array(n);
    joined.set(a);
    joined.set(extra, a.length);
    field.array = joined;
  }
  append(position, pos);
  append(normal, nor);
  append(area, kind);
  if (at) append(at, uv);
  g.drawIndex = small(Uint32Array.from(visible), first + pos.length / 3);
}
