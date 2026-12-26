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
  /** writes a cell of the signs' pictures on the wall: its region and number, its middle along the wall, its foot, `w` × `h` m, how weathered */
  note?(region: 'E' | 'A' | 'Y', i: number, u: number, y: number, w: number, h: number, wear: number): void;
}
const HOSES = ['#2f6f56', '#2f5f8f', '#3a7d5f', '#8a8f8c'], TINS = ['#a8aba6', '#8f9d97', '#7f8b93', '#b3a58c', '#9a8f86'], CASES = ['#ffffff', '#f6f3e8', '#ece7d8', '#dcd9cf'];
/** what is written on a lane's walls (`Y`, `signs.ts`): before homes, before the backs of shops */
const HOMES = [18, 18, 14, 21, 14, 19, 20, 17, 22], YARDS = [17, 17, 5, 18, 22, 22, 19, 20, 4], TUBES = ['#d6d2c4', '#a9aba8', '#8c8f8e', '#e8e4d6'];
const HALF = Math.PI / 2;

/** a run upwards or, `lying`, along the wall, in pieces of a metre */
function line(r: Relief, f: Plane, part: Part, u: number, y: number, long: number, lying: boolean, p: Put) {
  if (long < 0.08) return;
  const n = Math.max(1, Math.round(long / 1.1)), h = long / n;
  for (let k = 0; k < n; k++) r.on(f, part, lying ? u + k * h : u, lying ? y : y + k * h, 0, { ...p, sy: h, ...(lying && { lean: -HALF }) });
}

/** where a run along the wall at `y` has room: from, to (m), none shorter than `least`; downpipes it passes under */
function along(f: Plane, y: number, clear: Lane['clear'], taken: readonly Rect[], least: number) {
  const out: [number, number][] = [], pipes = taken.filter(([a, z, p, q]) => z - a < 0.21 && q - p > 1.5);
  const free = (a: number, z: number) => clear(a, z, y - 0.09, y + 0.09) || (pipes.some(([p, q]) => q > a && p < z) && pipes.every(([p, q]) => q <= a || p >= z || ((p < a + 0.02 || clear(a, p - 0.01, y - 0.09, y + 0.09)) && (q > z - 0.02 || clear(q + 0.01, z, y - 0.09, y + 0.09)))));
  for (let a = 0.07, u = a; u < f.L; u += 0.4) if (u + 0.42 >= f.L - 0.07 || !free(Math.max(0.07, u - 0.02), u + 0.42)) {
    const z = u + 0.42 >= f.L - 0.07 && free(Math.max(0.07, u - 0.02), f.L - 0.07) ? f.L - 0.07 : u;
    if (z - a > least) out.push([a, z]);
    a = u + 0.4;
  }
  return out;
}

/** the kitchen's fan or hood with what it has blown on the wall */
export function mouth(r: Relief, f: Plane, u: number, y: number, e: Dice, age: number) {
  const dirt = 0.4 + 0.6 * age;
  if (e.chance(0.6)) r.on(f, 'fan', u, y, 0, { dirt }), e.chance(0.45) && r.on(f, 'eaves', u, y + 0.24, 0, { sx: 0.55, sz: 0.7, tint: '#8d9294', dirt });
  else r.on(f, 'hood', u, y, 0, { tint: '#8d9294', dirt, sx: 1.1, sy: 1.1 });
  r.stain(f, STAIN.soot, u, y - 0.3, 1, 1.5, 0.55 + 0.4 * age), r.stain(f, STAIN.drip, u, y - 0.95, 0.42, 1.4, 0.5 + 0.4 * age);
}

