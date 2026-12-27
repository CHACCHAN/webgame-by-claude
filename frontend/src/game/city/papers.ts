// What goes on and before a shop's front besides its glass: posters, notices and film on the panes, stickers on the door, the
// cloths over it, menus with photographs, a case with the dishes in wax. By the trade; printed on the sheet `print`
// (`tools/city/signs/print.js`). Built near the player only. DOM-free.
import { torn } from './bills';
import { PANE, type Door } from './glazing';
import type { Dice, Paint, V3 } from './mesh';
import { STUFF, paint } from './mesh';
import type { FrontOut, Plane } from './shops';
import { scrawl } from './scrawl';
import { CASE, MAKE, SHOP, signUv, type Region } from './signs';
import { bar } from './shapes';

/** the front they go on: from … to along the wall, the pavement and the lintel (m over the building's zero), where its glass stands (m out of the wall) */
interface On {
  u0: number;
  u1: number;
  y0: number;
  head: number;
  o: number;
  pane: number;
  wares?: Wares;
}
/** what an eating house has to say for itself (`shops.ts` `WARES`) */
export interface Wares {
  lanterns: readonly number[];
  cloth: number;
  other?: boolean;
}

const ALU = paint('#8f9496', STUFF.metal), DARK = paint('#26282a', STUFF.paint), OAK = paint('#5a3a22', STUFF.wood), GAP = paint('#0b0908', STUFF.concrete);
/** what the cabinet under the dishes is made of */
const CABINETS = [DARK, paint('#2c2019', STUFF.wood), paint('#3d2b1e', STUFF.wood), paint('#b9b4a6', STUFF.worn), paint('#4c1a17', STUFF.worn)] as const;
/** the inside of a lit case: shines as its board of dishes does */
const CREAM: Paint = [0.3, 0.265, 0.2, STUFF.board];
/** how much of the shop's light comes through paper on its glass; a menu with lamps of its own */
const THROUGH = 0.2, SHINES = 0.42;

/** a print, its middle at `u`, its foot at `y`, `o` out of the wall; `lit`: the light through it */
function stick(out: FrontOut, f: Plane, r: Region, i: number, u: number, y: number, w: number, h: number, o: number, lit: number, d: Dice, wear = 0.35) {
  f.board(out.walls, r, i, u - w / 2, u + w / 2, y, y + h, o, lit, { make: MAKE.vinyl, box: CASE.white, seed: d.int(4096), wear });
}
/** a band of film along the glass from `a` to `b`, `h` high: the print runs on by itself */
function film(out: FrontOut, f: Plane, i: number, a: number, b: number, y: number, h: number, o: number, lit: number, d: Dice) {
  const [u0, v0, u1, v1] = signUv('X', i), long = i === 3 ? 6 : h * 16, seed = d.int(4096);
  // (frosted film shines with all the room behind it)
  if (i === 3) lit *= 1.15;
  for (let p = a; p < b - 0.02; p += long) {
    const q = Math.min(b, p + long), e = u0 + ((u1 - u0) * (q - p)) / long;
    out.walls.board(f.p(p, y, o), f.p(q, y, o), f.p(q, y + h, o), f.p(p, y + h, o), [u0 + 1e-3, v0 + 1e-3, e - 1e-3, v1 - 1e-3], lit, { make: MAKE.vinyl, box: CASE.white, seed, wear: 0.25 });
  }
}

