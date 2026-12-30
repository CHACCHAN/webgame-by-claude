// What is laid or painted on the ground of a tile: kerb stones, gutters, tactile paving, covers, the lines and signs on
// the road. Each is cut out of the ground's own triangles, so it lies exactly on them whatever the slope, and carries
// its own coordinates; the ground's material draws it (`ground.material.ts`): the pieces are part of the same mesh.
// (DOM-free: the city's workers.)
import { GLYPH_SIZE, KIND, LEVEL, TILE, type Border, type Glyph, type Tile } from './format';
import { tilt, type Mesh2 } from './ground';
import { Dice } from './mesh';

/** what a piece shows (the ground material's list) */
export const MARK = {
  none: 0, white: 1, yellow: 2, glyph: 3, kerb: 4, gutter: 5, guide: 6, warn: 7, cover: 8, patch: 9, stripe: 10, tar: 11, pit: 12,
  /** an expansion joint across a deck: a steel comb between two bands of concrete */
  joint: 13,
  /** a track, u across from its middle, v along: sleepers and rails in the ballast (shade ≥ 0.5), or the rails alone with their grooves in a road; + 0.25: the trams' wider gauge (`railway.ts`) */
  track: 14,
  /** a coloured piece of the carriageway (`laneColours.ts` on photographed floors, `southPaving.ts` also on plain floors) */
  colour: 15,
  /** a crossing, all of its stripes in one piece (stripes thinner than a row of the picture would join into bands that swim): u across them from its middle; `shade`: over 0.5, a gap in the middle */
  zebra: 16,
  /** the row of narrow kerb blocks that lies flush where one paving ends and another begins (`bands.ts`) */
  band: 17,
  /** a stretch of the carriageway laid in one go (`roadJobs.ts`): u across from the street's line, v along it; `shade`: how old it is */
  job: 18,
} as const;
/** The atlas uses 32 of the 64 glyph values. A deck uses the high
 * half so the space between strokes gets the same asphalt as the
 * bare deck. A tunnel already carries its own daylight flag. */
export const GLYPH_CELLS = 8 * 4;
export const glyphShade = (id: number, level: number) => (id / GLYPH_CELLS + (level === LEVEL.deck ? 1 : 0)) / 2;
/** what a tree's pit shows (its `shade`): bare soil, or an iron grate with a round opening in its middle (`planting.ts`) */
export const PIT_SOIL = 0.25, PIT_GRATE = 0.75;
/** what a coloured piece of the carriageway shows (its `shade`) */
export const LANE_BLUE = 0.125, LANE_RED = 0.25, LANE_ARROW = 0.75;
/** Linear colours of the aggregate in the two kinds of resin. */
export const RESIN = { red: [0.235,0.062,0.04], blue: [0.032,0.185,0.421] } as const;
/** how a kerb is painted yellow (the `shade` of its top and of its face): a metre on, a metre off; all along */
export const KERB_DASHED = 0.5, KERB_SOLID = 0.7;

const CELL = 400, ACROSS = Math.ceil((TILE * 100) / CELL);

/** Lays convex pieces on a tile's triangles. Everything in cm from the tile's corner. */
export class Layer {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  /** kind of ground, mark, shade (0 … 1: a number of the piece's own), 0 */
  readonly area: number[] = [];
  /** the piece's coordinates (m) */
  readonly at: number[] = [];
  readonly index: number[] = [];
  private readonly cells: (number[] | undefined)[] = new Array(ACROSS * ACROSS);

  constructor(private readonly m: Mesh2, private readonly normal: (x: number, z: number) => [number, number, number]) {
    for (let t = 0; t < m.kind.length; t++) {
      const k = m.kind[t];
      if (k === KIND.void || k === KIND.air || k === KIND.water) continue;
      const a = m.tri[3 * t], b = m.tri[3 * t + 1], c = m.tri[3 * t + 2];
      const x0 = Math.floor(Math.min(m.x[a], m.x[b], m.x[c]) / CELL), x1 = Math.floor(Math.max(m.x[a], m.x[b], m.x[c]) / CELL);
      const z0 = Math.floor(Math.min(m.z[a], m.z[b], m.z[c]) / CELL), z1 = Math.floor(Math.max(m.z[a], m.z[b], m.z[c]) / CELL);
      for (let j = Math.max(0, z0); j <= Math.min(ACROSS - 1, z1); j++) for (let i = Math.max(0, x0); i <= Math.min(ACROSS - 1, x1); i++) (this.cells[j * ACROSS + i] ??= []).push(t);
    }
  }