export function lane(r: Relief, { f, l, face, lid, H, age, doors, kitchen, roomy, stands, rare = 0, floor, clear, taken, cap, note }: Lane, e: Dice) {
  const g = (u: number) => floor(u, 0.15), dirt = age * 0.8, over = Math.max(g(0.3), g(f.L / 2), g(f.L - 0.3)), top = Math.min(Math.max(lid, over + 2.95), H - 0.2);
  // (a house on a slope: its zero is the lowest ground round it, this wall may stand a storey higher)
  if (top - over < 1.3 || over - Math.min(g(0.3), g(f.L - 0.3)) > 1.3 || f.L < 1.6) return;
  // ---- what stands on the ground
  for (const { kind, u } of stands) {
    const y = g(u), [w, h] = kind === 'hose' ? [0.36, 1.1] : kind === 'broom' ? [0.32, 1.55] : [0.48, 1.8];
    if (!clear(u - w, u + w, y + 0.05, y + h)) continue;
    r.on(f, kind, u, y, 0.01, { tint: kind === 'hose' ? e.pick(HOSES) : '#ffffff', dirt: 0.35 + dirt }), taken.push([u - w, u + w, -9, y + h]), r.stain(f, STAIN.damp, u, y + 0.25, 1.1, 0.7, 0.4 + 0.5 * age);
  }
  // ---- the bundle over head height, wherever no window is in its way (before homes a tube or two: the black bundle is the telephone company's, where people eat and drink)
  const high = Math.min(top - 0.28, over + e.range(2.75, 3.15)), thick: Part = kitchen && e.chance(0.65) ? 'bundle' : 'conduit', hue = e.pick(TUBES), lines = rare || high < over + 2.3 ? [] : along(f, high, clear, taken, thick === 'bundle' ? Math.max(2.6, f.L * 0.6) : 1.5);
  for (const [a, z] of lines) {
    line(r, f, thick, a, high, z - a, true, { dirt, ...(thick === 'conduit' && { tint: hue }) }), thick === 'conduit' && e.chance(0.5) && line(r, f, 'conduit', a, high - 0.055, z - a, true, { dirt, tint: hue }), r.stain(f, STAIN.under, (a + z) / 2, high - 0.32, z - a, 0.55, 0.35 + 0.3 * age);
    // (it comes out of the wall in a box, or round the corner)
    for (const u of [a, z]) if (u > 0.2 && u < f.L - 0.2) r.on(f, 'pull', u, high, 0, { dirt, sx: 0.8, sy: 0.9, sz: 0.9 }), taken.push([u - 0.1, u + 0.1, high - 0.12, high + 0.12]);
  }
  const joins = (u: number) => lines.some(([a, z]) => u > a && u < z);
  for (const [a, z] of lines) taken.push([a, z, high - 0.1, high + 0.1]);
  const free = (u: number, w: number, from: number, to: number) => {
    // (the highest place over `from` that a box may take without a window or a sign being behind it)
    while (to > from && !clear(u - w, u + w, from, to + 0.12)) to -= 0.12;
    return to > from ? to : null;
  };
  /** a pipe or cables from `y` up to where such a thing goes */
  const ends = (part: Part, u: number, y: number, p: Put) => {
    // (up under the eaves or the coping if the wall is free as far as that, else into the wall under a cover)
    const all = H - y < 9 && clear(u - 0.07, u + 0.07, y + 0.3, H - 0.05), to = all ? H - 0.04 : free(u, 0.1, y + 0.3, top) ?? y + 0.4;
    line(r, f, part, u, y, to - y, false, p), taken.push([u - 0.07, u + 0.07, y, to]);
    if (!all) r.on(f, 'pull', u, to, 0, { dirt, tint: p.tint ?? '#a9aba8', sx: 0.75, sy: 0.75, sz: 1.1 });
  };
  /** a tube from `y` up to the bundle, if nothing is in the way */
  const up = (u: number, y: number) => {
    const joined = joins(u), to = joined ? high : free(u, 0.08, y + 0.15, Math.min(top - 0.1, y + 1.1));
    if (to === null) return;
    if (clear(u - 0.04, u + 0.04, y + 0.05, to - 0.12)) line(r, f, 'conduit', u, y, to - y, false, { dirt, tint: hue }), taken.push([u - 0.05, u + 0.05, y, to]);
    else return;
    if (!joined) r.on(f, 'pull', u, to, 0, { dirt, sx: 0.55, sy: 0.55, sz: 0.6 });
  };
  const meters = (u: number, n: number) => {
    const y = g(u) + 1.78, w = 0.135 * n + 0.03;
    if (y + 0.3 > top || !clear(u - w, u + w, y - 0.4, y + 0.25)) return false;
    for (let k = 0; k < n; k++) r.on(f, 'meter', u + (k - (n - 1) / 2) * 0.27, y, 0, { dirt: age * 0.5 });
    taken.push([u - w, u + w, y - 0.42, y + 0.24]), up(u, y + 0.19), r.stain(f, STAIN.edge, u, y - 0.08, 0.36 + 0.3 * n, 0.95, 0.4);
    return true;
  };
  const gas = (u: number) => void (r.on(f, 'gas', u, g(u) + 0.42, 0, { tint: '#a9a699', dirt: 0.35 + 0.5 * age }), taken.push([u - 0.17, u + 0.17, -9, g(u) + 0.95]), r.stain(f, STAIN.edge, u, g(u) + 0.45, 0.6, 1, 0.45));
  // ---- beside every way in: its meters, and the gas
  let burnt = 0;
  for (const u of doors) {
    const s = e.chance(0.5) ? 1 : -1;
    for (const q of [s, -s]) if (meters(u + q * 0.98, 1)) break;
    for (const q of [-s, s]) if (clear(u + q * 1.05 - 0.17, u + q * 1.05 + 0.17, g(u) + 0.1, g(u) + 0.95)) {
      gas(u + q * 1.05), burnt++;
      break;
    }
  }
  // ---- and along the rest of it a piece every metre or so, never one kind twice running and no more of one than such a house has
  const homes = (face.has & HAS.home) !== 0, L = f.L;
  type Kind = 'cook' | 'meters' | 'loops' | 'gas' | 'tin' | 'unit' | 'pipe' | 'louvre' | 'vent' | 'heater' | 'box' | 'plate' | 'notice' | 'riser';
  // (how many there may be, how often one is, half its width, from where to where over the ground, m)
  const has: Record<Kind, [number, number, number, number, number]> = {
    cook: [kitchen ? 1 + Math.round(L / 7) : 0, 2.4, 0.26, 1.95, 2.5],
    meters: [(homes || kitchen ? 1 : 0) + Math.round(L / 9), 1, 0.3, 1.35, 2.05],
    loops: [rare ? 0 : 1 + Math.round(L / 8), 1.1, 0.23, 1.3, 2.35],
    gas: [(homes ? 1 + Math.floor(L / 8) : kitchen ? 1 : 0) - burnt, 1, 0.17, 0.12, 0.95],
    tin: [rare ? 0 : 1, 0.6, 0.47, 0.25, 1.05],
    unit: [1 + Math.round(L / 5), 1.3, 0.45, 2.3, 3.1],
    pipe: [1 + Math.round(L / 7), 0.9, 0.1, 0.1, top - over],
    louvre: [roomy ? 1 : 0, 0.7, 0.34, 0.5, 1.15],
    vent: [1 + Math.round(L / 3.5), 0.9, 0.11, 1.95, 2.25],
    heater: [homes || kitchen ? 1 + Math.floor(L / 9) : 0, 1, 0.22, 0.85, 1.95],
    box: [1 + Math.round(L / 6), 0.9, 0.17, 1.25, 1.95],
    plate: [note ? 1 : 0, 0.7, 0.17, 1.3, 2.45],
    notice: [note ? 1 + Math.round(L / 6) : 0, 0.8, 0.16, 1.2, 1.75],
    riser: [1 + Math.round(L / 8), 0.7, 0.06, 0.9, top - over],
  };
  let count = 0, last: Kind | null = null;
  for (let u = e.range(0.25, 0.8) + e.range(0, rare); u < L - 0.25; ) {
    const y = g(u);
    let all = 0, kind: Kind | null = null;
    const may: [Kind, number][] = [];
    for (const k of Object.keys(has) as Kind[]) {
      const [n, often, w, y0, y1] = has[k];
      if (n > 0 && k !== last && u + 2 * w < L - 0.08 && y + y1 < top + 0.02 && clear(u, u + 2 * w, y + y0, y + y1)) may.push([k, (all += often)]);
    }
    const at = e.next() * all;
    for (const [k, to] of may) if (!kind && at < to) kind = k;
    if (!kind) {
      u += 0.28;
      continue;
    }
    let w = has[kind][2];
    const m = u + w, hold = (y0: number, y1: number) => void taken.push([u, u + 2 * w, y0, y1]);
    if (kind === 'cook') mouth(r, f, m, y + 2.2, e, age), hold(y + 1.2, y + 2.55);
    else if (kind === 'meters') {
      const n = homes && L > 7 ? 2 + e.int(3) : 1 + e.int(2), wide = 0.135 * n + 0.04;
      if (u + 2 * wide < L - 0.08 && meters(u + wide, n)) w = wide;
      else meters(u + 0.17, 1), (w = 0.17);
    } else if (kind === 'loops') r.on(f, 'loops', m, y + 2.2, 0, { dirt }), up(m, y + 2.29), hold(y + 1.6, y + 2.3);
    else if (kind === 'gas') gas(m);
    else if (kind === 'tin') r.on(f, 'tin', m, y + (e.chance(0.6) ? 0.42 : 0.75), 0, { tint: e.pick(TINS), dirt, sx: e.range(0.7, 1), sy: e.range(0.7, 1.3) }), hold(-9, y + 1.1), r.stain(f, STAIN.rust, m, y + 0.3, 0.8, 0.8, 0.3 + 0.5 * age);
    // (a unit over the heads of those who pass, its pipes into the wall beside it)
    else if (kind === 'unit') r.on(f, 'bracket', m - 0.03, y + 2.38, 0, { dirt }), r.on(f, 'ac', m - 0.03, y + 2.4, 0.07, { tint: e.pick(CASES), dirt }), hold(y + 1.9, y + 3.1), r.stain(f, STAIN.rust2, m, y + 1.7, 0.5, 1.2, 0.3 + 0.5 * age);
    else if (kind === 'pipe') ends('pipe', m, y + 0.2, { tint: e.chance(0.5) ? l.colour : '#8c9091', dirt }), r.on(f, 'shoe', m, y, 0, { tint: '#8c9091', dirt }), r.on(f, 'clamp', m, y + 1.5, 0, { dirt }), hold(-9, top);
    else if (kind === 'louvre') r.on(f, 'louvre', m, y + 0.82, 0, { tint: '#9a9e9e', dirt }), hold(y + 0.45, y + 1.2);
    else if (kind === 'vent') r.on(f, 'vent', m, y + 2.1, 0, { tint: cap, dirt }), hold(y + 1.95, y + 2.25), r.stain(f, STAIN.drip2, m, y + 1.65, 0.3, 0.8, 0.3 + 0.6 * age);
    else if (kind === 'heater') r.on(f, 'heater', m, y + 1.55, 0, { tint: e.pick(CASES), dirt: 0.2 + dirt }), hold(y + 0.7, y + 1.95), r.stain(f, STAIN.soot, m, y + 1.95, 0.5, 0.8, 0.25 + 0.4 * age), r.stain(f, STAIN.edge, m, y + 1.5, 0.75, 1.1, 0.5);
    else if (kind === 'box') {
      // (a switch box: two or three tubes up from it, one down)
      const y1 = y + e.range(1.4, 1.7), s = e.range(1.1, 1.6), n = 1 + e.int(2);
      r.on(f, 'pull', m, y1, 0, { dirt, tint: e.pick(TUBES), sx: s, sy: s * e.range(1, 1.5), sz: e.range(0.9, 1.4) });
      for (let k = 0; k < n; k++) up(m + (k - (n - 1) / 2) * 0.07, y1 + 0.13 * s);
      hold(y + 1.2, y + 2);
      if (e.chance(0.4)) line(r, f, 'conduit', m, y + 0.05, y1 - y - 0.12, false, { dirt, tint: hue }), hold(-9, y + 1.2);
      r.stain(f, STAIN.drip, m, y1 - 0.5, 0.3, 0.8, 0.25 + 0.4 * age);
    } else if (kind === 'riser') {
      // (cables that go up the wall in clips, out of a box at a man's height)
      const y1 = y + e.range(1, 1.9);
      ends('cables', m, y1, { dirt }), r.on(f, 'pull', m, y1 - 0.05, 0, { dirt, sx: 0.7, sy: 0.8, sz: 0.7 }), hold(y1 - 0.2, top);
    } else if (kind === 'plate') {
      const y0 = y + e.range(1.35, 1.6);
      enamel(note!, m, y0, e), hold(y0 - 0.05, y0 + 0.9), r.stain(f, STAIN.rust, m, y0 - 0.3, 0.35, 0.7, 0.3 + 0.5 * age);
    } else {
      const y0 = y + e.range(1.3, 1.5), i = e.pick(homes ? HOMES : YARDS), s = i === 22 ? e.range(0.14, 0.28) : e.pick([0.21, 0.297]);
      note!('Y', i, m, y0, s, s, 0.6 + 0.4 * e.next()), hold(y0 - 0.02, y0 + 0.32);
    }
    has[kind][0]--, (last = kind), count++;
    u += 2 * w + e.range(0.12, 0.75) + (rare && e.range(0.3, 1) * rare);
  }
  return count;
}

