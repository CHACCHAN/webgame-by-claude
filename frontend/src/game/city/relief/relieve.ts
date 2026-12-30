// What sticks out of the houses, near the player at quality ultra: the same doors, yards, galleries, balconies and stairs as
// `homes.ts` gives them (the same dice in the same order, so what one runs into is the same for everybody), but made of the
// parts of `parts.ts`, and with all that only shows close to: units on their brackets with their taped pipes, vents, meters,
// sills, boards between two flats' balconies, washing, gutters, copings, wires from the pole; and what rain and rust have
// left under them (`STAIN`). Where a thing stands follows how such houses are built: a unit beside the window of the room it
// cools, its pipes to a hole under the ceiling; a downpipe under the gutter's end; a balcony's board where one flat ends.
// Dice that `homes.ts` does not throw come from a set of their own (`e`). DOM-free, runs in the city's workers.
import { KIND, USE, type Building, type Wall } from '../format';
import { CLAD } from '../cladding';
import { FRONT, FRONTS, GALLERY, HAS, SKIN } from '../fronts';
import { LEAF, bush, floorOf, groundUnit, groundUnits, laneStands, narrow, stairsFrom, potted, storeysUnder, windows, type HomeOut, type Land, type Plan, type Side } from '../homes';
import { pack565, type Face, type Look } from '../houses';
import { Dice, STUFF, hash, outer, paint, type Paint } from '../mesh';
import { Plane, glow } from '../shops';
import { CASE, MAKE } from '../signs';
import { serviceStep } from '../doorThresholds';
import { free, pillar, slab } from './masonry';
import { flue, lane, overhead, years, type Lane } from './lane';
import { STAIN, type Part, type Put, type Relief, type Lamps } from './parts';
import { ribs, ribsOf, turns, type Rect } from './ribs';

export interface ReliefOut extends HomeOut {
  corner?: readonly [number, number];
  relief: Relief;
  /** where a wire from the street's pole may take hold (`HOOK` numbers each: `drops.ts`) */
  hooks: number[];
  /** where a cable over a lane may (`TIE` numbers each: `lines.ts`) */
  ties: number[];
}

const HALF = Math.PI / 2;
/** half of what a house's door takes of its wall, with its frame (m) */
const DOOR = 0.56;
const ALU = '#8f9496', BRONZE = '#4a403a', BLACK = '#2a2c2e', WHITE = '#e4e3dd', IVORY = '#d8d5c8', GREY = '#8c9091', BROWN = '#6b594b', STEEL = '#8d9294';
const CASES = ['#ffffff', '#f6f3e8', '#ece7d8', '#ffffff', '#dcd9cf', '#cfd1cf'], CLOTHS = ['#f4f3ef', '#dfe6ee', '#5b6b86', '#e9d9cf', '#c9d3c4', '#2f3a4c', '#f4f3ef', '#b98f8a', '#d9d3b8'], DOORS = ['#4a3222', '#5f432c', '#26282a', '#3a2a22', '#777c7e', '#6b4a30', '#343f38'];
const CONCRETE = paint('#a9a59b', STUFF.concrete), COPE = paint('#96938b', STUFF.concrete);
/** a tube under a gallery's roof; the same with a warm one in it */
const COOL: Paint = [0.93, 0.98, 1, STUFF.lamp], WARM = [1, 0.78, 0.54];
const lampsOf = (f: Plane, face: Face): Lamps => ({ bay: f.L / face.bays, level: hash(face.seed, 92), warm: hash(face.seed, 91) >= 0.62 });
/** what a garden's wall is laid with, and its colours */
const LAID: readonly (readonly [number, readonly string[]])[] = [[CLAD.longs, ['#7f5c4c', '#8f735e', '#80746a', '#a28c74']], [CLAD.brick, ['#805a4b', '#a18770', '#84786c']], [CLAD.slab, ['#a9a59b', '#8d8a84', '#c5c0b4']], [CLAD.granite, ['#8f8b88', '#a9a39c']]];

/** how old it looks, 0 … 1 */
export const ageOf = (b: Building, l: Look) => Math.min(1, Math.max(0.05, 0.15 + 0.75 * hash(l.seed, 61) + (b.build === 0 ? 0.12 : 0) - (l.storeys > 12 ? 0.35 : 0)));

/** the caps over a house's air holes: steel, plastic, or painted as its walls */
const capOf = (l: Look) => [STEEL, '#b9bcbc', IVORY, l.colour, l.colour, '#7a736a'][Math.floor(hash(l.seed, 71) * 6)];

/** a run of a part made by the metre (`step` m), in whole pieces */
function run(r: Relief, f: Plane, part: Part, u0: number, u1: number, y: number, o: number, p: Put = {}, step = 1) {
  if (u1 - u0 < 0.12) return;
  const n = Math.max(1, Math.round((u1 - u0) / step)), w = (u1 - u0) / n;
  for (let k = 0; k < n; k++) r.on(f, part, u0 + (k + 0.5) * w, y, o, { ...p, sx: w / step });
}
/** a run of it upwards */
function rise(r: Relief, f: Plane, part: Part, u: number, y0: number, y1: number, o: number, p: Put = {}, step = 1.5) {
  if (y1 - y0 < 0.06) return;
  const n = Math.max(1, Math.round((y1 - y0) / step)), h = (y1 - y0) / n;
  for (let k = 0; k < n; k++) r.on(f, part, u, y0 + k * h, o, { ...p, sy: h });
}
/** a run of it along the wall, lying down (what is made upright) */
function lay(r: Relief, f: Plane, part: Part, u0: number, u1: number, y: number, o: number, p: Put = {}, step = 1.5) {
  if (u1 - u0 < 0.1) return;
  const n = Math.max(1, Math.round((u1 - u0) / step)), w = (u1 - u0) / n;
  for (let k = 0; k < n; k++) r.on(f, part, u0 + k * w, y, o, { ...p, sy: w, lean: -HALF });
}
/** the two ends of what stands `deep` m out of a wall between u0 and u1, as walls of their own (u runs outwards on the left one, inwards on the right) */
const ends = (f: Plane, u0: number, u1: number, deep: number): [Plane, Plane] => [
  new Plane(f.x(u0, deep), f.z(u0, deep), f.x(u0), f.z(u0), f.zero, deep), new Plane(f.x(u1), f.z(u1), f.x(u1, deep), f.z(u1, deep), f.zero, deep),
];

/** a downpipe from under the eaves (or out of the parapet) to the ground, with its clamps */
function downpipe(r: Relief, f: Plane, u: number, y0: number, y1: number, tint: string, dirt: number, neck: number, foot: boolean) {
  let top = y1;
  if (neck > 0) (top = y1 - 0.4 * neck), r.on(f, 'swan', u, top, 0, { tint, dirt, sy: neck, sz: neck });
  else r.on(f, 'pull', u, y1 - 0.12, 0, { tint, dirt, sx: 0.9, sy: 1.1, sz: 1.15 });
  const from = foot ? y0 + 0.2 : y0;
  if (foot) r.on(f, 'shoe', u, y0, 0, { tint, dirt });
  const n = Math.max(1, Math.round((top - from) / 2.3)), h = (top - from) / n;
  for (let k = 0; k < n; k++) {
    r.on(f, 'pipe', u, from + k * h, 0, { tint, dirt, sy: h });
    if (k) r.on(f, 'clamp', u, from + k * h, 0, { tint, dirt });
  }
}

/** a room's unit: on the ground or a floor, its pipes up behind a cover to a hole under the ceiling */
function unit(r: Relief, f: Plane, u: number, y: number, o: number, e: Dice, age: number, up: number | null, at = u + 0.42) {
  const tint = e.pick(CASES), dirt = age * e.range(0.3, 1);
  r.on(f, 'ac', u, y, o, { tint, dirt });
  if (up === null) return;
  if (e.chance(0.55)) rise(r, f, 'duct', at, y + 0.3, up, 0, { tint: e.chance(0.7) ? '#f3f0e6' : tint, dirt: dirt * 0.8 }), r.on(f, 'ductend', at, up + 0.02, 0, { tint: '#f3f0e6', dirt: dirt * 0.8 });
  else rise(r, f, 'lagged', at, y + 0.12, up, 0, { tint: '#efeadd', dirt }), r.on(f, 'ductend', at, up + 0.02, 0, { tint: '#efeadd', dirt });
}
/** one hung on a wall; `up`: where its pipes go in */
function hungUnit(r: Relief, f: Plane, u: number, y: number, e: Dice, age: number, up: number, at = u + 0.47) {
  const dirt = age * e.range(0.4, 1);
  r.on(f, 'bracket', u, y, 0, { dirt }), r.on(f, 'ac', u, y, 0.07, { tint: e.pick(CASES), dirt });
  rise(r, f, 'lagged', at, y + 0.1, up, 0, { tint: '#efeadd', dirt }), r.on(f, 'ductend', at, up + 0.02, 0, { tint: '#e9e4d6', dirt });
  r.stain(f, STAIN.edge, u, y + 0.3, 1.25, 1, 0.5), age > 0.35 && r.stain(f, e.chance(0.5) ? STAIN.rust : STAIN.rust2, u + e.range(-0.3, 0.3), y - 0.75, 0.5, 1, age * 0.7);
}

const breast = (face: Face, own: boolean, colour: string, bays: number): Face => own
  ? { ...face, bays, storeys: 0, has: HAS.blank }
  : { front: FRONT.blank, seed: face.seed, bays, storeys: 0, ground: face.ground, storey: face.storey, has: HAS.blank | (SKIN.sprayed * HAS.skin), colour: pack565(colour) };

interface Style {
  kind: 'solid' | 'half' | 'glass' | 'bars' | 'slats' | 'ornate' | 'mixed';
  metal: string;
  pane: string;
  /** the breast wall is clad as the house, or painted */
  own: boolean;
  colour: string;
  slab: Paint;
  /** a roof over the uppermost */
  roof: boolean;
  pipe: string;
}
function styleOf(l: Look, age: number): Style {
  const q = new Dice(l.seed * 131 + 7), k = q.next(), old = age > 0.55;
  const kind = old ? (k < 0.3 ? 'solid' : k < 0.56 ? 'half' : k < 0.74 ? 'ornate' : k < 0.92 ? 'bars' : 'mixed') : k < 0.18 ? 'solid' : k < 0.3 ? 'half' : k < 0.58 ? 'glass' : k < 0.7 ? 'bars' : k < 0.84 ? 'slats' : 'mixed';
  const own = q.chance(0.55), colour = q.pick(['#d8d4ca', '#e6e2d8', '#c9c2b4', '#b9b3a8', '#dcd5c6', '#cfc9bf']);
  return { kind, own, colour, metal: q.pick(old ? [WHITE, '#b9b5a8', BRONZE, '#6f7b74', ALU] : [ALU, BRONZE, BRONZE, BLACK, '#c9cbcb']), pane: q.pick(['#e8efee', '#b8c8ca', '#a39a8c', '#c6d2cb', '#8fa0a6']), slab: paint(q.chance(0.6) ? colour : '#b7b3aa', q.chance(0.7) ? STUFF.plaster : STUFF.concrete, 0.95), roof: q.chance(0.6), pipe: q.pick([WHITE, IVORY, GREY, l.colour]) };
}

