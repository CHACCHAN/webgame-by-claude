// What stands along the streets, built into the tiles' solid parts by the city's workers (DOM-free): lamps, utility
// poles with their wires, signals, guard pipes, hedges, stops. Each as it is made here in the ward: sizes from the
// usual standard parts. One mesh a tile, so a street full of furniture is one more draw call.
import { LEVEL, PROP, RUN, STAIRS, type Run } from './format';
import type { Walls } from './houses';
import { Dice, STUFF, outer, paint, type Paint, type Solids, type V3, type Wires } from './mesh';
import { DISC, MAKE, SIGNS, SUBWAY, guideUv, plateUv, signUv, type Boards } from './signs';

const GALV = paint('#a3a8aa', STUFF.metal), BROWN = paint('#4a3b30', STUFF.paint), WHITE = paint('#dfe0dc', STUFF.paint), DARK = paint('#2b2d2f', STUFF.paint), GREY = paint('#8c9091', STUFF.paint), CONCRETE = paint('#a29e95', STUFF.concrete);
const BLACK = paint('#151617', STUFF.paint), YELLOW = paint('#d8a514', STUFF.paint), CREAM = paint('#d9d3c2', STUFF.paint), RED = paint('#a81f1b', STUFF.paint), GLASS = paint('#1b2226', STUFF.glass);
/** a lamp's lens: how bright it is comes from the time of day */
const LENS: Paint = [1, 0.98, 0.94, STUFF.lamp];

/** a round bar between two points, `n` sides, no caps */
export function bar(out: Solids, a: V3, b: V3, r0: number, r1: number, n: number, c: Paint) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz);
  if (l < 1e-3) return;
  const ux = dx / l, uy = dy / l, uz = dz / l, s = Math.abs(uy) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let px = uy * s[2] - uz * s[1], py = uz * s[0] - ux * s[2], pz = ux * s[1] - uy * s[0];
  const pl = Math.hypot(px, py, pz);
  (px /= pl), (py /= pl), (pz /= pl);
  const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px, o = out.count;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, k = Math.cos(t), m = Math.sin(t), nx = px * k + qx * m, ny = py * k + qy * m, nz = pz * k + qz * m;
    out.vertex(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, c);
    out.vertex(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, c);
  }
  for (let i = 0; i < n; i++) {
    const k = o + 2 * i;
    out.index.push3(k, k + 2, k + 1);
    out.index.push3(k + 1, k + 2, k + 3);
  }
}

export interface Placed {
  t: number;
  x: number;
  y: number;
  z: number;
  /** heading (rad, 0 = +z) */
  a: number;
  p: number;
}
export interface StreetOut {
  /** poles, lamps, signals: seen from everywhere */
  tall: Solids;
  /** what only matters close by: guard pipes, hedges, small pieces */
  low: Solids;
  /** the lines from pole to pole */
  wires: Wires;
  /** the faces of traffic signs (the walls' stream: it has the pictures), and which guide signs and names there are */
  faces: Walls;
  boards: Boards;
  /** x, y, z of the light, its tone (0 warm … 1 cool), its level, how high it hangs over the ground, per lamp */
  lamps: number[];
  /** x, z, radius, height of what stops a vehicle */
  posts: number[];
  /** azaleas stand in the planting strips (`planting.ts`) */
  planted?: boolean;
  /** where the level crossings' arms move: x, y, z, `a`, `p` of each post, and its arm is drawn by `traffic/CrossingGates.ts`; without it the arms stand up for good */
  gates?: number[];
}
export const LAMP = 6;
/** a level crossing's post (m): its lamps' height and distance from the middle; its arm's pivot: beside the post, over the ground, before it; how far the arm leans when it is up (rad), and the longest there is */
export const GATE = { lamp: 2.18, apart: 0.38, beside: 0.42, high: 1.02, before: 0.24, lean: 0.2, most: 6.2 } as const;

/**
 * How strong a lamp is beside one of a mountain pass (`LAMP_CANDELA`): on a town's street they stand close together on
 * both sides, and what shines there are the shops and the signs. Per way it is built, then a pole's own small lamp.
 * (Until 12-25 [0.44, 0.7, 0.7, 0.36, 1] and 0.36: measured one light at a time, the lamps gave a shopping street's
 * road and pavement ten times what all its shops and signs did; every street was one even light grey, crosswalks white
 * as paper, and the signs lit nothing.)
 */
const POWER = [0.17, 0.21, 0.21, 0.17, 0.28] as const, POLE_POWER = 0.16;
/** where a lamp's light comes from, for each way it is built: height, reach of the arm */
const HEADS = [[8, 1.5], [10, 2.3], [10, 2], [4, 0], [10.8, 2.6]] as const;

