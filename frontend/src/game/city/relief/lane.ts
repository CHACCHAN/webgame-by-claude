// What fills the walls of the lanes. Nobody drives through a street of 4 m past bare plaster: there everything a house has no room for inside hangs on its side, a piece every metre or so up to 4 m.
// By the place, not by dice alone: the meters beside the way in, a kitchen's fan where people eat (black under it), one bundle of cables along the wall over head height with a drop to every
// meter, the coil that was left over at its end, a tap with its hose and a broom by the back door, a sheet of tin where a window was. All of it records of `parts.ts`: nothing goes into the tile's mesh.
// What stands on the ground (`laneStands`, `homes.ts`) is kept free of loose things at every quality. DOM-free, in the city's workers.
import { HAS } from '../fronts';
import type { LaneStand } from '../homes';
import type { Look } from '../houses';
import type { Dice } from '../mesh';
import type { Plane } from '../shops';
import type { Rect } from './ribs';
import { STAIN, type Part, type Put, type Relief } from './parts';
import type { Face } from '../houses';

export interface Lane {
  f: Plane;
  l: Look;
  face: Face;
  /** up to where its ground floor goes (m over the zero) */
  lid: number;
  /** the wall's top */
  H: number;
  age: number;
  /** the way in, along the wall (m) */
  doors: readonly number[];
  /** somebody cooks behind it for guests */
  kitchen: boolean;
  /** m between it and what is opposite is enough for a unit on the ground */
  roomy: boolean;
  /** what stands there on the ground */
  stands: readonly LaneStand[];
  /** no lane: a side wall that looks on a wider street or a yard; m of bare wall more between two pieces (0 in a lane) */
  rare?: number;
  floor(u: number, o: number): number;
  /** nothing there yet: no window, no sign, nothing of `taken` */
  clear(u0: number, u1: number, y0?: number, y1?: number): boolean;
  taken: Rect[];
  cap: string;
}
const HOSES = ['#2f6f56', '#2f5f8f', '#3a7d5f', '#8a8f8c'], TINS = ['#a8aba6', '#8f9d97', '#7f8b93', '#b3a58c', '#9a8f86'], CASES = ['#ffffff', '#f6f3e8', '#ece7d8', '#dcd9cf'];
const HALF = Math.PI / 2;

/** a run upwards or, `lying`, along the wall, in pieces of a metre */
function line(r: Relief, f: Plane, part: Part, u: number, y: number, long: number, lying: boolean, p: Put) {
  if (long < 0.08) return;
  const n = Math.max(1, Math.round(long / 1.1)), h = long / n;
  for (let k = 0; k < n; k++) r.on(f, part, lying ? u + k * h : u, lying ? y : y + k * h, 0, { ...p, sy: h, ...(lying && { lean: -HALF }) });
}

/** the kitchen's fan or hood with what it has blown on the wall */
export function mouth(r: Relief, f: Plane, u: number, y: number, e: Dice, age: number) {
  const dirt = 0.4 + 0.6 * age;
  if (e.chance(0.6)) r.on(f, 'fan', u, y, 0, { dirt }), e.chance(0.45) && r.on(f, 'eaves', u, y + 0.24, 0, { sx: 0.55, sz: 0.7, tint: '#8d9294', dirt });
  else r.on(f, 'hood', u, y, 0, { tint: '#8d9294', dirt, sx: 1.1, sy: 1.1 });
  r.stain(f, STAIN.soot, u, y - 0.3, 1, 1.5, 0.55 + 0.4 * age), r.stain(f, STAIN.drip, u, y - 0.95, 0.42, 1.4, 0.5 + 0.4 * age);
}