  private seen = new Int32Array(0);
  private turn = 0;
  /**
   * A convex piece `P` (x, z), with coordinates `uv` = o + A · (x, z): [u0, ux, uz, v0, vx, vz], on the ground of the
   * `kinds` (bits). `lift` (cm) keeps it over what it lies on. `as`: the kind of ground it shows, where that is not what it lies on.
   */
  lay(P: number[], uv: ArrayLike<number>, kinds: number, mark: number, shade: number, lift = 0.4, as?: number) {
    const m = this.m;
    if (this.seen.length < m.kind.length) this.seen = new Int32Array(m.kind.length);
    const turn = ++this.turn;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < P.length; i += 2) (x0 = Math.min(x0, P[i])), (x1 = Math.max(x1, P[i])), (z0 = Math.min(z0, P[i + 1])), (z1 = Math.max(z1, P[i + 1]));
    const i0 = Math.max(0, Math.floor(x0 / CELL)), i1 = Math.min(ACROSS - 1, Math.floor(x1 / CELL)), j0 = Math.max(0, Math.floor(z0 / CELL)), j1 = Math.min(ACROSS - 1, Math.floor(z1 / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const t of this.cells[j * ACROSS + i] ?? []) {
      if (this.seen[t] === turn) continue;
      this.seen[t] = turn;
      const k = m.kind[t];
      if (!((kinds >> k) & 1)) continue;
      const a = m.tri[3 * t], b = m.tri[3 * t + 1], c = m.tri[3 * t + 2];
      const ax = m.x[a], az = m.z[a], bx = m.x[b], bz = m.z[b], cx = m.x[c], cz = m.z[c];
      if (Math.max(ax, bx, cx) <= x0 || Math.min(ax, bx, cx) >= x1 || Math.max(az, bz, cz) <= z0 || Math.min(az, bz, cz) >= z1) continue;
      const D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (Math.abs(D) < 1) continue;
      let poly = P;
      const s = D > 0 ? 1 : -1;
      // (most of what a slanting strip's box holds lies beside the strip)
      if (beyond(P, ax, az, bx, bz, s) || beyond(P, bx, bz, cx, cz, s) || beyond(P, cx, cz, ax, az, s)) continue;
      poly = cut(poly, ax, az, bx, bz, s);
      if (poly.length) poly = cut(poly, bx, bz, cx, cz, s);
      if (poly.length) poly = cut(poly, cx, cz, ax, az, s);
      if (poly.length < 6) continue;
      const ya = m.y[a] + m.raise(a, k), yb = m.y[b] + m.raise(b, k), yc = m.y[c] + m.raise(c, k), o = this.pos.length / 3, n = poly.length / 2;
      // (splinters the cut leaves are not worth a triangle)
      let area = 0;
      for (let q = 0; q < n; q++) {
        const r = (q + 1) % n;
        area += poly[2 * q] * poly[2 * r + 1] - poly[2 * r] * poly[2 * q + 1];
      }
      if (Math.abs(area) < 4) continue;
      // (beside a step the land's slope is not this triangle's)
      let own: [number, number, number] | null = null;
      if (m.own[a] | m.own[b] | m.own[c]) {
        const v = tilt(m, t), l = Math.hypot(v[0], v[1], v[2]) || 1;
        own = [v[0] / l, v[1] / l, v[2] / l];
      }
      for (let q = 0; q < n; q++) {
        const x = poly[2 * q], z = poly[2 * q + 1], u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D;
        this.pos.push(x / 100, (ya + (yb - ya) * u + (yc - ya) * v + lift) / 100, z / 100);
        const w = own ?? this.normal(x, z);
        this.nor.push(w[0], w[1], w[2]);
        this.area.push(as ?? k, mark, shade, 0);
        this.at.push(uv[0] + uv[1] * x + uv[2] * z, uv[3] + uv[4] * x + uv[5] * z);
      }
      for (let q = 1; q + 1 < n; q++) {
        if (area > 0) this.index.push(o, o + q + 1, o + q);
        else this.index.push(o, o + q, o + q + 1);
      }
    }
  }

