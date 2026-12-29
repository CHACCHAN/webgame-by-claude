// The railway on a tile's ground and bridges (DOM-free: the city's workers): sleepers and rails, the masts, beams and
// wires over them, platforms with their roofs, the fence along the line, the mouths of its tunnels. Where each stands:
// `tools/city/railway.ts`. A track's rails lie at the height its trains ride at (`traffic/rails.ts`), the ballast a
// hand below (`RAISE`), so that a road across it is level with them.
import { line } from './bridges';
import { FLOOR, KIND, PART, type Part } from './format';
import { floorAt, type Storey } from './floors';
import type { Mesh2 } from './ground';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { MARK, type Layer } from './paving';
import { rims, runs, sweep, type Rim } from './rims';
import { bar, type StreetOut } from './street';
import { SOFFIT, TSUNO_RAIL } from './tsunohazuPassage';

export interface RailwayOut {
  solids: Solids;
  low: Solids;
  /** x0, z0, x1, z1, y0, y1 per wall a vehicle can run into (`NearTile.stops`) */
  stops: number[];
  /** what throws light on the ground (`light.ts`) */
  glows: number[];
}

/** half a rail's head, and how high the rail stands over its sleepers (m) */
const HEAD = 0.0325, HIGH = 0.165;
/** … over a road it crosses: enough for the eye (m) */
const PROUD = 0.004;
const RUST = paint('#5a4030', STUFF.paint), SHINE = paint('#b3b1ac', STUFF.metal), STEEL = paint('#8f958f', STUFF.paint), POLE = paint('#a5a39a', STUFF.concrete), PORCELAIN = paint('#e4e2da', STUFF.paint);
const COPING = paint('#a9a69c', STUFF.concrete), KNOBS = paint('#b98f1c', STUFF.paint), DECK = paint('#5d5d5b', STUFF.concrete), FLANK = paint('#8d8a82', STUFF.concrete), ROOF = paint('#7f8a86', STUFF.metal), BELOW = paint('#c4c6c0', STUFF.paint), COLUMN = paint('#b9c4bd', STUFF.paint), TUBE = paint('#fff4e2', STUFF.tube);
const FACE = paint('#a29e93', STUFF.concrete), NIGHT = paint('#060607', STUFF.concrete), GALV = paint('#9ba1a3', STUFF.metal), NET: Paint = [GALV[0], GALV[1], GALV[2], STUFF.net];

/** half the distance between the middles of a track's rails (m), by its gauge (cm) */
const halfOf = (gauge: number) => (gauge < 120 ? 0.5335 : 0.686) + HEAD;
const BALLAST = 1 << KIND.ballast, OTHER = [KIND.road, KIND.pavement, KIND.island, KIND.tarred, KIND.tiled, KIND.lot, KIND.site, KIND.earth, KIND.dirt, KIND.gravel, KIND.green, KIND.wood].reduce<number>((m, k) => m | (1 << k), 0);

/** The sleepers in the ballast, and the rails as a line one sees from afar; before the layers are put together. */
export function beds(parts: readonly Part[], ground: Layer, floors: readonly Storey[]) {
  const deck = floors.find(f => f.floor.id === TSUNO_RAIL)?.layer;
  for (const { t, p, pts } of parts) {
    if (t !== PART.rails) continue;
    const way = pts.filter((_, i) => i % 3 !== 2), half = halfOf(p[0]), wide = p[0] < 120 ? 0 : 0.25, on: Layer[] = [];
    if (!p[1]) {
      on.push(ground);
      // The ordinary surface rails continue over the narrow opening.
      // Their sleepers are on the deck, clear of the tiled walk below.
      if (deck) on.push(deck);
    }
    else for (const f of floors) {
      if (f.floor.t !== FLOOR.rail || !f.layer) continue;
      for (let i = 0; i < pts.length; i += 3) {
        const y = floorAt(f.cells, pts[i] / 100, pts[i + 1] / 100);
        if (y === null || Math.abs(y - pts[i + 2] / 100) > 1) continue;
        on.push(f.layer);
        break;
      }
    }
    const rails = Math.round((half + 0.12) * 100);
    const other = deck ? OTHER & ~(1 << KIND.tiled) : OTHER;
    for (const layer of on) layer.strip(way, false, -130, 130, BALLAST, MARK.track, 0.5 + wide, 0.5), layer.strip(way, false, -rails, rails, other, MARK.track, wide, 0.5);
  }
}