function lamp(o: StreetOut, q: Placed, tone: number) {
  const { x, y, z, a, p } = q, s = Math.sin(a), c = Math.cos(a), [H, reach] = HEADS[p] ?? HEADS[0], out = o.tall, col = p === 3 ? DARK : p === 0 && tone < 0.5 ? BROWN : GALV;
  if (p === 3) {
    out.tube(x, z, y, y + 0.5, 0.09, 0.075, 8, col, false);
    out.tube(x, z, y + 0.5, y + H - 0.45, 0.055, 0.05, 8, col, false);
    out.tube(x, z, y + H - 0.45, y + H - 0.1, 0.13, 0.15, 10, LENS, false);
    out.tube(x, z, y + H - 0.1, y + H, 0.21, 0.05, 10, col);
    o.lamps.push(x, y + H - 0.25, z, tone, POWER[3], H - 0.25);
    o.posts.push(x, z, 0.09, 3);
    return;
  }
  out.tube(x, z, y, y + 0.06, 0.2, 0.2, 8, GREY);
  out.tube(x, z, y + 0.06, y + 1.1, 0.1, 0.095, 10, col, false);
  out.tube(x, z, y + 1.1, y + H - 0.55, 0.085, 0.052, 10, col, false);
  // (the hatch of its fuse box, an owner's plate)
  out.box(x + s * 0.09, z + c * 0.09, y + 0.45, y + 0.85, 0.11, 0.03, c, -s, col);
  for (const side of p === 2 ? [1, -1] : [1]) {
    const S = s * side, C = c * side;
    let from: V3 = [x, y + H - 0.56, z];
    for (let i = 1; i <= 5; i++) {
      const t = (i / 5) * (Math.PI / 2), to: V3 = [x + S * reach * (1 - Math.cos(t)) * 0.92, y + H - 0.56 + 0.52 * Math.sin(t), z + C * reach * (1 - Math.cos(t)) * 0.92];
      bar(out, from, to, 0.05 - i * 0.003, 0.047 - i * 0.003, 7, col);
      from = to;
    }
    // the head: a flat LED housing, its lens under it
    const hx = x + S * (reach + 0.12), hz = z + C * (reach + 0.12), hy = y + H - 0.07;
    const L = p === 4 ? 0.37 : 0.26, B = p === 4 ? 0.14 : 0.1;
    out.box(hx, hz, hy, hy + 0.075, 2 * L + 0.1, 2 * B + 0.05, S, C, GREY);
    out.quad([hx - S * L + C * B, hy - 0.004, hz - C * L - S * B], [hx - S * L - C * B, hy - 0.004, hz - C * L + S * B], [hx + S * L - C * B, hy - 0.004, hz + C * L + S * B], [hx + S * L + C * B, hy - 0.004, hz + C * L - S * B], LENS);
    o.lamps.push(hx, hy - 0.02, hz, tone, POWER[p] ?? POWER[0], hy - 0.02 - y);
  }
  o.posts.push(x, z, 0.12, 7);
}

function pole(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, d = new Dice(seed), H = 11.6 + d.next() * 1.4, out = o.tall, s = Math.sin(a), c = Math.cos(a), top = y + H, u: [number, number] = [c, -s];
  out.tube(x, z, y, top, 0.17, 0.1, 10, CONCRETE);
  // the yellow and black sleeve at the foot
  for (let i = 0; i < 4; i++) out.tube(x, z, y + 0.5 + i * 0.3, y + 0.8 + i * 0.3, 0.182, 0.18, 10, i & 1 ? BLACK : YELLOW, false);
  // cross arms with their insulators, across the street's direction
  for (const [h, w] of [[H - 0.35, 1.7], [H - 1.15, 1.5]] as const) {
    out.box(x, z, y + h - 0.045, y + h + 0.045, w, 0.09, u[0], u[1], GALV);
    for (const k of [-1, -0.35, 0.35, 1]) out.tube(x + u[0] * k * (w / 2 - 0.08), z + u[1] * k * (w / 2 - 0.08), y + h + 0.045, y + h + 0.22, 0.045, 0.03, 6, CREAM);
  }
  // steps for the linesman
  for (let h = 2; h < H - 1.6; h += 0.45) {
    const k = Math.round(h / 0.45) & 1 ? 1 : -1;
    bar(o.low, [x + u[0] * 0.1 * k, y + h, z + u[1] * 0.1 * k], [x + u[0] * 0.3 * k, y + h, z + u[1] * 0.3 * k], 0.009, 0.009, 4, GALV);
  }
  if (p & 2) {
    const tx = x + s * 0.42, tz = z + c * 0.42;
    out.tube(tx, tz, y + H - 3.4, y + H - 2.35, 0.27, 0.27, 12, paint('#b5b9b8', STUFF.paint));
    out.box(x + s * 0.2, z + c * 0.2, y + H - 3.5, y + H - 3.38, 0.5, 0.5, u[0], u[1], GALV);
    for (const k of [-0.13, 0, 0.13]) out.tube(tx + u[0] * k, tz + u[1] * k, y + H - 2.35, y + H - 2.1, 0.03, 0.02, 5, CREAM);
  }
  // the telephone company's boxes on their cable
  if (d.chance(0.5)) out.box(x + u[0] * 0.8, z + u[1] * 0.8, y + 5.55, y + 5.78, 0.55, 0.2, u[0], u[1], DARK);
  if (p & 1) {
    const hx = x + s * 1.05, hz = z + c * 1.05, hy = y + 5.1;
    bar(out, [x, hy - 0.25, z], [hx - s * 0.2, hy + 0.05, hz - c * 0.2], 0.025, 0.022, 6, GALV);
    out.box(hx, hz, hy, hy + 0.07, 0.46, 0.17, s, c, GREY);
    out.quad([hx - s * 0.18 + c * 0.07, hy - 0.004, hz - c * 0.18 - s * 0.07], [hx - s * 0.18 - c * 0.07, hy - 0.004, hz - c * 0.18 + s * 0.07], [hx + s * 0.18 - c * 0.07, hy - 0.004, hz + c * 0.18 + s * 0.07], [hx + s * 0.18 + c * 0.07, hy - 0.004, hz + c * 0.18 - s * 0.07], LENS);
    o.lamps.push(hx, hy - 0.02, hz, 1, POLE_POWER, hy - 0.02 - y);
  }
  // advertisements: wrapped round it between 1.2 and 3.2 m, twice the same picture; hung from it, over 4.5 m on the road's
  // side (what the towns' rules on outdoor advertising allow a pole)
  const ad = signUv('E', d.int(14));
  if (d.chance(0.4)) {
    const N = 6, r = 0.166, from = a + d.next();
    for (let i = 0; i < 2 * N; i++) {
      const t0 = from + (i / N) * Math.PI, t1 = from + ((i + 1) / N) * Math.PI, u0 = ad[0] + ((ad[2] - ad[0]) * (i % N)) / N, u1 = u0 + (ad[2] - ad[0]) / N;
      const at = (t: number, h: number): V3 => [x + Math.sin(t) * r, y + h, z + Math.cos(t) * r];
      o.faces.board(at(t0, 1.76), at(t1, 1.76), at(t1, 3.18), at(t0, 3.18), [u0, ad[1], u1, ad[3]], 0, { make: MAKE.vinyl, seed: i, x0: ((i % N) * Math.PI * r) / N, W: 9 });
    }
  }
  if (!(p & 1) && d.chance(0.16)) {
    const at = (f: number, h: number, k: number): V3 => [x + s * f + c * k, y + h, z + c * f - s * k];
    o.faces.board(at(0.68, 4.6, 0.027), at(0.22, 4.6, 0.027), at(0.22, 5.82, 0.027), at(0.68, 5.82, 0.027), ad, 0), o.faces.board(at(0.22, 4.6, -0.027), at(0.68, 4.6, -0.027), at(0.68, 5.82, -0.027), at(0.22, 5.82, -0.027), ad, 0);
    out.box(x + s * 0.45, z + c * 0.45, y + 4.58, y + 5.84, 0.05, 0.5, c, -s, GREY, 0b111100);
    for (const h of [4.72, 5.7]) bar(out, [x, y + h, z], [x + s * 0.24, y + h, z + c * 0.24], 0.016, 0.016, 5, GALV);
  }
  o.posts.push(x, z, 0.19, 6);
}

