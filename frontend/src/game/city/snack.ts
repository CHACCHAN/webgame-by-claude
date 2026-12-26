// A bar that shows nothing of itself: a narrow door in a painted or tiled wall, a lamp over it, its name on a small lit board and
// once more on one that stands out over the lane, what it costs in a frame, a meter and a condenser. Most of the houses of the
// lanes by Hanazono are so, and one front in seven of the streets that live by night (`shops.ts` `streetFront`). DOM-free.
import type { Look } from './houses';
import { torn } from './bills';
import { Dice, STUFF, hash, paint, type Paint, type Solids, type V3 } from './mesh';
import { sheet } from './notices';
import { scrawl } from './scrawl';
import { bar } from './shapes';
import { dyed, elsewhere, fresh, glow, sides, sort, unlike, wash, type FrontOut, type Plane } from './shops';
import { CASE, MAKE, SHOP, TINT, signCell, signUv, tintIn } from './signs';

type WallPart = (u0: number, u1: number, y0: number, y1: number) => void;
/** the plates (N) whose upper two thirds are a name alone: over a door there is no storey to tell */
const NAMES = [0, 1, 4, 5, 11, 14, 17, 22, 25, 33, 35, 40, 42, 45, 46, 49, 56, 58, 59], CUT = 0.36;
const DOORS = [['#2c1a10', STUFF.wood], ['#46291a', STUFF.wood], ['#5c3a22', STUFF.wood], ['#17191c', STUFF.worn], ['#6d1a1c', STUFF.worn], ['#1d3b33', STUFF.worn], ['#20304f', STUFF.worn], ['#7a5a2e', STUFF.wood]] as const;
/** what the wall round it is made of: plaster of any colour, dark boards, tiles, brick; by families of colour, for no two neighbours paint alike */
const SKINS = [
  [['#c9c0ae', STUFF.plaster], ['#a79f92', STUFF.plaster], ['#81786a', STUFF.tile], ['#d6d2c6', STUFF.plaster]],
  [['#6f2d26', STUFF.plaster], ['#7b4030', STUFF.brick], ['#6a3d2d', STUFF.tile]],
  [['#3a2819', STUFF.wood], ['#241a14', STUFF.wood], ['#26292f', STUFF.plaster], ['#4a3422', STUFF.wood]],
  [['#39504a', STUFF.plaster], ['#33403f', STUFF.tile], ['#5e6f5c', STUFF.plaster]],
  [['#2f4a6b', STUFF.plaster], ['#54687a', STUFF.plaster]],
  [['#8e6a35', STUFF.plaster], ['#a08050', STUFF.wood]],
] as const, OWN = [0, 0, 0, 1, 1, 2, 2, 2, 3, 4, 5];
/** paper on a bar's door: a concert, an exhibition, the hills, fireworks (Q); what hangs there for good: no smoking, cards, wireless, no bills please, a camera (Y) */
const BILLS = [16, 17, 17, 18, 19, 19], STICKERS = [4, 5, 6, 7, 14, 14, 9], LEFTOVERS = [22, 22, 17, 30, 31];
const DARK = paint('#1f2123', STUFF.paint), BRASS = paint('#a88a4a', STUFF.metal), STEEL = paint('#6a6f71', STUFF.metal), GREY = paint('#b9bbb6', STUFF.worn), GAP = paint('#0b0908', STUFF.concrete), SOOT = paint('#33312e', STUFF.concrete);
/** a bare bulb's light */
const BULB: Paint = [1, 0.7, 0.4, STUFF.lamp];

/**
 * A pane of frosted amber glass, m along the wall and over its zero, `o` out of it: brightest where the lamp behind it hangs (`lu`, `ly`), browner and darker
 * away from it, a shade darker where somebody's back or a bottle stands before it. (One colour for all of it was a slab of yellow light. `level` 0.1 = as bright as a sign:
 * a lamp's paint is drawn 22 times as bright.)
 */
