// For the tests and tools: what must hold for everybody who is told about, asked of the survey itself. What
// `ground.ts`, `ways.ts` and `trips.ts` say is not believed here (a mistake in them would excuse itself), but for three
// things: where the crossings are, where the doors are, and which carriageways the traffic uses (`ways.test.ts` asks the
// traffic's own lanes about that).
import { KIND, LEVEL, PART, PER, PROP, RUN, SHEET, TILE, type Roads, type Sheet, type Tile } from '../format';
import { omeProp, omeWalks } from '../omePlan';
import { walk } from '../signals';
import { CLOSED } from '../traffic/fleet';
import { STAND, park, strips } from '../traffic/parking';
import type { Cast } from './schedule';
import { FIELD, FIELDS, MODE, TICKS, type Tick } from './told';
import { LINK } from './ways';

const mod = (a: number, n: number) => ((a % n) + n) % n;
/** radii of what stands in the streets (`street.ts`) */
const RADII: Record<number, number> = { [PROP.signal]: 0.12, [PROP.walkSignal]: 0.07, [PROP.lamp]: 0.12, [PROP.pole]: 0.19, [PROP.tree]: 0.3, [PROP.sign]: 0.05, [PROP.guide]: 0.16, [PROP.gate]: 0.2, [PROP.busStop]: 0.26 };
/** ground people walk on, but for carriageways; a foot's breadth round a place */
const WALKED: ReadonlySet<number> = new Set([KIND.pavement, KIND.tiled, KIND.lot, KIND.tarred, KIND.gravel]), AROUND = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]];
interface Thing { what: string; ax: number; az: number; bx: number; bz: number; r: number }