function rails(low: Solids, { p, pts }: Part) {
  const r = line(pts), n = r.x.length - 2, half = halfOf(p[0]);
  for (const o of [half, -half]) {
    sweep(low, r, 0, n, (i) => [[o + HEAD, r.y[i] - HIGH], [o + HEAD, r.y[i] + PROUD]], RUST);
    sweep(low, r, 0, n, (i) => [[o + HEAD, r.y[i] + PROUD], [o - HEAD, r.y[i] + PROUD]], SHINE);
    sweep(low, r, 0, n, (i) => [[o - HEAD, r.y[i] + PROUD], [o - HEAD, r.y[i] - HIGH]], RUST);
  }
}

function mast(street: StreetOut, { p, pts }: Part, deck?: Storey) {
  const x = pts[0] / 100, z = pts[1] / 100, y = pts[2] / 100, H = p[1] / 10, out = street.tall, a = (p[0] / 128) * Math.PI, s = Math.sin(a), c = Math.cos(a);
  if (!p[2]) out.tube(x, z, y, y + H, 0.165, 0.12, 9, POLE);
  else {
    // four angles, laced on all sides
    const W = 0.21, at = (i: number, h: number): V3 => {
      const u = i === 0 || i === 3 ? -W : W, v = i < 2 ? -W : W;
      return [x + s * u + c * v, y + h, z + c * u - s * v];
    }, n = Math.max(3, Math.round(H / 0.95));
    for (let i = 0; i < 4; i++) {
      bar(out, at(i, 0), at(i, H), 0.034, 0.034, 4, STEEL);
      for (let k = 0; k < n; k++) bar(out, at(k % 2 ? i : (i + 1) % 4, (H * k) / n), at(k % 2 ? (i + 1) % 4 : i, (H * (k + 1)) / n), 0.016, 0.016, 3, STEEL);
    }
    // The heel at the seam would otherwise hang 12 cm through the
    // lining of 角筈ガード. Keep the top, axis and bearing on the deck.
    const bottom = deck && floorAt(deck.cells,x,z) !== null ? Math.max(y-.3,SOFFIT+.06) : y-.3;
    out.box(x, z, bottom, y + 0.35, 0.75, 0.75, s, c, FACE);
  }
  street.posts.push(x, z, p[2] ? 0.36 : 0.18, H);
}

/** the beam over the tracks and what the wires hang from */
function span(out: Solids, { p, pts }: Part) {
  const [ax, az, y, bx, bz] = pts.map((v) => v / 100), L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, at = (u: number, h: number): V3 => [ax + dx * u, y + h, az + dz * u];
  if (p[0] === 1) {
    const n = Math.max(4, Math.round(L / 0.85)), D = 0.62;
    for (const h of [0, D]) bar(out, at(0, h), at(L, h), 0.05, 0.05, 5, STEEL);
    for (let k = 0; k < n; k++) bar(out, at((L * k) / n, k % 2 ? D : 0), at((L * (k + 1)) / n, k % 2 ? 0 : D), 0.024, 0.024, 3, STEEL);
  } else if (p[0] === 2) {
    // the arm of a single mast, held from above and stiffened from below
    bar(out, at(0, 0), at(L, 0), 0.045, 0.038, 7, STEEL), bar(out, at(0, 0.45), at(L * 0.78, 0.03), 0.014, 0.014, 4, STEEL), bar(out, at(0, -0.8), at(L * 0.45, -0.03), 0.03, 0.03, 6, STEEL);
  } else {
    // (where there was room for a mast on one side only the pack's beam ends 1.3 m past the last wire: that one is held by its mast alone, a truss that tapers to its tip)
    const us = p.filter((_, i) => i % 3 === 1).map((v) => (v / 255) * L), a = Math.min(...us) < 1.45, b = L - Math.max(...us) < 1.45;
    if (a === b || L < 4) bar(out, at(-0.1, 0), at(L + 0.1, 0), 0.1, 0.1, 8, STEEL);
    else {
      const n = Math.max(3, Math.round(L / 1.15)), on = (t: number, h: number) => at(a ? L * (1 - t) : L * t, h), deep = (t: number) => -1 + 0.88 * t;
      bar(out, on(0, 0), on(1, 0), 0.055, 0.05, 6, STEEL), bar(out, on(0, deep(0)), on(1, deep(1)), 0.05, 0.045, 6, STEEL);
      for (let k = 0; k < n; k++) bar(out, on(k / n, deep(k / n)), on((k + 1) / n, 0), 0.026, 0.026, 4, STEEL), bar(out, on((k + 1) / n, 0), on((k + 1) / n, deep((k + 1) / n)), 0.022, 0.022, 4, STEEL);
      bar(out, on(0, 0.42), on(0.62, 0.02), 0.013, 0.013, 4, STEEL);
    }
  }
  for (let i = 1; i + 2 < p.length; i += 3) {
    const u = (p[i] / 255) * L, low = -p[i + 1] / 20, over = p[i + 2] / 100, e = u > L / 2 ? -1 : 1;
    if (over) {
      // the messenger wire under its insulator; beside it a tube whose arm keeps the contact wire in its place
      const v = u + 0.85 * e;
      bar(out, at(u, 0), at(u, low + over + 0.28), 0.02, 0.02, 5, STEEL), out.tube(at(u, 0)[0], at(u, 0)[2], y + low + over + 0.02, y + low + over + 0.28, 0.06, 0.045, 7, PORCELAIN);
      bar(out, at(v, 0), at(v, low + 0.32), 0.026, 0.026, 6, STEEL), bar(out, at(v, low + 0.36), at(u, low + 0.03), 0.014, 0.012, 5, STEEL);
    } else bar(out, at(u, 0), at(u, low + 0.03), 0.014, 0.014, 5, STEEL);
  }
}