function frosted(out: Solids, f: Plane, u0: number, u1: number, y0: number, y1: number, o: number, lu: number, ly: number, level: number, seed: number) {
  const n = Math.max(1, Math.round((u1 - u0) / 0.09)), m = Math.max(1, Math.round((y1 - y0) / 0.1)), first = out.count;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n, y = y0 + ((y1 - y0) * j) / m, q = ((u - lu) / 0.3) ** 2 + ((y - ly) / 0.42) ** 2, near = Math.exp(-q), [x, h, z] = f.p(u, y, o);
    const e = level * (0.1 + 0.9 * near) * (0.78 + 0.44 * hash(seed, Math.round(u * 11), Math.round(y * 7)));
    out.vertex(x, h, z, f.nx, 0, f.nz, [0.5 * e, (0.17 + 0.08 * near) * e, (0.035 + 0.04 * near) * e, STUFF.lamp]);
    if (i && j) { const c = first + j * (n + 1) + i; out.index.push3(c - n - 2, c - n - 1, c), out.index.push3(c - n - 2, c, c - 1); }
  }
}

/** One bar from `u0` to `u1`; `y0`: the threshold, `wall`: puts the house's own wall there. Says where its door is (m along the wall). */
export function snack(out: FrontOut, f: Plane, l: Look, u0: number, u1: number, y0: number, foot: number, G: number, d: Dice, wall: WallPart): number {
  const { walls, solids, low, glows } = out, W = u1 - u0, wide = d.range(0.74, 0.86), left = d.chance(0.5), door = left ? u0 + 0.3 + wide / 2 + d.range(0, Math.min(0.35, W * 0.1)) : u1 - 0.3 - wide / 2 - d.range(0, Math.min(0.35, W * 0.1)), a = door - wide / 2, b = door + wide / 2, top = y0 + d.range(1.95, 2.08), deep = 0.13;
  wall(u0, a, foot, G), wall(b, u1, foot, G), wall(a, b, top, G), wall(a, b, foot, y0);
  /** a sheet of paper on it, its lower left corner at (u, y), never quite straight, its corners held by nothing any more */
  const bill = (r: 'Q' | 'Y', i: number, u: number, y: number, w: number, h: number, e: number) => sheet(out, f, u, y, w, h, e, signUv(r, i), (hash(own, Math.round(u * 997 + y * 91)) - 0.5) * 0.09, own + Math.round(y * 100) & 4095, MAKE.vinyl, 0.45 + 0.5 * hash(own, Math.round(y * 53)));
  // ---- its own skin on the house's wall, up to over the door
  const own = Math.imul(Math.round(f.x(door) * 10), 7907) ^ Math.round(f.z(door) * 10), kin = SKINS[elsewhere(out, 'skin', SKINS.length, f, door, 11, d.pick(OWN))], [hue, stuff] = kin[Math.floor(hash(own, 9) * kin.length)], skin = paint(hue, stuff), high = Math.min(G - 0.04, top + d.range(0.12, 0.6)), t = 0.024;
  f.box(solids, u0 + 0.03, a, foot, high, 0, t, skin, 59), f.box(solids, b, u1 - 0.03, foot, high, 0, t, skin, 59), f.box(solids, a, b, top, high, 0, t, skin, 8 | 16 | 32);
  // (boards have their joints, upright or lying)
  const upright = hash(own, 6) < 0.6, step = 0.11 + 0.08 * hash(own, 7);
  if (stuff === STUFF.wood) for (const [p, q] of [[u0 + 0.03, a], [b, u1 - 0.03]]) for (let v = (upright ? p : y0 + 0.16) + step; v < (upright ? q : high) - 0.03; v += step) {
    if (upright) f.box(low, v - 0.004, v + 0.004, y0 + 0.16, high, t, t + 0.0015, GAP, 8);
    else f.box(low, p, q, v - 0.004, v + 0.004, t, t + 0.0015, GAP, 8);
  }
  f.box(low, u0 + 0.03, a, y0 - 0.1, y0 + 0.16, t, t + 0.012, SOOT), f.box(low, b, u1 - 0.03, y0 - 0.1, y0 + 0.16, t, t + 0.012, SOOT);
  // ---- the door in its frame, a pane of amber glass in it, a step before it
  const [dh, ds] = d.pick(DOORS), leaf = paint(dh, ds), frame = d.chance(0.5) ? DARK : leaf, o = -deep, at = (u: number, y: number, v: number): V3 => f.p(u, y, v);
  solids.quad(at(a, y0, 0), at(a, y0, o), at(a, top, o), at(a, top, 0), frame), solids.quad(at(b, y0, o), at(b, y0, 0), at(b, top, 0), at(b, top, o), frame);
  solids.quad(at(a, top, o), at(b, top, o), at(b, top, 0), at(a, top, 0), frame), solids.quad(at(a, y0, 0), at(b, y0, 0), at(b, y0, o), at(a, y0, o), SOOT);
  solids.quad(at(a, y0, o), at(b, y0, o), at(b, top, o), at(a, top, o), leaf);
  for (const [p, q] of [[a, a + 0.045], [b - 0.045, b]]) f.box(low, p, q, y0, top, o, o + 0.03, frame, 11);
  f.box(low, a, b, top - 0.05, top, o, o + 0.03, frame, 40);
  // (a leaf is of planks, or a frame round two panels, or plain with a plate where feet have pushed it open)
  const made = hash(own, 8), low0 = y0 + 0.07;
  if (made < 0.4) for (let k = 1; k < 6; k++) f.box(low, a + 0.045 + ((wide - 0.09) * k) / 6 - 0.0035, a + 0.045 + ((wide - 0.09) * k) / 6 + 0.0035, low0, top - 0.05, o, o + 0.0015, GAP, 8);
  else if (made < 0.7) for (const [p, q] of [[low0 + 0.05, y0 + 0.72], [y0 + 1.78, top - 0.1]]) {
    if (q - p < 0.1) continue;
    for (const [m, n] of [[a + 0.13, a + 0.15], [b - 0.15, b - 0.13]]) f.box(low, m, n, p, q, o, o + 0.012, leaf, 11);
    for (const h of [p, q - 0.02]) f.box(low, a + 0.15, b - 0.15, h, h + 0.02, o, o + 0.012, leaf, 8 | 16 | 32);
  } else f.box(low, a + 0.07, b - 0.07, low0, y0 + 0.3, o, o + 0.004, BRASS, 8 | 16);
  const pane = d.int(3), hand = left ? b - 0.12 : a + 0.12, level = 0.05 + 0.14 * hash(own, 1) ** 1.5, lu = door + 0.3 * (hash(own, 2) - 0.5), ly = y0 + 1.35 + 0.5 * hash(own, 3);
  if (pane === 0) frosted(low, f, door - 0.07, door + 0.07, y0 + 0.8, y0 + 1.72, o + 0.012, lu, ly, level, own), f.box(low, door - 0.09, door - 0.07, y0 + 0.78, y0 + 1.74, o, o + 0.022, frame), f.box(low, door + 0.07, door + 0.09, y0 + 0.78, y0 + 1.74, o, o + 0.022, frame);
  else if (pane === 1) for (let k = 0; k < 6; k++) { const q = door - 0.2 + (k % 2) * 0.21, h = y0 + 1.12 + Math.floor(k / 2) * 0.22; frosted(low, f, q, q + 0.19, h, h + 0.2, o + 0.01, lu, ly, level, own); }
  // (what does not let one see in has a plate on it instead)
  else f.board(walls, 'Y', d.pick([9, 9, 8, 27]), door - 0.09, door + 0.09, y0 + 1.42, y0 + 1.6, o + 0.006, 0, { make: MAKE.vinyl, box: CASE.white, seed: d.int(4096), wear: 0.4 });
  bar(low, at(hand, y0 + 0.88, o + 0.05), at(hand, y0 + 1.22, o + 0.05), 0.011, 0.011, 6, BRASS);
  for (const h of [0.9, 1.2]) bar(low, at(hand, y0 + h, o), at(hand, y0 + h, o + 0.05), 0.008, 0.008, 4, BRASS);
  f.box(solids, a - 0.06, b + 0.06, y0 - 0.35, y0, 0, 0.26, SOOT);
  // ---- over it: a hood of sheet iron on two arms, or cloth; and a lamp beside it
  const lamp = top + 0.02 < high ? top - 0.2 : top - 0.3, by = left ? b + 0.17 : a - 0.17, hood = d.next(), lit = d.chance(0.9);
  if (hood < 0.5) {
    const c = d.pick([DARK, STEEL, paint('#7c3a28', STUFF.worn), paint('#2f5a4a', STUFF.worn), paint('#2c4c78', STUFF.worn)]), p = a - 0.16, q = b + 0.16, h = top + 0.2, D = 0.52;
    for (const [e, s] of [[0, 1], [-0.025, -1]] as const) s > 0 ? solids.quad(at(p, h - 0.13 + e, D), at(q, h - 0.13 + e, D), at(q, h + e, t), at(p, h + e, t), c) : solids.quad(at(q, h - 0.13 + e, D), at(p, h - 0.13 + e, D), at(p, h + e, t), at(q, h + e, t), c);
    f.box(low, p, q, h - 0.16, h - 0.125, D - 0.015, D, c, 59 | 32);
    for (const u of [p + 0.06, q - 0.06]) bar(low, at(u, h - 0.34, t), at(u, h - 0.13, D - 0.06), 0.009, 0.009, 4, STEEL);
  }
  if (by > u0 + 0.08 && by < u1 - 0.08) {
    f.box(low, by - 0.035, by + 0.035, lamp - 0.04, lamp + 0.05, t, t + 0.06, DARK), low.tube(f.x(by, t + 0.1), f.z(by, t + 0.1), f.zero + lamp - 0.07, f.zero + lamp + 0.05, 0.045, 0.055, 8, lit ? BULB : GREY);
    if (lit) glow(glows, f, by, 0.1, lamp, t + 0.12, [1, 0.72, 0.42], 0.2), wash(glows, f, by, lamp, t, [1, 0.72, 0.42], 0.2);
  }
  // ---- its name: on a board over the door or beside it, and on one that stands out, for whoever comes along the lane
  const names = unlike(out, f, door, 'N', NAMES), raw = fresh(out, 'N', f, door, 90, () => d.pick(names)) % TINT, name = dyed(out, f, door, 'N', raw), cell = signCell('N', name), [s0, t0, s1, t1] = signUv('N', name), uv: [number, number, number, number] = [s0 + 0.0012, t0 + CUT * (t1 - t0), s1 - 0.0012, t1 - 0.0012];
  const one = sort(d, cell.make !== MAKE.box), burn = cell.lit * Math.max(one.burn, d.chance(0.85) ? 0.5 : 0), look = { ...one.s, make: cell.make, tint: tintIn(name) };
  const over = G - top > 0.62 && hood >= 0.3, w = Math.min(over ? 1.15 : 0.95, W - wide - (over ? 0 : 0.98)), h = w / 3.14, mid = over ? Math.max(u0 + w / 2 + (left ? 0.24 : 0.08), Math.min(u1 - w / 2 - (left ? 0.08 : 0.24), door)) : left ? u1 - 0.12 - w / 2 : u0 + 0.12 + w / 2, y = over ? Math.max(top + 0.26, Math.min(G - h - 0.05, top + 0.3)) : y0 + 1.72;
  if (w > 0.5 && (over || y + h < G - 0.05)) {
    f.box(solids, mid - w / 2 - 0.02, mid + w / 2 + 0.02, y - 0.02, y + h + 0.02, t, t + 0.09, one.case, 59 | 32), walls.board(at(mid - w / 2, y, t + 0.094), at(mid + w / 2, y, t + 0.094), at(mid + w / 2, y + h, t + 0.094), at(mid - w / 2, y + h, t + 0.094), uv, burn, look);
    if (burn > 0.1) glow(glows, f, mid, w / 2, y + h / 2, t + 0.09, cell.mean, burn * w * h, h / 2, burn * 2.2);
  }
  const S = d.range(0.55, 0.78), H = S / 3.14, e = 0.05, u = left ? u0 + 0.1 : u1 - 0.1, v = Math.max(y0 + 2.35, Math.min(y0 + 2.62, G - H + 0.1));
  if (d.chance(0.8)) {
    const two = sort(d, cell.make !== MAKE.box), glows2 = cell.lit * Math.max(two.burn, 0.35), p0 = 0.16, p1 = p0 + S, seen = { ...two.s, make: cell.make, tint: tintIn(name) };
    f.box(solids, u - e, u + e, v - 0.02, v + H + 0.02, p0 - 0.02, p1 + 0.02, two.case, 59 | 32), f.box(low, u - 0.015, u + 0.015, v + H * 0.5 - 0.02, v + H * 0.5 + 0.02, t, p0, STEEL, 51);
    walls.board(at(u - e - 0.004, v, p0), at(u - e - 0.004, v, p1), at(u - e - 0.004, v + H, p1), at(u - e - 0.004, v + H, p0), uv, glows2, seen), walls.board(at(u + e + 0.004, v, p1), at(u + e + 0.004, v, p0), at(u + e + 0.004, v + H, p0), at(u + e + 0.004, v + H, p1), uv, glows2, seen);
    glow(glows, f, u, 0.3, v + H / 2, p0 + S / 2, cell.mean, glows2 * S * H, 0), sides(glows, f, u, e, v + H / 2, p0, p1, H / 2, cell.mean, glows2 * 2.2);
  }
  // ---- on what is left of the wall: what it costs, in a frame; a window of frosted glass behind bars; a meter with its pipe; what somebody wrote there
  const r0 = left ? b + 0.32 : u0 + 0.12, r1 = left ? u1 - 0.12 : a - 0.32, room = r1 - r0;
  if (room > 0.4) {
    const m = d.chance(0.5) ? r0 + 0.2 : r1 - 0.2, L = 0.28;
    f.box(low, m - L / 2 - 0.02, m + L / 2 + 0.02, y0 + 1.12, y0 + 1.16 + L * 1.414, t, t + 0.02, DARK), f.board(walls, 'Q', d.pick([12, 12, 11]), m - L / 2, m + L / 2, y0 + 1.14, y0 + 1.14 + L * 1.414, t + 0.024, 0, { make: MAKE.vinyl, box: CASE.white, seed: d.int(4096), wear: 0.5 });
    if (room > 1.2 && d.chance(0.45)) {
      const c = m < (r0 + r1) / 2 ? r1 - 0.32 : r0 + 0.32;
      f.box(low, c - 0.27, c + 0.27, y0 + 1, y0 + 1.5, t, t + 0.03, frame), frosted(low, f, c - 0.23, c + 0.23, y0 + 1.04, y0 + 1.46, t + 0.032, c + 0.3 * (hash(own, 4) - 0.5), y0 + 1.5, 0.05 + 0.09 * hash(own, 5), own ^ 77);
      for (let k = -2; k <= 2; k++) f.box(low, c + k * 0.1 - 0.006, c + k * 0.1 + 0.006, y0 + 1.02, y0 + 1.48, t + 0.05, t + 0.062, STEEL);
    } else if (room > 0.75 && over) {
      const c = m < (r0 + r1) / 2 ? r1 - 0.14 : r0 + 0.14;
      f.box(low, c - 0.09, c + 0.09, y0 + 1.5, y0 + 1.82, t, t + 0.12, GREY), f.box(low, c - 0.055, c + 0.055, y0 + 1.66, y0 + 1.77, t + 0.12, t + 0.135, DARK);
      for (const [q, r] of [[-0.03, 0.012], [0.04, 0.016]]) bar(low, at(c + q, y0 + 1.82, t + 0.04), at(c + q, G, t + 0.04), r, r, 5, GREY);
    }
    if (l.life > 0.7 && d.chance(0.22)) scrawl(low, (r, q, z) => at(r0 + r, y0 + 0.35 + q, t + 0.004 + z), Math.min(0.8, room * 0.7), 0.022, d);
  }
  // ---- what has gathered under the lamp and on the door: a concert's bill, stickers, corners of what was there before
  const q = new Dice(own ^ 0x35c1), out1 = left ? b + 0.05 : a - 0.31, on = room > 0.4 ? 0.26 : 0;
  for (let v = y0 + q.range(0.86, 1.12); on && v < y0 + 1.5; ) {
    const kind = q.next(), big = kind < 0.42, w = big ? q.pick([0.148, 0.182, 0.21]) : q.range(0.085, 0.13), h = big ? w * 1.414 : w;
    if (v + h > y0 + 1.7) break;
    if (kind < 0.86) bill(big ? 'Q' : 'Y', big ? q.pick(BILLS) : q.pick(STICKERS), out1 + q.range(0, on - w), v, w, h, t + 0.004);
    v += h + q.range(0.02, 0.16);
  }
  const free = pane === 1 ? [0.36, 1.06] : pane === 2 ? [0.4, 1.36] : null;
  if (free && q.chance(0.7)) {
    const w = q.pick([0.148, 0.182, 0.21]), h = w * 1.414, v = y0 + q.range(free[1] - h - 0.12, free[1] - h);
    if (q.chance(0.35)) { const at0 = door - w / 2 + q.range(-0.12, 0.12); torn(walls, (r, up, e) => f.p(at0 + r, v + up, o + 0.015 + e), w, w * 1.3, 'Y', q.pick(LEFTOVERS), q); }
    else bill('Q', q.pick(BILLS), door - w / 2 + q.range(-0.12, 0.12), v, w, h, o + 0.015);
  }
  const told = out.spots?.shop(f, u0, u1, 2 * SHOP.izakaya, false, false, l.life);
  if (told) told.door = door;
  return door;
}