  /** a convex piece `P` on the ground as triangles of its own (m), `lift` cm over it: for what lies there and is no part of the ground's picture */
  drape(P: number[], lift: number): { pos: number[]; nor: number[]; index: number[] } {
    const n = this.pos.length / 3, i = this.index.length;
    this.lay(P, [0, 0, 0, 0, 0, 0], ~0, 0, 0, lift);
    (this.area.length = 4 * n), (this.at.length = 2 * n);
    return { pos: this.pos.splice(3 * n), nor: this.nor.splice(3 * n), index: this.index.splice(i).map((v) => v - n) };
  }

  /** a strip along a line, from `a` to `b` cm to its left; u (m) across from the line, v (m) along. `shade`: one, or by the place, a stretch at a time. `ends`: it may go on past an end that lies on the tile's edge */
  strip(pts: number[], closed: boolean, a: number, b: number, kinds: number, mark: number, shade: number | ((x: number, z: number) => number), lift?: number, v0 = 0, ends = true) {
    const n = pts.length / 2, m = closed ? n : n - 1;
    let v = v0;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n, ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[2 * j], bz = pts[2 * j + 1], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.5) continue;
      // (left of the way: up the map when it runs east)
      const tx = (bx - ax) / L, tz = (bz - az) / L, nx = tz, nz = -tx;
      // mitred at the joints
      const p = i > 0 || closed ? miter(pts, n, i, closed) : [nx, nz], q = j < n - 1 || closed ? miter(pts, n, j, closed) : [nx, nz];
      // (a way cut off at the tile's edge goes on beyond it: a strip ends square, and one of its corners would stay open)
      const wide = Math.max(Math.abs(a), Math.abs(b)), e = ends && !closed && i === 0 ? over(ax, az, tx, tz, wide) : 0, f = ends && !closed && j === n - 1 ? over(bx, bz, tx, tz, wide) : 0;
      const sx = ax - tx * e, sz = az - tz * e, ex = bx + tx * f, ez = bz + tz * f;
      this.lay([sx + p[0] * a, sz + p[1] * a, ex + q[0] * a, ez + q[1] * a, ex + q[0] * b, ez + q[1] * b, sx + p[0] * b, sz + p[1] * b],
        [(-(ax * nx + az * nz)) / 100, nx / 100, nz / 100, v - (ax * tx + az * tz) / 100, tx / 100, tz / 100], kinds, mark, typeof shade === 'number' ? shade : shade((ax + bx) / 2, (az + bz) / 2), lift);
      v += L / 100;
    }
    return v;
  }

  /**
   * a rectangle: its middle (cm), heading (rad: 0 = +z, a quarter turn = +x), width across and length along (cm).
   * Coordinates in m from the middle (u to the right, v ahead), or 0 … 1 over it with `whole`.
   */
  rect(x: number, z: number, a: number, w: number, l: number, kinds: number, mark: number, shade: number, lift?: number, whole = false) {
    const fx = Math.sin(a), fz = Math.cos(a), rx = -fz, rz = fx, su = whole ? 1 / w : 0.01, sv = whole ? 1 / l : 0.01, o = whole ? 0.5 : 0;
    const c = (s: number, t: number) => [x + (rx * w * s + fx * l * t) / 2, z + (rz * w * s + fz * l * t) / 2];
    this.lay([...c(-1, -1), ...c(1, -1), ...c(1, 1), ...c(-1, 1)], [o - (x * rx + z * rz) * su, rx * su, rz * su, o - (x * fx + z * fz) * sv, fx * sv, fz * sv], kinds, mark, shade, lift);
  }
}

const SIDE = TILE * 100;
/** how far a strip `wide` cm to a side has to go on past the end (x, z) of its way (tx, tz) for the tile's edge to cut it off: 0 where the way ends inside */
const over = (x: number, z: number, tx: number, tz: number, wide: number) => {
  const across = Math.max(x <= 2 || x >= SIDE - 2 ? Math.abs(tx) : 0, z <= 2 || z >= SIDE - 2 ? Math.abs(tz) : 0);
  return across ? Math.min(800, wide / Math.max(0.05, across)) : 0;
};
/** whether a strip `w` cm wide along `line` lies whole on the tile (what is over its edge is cut off, and the neighbour knows nothing of it) */
const whole = (line: number[], w: number) => {
  for (let i = 0; i < line.length; i += 2) {
    const j = i ? i - 2 : 2, dx = line[i] - line[j], dz = line[i + 1] - line[j + 1], k = w / 2 / (Math.hypot(dx, dz) || 1);
    if (Math.min(line[i], line[i + 1], SIDE - line[i], SIDE - line[i + 1]) < k * Math.max(Math.abs(dx), Math.abs(dz)) + 5) return false;
  }
  return true;
};