/** per kind of shop: its posters, how many a pane may have, the film along its glass and how high it runs, the stickers on its door */
const PRINTS: Record<number, { posters: number[]; many: number; film?: [number, number, number]; door: number[] }> = {
  [SHOP.store]: { posters: [1, 13, 3, 10, 14, 16], many: 1, film: [0, 0.98, 0.1], door: [0, 5, 6, 29] },
  [SHOP.drugs]: { posters: [14, 15, 21, 14, 21, 13], many: 2, film: [1, 0.28, 0.24], door: [30, 6] },
  [SHOP.ramen]: { posters: [0, 2, 3, 11, 13, 5], many: 1, door: [3, 12, 9, 26] },
  [SHOP.izakaya]: { posters: [1, 8, 9, 12, 13, 3], many: 1, door: [9, 3, 4] },
  [SHOP.cafe]: { posters: [10, 17, 19], many: 0.5, door: [3, 7, 4, 15] },
  [SHOP.clothes]: { posters: [15, 19], many: 0.25, film: [7, 1.0, 0.05], door: [3, 6] },
  [SHOP.books]: { posters: [16, 17, 18, 19], many: 1.2, film: [4, 0.3, 0.12], door: [0, 3] },
  [SHOP.salon]: { posters: [21], many: 0.3, film: [3, 0.9, 0.34], door: [3, 6] },
  [SHOP.bank]: { posters: [16], many: 0.3, film: [2, 0.95, 0.16], door: [0, 5, 28] },
  [SHOP.flowers]: { posters: [18], many: 0.2, door: [3] },
  [SHOP.bakery]: { posters: [10], many: 0.4, door: [3, 6, 15] },
  [SHOP.electronics]: { posters: [22, 14, 22, 15], many: 1.6, film: [5, 0.2, 0.26], door: [6, 7] },
  [SHOP.arcade]: { posters: [22, 15], many: 0.6, film: [5, 0.1, 0.2], door: [5] },
  [SHOP.parlour]: { posters: [15], many: 0.4, film: [3, 0.86, 0.62], door: [0, 5, 4] },
  [SHOP.reception]: { posters: [], many: 0, film: [3, 0.92, 0.5], door: [0] },
  [SHOP.lobby]: { posters: [], many: 0, door: [0] },
};