/** a disc facing (s, c), `r` across half */
function disc(out: Solids, x: number, y: number, z: number, s: number, c: number, r: number, n: number, col: Paint) {
  const m = out.vertex(x, y, z, s, 0, c, col), o = out.count;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, u = Math.cos(t) * r;
    out.vertex(x + c * u, y + Math.sin(t) * r, z - s * u, s, 0, c, col);
  }
  for (let i = 0; i < n; i++) out.index.push3(m, o + i, o + i + 1);
}

/** a lamp of a signal: which controller, which phase it shows, which of its lamps (`signalLit` in surfaces.ts) */
const signalPaint = (controller: number, phase: number, which: number): Paint => [controller, phase, which, STUFF.signal];
export const LAMP_OF = { green: 0, amber: 1, red: 2, walk: 3, stand: 4 } as const;

/** a plate `w` × `h` with a cell of the pictures on it, its middle at (r, y) of a post that looks along (s, c): r m to the viewer's right, f m before it; its grey back */
function plate(o: StreetOut, x: number, y: number, z: number, s: number, c: number, r: number, f: number, w: number, h: number, [u0, v0, u1, v1]: readonly number[]) {
  const at = (k: number, up: number, d: number): V3 => [x + c * k + s * d, y + up, z - s * k + c * d], a = r - w / 2, b = r + w / 2, k = h / 2;
  o.faces.sheet([at(a, -k, f), at(b, -k, f), at(b, k, f), at(a, k, f)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], s, c);
  o.tall.quad(at(b, -k, f - 0.012), at(a, -k, f - 0.012), at(a, k, f - 0.012), at(b, k, f - 0.012), GREY);
}

/** a disc `w` across on a post, read from both sides, looking along (s, c) and back: cell `k` of the round pictures */
function roundel(o: StreetOut, x: number, y: number, z: number, s: number, c: number, k: number, w: number) {
  const [u0, v0, u1, v1] = signUv('K', k), uv = DISC.map(([i, j]) => [u0 + (u1 - u0) * i, v0 + (v1 - v0) * j] as const);
  for (const [S, C] of [[s, c], [-s, -c]]) o.faces.sheet(DISC.map(([i, j]): V3 => [x + C * (i - 0.5) * w + S * 0.045, y + (j - 0.5) * w, z - S * (i - 0.5) * w + C * 0.045]), uv, S, C);
}

/** a traffic sign on its post, its lower edge over people's heads */
function sign(o: StreetOut, q: Placed) {
  const { x, y, z, a, p } = q, form = SIGNS[p];
  if (!form) return;
  const { w, h, outline, flip } = form, s = Math.sin(a), c = Math.cos(a), foot = 2.25, [u0, v0, u1, v1] = signUv('R', form.cell), top = y + foot + h, f = 0.045;
  o.tall.tube(x, z, y, top - (h > 0.5 ? 0.05 : 0), 0.03, 0.03, 8, GALV);
  const pts = outline.map(([i, j]): V3 => [x + c * (i - 0.5) * w + s * f, y + foot + j * h, z - s * (i - 0.5) * w + c * f]);
  o.faces.sheet(pts, outline.map(([i, j]) => [flip ? u1 + (u0 - u1) * i : u0 + (u1 - u0) * i, v0 + (v1 - v0) * j] as const), s, c);
  // its back: the bare plate, a clamp round the post
  const back = o.tall, n = back.count;
  for (const v of pts) back.vertex(v[0] - s * 0.008, v[1], v[2] - c * 0.008, -s, 0, -c, GREY);
  for (let i = 1; i + 1 < pts.length; i++) back.index.push3(n, n + i + 1, n + i);
  o.posts.push(x, z, 0.05, 3);
}