function wire(street: StreetOut, { p, pts }: Part) {
  const n = pts.length / 3, at = (i: number, up = 0): V3 => [pts[3 * i] / 100, pts[3 * i + 2] / 100 + up, pts[3 * i + 1] / 100];
  street.wires.line(Array.from({ length: n }, (_, i) => at(i)), 0.012);
  if (!p[0]) return;
  street.wires.line(Array.from({ length: n }, (_, i) => at(i, p[1 + i] / 100)), 0.013);
  for (let i = 0; i + 1 < n; i++) if (p[1 + i] > 6) street.wires.line([at(i), at(i, p[1 + i] / 100)], 0.005);
}

/** how high a platform's roof hangs over it at the edges and in the middle (m), and where it begins and ends (of its length) */
const EAVES = 3.95, VALLEY = 3.55, FROM = 0.06;
/** the light of 16 m of a platform's lamps to either side */
const LIT = 36;
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
function platform(o: RailwayOut, { p, pts }: Part, far: boolean) {
  const n = pts.length / 6, L = p[3], s = (i: number) => p[4 + i], out = o.solids, l = (i: number): V3 => [pts[6 * i] / 100, pts[6 * i + 2] / 100, pts[6 * i + 1] / 100], r = (i: number): V3 => [pts[6 * i + 3] / 100, pts[6 * i + 5] / 100, pts[6 * i + 4] / 100], tall = 1.5;
  /** a place `u` m from the left edge (from the right one: negative) of the row i */
  const at = (i: number, u: number): V3 => {
    const a = l(i), b = r(i), W = Math.hypot(b[0] - a[0], b[2] - a[2]);
    return mix(a, b, u < 0 || Object.is(u, -0) ? 1 + u / W : u / W);
  };
  const width = Math.min(...Array.from({ length: n }, (_, i) => Math.hypot(r(i)[0] - l(i)[0], r(i)[2] - l(i)[2]))), strips: [number, number, Paint][] = [];
  if (far || width < 2.4) strips.push([0, -0, COPING]);
  else {
    // the kerb stones at the edge, the yellow knobs 80 cm from it, asphalt between
    let a = 0, b = -0;
    if (p[0]) strips.push([0, 0.8, COPING], [0.8, 1.1, KNOBS]), (a = 1.1);
    if (p[1]) strips.push([-0.8, -0, COPING], [-1.1, -0.8, KNOBS]), (b = -1.1);
    strips.push([a, b, DECK]);
  }
  for (let i = 0; i + 1 < n; i++) {
    for (const [a, b, c] of strips) out.quad(at(i, b), at(i + 1, b), at(i + 1, a), at(i, a), c);
    out.quad(up(r(i), -tall), up(r(i + 1), -tall), r(i + 1), r(i), FLANK), out.quad(up(l(i + 1), -tall), up(l(i), -tall), l(i), l(i + 1), FLANK);
    for (const [a, b] of [[r(i), r(i + 1)], [l(i), l(i + 1)]]) o.stops.push(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - tall, Math.max(a[1], b[1]) + 0.6);
  }
  for (const end of [0, 1]) {
    const i = end ? n - 1 : 0;
    if (s(i) !== (end ? L : 0)) continue;
    const [a, b] = end ? [r(i), l(i)] : [l(i), r(i)];
    out.quad(up(a, -tall), up(b, -tall), b, a, FLANK), o.stops.push(a[0], a[2], b[0], b[2], a[1] - tall, a[1] + 0.6);
  }
  if (!p[2]) return;
  // ---- the roof: two wings that drain to the middle, on a row of columns (two under a broad one)
  const from = Math.max(s(0), L * FROM), to = Math.min(s(n - 1), L * (1 - FROM));
  if (to - from < 5) return;
  const row = (v: number): [V3, V3] => {
    let i = 0;
    while (i + 2 < n && s(i + 1) < v) i++;
    const t = (v - s(i)) / (s(i + 1) - s(i) || 1);
    return [mix(l(i), l(i + 1), t), mix(r(i), r(i + 1), t)];
  }, marks = [from, ...Array.from({ length: n }, (_, i) => s(i)).filter((v) => v > from + 1 && v < to - 1), to], T = 0.14;
  const line = marks.map((v) => {
    const [a, b] = row(v);
    return [up(a, EAVES), up(mix(a, b, 0.5), VALLEY), up(b, EAVES)];
  });
  for (let k = 0; k + 1 < line.length; k++) {
    const [a, m, b] = line[k], [a1, m1, b1] = line[k + 1];
    out.quad(up(m, T), up(m1, T), up(a1, T), up(a, T), ROOF), out.quad(up(b, T), up(b1, T), up(m1, T), up(m, T), ROOF);
    out.quad(a, a1, m1, m, BELOW), out.quad(m, m1, b1, b, BELOW);
    out.quad(b, b1, up(b1, T), up(b, T), BELOW), out.quad(a1, a, up(a, T), up(a1, T), BELOW);
  }
  for (const [q, flip] of [[line[0], false], [line[line.length - 1], true]] as const) {
    const [a, m, b] = flip ? [q[2], q[1], q[0]] : q;
    if ((flip ? to : from) !== (flip ? L * (1 - FROM) : L * FROM)) continue;
    out.quad(a, m, up(m, T), up(a, T), BELOW), out.quad(m, b, up(b, T), up(m, T), BELOW);
  }
  if (far) return;
  const spots = width >= 9 ? [0.3, 0.7] : [0.5];
  for (let v = Math.ceil(from / 80) * 80; v <= to; v += 80) {
    const [a, b] = row(v), dx = b[0] - a[0], dz = b[2] - a[2], W = Math.hypot(dx, dz) || 1;
    for (const t of spots) {
      const q = mix(a, b, t), h = VALLEY + (EAVES - VALLEY) * Math.abs(t - 0.5) * 2;
      out.box(q[0], q[2], q[1], q[1] + h + 0.02, 0.24, 0.24, dx / W, dz / W, COLUMN, 0b001111);
    }
    // (the beam under the wings, and the tubes: two rows of them)
    const e = up(mix(a, b, 0.04), EAVES - 0.1), m = up(mix(a, b, 0.5), VALLEY - 0.1), f = up(mix(a, b, 0.96), EAVES - 0.1);
    bar(o.low, e, m, 0.07, 0.09, 4, COLUMN), bar(o.low, m, f, 0.09, 0.07, 4, COLUMN);
  }
  // (their light on the platform and the tracks beside it)
  for (let v = from + 80; v <= to; v += 160) {
    const [a, b] = row(v), m = mix(a, b, 0.5), dx = b[0] - a[0], dz = b[2] - a[2], W = Math.hypot(dx, dz) || 1;
    for (const e of [-1, 1]) o.glows.push(m[0], m[2], (e * dx) / W, (e * dz) / W, 8, VALLEY, LIT * 0.94, LIT * 0.98, LIT, m[1] + VALLEY, 0.15, LIT * 0.2, LIT * 0.205, LIT * 0.21, 2);
  }
  for (let v = from + 12; v + 13 <= to; v += 36) for (const t of [0.24, 0.76]) {
    const [a, b] = row(v), [a1, b1] = row(v + 12), h = VALLEY + (EAVES - VALLEY) * Math.abs(t - 0.5) * 2 - 0.13, q = up(mix(a, b, t), h), q1 = up(mix(a1, b1, t), h), dx = b[0] - a[0], dz = b[2] - a[2], W = Math.hypot(dx, dz) || 1, k = 0.08, off = (c: V3, u: number): V3 => [c[0] + (dx / W) * u, c[1], c[2] + (dz / W) * u];
    out.quad(off(q, -k), off(q1, -k), off(q1, k), off(q, k), TUBE);
    for (const u of [-k, k]) {
      const [c, d] = u > 0 ? [off(q, u), off(q1, u)] : [off(q1, u), off(q, u)];
      out.quad(c, d, up(d, 0.1), up(c, 0.1), TUBE);
    }
  }
}

