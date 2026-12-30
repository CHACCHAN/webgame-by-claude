// What stands at the kerb, made as it is made here in the ward: concrete poles with their steps, bands, sleeves and plates, cross
// arms and insulators, transformers, the telephone companies' boxes and coils; signals in their cases; plates with the ribs
// and clamps on their backs; guard pipes, cabinets, post and telephone boxes, machines that sell drinks. `street.ts` says where; how it
// all looks (concrete, zinc, chipped paint, a lamp's diodes) is `furnitureLook.ts`. DOM-free.
import { torn } from './bills';
import type { Walls } from './houses';
import { Dice, STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { bar, disc, pipe, rounded, slack, turned } from './shapes';
import type { Plane } from './shops';
import { scrawl } from './scrawl';
import { CASE, MAKE, plateUv, signUv, type Region } from './signs';
import type { Placed, StreetOut } from './street';

export const ZINC = paint('#9da2a3', STUFF.galv), BOLT = paint('#6d7072', STUFF.galv), LACK = { white: paint('#dedfda', STUFF.worn), brown: paint('#4a3b30', STUFF.worn), grey: paint('#8c9091', STUFF.worn), dark: paint('#2b2d2f', STUFF.worn), cream: paint('#cfc9b6', STUFF.worn), red: paint('#a81f1b', STUFF.worn), yellow: paint('#d8a514', STUFF.worn), box: paint('#c3c6c2', STUFF.worn) } as const;
const PORCELAIN = paint('#e4e2d8', STUFF.tile), RUBBER = paint('#17181a', STUFF.plaster), PLASTIC = paint('#8b8f90', STUFF.plaster), IVORY = paint('#d2ccba', STUFF.plaster), BLACK = paint('#141516', STUFF.paint), STEEL = paint('#b9bcbb', STUFF.metal);

/** the concrete of a pole and what is wound round it: drawn by its own look from the height over the ground, a number and which it is */
export const SHAFT = { concrete: 0, tiger: 1, sheet: 2 } as const;
/** a pole's vertex: `h` m over the ground (to 16), a number of its own, `SHAFT` */
const at16 = (h: number, seed: number, which: number): Paint => [Math.max(0, Math.min(255, Math.round((h * 255) / 16))), seed, which, STUFF.pole];
function shaft(out: Solids, x: number, y: number, z: number, h0: number, h1: number, r0: number, r1: number, n: number, seed: number, which: number) {
  const o = out.count, s = (r0 - r1) / (h1 - h0);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, a = Math.cos(t), b = Math.sin(t);
    out.vertex(x + a * r0, y + h0, z + b * r0, a, s, b, at16(h0, seed, which)), out.vertex(x + a * r1, y + h1, z + b * r1, a, s, b, at16(h1, seed, which));
  }
  for (let i = 0; i < n; i++) {
    const k = o + 2 * i;
    out.index.push3(k, k + 1, k + 2), out.index.push3(k + 1, k + 3, k + 2);
  }
}

/** a printed plate bent round a post: its middle at the bearing `t`, its foot `h` over the ground */
function wrapped(faces: Walls, x: number, y: number, z: number, t: number, h: number, w: number, high: number, r: number, region: Region, i: number, seed: number, wear: number, make: number = MAKE.vinyl) {
  const [u0, v0, u1, v1] = signUv(region, i), n = 3, span = w / r, at = (k: number, up: number): V3 => { const a = t - span / 2 + (span * k) / n; return [x + Math.sin(a) * r, y + h + up, z + Math.cos(a) * r]; };
  for (let k = 0; k < n; k++) faces.board(at(k, 0), at(k + 1, 0), at(k + 1, high), at(k, high), [u0 + ((u1 - u0) * k) / n, v0, u0 + ((u1 - u0) * (k + 1)) / n, v1], 0, { make, box: CASE.white, seed, wear, W: w, x0: (w * k) / n });
}
/** what is left of a bill on a post */
const scrap = (faces: Walls, x: number, y: number, z: number, t: number, h: number, s: number, r: number, i: number, d: Dice) =>
  torn(faces, (u, up, o) => { const a = t + (u - s / 2) / r; return [x + Math.sin(a) * (r + o), y + h + up, z + Math.cos(a) * (r + o)]; }, s, s * 1.3, 'Y', i, d);
/** a steel band round a pole, its bolt */
function band(out: Solids, x: number, y: number, z: number, h: number, r: number, t: number) {
  out.tube(x, z, y + h, y + h + 0.032, r + 0.005, r + 0.005, 10, ZINC, false);
  out.box(x + Math.sin(t) * (r + 0.02), z + Math.cos(t) * (r + 0.02), y + h - 0.004, y + h + 0.036, 0.05, 0.04, Math.cos(t), -Math.sin(t), ZINC, 63);
}
/** an insulator standing on an arm: white china in sheds, the wire's bed on top */
const insulator = (out: Solids, x: number, y: number, z: number, fine: boolean) => turned(out, x, z, fine ? [[y, 0.022], [y + 0.03, 0.055], [y + 0.06, 0.03], [y + 0.085, 0.06], [y + 0.115, 0.034], [y + 0.14, 0.05], [y + 0.18, 0.026], [y + 0.185, 0]] : [[y, 0.03], [y + 0.07, 0.056], [y + 0.185, 0.02]], fine ? 7 : 5, PORCELAIN);

/** where the lines run past a pole (m over the ground, to either side): `street.ts` hangs them there */
export const LINES: readonly (readonly [number, number, number])[] = [[11.4, -0.75, 0.011], [11.4, 0.25, 0.011], [11.4, 0.75, 0.011], [8.95, 0.21, 0.014], [8.65, 0.21, 0.014], [6.1, 0.2, 0.03], [5.72, 0.17, 0.024]];

/** a splice's sleeve: black only when new, polythene goes grey in the sun and dust lies on it */
const SLEEVE = paint('#424446', STUFF.plaster);
/** a splice of a telephone or television line in its black sleeve, `L` long: it hangs in the line (`at`: the place on it, m from its beginning), `r` thick */
export function splice(low: Solids, at: (s: number) => V3, m: number, L: number, r: number) {
  const e = [[-L / 2 - 0.07, 0.028], [-L / 2, r * 0.86], [-L / 2 + 0.03, r], [L / 2 - 0.03, r], [L / 2, r * 0.86], [L / 2 + 0.07, 0.028]];
  for (let i = 0; i + 1 < e.length; i++) bar(low, at(m + e[i][0]), at(m + e[i + 1][0]), e[i][1], e[i + 1][1], 8, SLEEVE);
}