/** a sign over the road: a post at the kerb, two arms over the carriageway, the board before them; `half`: one of the two low ones in its cell */
export function guide(o: StreetOut, q: Placed, half = 0) {
  const { x, y, z, a, p } = q, k = o.boards.guides[p] ?? -1, out = o.tall, s = Math.sin(a), c = Math.cos(a), W = half ? 4.7 : 3.6, H = W * ((half ? 74 : 148) / 227), foot = half ? 5.2 : 5, from = 0.55, inset = half ? 0.25 : 0.45;
  if (k < 0) return;
  out.tube(x, z, y, y + 0.05, 0.26, 0.26, 10, GREY), out.tube(x, z, y + 0.05, y + foot + H + 0.12, 0.135, 0.1, 12, GALV);
  for (const h of [foot + inset, foot + H - inset]) bar(out, [x, y + h, z], [x + c * (from + W - 0.25), y + h, z - s * (from + W - 0.25)], 0.06, 0.045, 8, GALV);
  // (stiffeners behind the board)
  for (const r of [from + 0.6, from + W / 2, from + W - 0.6]) out.box(x + c * r + s * 0.075, z - s * r + c * 0.075, y + foot + 0.08, y + foot + H - 0.08, 0.07, 0.04, c, -s, GALV);
  plate(o, x, y + foot + H / 2, z, s, c, from + W / 2, 0.11, W, H, guideUv(k, half));
  o.posts.push(x, z, 0.16, 7);
}

function signal(o: StreetOut, q: Placed) {
  const { x, y, z, a, p } = q, reach = p & 7, rest = Math.floor(p / 8), phase = rest & 1, ctl = rest >> 1, out = o.tall, s = Math.sin(a), c = Math.cos(a);
  // the pole stands at the left kerb of those who look at the lamps: its arm runs to their right, over the carriageway
  const u = [c, -s], H = 6.3, y1 = y + 5.35;
  out.tube(x, z, y, y + H, 0.1, 0.075, 10, GALV);
  const ex = x + u[0] * (reach + 0.4), ez = z + u[1] * (reach + 0.4);
  if (reach) for (const h of [y1 + 0.55, y1 + 0.1]) bar(out, [x, h - 0.12, z], [ex, h, ez], 0.038, 0.032, 7, GALV);
  // the case: three lamps side by side, the green on the left
  const cx = x + u[0] * Math.max(0.75, reach - 0.35), cz = z + u[1] * Math.max(0.75, reach - 0.35), W = 1.12;
  out.box(cx + s * 0.05, cz + c * 0.05, y1 + 0.12, y1 + 0.52, W, 0.13, u[0], u[1], paint('#c9cbc8', STUFF.paint), 63);
  // the junction's name beside it, towards the post; on a short arm under the lamps
  const name = o.boards.plates[ctl] ?? -1, r = Math.max(0.75, reach - 0.35);
  if (name >= 0) reach >= 3 ? plate(o, x, y1 + 0.32, z, s, c, r - W / 2 - 0.86, 0.06, 1.44, 0.356, plateUv(name)) : plate(o, x, y1 - 0.16, z, s, c, r + 0.1, 0.06, 1.44, 0.356, plateUv(name));
  const lamps: [number, number][] = [[0.36, LAMP_OF.green], [0, LAMP_OF.amber], [-0.36, LAMP_OF.red]];
  for (const [k, which] of lamps) {
    // (u points to the viewer's right: the green is on the other end)
    const lx = cx + u[0] * -k + s * 0.12, lz = cz + u[1] * -k + c * 0.12;
    disc(out, lx, y1 + 0.32, lz, s, c, 0.15, 14, signalPaint(ctl, phase, which));
    // its visor
    const n = 7, col = paint('#b9bbb8', STUFF.paint);
    let last: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const t = -0.35 + (i / n) * (Math.PI + 0.7), r = 0.168, v: V3 = [lx + c * Math.cos(t) * r, y1 + 0.32 + Math.sin(t) * r, lz - s * Math.cos(t) * r];
      if (last) {
        const f = 0.2;
        out.quad(last, v, [v[0] + s * f, v[1] - 0.03, v[2] + c * f], [last[0] + s * f, last[1] - 0.03, last[2] + c * f], col);
        out.quad(v, last, [last[0] + s * f, last[1] - 0.03, last[2] + c * f], [v[0] + s * f, v[1] - 0.03, v[2] + c * f], col);
      }
      last = v;
    }
  }
  o.posts.push(x, z, 0.12, 6);
}

function walkSignal(o: StreetOut, q: Placed) {
  const { x, y, z, a, p } = q, rest = Math.floor(p / 8), phase = rest & 1, ctl = rest >> 1, out = o.tall, s = Math.sin(a), c = Math.cos(a);
  out.tube(x, z, y, y + 3.2, 0.06, 0.055, 8, GALV);
  const cx = x + s * 0.17, cz = z + c * 0.17;
  out.box(cx, cz, y + 2.45, y + 3.17, 0.36, 0.14, c, -s, paint('#c9cbc8', STUFF.paint), 63);
  for (const [h, which] of [[2.99, LAMP_OF.stand], [2.64, LAMP_OF.walk]] as const) {
    const k = 0.13, f = 0.075, paintIt = signalPaint(ctl, phase, which);
    out.quad([cx + s * f - c * -k, y + h - k, cz + c * f + s * -k], [cx + s * f - c * k, y + h - k, cz + c * f + s * k], [cx + s * f - c * k, y + h + k, cz + c * f + s * k], [cx + s * f - c * -k, y + h + k, cz + c * f + s * -k], paintIt);
    out.box(cx + s * 0.14, cz + c * 0.14, y + h + 0.14, y + h + 0.155, 0.34, 0.16, c, -s, DARK, 63);
  }
  o.posts.push(x, z, 0.07, 3);
}

