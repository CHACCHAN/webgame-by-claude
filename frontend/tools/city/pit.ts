// The open pit before the station's west exit. 中央通り's two lower carriageways come out of their tunnel at its bottom and
// turn round there, 6.7 m under the bus terminal and the streets on its rim. To the survey, which looks from above, all of
// that is one paved ground, and its elevation model has a slope of some ten metres where the walls stand. So one map says
// of every place round the pit whether it lies on its floor or on the ground above, and whoever asks for a height there
// (streets.ts lays none down here) asks this map first: between the two stands a wall, with a metre of its top on the
// upper side, and nothing is left of what the survey mixes.
//
//   surface.ts finds it and gives its floor its kinds (the loop's road, a yard beside it), land.ts, tiles.ts and
//   houses.ts read the heights: `Pit.read()`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
import { PIT_WALL, RANK, pitOf, pitStrip, samples, type Edge } from './network';

const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, work = process.env.CITY_WORK ?? '.';
/** beside the loop's road lies so much of the yard at least, before the wall begins (m) */
export const YARD = 1.2;
/** … and so much ground over a tunnel beside its road, for its walls (m) */
const LINING = 1;
/**
 * … and the wall over a tunnel's mouth stands so far before the place where the map ends the tunnel (m): the street above
 * runs over that place, and with the wall there the corner of the opening lay in its lane
 */
export const MOUTH = 2;
/** the end of a tunnel's roof there and the way out of it, half the width between its walls (`pitMouths` in under.ts) */
export interface PitMouth { x: number; z: number; dx: number; dz: number; half: number }
/**
 * Over such an end the pit's wall runs straight across, to this far beside the tunnel's walls (m), and stands a little in
 * front of it: the opening there reaches into the ground above for its whole width. Where the wall ran askew over it,
 * slivers of the floor lay behind the opening, and shards of ground hung between the two.
 */
const BESIDE = 1.6, LAP = 0.4;
/** a pier or a nook smaller than this is the model's, not the pit's (m²) */
const CRUMB = 12;
/** how far around a place is asked which side of the walls it is on, to draw them straight (cells) */
const SMOOTH = 6;

export interface Model { data: Float32Array; x0: number; z0: number; cell: number; nx: number; nz: number }
const bilinear = (m: Model, x: number, z: number) => {
  const u = (x - m.x0) / m.cell, v = (z - m.z0) / m.cell, i = Math.min(m.nx - 2, Math.max(0, Math.floor(u))), j = Math.min(m.nz - 2, Math.max(0, Math.floor(v))), a = u - i, b = v - j, k = j * m.nx + i, d = m.data;
  return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + m.nx] * (1 - a) + d[k + m.nx + 1] * a) * b;
};

export class Pit {
  /** `low`: per cell of half a metre 1 = its floor; `pts`: the loop's line, x, z, y (m), a street after the other, NaN between */
  constructor(readonly i0: number, readonly j0: number, readonly w: number, readonly h: number, readonly low: Uint8Array, private readonly pts: number[]) {}