/** a utility pole of spun concrete, 12 m: what the power company has on it, and lower down the telephones' */
export function pole(o: StreetOut, q: Placed, seed: number, power: number) {
  const { x, y, z, a, p } = q, d = new Dice(seed), H = 11.75 + d.next() * 0.5, tall = o.tall, low = o.low, s = Math.sin(a), c = Math.cos(a), own = d.int(200), fine = o.fine !== false;
  const R = (h: number) => 0.17 - 0.07 * (h / H), to = (r: number, h: number, f: number): V3 => [x + c * r + s * f, y + h, z - s * r + c * f];
  shaft(tall, x, y, z, 0, H, R(0), R(H), fine ? 16 : 11, own, SHAFT.concrete);
  tall.tube(x, z, y + H, y + H + 0.03, R(H) + 0.006, R(H) - 0.02, 12, PLASTIC);
  // ---- the arm of the high voltage across the street's direction, braced; its insulators
  const arm = 11.21, W = 1.76;
  tall.box(x + c * 0.13, z - s * 0.13, y + arm - 0.038, y + arm + 0.038, W, 0.075, s, c, ZINC, 63);
  for (const k of [-1, 1]) bar(tall, to(0.11, arm - 0.55, 0.02 * k), to(0.13, arm - 0.03, 0.55 * k), 0.013, 0.013, 4, ZINC);
  for (const k of [-0.75, -0.25, 0.25, 0.75]) { const v = to(0.13, arm + 0.038, k); insulator(tall, v[0], v[1], v[2], fine); }
  // the low voltage under it: racks with china reels on both sides
  for (const k of [-1, 1]) {
    bar(low, to(0, 9.08, R(9) * k), to(0, 9.08, 0.24 * k), 0.012, 0.012, 4, ZINC), bar(low, to(0, 8.52, R(9) * k), to(0, 8.52, 0.24 * k), 0.012, 0.012, 4, ZINC), bar(low, to(0, 8.45, 0.21 * k), to(0, 9.14, 0.21 * k), 0.009, 0.009, 4, ZINC);
    for (const h of [8.65, 8.95]) { const v = to(0, h - 0.035, 0.21 * k); fine ? turned(low, v[0], v[2], [[v[1], 0.03], [v[1] + 0.02, 0.042], [v[1] + 0.035, 0.026], [v[1] + 0.05, 0.042], [v[1] + 0.07, 0.03]], 7, PORCELAIN) : low.tube(v[0], v[2], v[1], v[1] + 0.07, 0.038, 0.038, 5, PORCELAIN, false); }
  }
  // steps for the linesman, from above a child's reach
  for (let h = 1.8, k = 1; h < 10.6; h += 0.45, k = -k) bar(low, to(R(h) * 0.9 * k, h, 0), to((R(h) + 0.17) * k, h, 0), 0.009, 0.009, fine ? 5 : 3, BOLT), fine && bar(low, to((R(h) + 0.165) * k, h, 0), to((R(h) + 0.17) * k, h + 0.035, 0), 0.009, 0.009, 4, BOLT);
  if (p & 2) {
    // ---- transformers: one hung to the road's side, or two along the street
    const cans: [number, number][] = d.chance(0.6) ? [[0, 0.44]] : [[-0.45, 0.02], [0.45, 0.02]], h0 = 9.42, h1 = h0 + d.range(0.78, 0.98), r = d.range(0.22, 0.26), grey = paint(d.pick(['#a9aeac', '#b4b6b0', '#9aa19f']), STUFF.worn);
    for (const [i, [u, f]] of cans.entries()) {
      const v = to(u, h0, f), top = y + h1, l = Math.hypot(u, f);
      turned(tall, v[0], v[2], [[v[1] - 0.012, r * 0.9], [v[1], r + 0.012], [v[1] + 0.03, r + 0.012], [v[1] + 0.035, r], [top - 0.05, r], [top - 0.045, r + 0.022], [top - 0.005, r + 0.022], [top + 0.05, r * 0.72], [top + 0.062, 0]].slice(...(fine ? [0] : [2])) as [number, number][], fine ? 14 : 9, grey);
      // the hanger between can and pole, the lugs it is lifted by, its number on a plate
      for (const h of [h0 + 0.16, h1 - 0.22]) bar(tall, to((u / l) * R(h) * 0.9, h, (f / l) * R(h) * 0.9), to((u / l) * (l - r), h, (f / l) * (l - r)), 0.03, 0.03, 4, ZINC);
      wrapped(o.faces, v[0], y, v[2], a, h0 + 0.42, 0.2, 0.1, r + 0.006, 'Z', (own + i) & 3 ? 14 : 8, own, 0.4);
      // bushings: two tall ones on the lid, three short ones in its side; what leads from them to the lines
      for (const k of [-0.11, 0.11]) {
        const b = to(u + k, h1 + 0.03, f);
        turned(tall, b[0], b[2], [[b[1], 0.028], [b[1] + 0.03, 0.045], [b[1] + 0.05, 0.026], [b[1] + 0.075, 0.042], [b[1] + 0.1, 0.022], [b[1] + 0.15, 0.018], [b[1] + 0.16, 0]], 6, PORCELAIN);
        slack(low, [b[0], b[1] + 0.15, b[2]], to(0.13, arm - 0.05, k * 4), 0.1, 0.008, 4, RUBBER);
      }
      for (const k of [-0.1, 0, 0.1]) {
        const m = to(u + k, h0 + 0.72, f + Math.sqrt(r * r - k * k) - 0.01), e = to(u + k, h0 + 0.72, f + r + 0.07);
        bar(low, m, e, 0.02, 0.014, 6, PORCELAIN), slack(low, e, to(0.02, k > 0 ? 8.95 : 8.65, 0.21), 0.16, 0.009, 4, RUBBER);
      }
    }
    // fused switches under the arm: china, each with its lead
    for (const k of [-0.55, 0.5]) {
      const v = to(0.2, arm - 0.38, k);
      turned(low, v[0], v[2], [[v[1], 0.03], [v[1] + 0.02, 0.05], [v[1] + 0.24, 0.05], [v[1] + 0.3, 0.03]], 7, PORCELAIN), slack(low, [v[0], v[1], v[2]], to(0.08, 10.5, k * 0.2), 0.05, 0.008, 3, RUBBER);
    }
  }
  // ---- the telephones' and the television's lines: a coil of spare fibre, a box on the pole (the splices in their black sleeves hang
  // in the lines themselves: `splice`, where `street.ts` lays them)
  const way = d.chance(0.5) ? 1 : -1;
  // (dice of the sleeves that hung here in the air beside poles without a line, until 12-26: thrown on, so that all else stays as it was)
  if (d.chance(0.6)) d.next(), d.next();
  if (d.chance(0.45)) d.next(), d.next();
  if (d.chance(0.5)) {
    // (a coil: wound twice, a little out of round)
    const m = d.range(5.15, 5.4), u0 = -way * (R(5) + 0.06), r = d.range(0.2, 0.26), n = fine ? 14 : 9;
    pipe(low, Array.from({ length: 2 * n + 1 }, (_, i): V3 => { const t = (i / n) * Math.PI * 2, w = r * (i > n ? 1.07 : 0.97); return to(u0 - way * 0.01 * (i / n), m + Math.sin(t) * w * 1.12, Math.cos(t) * w); }), 0.011, fine ? 4 : 3, RUBBER);
  }
  if (d.chance(0.55)) {
    const h = d.range(4.45, 4.8), v = to(way * (R(4.6) + 0.07), h, 0);
    rounded(low, v[0], v[2], y + h, y + h + 0.34, 0.22, 0.13, s, c, 0.02, d.chance(0.5) ? IVORY : PLASTIC), low.box(v[0], v[2], y + h - 0.03, y + h, 0.1, 0.06, s, c, RUBBER, 63);
    slack(low, [v[0], y + h, v[2]], to(way * 0.12, 5.7, 0.14), 0.25, 0.009, 5, RUBBER);
  }
  // what goes down into the ground: cables, the last metres of them in pipes
  for (let k = 0, n = d.int(3) + (p & 2 ? 1 : 0), t = a + Math.PI + d.range(-0.7, 0.7); k < n; k++, t += 0.55) {
    const u = Math.sin(t), v = Math.cos(t), high = d.range(2.1, 2.7), r = d.pick([0.022, 0.03, 0.04]), run = (h: number, off: number): V3 => [x + u * (R(h) + off), y + h, z + v * (R(h) + off)];
    bar(low, run(0, r), run(high, r), r, r, 7, d.chance(0.6) ? PLASTIC : ZINC), pipe(low, [run(high - 0.02, r), run(3.6, 0.012), run(5.7 + k * 0.2, 0.012)], 0.011, 4, RUBBER);
  }
  for (const [i, h] of [2.42, 3.32, 4.36, 5.68, 6.04, 7.3, 8.5, 9.05, 10.5].entries()) if ((i > 2 || d.chance(0.6)) && (fine || i < 5)) band(low, x, y, z, h, R(h), a + d.range(-2, 2));
  // ---- the lamp of the street's own association
  if (p & 1) {
    const h = 5.1, r = 1.05, e = to(0, h, r), col = d.chance(0.5) ? paint('#8c9091', STUFF.worn) : LACK.cream;
    pipe(tall, [to(0, h - 0.3, 0.12), to(0, h - 0.06, 0.4), to(0, h + 0.05, 0.86)], 0.021, 7, ZINC), band(tall, x, y, z, h - 0.32, R(h), a);
    rounded(tall, e[0], e[2], y + h, y + h + 0.075, 0.5, 0.19, s, c, 0.05, col, 0.03), tall.box(...flat(to(0, 0, r - 0.05)), y + h + 0.074, y + h + 0.12, 0.05, 0.05, s, c, BLACK);
    const lens = (u: number, f: number): V3 => to(u, h - 0.004, r + f);
    tall.quad(lens(0.07, 0.18), lens(-0.07, 0.18), lens(-0.07, -0.18), lens(0.07, -0.18), LENS), tall.box(e[0], e[2], y + h - 0.003, y + h, 0.5, 0.19, s, c, col, 32);
    o.lamps.push(e[0], y + h - 0.02, e[2], 1, power, h - 0.02);
  }
  // ---- at people's height: the black and yellow sheet for the drivers, or a grey one no bill sticks to; the companies' plates; bills
  const wrap = d.chance(0.62) ? SHAFT.tiger : d.chance(0.55) ? SHAFT.sheet : SHAFT.concrete, foot = wrap === SHAFT.tiger ? 0.42 : 0.75, head = foot + (wrap === SHAFT.tiger ? d.pick([0.9, 1.2, 1.2]) : 1.25), ad = d.chance(0.36);
  if (wrap) shaft(low, x, y, z, foot, head, R(foot) + 0.006, R(head) + 0.006, 16, own, wrap);
  const face = a + d.pick([0, 0, 1.4, -1.4]);
  if (ad) {
    const cell = signUv('E', d.int(14)), N = 6, r = R(2.4) + 0.013, from = a + d.next();
    for (let i = 0; i < 2 * N; i++) {
      const u0 = cell[0] + ((cell[2] - cell[0]) * (i % N)) / N, u1 = u0 + (cell[2] - cell[0]) / N, at = (k: number, h: number): V3 => [x + Math.sin(from + (k / N) * Math.PI) * r, y + h, z + Math.cos(from + (k / N) * Math.PI) * r];
      o.faces.board(at(i, 1.8), at(i + 1, 1.8), at(i + 1, 3.18), at(i, 3.18), [u0, cell[1], u1, cell[3]], 0, { make: MAKE.vinyl, box: CASE.white, seed: own, x0: ((i % N) * Math.PI * r) / N, W: 9, wear: 0.6 });
    }
  }
  const plates = ad ? 3.42 : Math.max(2.05, head + 0.12);
  wrapped(o.faces, x, y, z, face, plates, 0.2, 0.09, R(plates) + 0.007, 'Z', d.int(8), own, 0.5);
  if (d.chance(0.8)) wrapped(o.faces, x, y, z, face + d.range(-0.25, 0.25), plates + 0.14, 0.17, 0.075, R(plates) + 0.007, 'Z', 9, own + 1, 0.5);
  if (!ad && wrap === SHAFT.concrete) for (let k = 0, n = 1 + d.int(4), h = 1.0; k < n && h < 1.85; k++) {
    const size = d.range(0.07, 0.16), t = a + d.range(-2.2, 2.2), i = d.pick([22, 22, 13, 14, 18, 22]);
    i === 22 ? scrap(o.faces, x, y, z, t, h, size, R(h) + 0.004, d.pick([22, 14, 17, 31]), d) : wrapped(o.faces, x, y, z, t, h, size, size, R(h) + 0.004, 'Y', i, own + k, 0.9), (h += size * 1.3 + 0.03);
  }
  // an advertisement hung from it, over 4.5 m on the road's side (what the towns' rules on outdoor advertising allow a pole)
  if (!(p & 1) && d.chance(0.2)) {
    const cell = signUv('E', d.int(14)), at = (f: number, h: number, k: number): V3 => [x + s * f + c * k, y + h, z + c * f - s * k];
    for (const [f0, f1, k] of [[0.7, 0.24, 0.027], [0.24, 0.7, -0.027]]) o.faces.board(at(f0, 4.6, k), at(f1, 4.6, k), at(f1, 5.82, k), at(f0, 5.82, k), cell, 0, { seed: own, wear: 0.6 });
    tall.box(x + s * 0.47, z + c * 0.47, y + 4.58, y + 5.84, 0.05, 0.5, c, -s, LACK.grey, 0b111100);
    for (const h of [4.72, 5.7]) bar(tall, to(0, h, 0), to(0, h, 0.26), 0.016, 0.016, 5, ZINC), band(tall, x, y, z, h - 0.016, R(h), a);
  }
  o.posts.push(x, z, 0.19, 6);
}
const flat = (v: V3): [number, number] => [v[0], v[2]];
/** What a steel post in the pavement has gathered at the height of one's hand: its owner's plate, stickers, what is left of others, rings of tape; the more, the livelier the street. `R(h)`: how thick it is there. */
export function aged(o: StreetOut, x: number, y: number, z: number, a: number, R: (h: number) => number, life: number, number: number) {
  const d = new Dice(Math.imul(Math.round(x * 100) + 7919 * Math.round(z * 100), 48271)), n = d.int(2 + Math.round(3 * life));
  wrapped(o.faces, x, y, z, a + Math.PI / 2 + d.range(-0.2, 0.2), 1.95, 0.13, 0.058, R(1.95) + 0.004, 'Z', number, d.int(255), 0.45);
  for (let k = 0, h = d.range(1.2, 1.4); k < n && h < 1.85; k++) {
    const size = d.range(0.06, 0.13), t = a + d.range(-2.6, 2.6), i = d.pick([22, 22, 13, 14, 18, 22, 22]);
    i === 22 ? scrap(o.faces, x, y, z, t, h, size, R(h) + 0.0035, d.pick([22, 14, 17, 31]), d) : wrapped(o.faces, x, y, z, t, h, size, size, R(h) + 0.0035, 'Y', i, k, 0.9), (h += size * d.range(0.5, 1.3));
  }
  // (tape that held a notice once: a turn or two of it, one end loose)
  if (d.chance(0.35)) { const h = d.range(1.3, 2.3), r = R(h) + 0.002; o.low.tube(x, z, y + h, y + h + d.pick([0.018, 0.045, 0.05]), r, r, 12, paint(d.pick(['#b9b4a2', '#d7d6cf', '#8f8b7c', '#2c2d2d']), STUFF.worn), false); }
}
/** a lamp's lens: how bright it is comes from the time of day */
const LENS: Paint = [1, 0.98, 0.94, STUFF.lamp];