/** The survey, asked place by place (slow, and exact to the centimetre). */
export class Survey {
  private readonly rows = new Map<Tile, number[][]>();
  private readonly things = new Map<number, Thing[]>();
  private readonly cars = new Map<number, number[][]>();
  private readonly near5 = new Map<number, { x: number[]; z: number[] }[]>();
  constructor(readonly sheet: (i: number, j: number) => Sheet | null, readonly roads: Roads, readonly tracks: number[][] = []) {}
  private tile(x: number, z: number): [Tile | null | undefined, number, number] {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE);
    return [this.sheet(Math.floor(i / PER), Math.floor(j / PER))?.tiles[mod(j, PER) * PER + mod(i, PER)], x - i * TILE, z - j * TILE];
  }
  /** the outlines of the houses that reach into tile (i, j) (m, city): a long one begins up to two tiles away */
  private houses(i: number, j: number) {
    const key = (j + 512) * 1024 + i, had = this.near5.get(key);
    if (had) return had;
    const out: { x: number[]; z: number[] }[] = [], x0 = i * TILE, z0 = j * TILE;
    for (let q = j - 2; q <= j + 2; q++) for (let p = i - 2; p <= i + 2; p++) for (const b of this.sheet(Math.floor(p / PER), Math.floor(q / PER))?.tiles[mod(q, PER) * PER + mod(p, PER)]?.buildings ?? []) {
      if (b.build === 3) continue;
      const x = b.ring.filter((_, k) => !(k & 1)).map((v) => p * TILE + v / 100), z = b.ring.filter((_, k) => k & 1).map((v) => q * TILE + v / 100);
      if (Math.max(...x) > x0 && Math.min(...x) < x0 + TILE && Math.max(...z) > z0 && Math.min(...z) < z0 + TILE) out.push({ x, z });
    }
    this.near5.set(key, out);
    return out;
  }
  /** KIND at a place: what lies beside the nearest border to the west of it, or to the east */
  kind(x: number, z: number): number {
    const [t, u, v] = this.tile(x, z);
    if (!t) return KIND.void;
    let rows = this.rows.get(t);
    if (!rows) {
      rows = Array.from({ length: TILE }, () => []);
      for (const b of t.borders) for (let p = b.pts, m = p.length / 2, k = 0; k < (b.closed ? m : m - 1); k++) {
        const q = (k + 1) % m, ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * q], bz = p[2 * q + 1];
        if (az !== bz) for (let r = Math.max(0, Math.floor(Math.min(az, bz) / 100)); r <= Math.min(TILE - 1, Math.floor(Math.max(az, bz) / 100)); r++) rows[r].push(ax, az, bx, bz, b.left, b.right);
      }
      this.rows.set(t, rows);
    }
    const X = 100 * u, Z = 100 * v, row = rows[Math.floor(v)];
    let best = -1e9, kind = -1, first = 1e9, before = -1;
    for (let o = 0; o < row.length; o += 6) {
      const az = row[o + 1], bz = row[o + 3];
      if (az <= Z === bz <= Z) continue;
      const c = row[o] + ((row[o + 2] - row[o]) * (Z - az)) / (bz - az);
      if (c <= X && c > best) (best = c), (kind = bz > az ? row[o + 4] : row[o + 5]);
      if (c > X && c < first) (first = c), (before = bz > az ? row[o + 5] : row[o + 4]);
    }
    if (kind >= 0) return kind;
    if (before >= 0) return before;
    // (no border in this row: as at its beginning, down the tile's first column)
    let near = -1e9, k2 = -1, next = 1e9, k3 = t.mid;
    for (const b of t.borders) for (let p = b.pts, m = p.length / 2, k = 0; k < (b.closed ? m : m - 1); k++) {
      const q = (k + 1) % m, ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * q], bz = p[2 * q + 1];
      if (ax <= X === bx <= X) continue;
      const c = az + ((bz - az) * (X - ax)) / (bx - ax);
      if (c <= Z && c > near) (near = c), (k2 = bx > ax ? b.right : b.left);
      if (c > Z && c < next) (next = c), (k3 = bx > ax ? b.left : b.right);
    }
    return k2 >= 0 ? k2 : k3;
  }
  /** what stands within 2 m of a place's cell of 4 m */
  near(x: number, z: number): Thing[] {
    const ci = Math.floor(x / 4), cj = Math.floor(z / 4), key = (cj + 4096) * 8192 + ci + 4096, had = this.things.get(key);
    if (had) return had;
    const out: Thing[] = [], x0 = ci * 4 - 2, z0 = cj * 4 - 2, x1 = x0 + 8, z1 = z0 + 8;
    const put = (what: string, ax: number, az: number, bx: number, bz: number, r: number) => {
      if (Math.min(ax, bx) - r <= x1 && Math.max(ax, bx) + r >= x0 && Math.min(az, bz) - r <= z1 && Math.max(az, bz) + r >= z0) out.push({ what, ax, az, bx, bz, r });
    };
    for (let tj = Math.floor(z0 / TILE); tj <= Math.floor(z1 / TILE); tj++) for (let ti = Math.floor(x0 / TILE); ti <= Math.floor(x1 / TILE); ti++) {
      const [t] = this.tile(ti * TILE + 1, tj * TILE + 1), X = ti * TILE, Z = tj * TILE;
      if (!t) continue;
      for (const b of this.houses(ti, tj)) for (let n = b.x.length, i = 0, j = n - 1; i < n; j = i++) put('wall', b.x[j], b.z[j], b.x[i], b.z[i], 0);
      for (const r of t.runs) if (r.level === LEVEL.ground && r.t !== RUN.wires) for (let i = 0; i + 3 < r.pts.length; i += 2) put(r.t === RUN.guard ? 'rail' : r.t === RUN.hedge ? 'hedge' : 'fence', X + r.pts[i] / 100, Z + r.pts[i + 1] / 100, X + r.pts[i + 2] / 100, Z + r.pts[i + 3] / 100, r.t === RUN.hedge ? Math.max(0.3, r.p / 10 - 0.2) / 2 : 0.04);
      for (const p of t.props) if (p.level === LEVEL.ground && RADII[p.t]) put('post', X + p.x / 100, Z + p.z / 100, X + p.x / 100, Z + p.z / 100, RADII[p.t]);
      // (the columns of the bridges, all but those that made way for the walls of 青梅街道ガード: `pier` in `bridges.ts`)
      for (const q of t.parts) if (q.t === PART.pier && !(omeProp(X, q) && omeWalks(X, Z, t))) {
        const [turn, square, w, l, , base] = q.p, a = (turn * Math.PI) / 128, W = w / 20 + (square && base ? 0.5 : 0), L = l / 20 + (square && base ? 0.9 : 0), m = Math.min(W, L), u = W - m, v = L - m, dx = Math.sin(a) * v - Math.cos(a) * u, dz = Math.cos(a) * v + Math.sin(a) * u, x = X + q.pts[0] / 100, z = Z + q.pts[1] / 100;
        put('column', x - dx, z - dz, x + dx, z + dz, m);
      }
      // (the wall the page builds where the ground steps: `walled` in `build.ts`)
      for (const { pts, y, closed } of t.borders) for (let n = pts.length / 2, i = 0; y && i + 1 < n + (closed ? 1 : 0); i++) {
        const j = (i + 1) % n;
        if (Math.max(Math.abs(y[2 * i] - y[2 * i + 1]), Math.abs(y[2 * j] - y[2 * j + 1])) >= 35) put('step', X + pts[2 * i] / 100, Z + pts[2 * i + 1] / 100, X + pts[2 * j] / 100, Z + pts[2 * j + 1] / 100, 0.06);
      }
      // (the stairs of the underground: from a step and a half down them on nobody walks on what is only drawn there)
      for (const p of t.props) if (p.level === LEVEL.ground && p.t === PROP.subway) {
        const a = (p.a * Math.PI) / 128, s = Math.sin(a), c = Math.cos(a), at = (f: number): [number, number] => [X + p.x / 100 + s * f, Z + p.z / 100 + c * f];
        put('stairs', ...at(2.6), ...at(5.2), 1);
      }
    }
    this.things.set(key, out);
    return out;
  }
  /** whether a place lies in a house */
  inside(x: number, z: number) {
    return this.houses(Math.floor(x / TILE), Math.floor(z / TILE)).some((b) => {
      let odd = false;
      for (let n = b.x.length, i = 0, j = n - 1; i < n; j = i++) if (b.z[i] > z !== b.z[j] > z && x < b.x[i] + ((b.x[j] - b.x[i]) * (z - b.z[i])) / (b.z[j] - b.z[i])) odd = !odd;
      return odd;
    });
  }
  /** a paved place nobody has built on */
  paved(x: number, z: number) {
    const k = this.kind(x, z);
    return (k === KIND.pavement || k === KIND.tiled) && !this.inside(x, z);
  }
  /** the vehicles parked on a place's sheet: x, z, heading (`traffic/parking.ts`) */
  parked(x: number, z: number) {
    const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), key = (j + 512) * 1024 + i;
    let c = this.cars.get(key);
    if (!c) {
      const s = this.sheet(i, j), p = s ? park(s, this.roads, strips(this.roads, this.tracks, CLOSED)).stands : new Float32Array(0);
      this.cars.set(key, (c = Array.from({ length: p.length / STAND }, (_, k) => [...p.subarray(STAND * k, STAND * k + 3)])));
    }
    return c;
  }
}