function piece(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, out = o.low, s = Math.sin(a), c = Math.cos(a), at = (r: number, f: number): [number, number] => [x + c * r + s * f, z - s * r + c * f];
  switch (p) {
    case 0:
      out.tube(x, z, y, y + 0.72, 0.055, 0.055, 8, DARK), out.tube(x, z, y + 0.55, y + 0.62, 0.058, 0.058, 8, paint('#d9d9d4', STUFF.paint), false), o.posts.push(x, z, 0.07, 0.75);
      break;
    case 1: {
      // a post box
      out.tube(x, z, y, y + 0.35, 0.09, 0.09, 8, DARK, false), out.box(x, z, y + 0.33, y + 1.33, 0.5, 0.42, c, -s, RED), out.box(...at(0, 0.215), y + 1.02, y + 1.09, 0.34, 0.03, c, -s, BLACK), o.posts.push(x, z, 0.28, 1.3);
      break;
    }
    case 2: {
      // the red disc over a hydrant, read from both sides, and under it the plate of whoever pays for the post
      const ad = signUv('A', new Dice(seed).int(16));
      o.tall.tube(x, z, y, y + 3.3, 0.035, 0.035, 8, RED), o.tall.box(x, z, y + 1.865, y + 2.695, 0.42, 0.074, c, -s, GREY, 0b110011);
      roundel(o, x, y + 3.05, z, s, c, 0, 0.6);
      for (const [S, C] of [[s, c], [-s, -c]]) {
        const at = (r: number, up: number): V3 => [x + C * r + S * 0.045, y + up, z - S * r + C * 0.045];
        o.faces.board(at(-0.2, 1.88), at(0.2, 1.88), at(0.2, 2.68), at(-0.2, 2.68), ad, 0);
      }
      o.posts.push(x, z, 0.05, 3);
      break;
    }
    case 3:
      out.box(x, z, y, y + 0.12, 0.9, 0.45, c, -s, CONCRETE), out.box(x, z, y + 0.12, y + 1.45, 0.82, 0.38, c, -s, paint('#b7b4a6', STUFF.paint)), out.box(x, z, y + 1.45, y + 1.49, 0.88, 0.46, c, -s, paint('#a9a698', STUFF.paint)), o.posts.push(x, z, 0.42, 1.4);
      break;
    case 4:
      for (let i = -2; i <= 2; i++) {
        const [ax, az] = at(i * 0.6, -0.3), [bx, bz] = at(i * 0.6, 0.3);
        bar(out, [ax, y, az], [ax, y + 0.75, az], 0.02, 0.02, 5, GALV), bar(out, [bx, y, bz], [bx, y + 0.75, bz], 0.02, 0.02, 5, GALV), bar(out, [ax, y + 0.75, az], [bx, y + 0.75, bz], 0.02, 0.02, 5, GALV);
      }
      break;
    case 5: {
      const wood = paint('#7c5a3c', STUFF.wood);
      for (const k of [-0.15, 0, 0.15]) out.box(...at(0, k), y + 0.4, y + 0.44, 1.6, 0.12, c, -s, wood);
      for (const k of [-0.6, 0.6]) out.box(...at(k, 0), y, y + 0.4, 0.06, 0.4, c, -s, DARK);
      o.posts.push(x, z, 0.3, 0.5);
      break;
    }
    case 7: {
      const [gx, gz] = at(0, 0);
      out.box(gx, gz, y, y + 0.1, 0.95, 0.95, c, -s, CONCRETE), out.box(gx, gz, y + 0.1, y + 2.15, 0.86, 0.86, c, -s, GLASS), out.box(gx, gz, y + 2.15, y + 2.35, 0.96, 0.96, c, -s, paint('#41605a', STUFF.paint)), o.posts.push(x, z, 0.5, 2.3);
      break;
    }
    case 8: {
      const h = 0.72 + new Dice(seed).next() * 0.2, green = paint('#2f4a22', STUFF.leaf);
      out.box(x, z, y, y + 0.45, 1.5, 0.55, c, -s, paint('#8d8478', STUFF.concrete)), out.box(x, z, y + 0.45, y + h, 1.36, 0.42, c, -s, green), o.low.box(x, z, y + 0.43, y + h + 0.035, 1.43, 0.49, c, -s, outer(green)), o.posts.push(x, z, 0.5, 0.9);
      break;
    }
    default:
  }
}