/** the papers, cloths and cases of one open shop */
export function dressing(out: FrontOut, f: Plane, q: On, kind: number, door: Door, d: Dice, life: number) {
  const { low, walls } = out, set = PRINTS[kind], base = door.base ?? 0.1, y0 = q.y0, glass = q.o + 0.006;
  if (!set) return;
  /** what stands before a window: from … to, up to which height */
  let taken: [number, number, number] = [0, 0, 0];
  const eats = kind === SHOP.izakaya || kind === SHOP.ramen || kind === SHOP.cafe;
  // (the cloths over the door reach a hand's breadth past it on both sides)
  const cloths = eats && kind !== SHOP.cafe && d.chance(0.88) && q.wares?.cloth !== -1 ? Math.min(1.9, Math.max(1.3, door.w + 0.1)) : 0, long = d.pick([0.46, 0.46, 0.62]), top = 2.12;
  // (the widest pane, as far as the cloths leave it free)
  const [a, b] = (door.panes ?? []).map(([p, r]): [number, number] => (r <= door.u ? [p, Math.min(r, door.u - cloths / 2 - 0.02)] : [Math.max(p, door.u + cloths / 2 + 0.02), r])).reduce((p, r) => (r[1] - r[0] > p[1] - p[0] ? r : p), [0, 0]);
  if (!eats || b - a < 1) taken = [0, 0, 0];
  else if (kind !== SHOP.izakaya && d.chance(0.45)) {
    // ---- the dishes in wax, in a lit case on a cabinet before the window
    const W = Math.min(1.35, b - a - 0.1), H = W * 0.62, m = d.chance(0.5) ? a + W / 2 + 0.05 : b - W / 2 - 0.05, c0 = y0 + 0.62, deep = 0.36, wood = d.pick(CABINETS);
    taken = [m - W / 2, m + W / 2, c0 + H - y0 + 0.05];
    out.spots?.keep(f, m - W / 2, m + W / 2, 0.4);
    f.box(low, m - W / 2, m + W / 2, y0 - 0.02, c0, 0.01, deep, wood, 27);
    f.box(low, m - W / 2, m + W / 2, c0 + H, c0 + H + 0.05, 0.01, deep, wood, 59);
    for (const e of [-1, 1]) f.box(low, m + e * (W / 2 - 0.015) - 0.015, m + e * (W / 2 - 0.015) + 0.015, c0, c0 + H, 0.01, deep, wood, 15);
    // Two rows of dishes, each tilted towards whoever looks down at them, on a board of its own; behind them the case is closed by the tilt itself.
    const p = m - W / 2 + 0.03, r = m + W / 2 - 0.03, front = deep - 0.05, up = (px: number) => c0 + H * (1 - px / 256), seed = d.int(4096), [s0, t0, s1, t1] = signUv('J', kind === SHOP.cafe ? 1 : 0);
    for (const [from, to, lit] of [[1, 101, 1.05], [105, 225, 0.85]] as const) {
      walls.board(f.p(p, up(to), front), f.p(r, up(to), front), f.p(r, up(from), 0.08), f.p(p, up(from), 0.08), [s0 + 1e-4, t1 - ((t1 - t0) * to) / 256, s1 - 1e-4, t1 - ((t1 - t0) * from) / 256], SHINES * lit, { make: MAKE.vinyl, box: CASE.white, seed, wear: 0.2 });
      // (a shelf's edge is of metal: in the cream of what lies behind it the occlusion's coarse steps along it were seen as teeth)
      f.box(low, p, r, to > 200 ? c0 : up(to) - 0.012, up(to), 0.02, front + 0.012, to > 200 ? CREAM : ALU, 63);
    }
    for (const e of [-1, 1]) f.box(low, m + e * (W / 2 - 0.031) - 0.001, m + e * (W / 2 - 0.031) + 0.001, c0, c0 + H, 0.02, deep - 0.012, CREAM, 63);
    f.box(low, p, r, c0 + H - 0.012, c0 + H, 0.02, deep - 0.012, CREAM, 63);
    // (the rails its panes slide in, the cabinet's doors and the plinth they end over)
    for (const h of [c0, c0 + H - 0.022]) f.box(low, m - W / 2, m + W / 2, h, h + 0.022, deep - 0.004, deep + 0.012, ALU, 63);
    f.box(low, m - 0.012, m + 0.012, c0 + 0.022, c0 + H - 0.022, deep - 0.006, deep + 0.008, ALU, 63);
    for (const u of [m - W / 2 + 0.03, m - 0.002, m + W / 2 - 0.034]) f.box(low, u, u + 0.004, y0 + 0.09, c0 - 0.03, deep, deep + 0.0015, GAP, 8);
    for (const h of [y0 + 0.086, c0 - 0.03]) f.box(low, m - W / 2 + 0.03, m + W / 2 - 0.03, h, h + 0.004, deep, deep + 0.0015, GAP, 8);
    for (const e of [-1, 1]) f.box(low, m + e * 0.05 - 0.006, m + e * 0.05 + 0.006, y0 + 0.3, y0 + 0.42, deep, deep + 0.02, ALU, 63);
  } else if (d.chance(0.35 + life * 0.5)) {
    // ---- a menu with photographs on the wall under the window or before it, lit from behind
    const W = Math.min(1.25, b - a - 0.1), H = W * 0.667, m = (a + b) / 2, c0 = y0 + Math.max(0.55, base + 0.02), i = d.pick([2, 3, 4]);
    taken = [m - W / 2, m + W / 2, c0 + H - y0];
    f.box(low, m - W / 2, m + W / 2, c0, c0 + H, 0, 0.07, d.chance(0.5) ? ALU : DARK, 59);
    f.board(walls, 'J', i, m - W / 2 + 0.02, m + W / 2 - 0.02, c0 + 0.02, c0 + H - 0.02, 0.092, SHINES * 1.15, { make: MAKE.box, box: CASE.dark, seed: d.int(4096), wear: 0.3 });
  }
  // ---- on the glass beside the door: film, then posters at the height of the eye, clear of the frames
  for (const [p, r] of door.panes ?? []) {
    if (set.film) film(out, f, set.film[0], p + 0.03, r - 0.03, y0 + Math.max(base + 0.05, set.film[1]), set.film[2], glass, THROUGH, d);
    const n = Math.min(6, Math.floor(((r - p) / 1.1) * set.many + d.next()));
    if (!n) continue;
    const step = (r - p) / n, big = d.chance(0.4);
    for (let k = 0; k < n; k++) {
      const told = d.pick(set.posters), i = told === 0 && q.wares?.other ? 12 : told, w = Math.min(step - 0.1, big ? 0.52 : 0.365), h = w * 1.414;
      if (w < 0.2) continue;
      const over = Math.max(base + 0.06, set.film ? set.film[1] + set.film[2] + 0.03 : 0), y = Math.min(d.range(1.12, 1.24), 2.05 - h), u = p + (k + 0.5) * step + d.range(-0.5, 0.5) * Math.max(0, step - w - 0.1);
      if (y < over || (u + w / 2 > taken[0] && u - w / 2 < taken[1] && y < taken[2])) continue;
      if (Math.abs(u - door.u) < (w + cloths) / 2 + 0.02 && y + h > top - long) continue;
      stick(out, f, 'Q', i, u, y0 + y, w, h, glass + 0.002, THROUGH, d);
    }
  }
  // ---- on the door: what one is told before one goes in
  const w = door.w, leaf = w > 1.3 ? w / 2 : w;
  if (q.pane !== PANE.open) {
    let y = y0 + 1.42;
    const side = d.chance(0.5) ? -1 : 1, u = door.u + side * (w / 2 - leaf / 2);
    for (const i of set.door.slice(0, 1 + d.int(set.door.length))) {
      const s = d.pick([0.11, 0.13, 0.16]);
      stick(out, f, 'Y', i, u + d.range(-0.04, 0.04) + 0.12 * -side, y - s, s, s, glass + 0.003, THROUGH, d), (y -= s + 0.03);
    }
  }
  // ---- the cloths over the door, on a rod: four strips of one drawing, each hangs its own way
  if (cloths) {
    const own = d.pick([1, 3, 1]), i = q.wares?.cloth ?? own, [u0, v0, u1, v1] = signUv('C', i), W = cloths, o = 0.045, seed = d.int(4096);
    bar(low, f.p(door.u - W / 2 - 0.05, y0 + top, o), f.p(door.u + W / 2 + 0.05, y0 + top, o), 0.011, 0.011, 6, OAK);
    for (let k = 0; k < 4; k++) {
      // (a strip is two pieces, bent in the middle, its foot blown out or in a little)
      const a = door.u - W / 2 + (k * W) / 4 + 0.006, b = a + W / 4 - 0.012, sway = d.range(-0.02, 0.05), s0 = u0 + ((u1 - u0) * k) / 4 + 0.001, s1 = u0 + ((u1 - u0) * (k + 1)) / 4 - 0.001, vm = (v0 + v1) / 2, up = y0 + top, mid = up - long * 0.5, foot = up - long;
      const p = (u: number, y: number, z: number): V3 => f.p(u, y, o + z), look = { make: MAKE.vinyl, seed, W, x0: (k * W) / 4 };
      const A = [p(a, foot, sway), p(b, foot, sway), p(b, mid, sway * 0.7), p(a, mid, sway * 0.7), p(b, up, 0), p(a, up, 0)];
      walls.board(A[0], A[1], A[2], A[3], [s0, v0 + 0.001, s1, vm], THROUGH * 0.35, look), walls.board(A[3], A[2], A[4], A[5], [s0, vm, s1, v1 - 0.001], THROUGH * 0.35, look);
      // (from inside and behind: the same cloth, the drawing the other way round)
      walls.board(A[1], A[0], A[3], A[2], [s1, v0 + 0.001, s0, vm], THROUGH, look), walls.board(A[2], A[3], A[5], A[4], [s1, vm, s0, v1 - 0.001], THROUGH, look);
    }
  }
}