const miter = (pts: number[], n: number, i: number, closed: boolean): [number, number] => {
  const a = closed ? (i + n - 1) % n : i - 1, c = closed ? (i + 1) % n : i + 1;
  const ux = pts[2 * i] - pts[2 * a], uz = pts[2 * i + 1] - pts[2 * a + 1], vx = pts[2 * c] - pts[2 * i], vz = pts[2 * c + 1] - pts[2 * i + 1];
  const l = Math.hypot(ux, uz) || 1, k = Math.hypot(vx, vz) || 1, nx = uz / l + vz / k, nz = -(ux / l + vx / k), q = Math.hypot(nx, nz);
  if (q < 0.2) return [uz / l, -ux / l];
  // (a sharp corner's mitre is held at 1.6 times the strip)
  const s = Math.min(1.6, 2 / q);
  return [(nx / q) * s, (nz / q) * s];
};

/** whether all of it lies on the other side of the line a → b than side `s` */
function beyond(P: number[], ax: number, az: number, bx: number, bz: number, s: number): boolean {
  const ex = s * (bx - ax), ez = s * (bz - az);
  for (let i = 0; i < P.length; i += 2) if (ex * (P[i + 1] - az) - ez * (P[i] - ax) >= 0) return false;
  return true;
}
/** what of a convex polygon lies on side `s` of the line a → b */
function cut(P: number[], ax: number, az: number, bx: number, bz: number, s: number): number[] {
  const out: number[] = [], n = P.length / 2;
  const d = (x: number, z: number) => s * ((bx - ax) * (z - az) - (bz - az) * (x - ax));
  let px = P[2 * n - 2], pz = P[2 * n - 1], pd = d(px, pz);
  for (let i = 0; i < n; i++) {
    const x = P[2 * i], z = P[2 * i + 1], e = d(x, z);
    if (e >= 0 !== pd >= 0) {
      const t = pd / (pd - e);
      out.push(px + (x - px) * t, pz + (z - pz) * t);
    }
    if (e >= 0) out.push(x, z);
    (px = x), (pz = z), (pd = e);
  }
  return out;
}

const bit = (...k: number[]) => k.reduce((s, v) => s | (1 << v), 0);
const ROAD = bit(KIND.road), WALK = bit(KIND.pavement), EDGE = bit(KIND.pavement, KIND.island, KIND.lot, KIND.tarred, KIND.tiled, KIND.earth, KIND.green, KIND.wood, KIND.dirt, KIND.gravel, KIND.site);

/** kerb stones and gutters, from the borders between road and what lies beside it; `paint`: what is painted on a kerb at a place (cm) */
export function kerbs(l: Layer, borders: Border[], seed: number, paint?: (x: number, z: number) => number) {
  const d = new Dice(seed);
  /** where the strips laid so far end (cm), and in which layer they lie: two that meet at a corner cover one another there */
  const ends: number[][] = [];
  for (const b of borders) {
    const roadLeft = b.left === KIND.road, roadRight = b.right === KIND.road;
    if (roadLeft === roadRight) continue;
    const other = roadLeft ? b.right : b.left, pave = other === KIND.pavement, island = other === KIND.island;
    if (other === KIND.void || other === KIND.air || other === KIND.water || other === KIND.ballast) continue;
    // (the strips are laid to the left of the way: towards the road when it lies there)
    const to = roadLeft ? 1 : -1;
    const own = b.closed ? [] : [b.pts.slice(0, 2), b.pts.slice(-2)], met = ends.filter((e) => own.some((p) => Math.hypot(p[0] - e[0], p[1] - e[1]) < 50));
    let up = 0.35;
    while (up < 0.38 && met.some((e) => Math.abs(e[2] - up) < 0.005)) up += 0.01;
    for (const p of own) ends.push([p[0], p[1], up]);
    const strip = (a: number, c: number, kinds: number, mark: number, shade: Parameters<Layer['strip']>[6] = d.next()) => l.strip(b.pts, b.closed, to * Math.min(a, c), to * Math.max(a, c), kinds, mark, shade, up);
    if (pave || island) {
      strip(0, -18, EDGE, MARK.kerb, paint ?? 0);
      strip(0, pave ? 45 : 30, ROAD, MARK.gutter);
    } else strip(0, 40, ROAD, MARK.gutter);
  }
}

