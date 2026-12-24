// The open yards: car parks, courts, the ground between the parcels. The elevation model is a 5 m grid: a wall between
// two levels is a slope of 5 to 10 m in it and whatever was heaped up on the day of the flight a swelling, and under
// asphalt both look like something that has melted. So a yard's ground is evened out where it slopes a little and left
// where it falls steeply: a terrace and a bank. What falls steeply is planted and not paved (`banks.bin`; `tiles.ts`
// takes it for green ground).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
import { PLOT, plotOf, plots } from './parcels';
import type { RawBuilding } from './plateau';

/** a slope (m a m) that goes for one still, and one that is a bank */
const EVEN = 0.14, BANK = 0.2;
/** rounds of evening out, and how much of the model's own height comes back in each: what is wider than about 15 m stays */
const ROUNDS = 260, BACK = 0.004, SHARE = 0.2;
/** a border with a step is somebody else's (m) */
const STEP = 0.5;
/** the smallest bank, and the smallest piece of yard inside one (points of the lattice, 4 m² each) */
const LEAST = 12;

/**
 * Evens out the heights `y` (m) of a lattice of `w` points a row, `cell` m apart, at the points `free`; the others hold
 * theirs. Where the ground falls more steeply than `EVEN` over some metres it stays as it is.
 */
export function evened(y: Float32Array, free: Uint8Array, w: number, cell: number, rounds = ROUNDS): Float32Array {
  const list: number[] = [], own = y.slice();
  for (let k = w + 1; k < y.length - w - 1; k++) if (free[k] && [1, -1, w, -w].every((o) => free[k + o] || Math.abs(y[k + o] - y[k]) < STEP)) list.push(k);
  const at = Int32Array.from(list), now = y.slice(), next = y.slice(), even = new Float32Array(y.length).fill(1), soft = y.slice(), K = (EVEN * cell) ** 2;
  for (let round = 0; round < rounds; round++) {
    // (how steep it is is asked of the ground without its smallest folds)
    if (round % 20 === 0) {
      for (let q = 0; q < at.length; q++) {
        const k = at[q];
        soft[k] = (now[k] * 4 + (now[k - 1] + now[k + 1] + now[k - w] + now[k + w]) * 2 + now[k - w - 1] + now[k - w + 1] + now[k + w - 1] + now[k + w + 1]) / 16;
      }
      for (let q = 0; q < at.length; q++) {
        const k = at[q], a = (soft[k + 1] - soft[k - 1]) / 2, b = (soft[k + w] - soft[k - w]) / 2;
        even[k] = 1 / (1 + ((a * a + b * b) / K) ** 2);
      }
    }
    for (let q = 0; q < at.length; q++) {
      const k = at[q], v = now[k], c = even[k];
      let d = 0;
      for (const o of [1, -1, w, -w]) d += Math.min(c, even[k + o]) * (now[k + o] - v);
      next[k] = v + SHARE * d + BACK * (own[k] - v);
    }
    for (let q = 0; q < at.length; q++) now[at[q]] = next[at[q]];
  }
  return now;
}

/** Where the ground of the points `free` falls like a bank: 0 … 255, its edge at 128 between the points. */
export function banksOf(y: Float32Array, free: Uint8Array, w: number, cell: number): Uint8Array {
  const N = y.length, on = new Uint8Array(N);
  for (let k = w + 1; k < N - w - 1; k++) if (free[k]) on[k] = +(Math.hypot(y[k + 1] - y[k - 1], y[k + w] - y[k - w]) / (2 * cell) > BANK);
  // no specks of either in the other
  for (const what of [0, 1]) {
    const seen = new Uint8Array(N), patch: number[] = [];
    for (let s = 0; s < N; s++) {
      if (!free[s] || on[s] !== what || seen[s]) continue;
      patch.length = 0;
      patch.push(s), (seen[s] = 1);
      let open = false;
      for (let q = 0; q < patch.length; q++) for (const o of [1, -1, w, -w]) {
        const k = patch[q] + o;
        if (k < 0 || k >= N) continue;
        if (!free[k]) open = true;
        else if (on[k] === what && !seen[k]) (seen[k] = 1), patch.push(k);
      }
      if (patch.length < LEAST && (what || !open)) for (const k of patch) on[k] = 1 - what;
    }
  }
  const out = new Uint8Array(N);
  for (let k = w + 1; k < N - w - 1; k++) {
    let s = 0, n = 0;
    // (beyond the yard's own edge it goes on as it was there)
    for (const [o, f] of [[0, 4], [1, 2], [-1, 2], [w, 2], [-w, 2], [w + 1, 1], [w - 1, 1], [1 - w, 1], [-w - 1, 1]]) if (free[k + o]) (s += f * on[k + o]), (n += f);
    out[k] = n ? Math.round((255 * s) / n) : 0;
  }
  return out;
}

/** the points of the lattice that lie in open yards; `kind`: the survey's kind at each (0 where the city is not built) */
export function openYards(work: string, kind: Uint8Array, w: number, cell: number, lot: number): Uint8Array {
  const g = kind.slice(), list = readFileSync(path.join(work, 'buildings.ndjson'), 'utf8').split('\n').filter(Boolean).map((l) => plotOf(JSON.parse(l) as RawBuilding));
  plots(g, w, g.length / w, AREA.x0 - cell / 2, AREA.z0 - cell / 2, cell, list, lot, (k) => k <= 2, PLOT.tarred);
  const out = new Uint8Array(g.length);
  for (let k = 0; k < g.length; k++) out[k] = +(kind[k] === lot && g[k] === PLOT.tarred);
  return out;
}