/** a balcony's edge between u0 and u1 of a wall, `o` m out of it: what one leans on; `y` = the floor */
function edge(out: ReliefOut, f: Plane, s: Style, face: Face, u0: number, u1: number, y: number, o: number, dirt: number, cells: number) {
  const { relief: r, walls, solids } = out, put = { tint: s.metal, dirt };
  const wall = (a: number, e: number, y0: number, y1: number) => {
    walls.add(f.x(e, o), f.z(e, o), f.x(a, o), f.z(a, o), f.zero + y0, f.zero + y1, f.zero + y1, f.zero, a, f.L, breast(face, s.own, s.colour, cells));
    // its back, its top under a cap that stands over a finger's breadth, the nose the rain drips from
    f.box(solids, a, e, y0 + 0.1, y1, o - 0.13, o - 0.004, s.slab, 4), f.box(solids, a - 0.02, e + 0.02, y1 - 0.012, y1 + 0.028, o - 0.155, o + 0.026, paint(s.kind === 'solid' ? '#a9a8a3' : s.metal, STUFF.metal), 63);
    f.box(solids, a, e, y0 - 0.02, y0 + 0.035, o - 0.05, o + 0.001, s.slab, 63);
  };
  switch (s.kind) {
    case 'solid': return wall(u0, u1, y - 0.19, y + 1.1);
    case 'half': return wall(u0, u1, y - 0.19, y + 0.66), run(r, f, 'halfrail', u0, u1, y + 0.68, o - 0.065, put, 1);
    case 'ornate': return wall(u0, u1, y - 0.19, y + 0.42), run(r, f, 'ornate', u0, u1, y + 0.45, o - 0.065, put, 1);
    default:
  }
  // (a kerb on the slab's edge, the rail on it)
  f.box(solids, u0, u1, y - 0.19, y + 0.07, o - 0.13, o, s.slab, 63);
  if (s.kind === 'mixed' && u1 - u0 > 3) {
    const n = Math.max(1, Math.round((u1 - u0) / 6)), w = (u1 - u0) / n, k = Math.min(1.1, w * 0.22);
    for (let i = 0; i < n; i++) wall(u0 + i * w + (i ? -k : 0), u0 + i * w + k, y - 0.19, y + 1.1), run(r, f, 'glassrail', u0 + i * w + k, u0 + (i + 1) * w - (i < n - 1 ? k : k), y + 0.06, o - 0.065, { ...put, tint: s.pane }, 1.1);
    return wall(u1 - k, u1, y - 0.19, y + 1.1);
  }
  run(r, f, s.kind === 'bars' ? 'rail' : s.kind === 'slats' ? 'slatrail' : 'glassrail', u0, u1, y + 0.05, o - 0.065, s.kind === 'glass' || s.kind === 'mixed' ? { tint: s.pane, dirt } : put, 1);
}

/** what hangs on a balcony or from a wall to dry; y = the floor, `span` its pole */
function washing(r: Relief, f: Plane, u0: number, u1: number, y: number, e: Dice, high: number, dirt: number, wide: boolean) {
  if (u1 - u0 < 1) return;
  for (const u of [u0 + 0.12, u1 - 0.12]) r.on(f, 'arm', u, y + high, 0, { tint: STEEL, dirt });
  r.on(f, 'pole', (u0 + u1) / 2, y + high, 0.62, { sx: u1 - u0 + 0.3, tint: '#d5d8d9' });
  if (e.chance(0.35)) return;
  for (let u = u0 + 0.85; u < u1 - 0.8; u += e.range(1.5, 2.2)) {
    const k = e.next(), part: Part = k < 0.45 && wide ? 'wash1' : k < 0.8 ? 'wash2' : 'wash3';
    r.on(f, part, u, y + high - 0.02, part === 'wash2' ? 0.6 : 0.62, { tint: e.pick(CLOTHS), sx: e.range(0.75, 1) });
  }
}

/** from where to where along a wall something may stand out over all its length: beside the stairs for a fire, where there are any (on the longer side of them), and beside the signs that stand out over the street */
function room(f: Plane, but: readonly [number, number] | null, mast: Side['mast']): [number, number] {
  const right = but !== null && but[0] < f.L - but[1];
  let u0 = right ? but![1] + 0.1 : 0.35, u1 = but && !right ? but[0] - 0.1 : f.L - 0.35;
  if (mast) {
    const u = (mast[0] - f.bx) * f.rx + (mast[1] - f.bz) * f.rz;
    if (u > u0 - 0.4 && u < u1 + 0.4) u - u0 < u1 - u ? (u0 = Math.max(u0, u + 0.42)) : (u1 = Math.min(u1, u - 0.42));
  }
  return [u0, u1];
}
/** how high over the wall's foot something `deep` m out of it has to be: 4.6 m over a carriageway */
const overRoad = (f: Plane, deep: number, land: Land) => ([0.06, 0.5, 0.94].some((k) => land.kind(f.x(f.L * k, deep + 0.1), f.z(f.L * k, deep + 0.1)) === KIND.road) ? land.y(f.x(f.L / 2, deep), f.z(f.L / 2, deep)) - f.zero + 4.6 : -9);
/** … and how the ground lies under it: [the highest, the lowest] */
function groundUnder(f: Plane, u0: number, u1: number, deep: number, land: Land): [number, number] {
  const g = [0.03, 0.35, 0.65, 0.97].map((k) => land.y(f.x(u0 + (u1 - u0) * k, deep), f.z(u0 + (u1 - u0) * k, deep)) - f.zero);
  return [Math.max(...g), Math.min(...g)];
}

/** the balconies of a block of flats along one wall */
function balconies(out: ReliefOut, l: Look, { f, w, face, top: H, mast }: Side, s: Style, age: number, land: Land, but: readonly [number, number] | null) {
  const { relief: r, solids } = out, deep = w.gap >= 4 ? 1.35 : 0.9, rows = storeysUnder(l, H), flats = Math.max(1, Math.round(f.L / (l.bay * 2))), e = new Dice(l.seed * 517 + Math.round(f.x(0) * 10 + f.z(0) * 7)), clear = l.storey - 0.19;
  const [u0, u1] = room(f, but, mast), under = overRoad(f, deep, land);
  if (u1 - u0 < 1) return;
  // (one flat in each storey has the way down in its floor, from storey to storey beside the last: the others break the board to it)
  const piped = Array.from({ length: flats + 1 }, (_, k) => k === 0 || k === flats || e.chance(0.55)), ladder = e.chance(0.75) ? (e.chance(0.5) ? 0 : flats - 1) : -1;
  for (let row = 1; row < rows; row++) {
    const y = floorOf(l, row), last = row === rows - 1, dirt = age * e.range(0.5, 0.9);
    if (y < under) {
      run(r, f, s.kind === 'slats' ? 'slatrail' : 'rail', u0, u1, y + 0.02, 0.1, { tint: s.metal, dirt }), f.box(solids, u0, u1, y - 0.1, y + 0.02, 0, 0.14, s.slab, 63);
      continue;
    }
    // (on a slope the lowest ones come down to the ground: a terrace on its own footing, or there is none in the earth)
    if (row < 3) {
      const [high, deepest] = groundUnder(f, u0, u1, deep, land);
      if (high > y + 0.35) continue;
      if (high > y - 0.95) f.box(solids, u0 + 0.05, u1 - 0.05, deepest - 0.3, y - 0.16, 0, deep - 0.05, CONCRETE);
    }
    f.box(solids, u0 + 0.01, u1 - 0.01, y - 0.17, y, 0, deep - 0.01, s.slab, 63);
    edge(out, f, s, face, u0, u1, y, deep, dirt, flats);
    for (const [i, q] of ends(f, u0, u1, deep).entries()) edge(out, q, s, face, i ? 0 : 0.02, i ? deep - 0.02 : deep, y, 0, dirt, 1);
    r.recess = { floor: y, lid: last && !s.roof ? 99 : y + clear, deep, rim: s.kind === 'solid' ? 1.05 : s.kind === 'half' ? 0.62 : 0.4 };
    if (last && s.roof && H - y > clear * 0.9) f.box(solids, u0 - 0.05, u1 + 0.05, Math.min(H - 0.05, y + l.storey) - 0.15, Math.min(H - 0.05, y + l.storey), 0, deep + 0.05, s.slab, 63);
    for (let k = 0; k < flats; k++) {
      const a = Math.max(u0, (k / flats) * f.L), z = Math.min(u1, ((k + 1) / flats) * f.L);
      if (z - a < 1.6) continue;
      if (a > u0) r.on(f, 'screen', a, y, 0.03, { turn: -HALF, sx: deep - 0.17, sy: Math.min(1.3, (clear - 0.12) / 1.91), dirt: dirt * 0.7 });
      if (row > 1 && k === ladder && y - 0.17 > 2) r.on(f, 'hatch', Math.min(z - 0.5, a + (row % 2 ? 0.8 : 1.9)), y - 0.171, deep * 0.55, { dirt });
      if (piped[k] || (k === 0 && piped[0])) rise(r, f, 'pipe', a + (a > u0 ? 0.09 : 0.15), y, Math.min(H - 0.02, y + l.storey) - 0.17, 0, { tint: s.pipe, dirt });
      const hole = y + Math.min(2.25, clear - 0.2);
      if (e.chance(0.9)) {
        if (deep < 1.2 || e.chance(0.5)) unit(r, f, a + 0.72, y, 0.08, e, age, hole, a + 0.25);
        else {
          // (its back to the board, blowing along the balcony)
          const q = { tint: e.pick(CASES), dirt: age * e.range(0.3, 0.9) };
          r.on(f, 'ac', a + (a > u0 ? 0.09 : 0.2), y, deep * 0.5, { ...q, turn: HALF }), rise(r, f, 'lagged', a + 0.25, y + 0.1, hole, 0, { tint: '#efeadd', dirt }), r.on(f, 'ductend', a + 0.25, hole + 0.02, 0, { tint: '#efeadd', dirt });
        }
      }
      if (z - a > 4.6 && e.chance(0.45)) unit(r, f, z - (k === flats - 1 ? 0.82 : 0.66), y, 0.08, e, age, hole, z - (k === flats - 1 ? 0.25 : 0.17));
      r.on(f, 'vent', a + 0.42, y + Math.min(2.42, clear - 0.12), 0, { tint: capOf(l), dirt });
      if (e.chance(0.42)) washing(r, f, a + 1.05, Math.min(z - 0.4, a + 1.05 + e.range(1.8, 3)), y, e, Math.min(1.85, clear - 0.35), dirt, deep > 1.2);
      else if (e.chance(0.16) && s.kind !== 'ornate') for (let n = 1 + e.int(2), q = a + 1 + e.next(), i = 0; i < n && q < z - 0.6; i++, q += 1.15) r.on(f, 'futon', q, y + 1.13, deep - 0.065, { tint: e.pick(CLOTHS), sx: e.range(0.85, 1) });
      if (f.nz - f.nx * 0.6 > 0.3 && e.chance(0.12)) r.put(DISH, f.x(a + 0.5, deep - 0.02), f.zero + y + 1.05, f.z(a + 0.5, deep - 0.02), -0.77, { dirt });
      // the rain runs down over the edge where the slab is jointed
      if (s.kind !== 'bars' && s.kind !== 'slats') for (let i = 0; i < 2; i++) if (e.chance(0.25 + age * 0.6)) r.stain(f, e.chance(0.5) ? STAIN.drip : STAIN.drip2, e.range(a + 0.4, z - 0.4), y + (s.kind === 'glass' ? -0.06 : 0.3), e.range(0.5, 1.5), s.kind === 'glass' ? 0.25 : e.range(0.5, 0.95), age * e.range(0.35, 0.9), deep + 0.003);
    }
    if (piped[flats]) rise(r, f, 'pipe', u1 - 0.15, y, Math.min(H - 0.02, y + l.storey) - 0.17, 0, { tint: s.pipe, dirt });
    r.recess = null;
  }
}
const DISH = 40;