/**
 * The yellow blocks that lead the blind: a row along the middle of every pavement wide enough for it, 1.5 m from the
 * kerb, and two rows of knobs before each crossing. `kindAt`: the ground at a place (cm).
 */
export function tactile(l: Layer, t: Pick<Tile, 'borders' | 'bars'>, kindAt: (x: number, z: number) => number, level: number = LEVEL.ground) {
  for (const b of t.borders) {
    if ((b.left === KIND.road) === (b.right === KIND.road) || (b.left !== KIND.pavement && b.right !== KIND.pavement)) continue;
    // (which side of the way the pavement lies on: the left is (tz, −tx))
    const s = b.left === KIND.pavement ? 1 : -1, n = b.pts.length / 2;
    let v = 0;
    for (let i = 0; i + 1 < n + (b.closed ? 1 : 0); i++) {
      const j = (i + 1) % n, ax = b.pts[2 * i], az = b.pts[2 * i + 1], ex = b.pts[2 * j] - ax, ez = b.pts[2 * j + 1] - az, L = Math.hypot(ex, ez);
      if (L < 60) continue;
      const tx = ex / L, tz = ez / L, nx = tz * s, nz = -tx * s, parts = Math.ceil(L / 400);
      for (let k = 0; k < parts; k++) {
        const u0 = (L * k) / parts, u1 = (L * (k + 1)) / parts, m = (u0 + u1) / 2, x = ax + tx * m, z = az + tz * m;
        const at = (d: number) => kindAt(x + nx * d, z + nz * d) === KIND.pavement;
        if (!at(60) || !at(150) || !at(260)) continue;
        const p = (u: number, d: number) => [ax + tx * u + nx * d, az + tz * u + nz * d];
        l.lay([...p(u0, 135), ...p(u1, 135), ...p(u1, 165), ...p(u0, 165)], [(-(ax * nx + az * nz) - 150) / 100, nx / 100, nz / 100, (v * 100 - (ax * tx + az * tz)) / 100, tx / 100, tz / 100], WALK, MARK.guide, 0, 0.5);
      }
      v += L / 100;
    }
  }
  for (const b of t.bars) {
    if (!b.zebra || b.level !== level) continue;
    const a = (b.a / 128) * Math.PI, rx = -Math.cos(a), rz = Math.sin(a);
    for (const s of [1, -1]) {
      // (from the crossing's end outwards: the first place where the pavement begins)
      for (let d = b.w / 2 - 100; d < b.w / 2 + 260; d += 15) {
        const x = b.x + rx * s * d, z = b.z + rz * s * d;
        if (kindAt(x, z) !== KIND.pavement) continue;
        l.rect(b.x + rx * s * (d + 62), b.z + rz * s * (d + 62), a, 60, Math.max(120, b.l - 60), WALK, MARK.warn, 0, 0.8);
        break;
      }
    }
  }
}

/** the borders of the carriageway with something one can stand on, and which side of their way the road lies on (1 left) */
const roadsides = (borders: Border[]) =>
  borders.flatMap((b) => {
    const left = b.left === KIND.road, other = left ? b.right : b.left;
    return left === (b.right === KIND.road) || other === KIND.void || other === KIND.air || other === KIND.water ? [] : [{ b, to: left ? 1 : -1 }];
  });
const lengthOf = (p: number[]) => {
  let s = 0;
  for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return s;
};
/**
 * The line beside `pts`, `off` cm to its left, from `from` to `to` cm along it: [x, z, …], or null where the way ends
 * before that or turns by more than a few degrees.
 */
function beside(pts: number[], from: number, to: number, off: number): number[] | null {
  const out: number[] = [];
  let s = 0, hx = 0, hz = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], az = pts[i - 1], ex = pts[i] - ax, ez = pts[i + 1] - az, L = Math.hypot(ex, ez);
    if (L < 1) continue;
    const a = Math.max(from, s), b = Math.min(to, s + L);
    if (a < b) {
      const tx = ex / L, tz = ez / L;
      if (!out.length) (hx = tx), (hz = tz), out.push(ax + tx * (a - s) + tz * off, az + tz * (a - s) - tx * off);
      else if (tx * hx + tz * hz < 0.994) return null;
      out.push(ax + tx * (b - s) + tz * off, az + tz * (b - s) - tx * off);
    }
    if ((s += L) >= to) return out;
  }
  return null;
}
/** a closed cut's width: 0.5 m and a step of 10 cm each, the last one is a whole lane; the shader reads step and tone from `shade` */
export const cutWidth = (step: number) => (step < 15 ? 50 + 10 * step : 330);