/** an advertisement of enamelled iron, thirty summers old */
function enamel(note: NonNullable<Lane['note']>, u: number, y: number, e: Dice) {
  const tall = e.chance(0.6);
  note(tall ? 'E' : 'A', e.int(tall ? 14 : 16), u, y, tall ? 0.31 : 0.33, tall ? 0.83 : 0.66, 0.75 + 0.25 * e.next());
}

/** a kitchen's flue of sheet iron, `s` m wide: out of the wall from `from` on, flange after flange on brackets, `over` m past the wall's top, with what drips and blows from it */
export function flue(r: Relief, f: Plane, u: number, from: number, s: number, to: number, dirt: number) {
  const k = s / 0.4, y = from + 0.75 * k, n = Math.max(1, Math.round((to - y) / 1.1)), h = (to - y) / n, own = { dirt, sx: k, sz: k };
  r.on(f, 'elbow', u, y, 0, { ...own, sy: k });
  for (let j = 0; j < n; j++) r.on(f, 'iron', u, y + j * h, 0, { ...own, sy: h });
  r.on(f, 'cowl', u, to, 0, own);
  r.stain(f, STAIN.soot, u, from - 0.35, s + 0.8, 1.6, 0.7), r.stain(f, STAIN.drip, u + 0.05, from - 0.8, s, 1.5, 0.8);
}

