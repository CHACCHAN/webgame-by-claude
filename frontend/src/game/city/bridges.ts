// What holds a tile's bridges up and stands on them, where `tools/city/bearings.ts` found the room for it: columns with
// their beams, girders, the joints between two decks, barriers, noise walls, the drums before a ramp's nose (DOM-free:
// the city's workers). The decks themselves and what closes their edges: `structures.ts`.
import { EDGE, KIND, PART, PROP, TILE, type Part } from './format';
import type { Storey } from './floors';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { MARK, type Layer } from './paving';
import { mitred, sweep, type Rim, type Section } from './rims';
import { addThing, bar, guide, type StreetOut } from './street';

export interface BridgeOut {
  solids: Solids;
  /** what only matters close by */
  low: Solids;
  /** x0, z0, x1, z1, y0, y1 per wall a vehicle can run into (`NearTile.stops`) */
  stops: number[];
}

/** the paints steel girders wear, by a part's number: the expressway's two, the railways' three, the streets' */
export const GIRDER_PAINT = ['#98a39a', '#aaa79b', '#5f6f63', '#6e6b60', '#7d8d97', '#7f95a3', '#6f8f84', '#a29179', '#8d8d88', '#74463c', '#9fb0b8'] as const;
const GIRDER = GIRDER_PAINT.map((c) => paint(c, STUFF.paint));
const CAST = paint('#a4a198', STUFF.concrete), JACKET = paint('#b0b2aa', STUFF.paint), FOOT = paint('#8f8c84', STUFF.concrete), PIPE = paint('#9a9c9b', STUFF.paint), GALV = paint('#a3a8aa', STUFF.metal);
const YELLOW = paint('#d8a514', STUFF.paint), BLACK = paint('#151617', STUFF.paint), WHITE = paint('#dfe0dc', STUFF.paint);
const PANEL = paint('#aeb0a6', STUFF.paint), CLEAR = paint('#90a5a6', STUFF.glass);
/** a joint across a deck is this wide with the concrete it is set in (m) */
const JOINT = 0.8;
/** the height of the wall under the noise panels (m) */
export const SCREEN_FOOT = 0.65;

/** the joints between decks, on the carriageway they lie in: before the ground's and the floors' layers are put together */
export function joints(parts: readonly Part[], ground: Layer, floors: readonly Storey[]) {
  for (const { t, p, pts } of parts) {
    if (t !== PART.joint) continue;
    const layer = p[0] ? floors.find((f) => f.floor.id === p[0])?.layer : ground;
    layer?.strip(pts.filter((_, i) => i % 3 !== 2), false, -JOINT * 50, JOINT * 50, 1 << KIND.road, MARK.joint, 0.5, 0.45);
  }
}

/** a part's points as a line one can draw a cross-section along (m); `y`: its heights */
export const line = (pts: readonly number[]): Rim => {
  const r: Rim = { closed: false, x: [], z: [], y: [], nx: [], nz: [] };
  for (let i = 0; i < pts.length; i += 3) r.x.push(pts[i] / 100), r.z.push(pts[i + 1] / 100), r.y.push(pts[i + 2] / 100);
  return mitred(r);
};
/** closes a body along `r` at both ends where it does not go on in the next tile; `s`: its outline there, as `sweep` takes it */
function caps(out: Solids, r: Rim, s: (i: number) => Section, c: Paint) {
  for (const i of [0, r.x.length - 1]) {
    if (r.x[i] < 0.02 || r.z[i] < 0.02 || r.x[i] > TILE - 0.02 || r.z[i] > TILE - 0.02) continue;
    const q = s(i).map(([o, y]): V3 => [r.x[i] + r.nx[i] * o, y, r.z[i] + r.nz[i] * o]);
    // (the outline runs up on the right: seen along the way it is counter-clockwise)
    for (let k = 1; k + 1 < q.length; k++) i ? out.tri(q[0], q[k + 1], q[k], c) : out.tri(q[0], q[k], q[k + 1], c);
  }
}
const ring = (s: Section): Section => [...s, s[0]];