/**
 * The open gallery on the other side of a block of flats, storey by storey: a door to each flat, a kitchen's window behind its grating, meters or the flush door of the pipes' shaft,
 * a lamp under the ceiling. (What the lamps throw on the wall and the ceiling the facade's shader draws: `gallery` in `facade.ts`.)
 */
function access(out: ReliefOut, l: Look, { f, w, face, shop, top: H, mast }: Side, s: Style, age: number, land: Land, but: readonly [number, number] | null) {
  const { relief: r, solids, walls, glows } = out, deep = w.gap >= 4 ? 1.4 : 1.05, bw = f.L / face.bays, rows = storeysUnder(l, H), e = new Dice(l.seed * 523 + 11), T = GALLERY.slab, [u0, u1] = room(f, but, mast), under = overRoad(f, deep, land);
  if (u1 - u0 < 1.5) return;
  const k0 = e.next(), st: Style = { ...s, kind: k0 < 0.55 ? 'solid' : k0 < 0.7 ? 'half' : k0 < 0.88 ? 'bars' : 'slats' }, shell: Face = { ...face, front: l.front }, door = e.pick(DOORS), shaft = e.chance(0.55), leaf = e.chance(0.5) ? l.colour : '#b9b6ad';
  const lamps = lampsOf(f, face), lamp = lamps.warm ? WARM : COOL.slice(0, 3), home = (face.has & HAS.home) !== 0;
  for (let row = 0; row < rows; row++) {
    const y = floorOf(l, row), lid = Math.min(H - 0.03, row ? y + l.storey : l.ground), c = lid - T, dirt = age * e.range(0.5, 0.9), built = !row || y >= under;
    if (row && !built) run(r, f, 'rail', u0, u1, y + 0.02, 0.1, { tint: st.metal, dirt }), f.box(solids, u0, u1, y - 0.1, y + 0.02, 0, 0.14, s.slab, 63);
    if (row && built) {
      const [high, deepest] = row < 3 ? groundUnder(f, u0, u1, deep, land) : [-9, -9];
      if (high > y + 0.35) continue;
      if (high > y - 0.95) f.box(solids, u0 + 0.05, u1 - 0.05, deepest - 0.3, y - T, 0, deep - 0.05, CONCRETE);
      f.box(solids, u0 + 0.01, u1 - 0.01, y - T, y, 0, deep - 0.01, s.slab, 27);
      walls.ceiling(f, u0 + 0.01, u1 - 0.01, y - T, deep - 0.01, face);
      edge(out, f, st, shell, u0, u1, y, deep, dirt, face.bays);
      for (const [i, q] of ends(f, u0, u1, deep).entries()) edge(out, q, st, shell, i ? 0 : 0.02, i ? deep - 0.02 : deep, y, 0, dirt, 1);
      if (s.kind !== 'bars') for (let u = u0 + 1; u < u1 - 1; u += e.range(2, 5)) if (e.chance(0.3 + age * 0.5)) r.stain(f, e.chance(0.5) ? STAIN.drip : STAIN.drip2, u, y + 0.3, e.range(0.5, 1.5), e.range(0.5, 0.95), age * e.range(0.35, 0.9), deep + 0.003);
    }
    // (a roof over the uppermost)
    if (row === rows - 1 && row && built && lid - y > 2.2) f.box(solids, u0 - 0.04, u1 + 0.04, c, lid, 0, deep + 0.05, s.slab, 27), walls.ceiling(f, u0 - 0.04, u1 + 0.04, c, deep + 0.05, face);
    if (row ? !built : shop) continue;
    if (!home && !row) {
      // (nobody lives down there: its passage has the same lamps, what else is in it `service` says)
      for (let k = 0; k < face.bays; k++) if (k * bw + GALLERY.lamp < u1 - 0.6 && lid - land.y(f.x(k * bw + GALLERY.lamp, 0.5), f.z(k * bw + GALLERY.lamp, 0.5)) + f.zero > 2.3) r.on(f, 'tube', k * bw + GALLERY.lamp, c, GALLERY.out, { tint: lamp }), k % 2 === 0 && glow(glows, f, k * bw + GALLERY.lamp, 0.3, c - 0.1, GALLERY.out, lamp as [number, number, number], 0.3);
      continue;
    }
    r.recess = { floor: y, lid: c, deep, rim: !row ? 0 : st.kind === 'solid' ? 1.05 : st.kind === 'half' ? 0.62 : 0.4, lamps };
    if (lid - y > 2.4) lay(r, f, 'conduit', u0 + 0.05, u1 - 0.05, c - 0.05, 0, { dirt });
    for (let k = 0; k < face.bays; k++) {
      const a = k * bw, u = a + GALLERY.door;
      if (u - 0.55 < u0 || u + 0.55 > u1) continue;
      const g = row ? y : land.y(f.x(u, 0.5), f.z(u, 0.5)) - f.zero + 0.05;
      if (Math.abs(g - y) > 0.45 || g + 2.15 > c) continue;
      if (!row) slab(solids, f, u - 0.55, u + 0.55, g - 0.3, g, 0, 0.75, CONCRETE);
      r.on(f, 'door3', u, g, 0, { tint: door, dirt: dirt * 0.7 }), r.on(f, 'bell', a + 1.5, g + 1.32, 0);
      if (shaft) r.on(f, 'shaft', a + 0.24, g + 0.05, 0, { tint: leaf, dirt: dirt * 0.8 });
      else r.on(f, 'heater', a + 0.24, g + 1.5, 0, { dirt: dirt * 0.6 }), r.on(f, 'gas', a + 0.24, g + 0.5, 0, { dirt: dirt * 0.6 });
      r.on(f, 'vent', a + 2.1, lid - 0.36, 0, { tint: capOf(l), dirt });
      r.on(f, 'tube', a + GALLERY.lamp, c, GALLERY.out, { tint: lamp });
      if (!row && k % 2 === 0) glow(glows, f, a + GALLERY.lamp, 0.3, c - 0.1, GALLERY.out, lamp as [number, number, number], 0.3);
      if (row && k && k % 3 === 0) rise(r, f, 'pipe', a, y, c, deep - 0.24, { tint: s.pipe, dirt });
    }
    r.recess = null;
  }
}