/** a steel post in the pavement: its foot in mortar, a flange with bolts or none, its cap */
export function post(out: Solids, x: number, y: number, z: number, h: number, r0: number, r1: number, n: number, c: Paint, flange = 0) {
  if (flange) {
    out.tube(x, z, y, y + 0.022, flange, flange, 12, c);
    for (let i = 0; i < 4; i++) { const t = (i / 4) * Math.PI * 2 + 0.78; out.tube(x + Math.cos(t) * flange * 0.74, z + Math.sin(t) * flange * 0.74, y + 0.02, y + 0.055, 0.015, 0.012, 5, ZINC); }
  } else out.tube(x, z, y, y + 0.012, r0 + 0.05, r0 + 0.035, 10, paint('#8d8a83', STUFF.concrete));
  out.tube(x, z, y + 0.01, y + h, r0, r1, n, c, false), turned(out, x, z, [[y + h, r1 + 0.004], [y + h + r1 * 0.35, r1 * 0.8], [y + h + r1 * 0.55, 0]], n, c);
}

/** a lamp of a signal: which controller, which phase it shows, which of its lamps; and the place on it (0 … 1 to the right and up) */
const lens = (controller: number, phase: number, which: number, i: number, j: number): Paint => [controller & 255, (phase + 2 * (controller >> 8)) * 16 + 1 + 13 * j, which * 32 + 1 + 29 * i, STUFF.signal];
export const LAMP_OF = { green: 0, amber: 1, red: 2, walk: 3, stand: 4 } as const;
/** the lamp itself, `w` across: a square of which `furnitureLook.ts` draws the round lens or the figure, and the case's front round it */
function lamp(out: Solids, m: V3, s: number, c: number, w: number, controller: number, phase: number, which: number) {
  const k = out.count;
  for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) out.vertex(m[0] + c * (i - 0.5) * w, m[1] + (j - 0.5) * w, m[2] - s * (i - 0.5) * w, s, 0, c, lens(controller, phase, which, i, j));
  out.index.push3(k, k + 1, k + 2), out.index.push3(k, k + 2, k + 3);
}

/** The three diodes and curved hoods, both on a pole and on the sign ring.
 * `to` measures from the centre of the case's back, horizontally right, up and towards the driver. */
export function vehicleLamps(out: Solids, to: (r: number, h: number, d: number) => V3, s: number, c: number, ctl: number, phase: number, deep = 0.13, fine = true) {
  for (const [k, which] of [[-0.36, LAMP_OF.green], [0, LAMP_OF.amber], [0.36, LAMP_OF.red]] as const) {
    lamp(out, to(k, 0, 0.112), s, c, 0.33, ctl, phase, which);
    hood(out, to(k, 0, .105), s, c, deep, fine ? 16 : 9);
  }
}

// Close an existing ring. Taking the actual corners keeps every
// crease of the case and the slope of the tapered arm, including
// when the worker uses fewer sides. Give the lid a flat normal.
function lid(out: Solids, first: number, step: number, n: number, nx: number, ny: number, nz: number, coat: Paint) {
  const start = out.count, p = out.pos.a;
  for (let i = 0; i < n; i++) {
    const j = 3 * (first + step * i);
    out.vertex(p[j], p[j + 1], p[j + 2], nx, ny, nz, coat);
    if (i >= 2) out.index.push3(start, start + i - 1, start + i);
  }
}