/** an upright body over an outline [across, along], its corners with the outside on the right; (s, c) = the way along */
function prism(out: Solids, x: number, z: number, y0: number, y1: number, s: number, c: number, poly: readonly (readonly [number, number])[], p: Paint, top = false) {
  const at = ([u, v]: readonly [number, number], y: number): V3 => [x - c * u + s * v, y, z + s * u + c * v];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    out.quad(at(a, y0), at(b, y0), at(b, y1), at(a, y1), p);
  });
  if (top) for (let k = 1; k + 1 < poly.length; k++) out.tri(at(poly[0], y1), at(poly[k], y1), at(poly[k + 1], y1), p);
}
/** a rectangle with its corners taken off, half as wide and long as `w` and `l` */
const block = (w: number, l: number, cut: number): [number, number][] => [[w, cut - l], [w, l - cut], [w - cut, l], [cut - w, l], [-w, l - cut], [-w, cut - l], [cut - w, -l], [w - cut, -l]];

/** the black and yellow boards on the side of a column that stands between two carriageways: (s, c) = the way it looks, `f` m before the middle */
export function stripes(out: Solids, x: number, z: number, y: number, s: number, c: number, w: number, h: number, f: number) {
  const at = (u: number, v: number, k = f): V3 => [x - c * u + s * k, y + v, z + s * u + c * k], STEP = 0.32;
  // (seen from the front its right is −u)
  out.quad(at(w, 0), at(-w, 0), at(-w, h), at(w, h), YELLOW);
  for (let o = -w - h; o < w; o += 2 * STEP) {
    // a band leaning at 45°, cut to the board: between the lines u + v = o and o + STEP (u counted along the board)
    const pts: [number, number][] = [[o, 0], [o + STEP, 0], [o + STEP + h, h], [o + h, h]], clip = (l: [number, number][], keep: number, side: 1 | -1) => l.flatMap((a, i): [number, number][] => {
      const b = l[(i + 1) % l.length], p = (a[0] - keep) * side, q = (b[0] - keep) * side, m = p / (p - q);
      return [...(p >= 0 ? [a] : []), ...(p >= 0 !== q >= 0 ? [[a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m] as [number, number]] : [])];
    }), q = clip(clip(pts, -w, 1), w, -1);
    for (let k = 1; k + 1 < q.length; k++) out.tri(at(-q[0][0], q[0][1], f + 0.004), at(-q[k][0], q[k][1], f + 0.004), at(-q[k + 1][0], q[k + 1][1], f + 0.004), BLACK);
  }
}

function pier(o: BridgeOut, { p, pts }: Part, between: boolean) {
  const [turn, square, w, l, look, base] = p, a = (turn / 128) * Math.PI, s = Math.sin(a), c = Math.cos(a), x = pts[0] / 100, z = pts[1] / 100, y0 = pts[2] / 100, y1 = pts[5] / 100, W = w / 20, L = l / 20, g = y0 + 0.3, out = o.solids;
  if (square) {
    const steel = look === 1, cut = steel ? 0.12 : 0.18;
    prism(out, x, z, g + 0.25, y1, s, c, block(W, L, cut), steel ? JACKET : CAST);
    prism(out, x, z, y0, g + (base ? 0.9 : 0.25), s, c, block(W + (base ? 0.5 : 0.22), L + (base ? 0.9 : 0.22), base ? 0.4 : cut), FOOT, true);
    if (base) for (const e of [1, -1]) stripes(o.low, x, z, g + 0.06, s * e, c * e, W + 0.08, 0.78, L + 0.905);
    // (the rain from the deck: a pipe down one side, turned into the ground)
    const px = x - c * (W + 0.1), pz = z + s * (W + 0.1);
    o.low.tube(px, pz, g + 0.25, y1, 0.08, 0.08, 7, PIPE, false);
    if (steel) for (let y = g + 3; y < y1 - 1; y += 3) prism(o.low, x, z, y, y + 0.05, s, c, block(W + 0.012, L + 0.012, cut), JACKET);
    if (between && !base) for (const e of [1, -1]) stripes(o.low, x, z, g + 0.55, s * e, c * e, W - cut, 1.6, L + 0.02);
  } else {
    out.tube(x, z, y0, y1, W, W, 14, CAST, false);
  }
  const X = (u: number, v: number) => x - c * u + s * v, Z = (u: number, v: number) => z + s * u + c * v, b = square ? 1 : 0.82, P = block(W * b + (base ? 0.5 : 0), L * b + (base ? 0.9 : 0), 0.02).filter((_, i) => i % 2 === 0);
  P.forEach(([u, v], i) => {
    const [m, n] = P[(i + 1) % 4];
    o.stops.push(X(u, v), Z(u, v), X(m, n), Z(m, n), y0, y1);
  });
}