/** Everything that stands out from a building's walls: `dress` (`homes.ts`) out of parts. The dice of `d` are that one's. */
export function relieve(out: ReliefOut, b: Building, l: Look, sides: Side[], plan: Plan | null, land: Land, pitched: { eave: number; long: (f: Plane) => boolean } | null) {
  const d = new Dice(l.seed * 7919 + 13), e = new Dice(l.seed * 6043 + 29), { relief: r } = out, age = ageOf(b, l);
  const frame = d.pick([ALU, BRONZE, BRONZE, BLACK, WHITE]), own = d.pick([WHITE, BROWN, GREY, IVORY]), pipe = e.chance(0.45) ? l.colour : own, old = l.front === FRONT.mortar;
  const cases = d.chance(old ? 0.2 : 0.45), hoods = old && d.chance(0.6), rails = d.chance(0.35), gratings = d.chance(0.5), cooled = plan ? d.range(0.2, 0.6) : l.front === FRONT.small || l.front === FRONT.mixed ? d.range(0.05, 0.4) : 0;
  const gallery = plan && b.use === USE.flats && l.storeys <= 3 && sides[plan.wall].f.L > 6.5 && (b.walls[plan.wall].gap >= 4 || plan.yard >= 1.6) ? plan.wall : -1;
  let balcony = -1;
  if (plan && b.use === USE.house && l.storeys >= 2 && l.storeys <= 3 && d.chance(0.6)) {
    let best = 0.3;
    for (const [i, { f, w }] of sides.entries()) if (w.gap >= 4 && f.L >= 3 && f.nz > best) (best = f.nz), (balcony = i);
    if (balcony < 0 && b.walls[plan.wall].gap >= 4 && sides[plan.wall].f.L >= 3) balcony = plan.wall;
  }
  let stairs = -1;
  if (!plan && l.storeys >= 4 && l.storeys <= 12 && d.chance(0.45)) for (const [i, { f, w, shop, top: H }] of sides.entries()) if (!shop && !w.street && w.gap >= 4 && f.L > 5.5 && storeysUnder(l, H) >= 4 && (stairs < 0 || f.L > sides[stairs].f.L)) stairs = i;
  const style = styleOf(l, age), sparse = !plan && (l.front === FRONT.small || l.front === FRONT.mixed || l.front === FRONT.blank);
  // (a building's own habits: gratings of flats, a rail before the upper windows, a little roof over them)
  const guard: Part | null = e.chance(0.3) ? 'sillrail' : e.chance(0.3) ? 'ornate' : null, barred = e.chance(0.7), small = l.front === FRONT.small, roofs = small && e.chance(0.2), depth = ribsOf(l);
  let hook = 0;
  for (const [i, side] of sides.entries()) {
    const { f, w, face, shop, top: H } = side, floor = (u: number, o: number) => land.y(f.x(u, o), f.z(u, o)) - f.zero;
    if (w.gap < 2 || f.L < 1.3) continue;
    const busy: [number, number][] = [], free = (a: number, z: number) => a > 0.05 && z < f.L - 0.05 && busy.every(([p, q]) => z < p || a > q);
    if (plan?.wall === i) busy.push([plan.u - 0.95, plan.u + 0.95]);
    const stands = laneStands(b, l, f, w, shop, plan?.wall === i ? plan.u : null);
    const taken: Rect[] = [], write = new Dice(face.seed * 211 + Math.round(f.L * 100));
    const note: Lane['note'] = (region, i, u, y, w, h, wear) => f.board(out.walls, region, i, u - w / 2, u + w / 2, y, y + h, 0.02, 0, { make: region === 'Y' ? MAKE.vinyl : MAKE.plate, box: CASE.alu, seed: write.int(4096), wear });
    // ---- downpipes at the corners, from the gutter to the ground
    const balconied = !plan && (face.has & HAS.balcony) !== 0, high = pitched ? H + pitched.eave - 0.06 : H + 0.05;
    if (f.L > 2.5) for (const u of [0.085, f.L - 0.085]) if (d.chance(plan ? 0.55 : 0.4)) {
      const y0 = shop ? l.ground + 0.1 : floor(u, 0.1);
      if (H - y0 > 1.5 && (!pitched || pitched.long(f))) downpipe(r, f, u, y0, high, pipe, age * 0.8, pitched ? 1.23 : 0, !shop), taken.push([u - 0.09, u + 0.09, y0, high]);
    }
    if (i === gallery) {
      galleryOf(out, l, f, plan!, d, e, floor, H, age);
      continue;
    }
    const list = windows(l, f, face, (face.has & HAS.home) !== 0 ? 0 : 1, H), hung = l.front === FRONT.small || l.front === FRONT.mixed;
    if (w.street && w.set <= 2 && hook < 2 && H > 4.6) {
      // (its cable goes down the wall in a tube, as far as a window or the shop's sign leaves room)
      const at = Math.min(0.5, f.L / 2), y = Math.min(H - 0.35, 6.2), low = (u: number) => list.reduce((s, q) => (q.u0 < u + 0.12 && q.u1 > u - 0.12 && q.y0 < y ? Math.max(s, Math.min(y - 0.3, q.y1 + 0.16)) : s), shop ? l.ground + 0.95 : 2.05), a = low(at), z = low(f.L - at);
      hook++, out.hooks.push(f.x(at), f.zero + y, f.z(at), f.nx, f.nz, f.x(f.L - at), f.z(f.L - at), f.zero + a, f.zero + z);
      taken.push([at - 0.17, at + 0.17, a - 0.2, y + 0.12], [f.L - at - 0.17, f.L - at + 0.17, z - 0.2, y + 0.12]);
    }
    // ---- over a lane cables go from house to house, wherever a wall has room for a hook (among dwellings a few, where people eat and drink one over the other)
    if (narrow(w) && w.street && w.set <= 2 && H > 3.6) {
      const t = new Dice(face.seed * 577 + Math.round(f.L * 100) + 9), y0 = Math.max(3.5, shop ? l.ground + 0.7 : 3.3), y1 = Math.min(H - 0.25, 8.2);
      if (side.mast) out.ties.push(side.mast[0], 0, side.mast[1], 0, 0);
      if (y1 > y0) for (let u = t.range(0.3, 1.6); u < f.L - 0.2; u += plan ? t.range(5, 12) : t.range(1.1, 3.6)) {
        const y = Math.max(t.range(y0, y1), floor(u, 0.15) + 2.95), on = (a: number, z: number, p: number, q: number) => u > a - 0.12 && u < z + 0.12 && y > p - 0.12 && y < q + 0.12;
        if (y < H - 0.2 && !list.some((q) => on(q.u0, q.u1, q.y0, q.y1)) && !(side.signs ?? []).some((q) => on(...q))) out.ties.push(f.x(u), f.zero + y, f.z(u), f.nx, f.nz);
      }
    }
    const late: [number, number, number][] = [];
    const made = Math.floor(face.has / HAS.skin) & 7, weather = () => years(r, f, { rendered: l.front === FRONT.mortar || ((face.front === FRONT.blank || face.front === FRONT.concrete) && made !== SKIN.sheets && made !== SKIN.panels), close: narrow(w) || face.front === FRONT.blank, age, windows: list, floor, clear: (u0, u1, y0, y1) => taken.every(([p, q, a, z]) => u1 < p || u0 > q || y1 < a || y0 > z) && !list.some((q) => q.u0 - 0.1 < u1 && q.u1 + 0.1 > u0 && q.y0 - 0.1 < y1 && q.y1 + 0.1 > y0) }, new Dice(face.seed * 733 + Math.round(f.L * 100) + 5));
    const over = i === balcony ? balconyOf(out, l, f, face, d, e, age) : null;
    // (what is laid over or under a window ends at the frame of the door beside it)
    const beside = (row: number, a: number, z: number): [number, number] => (plan?.wall !== i || row || z < plan.u - DOOR || a > plan.u + DOOR ? [a, z] : (a + z) / 2 < plan.u ? [a, plan.u - DOOR] : [plan.u + DOOR, z]);
    for (const q of list) {
      const wide = q.u1 - q.u0, tall = q.y1 - q.y0, mid = (q.u0 + q.u1) / 2, own = { tint: frame, dirt: age * 0.7 };
      let boxed = false;
      if (plan) {
        const under = i === balcony && q.row === 1;
        const [c0, c1] = beside(q.row, q.u0 - 0.06, q.u1 + 0.06), [s0, s1] = beside(q.row, q.u0 - 0.05, q.u1 + 0.05), [e0, e1] = beside(q.row, q.u0 - 0.14, q.u1 + 0.14);
        if (cases) c1 - c0 > 0.3 && r.on(f, 'case', (c0 + c1) / 2, q.y1 + 0.005, 0, { ...own, sx: c1 - c0 });
        else if (old && q.u1 + 0.45 < (q.col + 1) * (f.L / face.bays) + 0.05 && d.chance(0.7) && !(plan.wall === i && q.row === 0 && Math.abs(q.u1 + 0.24 - plan.u) < 0.8)) boxed = true, r.on(f, 'shutters', q.u1 + 0.24, q.y0 - 0.04, 0, { sx: 0.52, sy: (tall + 0.08) / 1.2, tint: '#8a6d55', dirt: age });
        if (hoods && !under && q.y1 + 0.55 < H) e1 - e0 > 0.3 && run(r, f, 'eaves', e0, e1, q.y1 + (cases ? 0.37 : 0.26), 0, own);
        if (s1 - s0 > 0.2) r.on(f, 'sill', (s0 + s1) / 2, q.y0, 0, { ...own, sx: s1 - s0 });
        if (gratings && q.row === 0 && wide < 2.4 && d.chance(0.6)) s1 - s0 > 0.3 && r.on(f, 'grate', (s0 + s1) / 2, q.y0 + 0.01, 0, { ...own, sx: s1 - s0 - 0.1, sy: tall - 0.02 });
        else if (rails && q.row > 0 && !under) r.on(f, 'sillrail', mid, q.y0 + 0.02, 0, { ...own, sx: wide - 0.02 });
      } else if (!balconied || q.row === 0) {
        if (face.front === FRONT.gallery && q.row) r.recess = { floor: floorOf(l, q.row), lid: floorOf(l, q.row) + l.storey - GALLERY.slab, deep: w.gap >= 4 ? 1.4 : 1.05, rim: 0.7, lamps: lampsOf(f, face) };
        if (i === stairs && q.row) late.push([q.u0, q.u1, q.y0]);
        else r.on(f, 'sill', mid, q.y0, 0, { ...own, sx: wide });
        if (face.front === FRONT.gallery) barred && r.on(f, 'grate', mid, q.y0 + 0.01, 0, { ...own, sx: wide, sy: tall - 0.02 });
        else if (small || face.front === FRONT.blank || face.front === FRONT.flats) {
          if (q.row === 0 && wide < 2.6) r.on(f, 'grate', mid, q.y0 + 0.01, 0, { ...own, sx: wide, sy: tall - 0.02 });
          else if (guard && small && q.row > 0 && q.y0 - floorOf(l, q.row) < 1.05) r.on(f, guard, mid, q.y0 + 0.02, guard === 'ornate' ? 0.12 : 0, { ...own, sx: wide });
          if (roofs && q.y1 + 0.5 < H) run(r, f, 'eaves', q.u0 - 0.12, q.u1 + 0.12, q.y1 + 0.2, 0, own);
        }
      }
      r.recess = null;
      // what runs off a sill's two ends
      if (q.y0 - floorOf(l, q.row) > 0.5 && (!balconied || q.row === 0)) for (const u of [q.u0 + 0.02, q.u1 - 0.02]) if (e.chance(0.2 + 0.7 * age)) r.stain(f, e.chance(0.5) ? STAIN.drip : STAIN.drip2, u, q.y0 - 0.06 - (q.row ? 0.55 : 0.4), e.range(0.22, 0.5), q.row ? 1.1 : 0.8, age * e.range(0.4, 1));
      // ---- the room's unit: on the ground with its pipes up the wall, or hung under the window
      if (q.row === 0 || !d.chance(cooled)) continue;
      if (hung || w.gap < 3 || shop) {
        if (q.row > 11 || q.y0 - floorOf(l, q.row) < 0.72 || (shop && q.row === 1)) continue;
        const k = d.next(), u = Math.max(q.u0 + 0.42, q.u1 - 0.41 - k * 0.02);
        const at = Math.min(q.u1 + 0.075, f.L - 0.06), other = taken.some(([a, z]) => a < at + 0.07 && z > at - 0.05);
        hungUnit(r, f, u, q.y0 - 0.68, e, age, other ? q.y0 - 0.12 : q.y1 - 0.08, other ? u - 0.3 : at);
        continue;
      }
      const stand = groundUnit(list, q, f, boxed ? 0.52 : 0.17);
      if (!stand) continue;
      const { pipe: u, at } = stand, y = floor(at, 0.3);
      if (!free(Math.min(u, at) - 0.33, Math.max(u, at) + 0.33) || q.y1 - y < 2) continue;
      busy.push([Math.min(u - 0.12, at - 0.43), Math.max(u + 0.12, at + 0.43)]);
      unit(r, f, at, y, 0.1, e, age, q.y1 - 0.08, u);
    }
    if (plan) {
      // the meters by the corner, a hood over a fan's mouth
      const under = (u: number, row: number) => list.some((q) => q.row === row && q.u0 < u + 0.25 && q.u1 + (old ? 0.45 : 0) > u - 0.25);
      const bare = (u: number, y: number, s = 0.13) => list.every((q) => q.u0 > u + s || q.u1 + (old ? 0.45 : 0) < u - s || q.y0 > y + s || q.y1 + 0.25 < y - s) && taken.every(([p, q, a, z]) => u + s < p || u - s > q || y + s < a || y - s > z);
      const mouth = (u: number, y: number) => void (bare(u, y) && r.on(f, 'vent', u, y, 0, { tint: capOf(l), dirt: age })), corner = f.L - 0.43;
      // (its tube ends under the first window over it)
      if (d.chance(0.5) && free(f.L - 0.6, f.L - 0.25) && bare(corner, 1.85, 0.2)) taken.push([corner - 0.18, corner + 0.18, 1.3, 9]), meter(r, f, corner, 1.8, Math.min(H - 0.3, 5.6, ...list.filter((q) => q.y0 > 2 && q.u0 < corner + 0.05 && q.u1 > corner - 0.05).map((q) => q.y0 - 0.15)), age);
      if (d.chance(0.6)) bare(0.52, l.ground - 0.31, 0.25) ? (r.on(f, 'hood', 0.52, l.ground - 0.31, 0, { tint: STEEL, dirt: age, sx: 0.8, sy: 0.8, sz: 0.75 }), r.stain(f, STAIN.soot, 0.52, l.ground - 0.5, 0.6, 0.9, age * 0.6)) : mouth(0.32, l.ground - 0.2);
      else if (e.chance(0.5)) mouth(0.34, l.ground - 0.4);
      if (e.chance(0.45) && l.storeys > 1) mouth(f.L - 0.35, l.ground + l.storey - 0.35);
      if (i === plan.wall) entrance(out, l, f, face, plan, d, e, floor, age, (u) => under(u, 0), over !== null && over[0] < plan.u + 0.9 && over[1] > plan.u - 0.9);
      else if (w.gap >= 3 && d.chance(0.3)) {
        // the water heater on its flank
        const u = f.L * d.range(0.3, 0.7), y = floor(u, 0.3) + 0.9;
        if (free(u - 0.3, u + 0.3) && bare(u, y + 0.3, 0.3) && !list.some((q) => q.row === 0 && q.u0 < u + 0.3 && q.u1 > u - 0.3)) r.on(f, 'heater', u, y + 0.31, 0.01, { dirt: age * 0.7 }), r.on(f, 'gas', u + (u < f.L / 2 ? 0.55 : -0.55), y - 0.35, 0, { dirt: age * 0.6 });
      } else if (w.gap >= 2 && e.chance(0.4)) {
        const u = f.L * e.range(0.2, 0.8);
        if (free(u - 0.2, u + 0.2) && !list.some((q) => q.row === 0 && q.u0 < u + 0.2 && q.u1 > u - 0.2)) r.on(f, 'gas', u, floor(u, 0.2) + 0.55, 0, { dirt: age * 0.6 }), taken.push([u - 0.2, u + 0.2, -9, 1.6]);
      }
      if (narrow(w) || (plan.wall !== i && w.street <= 3)) lane(r, { f, l, face, lid: l.ground - 0.1, H, age, doors: [], kitchen: false, roomy: false, stands, rare: narrow(w) ? 0 : 3.5, floor, taken, cap: capOf(l), ...(w.street && { note }), clear: (u0, u1, y0 = 0, y1 = H) => u0 > 0.06 && u1 < f.L - 0.06 && (y0 > 2.75 || free(u0, u1)) && taken.every(([p, q, a, z]) => u1 < p || u0 > q || y1 < a || y0 > z) && !list.some((q) => q.u0 - 0.1 < u1 && q.u1 + (old ? 0.5 : 0.1) > u0 && q.y0 - 0.1 < y1 && q.y1 + 0.3 > y0) }, new Dice(face.seed * 911 + Math.round(f.L * 100) + 3));
      foot(r, f, floor, age, e), weather();
    } else {
      if (i !== stairs && !plan) taken.push(...ribs(out, l, side, depth, turns(sides, i, depth.ledge && depth.ledge + depth.pier), age, taken));
      if (side.signs) taken.push(...side.signs);
      if (shop && narrow(w) && l.front !== FRONT.curtain && face.front !== FRONT.curtain) overhead(r, { f, l, H, age, kitchen: l.life > 0.3, taken, cap: capOf(l), note, clear: (u0, u1, y0 = 0, y1 = H) => u0 > 0.06 && u1 < f.L - 0.06 && taken.every(([p, q, a, z]) => u1 < p || u0 > q || y1 < a || y0 > z) && !list.some((q) => q.u0 - 0.04 < u1 && q.u1 + 0.04 > u0 && q.y0 - 0.08 < y1 && q.y1 + 0.08 > y0) }, new Dice(face.seed * 947 + Math.round(f.L * 100) + 7));
      const doors: number[] = [], climb = flank(out, b, l, f, w, face, d, e, shop, H, i === stairs, floor, age, sparse, list, taken, doors);
      // (the sills beside the stairs for a fire end at the frames of its doors)
      for (const [u0, u1, y] of late) for (const [p, q] of climb ? [[u0, Math.min(u1, climb[0] + 0.15)], [Math.max(u0, climb[0] + 1.13), u1]] : [[u0, u1]]) if (q - p > 0.15) r.on(f, 'sill', (p + q) / 2, y, 0, { tint: frame, dirt: age * 0.7, sx: q - p });
      if ((narrow(w) || (face.front === FRONT.blank && w.street <= 4)) && !shop && !balconied && face.front !== FRONT.gallery && l.front !== FRONT.curtain && face.front !== FRONT.curtain) lane(r, { f, l, face, lid: l.ground, H, age, doors, rare: narrow(w) ? 0 : 3, kitchen: l.life > 0.35 && b.use !== USE.flats && b.use !== USE.house && b.use !== USE.office, roomy: w.gap >= 4 && !(face.has & HAS.home), stands, floor, taken, cap: capOf(l), note, clear: (u0, u1, y0 = 0, y1 = H) => u0 > 0.06 && u1 < f.L - 0.06 && taken.every(([p, q, a, z]) => u1 < p || u0 > q || y1 < a || y0 > z) && !list.some((q) => q.u0 - 0.05 < u1 && q.u1 + 0.05 > u0 && q.y0 - 0.08 < y1 && q.y1 + 0.08 > y0) }, new Dice(face.seed * 911 + Math.round(f.L * 100) + 3));
      if (balconied) balconies(out, l, side, style, age, land, climb);
      else if (face.front === FRONT.gallery) access(out, l, side, style, age, land, climb);
      if (!shop) foot(r, f, floor, age, e), weather();
    }
    // what runs down from the coping or from under the eaves
    if (!pitched) for (let n = Math.round((f.L / 2.4) * (0.3 + age)), k = 0; k < n; k++) {
      const h = e.range(1, 3.4), u = f.L * e.next(), W = Math.min(e.range(0.7, 2.6), 2 * Math.min(u, f.L - u));
      if (W > 0.25 && !balconied) r.stain(f, e.chance(0.5) ? STAIN.drip : STAIN.drip2, u, H - h / 2 + (l.storeys > 2 ? 0.6 : 0.2), W, h, age * e.range(0.3, 0.9));
    }
    for (const { u } of stands) out.spots?.keep(f, u - 0.42, u + 0.42, 0.5);
    for (const [p, q] of busy) out.spots?.keep(f, p, q, 0.5);
  }
}