function signalCase(out: Solids, m: V3, top: number, w: number, d: number, r: number, s: number, c: number) {
  const first = out.count;
  rounded(out, m[0], m[2], m[1], top, w, d, c, -s, r, LACK.box, .02);
  // rounded emits bottom, shoulder and crown per corner.
  lid(out, first, 3, 8, 0, -1, 0, LACK.box);
}

// A bent sheet, open below the lens. Rounded on both sides, dark
// inside, with a 4 mm return over the front and both cut ends.
function hood(out: Solids, m: V3, s: number, c: number, deep: number, n: number) {
  const inner = .163, outer = .167, drop = .02;
  const normal = (p: V3, x: number, y: number, z: number, paint: Paint) => {
    const scale = 1 / Math.hypot(x, y, z);
    out.vertex(...p, (c * x + s * z) * scale, y * scale, (c * z - s * x) * scale, paint);
  };
  for (let i = 0; i <= n; i++) {
    const t = -.42 + i / n * (Math.PI + .84), a = Math.cos(t), b = Math.sin(t);
    const depth = deep * (.45 + .55 * Math.max(0, b)), slope = b > 0 ? deep * .55 * a / .165 : 0;
    const at = (r: number, f: number): V3 => [m[0] + c * r * a + s * f, m[1] + r * b - (f ? drop : 0), m[2] - s * r * a + c * f];
    const A = at(outer, 0), B = at(outer, depth), C = at(inner, 0), D = at(inner, depth);
    if (!i) out.quad(C, A, B, D, LACK.box);
    const k = out.count, j = k - 6, lean = drop / depth;
    normal(A, a, b, lean * b, LACK.box);
    normal(B, a + lean * slope, b, lean * b, LACK.box);
    normal(C, -a, -b, -lean * b, BLACK);
    normal(D, -a - lean * slope, -b, -lean * b, BLACK);
    normal(B, slope * b, -slope * a, 1, LACK.box);
    normal(D, slope * b, -slope * a, 1, LACK.box);
    if (!i) continue;
    out.index.push3(j, k, k + 1), out.index.push3(j, k + 1, j + 1);
    out.index.push3(j + 2, j + 3, k + 3), out.index.push3(j + 2, k + 3, k + 2);
    out.index.push3(j + 4, k + 4, k + 5), out.index.push3(j + 4, k + 5, j + 5);
    if (i === n) out.quad(A, C, D, B, LACK.box);
  }
}

/** the signal of the vehicles: a flat case of diodes on an arm over the road, as the ward has had them since the bulbs went */
export function signal(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, reach = p & 7, rest = Math.floor(p / 8), phase = rest & 1, ctl = rest >> 1, out = o.tall, low = o.low, s = Math.sin(a), c = Math.cos(a), d = new Dice(seed);
  // the pole stands at the left kerb of those who look at the lamps: its arm runs to their right, over the carriageway
  const H = 6.3, h1 = 5.35, to = (r: number, h: number, f = 0): V3 => [x + c * r + s * f, y + h, z - s * r + c * f], coat = d.chance(0.35) ? LACK.brown : ZINC;
  post(out, x, y, z, H, 0.1, 0.075, 14, coat);
  const end = reach + 0.4, mid = Math.max(0.75, reach - 0.35), W = 1.16, hc = h1 + 0.32;
  if (reach) {
    for (const h of [h1 + .55, h1 + .1]) {
      // bar emits the two ends in pairs around the arm.
      const second = out.count + 1, length = Math.hypot(end, .12);
      bar(out, to(0, h - .12), to(end, h), .038, .03, 8, coat);
      lid(out, second, 2, out.sides(8), c * end / length, .12 / length, -s * end / length, coat);
      out.tube(x, z, y + h - .2, y + h - .03, .098, .098, 12, coat, false);
    }
    for (let r = 0.7; r < end - 0.2; r += 0.9) bar(out, to(r, h1 + 0.55 - 0.12 * (1 - r / end)), to(r, h1 + 0.1 - 0.12 * (1 - r / end)), 0.012, 0.012, 5, coat);
    // (the cable along the arm, hanging a little from its ties)
    for (let r = 0.1; r < mid - W / 2; r += 0.6) slack(low, to(r, h1 + 0.4), to(Math.min(r + 0.6, mid - W / 2), h1 + 0.4), 0.04, 0.009, 3, RUBBER);
  } else {
    // Across a T junction there is no long arm. Two short rails
    // tie the holders to the pole and reach into the case itself.
    const length = mid + .4;
    for (const h of [y + hc - .12, y + hc + .12])
      out.box(...flat(to(length / 2, 0, -.026)), h - .025, h + .025, length, .07, c, -s, coat, 0b111101);
  }
  // the case: three lamps side by side, the green on the left; behind it its two holders
  signalCase(out, to(mid, h1 + .115, .055), y + h1 + .525, W, .1, .03, s, c);
  for (const k of [-0.36, 0.36]) low.box(...flat(to(mid + k, 0, -0.02)), y + h1 + 0.02, y + h1 + 0.6, 0.05, 0.06, c, -s, ZINC, 63);
  for (const k of [-0.36, 0, 0.36]) low.box(...flat(to(mid + k, 0, -0.004)), y + h1 + 0.17, y + h1 + 0.47, 0.3, 0.012, c, -s, LACK.box, 63);
  // the junction's name beside it, towards the post; on a short arm under the lamps
  const name = o.boards.plates[ctl] ?? -1, r = mid;
  if (name >= 0) reach >= 3 ? plate(o, x, y + hc, z, s, c, r - W / 2 - 0.86, 0.06, 1.44, 0.356, plateUv(name)) : plate(o, x, y + h1 - 0.16, z, s, c, r + 0.1, 0.06, 1.44, 0.356, plateUv(name));
  vehicleLamps(out, (r, h, f) => to(mid + r, hc + h, f), s, c, ctl, phase, .13, o.fine);
  if (d.chance(0.45)) {
    // the box of its wires on the post, its door towards the pavement
    const v = to(0, 0, -0.2), h = d.range(2.2, 2.5);
    rounded(low, v[0], v[2], y + h, y + h + 0.52, 0.34, 0.2, c, -s, 0.02, d.chance(0.5) ? LACK.cream : LACK.box), door(low, v[0], v[2], y + h, 0.34, 0.2, 0.52, -s, -c);
    pipe(low, [to(0.05, h, -0.18), to(0.05, h - 0.3, -0.12), to(0.05, 0, -0.12)], 0.016, 6, PLASTIC);
  }
  wrapped(o.faces, x, y, z, a + Math.PI / 2, 1.75, 0.15, 0.066, 0.099, 'Z', 10, seed & 255, 0.4);
  for (let k = 0, n = d.int(4); k < n; k++) { const t = a + d.range(-3, 3), i = d.pick([22, 13, 22]); i === 22 ? scrap(o.faces, x, y, z, t, 1.0 + 0.2 * k, 0.11, 0.1035, d.pick([22, 14, 17]), d) : wrapped(o.faces, x, y, z, t, 1.0 + 0.2 * k, 0.1, 0.1, 0.1035, 'Y', i, k, 0.9); }
  o.posts.push(x, z, 0.12, 6);
}

/** the leaf of a box's door: the gap round it, two hinges, a handle; on the side that looks along (s, c) */
function door(out: Solids, x: number, z: number, y: number, w: number, deep: number, h: number, s: number, c: number) {
  const at = (r: number, up: number, f: number): V3 => [x + c * r + s * (deep / 2 + f), y + up, z - s * r + c * (deep / 2 + f)], a = w / 2 - 0.03, dark = paint('#3a3c3b', STUFF.plaster);
  for (const [r0, r1, h0, h1] of [[-a, a, 0.03, 0.035], [-a, a, h - 0.045, h - 0.04], [-a, -a + 0.005, 0.03, h - 0.04], [a - 0.005, a, 0.03, h - 0.04]]) out.quad(at(r0, h0, 0.002), at(r1, h0, 0.002), at(r1, h1, 0.002), at(r0, h1, 0.002), dark);
  out.box(...flat(at(a - 0.05, 0, 0.008)), y + h * 0.46, y + h * 0.46 + Math.min(0.13, h * 0.2), 0.022, 0.016, c, -s, STEEL, 63);
  for (const k of [0.16, 0.8]) out.box(...flat(at(-a + 0.004, 0, 0.006)), y + h * k, y + h * k + 0.06, 0.016, 0.012, c, -s, STEEL, 63);
}

