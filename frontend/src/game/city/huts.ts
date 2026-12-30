// The small things among the survey's outlines: what is a few square metres large and a storey high is no house. In the streets of
// Shinjuku that is the mouth of a ventilation shaft, a keeper's or a policeman's box, a transformer behind steel doors, a pump room, a
// public toilet in a park, a shed or a store for the bins beside a block of flats. The survey says none of it ("other", "flats"), so the
// place tells: how open it stands, whether a wide street runs by, how slender it is. Most have flat roofs and a door.
// DOM-free, runs in the city's workers.
import { addKitaTower } from './kita';
import { kitaTower } from './kitaPlan';
import { CLAD } from './cladding';
import { USE, type Building } from './format';
import { FRONT, HAS } from './fronts';
import { Dice, STUFF, ears, hash, paint, type Paint } from './mesh';
import { pack565, type Face, type HouseOut } from './houses';
import { PANE, frontRoom } from './glazing';
import type { Plane } from './shops';
import { HALL } from './signs';
import { addPoliceBox, isPoliceBox } from './oiwake';

export const HUT = { none: 0, shaft: 1, booth: 2, power: 3, toilet: 4, shed: 5, store: 6, pump: 7, tower: 8 } as const;

const METRES = [5, 5, 5.2, 4.2, 4.6, 4.4, 4.4, 5.4, 40];

/** Which of them a building is, or none: `A` its ground (m²), `H` its height (m). */
export function hutOf(b: Building, A: number, H: number, seed: number): number {
  if (b.build === 3 || b.roofs.length || H < 1.6) return HUT.none;
  // (a wing of one storey at the foot of a block of flats, which the survey counts as many storeys high as the block)
  const wing = b.use === USE.flats && b.storeys > 3 && H < 5.4 && A < 42;
  const small = A < 26 && b.use !== USE.shop && b.use !== USE.mixed && b.use !== USE.hotel && !(b.use === USE.house && A > 13);
  let street = 0, open = 7, long = 0, free = 0, round = 0;
  for (let i = 0; i < b.walls.length; i++) {
    const w = b.walls[i], j = (i + 1) % b.walls.length, L = Math.hypot(b.ring[2 * j] - b.ring[2 * i], b.ring[2 * j + 1] - b.ring[2 * i + 1]) / 100;
    long = Math.max(long, L);
    if (L < 1) continue;
    if (w.set <= 1) street = Math.max(street, w.street);
    open = Math.min(open, w.gap), round += L, w.gap >= 5 && (free += L);
  }
  // (on a square, with its back to a big house as well)
  const alone = b.use === USE.other && A < 110 && free > 0.6 * round && (street >= 3 || A < 45);
  if (alone) open = 5;
  if (H > 6.6) {
    // (a few square metres and as high as a house: the stairs, the lift or the chimney of what stands round it; until 12-26 a cottage with a tiled roof on a stalk)
    if (b.use === USE.other && A < 16 && H < 30 && H > 1.5 * Math.sqrt(A)) return HUT.tower;
    // (free on all sides on a square or an island of the road and up to 10 m high, it is still one of the low ones, only lower than the survey says)
    if (!alone || A >= 45 || H >= 10) return HUT.none;
  }
  // (of two storeys it is a small house after all)
  if ((!small || (A > 12 && H > 4.7)) && !wing && !alone) return HUT.none;
  const r = hash(seed, 411), slender = A / Math.max(1, long) < 2.5;
  if (wing) return r < 0.6 ? HUT.store : HUT.pump;
  if (open >= 4) {
    if (street >= 4) return slender || A < 8 || A > 40 ? HUT.shaft : r < 0.6 ? HUT.booth : HUT.shaft;
    if (b.use === USE.house || b.use === USE.flats) return r < 0.6 ? HUT.shed : HUT.store;
    return A < 7 ? HUT.power : A < 14 ? (r < 0.5 ? HUT.pump : HUT.power) : r < 0.65 ? HUT.toilet : HUT.pump;
  }
  return r < 0.5 ? HUT.shed : r < 0.78 ? HUT.store : HUT.pump;
}

const SHEET = ['#b3b0a4', '#8f938c', '#c4bda8', '#5d6b60', '#6d5f52', '#a3a9ab'], CAST = ['#a5a29a', '#97958e', '#b0aca1'], COAT = ['#c1bbac', '#b4b0a6', '#a99f8f', '#cbc6ba'], TILED = ['#8d5f4a', '#a8967c', '#6f6a62', '#b9ab93'];
const DARK = paint('#141516', STUFF.paint), GREY = paint('#9a9d9b', STUFF.metal), FRAME = paint('#6f7371', STUFF.paint);