/** the splashed foot of a wall */
function foot(r: Relief, f: Plane, floor: (u: number, o: number) => number, age: number, e: Dice) {
  const n = Math.max(1, Math.round(f.L / 2.5)), w = f.L / n;
  for (let k = 0; k < n; k++) r.stain(f, STAIN.damp, (k + 0.5) * w, floor((k + 0.5) * w, 0.1) + 0.33, w, 0.75 * e.range(0.8, 1.1), 0.25 + 0.6 * age);
}
function meter(r: Relief, f: Plane, u: number, y: number, up: number, age: number) {
  r.on(f, 'meter', u, y, 0, { dirt: age * 0.5 }), rise(r, f, 'conduit', u, y + 0.19, up, 0, { dirt: age * 0.5 });
  r.stain(f, STAIN.edge, u, y - 0.1, 0.42, 0.85, 0.4);
}

/** the way in: door, step, lamp and eaves; what stands before it; the yard with its wall and gate */
function entrance(out: ReliefOut, l: Look, f: Plane, face: Face, plan: Plan, d: Dice, e: Dice, floor: (u: number, o: number) => number, age: number, window: (u: number) => boolean, roofed: boolean) {
  const { solids, glows, relief: r } = out, u = plan.u, g = floor(u, 0.6), y = Math.max(0, g) + (d.chance(0.5) ? 0.17 : 0.32), D = plan.yard, tall = 2.08, frame = d.pick([ALU, BRONZE, BLACK]);
  out.spots?.keep(f, u - 0.8, u + 0.8, D ? D + 1 : 1.5);
  if (y + tall + 0.3 > l.ground + 0.25) return;
  const door = d.pick(DOORS), reach = D ? Math.min(0.95, D - 0.1) : 0.8;
  d.chance(0.5);
  r.on(f, l.front === FRONT.mortar || age > 0.7 ? 'door2' : 'door1', u, y, 0, { tint: door, dirt: age * 0.5 });
  const side = plan.u < f.L / 2 ? 0.66 : -0.66;
  const by = [side, -side].find((s) => !window(u + s) && u + s > 0.1 && u + s < f.L - 0.1);
  if (by) r.on(f, 'bell', u + by, y + 1.32, 0);
  if (reach > 0.3) {
    // the step: laid with tiles or bare, in two where it is too high for one
    const c = age < 0.6 && e.chance(0.6) ? paint(e.pick(['#9a9288', '#b3a697', '#7a746d', '#8c7f72']), STUFF.tile) : CONCRETE, two = y - g > 0.24 && reach > 0.62, m = (y + g) / 2;
    if (two) slab(solids, f, u - 0.78, u + 0.78, g - 0.25, m, 0, reach, c);
    slab(solids, f, u - 0.68, u + 0.68, two ? m : g - 0.25, y, 0, two ? reach - 0.29 : reach, c);
  }
  if (reach > 0.45) {
    // (under a balcony the door needs no roof of its own)
    if (d.chance(0.5)) !roofed && r.on(f, 'canopy', u, y + tall + 0.2, 0, { tint: frame, dirt: age, sz: Math.min(1, (reach + 0.05) / 0.85) });
    else if (!roofed) {
      const c = paint(l.colour, STUFF.plaster, 0.9), o = Math.min(0.85, reach + 0.05);
      f.box(solids, u - 0.85, u + 0.85, y + tall + 0.2, y + tall + 0.32, 0, o, c, 63), f.box(solids, u - 0.87, u + 0.87, y + tall + 0.32, y + tall + 0.345, 0, o + 0.02, paint(frame, STUFF.metal), 63);
    }
  }
  d.chance(0.8);
  if (by) r.on(f, 'lamp', u + by, y + 1.84, 0, { tint: frame });
  else r.on(f, 'lamp', u, y + tall + 0.12, 0, { tint: frame, sy: 0.6 });
  glow(glows, f, u, 0.15, y + 1.85, 0.1, [1, 0.72, 0.42], 0.28);
  const own = [-side * 1.35, side * 1.6].find((s) => !window(u + s) && u + s > 0.25 && u + s < f.L - 0.25);
  if (D < 1.2 && own) r.on(f, 'post', u + own, y + 1.1, 0, { tint: e.pick([ALU, BRONZE, WHITE]), dirt: age * 0.4 });
  if (D < 0.7) {
    // nothing but pots along the wall
    if (D > 0.3 || !D) for (let k = 0, n = d.chance(0.5) ? 2 + d.int(4) : 0, a = u + (side > 0 ? 1.2 : -1.2); k < n; k++, a += side > 0 ? 0.42 : -0.42) if (a > 0.2 && a < f.L - 0.2) potted(out, f, a, 0.24, floor, d);
    return;
  }
  yard(out, l, f, face, plan, d, e, floor, age);
}