/** the people's signal: two flat lamps with the standing and the walking figure; low on some posts the button one asks with */
export function walkSignal(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, rest = Math.floor(p / 8), phase = rest & 1, ctl = rest >> 1, out = o.tall, low = o.low, s = Math.sin(a), c = Math.cos(a), d = new Dice(seed), to = (r: number, h: number, f = 0): V3 => [x + c * r + s * f, y + h, z - s * r + c * f];
  post(out, x, y, z, 3.26, 0.06, 0.055, 12, d.chance(0.35) ? LACK.brown : ZINC);
  signalCase(out, to(0, 2.42, .15), y + 3.18, .37, .09, .025, s, c);
  for (const h of [2.55, 3.05]) low.box(...flat(to(0, 0, 0.08)), y + h - 0.02, y + h + 0.02, 0.05, 0.07, c, -s, ZINC, 63);
  for (const [h, which] of [[2.99, LAMP_OF.stand], [2.62, LAMP_OF.walk]] as const) {
    lamp(out, to(0, h, 0.2), s, c, 0.3, ctl, phase, which);
    const hood = to(0, h, 0.24);
    out.box(hood[0], hood[2], y + h + 0.155, y + h + 0.165, 0.33, 0.1, c, -s, LACK.box, 63);
    for (const k of [-1, 1]) out.box(...flat(to(0.16 * k, 0, 0.225)), y + h + 0.02, y + h + 0.16, 0.008, 0.07, c, -s, LACK.box, 63);
  }
  if (d.chance(0.6)) {
    const b = to(0, 0, 0.105);
    rounded(low, b[0], b[2], y + 0.98, y + 1.24, 0.15, 0.09, c, -s, 0.008, LACK.yellow, 0.01), low.tube(b[0], b[2], y + 0.965, y + 0.98, 0.012, 0.012, 5, RUBBER);
    // (what it says, and the button in its ring)
    const e = to(0, 1.052, 0.172), [u0, v0, u1, v1] = signUv('I', 0), p = (r: number, h: number) => to(r, h, 0.1515);
    o.faces.board(p(-0.066, 0.99), p(0.066, 0.99), p(0.066, 1.226), p(-0.066, 1.226), [u0, v0 + (v1 - v0) * (44 / 256), u1, v1], 0, { make: MAKE.vinyl, box: CASE.white, seed, wear: 0.5 });
    bar(low, to(0, 1.052, 0.15), to(0, 1.052, 0.171), 0.027, 0.024, 10, RUBBER), disc(low, e[0], e[1], e[2], s, c, 0.022, 10, paint('#b31b17', STUFF.paint));
  }
  wrapped(o.faces, x, y, z, a + Math.PI / 2, 1.62, 0.12, 0.053, 0.062, 'Z', 10, seed & 255, 0.4);
  o.posts.push(x, z, 0.07, 3);
}

/** a plate `w` × `h` with a cell of the pictures on it, its middle at (r, y) of a post that looks along (s, c): r m to the viewer's right, f m before it; behind it the bare metal, two rails and the clamps that hold it */
export function plate(o: StreetOut, x: number, y: number, z: number, s: number, c: number, r: number, f: number, w: number, h: number, [u0, v0, u1, v1]: readonly number[]) {
  const at = (k: number, up: number, d: number): V3 => [x + c * k + s * d, y + up, z - s * k + c * d], a = r - w / 2, b = r + w / 2, k = h / 2;
  o.faces.sheet([at(a, -k, f), at(b, -k, f), at(b, k, f), at(a, k, f)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], s, c);
  o.tall.quad(at(b, -k, f - 0.012), at(a, -k, f - 0.012), at(a, k, f - 0.012), at(b, k, f - 0.012), ZINC);
  // (its edge, turned back; the rails)
  o.tall.box(...flat(at(r, 0, f - 0.009)), y - k, y + k, w, 0.018, c, -s, ZINC, 0b110011);
  for (let i = 0, n = Math.max(2, Math.round(h / 0.5)); i < n; i++) { const up = -k + (h * (i + 0.5)) / n; o.low.box(...flat(at(r, 0, f - 0.026)), y + up - 0.02, y + up + 0.02, w - 0.06, 0.028, c, -s, ZINC, 63); }
}

/** the back of a traffic sign: bare metal gone dull, its edge, the rails across it and the clamps round the post; a sticker of whoever looks after it */
export function backOf(o: StreetOut, pts: readonly V3[], q: { x: number; y: number; z: number; s: number; c: number; w: number; h: number; foot: number }, seed: number) {
  const { x, y, z, s, c, w, h, foot } = q, back = o.tall, n = back.count, N = pts.length;
  for (const v of pts) back.vertex(v[0] - s * 0.012, v[1], v[2] - c * 0.012, -s, 0, -c, ZINC);
  for (let i = 1; i + 1 < N; i++) back.index.push3(n, n + i + 1, n + i);
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    back.quad([a[0] - s * 0.012, a[1], a[2] - c * 0.012], [b[0] - s * 0.012, b[1], b[2] - c * 0.012], b, a, ZINC);
  }
  const at = (r: number, f: number): [number, number] => [x + c * r + s * f, z - s * r + c * f];
  for (const k of h > 0.7 ? [0.26, 0.74] : [0.5]) {
    const up = y + foot + h * k, W = w * (h > 0.7 && k > 0.5 && w > 0.6 ? 0.42 : 0.6);
    o.low.box(...at(0, 0.02), up - 0.018, up + 0.018, W, 0.024, c, -s, ZINC, 63), o.low.tube(x, z, up - 0.016, up + 0.016, 0.037, 0.037, 9, STEEL, false);
    if (o.fine !== false) for (const e of [-1, 1]) o.low.box(...at(0.045 * e, 0.012), up - 0.012, up + 0.012, 0.022, 0.05, c, -s, ZINC, 63);
  }
  if (h > 0.5 && seed & 1) {
    const [u0, v0, u1, v1] = signUv('Z', 11), f = 0.0325, to = (r: number, d: number): V3 => [x + c * r + s * f, y + foot + h * 0.5 + d, z - s * r + c * f], r = -w * 0.18;
    o.faces.board(to(r + 0.05, -0.02), to(r - 0.05, -0.02), to(r - 0.05, 0.025), to(r + 0.05, 0.025), [u0, v0, u1, v1], 0, { make: MAKE.vinyl, box: CASE.white, seed, wear: 0.6 });
  }
}

/** the boxes at the kerb: a signal's or a company's cabinet, 0.8 × 1.45 m, two doors, louvres, bolts, what was stuck on it */
export function cabinet(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a } = q, out = o.low, s = Math.sin(a), c = Math.cos(a), d = new Dice(seed), col = d.pick([LACK.cream, LACK.box, paint('#8d9a8c', STUFF.worn), paint('#6f6a60', STUFF.worn)]), H = 1.45, at = (r: number, h: number, f: number): V3 => [x + c * r + s * f, y + h, z - s * r + c * f];
  out.box(x, z, y, y + 0.11, 0.9, 0.46, c, -s, paint('#a29e95', STUFF.concrete));
  rounded(out, x, z, y + 0.11, y + H, 0.82, 0.38, c, -s, 0.018, col), rounded(out, x, z, y + H - 0.01, y + H + 0.035, 0.88, 0.45, c, -s, 0.015, col);
  for (const k of [-0.2, 0.2]) door(out, x + c * k, z - s * k, y + 0.13, 0.4, 0.38, H - 0.17, s, c);
  const dark = paint('#2c2e2d', STUFF.plaster);
  for (const k of [-0.2, 0.2]) for (let i = 0; i < 5; i++) {
    const h = 0.26 + i * 0.03;
    out.quad(at(k - 0.09, h, 0.193), at(k + 0.09, h, 0.193), at(k + 0.09, h + 0.012, 0.193), at(k - 0.09, h + 0.012, 0.193), dark);
  }
  // on its doors, and on its back, which the street sees: stickers, what is left of others
  for (const e of [1, -1]) for (let i = 0, n = 1 + d.int(e > 0 ? 4 : 5); i < n; i++) {
    const k = d.pick([22, 13, 22, 14, 11]), r = -0.26 + (e > 0 ? 0.2 : 0.15) * i, w = d.range(0.07, 0.13), h = d.range(0.62, 1.15);
    if (k === 22) torn(o.faces, (u, up, v) => at(e * (r + u), h + up, e * (0.195 + v)), w, w * 1.3, 'Y', d.pick([22, 14, 30]), d);
    else o.faces.board(at(e * r, h, e * 0.196), at(e * (r + w), h, e * 0.196), at(e * (r + w), h + w, e * 0.196), at(e * r, h + w, e * 0.196), signUv('Y', k), 0, { make: MAKE.vinyl, box: CASE.white, seed: seed + i, wear: 0.9 });
  }
  if (o.fine !== false) for (const e of [1, -1]) if (d.chance(0.45)) scrawl(out, (r, h, v) => at(e * (r - 0.3), 0.55 + h, e * (0.1955 + v)), d.range(0.26, 0.5), 0.009, d);
  // the seam of the sheet at its back, the bolts that hold it, slots high up in its sides, the number of whoever looks after it
  out.quad(at(0.003, 0.14, -0.192), at(-0.003, 0.14, -0.192), at(-0.003, H - 0.03, -0.192), at(0.003, H - 0.03, -0.192), dark);
  for (const r of [-0.37, 0.37]) for (const h of [0.18, H - 0.09]) out.quad(at(r + 0.011, h, -0.193), at(r - 0.011, h, -0.193), at(r - 0.011, h + 0.022, -0.193), at(r + 0.011, h + 0.022, -0.193), ZINC);
  for (const e of [1, -1]) for (let i = 0; i < 7; i++) { const h = H - 0.26 + i * 0.025, q = 0.11 * e; out.quad(at(e * 0.413, h, q), at(e * 0.413, h, -q), at(e * 0.413, h + 0.011, -q), at(e * 0.413, h + 0.011, q), dark); }
  { const w = 0.17, h = H - 0.17; o.faces.board(at(w / 2, h, -0.195), at(-w / 2, h, -0.195), at(-w / 2, h + w * 0.4375, -0.195), at(w / 2, h + w * 0.4375, -0.195), signUv('Z', 10), 0, { make: MAKE.plate, box: CASE.alu, seed, wear: 0.6 }); }
  o.posts.push(x, z, 0.42, 1.4);
}