/**
 * Where the road has been dug up and closed again, as every street in Tokyo: trenches for pipes along the kerb with
 * their branches to the houses, single pits, a stretch of a lane laid anew. All of them follow the street.
 */
export function digs(l: Layer, borders: Border[], seed: number, glyphs: readonly Glyph[] = []) {
  const d = new Dice(seed ^ 0x51f3);
  /** what is closed: the box round it, and how high it lies. No two over one another lie equally high (they would show through each other) */
  const laid: number[][] = [];
  /** along `line`, `lift` (a multiple of 0.02 cm) or the next free layer over it; the seams along it are the shader's, those across it are strips of tar, between the layers */
  const close = (line: number[], step: number, lift: number) => {
    const tone = d.int(16), w = cutWidth(step), n = line.length;
    if (!whole(line, w)) return;
    const X = line.filter((_, i) => !(i & 1)), Z = line.filter((_, i) => i & 1), x0 = Math.min(...X) - w / 2, x1 = Math.max(...X) + w / 2, z0 = Math.min(...Z) - w / 2, z1 = Math.max(...Z) + w / 2;
    // (what is written on the road brings the old asphalt along in its rectangle: none is cut under it)
    if (glyphs.some((g) => g.level === LEVEL.ground && g.x > x0 - 200 && g.x < x1 + 200 && g.z > z0 - 200 && g.z < z1 + 200)) return;
    const under = laid.filter((q) => q[0] < x1 && q[1] > x0 && q[2] < z1 && q[3] > z0);
    while (lift < 0.27 && under.some((q) => Math.abs(q[4] - lift) < 0.01)) lift += 0.02;
    laid.push([x0, x1, z0, z1, lift]);
    l.strip(line, false, -w / 2, w / 2, ROAD, MARK.patch, (tone * 16 + step) / 255, lift);
    for (const [i, j] of [[0, 2], [n - 2, n - 4]]) l.rect(line[i], line[i + 1], Math.atan2(line[j] - line[i], line[j + 1] - line[i + 1]) + Math.PI / 2, 8, w, ROAD, MARK.tar, ((tone / 15) * 7.3) % 1 > 0.6 ? 0.03 : 0.016, lift + 0.05);
  };
  for (const { b, to } of roadsides(borders)) {
    const len = lengthOf(b.pts);
    for (let s = d.range(100, 1800); s < len - 100; s += d.range(150, 1700)) {
      const what = d.next();
      if (what < 0.36) {
        const step = d.int(7), off = d.range(120, 330);
        let L = Math.min(d.range(700, 3800), len - s), line = beside(b.pts, s, s + L, to * off);
        while (line && L > 300 && !whole(line, cutWidth(step))) line = beside(b.pts, s, s + (L *= 0.8), to * off);
        if (!line || L < 300) continue;
        close(line, step, 0.12);
        // to the houses, from the trench to the gutter
        for (let t = d.range(100, 800); t < L - 100; t += d.range(500, 1500)) {
          const foot = beside(b.pts, s + t, s + t + 10, to * 45), head = beside(b.pts, s + t, s + t + 10, to * (off - cutWidth(step) / 2));
          if (foot && head && d.chance(0.7)) close([foot[0], foot[1], head[0], head[1]], d.int(4), 0.14);
        }
        s += L;
      } else if (what < 0.7) {
        const L = d.range(110, 420), line = beside(b.pts, s, s + L, to * d.range(110, 480));
        if (line) close(line, 4 + d.int(11), 0.18);
      } else {
        let L = Math.min(d.range(700, 2600), len - s), line = beside(b.pts, s, s + L, to * (45 + cutWidth(15) / 2));
        while (line && L > 400 && !whole(line, cutWidth(15))) line = beside(b.pts, s, s + (L *= 0.8), to * (45 + cutWidth(15) / 2));
        if (line && L > 400) close(line, 15, 0.08);
        s += L;
      }
    }
  }
}

