// How a shop's front is built: panes in frames over a low wall, the door with its leaves, rails and handles, wooden bars, the
// guides and the slats of a shutter, a mat. What lies behind the glass is drawn by `shopFront.ts`. Built near the player only;
// everything thin goes among the small parts (`low`), which are drawn close by. DOM-free.
import type { Walls } from './houses';
import { STUFF, paint, type Dice, type Paint, type Solids, type V3 } from './mesh';
import { bar } from './shapes';

/** how a front of glass is made */
export const PANE = { doors: 0, lattice: 1, shutter: 2, hall: 3, open: 4, /** a lattice's glass with wooden bars before it (`BARS`) */ barred: 5 } as const;

/**
 * m: how wide such a bar is, how far out of the glass it stands. From `far` m on it is no longer built (`surfaces.ts` takes it away) but drawn
 * by the pane's own shader (`shopFront.ts`), which knows how much of a pixel the bars cover: one bar a pixel flickers.
 */
export const BARS = { wide: 0.022, out: 0.03, far: 13 } as const;

/** a wall as one stands before it (`shops.ts` `Plane`) */
export interface Wall2 {
  p(u: number, y: number, o: number): V3;
  box(s: Solids, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, c: Paint, faces?: number): void;
}
export interface Front {
  /** from … to along the wall, the pavement's height and the lintel's (m over the building's zero) */
  u0: number;
  u1: number;
  y0: number;
  head: number;
  pane: number;
  /** the wall under the windows (m), the paint of its frames */
  base: number;
  frame: Paint;
  /** how far back in the wall the glass stands (m) */
  deep: number;
  seed: number;
  /** the room behind it, how strongly it is lit */
  room: number;
  light: number;
}
/** where one goes in: its middle and its width (m along the wall); 0 wide: nowhere */
export interface Door {
  u: number;
  w: number;
  /** the windows beside it, from … to (m along the wall), over which wall under them */
  panes?: [number, number][];
  base?: number;
}

const ALU = paint('#8f9496', STUFF.metal), DARK = paint('#1c1d1f', STUFF.paint), STEEL = paint('#a3a7a9', STUFF.metal), STEP = paint('#8f8c86', STUFF.concrete), RUBBER = ['#26282a', '#2b332c', '#4a1c1a', '#33302b'].map((c) => paint(c, STUFF.plaster));
/**
 * a box's faces that are seen (`Solids.box`; none has a back): front and sides; … and the top; … and from below too; the front alone. A rail between
 * two posts has no ends: front, top and underside; front and top; front and underside. (Frames are the most of what a tile's little things weigh.)
 */
const SIDES = 0b001011, TOP = 0b011011, ALL = 0b111011, FACE = 0b001000, LEVEL = 0b111000, SILL = 0b011000, LINTEL = 0b101000;

/** tells the room behind a front of glass, `w` × `h` m from (u0, y0) on, `o` out of the wall (`rooms/`); where one goes in */
export function frontRoom(walls: Walls, f: Wall2, u0: number, y0: number, o: number, w: number, h: number, seed: number, room: number, light: number, door?: Door) {
  const p = f.p(u0, y0, o), q = f.p(u0 + 1, y0, o);
  walls.fronts.push(p[0], p[1], p[2], q[0] - p[0], q[2] - p[2], w, h, seed, room, light, door ? door.u - u0 : 0, door?.w ?? 0);
}

/** a pair of leaves, one, or a wide opening */
function doorOf(q: Front, d: Dice): Door {
  const w = q.u1 - q.u0, wide = q.pane === PANE.open ? Math.max(1.5, w * d.range(0.42, 0.62)) : w > 3.6 && d.chance(q.pane === PANE.hall ? 0.45 : 0.75) ? d.range(1.6, 1.84) : d.range(0.86, 0.98);
  if (w < wide + 0.5) return { u: (q.u0 + q.u1) / 2, w: Math.min(wide, w - 0.12) };
  // (in the middle, or at one end with a strip of glass beside it)
  const at = q.pane === PANE.open ? 0.5 : d.pick([0.5, 0.5, 0.06, 0.94, 0.32, 0.68]), free = w - wide - 0.24;
  return { u: q.u0 + 0.12 + wide / 2 + free * at, w: wide };
}