function busStop(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, out = o.tall, s = Math.sin(a), c = Math.cos(a), at = (r: number, f: number): [number, number] => [x + c * r + s * f, z - s * r + c * f];
  out.box(x, z, y, y + 0.08, 0.5, 0.4, c, -s, CONCRETE), out.tube(x, z, y + 0.08, y + 2.5, 0.035, 0.035, 8, GREY);
  // (across the street, as whoever comes along the pavement or the kerb reads it)
  roundel(o, x, y + 2.35, z, c, -s, 1, 0.56);
  const table = signUv('T', seed & 1);
  out.box(x, z, y + 0.82, y + 1.78, 0.5, 0.074, s, c, WHITE, 0b110011);
  for (const [S, C] of [[c, -s], [-c, s]]) {
    const to = (r: number, up: number): V3 => [x + C * r + S * 0.042, y + up, z - S * r + C * 0.042];
    o.faces.board(to(-0.24, 0.82), to(0.24, 0.82), to(0.24, 1.78), to(-0.24, 1.78), table, 0);
  }
  o.posts.push(x, z, 0.1, 2.4);
  if (!p) return;
  // the shelter behind it: two posts, a roof falling to the back, a bench, a lit poster to lean against
  const poster = signUv('W', (seed >> 1) & 3);
  for (const k of [1, -1]) {
    out.box(...at(3 + 1.5 * k, -0.92), y, y + 0.5, 0.07, 0.07, c, -s, DARK, 0b001111);
    const to = (r: number, up: number): V3 => [x + c * (3 + r * k) + s * (-0.92 + 0.043 * k), y + up, z - s * (3 + r * k) + c * (-0.92 + 0.043 * k)];
    o.faces.board(to(-1.6, 0.55), to(1.6, 0.55), to(1.6, 2.15), to(-1.6, 2.15), poster, 0.55);
  }
  for (const k of [-2.1, 2.1]) out.box(...at(k + 3, -0.9), y, y + 2.55, 0.1, 0.1, c, -s, DARK);
  out.box(...at(3, -0.35), y + 2.55, y + 2.65, 4.8, 1.55, c, -s, DARK, 63), out.box(...at(3, -0.92), y + 0.5, y + 2.2, 3.32, 0.08, c, -s, DARK, 0b110011), out.box(...at(3, -0.65), y + 0.42, y + 0.47, 2.4, 0.3, c, -s, paint('#7c5a3c', STUFF.wood));
}

function subway(o: StreetOut, q: Placed) {
  // stairs down to the underground: a low wall round three sides, a light roof on posts, a lit board over the way in
  const { x, y, z, a } = q, out = o.tall, s = Math.sin(a), c = Math.cos(a), at = (r: number, f: number): [number, number] => [x + c * r + s * f, z - s * r + c * f], L = STAIRS.long, W = STAIRS.wide, wall = paint('#b9b4a8', STUFF.tile), roof = paint('#6f7a80', STUFF.metal);
  for (const k of [-1, 1]) out.box(...at((k * W) / 2, L / 2), y, y + 1.05, 0.16, L, c, -s, wall);
  out.box(...at(0, L), y, y + 1.05, W, 0.16, c, -s, wall);
  for (const k of [-1, 1]) for (const f of [0.1, L / 2, L - 0.1]) out.box(...at((k * W) / 2, f), y + 1.05, y + 2.7, 0.08, 0.08, c, -s, DARK);
  for (const k of [-1, 1]) out.box(...at((k * W) / 2, L / 2), y + 1.05, y + 2.35, 0.02, L - 0.2, c, -s, GLASS);
  out.box(...at(0, L / 2 - 0.2), y + 2.7, y + 2.84, W + 0.5, L + 0.9, c, -s, roof, 63);
  // (it looks the way one comes from: against (s, c))
  out.box(...at(0, -0.55), y + 2.3, y + 2.7, W + 0.2, 0.12, c, -s, paint('#0b4b9c', STUFF.paint), 63);
  const lit = (r: number, up: number): V3 => [x - c * r - s * 0.622, y + up, z + s * r - c * 0.622];
  o.faces.board(lit(-0.8, 2.303), lit(0.8, 2.303), lit(0.8, 2.697), lit(-0.8, 2.697), plateUv(SUBWAY), 0.9);
  // (what one sees of the stairs: a dark slope)
  const [p0, p1, p2, p3] = [at(-W / 2 + 0.1, 0.1), at(W / 2 - 0.1, 0.1), at(W / 2 - 0.1, L - 0.1), at(-W / 2 + 0.1, L - 0.1)];
  out.quad([p0[0], y + 0.03, p0[1]], [p1[0], y + 0.03, p1[1]], [p2[0], y + 0.05, p2[1]], [p3[0], y + 0.05, p3[1]], paint('#141414', STUFF.concrete));
  for (const f of [0.3, 1.6, 2.9, 4.2, 5.5]) for (const k of [-1, 1]) o.posts.push(...at((k * W) / 2, f), 0.3, 1);
}

export function addThing(o: StreetOut, q: Placed, seed: number, life: number) {
  switch (q.t) {
    case PROP.lamp: return lamp(o, q, q.p === 3 || (q.p === 0 && life > 0.9) ? 0 : 1);
    case PROP.pole: return pole(o, q, seed);
    case PROP.signal: return signal(o, q);
    case PROP.walkSignal: return walkSignal(o, q);
    case PROP.piece: return piece(o, q, seed);
    case PROP.busStop: return busStop(o, q, seed);
    case PROP.subway: return subway(o, q);
    case PROP.sign: return sign(o, q);
    case PROP.guide: return guide(o, q);
    case PROP.gate: return gate(o, q);
    default:
  }
}

/**
 * A level crossing's post at the kerb (踏切警報機): banded yellow and black, the crossed boards (踏切警標), two red lamps on
 * black discs, dark while no train comes; beside it the gate's machine with its bar up (`GATE`: where all that is).
 */