function beam(out: Solids, { p, pts }: Part, look: Paint) {
  const [w, ends, deep, where] = p, t = Math.min(0.97, Math.max(0.03, where / 255)), at = (k: number) => pts[k] + (pts[k + 3] - pts[k]) * t, r = line([pts[0], pts[1], pts[2], at(0), at(1), at(2), pts[3], pts[4], pts[5]]), W = w / 20, D = [ends / 10, deep / 10, ends / 10];
  const s = (i: number): Section => [[W, r.y[i] - D[i]], [W, r.y[i]], [-W, r.y[i]], [-W, r.y[i] - D[i]]];
  sweep(out, r, 0, 1, (i) => ring(s(i)), look), caps(out, r, s, look);
}

/** what a girder shows of itself: [how far out, how far below its upper edge], up on the right and down on the left */
const boxed = (w: number, d: number): readonly (readonly [number, number])[] => [[-w, 0], [-w * 0.8, d], [w * 0.8, d], [w, 0]];
function girder(o: BridgeOut, { p, pts }: Part) {
  const [kind, w, d, look] = p, r = line(pts), W = w / 20, D = d / 10, c = kind === 2 ? CAST : GIRDER[look] ?? GIRDER[0], out = o.solids, at = (s: readonly (readonly [number, number])[]) => (i: number): Section => s.map(([u, v]) => [u, r.y[i] - v]);
  const n = r.x.length - 2;
  if (kind !== 1) {
    const s = at(kind ? [[-W, 0], [-W, D], [W, D], [W, 0]] : boxed(W, D));
    sweep(out, r, 0, n, s, c), caps(out, r, (i) => [...s(i)], c);
    return;
  }
  // a plate girder: its web, the flange under it, stiffeners along the web
  sweep(out, r, 0, n, at([[0.012, D], [0.012, 0]]), c), sweep(out, r, 0, n, at([[-0.012, 0], [-0.012, D]]), c);
  sweep(out, r, 0, n, at([[-W, D], [W, D]]), c), sweep(out, r, 0, n, at([[W, D - 0.035], [-W, D - 0.035]]), c);
  let run = 1.1;
  for (let i = 0; i <= n; i++) {
    const dx = r.x[i + 1] - r.x[i], dz = r.z[i + 1] - r.z[i], len = Math.hypot(dx, dz);
    for (; run < len; run += 2.2) {
      const x = r.x[i] + (dx * run) / len, z = r.z[i] + (dz * run) / len, y = r.y[i] + ((r.y[i + 1] - r.y[i]) * run) / len, nx = -dz / len, nz = dx / len;
      for (const e of [1, -1]) {
        const a: V3 = [x + nx * 0.012 * e, y - D + 0.03, z + nz * 0.012 * e], b: V3 = [x + nx * (W - 0.02) * e, y - D + 0.03, z + nz * (W - 0.02) * e], a1: V3 = [a[0], y, a[2]], b1: V3 = [b[0], y, b[2]];
        o.low.quad(a, b, b1, a1, c), o.low.quad(b, a, a1, b1, c);
      }
    }
    run -= len;
  }
}

/** the barrier between two directions: cast concrete, broad at its foot; on a viaduct a slim wall with a rail on it */
function barrier(o: BridgeOut, { p, pts }: Part) {
  const r = line(pts), H = p[1] / 10, n = r.x.length - 2, out = o.solids, half: readonly (readonly [number, number])[] = p[0] ? [[0.2, 0], [0.13, 0.12], [0.13, H - 0.25]] : [[0.3, 0], [0.29, 0.08], [0.17, 0.33], [0.1, H]];
  const s = (i: number): Section => [...half.map(([u, v]): [number, number] => [u, r.y[i] + v - (v ? 0 : 0.03)]), ...[...half].reverse().map(([u, v]): [number, number] => [-u, r.y[i] + v - (v ? 0 : 0.03)])];
  sweep(out, r, 0, n, s, CAST), caps(out, r, s, CAST);
  if (p[0]) rail(o.low, r, 0, n, (i) => r.y[i] + H - 0.25, H + 0.1 - (H - 0.25), 0);
  for (let i = 0; i <= n; i++) o.stops.push(r.x[i], r.z[i], r.x[i + 1], r.z[i + 1], Math.min(r.y[i], r.y[i + 1]) - 0.3, Math.max(r.y[i], r.y[i + 1]) + H + 0.2);
}