/** a convex piece (x, z in cm) as the ground lies there, so many cm over it (`Layer.drape`) */
export type Drape = (P: number[], lift: number) => { pos: number[]; nor: number[]; index: number[] };
const MAT = 1.2;
/** a mat of rubber on the very triangles of the paving, so that this never comes through it nor lies under it; its edge goes down into the ground. False: there is no room for it */
function mat(low: Solids, drape: Drape, corners: V3[], c: Paint): boolean {
  const P = corners.flatMap((p) => [p[0] * 100, p[2] * 100]), { pos, nor, index } = drape(P, MAT), at = (i: number, up = 0): V3 => [pos[3 * i], pos[3 * i + 1] + up, pos[3 * i + 2]];
  // (none that the edge of the tile cuts off, none over the edge of a slab that stands a hand's breadth over the pavement)
  let area = 0;
  for (let q = 0; q < index.length; q += 3) { const [a, b, e] = [at(index[q]), at(index[q + 1]), at(index[q + 2])]; area += Math.abs((b[0] - a[0]) * (e[2] - a[2]) - (b[2] - a[2]) * (e[0] - a[0])) / 2; }
  if (area < 0.97 * Math.hypot(P[2] - P[0], P[3] - P[1]) * Math.hypot(P[4] - P[2], P[5] - P[3]) * 1e-4) return false;
  for (let i = 3; i < pos.length; i += 3) for (let j = 0; j < i; j += 3) if (Math.abs(pos[i + 1] - pos[j + 1]) > 0.01 && Math.hypot(pos[i] - pos[j], pos[i + 2] - pos[j + 2]) < 2e-3) return false;
  const o = low.count;
  for (let i = 0; i < pos.length / 3; i++) low.vertex(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2], nor[3 * i], nor[3 * i + 1], nor[3 * i + 2], c);
  for (let q = 0; q < index.length; q += 3) low.index.push3(o + index[q], o + index[q + 1], o + index[q + 2]);
  /** on which side of the piece a point lies (cm from its line) */
  const off = (i: number, k: number) => { const x = P[2 * k], z = P[2 * k + 1], dx = P[(2 * k + 2) % 8] - x, dz = P[(2 * k + 3) % 8] - z; return Math.abs(((pos[3 * i] * 100 - x) * dz - (pos[3 * i + 2] * 100 - z) * dx) / Math.hypot(dx, dz)); };
  for (let q = 0; q < index.length; q++) {
    const a = index[q], b = index[q % 3 === 2 ? q - 2 : q + 1];
    if ([0, 1, 2, 3].some((k) => off(a, k) < 0.05 && off(b, k) < 0.05)) low.quad(at(a, -0.02), at(b, -0.02), at(b), at(a), c);
  }
  return true;
}