/** a post box on its leg: red, two mouths under a lid, the times on a white plate */
export function postBox(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a } = q, out = o.low, s = Math.sin(a), c = Math.cos(a), at = (r: number, h: number, f: number): V3 => [x + c * r + s * f, y + h, z - s * r + c * f], white = paint('#e6e4dc', STUFF.paint);
  out.box(x, z, y, y + 0.05, 0.42, 0.34, c, -s, LACK.dark), rounded(out, x, z, y + 0.05, y + 0.42, 0.22, 0.2, c, -s, 0.03, LACK.dark, 0.01), rounded(out, x, z, y + 0.4, y + 1.32, 0.5, 0.42, c, -s, 0.045, LACK.red, 0.05), out.box(x, z, y + 0.4, y + 0.401, 0.42, 0.34, c, -s, LACK.red, 32);
  // the hood over the mouths, the mouths, 〒 as the post draws it
  const lip = at(0, 0, 0.225);
  rounded(out, lip[0], lip[2], y + 1.13, y + 1.17, 0.46, 0.05, c, -s, 0.012, LACK.red);
  for (const k of [-0.112, 0.112]) out.quad(at(k - 0.095, 1.055, 0.2125), at(k + 0.095, 1.055, 0.2125), at(k + 0.095, 1.105, 0.2125), at(k - 0.095, 1.105, 0.2125), BLACK);
  for (const [r0, r1, h0, h1] of [[-0.045, 0.045, 0.945, 0.957], [-0.045, 0.045, 0.918, 0.93], [-0.007, 0.007, 0.865, 0.918]]) out.quad(at(r0, h0, 0.2125), at(r1, h0, 0.2125), at(r1, h1, 0.2125), at(r0, h1, 0.2125), white);
  out.quad(at(-0.15, 0.56, 0.2125), at(0.15, 0.56, 0.2125), at(0.15, 0.8, 0.2125), at(-0.15, 0.8, 0.2125), white);
  o.faces.board(at(-0.135, 0.575, 0.214), at(0.135, 0.575, 0.214), at(0.135, 0.785, 0.214), at(-0.135, 0.785, 0.214), signUv('T', seed & 1), 0, { make: MAKE.vinyl, box: CASE.white, seed, wear: 0.3 });
  o.posts.push(x, z, 0.28, 1.3);
}

/** a telephone box: four posts, bands across the panes at the hand's and the knee's height, the green telephone on its shelf, a light under the roof */
export function phoneBox(o: StreetOut, q: Placed) {
  const { x, y, z, a } = q, out = o.low, s = Math.sin(a), c = Math.cos(a), at = (r: number, f: number): [number, number] => [x + c * r + s * f, z - s * r + c * f], alu = paint('#9da3a4', STUFF.galv), B = 0.43, dark = paint('#2f3233', STUFF.plaster);
  out.box(x, z, y, y + 0.09, 0.96, 0.96, c, -s, paint('#a29e95', STUFF.concrete));
  for (const i of [-1, 1]) for (const j of [-1, 1]) rounded(out, ...at(i * B, j * B), y + 0.09, y + 2.12, 0.055, 0.055, c, -s, 0.012, alu, 0.002);
  for (const h of [0.12, 0.86, 2.06]) for (const [r, f, w, e] of [[0, -B, 1, 0], [-B, 0, 0, 1], [B, 0, 0, 1], [0, B, 1, 0]]) out.box(...at(r, f), y + h, y + h + 0.05, 0.82, 0.03, w ? c : s, w ? -s : c, alu, 63), void e;
  rounded(out, x, z, y + 2.1, y + 2.3, 0.98, 0.98, c, -s, 0.05, LACK.grey, 0.04), out.box(x, z, y + 2.098, y + 2.1, 0.9, 0.9, c, -s, LACK.grey, 32);
  out.box(x, z, y + 2.085, y + 2.095, 0.5, 0.16, c, -s, [1, 1, 0.96, STUFF.board], 63);
  // the panes: only what is stuck on them can be seen, a frosted band
  const film = paint('#c4cccb', STUFF.plaster);
  for (const [r, f, w] of [[0, -B, 1], [-B, 0, 0], [B, 0, 0]]) out.box(...at(r, f), y + 1.18, y + 1.3, 0.8, 0.006, w ? c : s, w ? -s : c, film, 63);
  out.box(...at(0, -0.3), y + 0.84, y + 0.87, 0.6, 0.24, c, -s, dark, 63), rounded(out, ...at(0.04, -0.3), y + 0.87, y + 1.32, 0.3, 0.2, c, -s, 0.02, paint('#2f8a4e', STUFF.paint)), rounded(out, ...at(-0.16, -0.27), y + 0.95, y + 1.2, 0.055, 0.06, c, -s, 0.015, paint('#1f6a3a', STUFF.paint));
  out.box(...at(0.04, -0.196), y + 1.2, y + 1.27, 0.2, 0.006, c, -s, dark, 63), out.box(...at(0.06, -0.196), y + 1.0, y + 1.15, 0.13, 0.008, c, -s, STEEL, 63);
  o.posts.push(x, z, 0.5, 2.3);
}

/** a guard pipe's posts and rails along these places (x, ground, z) */
export function guardPipe(o: StreetOut, p: readonly (readonly [number, number, number])[], kind: number) {
  const out = o.low, fine = o.fine !== false, col = kind === 1 ? LACK.brown : kind === 2 ? LACK.grey : LACK.white, H = kind === 2 ? 1.1 : 0.8, rails = kind === 2 ? [H - 0.03, H * 0.5, 0.15] : [H - 0.09, H * 0.62, H * 0.3];
  for (let i = 0; i < p.length; i++) {
    const [x, g, z] = p[i];
    fine ? post(out, x, g, z, H, 0.032, 0.032, 9, col) : out.tube(x, z, g, g + H + 0.01, 0.032, 0.032, 6, col);
    if (!i) continue;
    const [X, G, Z] = p[i - 1], L = Math.hypot(x - X, z - Z), u = (x - X) / L, v = (z - Z) / L;
    for (const [k, h] of rails.entries()) {
      const r = k ? 0.0215 : 0.026;
      bar(out, [X, G + h, Z], [x, g + h, z], r, r, fine ? (k ? 7 : 8) : 5, col);
      if (!fine) continue;
      // (the sleeves by which a rail is held at its posts)
      for (const [a, b, G0, e] of [[X, Z, G, 1], [x, z, g, -1]]) bar(out, [a + u * 0.03 * e, G0 + h, b + v * 0.03 * e], [a + u * 0.075 * e, G0 + h, b + v * 0.075 * e], r + 0.006, r + 0.006, 7, col);
    }
    const mx = (x + X) / 2, mz = (z + Z) / 2;
    for (const [px, pz] of [[mx, mz], [x, z]]) o.posts.push(px, pz, 0.14, H);
  }
}