/** the front of a tunnel the tracks go into: its wall with the dark openings, and the wings that hold the bank beside it */
function burrow(o: RailwayOut, { p, pts }: Part) {
  const a = (p[0] / 128) * Math.PI, dx = Math.sin(a), dz = Math.cos(a), x = pts[0] / 100, z = pts[1] / 100, y = pts[2] / 100, out = o.solids, H = 5.7, HEADS = 1.25, PIER = 1.1, DEEP = 0.9, open: [number, number, number][] = [];
  for (let i = 1; i + 2 < p.length; i += 3) open.push([p[i] / 10, p[i + 1] / 10, y + p[i + 2] / 100]);
  const at = (u: number, v: number, h: number): V3 => [x - dz * u + dx * v, h, z + dx * u + dz * v], n = open.length, top = Math.max(...open.map((e) => e[2])) + H + HEADS;
  const box = (u0: number, u1: number, y0: number, y1: number, faces: number) => {
    const m = at((u0 + u1) / 2, DEEP / 2, 0);
    out.box(m[0], m[2], y0, y1, u1 - u0, DEEP, -dz, dx, FACE, faces);
  };
  open.forEach(([u0, u1, b], i) => {
    const l = i ? (open[i - 1][1] + u0) / 2 : u0 - PIER, r = i + 1 < n ? (u1 + open[i + 1][0]) / 2 : u1 + PIER;
    box(l, u0, b - 0.6, top, 0b011111), box(u1, r, b - 0.6, top, 0b011111), box(u0, u1, b + H, top, 0b110100);
    out.quad(at(u0, DEEP - 0.05, b - 0.4), at(u1, DEEP - 0.05, b - 0.4), at(u1, DEEP - 0.05, b + H), at(u0, DEEP - 0.05, b + H), NIGHT);
    const [c, d] = [at(u0, 0.4, 0), at(u1, 0.4, 0)];
    o.stops.push(c[0], c[2], d[0], d[2], b - 0.4, b + H);
  });
  // (the coping, and the wings: they come down as the bank does)
  const l = open[0][0] - PIER, r = open[n - 1][1] + PIER, m = at((l + r) / 2, 0.35, 0);
  out.box(m[0], m[2], top, top + 0.3, r - l + 0.4, 1.3, -dz, dx, POLE, 0b111111);
  for (const [u0, u1, h0, h1] of [[l - 6, l, 1.2, 6.4], [r, r + 6, 6.4, 1.2]]) {
    const b = open[u0 < l ? 0 : n - 1][2];
    out.quad(at(u0, 0.12, b - 1), at(u1, 0.12, b - 1), at(u1, 0.12, b + h1), at(u0, 0.12, b + h0), FACE);
    const e = at(u0, 0.12, 0), f = at(u1, 0.12, 0);
    o.stops.push(e[0], e[2], f[0], f[2], b - 1, b + 3);
  }
}