export function lane(r: Relief, { f, l, face, lid, H, age, doors, kitchen, roomy, stands, rare = 0, floor, clear, taken, cap }: Lane, e: Dice) {
  const g = (u: number) => floor(u, 0.15), dirt = age * 0.8, over = Math.max(g(0.3), g(f.L / 2), g(f.L - 0.3)), top = Math.min(lid, H - 0.2);
  if (over > 1.6 || f.L < 1.6) return;
  // ---- what stands on the ground
  for (const { kind, u } of stands) {
    const y = g(u), [w, h] = kind === 'hose' ? [0.36, 1.1] : kind === 'broom' ? [0.32, 1.55] : [0.48, 1.8];
    if (!clear(u - w, u + w, y + 0.05, y + h)) continue;
    r.on(f, kind, u, y, 0.01, { tint: kind === 'hose' ? e.pick(HOSES) : '#ffffff', dirt }), taken.push([u - w, u + w, -9, y + h]), r.stain(f, STAIN.damp, u, y + 0.25, 1.1, 0.7, 0.4 + 0.5 * age);
  }
  // ---- the bundle over head height, wherever no window is in its way
  const high = Math.min(top - 0.28, over + e.range(2.75, 3.15)), lines: [number, number][] = [];
  if (!rare && high > over + 2.3) for (let a = 0.12, u = a; u < f.L; u += 0.4) if (!clear(Math.max(0.07, u - 0.02), Math.min(f.L - 0.07, u + 0.42), high - 0.09, high + 0.09) || u + 0.42 >= f.L - 0.07) {
    const z = Math.min(u, f.L - 0.12);
    if (z - a > 1.2) lines.push([a, z]);
    a = u + 0.4;
  }
  const thick: Part = e.chance(0.3 + 0.5 * Math.min(1, l.life + (kitchen ? 0.3 : 0))) ? 'bundle' : 'conduit', hue = e.pick(['#d6d2c4', '#a9aba8', '#8c8f8e', '#ffffff']);
  for (const [a, z] of lines) line(r, f, thick, a, high, z - a, true, { dirt, ...(thick === 'conduit' && { tint: hue }) }), thick === 'conduit' && e.chance(0.5) && line(r, f, 'conduit', a, high - 0.055, z - a, true, { dirt, tint: hue }), r.stain(f, STAIN.under, (a + z) / 2, high - 0.32, z - a, 0.55, 0.35 + 0.3 * age);
  const joins = (u: number) => lines.some(([a, z]) => u > a && u < z);
  for (const [a, z] of lines) taken.push([a, z, high - 0.1, high + 0.1]);
  /** a tube from `y` up to the bundle, if nothing is in the way */
  const up = (u: number, y: number) => {
    const to = joins(u) ? high : Math.min(top - 0.1, y + 1.1);
    if (clear(u - 0.04, u + 0.04, y + 0.05, to - 0.12)) line(r, f, 'conduit', u, y, to - y, false, { dirt, tint: hue }), taken.push([u - 0.05, u + 0.05, y, to]);
    if (!joins(u)) r.on(f, 'pull', u, to, 0, { dirt, sx: 0.55, sy: 0.55, sz: 0.6 });
  };
  const meters = (u: number, n: number) => {
    const y = g(u) + 1.78, w = 0.135 * n + 0.03;
    if (y + 0.3 > top || !clear(u - w, u + w, y - 0.4, y + 0.25)) return false;
    for (let k = 0; k < n; k++) r.on(f, 'meter', u + (k - (n - 1) / 2) * 0.27, y, 0, { dirt: age * 0.5 });
    taken.push([u - w, u + w, y - 0.42, y + 0.24]), up(u, y + 0.19), r.stain(f, STAIN.edge, u, y - 0.08, 0.36 + 0.3 * n, 0.95, 0.4);
    return true;
  };
  // ---- beside every way in: its meters, and the gas
  for (const u of doors) {
    const s = e.chance(0.5) ? 1 : -1;
    for (const q of [s, -s]) if (meters(u + q * 0.98, 1)) break;
    for (const q of [-s, s]) if (clear(u + q * 1.05 - 0.17, u + q * 1.05 + 0.17, g(u) + 0.1, g(u) + 0.95)) {
      r.on(f, 'gas', u + q * 1.05, g(u + q * 1.05) + 0.42, 0, { dirt }), taken.push([u + q * 1.05 - 0.17, u + q * 1.05 + 0.17, -9, g(u) + 0.95]);
      break;
    }
  }
  // ---- and along the rest of it a piece every metre or so
  let cooked = 0, count = 0;
  for (let u = e.range(0.25, 0.8) + e.range(0, rare); u < f.L - 0.25; ) {
    const k = e.next(), y = g(u), put = (w: number, y0: number, y1: number) => clear(u, u + 2 * w, y0, y1) && u + 2 * w < f.L - 0.08 && y1 < top + 0.02;
    let w = 0.12;
    if (kitchen && cooked < 1 + f.L / 7 && k < 0.24 && put(0.26, y + 1.95, y + 2.5)) (w = 0.26), mouth(r, f, u + w, y + 2.2, e, age), taken.push([u, u + 2 * w, y + 1.2, y + 2.55]), cooked++;
    else if (k < 0.4 && put(0.3, y + 1.35, y + 2.05)) {
      const n = (face.has & HAS.home) !== 0 || kitchen ? 1 + e.int(3) : 1;
      (w = 0.135 * n + 0.04), meters(u + w, n);
    } else if (!rare && k < 0.52 && put(0.23, y + 1.3, y + 2.35)) (w = 0.23), r.on(f, 'loops', u + w, y + 2.2, 0, { dirt }), up(u + w, y + 2.29), taken.push([u, u + 2 * w, y + 1.6, y + 2.3]);
    else if (k < 0.62 && put(0.17, y + 0.12, y + 0.95)) (w = 0.17), r.on(f, 'gas', u + w, y + 0.42, 0, { dirt }), taken.push([u, u + 2 * w, -9, y + 0.95]);
    else if (!rare && k < 0.7 && put(0.47, y + 0.25, y + 1.05)) {
      const low = e.chance(0.6);
      (w = 0.47), r.on(f, 'tin', u + w, y + (low ? 0.42 : 0.75), 0, { tint: e.pick(TINS), dirt, sx: e.range(0.7, 1), sy: e.range(0.7, 1.3) }), taken.push([u, u + 2 * w, -9, y + 1.1]), r.stain(f, STAIN.rust, u + w, y + 0.3, 0.8, 0.8, 0.3 + 0.5 * age);
    } else if (k < 0.8 && put(0.45, y + 2.3, y + 3.1) && lid - y > 3.2) {
      // (a unit over the heads of those who pass, its pipes into the wall beside it)
      (w = 0.45), r.on(f, 'bracket', u + w - 0.03, y + 2.38, 0, { dirt }), r.on(f, 'ac', u + w - 0.03, y + 2.4, 0.07, { tint: e.pick(CASES), dirt }), taken.push([u, u + 2 * w, y + 1.9, y + 3.1]), r.stain(f, STAIN.rust2, u + w, y + 1.7, 0.5, 1.2, 0.3 + 0.5 * age);
    } else if (k < 0.88 && put(0.1, y + 0.1, top)) (w = 0.1), line(r, f, 'pipe', u + w, y + 0.2, top - y - 0.2, false, { tint: e.chance(0.5) ? l.colour : '#8c9091', dirt }), r.on(f, 'shoe', u + w, y, 0, { tint: '#8c9091', dirt }), r.on(f, 'clamp', u + w, y + 1.5, 0, { dirt }), taken.push([u, u + 2 * w, -9, top]);
    else if (k < 0.93 && roomy && put(0.34, y + 0.5, y + 1.15)) (w = 0.34), r.on(f, 'louvre', u + w, y + 0.82, 0, { tint: '#9a9e9e', dirt }), taken.push([u, u + 2 * w, y + 0.45, y + 1.2]);
    else if (put(0.11, y + 1.95, y + 2.25)) r.on(f, 'vent', u + w, y + 2.1, 0, { tint: cap, dirt }), taken.push([u, u + 2 * w, y + 1.95, y + 2.25]), r.stain(f, STAIN.drip2, u + w, y + 1.65, 0.3, 0.8, 0.3 + 0.6 * age);
    else {
      u += 0.28;
      continue;
    }
    count++, (u += 2 * w + e.range(0.12, 0.75) + (rare && e.range(0.3, 1) * rare));
  }
  return count;
}