  /**
   * What of the ground round the loop is the pit's floor: its road and a yard beside it, and from there on as far as the
   * model lies under the middle of the walls; never the strip of a street above. `y`: the profiles (cm).
   */
  static find(edges: Edge[], y: number[][], model: Model, tunnels: PitMouth[] = []): Pit | null {
    const pit = pitOf(edges, y);
    if (!pit) return null;
    const i0 = Math.floor((pit.box[0] - AREA.x0) / CELL), j0 = Math.floor((pit.box[1] - AREA.z0) / CELL), w = Math.ceil((pit.box[2] - AREA.x0) / CELL) - i0, h = Math.ceil((pit.box[3] - AREA.z0) / CELL) - j0;
    const place = (n: number) => [AREA.x0 + (i0 + (n % w) + 0.5) * CELL, AREA.z0 + (j0 + Math.floor(n / w) + 0.5) * CELL] as const;
    // 1 = the loop's road and its yard, 2 = a street's above, 0 = the model says
    const sure = new Uint8Array(w * h), below = new Set(edges.filter((e) => e.level < 0).flatMap((e) => [e.a, e.b]));
    // (`open`: at its end by a mouth it reaches so far, a loop's road from there on)
    const lay = (e: Edge, half: number, v: number, over: boolean, open: [number, number]) => {
      const at = samples(e.line, 0.4);
      at.forEach((p, q) => {
        // (nothing of it beyond the mouth of the tunnel it comes from)
        const r = Math.ceil(half / CELL), ci = Math.floor((p.x - AREA.x0) / CELL) - i0, cj = Math.floor((p.z - AREA.z0) / CELL) - j0;
        for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
          const i = ci + a, j = cj + b, n = j * w + i;
          if (i < 0 || j < 0 || i >= w || j >= h || (sure[n] && !over)) continue;
          const [x, z] = place(n), dx = x - p.x, dz = z - p.z, along = dx * p.dx + dz * p.dz;
          if (dx * dx + dz * dz > half * half || (open[0] && q < (half + MOUTH) / 0.4 && (x - at[0].x) * at[0].dx + (z - at[0].z) * at[0].dz < open[0]) || (open[1] && at.length - 1 - q < (half + MOUTH) / 0.4 && (at.at(-1)!.x - x) * at.at(-1)!.dx + (at.at(-1)!.z - z) * at.at(-1)!.dz < open[1]) || Math.abs(along) > half) continue;
          sure[n] = v;
        }
      });
    };
    const mouths = (e: Edge): [number, number] => [below.has(e.a) ? MOUTH : 0, below.has(e.b) ? MOUTH : 0];
    for (const e of pit.streets) lay(e, pitStrip(e), 1, true, mouths(e));
    // the ground over the tunnels they come from, from the mouth on: the model, which has a slope there, would leave the first
    // metres of a tunnel without a roof and its portal standing free
    const [x0, z0, x1, z1] = pit.box, mine = new Set(pit.streets.map((e) => e.id)), ends = new Set(pit.streets.flatMap((e) => [e.a, e.b]));
    const within = (e: Edge) => samples(e.line, 4).some((p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1);
    for (const e of edges) if (e.level < 0 && RANK[e.cls] >= 3 && within(e)) lay(e, pitStrip(e) + LINING, 2, false, [ends.has(e.a) ? -MOUTH : 0, ends.has(e.b) ? -MOUTH : 0]);
    for (const e of edges) if (!e.level && e.cls !== 'walk' && !mine.has(e.id) && within(e)) lay(e, (e.fwd + e.back) * 1.75 + 1.5, 2, false, [0, 0]);
    for (const e of pit.streets) lay(e, pitStrip(e) + YARD, 1, false, mouths(e));
    for (const t of tunnels) for (let n = 0; n < sure.length; n++) {
      const [x, z] = place(n), along = (x - t.x) * t.dx + (z - t.z) * t.dz, aside = Math.abs((x - t.x) * t.dz - (z - t.z) * t.dx);
      if (aside <= t.half + BESIDE && along > -4 && along < LAP + 3) sure[n] = along < LAP ? 2 : 1;
    }
    const low = new Uint8Array(w * h), front: number[] = [];
    for (let n = 0; n < low.length; n++) if (sure[n] === 1) (low[n] = 1), front.push(n);
    const free = (n: number) => sure[n] !== 2 && bilinear(model, ...place(n)) < pit.y + PIT_WALL;
    for (let q = 0; q < front.length; q++) for (const d of [1, -1, w, -w]) {
      const n = front[q] + d;
      if (n < 0 || n >= low.length || low[n] || (Math.abs(d) === 1 && Math.floor(n / w) !== Math.floor(front[q] / w)) || !free(n)) continue;
      (low[n] = 1), front.push(n);
    }
    // (its rim is a wall's: straight for a metre or two at least, whatever the model's five metre grid makes of it)
    for (let round = 0; round < 4; round++) {
      const was = low.slice();
      for (let j = SMOOTH; j < h - SMOOTH; j++) for (let i = SMOOTH; i < w - SMOOTH; i++) {
        const n = j * w + i;
        if (sure[n]) continue;
        let sum = 0;
        for (let b = -SMOOTH; b <= SMOOTH; b++) for (let a = -SMOOTH; a <= SMOOTH; a++) sum += was[n + b * w + a];
        low[n] = sum * 2 > (2 * SMOOTH + 1) ** 2 ? 1 : 0;
      }
    }
    crumbs(low, sure, w, h);
    return new Pit(i0, j0, w, h, low, pit.streets.flatMap((e) => [...samples(e.line, 4).flatMap((p, k) => [p.x, p.z, y[e.id][Math.min(k, y[e.id].length - 1)] / 100]), NaN, NaN, NaN]));
  }

  write() {
    writeFileSync(path.join(work, 'pit.json'), JSON.stringify({ i0: this.i0, j0: this.j0, w: this.w, h: this.h, pts: this.pts.map((v) => (Number.isNaN(v) ? null : +v.toFixed(3))), low: Buffer.from(this.low).toString('base64') }));
  }
  static read(): Pit | null {
    const f = path.join(work, 'pit.json');
    if (!existsSync(f)) return null;
    const p = JSON.parse(readFileSync(f, 'utf8')) as { i0: number; j0: number; w: number; h: number; pts: (number | null)[]; low: string };
    return new Pit(p.i0, p.j0, p.w, p.h, new Uint8Array(Buffer.from(p.low, 'base64')), p.pts.map((v) => v ?? NaN));
  }