function gate(o: StreetOut, q: Placed) {
  const { x, y, z, a, p } = q, out = o.tall, s = Math.sin(a), c = Math.cos(a), k = p & 1 ? -1 : 1, L = Math.min(GATE.most, (p >> 1) / 10), H = 3.3;
  // (r to the right of whoever waits, f towards them)
  const at = (r: number, h: number, f = 0): V3 => [x + c * r + s * f, y + h, z - s * r + c * f];
  for (let i = 0; i < 8; i++) out.tube(x, z, y + (H * i) / 8, y + (H * (i + 1)) / 8, 0.055, 0.055, 9, i % 2 ? BLACK : YELLOW, i === 7);
  // the boards, 1.1 m long, each in five fields
  for (const e of [1, -1]) for (let i = 0; i < 5; i++) {
    const n = e * 0.61, u = [Math.cos(n), Math.sin(n)], from = -0.55 + i * 0.22, W = 0.065, m = H - 0.42, f = 0.075 + (e > 0 ? 0.012 : 0), P = (t: number, w: number, d: number) => at(u[0] * t - u[1] * w, m + u[1] * t + u[0] * w, d), col = i % 2 ? BLACK : YELLOW;
    out.quad(P(from, -W, f), P(from + 0.22, -W, f), P(from + 0.22, W, f), P(from, W, f), col), out.quad(P(from + 0.22, -W, -f), P(from, -W, -f), P(from, W, -f), P(from + 0.22, W, -f), col);
  }
  bar(out, at(-0.42, GATE.lamp), at(0.42, GATE.lamp), 0.022, 0.022, 6, BLACK);
  for (const r of [-GATE.apart, GATE.apart]) for (const f of [1, -1]) {
    const m = at(r, GATE.lamp, 0.05 * f);
    disc(out, m[0], m[1], m[2], s * f, c * f, 0.17, 14, BLACK), disc(out, m[0] + s * f * 0.02, m[1], m[2] + c * f * 0.02, s * f, c * f, 0.1, 12, paint('#4c0f0d', STUFF.paint));
  }
  // the machine, its bar nearly upright: bamboo or plastic in yellow and black
  const m = at(GATE.beside * k, 0), foot = at(GATE.beside * k, GATE.high, 0.02), lean = GATE.lean;
  out.box(m[0], m[2], y, y + 0.16, 0.5, 0.5, c, -s, GREY), out.box(m[0], m[2], y + 0.16, y + 1.12, 0.32, 0.4, c, -s, YELLOW);
  const tip = (t: number): V3 => at(GATE.beside * k + k * Math.sin(lean) * t, GATE.high + Math.cos(lean) * t, GATE.before);
  if (o.gates) o.gates.push(x, y, z, a, p);
  else {
    for (let i = 0, n = Math.max(3, Math.round(L / 0.55)); i < n; i++) bar(out, tip((L * i) / n), tip((L * (i + 1)) / n), 0.032 - 0.012 * (i / n), 0.032 - 0.012 * ((i + 1) / n), 6, i % 2 ? BLACK : YELLOW);
    bar(out, tip(0.02), tip(-0.55), 0.05, 0.07, 6, GREY);
  }
  bar(out, [foot[0], foot[1], foot[2]], tip(0), 0.05, 0.05, 6, GREY);
  o.posts.push(x, z, 0.12, H, m[0], m[2], 0.3, 1.2);
}