export interface Found {
  rule: string;
  id: number;
  t: number;
  x: number;
  z: number;
  note: string;
}

/**
 * Looks at everybody in ticks that follow each other and names what is not right: `inside` a house; nearer than 0.15 m to
 * a `wall`, a `post`, a `column` of a bridge, a `rail`, a `hedge`, a `fence`, the well of `stairs`; `sunk` into the ground where there are none; in a parked `car`; on a
 * carriageway in use against the `red` of its crossing, off its edge beside a pavement (`kerb`) or farther than 1.5 m
 * from it (`road`), but for crossings and side streets' mouths; on ground nobody walks on (`kind…`); nearer than 0.45 m to
 * another (`touch`); `fast` (over 2.1 m/s), or at another `speed` than told; turning by more than 100° within a tick
 * (`spin`), or by more than 60° while walking on (`sharp`).
 */
export function rules(survey: Survey, cast: Cast, ticks: readonly Tick[]) {
  const found: Found[] = [], add = (rule: string, id: number, t: number, x: number, z: number, note = '') => void found.push({ rule, id, t, x, z, note });
  const count = { people: 0, walking: 0, standing: 0, waiting: 0, crossing: 0, edge: 0, quiet: 0 };
  const links: { mouth: boolean; signal: number; ax: number; az: number; ux: number; uz: number; long: number; wide: number }[] = [];
  for (const r of cast.regions.values()) for (const l of r?.ways.links ?? []) if (l.kind === LINK.zebra || l.kind === LINK.mouth) {
    const long = Math.hypot(l.bx - l.ax, l.bz - l.az);
    const ux = (l.bx - l.ax) / long, uz = (l.bz - l.az) / long, part = (signal: number, from: number, to: number) => void links.push({ mouth: l.kind === LINK.mouth, signal, ax: l.ax + r!.ground.x0 + ux * from, az: l.az + r!.ground.z0 + uz * from, ux, uz, long: to - from, wide: l.kind === LINK.mouth ? 3.2 : l.wide + 0.7 });
    // (each half of a long one by its own light)
    if (l.then) part(l.signal, 0, l.then.from), part(l.then.signal, l.then.to, long);
    else part(l.signal, 0, long);
  }
  // (through a door one goes through the wall)
  const doors = new Map<number, number[]>(), cellOf = (x: number, z: number) => Math.floor(z) * 65536 + Math.floor(x);
  for (const r of cast.regions.values()) for (const d of r?.doors ?? []) {
    const x = d.x + r!.ground.x0, z = d.z + r!.ground.z0, c = cellOf(x, z), at = doors.get(c);
    if (d.stairs) continue;
    if (at) at.push(x, z);
    else doors.set(c, [x, z]);
  }
  // (the stairs' doors lie 1.2 m down from their mouth)
  const downTheStairs = (x: number, z: number) => [...cast.regions.values()].some((r) => r?.doors.some((d) => {
    const X = x - r.ground.x0 - d.x, Z = z - r.ground.z0 - d.z;
    return d.stairs && X * d.ux + Z * d.uz < 1.35 && Math.abs(X * d.uz - Z * d.ux) < 1.4 && Math.hypot(X, Z) < 7;
  }));
  const byDoor = (x: number, z: number) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const at = doors.get(cellOf(x, z) + 65536 * a + b);
      if (at) for (let k = 0; k < at.length; k += 2) if ((at[k] - x) ** 2 + (at[k + 1] - z) ** 2 < 0.9) return true;
    }
    return false;
  };
  const used = (x: number, z: number) => {
    for (const r of cast.regions.values()) if (r) {
      const u = x - r.ground.x0, v = z - r.ground.z0;
      if (u > 8 && v > 8 && u < 760 && v < 760) return r.ground.inUse(u, v);
    }
    return false;
  };
  let before = new Map<number, number[]>();
  for (const q of ticks) {
    const now = new Map<number, number[]>(), n = q.ids.length, cells = new Map<number, number[]>();
    count.people += n;
    for (let i = 0; i < n; i++) {
      const o = i * FIELDS, x = q.data[o + FIELD.x], z = q.data[o + FIELD.z], id = q.ids[i], v = q.data[o + FIELD.speed], a = q.data[o + FIELD.heading], mode = q.data[o + FIELD.mode] & 15, b = before.get(id);
      now.set(id, [x, z, v, a]);
      if (mode === MODE.walk) count.walking++;
      else if (mode === MODE.wait) count.waiting++;
      else count.standing++;
      if (b) {
        const d = Math.hypot(x - b[0], z - b[1]) * TICKS, turn = Math.abs(Math.atan2(Math.sin(a - b[3]), Math.cos(a - b[3])));
        if (d > 2.1) add('fast', id, q.t, x, z, d.toFixed(2));
        if (Math.abs(d - (v + b[2]) / 2) > 0.45) add('speed', id, q.t, x, z, `${d.toFixed(2)}, told ${b[2].toFixed(2)}, ${v.toFixed(2)}`);
        if (turn > 1.75) add('spin', id, q.t, x, z, turn.toFixed(2));
        else if (turn > 1.05 && v > 0.6 && b[2] > 0.6) add('sharp', id, q.t, x, z, turn.toFixed(2));
      }
      // (only where there are stairs: elsewhere he stood in the pavement up to his knees)
      if (q.data[o + FIELD.sunk] > 0.08 && !downTheStairs(x, z)) add('sunk', id, q.t, x, z, q.data[o + FIELD.sunk].toFixed(2));
      if (q.data[o + FIELD.there] < 1) continue;
      const cell = Math.floor(z) * 65536 + Math.floor(x), at = cells.get(cell);
      if (at) at.push(i);
      else cells.set(cell, [i]);
      const door = byDoor(x, z);
      if (!door && survey.inside(x, z)) add('inside', id, q.t, x, z);
      for (const t of survey.near(x, z)) {
        if (door && t.what === 'wall') continue;
        // (who goes down them is under the ground there by as much as they go down)
        if (t.what === 'stairs' && q.data[o + FIELD.sunk] > 0.55) continue;
        const dx = t.bx - t.ax, dz = t.bz - t.az, L = dx * dx + dz * dz, f = L ? Math.min(1, Math.max(0, ((x - t.ax) * dx + (z - t.az) * dz) / L)) : 0, d = Math.hypot(x - t.ax - dx * f, z - t.az - dz * f) - t.r - 0.15;
        if (d < 0) add(t.what, id, q.t, x, z, d.toFixed(2));
      }
      for (const [cx, cz, h] of survey.parked(x, z)) if (Math.abs(cx - x) < 4 && Math.abs(cz - z) < 4) {
        const s = Math.sin(h), c = Math.cos(h), f = (x - cx) * s + (z - cz) * c, r = (x - cx) * c - (z - cz) * s;
        if (Math.abs(f) < 2.3 && Math.abs(r) < 0.95) add('car', id, q.t, x, z, `${f.toFixed(1)} ${r.toFixed(1)}`);
      }
      const k = survey.kind(x, z);
      if (k !== KIND.road) {
        // (a foot's breadth over the edge of a garden is nothing)
        if (!door && !WALKED.has(k) && !AROUND.some(([u, w]) => ((b) => WALKED.has(b) || b === KIND.road)(survey.kind(x + u, z + w)))) add(`kind${k}`, id, q.t, x, z);
        continue;
      }
      if (!used(x, z)) {
        count.quiet++;
        continue;
      }
      // on a crossing, or how far from the carriageway's edge, and how deep the pavement is there
      let on = false, red = false, free = false, edge = 9, ex = 0, ez = 0;
      for (const l of links) {
        // (at its ends one steps onto it a little from the side)
        const f = (x - l.ax) * l.ux + (z - l.az) * l.uz, d = Math.abs((x - l.ax) * l.uz - (z - l.az) * l.ux), end = Math.min(f, l.long - f);
        if (end <= -1.2 || d >= l.wide / 2 + (end < 1.5 ? 0.6 : 0)) continue;
        on = true;
        // (where two of them meet at a corner: one that shows green is enough)
        if (l.signal >= 0 && walk(cast.streets.roads.controllers[l.signal >> 1], (l.signal & 1) as 0 | 1, q.t / TICKS) === 'stop') red = true;
        else free = true;
      }
      for (let e = 0; e < 24; e++) for (let r = 0.1, s = Math.sin((e * Math.PI) / 12), c = Math.cos((e * Math.PI) / 12); r < edge; r += 0.1) if (survey.kind(x + s * r, z + c * r) !== KIND.road) {
        (edge = r), (ex = s), (ez = c);
        break;
      }
      // (a pavement, no passage between two houses)
      const beside = edge > 0.25 && [0.2, 0.7, 1.2, 1.7].every((d) => [-1.5, 0, 1.5].every((o) => survey.paved(x + ex * (edge + d) + ez * o, z + ez * (edge + d) - ex * o)));
      if (on) {
        count.crossing++;
        // (where there is no pavement one walks past its end on the street's edge)
        if (red && !free && edge > (beside ? 0.45 : 1.1)) add('red', id, q.t, x, z, edge.toFixed(1));
      } else if (edge > 1.5) add('road', id, q.t, x, z, edge.toFixed(1));
      else {
        count.edge++;
        if (beside) add('kerb', id, q.t, x, z, edge.toFixed(1));
      }
    }
    for (const [cell, list] of cells) for (const i of list) for (const c of [cell, cell + 1, cell + 65535, cell + 65536, cell + 65537]) for (const j of cells.get(c) ?? []) {
      if (c === cell && j <= i) continue;
      const d = Math.hypot(q.data[j * FIELDS] - q.data[i * FIELDS], q.data[j * FIELDS + 1] - q.data[i * FIELDS + 1]);
      if (d < 0.45) add('touch', q.ids[i], q.t, q.data[i * FIELDS], q.data[i * FIELDS + 1], `${d.toFixed(2)} ${q.ids[j]}`);
    }
    before = now;
  }
  return { found, count };
}