  /** 1 on its floor, 0 on the ground round it, −1 further away */
  on(x: number, z: number): -1 | 0 | 1 {
    const i = Math.floor((x - AREA.x0) / CELL) - this.i0, j = Math.floor((z - AREA.z0) / CELL) - this.j0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : (this.low[j * this.w + i] as 0 | 1);
  }
  /** whether its walls stand within `r` cells of a place */
  near(x: number, z: number, r: number): boolean {
    const i = Math.floor((x - AREA.x0) / CELL) - this.i0, j = Math.floor((z - AREA.z0) / CELL) - this.j0;
    if (i < -r || j < -r || i >= this.w + r || j >= this.h + r) return false;
    let is = 0;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const p = i + a, q = j + b;
      is |= p >= 0 && q >= 0 && p < this.w && q < this.h && this.low[q * this.w + p] ? 1 : 2;
      if (is === 3) return true;
    }
    return false;
  }
  /** the step from a place to the ground above nearest to it (at most 1.5 m), or null */
  off(x: number, z: number): [number, number] | null {
    let best: [number, number] | null = null, d = 1.5;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (Math.hypot(a, b) * CELL < d && this.on(x + a * CELL, z + b * CELL) === 0) (d = Math.hypot(a, b) * CELL), (best = [a * CELL, b * CELL]);
    return best;
  }
  /** how high its floor lies there (m): as the loop's road does, the nearer a stretch of it the more */
  floor(x: number, z: number): number {
    const p = this.pts;
    let sum = 0, y = 0;
    for (let k = 0; k + 5 < p.length; k += 3) {
      if (Number.isNaN(p[k]) || Number.isNaN(p[k + 3])) continue;
      const dx = p[k + 3] - p[k], dz = p[k + 4] - p[k + 1], t = Math.min(1, Math.max(0, ((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1))), d2 = (p[k] + dx * t - x) ** 2 + (p[k + 1] + dz * t - z) ** 2, e = 1 / (0.6 + d2) ** 2.5;
      (sum += e), (y += e * (p[k + 2] + (p[k + 5] - p[k + 2]) * t));
    }
    return y / sum;
  }
  /** the cells (of the whole raster) of its walls' tops: a metre of the ground above, all along the rim */
  rim(): number[] {
    const { low, w, h } = this, out: number[] = [];
    for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) {
      const n = j * w + i;
      if (low[n]) continue;
      let by = false;
      for (let b = -2; b <= 2 && !by; b++) for (let a = -2; a <= 2; a++) if (Math.abs(a) + Math.abs(b) < 4 && low[n + b * w + a]) by = true;
      if (by) out.push((this.j0 + j) * nx + this.i0 + i);
    }
    return out;
  }
  /** a model without the slope it has where the walls stand: the floor as it is, above the wall the ground behind it */
  stepped(m: Model): Float32Array {
    const out = m.data.slice(), side = (i: number, j: number) => this.on(m.x0 + i * m.cell, m.z0 + j * m.cell), R = 4;
    const a0 = Math.floor((AREA.x0 + this.i0 * CELL - m.x0) / m.cell) - R, b0 = Math.floor((AREA.z0 + this.j0 * CELL - m.z0) / m.cell) - R, a1 = a0 + Math.ceil((this.w * CELL) / m.cell) + 2 * R, b1 = b0 + Math.ceil((this.h * CELL) / m.cell) + 2 * R;
    for (let j = Math.max(R, b0); j <= Math.min(m.nz - 1 - R, b1); j++) for (let i = Math.max(R, a0); i <= Math.min(m.nx - 1 - R, a1); i++) {
      const k = j * m.nx + i, on = side(i, j);
      if (on === 1) {
        out[k] = this.floor(m.x0 + i * m.cell, m.z0 + j * m.cell);
        continue;
      }
      let by = false, y = m.data[k];
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        if (a * a + b * b > R * R + 1) continue;
        if (side(i + a, j + b) === 1) by = true;
        else y = Math.max(y, m.data[k + b * m.nx + a]);
      }
      if (by) out[k] = y;
    }
    return out;
  }
}

/** Fills the piers left standing on the floor and the nooks in the rim that are too small to be real. */
function crumbs(low: Uint8Array, sure: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < low.length; s++) {
    if (seen[s]) continue;
    const mine = [s], v = low[s];
    let edge = false, kept = false;
    seen[s] = 1;
    for (let q = 0; q < mine.length; q++) {
      const i = mine[q] % w, j = Math.floor(mine[q] / w);
      if (!i || !j || i === w - 1 || j === h - 1) edge = true;
      if (sure[mine[q]]) kept = true;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = i + a, r = j + b, n = r * w + p;
        if (p >= 0 && r >= 0 && p < w && r < h && !seen[n] && low[n] === v) (seen[n] = 1), mine.push(n);
      }
    }
    if (!edge && !kept && mine.length < CRUMB * 4) for (const n of mine) low[n] = 1 - v;
  }
}