/** the points every `step` m along the edges `from` … `to` of a line, with the way there: [x, z, y, dx, dz] */
export function* along(r: Rim, from: number, to: number, y: (i: number) => number, step: number, first = step / 2): Generator<[number, number, number, number, number]> {
  let run = first;
  const n = r.x.length;
  for (let e = from; e <= to; e++) {
    const i = e % n, j = (i + 1) % n, dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    for (; run < len; run += step) {
      const t = run / len;
      yield [r.x[i] + dx * t, r.z[i] + dz * t, y(i) + (y(j) - y(i)) * t, dx / len, dz / len];
    }
    run -= len;
  }
}
/** a steel rail `h` m over `y`, on posts every 2 m, `off` m outwards of the line */
export function rail(out: Solids, r: Rim, from: number, to: number, y: (i: number) => number, h: number, off: number) {
  const n = r.x.length, at = (i: number): V3 => [r.x[i % n] + r.nx[i % n] * off, y(i % n) + h, r.z[i % n] + r.nz[i % n] * off];
  for (let i = from; i <= to; i++) bar(out, at(i), at(i + 1), 0.055, 0.055, 6, GALV);
  for (const [x, z, b, dx, dz] of along(r, from, to, y, 2)) out.box(x - dz * off, z + dx * off, b - 0.02, b + h, 0.09, 0.05, dx, dz, GALV, 0b001111);
}
/** railings: posts and bars from the kerb of a bridge up to `h` m over the road */
export function railings(out: Solids, r: Rim, from: number, to: number, h: number, c: Paint) {
  const n = r.x.length, at = (i: number, up: number): V3 => [r.x[i % n] - r.nx[i % n] * 0.13, r.y[i % n] + up, r.z[i % n] - r.nz[i % n] * 0.13];
  for (let i = from; i <= to; i++) for (const [up, w] of [[h, 0.05], [h * 0.76, 0.028], [h * 0.52, 0.028]]) bar(out, at(i, up), at(i + 1, up), w, w, 6, c);
  // a post at either end and every 2 m or so between them (at the tile's side the next tile's go on)
  const end = (i: number) => ([r.x[i % n], r.z[i % n]].some((v) => v < 0.02 || v > TILE - 0.02) ? 1 : 0.1);
  let L = 0;
  for (let i = from; i <= to; i++) L += Math.hypot(r.x[(i + 1) % n] - r.x[i % n], r.z[(i + 1) % n] - r.z[i % n]);
  const a = end(from), room = L - a - end(to + 1), some = room > 0.3;
  for (const [x, z, b, dx, dz] of along(r, from, to, (i) => r.y[i], some ? room / Math.max(1, Math.round(room / 2)) : 2, some ? a : L / 2)) out.box(x + dz * 0.13, z - dx * 0.13, b + 0.2, b + h, 0.1, 0.07, dx, dz, c, 0b011111);
}
/** a net on posts over a wall, against what falls on the tracks below */
export function netting(out: Solids, r: Rim, from: number, to: number, y0: number, y1: number) {
  const n = r.x.length, at = (i: number, up: number): V3 => [r.x[i % n] - r.nx[i % n] * 0.12, r.y[i % n] + up, r.z[i % n] - r.nz[i % n] * 0.12], net: Paint = [GALV[0], GALV[1], GALV[2], STUFF.net];
  for (let i = from; i <= to; i++) {
    bar(out, at(i, y1), at(i + 1, y1), 0.028, 0.028, 5, GALV);
    out.quad(at(i, y0), at(i + 1, y0), at(i + 1, y1), at(i, y1), net), out.quad(at(i + 1, y0), at(i, y0), at(i, y1), at(i + 1, y1), net);
  }
  for (const [x, z, b, dx, dz] of along(r, from, to, (i) => r.y[i], 2)) out.box(x + dz * 0.12, z - dx * 0.12, b + y0, b + y1, 0.05, 0.05, dx, dz, GALV, 0b001111);
}

/** noise panels between posts of steel, on the wall along a viaduct's edge; the topmost let the light through */
function screen(o: BridgeOut, { p, pts }: Part, far: boolean) {
  const r = line(pts), n = r.x.length - 2, H = p[0] / 10, lid = p[1] ? H - 1 : H, IN = 0.12, T = 0.05, out = o.solids;
  const s = (y0: number, y1: number) => (i: number): Section => [[-IN + T, r.y[i] + y0], [-IN + T, r.y[i] + y1], [-IN - T, r.y[i] + y1], [-IN - T, r.y[i] + y0]];
  sweep(out, r, 0, n, s(SCREEN_FOOT, lid), PANEL);
  if (p[1]) sweep(out, r, 0, n, s(lid, H), CLEAR);
  if (far) return;
  for (const [x, z, y, dx, dz] of along(r, 0, n, (i) => r.y[i], 2)) o.low.box(x + dz * IN, z - dx * IN, y + SCREEN_FOOT - 0.3, y + H + 0.02, 0.1, 0.17, dx, dz, GALV, 0b011111);
}