/** something along a line; `y(x, z)`: the ground there (m) */
export function addRun(o: StreetOut, r: Run, y: (x: number, z: number) => number, seed: number) {
  if (r.level !== LEVEL.ground) return;
  const n = r.pts.length / 2, X = (i: number) => r.pts[2 * i] / 100, Z = (i: number) => r.pts[2 * i + 1] / 100, out = o.low;
  if (r.t === RUN.wires) {
    // from pole to pole: the power lines on their arms, the telephone's thick bundle lower down, each hanging a little
    for (let i = 0; i + 1 < n; i++) {
      const ax = X(i), az = Z(i), bx = X(i + 1), bz = Z(i + 1), L = Math.hypot(bx - ax, bz - az);
      if (L < 3 || L > 60) continue;
      const u = [(bz - az) / L, -(bx - ax) / L], ya = y(ax, az), yb = y(bx, bz), lines: [number, number, number][] = [[11.4, -0.75, 0.011], [11.4, 0.25, 0.011], [11.4, 0.75, 0.011], [10.6, -0.6, 0.013], [10.6, 0.6, 0.013], [6.1, 0.12, 0.03], [5.75, 0.05, 0.022]];
      for (let k = 0; k < Math.min(lines.length, 3 + r.p * 2); k++) {
        const [h, side, w] = lines[(k * 5) % 7], sag = L * L * 0.00045 * (1 + (k & 1) * 0.4), N = Math.max(3, Math.min(7, Math.round(L / 6)));
        o.wires.line(Array.from({ length: N + 1 }, (_, j): V3 => {
          const t = j / N;
          return [ax + (bx - ax) * t + u[0] * side, ya + (yb - ya) * t + h - sag * 4 * t * (1 - t), az + (bz - az) * t + u[1] * side];
        }), w);
      }
    }
    return;
  }
  const run: number[] = [0];
  for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(X(i) - X(i - 1), Z(i) - Z(i - 1)));
  const total = run[n - 1], at = (s: number): [number, number, number, number] => {
    let k = 1;
    while (k < n - 1 && run[k] < s) k++;
    const f = (s - run[k - 1]) / (run[k] - run[k - 1] || 1), dx = X(k) - X(k - 1), dz = Z(k) - Z(k - 1), l = Math.hypot(dx, dz) || 1;
    return [X(k - 1) + dx * f, Z(k - 1) + dz * f, dx / l, dz / l];
  };
  if (total < 0.6) return;
  if (r.t === RUN.guard) {
    const col = r.p === 1 ? BROWN : r.p === 2 ? GREY : WHITE, H = r.p === 2 ? 1.1 : 0.8, k = Math.max(1, Math.round(total / 2));
    let last: [number, number, number] | null = null;
    for (let i = 0; i <= k; i++) {
      const [x, z] = at((total * i) / k), g = y(x, z);
      bar(out, [x, g, z], [x, g + H, z], 0.03, 0.03, 6, col);
      if (last) {
        for (const h of r.p === 2 ? [H, H * 0.5, 0.15] : [H, H * 0.55]) bar(out, [last[0], last[1] + h, last[2]], [x, g + h, z], h === H ? 0.03 : 0.022, h === H ? 0.03 : 0.022, 6, col);
        const mx = (x + last[0]) / 2, mz = (z + last[2]) / 2;
        for (const [px, pz] of [[mx, mz], [x, z]]) o.posts.push(px, pz, 0.14, H);
      }
      last = [x, g, z];
    }
  } else if (r.t === RUN.hedge || (r.t === RUN.fence && r.p === 2)) {
    // clipped azaleas: a body with a wavering top, not a ruled box. Where they stand as models (`planted`) it is what
    // one sees between them, and from further off instead of them
    const low = r.t === RUN.hedge, strip = low && o.planted, wide = low ? Math.max(0.4, r.p / 10 - 0.1) : 0.5, w = strip ? wide * 0.75 : wide, H = strip ? 0.38 : low ? 0.55 : 1.2, k = Math.max(1, Math.round(total / 0.8)), d = new Dice(seed), green = paint(strip ? '#24340f' : '#31481f', STUFF.leaf);
    const end = strip ? Math.min(0.3, total * 0.2) : 0;
    // (twice: the body, and a finger over it its outermost leaves, cut out one by one)
    const last: (V3[] | null)[] = [null, null];
    for (let i = 0; i <= k; i++) {
      const [x, z, dx, dz] = at(end + ((total - 2 * end) * i) / k), g = y(x, z), h0 = H * d.range(0.86, 1.1), v0 = w * 0.5 * d.range(0.88, 1.06), px = dz, pz = -dx;
      for (const shell of strip ? [0] : [0, 1]) {
        const h = h0 + shell * 0.035, v = v0 + shell * 0.035, e = i === 0 ? -shell * 0.035 : i === k ? shell * 0.035 : 0, X = x + dx * e, Z = z + dz * e, c = shell ? outer(green) : green, A = last[shell];
        const B: V3[] = [[X + px * v, g, Z + pz * v], [X + px * v * 0.96, g + h * 0.78, Z + pz * v * 0.96], [X + px * v * 0.5, g + h, Z + pz * v * 0.5], [X - px * v * 0.5, g + h, Z - pz * v * 0.5], [X - px * v * 0.96, g + h * 0.78, Z - pz * v * 0.96], [X - px * v, g, Z - pz * v]];
        if (A) for (let j = 0; j < 5; j++) out.quad(A[j + 1], B[j + 1], B[j], A[j], c);
        if (i === 0 || i === k) {
          const q = i === 0 ? [...B].reverse() : B;
          out.quad(q[0], q[1], q[4], q[5], c), out.quad(q[1], q[2], q[3], q[4], c);
        }
        last[shell] = B;
      }
      if (i % 2 === 0) o.posts.push(x, z, Math.min(0.4, wide / 2), 0.5);
    }
  } else if (r.t === RUN.fence) {
    const d = new Dice(seed), blocks = r.p === 0, H = blocks ? d.range(1.1, 1.75) : 1.3, k = Math.max(1, Math.round(total / 2)), col = blocks ? paint(d.pick(['#a7a59d', '#9a948a', '#b8b2a5']), STUFF.block) : r.p === 1 ? paint(d.pick(['#4b4f52', '#8f8f8a', '#5a4a3c']), STUFF.paint) : GREY;
    let last: [number, number, number] | null = null;
    for (let i = 0; i <= k; i++) {
      const [x, z, dx, dz] = at((total * i) / k), g = y(x, z);
      if (last) {
        const L = Math.hypot(x - last[0], z - last[2]), mx = (x + last[0]) / 2, mz = (z + last[2]) / 2, low = Math.min(g, last[1]);
        if (blocks) {
          out.box(mx, mz, low - 0.15, low + H, L + 0.02, 0.12, dx, dz, col), out.box(mx, mz, low + H, low + H + 0.05, L + 0.02, 0.15, dx, dz, paint('#96938b', STUFF.concrete));
        } else {
          for (const h of [0.12, H]) bar(out, [last[0], last[1] + h, last[2]], [x, g + h, z], 0.02, 0.02, 4, col);
          const m = r.p === 1 ? Math.max(1, Math.round(L / 0.16)) : 0;
          for (let j = 1; j < m; j++) {
            const t = j / m, px = last[0] + (x - last[0]) * t, pz = last[2] + (z - last[2]) * t, py = last[1] + (g - last[1]) * t;
            out.box(px, pz, py + 0.12, py + H, 0.018, 0.018, dx, dz, col, 15);
          }
          if (r.p === 3) out.quad([last[0], last[1] + 0.1, last[2]], [x, g + 0.1, z], [x, g + H, z], [last[0], last[1] + H, last[2]], [col[0], col[1], col[2], STUFF.net]), out.quad([x, g + 0.1, z], [last[0], last[1] + 0.1, last[2]], [last[0], last[1] + H, last[2]], [x, g + H, z], [col[0], col[1], col[2], STUFF.net]);
        }
        o.posts.push(mx, mz, 0.5, H), o.posts.push(x, z, 0.5, H);
      }
      if (!blocks) bar(out, [x, g, z], [x, g + H + 0.05, z], 0.03, 0.03, 5, col);
      last = [x, g, z];
    }
  }
}