/** what its walls are of, and their colour */
function skin(kind: number, d: Dice): [number, string] {
  switch (kind) {
    case HUT.shed: return [d.chance(0.6) ? CLAD.rib : CLAD.wave, d.pick(SHEET)];
    case HUT.power: return [CLAD.panel, d.pick(['#a9aea6', '#8d9a8c', '#b7b5a9'])];
    case HUT.booth: return d.chance(0.5) ? [CLAD.border, d.pick(TILED)] : [CLAD.panel, d.pick(['#cfd0ca', '#a7a59b', '#8d9296'])];
    case HUT.toilet: return d.chance(0.6) ? [CLAD.border, d.pick(TILED)] : [CLAD.cast, d.pick(CAST)];
    case HUT.tower: return d.chance(0.4) ? [CLAD.coat, d.pick(COAT)] : d.chance(0.5) ? [CLAD.panel, d.pick(SHEET)] : [CLAD.cast, d.pick(CAST)];
    case HUT.shaft: return d.chance(0.45) ? [CLAD.granite, d.pick(['#8b8782', '#a39c92'])] : [CLAD.cast, d.pick(CAST)];
    default: return d.chance(0.45) ? [CLAD.cast, d.pick(CAST)] : [CLAD.coat, d.pick(COAT)];
  }
}

