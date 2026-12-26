// What a pavement is laid with, and what lies between two pavings. A street's pavement is its street's: it goes on from tile
// to tile and changes where the street does; a forecourt is laid in one piece. (Until 12-26 a raster of 150 m said which:
// its lines ran through single triangles of the ground, and paler ones lay about in the paving.) Where one ends and the
// next begins lies a row of narrow kerb blocks, flush with both. (DOM-free: the city's workers.)
import { KIND, ROAD as CLASS, TILE, type Border, type Roads, type Street } from './format';
import { hash } from './mesh';
import { boxOf, streetsBy } from './nearness';
import { MARK, type Layer } from './paving';

/** a pavement's looks (`streetFloor.ts` `LAID`): 0, 1 square slabs, 2, 3 small blocks, 4, 5 long slabs, 6, 7 asphalt; the big streets', the middle ones', the lanes' */
const LOOKS = [[4, 5, 2, 0, 4, 3, 5, 4], [2, 0, 4, 1, 3, 5, 0, 2], [0, 1, 6, 0, 2, 6, 7, 1]] as const;
/** dm: how far from a street's edge a kerb may lie to be its own */
const OWN = 60;

/** which look the pavement at a kerb has (cm from the tile's corner; `x`, `z`: that corner, m), by the street it runs along; −1: no street there */
export function looksBy(roads: Roads, x: number, z: number): (px: number, pz: number) => number {
  const X = x * 10, Z = z * 10, side = TILE * 10, list: Street[] = [];
  for (const i of streetsBy(roads, x, z, 600)) {
    const s = roads.streets[i], b = boxOf(s), r = Math.max(s.l, s.r) + OWN;
    if (s.level === 0 && s.cls > CLASS.walk && b[0] < X + side + r && b[1] < Z + side + r && b[2] > X - r && b[3] > Z - r) list.push(s);
  }
  return (px, pz) => {
    const u = X + px / 10, v = Z + pz / 10;
    let best = OWN, of: Street | null = null;
    for (const s of list) for (let k = 2, q = s.line; k < q.length; k += 2) {
      const ex = q[k] - q[k - 2], ez = q[k + 1] - q[k - 1], dx = u - q[k - 2], dz = v - q[k - 1], t = Math.min(1, Math.max(0, (dx * ex + dz * ez) / (ex * ex + ez * ez || 1)));
      const d = Math.hypot(dx - ex * t, dz - ez * t) - (dx * ez - dz * ex > 0 ? s.l : s.r);
      if (d < best) (best = d), (of = s);
    }
    if (!of) return -1;
    const l = of.line, m = l.length >> 2 << 1;
    // (streets without a name: a few hundred metres of them alike)
    const dice = of.name ? hash(of.name, 3, 7) : hash(Math.floor(l[m] / 2600), Math.floor(l[m + 1] / 2600), 7), looks = LOOKS[of.cls >= CLASS.secondary ? 0 : of.cls >= CLASS.tertiary ? 1 : 2];
    return looks[Math.floor(dice * looks.length)];
  };
}

const bit = (...k: number[]) => k.reduce((s, v) => s | (1 << v), 0);
/** laid in pieces; … and what can lie beside that without a wall between */
const LAID = bit(KIND.pavement, KIND.tiled), BESIDE = bit(KIND.pavement, KIND.tiled, KIND.lot, KIND.tarred, KIND.earth, KIND.green, KIND.wood, KIND.dirt, KIND.gravel, KIND.site);
/** half the row's width (cm) */
const HALF = 6;

/** the rows of kerb blocks: along the borders of what is laid, and where two looks of a pavement meet (`seams`: x0, z0, x1, z1 …, cm) */
export function bands(l: Layer, borders: readonly Border[], seams: readonly number[]) {
  const on = (k: number, of: number) => k < 31 && ((of >> k) & 1) === 1;
  for (const b of borders) {
    if (b.y || b.left === b.right || !((on(b.left, LAID) && on(b.right, BESIDE)) || (on(b.right, LAID) && on(b.left, BESIDE)))) continue;
    l.strip(b.pts, b.closed, -HALF, HALF, BESIDE, MARK.band, 0, 0.32);
  }
  for (let i = 0; i < seams.length; i += 4) {
    const [ax, az, bx, bz] = seams.slice(i, i + 4), L = Math.hypot(bx - ax, bz - az);
    if (L < 40) continue;
    // (each goes on a little: at a bend between two of them no corner stays open)
    const ex = ((bx - ax) / L) * 4, ez = ((bz - az) / L) * 4;
    l.strip([ax - ex, az - ez, bx + ex, bz + ez], false, -HALF, HALF, LAID, MARK.band, 0, 0.32 + 0.01 * ((i / 4) % 3), 0, false);
  }
}