/** the front yard: a wall of blocks, a fence on its foot, a rendered wall or a hedge along the street, the gate, room for a car */
function yard(out: ReliefOut, l: Look, f: Plane, own: Face, plan: Plan, d: Dice, e: Dice, floor: (u: number, o: number) => number, age: number) {
  const { solids, low, stops, relief: r } = out, D = plan.yard, u = plan.u, L = f.L, o = D - 0.13, kind = d.next();
  const pots = (n: number, from: number, to: number, at: number) => {
    for (let k = 0; k < n; k++) potted(out, f, d.range(from, to), at, floor, d);
  };
  if (plan.open) out.spots?.yards.set(f, { f, deep: D, car: null, open: true });
  if (plan.open) return pots(2 + d.int(4), 0.3, L - 0.3, Math.min(0.35, D - 0.2));
  const car = D >= 2.3 && L > 6 && d.chance(0.6), left = u < L / 2, a0 = car && !left ? 3 : 0, a1 = car && left ? L - 3 : L, gate = 0.62;
  if (out.spots) out.spots.yards.set(f, { f, deep: D, car: car ? (left ? [a1, L] : [0, a0]) : null, open: false }), car && out.spots.keep(f, left ? a1 : 0, left ? L : a0, D + 6, D - 0.3);
  // (blocks as they are; or rendered, or tiled: then faces with a cladding of their own)
  const blocks = d.chance(0.5) ? paint(d.pick(['#a7a59d', '#9a948a', '#b8b2a5']), STUFF.block) : null, render = blocks ? '#cfc9bc' : d.chance(0.5) ? l.colour : '#cfc9bc', laid = e.chance(0.4) ? e.pick(LAID) : null;
  const clad = (c: number, hex: string): Face => ({ front: FRONT.blank, seed: own.seed, bays: 1, storeys: 0, ground: 9, storey: 3, has: HAS.blank, colour: pack565(hex), clad: c, under: c, tone: 0, gap: own.gap, age: Math.max(2, own.age ?? 3) });
  const wall = blocks ?? (laid ? clad(laid[0], e.pick(laid[1])) : clad(e.chance(0.7) || render === l.colour ? CLAD.spray : CLAD.stucco, render)), leaf = d.pick(LEAF), high = kind < 0.4 ? 1.4 : kind < 0.75 ? 0.62 : 1.25;
  const stretch = (p: number, q: number, along: boolean, at: number) => {
    // (level pieces of up to 2 m, each on its own ground)
    const n = Math.max(1, Math.ceil((q - p) / 2));
    for (let k = 0; k < n; k++) {
      const s = p + ((q - p) * k) / n, z = p + ((q - p) * (k + 1)) / n, ys = along ? floor(s, o) : floor(at, s), ye = along ? floor(z, o) : floor(at, z), lo = Math.min(ys, ye) - 0.25, hi = Math.max(ys, ye);
      const put = (t: typeof solids, y0: number, y1: number, w: number, c: Paint, on = 0) => (along ? f.box(t, s - on, z + on, y0, y1, o - w / 2, o + w / 2, c) : f.box(t, at - w / 2, at + w / 2, y0, y1, s - on, z + on, c));
      if (kind >= 0.75) {
        const top = hi + high * d.range(0.93, 1.06);
        put(solids, lo, top, 0.5, leaf), put(low, lo, top + 0.035, 0.57, outer(leaf), 0.035);
      } else {
        // (its line seen from outside: along the street, or from the street to the house)
        const g = along ? f : new Plane(f.x(at), f.z(at), f.x(at, D), f.z(at, D), f.zero, D), a = along ? s : D - z, b = along ? z : D - s, c = along ? o : 0;
        free(out, g, a, b, lo, hi, hi + high, c, 0.12, wall, [k === (along ? 0 : n - 1), k === (along ? n - 1 : 0)]);
        slab(solids, g, a, b, hi + high, hi + high + 0.055, c - 0.085, c + 0.085, COPE, 0.012, false);
        if (kind >= 0.4 && along) run(r, f, 'fence', s, z, hi + high + 0.055, o, { tint: d.chance(0.5) ? BRONZE : STEEL, dirt: age * 0.6 }, 1);
        if (along) {
          r.stain(f, STAIN.damp, (s + z) / 2, hi + 0.25, z - s, 0.6, 0.3 + 0.6 * age, o + 0.063);
          if (e.chance(0.3 + age * 0.6)) r.stain(f, e.chance(0.5) ? STAIN.drip : STAIN.drip2, (s + z) / 2, hi + high - Math.min(0.5, high / 2), (z - s) * 0.95, Math.min(1, high), age * e.range(0.4, 1), o + 0.064);
        }
      }
      if (along) stops.push(f.x(z, o), f.z(z, o), f.x(s, o), f.z(s, o), f.zero + lo, f.zero + hi + high);
      else stops.push(f.x(at, s), f.z(at, s), f.x(at, z), f.z(at, z), f.zero + lo, f.zero + hi + high);
    }
  };
  if (u - gate - a0 > 0.4) stretch(a0, u - gate - 0.28, true, 0);
  if (a1 - u - gate > 0.4) stretch(u + gate + 0.28, a1, true, 0);
  if (D > 1.2) {
    if (a0 === 0) stretch(0.05, o - 0.1, false, 0.08);
    if (a1 === L) stretch(0.05, o - 0.1, false, L - 0.08);
  }
  // ---- the gate between its posts, the letter box and the bell in one of them
  const y = floor(u, o), hue = d.pick(['#8a7f72', '#d3cdc0', '#5c5650', '#b7a48c']), post = laid && 'front' in wall ? wall : clad(e.pick([CLAD.spray, CLAD.spray, CLAD.longs, CLAD.brick, CLAD.mosaic]), hue), metal = e.chance(0.6) ? BRONZE : ALU;
  for (const q of [u - gate - 0.14, u + gate + 0.14]) pillar(out.walls, f, q - 0.15, q + 0.15, y, y - 0.25, y + 1.42, o - 0.15, o + 0.15, post), slab(solids, f, q - 0.175, q + 0.175, y + 1.42, y + 1.48, o - 0.175, o + 0.175, COPE, 0.014, false);
  const q = u + gate + 0.14;
  r.on(f, 'post', q, y + 0.93, o + 0.15, { sx: 0.78, sy: 0.9, sz: 0.6, tint: metal }), r.on(f, 'bell', q, y + 1.21, o + 0.15);
  if (d.chance(0.35)) r.on(f, 'lamp', q, y + 1.56, o - 0.06, { tint: metal }), glow(out.glows, f, q, 0.12, y + 1.55, o, [1, 0.74, 0.46], 0.22);
  if (d.chance(0.75)) {
    d.chance(0.6);
    r.on(f, 'gate', u - gate + 0.01, y + 0.04, o, { tint: metal, sx: gate / 0.61 }), r.on(f, 'gate', u + gate - 0.01, y + 0.04, o, { tint: metal, sx: gate / 0.61, turn: Math.PI });
    stops.push(f.x(u + gate, o), f.z(u + gate, o), f.x(u - gate, o), f.z(u - gate, o), f.zero + y - 0.2, f.zero + y + 1.2);
  }
  if (D > 1) for (let k = 0, n = 1 + d.int(3); k < n; k++) {
    // what grows behind it
    const a = d.range(a0 + 0.5, a1 - 0.5);
    if (Math.abs(a - u) > 1.1) bush(low, f.x(a, o - 0.45), f.zero + floor(a, o - 0.45) - 0.1, f.z(a, o - 0.45), d.range(0.3, 0.55), d.range(0.8, 2.1), d.pick(LEAF));
  }
  if (car) {
    pots(d.int(3), left ? L - 2.8 : 0.3, left ? L - 0.4 : 2.6, 0.3);
    if (D > 4.4 && e.chance(0.45)) {
      const m = left ? L - 1.5 : 1.5;
      r.on(f, 'shed', m, floor(m, 2), 0.05, { sx: 1.36, sz: Math.min(1.5, (D - 0.4) / 1.91), dirt: age });
    }
  }
}

/** a balcony before the upper rooms of a house; from where to where it goes */
function balconyOf(out: ReliefOut, l: Look, f: Plane, face: Face, d: Dice, e: Dice, age: number): [number, number] {
  const bw = f.L / face.bays, n = Math.max(1, Math.round(face.bays * d.range(0.5, 1))), a = d.int(face.bays - n + 1), u0 = Math.max(0.05, a * bw + 0.12), u1 = Math.min(f.L - 0.05, (a + n) * bw - 0.12), deep = d.range(0.85, 1.15), y = l.ground - 0.05, solid = d.chance(0.6);
  const colour = solid && !d.chance(0.6) ? '#ded9cd' : l.colour, metal = d.pick([BRONZE, ALU, WHITE]), { relief: r, solids } = out;
  const s: Style = { kind: solid ? (e.chance(0.55) ? 'solid' : 'half') : e.chance(0.6) ? 'bars' : 'slats', metal, pane: '#dfe6e4', own: colour === l.colour, colour, slab: paint(solid ? colour : '#b7b3aa', solid ? STUFF.siding : STUFF.concrete), roof: false, pipe: metal };
  f.box(solids, u0 + 0.01, u1 - 0.01, y - 0.17, y, 0, deep - 0.01, s.slab, 63);
  edge(out, f, s, face, u0, u1, y, deep, age * 0.6, n);
  for (const [i, q] of ends(f, u0, u1, deep).entries()) edge(out, q, s, face, i ? 0 : 0.02, i ? deep - 0.02 : deep, y, 0, age * 0.6, 1);
  washing(r, f, u0 + 0.45, u1 - 0.45, y, e, 1.68, age * 0.4, deep > 1.1);
  if (e.chance(0.2)) r.on(f, 'futon', (u0 + u1) / 2, y + 1.14, deep - 0.065, { tint: e.pick(CLOTHS) });
  if (f.nz - f.nx * 0.6 > 0.3 && e.chance(0.3)) r.put(DISH, f.x(u1 - 0.2, deep - 0.02), f.zero + y + 1.02, f.z(u1 - 0.2, deep - 0.02), -0.77, { dirt: age * 0.5 });
  if (e.chance(0.5)) r.on(f, 'ac', u0 + 0.5, y, 0.08, { tint: e.pick(CASES), dirt: age * 0.6 });
  if (solid) for (let k = 0; k < 2; k++) if (e.chance(0.3 + age * 0.5)) r.stain(f, STAIN.drip, e.range(u0 + 0.4, u1 - 0.4), y + 0.5, e.range(0.5, 1.2), 1, age * e.range(0.4, 0.9), deep + 0.003);
  return [u0, u1];
}