/** the machines' fronts among the posters' cells, and what each is painted with */
const MACHINES: readonly (readonly [number, string])[] = [[4, '#e4e4de'], [4, '#e4e4de'], [6, '#b3241c'], [7, '#1f4f9c'], [20, '#232528'], [23, '#d9a91a']];
/** how deep its goods stand behind the pane; its walls in there, white and lit by the tubes at the front edge of every shelf (upper, middle, lowest row) */
const PANE_IN = 0.085, INSIDE: readonly Paint[] = [[0.34, 0.36, 0.37, STUFF.board], [0.26, 0.275, 0.285, STUFF.board], [0.2, 0.21, 0.22, STUFF.board]];
/**
 * A machine that sells drinks before a wall (`f`), its middle at `u`, its back `back` m out: a steel case with rounded edges; the
 * goods stand a hand's breadth behind the pane, over them the lit name, before them the shelves' edges with the prices and the buttons;
 * below, the slots and the flap; what the owner, the ward and others have stuck on it. The picture (Q) is laid out in px of 256 × 362.
 */
export function machine(o: { walls: Walls; solids: Solids; low: Solids }, f: Plane, u: number, y: number, back: number, d: Dice): number {
  const [cell, coat] = d.pick(MACHINES), body = paint(coat, STUFF.paint), front = back + 0.72, W = 0.5, H = 1.83, [u0, v0, u1, v1] = signUv('Q', cell), seed = d.int(4096), q = new Dice(seed ^ 0x3a1), old = q.next(), deep = front - PANE_IN, m = (back + deep) / 2;
  const at = (px: number) => u - W + 0.012 + (px / 256) * (2 * W - 0.024), up = (px: number) => y + ((362 - px) / 362) * H, foot = up(248);
  rounded(o.solids, f.x(u, m), f.z(u, m), f.zero + y + 0.05, f.zero + y + H, 2 * W, deep - back, f.rx, f.rz, 0.022, body, 0.018), f.box(o.low, u - W + 0.03, u + W - 0.03, y - 0.03, y + 0.05, back + 0.05, front - 0.03, paint('#1d1e1f', STUFF.plaster));
  // its door: below the window and over it whole, a frame round the window
  f.box(o.solids, u - W + 0.003, u + W - 0.003, y + 0.05, foot, deep, front, body), f.box(o.solids, u - W + 0.003, u + W - 0.003, up(31), y + H - 0.004, deep, front + 0.012, body);
  for (const e of [-1, 1]) f.box(o.solids, u + e * (W - 0.021) - 0.018, u + e * (W - 0.021) + 0.018, foot, up(31), deep, front + 0.012, body, 63);
  const print = (p0: number, p1: number, q0: number, q1: number, out: number, lit: number, wear: number, box: number = CASE.white) => o.walls.board(f.p(at(p0), up(q1), out), f.p(at(p1), up(q1), out), f.p(at(p1), up(q0), out), f.p(at(p0), up(q0), out), [u0 + ((u1 - u0) * p0) / 256, v1 - ((v1 - v0) * q1) / 362, u0 + ((u1 - u0) * p1) / 256, v1 - ((v1 - v0) * q0) / 362], lit, { make: MAKE.vinyl, box, seed, wear });
  // (one machine in nine has a dark row: its tube has gone)
  const dead = q.chance(0.11) ? q.int(3) : -1, burn = q.range(0.8, 1.15);
  print(8, 248, 6, 30, front + 0.0135, 0.62 * burn, 0.1);
  for (let r = 0; r < 3; r++) {
    const top = 32 + 71 * r, lit = (r === dead ? 0.1 : [0.62, 0.5, 0.4][r]) * burn;
    print(11, 245, top, top + 53, deep + 0.004, lit, 0.1, CASE.glass);
    // the shelf the row stands on: its edge with prices and buttons leans out a little; its tube is under it
    f.box(o.low, at(10), at(246), up(top + 71), up(top + 53), deep, front - 0.012, INSIDE[r === dead ? 2 : r], 63), print(11, 245, top + 53, top + 71, front - 0.0105, lit * 0.62, 0.15);
    for (const e of [-1, 1]) f.box(o.low, u + e * 0.4585 - 0.001, u + e * 0.4585 + 0.001, up(top + 53), up(top), deep, front, INSIDE[r === dead ? 2 : r], 63);
  }
  // (the pane's edges in their rubber)
  // (right up to the frame: a slit of 3 mm between them was a dotted line from three metres on)
  for (const [p, q, q0, q1] of [[-0.4625, 0.4625, 31, 33], [-0.4625, 0.4625, 245, 248], [-0.4625, -0.446, 33, 245], [0.446, 0.4625, 33, 245]]) f.box(o.low, u + p, u + q, up(q1), up(q0), front - 0.004, front + 0.004, RUBBER, 63);
  print(0, 256, 248, 350, front + 0.0015, 0, 0.35 + 0.6 * old);
  // the lip of the flap and what one leans on
  f.box(o.low, u - W + 0.002, u + W - 0.002, foot - 0.012, foot + 0.012, front, front + 0.028, body, 63);
  f.box(o.low, at(18), at(172), up(309), up(304), front, front + 0.022, body, 63), f.box(o.low, at(18), at(22), up(346), up(304), front, front + 0.018, body, 63), f.box(o.low, at(168), at(172), up(346), up(304), front, front + 0.018, body, 63);
  f.box(o.low, at(190), at(244), up(300), up(297), front, front + 0.014, paint('#2a2c2e', STUFF.paint), 63), f.box(o.low, at(206), at(240), up(306), up(303), front, front + 0.016, body, 63);
  // where it stands (every machine has its address on it), whose camera looks at it, and what others have left on it
  const stuck = (r: Region, i: number, px: number, py: number, w: number, h: number, out: number, wear: number) => f.board(o.walls, r, i, at(px), at(px) + w, up(py), up(py) + h, out, 0, { make: MAKE.vinyl, box: CASE.white, seed: seed ^ (px * 7), wear });
  stuck('Z', 11, 96, 262, 0.1, 0.044, front + 0.003, 0.3);
  if (q.chance(0.5)) stuck('Y', q.pick([5, 20, 5]), 98, 292, 0.085, 0.085, front + 0.003, 0.4);
  if (q.chance(0.35)) stuck('Y', q.pick([6, 13, 7]), 16, 292, 0.09, 0.09, front + 0.003, 0.5);
  if (old > 0.55) torn(o.walls, (r, h, e) => f.p(at(118) + r, up(300) + h, front + 0.003 + e), 0.1, 0.13, 'Y', q.pick([22, 14, 31]), q);
  return front;
}

const FILM = paint('#b4bdbb', STUFF.plaster), EDGE = paint('#6f9a8c', STUFF.paint), INOX = paint('#a9adae', STUFF.metal), TUBE: Paint = [1, 1, 0.97, STUFF.lamp];
/** the posters a town rents to advertisers */
const POSTERS = [16, 17, 18, 19, 21, 22];