/** One of them into the streams; `planes`: its walls (none from further off). */
export function addHut(out: HouseOut, kind: number, P: readonly number[], len: readonly number[], walls: Building['walls'], planes: readonly Plane[], zero: number, H: number, seed: number, gaps: readonly number[]) {
  const d = new Dice(seed ^ 0x4071), n = len.length, [clad, colour] = skin(kind, d), top = zero + Math.min(H, METRES[kind]), h = top - zero, near = planes.length > 0;
  // The real curved roof does not change the barriers at this corner.
  if (near) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    out.stops.push(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], zero - 1.2, top);
  }
  if (kind === HUT.tower) {
    const tower = kitaTower(out.corner, P, zero, H);
    if (tower) return addKitaTower(out, tower, near);
  }
  if (isPoliceBox(out.corner, P, zero, H)) return addPoliceBox(out, P, len, zero, near);
  const face: Face = { front: FRONT.blank, seed: seed & 4095, bays: 1, storeys: 0, ground: 9, storey: 3, has: HAS.blank, colour: pack565(colour), clad, under: clad, tone: 0, age: 2 + d.int(5) };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    out.walls.add(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], zero - 1.2, top, top, zero, 0, len[i], { ...face, gap: gaps[i] });
  }
  const roof = kind === HUT.shed || kind === HUT.power ? paint(colour, STUFF.metal, 0.9) : kind === HUT.booth ? paint('#5b5f60', STUFF.metal) : paint('#8b8982', STUFF.concrete);
  const t = ears([...P]), s = out.solids, o = s.count, slab = kind === HUT.shed || kind === HUT.power ? 0.07 : 0.16;
  for (let i = 0; i < n; i++) s.vertex(P[2 * i], top + slab, P[2 * i + 1], 0, 1, 0, roof);
  for (let q = 0; q < t.length; q += 3) s.index.push3(o + t[q], o + t[q + 2], o + t[q + 1]);
  if (!near) return;
  // the roof stands out over the walls; under a slab of concrete a line of shade
  const over = kind === HUT.booth ? 0.45 : kind === HUT.toilet ? 0.35 : kind === HUT.shaft ? 0.12 : 0.1;
  for (let i = 0; i < n; i++) if (len[i] > 0.3) planes[i].box(s, -over, len[i] + over, h, h + slab, -0.12, over, roof, 63);
  // its door is on the side one can come to: wide enough, open, towards a street
  let front = 0, best = -1;
  for (let i = 0; i < n; i++) {
    const good = Math.min(len[i], 4) + 1.4 * gaps[i] + (walls[i].set <= 1 ? 0.8 * walls[i].street : 0) - (len[i] < 1.3 ? 20 : 0);
    if (good > best) (best = good), (front = i);
  }
  const f = planes[front], L = len[front], low = out.low;
  if (L < 1) return;
  const door = (g: Plane, u: number, w: number, high: number, c: Paint, leaves = 1) => {
    // (a frame of steel, the leaf 3 cm back in it, a grip and the gap under it)
    g.box(s, u - 0.05, u + w + 0.05, 0.02, high + 0.05, -0.05, 0.035, FRAME), g.box(s, u, u + w, 0.05, high, 0, 0.045, c);
    for (let k = 1; k < leaves; k++) g.box(low, u + (k * w) / leaves - 0.008, u + (k * w) / leaves + 0.008, 0.05, high, 0.03, 0.049, DARK);
    g.box(low, u + w / leaves - 0.12, u + w / leaves - 0.09, 0.95, 1.13, 0.04, 0.09, GREY);
  };
  const louvre = (g: Plane, u0: number, u1: number, y0: number, y1: number, step: number, c: Paint) => {
    g.box(s, u0 - 0.04, u1 + 0.04, y0 - 0.04, y1 + 0.04, -0.05, 0.03, FRAME), g.box(s, u0, u1, y0, y1, 0, 0.034, DARK);
    for (let y = y0 + step * 0.4; y < y1 - 0.02; y += step) g.box(low, u0, u1, y, y + step * 0.45, 0.03, 0.062, c);
  };
  const wide = (l: number) => [Math.min(0.35, l * 0.15), l - Math.min(0.35, l * 0.15)] as const;
  if (kind === HUT.shaft) {
    // air out of the subway or a car park: louvres all round over a plinth
    const c = paint(d.pick(['#7d8280', '#5a5c5a', '#a09c92']), STUFF.metal);
    for (let i = 0; i < n; i++) if (len[i] > 0.8) louvre(planes[i], ...wide(len[i]), Math.min(1.1, h * 0.35), h - 0.25, 0.17, c);
  } else if (kind === HUT.tower) {
    // a steel door at its foot, a narrow window to a storey or the machine room's louvre under the roof, a pipe down one corner
    const w = Math.min(0.9, L - 0.3), glazed = d.chance(0.5), top1 = h - 0.5;
    door(f, (L - w) / 2, w, 2.05, paint(d.pick(['#8a8f8c', '#6f7a78', '#a8a498']), STUFF.worn));
    if (glazed) for (let y = 3.6; y + 1.2 < h; y += 3) f.box(s, L / 2 - 0.36, L / 2 + 0.36, y - 0.05, y + 1.05, -0.04, 0.03, FRAME), f.box(s, L / 2 - 0.3, L / 2 + 0.3, y, y + 1, 0, 0.036, paint('#20262b', STUFF.glass));
    else for (let i = 0; i < n; i++) if (len[i] > 1) louvre(planes[i], len[i] / 2 - 0.4, len[i] / 2 + 0.4, top1 - 0.7, top1, 0.12, GREY);
    f.box(low, L - 0.14, L - 0.06, 0, h, 0.02, 0.1, GREY);
  } else if (kind === HUT.booth) {
    // (windows one looks through, over a counter: posts every metre, a sill, behind them the desk and its lamp)
    for (let i = 0; i < n; i++) if (len[i] > 1.2 && gaps[i] >= 3) {
      const g = planes[i], [u0, u1] = wide(len[i]), from = i === front ? Math.min(u1 - 0.3, u0 + 1.05) : u0, y0 = 0.98, y1 = 2.12, o = 0.042, k = Math.max(1, Math.round((u1 - from) / 1.05));
      if (i === front) door(g, u0, 0.85, 2.05, paint('#2b3034', STUFF.glass));
      if (u1 - from < 0.5) continue;
      g.box(s, from - 0.05, u1 + 0.05, y0 - 0.05, y1 + 0.05, -0.05, 0.036, FRAME), g.box(s, from - 0.08, u1 + 0.08, y0 - 0.07, y0 - 0.02, 0, 0.13, GREY);
      out.walls.pane(g.p(from, y0, o), g.p(u1, y0, o), g.p(u1, y1, o), g.p(from, y1, o), [0, y0, u1 - from, y1], u1 - from, 2.6, (seed ^ i) & 4095, HALL.clinic, PANE.hall, 0.55);
      frontRoom(out.walls, g, from, 0, o, u1 - from, y1, (seed ^ i) & 4095, HALL.clinic, 0.55);
      for (let j = 0; j <= k; j++) g.box(low, from + (j * (u1 - from)) / k - 0.025, from + (j * (u1 - from)) / k + 0.025, y0, y1, 0.02, 0.075, FRAME);
      for (const y of [y0, y1 - 0.045]) g.box(low, from, u1, y, y + 0.045, 0.02, 0.072, FRAME);
    }
    f.box(s, 0, L, h - 0.5, h - 0.12, 0, 0.05, paint(d.pick(['#2f4a6d', '#d4d2ca', '#7a2f2a']), STUFF.paint));
  } else if (kind === HUT.power) {
    const [u0, u1] = wide(L), leaves = Math.max(1, Math.round((u1 - u0) / 0.9)), c = paint(colour, STUFF.worn, 0.9);
    door(f, u0, u1 - u0, h - 0.3, c, leaves);
    for (let k = 0; k < leaves; k++) louvre(f, u0 + ((k + 0.25) * (u1 - u0)) / leaves, u0 + ((k + 0.75) * (u1 - u0)) / leaves, h - 0.95, h - 0.55, 0.08, c);
    f.box(low, u0 + 0.12, u0 + 0.34, 1.35, 1.6, 0.045, 0.052, paint('#d9b21f', STUFF.paint));
  } else if (kind === HUT.toilet) {
    // two ways in without doors, each behind its screen, and a slit of glass under the roof
    const mid = L / 2, w = Math.min(1, L * 0.22);
    for (const [u, c] of [[mid - w - 0.35, '#2f5f9e'], [mid + 0.35, '#b23a3f']] as const) {
      if (u < 0.1) continue;
      f.box(s, u, u + w, 0.02, 2.05, -0.02, 0.02, DARK), f.box(low, u + w / 2 - 0.12, u + w / 2 + 0.12, 2.12, 2.36, 0, 0.03, paint(c, STUFF.paint));
    }
    f.box(s, mid - 0.06, mid + 0.06, 0, 2, 0, 1, paint(colour, STUFF.concrete));
    for (let i = 0; i < n; i++) if (len[i] > 1.2) planes[i].box(s, 0.25, len[i] - 0.25, h - 0.52, h - 0.14, -0.03, 0.02, paint('#39444a', STUFF.glass));
  } else if (kind === HUT.shed) {
    // a roller shutter, two in a long one: its slats, the box over it and the rails
    const [u0, u1] = wide(L), many = Math.max(1, Math.round((u1 - u0) / 2.9)), high = Math.min(2.4, h - 0.45), c = paint(d.pick(['#b9b9b2', '#8f9692', '#a59c88']), STUFF.metal);
    for (let k = 0; k < many; k++) {
      const p = u0 + ((u1 - u0) * k) / many + 0.05, q = u0 + ((u1 - u0) * (k + 1)) / many - 0.05;
      if (q - p < 0.75) continue;
      if (q - p < 1.4) {
        door(f, p + 0.05, Math.min(0.85, q - p - 0.1), Math.min(2, high), c);
        continue;
      }
      f.box(s, p, q, 0.03, high, 0, 0.03, c), f.box(s, p - 0.05, q + 0.05, high, high + 0.28, 0, 0.16, GREY);
      for (const u of [p - 0.05, q]) f.box(s, u, u + 0.05, 0, high, 0, 0.07, GREY);
      for (let y = 0.1; y < high - 0.05; y += 0.115) f.box(low, p, q, y, y + 0.05, 0.028, 0.04, c);
    }
  } else {
    // a store for bins behind sliding doors of wire, a pump room with a steel door and its louvre
    const c = paint(d.pick(['#5f6f68', '#8a8f8c', '#7c6a58', '#b1ada0']), STUFF.worn), w = kind === HUT.store ? Math.min(L - 0.5, 2.6) : Math.min(0.9, L - 0.4), high = Math.min(2, h - 0.35);
    if (w < 0.6) return;
    const u = L > w + 2 ? d.range(0.4, L - w - 1.3) : (L - w) / 2;
    door(f, u, w, high, c, kind === HUT.store && w > 1.3 ? 2 : 1);
    if (L > w + 1.9) louvre(f, u + w + 0.4, Math.min(L - 0.25, u + w + 1.2), Math.max(0.4, high - 0.75), high - 0.1, 0.09, GREY);
    // (a lamp over the door, a pipe down the corner)
    f.box(low, u + w / 2 - 0.11, u + w / 2 + 0.11, high + 0.16, high + 0.27, 0, 0.1, paint('#c9ccc8', STUFF.paint));
    f.box(low, L - 0.12, L - 0.06, 0, h, 0.02, 0.08, GREY);
  }
}