/** a flight of steel stairs along the wall between two heights, in half storeys of the model's */
function flight(r: Relief, f: Plane, u0: number, y0: number, u1: number, y1: number, o: number, tint: string, dirt: number, wide = 0.9) {
  const n = Math.max(1, Math.round((y1 - y0) / 1.45)), back = u1 < u0;
  for (let k = 0; k < n; k++) r.on(f, 'stairs', u0 + ((u1 - u0) * k) / n, y0 + ((y1 - y0) * k) / n, back ? o + wide : o, { tint, dirt, sx: Math.abs(u1 - u0) / n / 2.4, sy: (y1 - y0) / n / 1.5, sz: wide / 0.9, turn: back ? Math.PI : 0 });
}

/** an apartment house: its doors along a gallery on every floor, a lamp by each, the stairs of steel at one end */
function galleryOf(out: ReliefOut, l: Look, f: Plane, plan: Plan, d: Dice, e: Dice, floor: (u: number, o: number) => number, H: number, age: number) {
  const { low, solids, glows, relief: r } = out, room = plan.yard ? plan.yard : 3, deep = Math.min(1.15, room - 0.3), units = Math.max(2, Math.round(f.L / 4.2)), step = f.L / units, end = d.chance(0.5), climb = 3.7, steel = d.pick(['#6b4a3a', GREY, '#3f5a4d', IVORY]), door = d.pick(DOORS), dirt = age * 0.8;
  for (let k = 0; k < units; k++) out.spots?.keep(f, (k + 0.5) * step - 0.6, (k + 0.5) * step + 0.6, deep + 0.9);
  const out1 = room > deep + 1.1, from = out1 ? 0 : end ? 0 : climb, to = out1 ? f.L : end ? f.L - climb : f.L, paintS = paint(steel, STUFF.paint);
  for (let row = 0; row < l.storeys; row++) {
    const y = floorOf(l, row) + (row ? 0 : Math.max(0.12, floor(f.L / 2, 0.5) + 0.12));
    if (row) {
      f.box(solids, from, to, y - 0.1, y, 0, deep, paint('#b7b3aa', STUFF.concrete), 59 | 32), f.box(solids, from, to, y - 0.2, y + 0.03, deep - 0.015, deep + 0.035, paintS, 63);
      run(r, f, 'rail', from, to, y + 0.02, deep - 0.05, { tint: steel, dirt });
      for (let k = 0; k <= units; k++) if (k * step >= from - 0.1 && k * step <= to + 0.1) f.box(solids, Math.max(0.05, Math.min(f.L - 0.05, k * step)) - 0.05, Math.max(0.05, Math.min(f.L - 0.05, k * step)) + 0.05, floor(k * step, deep), y - 0.1, deep - 0.11, deep - 0.01, paintS);
    }
    for (let k = 0; k < units; k++) {
      const u = (k + 0.5) * step;
      if (u < from + 0.4 || u > to - 0.4) continue;
      r.on(f, 'door3', u, y, 0, { tint: door, dirt: dirt * 0.7 }), meter(r, f, u + 0.76, y + 1.62, y + 2.3, age);
      if (row) r.on(f, 'heater', u - 0.95, y + 1.4, 0, { dirt: dirt * 0.6 });
      else r.on(f, 'gas', u - 0.85, y + 0.45, 0, { dirt: dirt * 0.6 });
      r.on(f, 'vent', u - 0.62, y + 2.2, 0, { tint: capOf(l), dirt });
      // the tube by the door: a row of them says „apartments“ from far off
      f.box(low, u + 0.5, u + 0.62, y + 2.05, y + 2.12, 0.02, 0.12, COOL), glow(glows, f, u, 0.3, y + 2, 0.15, [0.93, 0.98, 1], 0.32);
    }
  }
  // eaves over the top floor
  const top = Math.min(H - 0.05, floorOf(l, l.storeys - 1) + 2.52);
  f.box(solids, from, to, top - 0.06, top, 0, deep + 0.15, paintS, 63), run(r, f, 'gutter', from, to, top - 0.01, deep + 0.15, { tint: steel, dirt }, 1);
  r.on(f, 'boxes', end ? 0.75 : f.L - 0.75, floor(end ? 0.75 : f.L - 0.75, 0.4) + 1.35, 0, { dirt: dirt * 0.6 });
  if (l.storeys < 2) return;
  const o0 = out1 ? deep + 0.08 : 0.12, o1 = o0 + 0.9, a = end ? f.L - 0.15 : 0.15, z = end ? a - climb + 0.2 : a + climb - 0.2, g = floor(a, o1);
  for (let row = 1; row < l.storeys; row++) {
    const y0 = row === 1 ? g : floorOf(l, row - 1), y1 = floorOf(l, row);
    flight(r, f, a, y0, z, y1, o0, steel, dirt);
    if (out1) f.box(low, Math.min(z, z + (end ? -0.9 : 0.9)), Math.max(z, z + (end ? -0.9 : 0.9)), y1 - 0.05, y1, deep, o1, paintS, 63);
  }
  void e;
  out.spots?.keep(f, Math.min(a, z) - 0.9, Math.max(a, z) + 0.9, o1 + 0.1, o0 - 0.1);
  out.stops.push(f.x(Math.max(a, z), o1), f.z(Math.max(a, z), o1), f.x(Math.min(a, z), o1), f.z(Math.min(a, z), o1), f.zero + g - 0.2, f.zero + g + 2.2);
}

/**
 * The ground floor of a big house where it has neither shop nor flat: the back of the shops, machine rooms, stores. No window looks out there, but nobody builds twenty metres of
 * nothing: steel doors with louvres, a room's unit on its plinth, boxes and the lines between them, meters, the mouths of the air. `lid`: what is over it.
 */
function service(out: ReliefOut, l: Look, f: Plane, face: Face, floor: (u: number, o: number) => number, age: number, lid: number, clear: (u0: number, u1: number, y0?: number, y1?: number) => boolean, taken: Rect[], doors: number[], close: boolean) {
  const { solids, relief: r } = out, e = new Dice(face.seed * 379 + 17), steel = e.pick(['#8f9089', '#a9aaa2', '#6f7b74', '#b8b4a6', '#5d6a72', '#7d7468']), line = Math.min(lid - 0.22, 2.85), joined: number[] = [];
  for (let u = e.range(0.9, 3.4); u < f.L - 1; ) {
    const k = e.next(), wide = k < 0.24 ? 1.72 : k < 0.44 ? 0.96 : k < 0.6 ? 1.1 : k < 0.74 ? 0.9 : k < 0.87 ? 0.6 : 1.5, m = u + wide / 2, g = floor(m, 0.35), dirt = age * e.range(0.4, 1), a = u;
    u += wide + e.range(0.9, close ? 3.4 : 5.2);
    if (Math.abs(g) > 0.7 || g + 2.6 > lid || !clear(a - 0.1, a + wide + 0.1, 0.3, 2.6)) continue;
    taken.push([a - 0.08, a + wide + 0.08, -9, 2.62]);
    if (k < 0.44) {
      // a steel door in its frame, of one leaf or two, on a step
      const n = k < 0.24 ? 2 : 1, leaf = (wide - 0.12) / n, post = paint(steel, STUFF.paint, 0.86), y = serviceStep(out, f, a - 0.02, a + wide + 0.02, g, CONCRETE);
      doors.push(m);
      for (const x of [a, a + wide - 0.06]) f.box(solids, x, x + 0.06, y, y + 2.12, 0, 0.055, post);
      f.box(solids, a, a + wide, y + 2.06, y + 2.12, 0, 0.056, post, 63);
      for (let i = 0; i < n; i++) r.on(f, 'shaft', a + 0.06 + (i + 0.5) * leaf, y + 0.03, 0, { tint: steel, dirt, sx: leaf / 0.47, sy: 1.02, sz: 1.3 });
      // (a back door in a lane has its tube: often the only light there)
      if (close && g + 2.75 < lid && e.chance(0.65)) {
        const c = (e.chance(0.75) ? COOL : WARM).slice(0, 3) as [number, number, number];
        r.on(f, 'tube', m, y + 2.4, 0.09, { tint: c }), glow(out.glows, f, m, 0.3, y + 2.3, 0.15, c, 0.3);
      } else if (g + 2.75 < lid) r.on(f, 'lamp', m, y + 2.3, 0, { tint: GREY, dirt });
      r.stain(f, e.chance(0.5) ? STAIN.rust : STAIN.damp, m, y + 0.1, wide * 0.9, 0.7, age * 0.6);
    } else if (k < 0.6) {
      f.box(solids, m - 0.5, m + 0.4, g - 0.1, g + 0.09, 0.08, 0.5, CONCRETE), unit(r, f, m - 0.05, g + 0.09, 0.12, e, age, Math.min(lid - 0.3, g + e.range(1.9, 2.7)), m + 0.44);
    } else if (k < 0.74) {
      // a switch box, the pull box over it
      r.on(f, 'pull', m, g + 1.35, 0, { tint: IVORY, dirt, sx: e.range(2, 3), sy: e.range(2.6, 3.6), sz: 1.5 }), joined.push(m, g + 1.6);
    } else if (k < 0.87) {
      const n = 2 + e.int(2);
      for (let i = 0; i < n; i++) r.on(f, 'meter', m + (i - (n - 1) / 2) * 0.27, g + 1.7, 0, { dirt: age * 0.5 });
      joined.push(m, g + 1.9);
      if (e.chance(0.5)) r.on(f, 'gas', m, g + 0.5, 0, { dirt: age * 0.6 });
    } else {
      const y = Math.min(lid - 0.3, 2.75), high = clear(a, a + wide, y - 0.2, y + 0.2);
      for (let i = 0; i < 3 && high; i++) r.on(f, i === 1 && e.chance(0.4) ? 'hood' : 'vent', a + 0.2 + i * 0.55, y, 0, { tint: capOf(l), dirt, ...(i === 1 ? { sx: 0.85, sy: 0.85, sz: 0.8 } : {}) });
    }
  }
  // (one line under the ceiling, down to every box)
  if (joined.length < 2) return;
  const from = joined[0], to = joined.length > 2 ? joined[joined.length - 2] : e.chance(0.5) ? 0.12 : f.L - 0.12, a = Math.min(from, to), z = Math.max(from, to);
  if (clear(Math.max(a, 0.07), Math.min(z, f.L - 0.07), line - 0.05, line + 0.05)) {
    lay(r, f, 'conduit', a, z, line, 0, { dirt: age });
    for (let i = 0; i < joined.length; i += 2) rise(r, f, 'conduit', joined[i], joined[i + 1], line, 0, { dirt: age }), r.on(f, 'pull', joined[i], line, 0, { dirt: age, sx: 0.6, sy: 0.6, sz: 0.6 });
  }
}

