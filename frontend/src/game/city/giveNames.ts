// Whose name goes over which front of the whole town, so that nobody meets the same one twice in one view: for `tools/city/shop-names.ts` and its
// test only; the game reads the result (`shopNames.json`, `shops.ts` `named`). DOM-free.
import { CHAINS, MOST_TINTS } from './shops';
import { FASCIAS, TINT, familyOf, tintIn, tintsOf, type Region } from './signs';

/** a front that asks: x, z (m, city), its kind of shop */
export type Asked = readonly [number, number, number];
/** m: as far as this two fronts know of each other; what is alike at `NEAR` m costs 1, four times as far a sixteenth of it; how much worse the same colours are than the name alone, and a neighbour's sign of the same colour */
export const REACH = 300;
const NEAR = 60, ALIKE = 3, BESIDE = 14, SAME_HUE = 0.25;

/** The actual name the tile chose, even when a building changed and the
 * previous list had no slot for it (or the slot belonged to another trade). */
export function nameCode(kind: number, r: Region, i: number) {
  const row = FASCIAS[kind].findIndex(([region,at]) => region === r && at === i % TINT);
  const dye = tintsOf(r,i % TINT).indexOf(tintIn(i));
  if (row < 0 || dye < 0) throw Error('Unknown shop sign ' + kind + '/' + r + i);
  return row * MOST_TINTS + dye;
}

/** per front the place of its name in its kind's list (`FASCIAS`) × MOST_TINTS + the place of the colouring in the name's (`tintsOf`) */
export function giveNames(fronts: readonly Asked[], rounds = 6, fixed?: ReadonlyMap<number,number>): number[] {
  const cells = new Map<string, number[]>(), key = (x: number, z: number) => `${Math.floor(x / REACH)},${Math.floor(z / REACH)}`, codes = fronts.map((_,i) => fixed?.get(i) ?? -1);
  for (const [i, [x, z]] of fronts.entries()) { const k = key(x, z), at = cells.get(k); at ? at.push(i) : cells.set(k, [i]); }
  // (per front who else is of its kind within reach, and who hangs right beside it, whatever he sells)
  const kin = fronts.map(([x, z, kind], i) => {
    const like: number[] = [], far: number[] = [], by: number[] = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const j of cells.get(`${Math.floor(x / REACH) + a},${Math.floor(z / REACH) + b}`) ?? []) {
      if (i === j) continue;
      const d = Math.hypot(fronts[j][0] - x, fronts[j][1] - z);
      if (fronts[j][2] === kind && d < REACH) like.push(j), far.push(Math.max(4, d));
      if (d < BESIDE) by.push(j);
    }
    return { like, far, by };
  });
  const lists = FASCIAS.map((list) => list.map(([r, at]) => tintsOf(r, at).map((t) => familyOf(r, at + TINT * t))));
  for (let round = 0; round < rounds; round++) {
    let moved = 0;
    for (const [i, [x, z, kind]] of fronts.entries()) {
      if (fixed?.has(i)) continue;
      const names = lists[kind], own = CHAINS.includes(kind), name = new Float64Array(names.length), look = new Float64Array(names.length * MOST_TINTS), hue = new Float64Array(6), { like, far, by } = kin[i];
      for (const [q, j] of like.entries()) if (codes[j] >= 0) { const c = (NEAR / far[q]) ** 2; (name[Math.floor(codes[j] / MOST_TINTS)] += c), (look[codes[j]] += ALIKE * c); }
      for (const j of by) if (codes[j] >= 0) { const h = lists[fronts[j][2]][Math.floor(codes[j] / MOST_TINTS)][codes[j] % MOST_TINTS]; if (h >= 0) hue[h] += SAME_HUE; }
      let best = -1, least = Infinity;
      for (const [k, tints] of names.entries()) for (const [t, h] of tints.entries()) {
        // (who is known by his colours keeps them; the others wear their own a little rather than another's)
        if (own && t) break;
        const c = name[k] + look[k * MOST_TINTS + t] + (h >= 0 && !own ? hue[h] : 0) + (t ? 0.03 : 0) + 1e-3 * (Math.abs(Math.sin(x * 12.9898 + z * 78.233 + 37.7 * k + 7.1 * t) * 43758.5453) % 1);
        if (c < least) (least = c), (best = k * MOST_TINTS + t);
      }
      if (best !== codes[i]) (codes[i] = best), moved++;
    }
    if (!moved) break;
  }
  return codes;
}
/** the codes of a tile's fronts as `shopNames.json` holds them */
export const written = (codes: readonly number[]) => codes.map((c) => c.toString(36).padStart(2, '0')).join('');