export interface Years {
  /** mortar, sprayed paint or cast concrete, not tiles, sheets or glass */
  rendered: boolean;
  /** a lane, or a wall nobody looks after */
  close: boolean;
  age: number;
  windows: readonly { u0: number; u1: number; y0: number }[];
  floor(u: number, o: number): number;
  clear(u0: number, u1: number, y0: number, y1: number): boolean;
}
/** what years leave on a wall that is seen from near: cracks from the windows' corners, where it moves; mended places; the glue of bills; green at the foot where no sun dries it (+z is south) */
export function years(r: Relief, f: Plane, { rendered, close, age, windows, floor, clear }: Years, e: Dice) {
  if (rendered) for (const { u0, u1, y0 } of windows) {
    const k = e.next(), w = e.range(0.7, 1.3), h = w * e.range(1, 1.5), u = e.chance(0.5) ? u1 + w * 0.36 : u0 - w * 0.36, y = y0 - h * 0.44;
    if (k < (age - 0.2) * 0.45 && y0 < 11 && u - w / 2 > 0.04 && u + w / 2 < f.L - 0.04) r.stain(f, STAIN.crack, u, y, w, h, 0.45 + 0.5 * age);
  }
  for (let k = 0, n = Math.ceil(f.L / 4); k < n; k++) {
    const w = e.range(0.45, 1.25), h = e.range(0.4, 1), u = e.range(w / 2 + 0.08, Math.max(w / 2 + 0.09, f.L - w / 2 - 0.08)), g = floor(u, 0.15), y = g + e.range(0.5, close ? 3.3 : 5) + h / 2, some = e.next(), much = e.range(0.45, 1);
    if (rendered && some < (close ? 0.55 : 0.3) * (0.35 + age) && u + w / 2 < f.L - 0.04 && clear(u - w / 2, u + w / 2, y - h / 2, y + h / 2)) r.stain(f, STAIN.patch, u, y, w, h, much);
    const v = e.range(0.7, Math.max(0.71, f.L - 0.7)), pasted = e.next();
    if (close && pasted < 0.22 && v < f.L - 0.65 && clear(v - 0.55, v + 0.55, floor(v, 0.15) + 1.05, floor(v, 0.15) + 1.95)) r.stain(f, STAIN.bills, v, floor(v, 0.15) + 1.5, 1.2, 1.15, much);
  }
  const shade = (f.nz < 0.25 ? 1 : 0.35) * (close ? 1 : 0.7);
  for (let k = 0, n = Math.max(1, Math.round(f.L / 2)), w = f.L / n; k < n; k++) {
    const much = age * shade * e.range(-0.2, 1.1), h = e.range(0.5, 1.5);
    if (much > 0.12) r.stain(f, STAIN.algae, (k + 0.5) * w, floor((k + 0.5) * w, 0.1) - 0.06 + h / 2, w, h, much);
  }
}
