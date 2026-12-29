// What stands along the streets, built into the tiles' solid parts by the city's workers (DOM-free): lamps, utility
// poles with their wires, signals, guard pipes, hedges, stops. Each as it is made here in the ward: sizes from the
// usual standard parts. One mesh a tile, so a street full of furniture is one more draw call.
import { LEVEL, PROP, RUN, STAIRS, type Run } from './format';
import { LACK, LINES, ZINC, aged, backOf, cabinet, guardPipe, phoneBox, plate, pole, post, postBox, shelter, signal, splice, stairway, walkSignal } from './furniture';
import type { Walls } from './houses';
import { IRON, type Railing } from './eastRailings';
import { Dice, STUFF, outer, paint, type Paint, type Solids, type V3, type Wires } from './mesh';
import { bar, disc, rounded } from './shapes';
import { DISC, MAKE, SIGNS, SUBWAY, guideUv, plateUv, signUv, type Boards } from './signs';

export { bar } from './shapes';

const GALV = ZINC, { brown: BROWN, white: WHITE, dark: DARK, grey: GREY, red: RED, yellow: YELLOW } = LACK, CONCRETE = paint('#a29e95', STUFF.concrete), BLACK = paint('#151617', STUFF.worn);
/** a lamp's lens: how bright it is comes from the time of day */
const LENS: Paint = [1, 0.98, 0.94, STUFF.lamp];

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
  /** built as the best quality shows it; false: with fewer sides, and without what only that one makes out (bolts, lugs, sleeves, a pole's steps' tips) */
  fine?: boolean;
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

function lamp(o: StreetOut, q: Placed, tone: number, life: number) {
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
  // (its foot bolted down, or in mortar; the hatch of its fuse box with its lock; the owner's plate)
  post(out, x, y, z, 0.03, 0.2, 0.2, 12, col, 0.2);
  out.tube(x, z, y + 0.02, y + 1.1, 0.1, 0.095, 14, col, false), out.tube(x, z, y + 1.08, y + 1.14, 0.098, 0.086, 14, col, false);
  out.tube(x, z, y + 1.1, y + H - 0.55, 0.085, 0.052, 14, col, false);
  rounded(o.low, x + s * 0.093, z + c * 0.093, y + 0.45, y + 0.87, 0.115, 0.024, c, -s, 0.01, col, 0.006), o.low.box(x + s * 0.106, z + c * 0.106, y + 0.64, y + 0.66, 0.02, 0.006, c, -s, DARK, 63);
  aged(o, x, y, z, a, (h) => (h < 1.14 ? 0.1 : 0.085 - (0.033 * (h - 1.1)) / (H - 1.65)), life, 11);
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
    rounded(out, hx, hz, hy, hy + 0.08, 2 * L + 0.12, 2 * B + 0.06, S, C, 0.05, GREY, 0.035), out.box(hx, hz, hy - 0.001, hy, 2 * L + 0.04, 2 * B, S, C, GREY, 32);
    for (const k of [-0.5, 0, 0.5]) o.low.box(hx + S * L * k, hz + C * L * k, hy + 0.078, hy + 0.1, 0.012, 2 * B - 0.02, S, C, GREY);
    // (its face is down: only the front of a face is drawn. Until 12-26 all of the town's lenses looked up, and no lamp was ever seen to shine)
    out.quad([hx + S * L + C * B, hy - 0.004, hz + C * L - S * B], [hx + S * L - C * B, hy - 0.004, hz + C * L + S * B], [hx - S * L - C * B, hy - 0.004, hz - C * L + S * B], [hx - S * L + C * B, hy - 0.004, hz - C * L - S * B], LENS);
    o.lamps.push(hx, hy - 0.02, hz, tone, POWER[p] ?? POWER[0], hy - 0.02 - y);
  }
  if (p === 0 && life > 0.55) cloth(o, q, 16 + (Math.round(life * 100) % 16));
  o.posts.push(x, z, 0.12, 7);
}
/** the shopping street's own cloth on its lamp posts, between two rods over the pavement: one picture for the whole quarter */
function cloth(o: StreetOut, { x, y, z, a }: Placed, i: number) {
  const s = -Math.sin(a), c = -Math.cos(a), at = (r: number, h: number, f = 0): V3 => [x + s * r + c * f, y + h, z + c * r - s * f], uv = signUv('B', i), [u0, v0, u1, v1] = uv, [y0, y1, r0, r1] = [2.92, 3.84, 0.13, 0.59];
  for (const h of [y0 - 0.012, y1 + 0.012]) bar(o.low, at(0.05, h), at(r1 + 0.05, h), 0.011, 0.011, 6, GALV), o.low.tube(x, z, y + h - 0.02, y + h + 0.02, 0.094, 0.094, 12, GALV, false);
  for (const k of [1, -1]) o.faces.board(at(k > 0 ? r1 : r0, y0, 0.004 * k), at(k > 0 ? r0 : r1, y0, 0.004 * k), at(k > 0 ? r0 : r1, y1, 0.004 * k), at(k > 0 ? r1 : r0, y1, 0.004 * k), [u0 + 0.001, v0 + 0.001, u1 - 0.001, v1 - 0.001], 0, { make: MAKE.vinyl, seed: i * 7 + (k > 0 ? 1 : 0), wear: 0.35 });
}