/** the drums before the nose of a ramp: they stand where the hatched wedge ends */
function nose(o: BridgeOut, { p, pts }: Part, street: StreetOut) {
  const a = (p[0] / 128) * Math.PI, s = Math.sin(a), c = Math.cos(a), x = pts[0] / 100, z = pts[1] / 100, y = pts[2] / 100, out = o.solids;
  for (const [u, v] of [[0, 0], [-0.55, 0.95], [0.55, 0.95]]) {
    const X = x - c * u + s * v, Z = z + s * u + c * v;
    out.tube(X, Z, y, y + 0.32, 0.45, 0.45, 12, YELLOW, false), out.tube(X, Z, y + 0.32, y + 0.56, 0.452, 0.452, 12, WHITE, false), out.tube(X, Z, y + 0.56, y + 0.9, 0.45, 0.45, 12, YELLOW), street.posts.push(X, Z, 0.45, 0.95);
  }
}

/** Draws a tile's parts. `kind`: the ground at a place of the tile; `put` tells the posts since the last call how high they stand */
export function addParts(o: BridgeOut, street: StreetOut, parts: readonly Part[], kind: (x: number, z: number) => number, seed: number, put: (y: number) => void) {
  for (const [i, part] of parts.entries()) {
    const { t, p, pts } = part, x = pts[0] / 100, z = pts[1] / 100;
    if (t === PART.pier) pier(o, part, kind(x, z) === KIND.island);
    else if (t === PART.beam) beam(o.solids, part, p[4] === 1 ? JACKET : CAST);
    else if (t === PART.girder) girder(o, part);
    else if (t === PART.barrier) barrier(o, part);
    else if (t === PART.screen) screen(o, part, false);
    else if (t === PART.nose) nose(o, part, street), put(pts[2] / 100);
    else if (t === PART.guide) guide(street, { t: PROP.guide, x, y: pts[2] / 100, z, a: (p[0] / 128) * Math.PI, p: p[1] }, p[2]), put(pts[2] / 100);
    else if (t === PART.lamp && !p[1]) addThing(street, { t: PROP.lamp, x, y: pts[2] / 100, z, a: (p[0] / 128) * Math.PI, p: 1 }, seed ^ (i * 6151), 0), put(pts[2] / 100);
  }
}

/** … seen from afar: what stands and lies there as plain bodies */
export function addPartsFar(out: Solids, parts: readonly Part[]) {
  for (const part of parts) {
    const { t, p, pts } = part;
    if (t === PART.pier) {
      const a = (p[0] / 128) * Math.PI;
      if (p[1]) out.box(pts[0] / 100, pts[1] / 100, pts[2] / 100, pts[5] / 100, p[2] / 10, p[3] / 10, -Math.cos(a), Math.sin(a), p[4] === 1 ? JACKET : CAST, 0b001111);
    } else if (t === PART.beam) {
      const [x0, z0, y0, x1, z1, y1] = pts.map((v) => v / 100), l = Math.hypot(x1 - x0, z1 - z0) || 1, y = Math.max(y0, y1);
      if (p[1] > 10) out.box((x0 + x1) / 2, (z0 + z1) / 2, y - (p[1] + p[2]) / 20, y, l, p[0] / 10, (x1 - x0) / l, (z1 - z0) / l, p[4] === 1 ? JACKET : CAST, 0b101111);
    } else if (t === PART.girder && !p[0]) {
      const r = line(pts);
      sweep(out, r, 0, r.x.length - 2, (i) => boxed(p[1] / 20, p[2] / 10).map(([u, v]): [number, number] => [u, r.y[i] - v]), GIRDER[p[3]] ?? GIRDER[0]);
    } else if (t === PART.screen) screen({ solids: out, low: out, stops: [] }, part, true);
  }
}
/** how a floor's edges are closed (EDGE), by its tile's parts */
export const edgeOf = (parts: readonly Part[], id: number): number => parts.find((q) => q.t === PART.edge && q.p[0] === id)?.p[1] ?? EDGE.wall;