/** the sides of a taller block: pipes, units over one another on their brackets, the kitchens' ducts, cables, the fire stairs */
function flank(out: ReliefOut, b: Building, l: Look, f: Plane, w: Wall, face: Face, d: Dice, e: Dice, shop: boolean, H: number, stairs: boolean, floor: (u: number, o: number) => number, age: number, sparse: boolean, list: ReturnType<typeof windows>, taken: Rect[], doors: number[]): [number, number] | null {
  const { solids, relief: r } = out, bw = f.L / face.bays, [m] = FRONTS[face.front], gallery = face.front === FRONT.gallery, dirt = age * 0.85, rows = storeysUnder(l, H), units = groundUnits(b, l, f, w, shop);
  for (const u of units) out.spots?.keep(f, u - 0.6, u + 0.6, 0.7);
  const clear = (u0: number, u1: number, y0 = 0, y1 = H) => u0 > 0.06 && u1 < f.L - 0.06 && taken.every(([p, q, a, z]) => u1 < p || u0 > q || y1 < a || y0 > z) && !list.some((q) => q.u0 < u1 && q.u1 > u0 && q.y0 < y1 && q.y1 > y0);
  const least = shop ? l.ground + 0.15 : 0;
  let climb: [number, number] | null = null;
  if (!(shop || w.street > 1)) {
    // (between two windows, never across one)
    const piped = new Set<number>();
    if (f.L > 4 && m[0] + m[1] > 0.28 && !gallery) for (let k = 0, n = d.int(4); k < n; k++) {
      const bay = d.int(face.bays), u = bay * bw + (m[0] - m[1]) / 2 + d.range(-0.04, 0.04);
      if (u < 0.25 || piped.has(bay)) continue;
      piped.add(bay);
      if (taken.some(([p, q]) => u + 0.1 > p && u - 0.1 < q) || list.some((q) => q.u0 < u + 0.05 && q.u1 > u - 0.05)) continue;
      taken.push([u - 0.09, u + 0.09, -9, H]);
      downpipe(r, f, u, floor(u, 0.1), H, k ? GREY : l.colour, dirt, 0, true);
    }
    if (l.life > 0.6 && (b.use === USE.shop || b.use === USE.mixed) && f.L > 3 && !gallery && d.chance(0.4)) {
      // what the kitchens blow out: up the wall in a sheet-iron duct, flange after flange, on brackets
      // (where no window, no pipe and no sign is in its way; over the heads of those who pass, however high the ground lies there)
      const want = d.range(1, f.L - 1), s = d.range(0.35, 0.55), half = s / 2 + 0.12, from = (u: number) => Math.max(2.45, floor(u, 0.4) + 2.75);
      const u = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.4, -1.4, 2, -2].map((q) => want + q).find((q) => clear(q - half, q + half, from(q), H));
      if (u !== undefined) taken.push([u - half, u + half, from(u) - 0.1, H]), flue(r, f, u, from(u), s, H + 0.9, dirt);
    }
    if (stairs) {
      // stairs for a fire: two half flights to a storey, open to the air, a door at each landing
      const c = d.pick([GREY, IVORY, '#5d6f66', '#7a4a38']), end = d.chance(0.5), a = stairsFrom(l, f, face, H, end), z = a + 2.5, near = a + 0.6, g = floor(a, 1), post = paint(c, STUFF.paint), n = storeysUnder(l, H);
      taken.push([a - 0.5, z + 1.1, -9, H]), (climb = [a - 0.5, z + 1.1]);
      for (let row = 1; row < n; row++) {
        const y0 = row === 1 ? g : floorOf(l, row - 1), y1 = floorOf(l, row), mid = (y0 + y1) / 2;
        flight(r, f, near, y0, z, mid, 1.1, c, dirt), flight(r, f, z, mid, near, y1, 0.12, c, dirt);
        r.on(f, 'landing', z, mid, 0.1, { tint: c, dirt }), f.box(solids, a - 0.35, near, y1 - 0.05, y1, 0.05, 2.02, post, 63), f.box(solids, a - 0.37, near, y1 - 0.13, y1 + 0.02, 1.98, 2.03, post, 63);
        const [e0] = ends(f, a - 0.35, near, 2);
        run(r, e0, 'rail', 0.05, 2, y1, -0.05, { tint: c, dirt }), run(r, f, 'rail', a - 0.35, near, y1, 1.96, { tint: c, dirt }), r.on(f, 'door3', a + 0.14, y1, 0, { tint: '#8f9089', dirt, sx: 0.88 }), r.on(f, 'lamp', a + 0.14, y1 + 2.2, 0, { tint: GREY });
      }
      for (const u of [a - 0.33, z + 0.98]) for (const o of [0.12, 2]) f.box(solids, u - 0.05, u + 0.05, g - 0.1, floorOf(l, n - 1) + (o > 1 ? 1.1 : 0), o - 0.05, o + 0.05, post);
      out.spots?.keep(f, a - 1.2, z + 1, 2.2);
      out.stops.push(f.x(z + 0.95, 2.02), f.z(z + 0.95, 2.02), f.x(a - 0.35, 2.02), f.z(a - 0.35, 2.02), f.zero + g - 0.2, f.zero + g + 2.2);
    }
  }
  if (!shop && !(face.has & HAS.home) && f.L > 4 && l.front !== FRONT.curtain && face.front !== FRONT.curtain) {
    const hung = gallery || (face.has & HAS.balcony) !== 0;
    if (hung) r.recess = { floor: 0, lid: l.ground - GALLERY.slab, deep: w.gap >= 4 ? 1.4 : 1.05, rim: 0, ...(gallery ? { lamps: lampsOf(f, face) } : {}) };
    service(out, l, f, face, floor, age, l.ground - (hung ? GALLERY.slab : 0), clear, taken, doors, narrow(w));
    r.recess = null;
  }
  if (face.has & HAS.balcony || gallery || l.front === FRONT.curtain || face.front === FRONT.curtain || face.front === FRONT.ribbon || l.storeys > 16) return climb;
  // ---- the rooms' units over one another between the windows, storey by storey, their pipes and one drain for all
  const dense = sparse ? 0.75 : b.use === USE.flats ? 0.3 : 0.4, columns = f.L < 2.2 ? 0 : Math.min(4, Math.round((f.L / 4.5) * e.range(0.4, 1.3))), big = b.use !== USE.flats && b.use !== USE.house;
  for (let k = 0; k < columns; k++) {
    if (!e.chance(narrow(w) ? Math.min(0.9, dense * 1.6) : dense * (w.street ? 0.55 : 1))) continue;
    // (on the pier between two bays: that is where there is wall)
    const u = Math.round(e.range(0.5, face.bays - 0.5)) * bw + e.range(-0.06, 0.06), first = Math.max(1, shop ? 1 : e.chance(0.5) ? 1 : 2), half = 0.42;
    if (!clear(u - half - 0.08, u + half + 0.2, least + 2.4, least + 2.5)) continue;
    let any = 0;
    for (let row = first; row < rows; row++) {
      const y = floorOf(l, row) + 0.75;
      if (!e.chance(0.78) || y + 1.8 > H || !clear(u - half - 0.05, u + half + 0.16, y - 0.45, y + 1.75)) continue;
      any = any || y;
      hungUnit(r, f, u, y, e, age, y + e.range(1.15, 1.7), u + 0.47);
    }
    if (any) taken.push([u - half - 0.12, u + half + 0.2, any - 0.5, H]), rise(r, f, 'conduit', u + 0.56, Math.max(least, floor(u, 0.1)), H - 0.4, 0, { dirt }), e.chance(0.5) && rise(r, f, 'lagged', u - 0.52, any - 0.5, H + 0.05, 0, { tint: '#e2ddcf', dirt });
  }
  // ---- on the ground: the shop's big units before their wall, clear of the way
  for (const u of units) {
    if (clear(u - 0.55, u + 0.65, 0, 1.5) && Math.abs(floor(u, 0.3)) < 0.8) {
      const y = floor(u, 0.3);
      f.box(solids, u - 0.55, u + 0.55, y - 0.1, y + 0.1, 0.12, 0.6, CONCRETE), r.on(f, 'ac2', u, y + 0.1, 0.2, { tint: e.pick(CASES), dirt }), taken.push([u - 0.55, u + 0.65, -9, l.ground + 0.5]);
      const up = l.ground + e.range(-0.5, 0.4);
      rise(r, f, 'lagged', u + 0.55, y + 0.3, up, 0, { dirt }), r.on(f, 'ductend', u + 0.55, up + 0.02, 0, { tint: '#e9e4d6', dirt });
    }
  }
  // ---- the mouths of kitchens and bathrooms, a pull box with its conduits, the bundle of cables down to it
  for (let row = shop ? 1 : 0; row < rows; row++) for (let k = 0; k < face.bays; k++) if (e.chance(b.use === USE.flats ? 0.3 : 0.18)) {
    const u = k * bw + (k ? 0 : 0.35) + e.range(-0.05, 0.05), y = floorOf(l, row) + (row ? l.storey : l.ground) - e.range(0.35, 0.5);
    if (y > H - 0.2 || !clear(u - 0.18, u + 0.18, y - 0.2, y + 0.2)) continue;
    taken.push([u - 0.18, u + 0.18, y - 0.2, y + 0.2]);
    const greasy = big && row === 0 && l.life > 0.4;
    r.on(f, greasy || e.chance(0.3) ? 'hood' : 'vent', u, y, 0, { tint: greasy ? STEEL : capOf(l), dirt }), greasy && r.stain(f, STAIN.soot, u, y - 0.25, 0.8, 1.2, 0.5 + 0.4 * age);
  }
  if (e.chance(0.75) && f.L > 2) {
    const u = e.chance(0.5) ? 0.32 : f.L - 0.32, y0 = shop ? l.ground + 0.35 : 2.6, y1 = Math.min(H - 0.3, y0 + e.range(2.5, 7));
    if (clear(u - 0.12, u + 0.12, y0 - 0.3, y1) && y1 - y0 > 1) {
      taken.push([u - 0.12, u + 0.12, y0 - 0.3, y1]), rise(r, f, 'cables', u, y0, y1, 0, { dirt }), r.on(f, 'pull', u, y0 - 0.1, 0, { dirt }), e.chance(0.5) && r.on(f, 'pull', u, y1, 0, { dirt, sx: 1.4, sy: 1.6 });
      if (!shop) for (let k = 0, n = 1 + e.int(3); k < n; k++) {
        const a = u + (u < 1 ? 0.35 + k * 0.27 : -0.35 - k * 0.27);
        if (clear(a - 0.13, a + 0.13, 1, 2.45)) r.on(f, 'meter', a, 1.85, 0, { dirt: age * 0.5 }), rise(r, f, 'conduit', a, 2.04, 2.42, 0, { dirt }), lay(r, f, 'conduit', Math.min(a, u), Math.max(a, u), 2.43, 0, { dirt }), taken.push([a - 0.14, a + 0.14, 1.35, 2.5]);
      }
    }
  }
  if (l.life > 0.5 && shop && e.chance(0.4)) r.on(f, 'camera', e.chance(0.5) ? 0.3 : f.L - 0.3, l.ground + 0.22, 0.02);
  // a bundle that runs along the front over the signs
  if (shop && !narrow(w) && l.life > 0.35 && e.chance(0.35)) lay(r, f, 'cables', 0.05, f.L - 0.05, l.ground + 0.24, 0, { dirt });
  return climb;
}