/** on a shutter: a notice, a bill; on one in five what is left of a few that were torn off */
export function pasted(out: FrontOut, f: Plane, u0: number, u1: number, y0: number, o: number, d: Dice, life = 0) {
  const n = d.chance(0.5) ? 1 + d.int(3) : 0, old = d.chance(0.22) ? 1 + d.int(3) : 0, hung: [number, number, number][] = [];
  // somebody's name, sprayed over the slats: in the bars' quarter on one shutter in four
  if (u1 - u0 > 1.5 && d.chance(life > 0.55 ? 0.26 : 0.03 + 0.12 * life)) {
    const w = Math.min(u1 - u0 - 0.5, d.range(0.7, 1.5)), a = d.range(u0 + 0.2, u1 - w - 0.2), y = d.range(0.75, 1.35);
    scrawl(out.low, (r, h, e) => f.p(a + r, y0 + y + h, o + 0.01 + e), w, 0.028, d);
  }
  for (let k = 0; k < n + old; k++) {
    const gone = k >= n, i = gone ? d.pick([22, 22, 17, 30, 31]) : d.pick([10, 11, 13, 14, 18, 20]), s = d.pick([0.21, 0.297]), u = d.range(u0 + 0.35, u1 - 0.35), y = d.range(1.05, 1.6);
    if (hung.some((h) => Math.abs(h[0] - u) < (h[2] + s) / 2 + 0.01 && Math.abs(h[1] + h[2] / 2 - y - s / 2) < (h[2] + s) / 2 + 0.01)) continue;
    hung.push([u, y, s]);
    if (gone) torn(out.walls, (r, h, e) => f.p(u - s / 2 + r, y0 + y + h, o + 0.012 + e), s, s * 1.3, 'Y', i, d);
    else stick(out, f, 'Y', i, u, y0 + y, s, s, o + 0.012, 0, d, 0.8);
  }
}