/** a cover's `shade`: big or small, and which of four pictures */
const coverOf = (big: boolean, picture: number) => (big ? 0.5 : 0) + (picture + 0.5) / 8;

/** iron covers: the sewer's in a row along the carriageway, small ones by the kerb, a few on the pavements */
export function covers(l: Layer, tile: Tile, seed: number) {
  const d = new Dice(seed ^ 0x3c1);
  for (const { b, to } of roadsides(tile.borders)) {
    const len = lengthOf(b.pts), off = d.range(190, 330);
    for (let s = d.range(300, 3500); s < len; s += d.range(2200, 4200)) {
      const big = beside(b.pts, s, s + 10, to * off), small = d.chance(0.5) ? beside(b.pts, s + 600, s + 610, to * d.range(70, 110)) : null;
      if (big && whole(big, 142)) l.rect(big[0], big[1], d.next() * 6.28, 100, 100, ROAD, MARK.cover, coverOf(true, d.int(3)), 0.3);
      if (small && whole(small, 95)) l.rect(small[0], small[1], d.next() * 6.28, 66, 66, ROAD, MARK.cover, coverOf(false, d.int(4)), 0.3);
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = d.range(100, TILE * 100 - 100), z = d.range(100, TILE * 100 - 100), big = d.chance(0.6), r = big ? 64 : 40;
    l.rect(x, z, d.next() * 6.28, r, r, WALK, MARK.cover, coverOf(big, d.int(3)), 0.3);
  }
}

/** the painted lines, crossings and signs of a tile that lie on the ground (or on its bridges, in its underpasses: `level`) */
export function paintRoad(l: Layer, t: Pick<Tile, 'lines' | 'bars' | 'glyphs'>, level: number = LEVEL.ground) {
  for (const q of t.lines) {
    if (q.level !== level) continue;
    const mark = q.colour ? MARK.yellow : MARK.white, w = q.width / 2 + 2;
    if (!q.on) {
      l.strip(q.pts, false, -w, w, ROAD | WALK, mark, q.width / 100);
      continue;
    }
    dashes(q.pts, q.on * 10, q.off * 10, q.phase * 10, (p) => l.strip(p, false, -w, w, ROAD, mark, q.width / 100));
  }
  for (const b of t.bars) {
    if (b.level !== level) continue;
    const a = (b.a / 128) * Math.PI;
    if (!b.zebra) {
      // (its thin side is the one the shader draws sharp)
      l.rect(b.x, b.z, a + Math.PI / 2, b.l + 4, b.w, ROAD, MARK.stripe, b.l / 100);
      continue;
    }
    // stripes 45 cm wide, 45 cm apart, along the way of the traffic; over what the road was mended with, under its covers
    const n = Math.max(1, Math.floor((b.w + 45) / 90));
    l.rect(b.x, b.z, a, (n - 1) * 90 + 49, b.l, ROAD, MARK.zebra, n % 2 ? 0.25 : 0.75, 0.285);
  }
  for (const g of t.glyphs) {
    if (g.level !== level) continue;
    const [w, len] = GLYPH_SIZE[g.g] ?? [1.5, 4];
    l.rect(g.x, g.z, (g.a / 128) * Math.PI, w * 100, len * 100, ROAD, MARK.glyph, glyphShade(g.g, level), 0.5, true);
  }
}
/** cuts a line (cm) into its painted dashes */
function dashes(pts: number[], on: number, off: number, phase: number, put: (p: number[]) => void) {
  let s = phase % (on + off), piece: number[] = s < on ? [pts[0], pts[1]] : [];
  for (let i = 2; i < pts.length; i += 2) {
    let ax = pts[i - 2], az = pts[i - 1];
    const bx = pts[i], bz = pts[i + 1];
    let L = Math.hypot(bx - ax, bz - az);
    const tx = (bx - ax) / (L || 1), tz = (bz - az) / (L || 1);
    while (L > 1e-6) {
      const next = s < on ? on - s : on + off - s, step = Math.min(L, next);
      (ax += tx * step), (az += tz * step), (L -= step);
      const was = s < on;
      s += step;
      if (was) piece.push(ax, az);
      if (step < next) continue;
      if (was) {
        if (piece.length >= 4) put(piece);
        piece = [];
      } else {
        s = 0;
        piece = [ax, az];
      }
      if (s >= on + off) s -= on + off;
    }
  }
  if (piece.length >= 4) put(piece);
}