/** the glass, the frames and the door of one front; `below(a, b)` builds the wall under a window, `ground(u, o)`: how high the street lies there. Returns where one goes in */
export function glaze(walls: Walls, solids: Solids, low: Solids, f: Wall2, q: Front, d: Dice, below: (a: number, b: number) => void, ground?: (u: number, o: number) => number, drape?: Drape): Door {
  const { u0, u1, y0, head, pane, frame, deep } = q, o = -deep, H = head - y0, w = u1 - u0;
  const face = (a: number, b: number, c: number, e: number, door: Door, open: boolean, bars?: readonly [number, number, boolean?]) => walls.pane(f.p(a, y0 + c, o), f.p(b, y0 + c, o), f.p(b, y0 + e, o), f.p(a, y0 + e, o), [a - u0, c, b - u0, e], w, H, q.seed, q.room, bars ? PANE.barred : pane, q.light, bars ? [bars[0] - u0, bars[1], bars[2] ? -1 : 0] : [door.u - u0, door.w, open ? 1 : 0]);
  const side = (a: number, s: number, c: number, e: number) => (s > 0 ? solids.quad(f.p(a, c, 0), f.p(a, c, o), f.p(a, e, o), f.p(a, e, 0), frame) : solids.quad(f.p(a, c, o), f.p(a, c, 0), f.p(a, e, 0), f.p(a, e, o), frame));
  const flat = (a: number, b: number, y: number, up: boolean, c: Paint) => (up ? solids.quad(f.p(a, y, 0), f.p(b, y, 0), f.p(b, y, o), f.p(a, y, o), c) : solids.quad(f.p(a, y, o), f.p(b, y, o), f.p(b, y, 0), f.p(a, y, 0), c));
  side(u0, 1, y0, head), side(u1, -1, y0, head), flat(u0, u1, head, false, frame);
  const guide = (a: number) => f.box(low, a - 0.022, a + 0.022, y0, head, -0.075, -0.012, ALU, SIDES);

  if (pane === PANE.shutter) {
    // ---- down: the slats between their guides, a post between two of them where it is wide, the bar at its foot with the lock
    flat(u0, u1, y0 + 0.02, true, frame), below(u0, u1);
    const n = w > 3.4 ? 2 : 1;
    face(u0, u1, 0, H, { u: 0, w: 0 }, false), guide(u0 + 0.022), guide(u1 - 0.022);
    if (n > 1) f.box(low, u0 + w / 2 - 0.045, u0 + w / 2 + 0.045, y0, head, o - 0.02, o + 0.05, ALU, SIDES);
    f.box(low, u0 + 0.045, u1 - 0.045, y0 + 0.012, y0 + 0.075, o - 0.01, o + 0.026, ALU, TOP);
    for (let k = 0; k < n; k++) f.box(low, u0 + ((k + 0.5) * w) / n - 0.07, u0 + ((k + 0.5) * w) / n + 0.07, y0 + 0.095, y0 + 0.155, o, o + 0.014, STEEL, TOP);
    return { u: (u0 + u1) / 2, w: 0 };
  }

  const door = doorOf(q, d), a = door.u - door.w / 2, b = door.u + door.w / 2, base = Math.min(q.base, H - 1.4), slim = pane === PANE.hall, t = slim ? 0.014 : 0.048, out = slim ? 0.012 : 0.045, top = Math.min(H - 0.16, slim ? 2.35 : 2.12);
  const open = pane === PANE.open, inn = o - 0.012, wood = frame[3] === STUFF.wood, bars: Paint = [frame[0], frame[1], frame[2], STUFF.bars];
  frontRoom(walls, f, u0, y0, o, w, H, q.seed, q.room, q.light, door);
  /** a frame's bar: along × up, `k` how far it stands before the glass */
  const beam = (p: number, r: number, c: number, e: number, k = out, paint_ = frame, faces = TOP) => f.box(low, p, r, y0 + c, y0 + e, inn, o + k, paint_, faces);
  // ---- windows on either side of the door
  for (const [p, r] of [[u0, a], [b, u1]]) {
    if (r - p < 0.02) continue;
    below(p, r), flat(p, r, y0 + base, true, frame);
    const pitch = open ? 1.1 : slim ? 2.1 : wood ? 0.92 : 1.25, n = Math.max(1, Math.round((r - p) / pitch)), g = (r - p) / n, s = g / Math.max(2, Math.round(g / 0.125));
    // (wooden bars before some of the panes; what is alike side by side is one face)
    const has = pane === PANE.lattice && wood && d.chance(0.62), barred = Array.from({ length: n }, () => has && d.chance(0.72));
    for (let k = 0, m = 0; k < n; k = m) {
      while (m < n && barred[m] === barred[k]) m++;
      face(p + k * g, p + m * g, base, H, door, false, barred[k] ? [p, s] : undefined);
    }
    beam(p, r, base, base + t * 1.2, out, frame, SILL), beam(p, r, H - t, H, out, frame, LINTEL);
    for (let k = 0; k <= n; k++) {
      const m = Math.min(r - t / 2, Math.max(p + t / 2, p + k * g));
      // (one that stands at the wall is seen from the other side only)
      beam(m - t / 2, m + t / 2, base, H, out, frame, !k && p === u0 ? SIDES & ~2 : k === n && r === u1 ? SIDES & ~1 : SIDES);
    }
    if (!slim && !open && r - p > 0.5) beam(p, r, top, top + t, out, frame, LEVEL);
    for (let k = 0; k < n; k++) if (barred[k]) for (let m = p + k * g + s; m < p + (k + 1) * g - s / 2; m += s) f.box(low, m - BARS.wide / 2, m + BARS.wide / 2, y0 + base + t, y0 + top, o + 0.012, o + 0.012 + BARS.out, bars, SIDES);
  }
  // the low wall's ends beside the door
  if (a > u0 + 0.02) side(a, -1, y0, y0 + base);
  if (b < u1 - 0.02) side(b, 1, y0, y0 + base);
  // (worn stone, no bright metal: from across the street it is thinner than a line of the picture, and what shines there stands as a row of dashes)
  flat(a, b, y0 + 0.004, true, STEP);
  // ---- the way in
  const leaves = door.w > 1.3 ? 2 : 1, lw = door.w / leaves;
  face(a, b, 0, H, door, open, !open && wood ? [a, lw / 6, true] : undefined);
  if (open) {
    // (nothing but the track of the doors, which stand open behind the panes beside it)
    beam(a, b, H - 0.1, H, 0.02, frame, LEVEL), guide(u0 + 0.022), guide(u1 - 0.022);
  } else {
    const s = slim ? 0 : wood ? 0.075 : 0.052;
    beam(a, b, top, top + (slim ? 0.05 : 0.07), out + 0.01, frame, LEVEL), beam(a, b, H - t, H, out, frame, LINTEL);
    for (let k = 0; k < leaves; k++) {
      const l = a + k * lw, r = l + lw, z = 0.03 - (k & 1) * 0.012;
      if (s) beam(l, l + s, 0, top, z, frame, SIDES), beam(r - s, r, 0, top, z, frame, SIDES);
      // (down to the sill: a gap under it is a row of bright beads from across the street)
      beam(l, r, 0, slim ? 0.1 : wood ? 0.34 : 0.13, z, slim ? STEEL : frame, SILL), beam(l, r, top - (slim ? 0.07 : 0.06), top, z, slim ? STEEL : frame, LEVEL);
      if (wood) for (let m = 1, n = 6; m < n; m++) f.box(low, l + (m * lw) / n - 0.01, l + (m * lw) / n + 0.01, y0 + 0.34, y0 + top - 0.06, o + 0.006, o + 0.026, bars, SIDES);
      // a handle: a long bar on a glass door, a short one on a framed one; a sliding leaf of wood has a dark pull
      const h = leaves === 2 ? (k ? l + s + 0.05 : r - s - 0.05) : r - s - 0.06;
      if (wood) f.box(low, h - 0.016, h + 0.016, y0 + 0.9, y0 + 1.05, o + z, o + z + 0.004, DARK, FACE);
      else {
        const c0 = slim ? 0.75 : 0.88, c1 = slim ? 1.65 : 1.24;
        bar(low, f.p(h, y0 + c0, o + 0.075), f.p(h, y0 + c1, o + 0.075), 0.0125, 0.0125, 6, STEEL);
        for (const y of [c0 + 0.06, c1 - 0.06]) bar(low, f.p(h, y0 + y, o + 0.005), f.p(h, y0 + y, o + 0.075), 0.009, 0.009, 3, STEEL);
      }
    }
    // the drive of an automatic door over it, with its eye
    if (pane === PANE.doors || (slim && leaves === 2)) {
      f.box(low, a - 0.05, b + 0.05, y0 + top + 0.05, y0 + top + 0.2, o, o + 0.12, frame, ALL);
      f.box(low, door.u - 0.11, door.u + 0.11, y0 + top + 0.09, y0 + top + 0.15, o + 0.12, o + 0.15, DARK, ALL);
    }
    guide(u0 + 0.022), guide(u1 - 0.022);
  }
  // ---- a step or two up to it where the ground lies lower, a mat before it, on the ground as that runs
  const under = (u: number, k: number) => ground?.(u, k) ?? y0 - 0.02, drop = y0 - Math.min(under(a, 0.3), under(b, 0.3)), steps = open || drop < 0.07 ? 0 : drop < 0.24 ? 1 : 2;
  for (let k = 0; k < steps; k++) f.box(solids, a - 0.1 - 0.12 * (steps - 1 - k), b + 0.1 + 0.12 * (steps - 1 - k), y0 - drop - 0.1, y0 - 0.004 - (drop * (steps - 1 - k)) / steps, o, 0.32 * (steps - k), STEP, TOP);
  if (d.chance(0.72)) {
    const m = Math.min(0.9, door.w / 2), k0 = 0.32 * steps + 0.05, c = d.pick(RUBBER);
    // (none where it would hang over a kerb)
    let bent = 0;
    for (let j = 1; j < 3; j++) for (const u of [door.u - m, door.u, door.u + m]) bent = Math.max(bent, Math.abs(under(u, k0 + 0.3 * j) - under(u, k0 + 0.3 * j - 0.3)));
    if (drape && bent < 0.05) for (const deep of [0.6, 0.4]) if (mat(low, drape, [f.p(door.u - m, 0, k0), f.p(door.u - m, 0, k0 + deep), f.p(door.u + m, 0, k0 + deep), f.p(door.u + m, 0, k0)], c)) break;
  }
  return { ...door, base, panes: ([[u0, a], [b, u1]] as [number, number][]).filter(([p, r]) => r - p > 0.3) };
}