/** between two shops the way up to the other floors: the letter boxes and the bills on its side walls, who is on which floor, a skirting. `list`: the plates of its tenants */
export function passage(out: FrontOut, f: Plane, u0: number, u1: number, y0: number, head: number, deep: number, list: readonly number[], d: Dice) {
  // (too shallow for letter boxes: at a house's sharp corner)
  if (deep < 0.8) return;
  const { walls, low } = out, first = u0 < 0.7 || (f.L - u1 >= 0.7 && d.chance(0.5));
  for (const left of [true, false]) {
    // (`k` m along the side wall, from the left for whoever looks at it, `e` m off it)
    const at = (k: number, h: number, e: number): V3 => (left ? f.p(u0 + e, y0 + h, -k) : f.p(u1 - e, y0 + h, k - deep)), flat = (a: number, b: number, h0: number, h1: number, e: number, c: Paint) => low.quad(at(a, h0, e), at(b, h0, e), at(b, h1, e), at(a, h1, e), c);
    // (a house's corner is thin: nothing hangs on this wall where another front's papers and cloths are a hand's breadth behind it)
    const thin = (left ? u0 : f.L - u1) < 0.7;
    const board = (r: Region, i: number, a: number, b: number, h0: number, h1: number, e: number, lit: number, wear: number) => { if (thin) return; const [s0, t0, s1, t1] = signUv(r, i); walls.board(at(a, h0, e), at(b, h0, e), at(b, h1, e), at(a, h1, e), [s0 + 1e-3, t0 + 1e-3, s1 - 1e-3, t1 - 1e-3], lit, { make: MAKE.vinyl, box: CASE.white, seed: d.int(4096), wear }); };
    flat(0, deep, 0, 0.09, 0.012, DARK);
    if (left === first) {
      // a bank of steel letter boxes, one a little open; over it what was put up by whoever looks after the house
      const n = 3, m = Math.min(5, Math.max(2, Math.ceil((list.length + 3) / n))), w = 0.245, h = 0.15, a = (deep - n * w) / 2, h0 = 0.86, grey = paint(d.pick(['#a9aeae', '#8c9292', '#c3c1b6']), STUFF.metal), ajar = d.int(n * m * 3), slot = paint('#17191a', STUFF.plaster);
      flat(a - 0.02, a + n * w + 0.02, h0 - 0.02, h0 + m * h + 0.02, 0.03, DARK);
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
        const b = a + i * w, y = h0 + j * h, e = j * n + i === ajar ? 0.075 : 0.036;
        flat(b + 0.005, b + w - 0.005, y + 0.005, y + h - 0.005, e, grey), flat(b + 0.03, b + w - 0.03, y + h - 0.038, y + h - 0.022, e + 0.002, slot);
      }
      const y = h0 + m * h + 0.1;
      for (let i = 0, k = a + 0.02; i < 2 + d.int(2) && y + 0.25 < head - y0; i++, k += 0.25) board('Y', d.pick([10, 11, 13, 14, 18, 20]), k, k + 0.21, y, y + 0.21, 0.01, 0.05, 0.5);
    } else {
      // who is on which floor, in a frame of its own; beside it a poster, or two
      const m = Math.min(list.length, 7), w = 0.36, h = 0.18, a = left ? 0.1 : deep - 0.46, h0 = 1.0;
      if (m && !thin) flat(a - 0.03, a + w + 0.03, h0 - 0.03, h0 + m * h + 0.03, 0.012, DARK);
      for (let i = 0; i < m; i++) board('N', list[i], a, a + w, h0 + i * h + 0.004, h0 + (i + 1) * h - 0.004, 0.018, 0.16, 0.3);
      const b = left ? 0.62 : 0.12;
      if (!m || d.chance(0.75)) board('Q', d.pick([1, 8, 9, 12, 16, 17, 18, 19]), b, b + 0.36, 1.08, 1.59, 0.012, 0.08, 0.5);
      if (d.chance(0.4)) board('Y', d.pick([10, 11, 13, 14]), b + 0.06, b + 0.27, 1.66, 1.87, 0.012, 0.05, 0.6);
    }
  }
}