/** a bus stop's shelter behind its post: a frame of dark steel, a roof falling to the back with a strip of light under it, panes, a bench, a lit poster at its end */
export function shelter(o: StreetOut, { x, y, z, a }: Placed, seed: number) {
  const s = Math.sin(a), c = Math.cos(a), out = o.tall, low = o.low, at = (r: number, h: number, f: number): V3 => [x + c * (r + 3) + s * f, y + h, z - s * (r + 3) + c * f], dark = paint('#3a3d3f', STUFF.metal), box = (to: Solids, r: number, f: number, h0: number, h1: number, w: number, d: number, col: Paint, faces = 59) => { const p = at(r, 0, f); to.box(p[0], p[2], y + h0, y + h1, w, d, c, -s, col, faces); };
  const eave = 2.62, back = 2.44, roof = (r: number, f: number, up = 0): V3 => at(r, back + ((f + 1.08) / 1.5) * (eave - back) + up, f);
  for (const r of [-2.15, 0, 2.15]) {
    const p = at(r, 0, -0.92);
    rounded(out, p[0], p[2], y, y + back - 0.02, 0.085, 0.11, c, -s, 0.014, dark, 0.004), box(low, r, -0.92, 0, 0.02, 0.2, 0.22, dark);
    // (the arm that carries the roof, deep at the post and slim at the kerb)
    const b0 = roof(r, -0.98, -0.02), b1 = roof(r, 0.38, -0.02), d0 = roof(r, -0.98, -0.16), d1 = roof(r, 0.38, -0.06), e = 0.022, off = (v: V3, k: number): V3 => [v[0] + c * k, v[1], v[2] - s * k];
    out.quad(off(d0, e), off(d1, e), off(b1, e), off(b0, e), dark), out.quad(off(d1, -e), off(d0, -e), off(b0, -e), off(b1, -e), dark), out.quad(off(d0, -e), off(d1, -e), off(d1, e), off(d0, e), dark);
  }
  const lid = paint('#b9bfc0', STUFF.metal), under = paint('#d4d6d2', STUFF.paint);
  out.quad(roof(-2.45, 0.42, 0.045), roof(2.45, 0.42, 0.045), roof(2.45, -1.08, 0.045), roof(-2.45, -1.08, 0.045), lid), out.quad(roof(-2.45, -1.08, -0.012), roof(2.45, -1.08, -0.012), roof(2.45, 0.42, -0.012), roof(-2.45, 0.42, -0.012), under);
  for (const [r0, f0, r1, f1] of [[-2.45, 0.42, 2.45, 0.42], [2.45, 0.42, 2.45, -1.08], [2.45, -1.08, -2.45, -1.08], [-2.45, -1.08, -2.45, 0.42]]) out.quad(roof(r0, f0, -0.05), roof(r1, f1, -0.05), roof(r1, f1, 0.05), roof(r0, f0, 0.05), dark);
  bar(out, roof(-2.47, -1.1, 0), roof(2.47, -1.1, 0), 0.045, 0.045, 7, dark), bar(low, at(2.15, back - 0.05, -1.05), at(2.15, 0.05, -1.05), 0.026, 0.026, 7, dark);
  low.quad(roof(-1.9, -0.24, -0.02), roof(1.9, -0.24, -0.02), roof(1.9, -0.17, -0.02), roof(-1.9, -0.17, -0.02), TUBE);
  // panes between the posts: clear glass is seen by its green edges, by the frosted bands on it and by the clips that hold it (an
  // opaque pane that mirrors stood there as a black board)
  for (const k of [-1, 1]) {
    const m = k * 1.075;
    for (const h of [0.2, 2.168]) box(low, m, -0.92, h, h + 0.012, 1.98, 0.012, EDGE, 63);
    for (const [h, t] of [[1.44, 0.03], [1.36, 0.05], [1.26, 0.07]]) box(low, m, -0.92, h, h + t, 1.98, 0.008, FILM, 63);
    for (const u of [-0.99, 0.99]) for (const h of [0.45, 1.9]) box(low, m + u, -0.92, h, h + 0.05, 0.05, 0.03, INOX, 63);
  }
  // the bench: three slats on two feet, and arms between the seats
  for (const f of [-0.52, -0.62, -0.72]) box(low, -0.55, f, 0.42, 0.455, 2.5, 0.085, paint('#7c5a3c', STUFF.wood), 63);
  for (const r of [-1.5, 0.4]) box(low, r, -0.62, 0, 0.42, 0.05, 0.26, dark), box(low, r, -0.62, 0.4, 0.42, 0.06, 0.32, dark, 63);
  for (const r of [-0.95, -0.15]) pipe(low, [at(r, 0.45, -0.5), at(r, 0.64, -0.52), at(r, 0.64, -0.72), at(r, 0.45, -0.74)], 0.014, 5, INOX);
  // the poster in its lit case, across the pavement, read from both ways along it
  const e = at(2.13, 0, -0.24), poster = POSTERS[(seed >>> 0) % POSTERS.length];
  rounded(out, e[0], e[2], y + 0.12, y + 2.06, 1.26, 0.15, s, c, 0.03, dark), out.box(e[0], e[2], y, y + 0.12, 1.1, 0.1, s, c, dark);
  for (const k of [-1, 1]) {
    const v = (f: number, h: number): V3 => at(2.13 + 0.079 * k, h, -0.24 + f * k);
    o.faces.board(v(0.585, 0.24), v(-0.585, 0.24), v(-0.585, 1.94), v(0.585, 1.94), signUv('Q', k > 0 ? poster : POSTERS[((seed >>> 0) + 2) % POSTERS.length]), 0.62, { make: MAKE.box, box: CASE.dark, seed: seed + k, wear: 0.15 });
  }
  for (const r of [-2.1, 0, 2.1]) o.posts.push(at(r, 0, -0.92)[0], at(r, 0, -0.92)[2], 0.12, 2.4);
}

/** the way down to the underground: a tiled wall round three sides with its stone cap, posts of steel with panes, a roof with a strip of light under it, rails that lead down */
export function stairway(o: StreetOut, { x, y, z, a }: Placed, L: number, W: number, board: readonly [number, number, number, number]) {
  const s = Math.sin(a), c = Math.cos(a), out = o.tall, low = o.low, at = (r: number, h: number, f: number): V3 => [x + c * r + s * f, y + h, z - s * r + c * f], tile = paint('#a8a294', STUFF.tile), cap = paint('#8f8b82', STUFF.concrete), box = (to: Solids, r: number, f: number, h0: number, h1: number, w: number, d: number, col: Paint, faces = 59) => { const p = at(r, 0, f); to.box(p[0], p[2], y + h0, y + h1, w, d, c, -s, col, faces); };
  const n = 4, step = (L - 0.14) / n;
  for (const k of [-1, 1]) {
    const r = (k * W) / 2;
    box(out, r, L / 2, 0, 0.98, 0.18, L, tile), box(out, r, L / 2 - 0.02, 0.98, 1.05, 0.25, L + 0.06, cap, 63);
    for (let i = 0; i <= n; i++) { const p = at(r, 0, 0.07 + i * step); rounded(out, p[0], p[2], y + 1.05, y + 2.62, 0.075, 0.075, c, -s, 0.012, INOX, 0.004); }
    for (let i = 0; i < n; i++) box(out, r, 0.07 + (i + 0.5) * step, 1.42, 1.52, 0.008, step - 0.1, FILM, 63);
    for (const h of [1.07, 2.3]) box(low, r, L / 2, h, h + 0.05, 0.05, L - 0.14, INOX, 63);
    // the rail one holds on the way down
    pipe(low, [at(k * (W / 2 - 0.2), 0.02, -0.32), at(k * (W / 2 - 0.2), 0.86, -0.32), at(k * (W / 2 - 0.2), 0.9, -0.05), at(k * (W / 2 - 0.2), 0.02, 1.5)], 0.02, 7, INOX);
  }
  box(out, 0, L, 0, 0.98, W, 0.18, tile), box(out, 0, L, 0.98, 1.05, W + 0.25, 0.25, cap, 63), box(out, 0, L, 1.42, 1.52, W - 0.1, 0.008, FILM, 63), box(low, 0, L, 1.07, 1.12, W - 0.1, 0.05, INOX, 63), box(low, 0, L, 2.3, 2.35, W - 0.1, 0.05, INOX, 63);
  const p = at(0, 0, L / 2 - 0.25);
  rounded(out, p[0], p[2], y + 2.68, y + 2.86, W + 0.62, L + 1.1, c, -s, 0.07, paint('#80888b', STUFF.metal), 0.05), box(out, 0, L / 2 - 0.25, 2.678, 2.68, W + 0.5, L + 0.96, paint('#d9dad6', STUFF.paint), 32);
  for (const r of [-0.55, 0.55]) low.quad(at(r - 0.05, 2.672, 0.2), at(r + 0.05, 2.672, 0.2), at(r + 0.05, 2.672, L - 0.4), at(r - 0.05, 2.672, L - 0.4), TUBE);
  // over the mouth its name, lit, looking at whoever comes (against (s, c)); beside it the number of the way out
  box(out, 0, -0.62, 2.24, 2.68, W + 0.2, 0.13, paint('#0b3f86', STUFF.paint), 63);
  const lit = (r: number, up: number, f: number): V3 => at(-r, up, f);
  o.faces.board(lit(-0.95, 2.255, -0.692), lit(0.65, 2.255, -0.692), lit(0.65, 2.665, -0.692), lit(-0.95, 2.665, -0.692), board, 0.9, { make: MAKE.box, box: CASE.dark, seed: 31, wear: 0.2 });
  o.faces.board(lit(0.75, 2.255, -0.692), lit(1.16, 2.255, -0.692), lit(1.16, 2.665, -0.692), lit(0.75, 2.665, -0.692), signUv('S', 31), 0.8, { make: MAKE.box, box: CASE.dark, seed: 32, wear: 0.2 });
  // what one sees of the stairs: their edges, each darker than the last
  const flat = (f0: number, f1: number, h: number, col: Paint) => low.quad(at(W / 2 - 0.1, h, f0), at(-W / 2 + 0.1, h, f0), at(-W / 2 + 0.1, h, f1), at(W / 2 - 0.1, h, f1), col);
  flat(0.1, L - 0.1, 0.03, paint('#0c0c0d', STUFF.concrete));
  for (let i = 0; i < 9; i++) { const k = 0.66 ** i, f = 0.1 + i * 0.3; flat(f, f + 0.045, 0.034, [0.34 * k, 0.24 * k, 0.03 * k, STUFF.concrete]), flat(f + 0.045, f + 0.3, 0.032, [0.16 * k, 0.155 * k, 0.14 * k, STUFF.concrete]); }
}