/**
 * Over the shops of a lane: from their sign band up to the first windows. What the room behind blows out goes up here in sheet iron, the telephone company's bundle lies on the band from one end
 * to the other and goes up at its end, units hang one beside the other, and between them hoods, boxes, coils and what is left of other people's signs.
 */
export function overhead(r: Relief, { f, l, H, age, kitchen, clear, taken, cap, note }: Pick<Lane, 'f' | 'l' | 'H' | 'age' | 'kitchen' | 'clear' | 'taken' | 'cap' | 'note'>, e: Dice) {
  const from = l.ground + 0.3, top = Math.min(H - 0.25, l.ground + 3.6), dirt = age * 0.9, L = f.L, hue = e.pick(TUBES);
  if (top - from < 0.7 || L < 1.6) return;
  // ---- the kitchen's flue, on a pier between the windows, up over the roof
  if (kitchen && e.chance(0.75)) {
    const s = e.range(0.3, 0.44), half = s / 2 + 0.08, want = e.range(half + 0.1, L - half - 0.1);
    const u = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.4, -1.4, 2, -2, 2.6, -2.6].map((q) => want + q).find((q) => clear(q - half, q + half, from, H));
    if (u !== undefined) flue(r, f, u, from + 0.06, s, H + 0.7, dirt), taken.push([u - half, u + half, from, H + 1]);
  }
  // ---- the bundle on the band
  const low = from + 0.12, much = e.chance(0.35 + 0.4 * Math.min(1, l.life));
  if (much) for (const [a, z] of along(f, low, clear, taken, Math.max(2.4, L * 0.7))) {
    line(r, f, 'bundle', a, low, z - a, true, { dirt }), taken.push([a, z, low - 0.1, low + 0.12]);
    const u = e.chance(0.5) ? a + 0.12 : z - 0.12;
    r.on(f, 'pull', u, low + 0.06, 0, { dirt, sx: 0.9, sy: 1.1 });
    if (clear(u - 0.05, u + 0.05, low + 0.2, top)) line(r, f, 'cables', u, low + 0.15, top - low - 0.15, false, { dirt }), taken.push([u - 0.08, u + 0.08, low, top]);
  }
  // ---- and what hangs between that and the windows
  type Kind = 'fan' | 'unit' | 'loops' | 'box' | 'vent' | 'plate' | 'hood' | 'tubes';
  const has: Record<Kind, [number, number, number, number]> = { fan: [kitchen ? 1 + Math.round(L / 6) : 0, 1.6, 0.27, 0.62], unit: [1 + Math.round(L / 3), 1.7, 0.46, 0.8], loops: [1 + Math.round(L / 6), 1, 0.23, 0.72], box: [2 + Math.round(L / 5), 1, 0.15, 0.4], vent: [2, 0.8, 0.12, 0.3], plate: [note ? 1 : 0, 0.8, 0.18, 0.95], hood: [1, 0.7, 0.2, 0.4], tubes: [2, 0.8, 0.1, 0.9] };
  let last: Kind | null = null;
  for (let row = 0, y = low + 0.2; row < 3 && y < top - 0.3; row++, y += 0.95) for (let u = e.range(0.12, 0.7); u < L - 0.3; ) {
    let all = 0, kind: Kind | null = null;
    const may: [Kind, number][] = [];
    for (const k of Object.keys(has) as Kind[]) if (has[k][0] > 0 && k !== last && y + has[k][3] < top + 0.3 && clear(u, u + 2 * has[k][2], y, y + has[k][3])) may.push([k, (all += has[k][1])]);
    const at = e.next() * all;
    for (const [k, to] of may) if (!kind && at < to) kind = k;
    if (!kind) {
      u += 0.3;
      continue;
    }
    const w = has[kind][2], m = u + w;
    if (kind === 'fan') r.on(f, 'fan', m, y + 0.3, 0, { dirt: 0.5 + 0.5 * age }), r.stain(f, STAIN.soot, m, y + 0.05, 1, 1.3, 0.5 + 0.4 * age);
    else if (kind === 'unit') r.on(f, 'bracket', m - 0.03, y + 0.1, 0, { dirt }), r.on(f, 'ac', m - 0.03, y + 0.12, 0.07, { tint: e.pick(CASES), dirt }), line(r, f, 'lagged', m + 0.42, y + 0.25, Math.min(0.9, top - y), false, { tint: '#d8d2c2', dirt }), r.stain(f, STAIN.rust2, m, y - 0.3, 0.5, 0.9, 0.3 + 0.5 * age);
    else if (kind === 'loops') r.on(f, 'loops', m, y + 0.6, 0, { dirt });
    else if (kind === 'box') r.on(f, 'pull', m, y + 0.2, 0, { dirt, tint: e.pick(TUBES), sx: e.range(0.8, 1.5), sy: e.range(0.8, 1.6), sz: e.range(0.7, 1.3) }), line(r, f, 'conduit', m, y + 0.32, Math.max(0.1, top - y - 0.3), false, { dirt, tint: hue }), taken.push([m - 0.05, m + 0.05, y, top]);
    else if (kind === 'vent') r.on(f, 'vent', m, y + 0.15, 0, { tint: cap, dirt }), r.stain(f, STAIN.drip2, m, y - 0.25, 0.3, 0.8, 0.3 + 0.6 * age);
    else if (kind === 'hood') r.on(f, 'hood', m, y + 0.2, 0, { tint: '#8d9294', dirt }), r.stain(f, STAIN.soot, m, y, 0.7, 1, 0.3 + 0.5 * age);
    else if (kind === 'plate') enamel(note!, m, y + 0.05, e);
    else for (let k = 0; k < 2 + e.int(2); k++) line(r, f, k ? 'conduit' : 'lagged', m - 0.06 + 0.055 * k, y, top - y, false, { dirt, tint: k ? hue : '#d8d2c2' });
    taken.push([u, u + 2 * w, y - 0.02, y + has[kind][3]]), has[kind][0]--, (last = kind);
    u += 2 * w + e.range(0.1, 0.8);
  }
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