/** a disc `w` across on a post, read from both sides, looking along (s, c) and back: cell `k` of the round pictures */
function roundel(o: StreetOut, x: number, y: number, z: number, s: number, c: number, k: number, w: number) {
  const [u0, v0, u1, v1] = signUv('K', k), uv = DISC.map(([i, j]) => [u0 + (u1 - u0) * i, v0 + (v1 - v0) * j] as const);
  for (const [S, C] of [[s, c], [-s, -c]]) o.faces.sheet(DISC.map(([i, j]): V3 => [x + C * (i - 0.5) * w + S * 0.045, y + (j - 0.5) * w, z - S * (i - 0.5) * w + C * 0.045]), uv, S, C);
}

/** a traffic sign on its post, its lower edge over people's heads */
function sign(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, form = SIGNS[p];
  if (!form) return;
  const { w, h, outline, flip } = form, s = Math.sin(a), c = Math.cos(a), foot = 2.25, [u0, v0, u1, v1] = signUv('R', form.cell), top = y + foot + h, f = 0.045;
  post(o.tall, x, y, z, top - y - (h > 0.5 ? 0.05 : -0.03), 0.03, 0.03, 10, GALV);
  const pts = outline.map(([i, j]): V3 => [x + c * (i - 0.5) * w + s * f, y + foot + j * h, z - s * (i - 0.5) * w + c * f]);
  o.faces.sheet(pts, outline.map(([i, j]) => [flip ? u1 + (u0 - u1) * i : u0 + (u1 - u0) * i, v0 + (v1 - v0) * j] as const), s, c);
  backOf(o, pts, { x, y, z, s, c, w, h, foot }, seed);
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

function piece(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, out = o.low, s = Math.sin(a), c = Math.cos(a), at = (r: number, f: number): [number, number] => [x + c * r + s * f, z - s * r + c * f];
  switch (p) {
    case 0:
      post(out, x, y, z, 0.7, 0.057, 0.057, 12, new Dice(seed).chance(0.4) ? BROWN : DARK), out.tube(x, z, y + 0.53, y + 0.6, 0.0585, 0.0585, 12, paint('#d9d9d4', STUFF.paint), false), out.tube(x, z, y + 0.4, y + 0.43, 0.0585, 0.0585, 12, paint('#d9d9d4', STUFF.paint), false), o.posts.push(x, z, 0.07, 0.75);
      break;
    case 1: return postBox(o, q, seed);
    case 2: {
      // the red disc over a hydrant, read from both sides, and under it the plate of whoever pays for the post
      const ad = signUv('A', new Dice(seed).int(16));
      post(o.tall, x, y, z, 3.3, 0.035, 0.035, 10, RED), o.tall.box(x, z, y + 1.865, y + 2.695, 0.42, 0.074, c, -s, GREY, 0b110011);
      roundel(o, x, y + 3.05, z, s, c, 0, 0.6);
      for (const [S, C] of [[s, c], [-s, -c]]) {
        const at = (r: number, up: number): V3 => [x + C * r + S * 0.045, y + up, z - S * r + C * 0.045];
        o.faces.board(at(-0.2, 1.88), at(0.2, 1.88), at(0.2, 2.68), at(-0.2, 2.68), ad, 0);
      }
      o.posts.push(x, z, 0.05, 3);
      break;
    }
    case 3: return cabinet(o, q, seed);
    case 4:
      for (let i = -2; i <= 2; i++) {
        const [ax, az] = at(i * 0.6, -0.3), [bx, bz] = at(i * 0.6, 0.3);
        bar(out, [ax, y, az], [ax, y + 0.75, az], 0.021, 0.021, 9, GALV), bar(out, [bx, y, bz], [bx, y + 0.75, bz], 0.021, 0.021, 9, GALV), bar(out, [ax, y + 0.75, az], [bx, y + 0.75, bz], 0.021, 0.021, 9, GALV);
      }
      break;
    case 5: {
      const wood = paint('#7c5a3c', STUFF.wood);
      for (const k of [-0.15, 0, 0.15]) out.box(...at(0, k), y + 0.4, y + 0.44, 1.6, 0.12, c, -s, wood);
      for (const k of [-0.6, 0.6]) out.box(...at(k, 0), y, y + 0.4, 0.06, 0.4, c, -s, DARK);
      o.posts.push(x, z, 0.3, 0.5);
      break;
    }
    case 7: return phoneBox(o, q);
    case 8: {
      const h = 0.72 + new Dice(seed).next() * 0.2, green = paint('#2f4a22', STUFF.leaf);
      out.box(x, z, y, y + 0.45, 1.5, 0.55, c, -s, paint('#8d8478', STUFF.concrete)), out.box(x, z, y + 0.45, y + h, 1.36, 0.42, c, -s, green), o.low.box(x, z, y + 0.43, y + h + 0.035, 1.43, 0.49, c, -s, outer(green)), o.posts.push(x, z, 0.5, 0.9);
      break;
    }
    default:
  }
}

function busStop(o: StreetOut, q: Placed, seed: number) {
  const { x, y, z, a, p } = q, out = o.tall, s = Math.sin(a), c = Math.cos(a);
  rounded(out, x, z, y, y + 0.09, 0.52, 0.42, c, -s, 0.06, CONCRETE, 0.03), out.tube(x, z, y + 0.08, y + 2.5, 0.035, 0.035, 8, GREY);
  // (across the street, as whoever comes along the pavement or the kerb reads it)
  roundel(o, x, y + 2.35, z, c, -s, 1, 0.56);
  const table = signUv('T', seed & 1);
  out.box(x, z, y + 0.82, y + 1.78, 0.5, 0.074, s, c, WHITE, 0b110011);
  for (const [S, C] of [[c, -s], [-c, s]]) {
    const to = (r: number, up: number): V3 => [x + C * r + S * 0.042, y + up, z - S * r + C * 0.042];
    o.faces.board(to(-0.24, 0.82), to(0.24, 0.82), to(0.24, 1.78), to(-0.24, 1.78), table, 0);
  }
  o.posts.push(x, z, 0.1, 2.4);
  if (p) shelter(o, q, seed);
}

export function addThing(o: StreetOut, q: Placed, seed: number, life: number) {
  switch (q.t) {
    case PROP.lamp: return lamp(o, q, q.p === 3 || (q.p === 0 && life > 0.9) ? 0 : 1, life);
    case PROP.pole: return pole(o, q, seed, POLE_POWER);
    case PROP.signal: return signal(o, q, seed);
    case PROP.walkSignal: return walkSignal(o, q, seed);
    case PROP.piece: return piece(o, q, seed);
    case PROP.busStop: return busStop(o, q, seed);
    case PROP.subway:
      stairway(o, q, STAIRS.long, STAIRS.wide, plateUv(SUBWAY));
      for (const f of [0.3, 1.6, 2.9, 4.2, 5.5]) for (const k of [-1, 1]) o.posts.push(q.x + Math.cos(q.a) * k * (STAIRS.wide / 2) + Math.sin(q.a) * f, q.z - Math.sin(q.a) * k * (STAIRS.wide / 2) + Math.cos(q.a) * f, 0.3, 1);
      return;
    case PROP.sign: return sign(o, q, seed);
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
export function addRun(o: StreetOut, r: Run, y: (x: number, z: number) => number, seed: number, iron?: Railing[]) {
  if (r.level !== LEVEL.ground) return;
  const n = r.pts.length / 2, X = (i: number) => r.pts[2 * i] / 100, Z = (i: number) => r.pts[2 * i + 1] / 100, out = o.low;
  if (r.t === RUN.wires) {
    // from pole to pole: the power lines on their arms, the telephone's thick bundle lower down, each hanging a little
    for (let i = 0; i + 1 < n; i++) {
      const ax = X(i), az = Z(i), bx = X(i + 1), bz = Z(i + 1), L = Math.hypot(bx - ax, bz - az);
      if (L < 3 || L > 60) continue;
      const u = [(bz - az) / L, -(bx - ax) / L], ya = y(ax, az), yb = y(bx, bz), lines = LINES, d = new Dice(seed ^ (i * 977 + 13));
      for (let k = 0; k < Math.min(lines.length, 3 + r.p * 2); k++) {
        const line = (k * 5) % 7, [h, side, w] = lines[line], sag = L * L * 0.00045 * (1 + (k & 1) * 0.4), N = Math.max(3, Math.min(7, Math.round(L / 6)));
        const at = (t: number): V3 => [ax + (bx - ax) * t + u[0] * side, ya + (yb - ya) * t + h - sag * 4 * t * (1 - t), az + (bz - az) * t + u[1] * side];
        const pts = Array.from({ length: N + 1 }, (_, j) => at(j / N));
        o.wires.line(pts, w);
        // (a splice near a pole, on the two lower lines; between two of the line's own points, for it is drawn straight there)
        if (h > 6.5 || L < 8) continue;
        for (const e of [0, 1]) if (d.chance(h > 6 ? 0.4 : 0.5)) {
          const m = d.range(0.55, 1.25), long = h > 6 ? d.range(0.3, 0.42) : d.range(0.36, 0.56), A = pts[e ? N : 0], B = pts[e ? N - 1 : 1], l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
          splice(out, (s) => [A[0] + ((B[0] - A[0]) * s) / l, A[1] + ((B[1] - A[1]) * s) / l, A[2] + ((B[2] - A[2]) * s) / l], m, long, h > 6 ? 0.045 : 0.056);
        }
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
  // (a rail of less than two metres is a stub: nobody sets two posts for that)
  if (total < (r.t === RUN.guard ? 1.9 : 0.6)) return;
  if (r.t === RUN.guard) {
    const k = Math.max(1, Math.round(total / 2));
    guardPipe(o, Array.from({ length: k + 1 }, (_, i) => { const [x, z] = at((total * i) / k); return [x, y(x, z), z] as const; }), r.p);
  } else if (r.t === RUN.hedge || (r.t === RUN.fence && r.p === 2)) {
    // clipped azaleas: a body with a wavering top, not a ruled box. Where they stand as models (`planted`) it is what
    // one sees between them, and from further off instead of them
    const low = r.t === RUN.hedge, strip = o.planted, wide = low ? Math.max(0.4, r.p / 10 - 0.1) : 0.5, w = strip ? wide * 0.75 : wide, H = strip ? (low ? 0.38 : 0.95) : low ? 0.55 : 1.2, k = Math.max(1, Math.round(total / 0.8)), d = new Dice(seed), green = paint(strip ? '#24340f' : '#31481f', STUFF.leaf);
    const end = strip ? Math.min(0.3, total * 0.2) : 0;
    // (twice: the body, and a finger over it its outermost leaves, cut out one by one)
    const last: (V3[] | null)[] = [null, null];
    // (the shears follow last year's line: a swell some metres long and a hand high. Drawn by lot at every step the top was a row of gables)
    let swell = d.next();
    const clip = (from: number, to: number) => (strip ? d.range(0.86, 1.1) : from + (to - from) * (swell += (d.next() - swell) * 0.3));
    for (let i = 0; i <= k; i++) {
      const [x, z, dx, dz] = at(end + ((total - 2 * end) * i) / k), g = y(x, z), h0 = H * clip(0.9, 1.06), v0 = w * 0.5 * (strip ? d.range(0.88, 1.06) : 0.93 + 0.07 * swell), px = dz, pz = -dx;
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
    const d = new Dice(seed), blocks = r.p === 0, H = blocks ? d.range(1.1, 1.75) : IRON.top, k = Math.max(1, Math.round(total / 2)), col = blocks ? paint(d.pick(['#a7a59d', '#9a948a', '#b8b2a5']), STUFF.block) : r.p === 1 ? paint(d.pick(['#4b4f52', '#8f8f8a', '#5a4a3c']), STUFF.paint) : GREY;
    const line: V3[] | undefined = iron ? [] : undefined;
    if (iron && line) iron.push({ first: o.posts.length / 4, line });
    let last: [number, number, number] | null = null;
    for (let i = 0; i <= k; i++) {
      const [x, z, dx, dz] = at((total * i) / k), g = y(x, z);
      if (last) {
        const L = Math.hypot(x - last[0], z - last[2]), mx = (x + last[0]) / 2, mz = (z + last[2]) / 2, low = Math.min(g, last[1]);
        if (blocks) {
          out.box(mx, mz, low - 0.15, low + H, L + 0.02, 0.12, dx, dz, col), out.box(mx, mz, low + H, low + H + 0.05, L + 0.02, 0.15, dx, dz, paint('#96938b', STUFF.concrete));
        } else {
          for (const h of [IRON.bottom, H]) bar(out, [last[0], last[1] + h, last[2]], [x, g + h, z], IRON.bar, IRON.bar, 4, col);
          const m = r.p === 1 ? Math.max(1, Math.round(L / 0.16)) : 0;
          for (let j = 1; j < m; j++) {
            const t = j / m, px = last[0] + (x - last[0]) * t, pz = last[2] + (z - last[2]) * t, py = last[1] + (g - last[1]) * t;
            out.box(px, pz, py + IRON.bottom, py + H, 0.018, 0.018, dx, dz, col, 15);
          }
          if (r.p === 3) out.quad([last[0], last[1] + 0.1, last[2]], [x, g + 0.1, z], [x, g + H, z], [last[0], last[1] + H, last[2]], [col[0], col[1], col[2], STUFF.net]), out.quad([x, g + 0.1, z], [last[0], last[1] + 0.1, last[2]], [last[0], last[1] + H, last[2]], [x, g + H, z], [col[0], col[1], col[2], STUFF.net]);
        }
        o.posts.push(mx, mz, 0.5, H), o.posts.push(x, z, 0.5, H);
      }
      if (!blocks) bar(out, [x, g, z], [x, g + H + IRON.cap, z], IRON.upright, IRON.upright, 5, col);
      last = [x, g, z];
      line?.push(last);
    }
  }
}