/** how near a fence comes to the middle of a track, and how high it is (m) */
const CLEAR = 2.3, FENCE = 1.45;
/** The fence along the line, where its ballast ends at a street or a yard: posts, a rail and a net. */
function fences(o: RailwayOut, m: Mesh2, parts: readonly Part[], deck?: Storey) {
  const ways: number[] = [], stands: Part[] = parts.filter((q) => q.t === PART.platform);
  for (const { t, p, pts } of parts) if (t === PART.rails && !p[1]) for (let i = 0; i + 5 < pts.length; i += 3) ways.push(pts[i] / 100, pts[i + 1] / 100, pts[i + 3] / 100, pts[i + 4] / 100);
  if (!ways.length) return;
  const off = (x: number, z: number) => {
    let best = Infinity;
    for (let i = 0; i < ways.length; i += 4) {
      const dx = ways[i + 2] - ways[i], dz = ways[i + 3] - ways[i + 1], t = Math.min(1, Math.max(0, ((x - ways[i]) * dx + (z - ways[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(ways[i] + dx * t - x, ways[i + 1] + dz * t - z));
    }
    return best;
  };
  const under = (x: number, z: number) => stands.some(({ pts }) => {
    for (let i = 0; i + 11 < pts.length; i += 6) {
      const q = [pts[i], pts[i + 1], pts[i + 3], pts[i + 4], pts[i + 9], pts[i + 10], pts[i + 6], pts[i + 7]].map((v) => v / 100);
      let inside = true;
      for (let k = 0; k < 4 && inside; k++) {
        const ax = q[2 * k], az = q[2 * k + 1], b = (k + 1) % 4, ex = q[2 * b] - ax, ez = q[2 * b + 1] - az, L = Math.hypot(ex, ez) || 1;
        inside = ((z - az) * ex - (x - ax) * ez) / L > -0.4;
      }
      if (inside) return true;
    }
    return false;
  });
  const none = new Set<number>([KIND.ballast, KIND.void, KIND.air, KIND.water, KIND.wall]);
  for (const r of rims(m, (k) => k === KIND.ballast, (k) => !none.has(k))) {
    const n = r.x.length;
    for (const { what, from, to } of runs(r, (i) => {
      const j = (i + 1) % n, x = (r.x[i] + r.x[j]) / 2, z = (r.z[i] + r.z[j]) / 2;
      if (deck && floorAt(deck.cells, x, z) !== null) return false;
      return off(x, z) > CLEAR && !under(x, z);
    })) {
      if (!what) continue;
      let L = 0;
      for (let e = from; e <= to; e++) L += Math.hypot(r.x[(e + 1) % n] - r.x[e % n], r.z[(e + 1) % n] - r.z[e % n]);
      if (L < 1.5) continue;
      fence(o, r, from, to);
    }
  }
}
function fence(o: RailwayOut, r: Rim, from: number, to: number) {
  const n = r.x.length, IN = 0.14, at = (i: number, h: number): V3 => [r.x[i % n] - r.nx[i % n] * IN, r.y[i % n] + h, r.z[i % n] - r.nz[i % n] * IN], out = o.low;
  let run = 0.1;
  for (let i = from; i <= to; i++) {
    const a = at(i, 0), b = at(i + 1, 0), L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (L < 0.02) continue;
    out.quad(up(a, -0.1), up(b, -0.1), up(b, FENCE), up(a, FENCE), NET), out.quad(up(b, -0.1), up(a, -0.1), up(a, FENCE), up(b, FENCE), NET);
    bar(out, up(a, FENCE), up(b, FENCE), 0.024, 0.024, 4, GALV);
    for (; run < L; run += 2.4) {
      const q = mix(a, b, run / L);
      out.box(q[0], q[2], q[1] - 0.2, q[1] + FENCE + 0.02, 0.055, 0.055, (b[0] - a[0]) / L, (b[2] - a[2]) / L, GALV, 0b001111);
    }
    run -= L;
    o.stops.push(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 0.4, Math.max(a[1], b[1]) + FENCE);
  }
}

/** Builds a tile's railway. `m`: the ground; `put` tells the posts since the last call how high they stand. */
export function addRailway(o: RailwayOut, street: StreetOut, parts: readonly Part[], m: Mesh2, put: (y: number) => void, floors?: readonly Storey[]) {
  const deck = floors?.find(f => f.floor.id === TSUNO_RAIL);
  for (const part of parts) {
    if (part.t === PART.rails) rails(o.low, part);
    else if (part.t === PART.mast) mast(street, part, deck), put(part.pts[2] / 100);
    else if (part.t === PART.span) span(street.tall, part);
    else if (part.t === PART.wire) wire(street, part);
    else if (part.t === PART.platform) platform(o, part, false);
    else if (part.t === PART.burrow) burrow(o, part);
  }
  fences(o, m, parts, deck);
}
/** … as one sees it from afar: the platforms, and the tunnels' fronts */
export function addRailwayFar(solids: Solids, parts: readonly Part[]) {
  const o: RailwayOut = { solids, low: solids, stops: [], glows: [] };
  for (const part of parts) if (part.t === PART.platform) platform(o, part, true);
  else if (part.t === PART.burrow) burrow(o, part);
}
