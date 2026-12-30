// A tunnel from before it and from inside: the portals at its mouths, its lined walls and its ceiling, which know how far
// the daylight gets in, the rows of lights under the ceiling with the light they give (they are among the town's lamps,
// `lamps.ts`), and what closes a street at a way under the ground that is not built (DOM-free: the city's workers).
// Where all of it goes: `tools/city/tunnels.ts`; how the lining looks: `surfaces.ts`.
import { stripes } from './bridges';
import { addGyoenTunnel } from './gyoenTunnel';
import type { Hall } from './covers';
import { PART, PROP, SIGN, TILE, type Part } from './format';
import { STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import type { Rim } from './rims';
import { LAMP, addThing, type StreetOut } from './street';

/** the clear height of a tunnel; what is left of the earth over its roof (m) */
export const CLEAR = 4.9, COVER = 0.15;
/** where a tunnel's ceiling is over a place of its road (m over the sea) */
export type Roof = (x: number, z: number, y: number) => number;
export const roofUnder = (land: (x: number, z: number) => number | null): Roof => (x, z, y) => {
  const g = land(x, z);
  return Math.min(y + CLEAR, g !== null && g > y + 2 ? g - COVER : Infinity);
};

/** a portal (PART.portal) in metres: the middle of its line, on the lowest of its roads; the way in; how deep it is; its openings to the right of that middle, and how much higher than that their roads lie */
export interface Front { x: number; y: number; z: number; dx: number; dz: number; deep: number; open: { from: number; to: number; up: number }[] }
export const frontsOf = (parts: readonly Part[]): Front[] => parts.filter((q) => q.t === PART.portal).map(({ p, pts }) => {
  const a = (p[0] / 128) * Math.PI, open: Front['open'] = [];
  for (let i = 2; i + 2 < p.length; i += 3) open.push({ from: p[i] / 10, to: p[i + 1] / 10, up: p[i + 2] / 100 });
  return { x: pts[0] / 100, y: pts[2] / 100, z: pts[1] / 100, dx: Math.sin(a), dz: Math.cos(a), deep: p[1] / 10, open };
});

/** half of the light outside is left so far behind a mouth (m) */
const HALFWAY = 6;
/** how much of the light outside gets to a place in a tunnel (0 … 1), from all its mouths */
export const daylightOf = (fronts: readonly Front[]) => (x: number, z: number): number => {
  let best = 0;
  for (const { x: X, z: Z, dx, dz, open } of fronts) {
    const px = x - X, pz = z - Z, along = px * dx + pz * dz, in_ = Math.max(0, along), u = pz * dx - px * dz, side = Math.max(0, open[0].from - u, u - open[open.length - 1].to);
    // (a place before a mouth lies in the tunnel that ends across from it: that one has a mouth of its own)
    if (along < -3) continue;
    best = Math.max(best, 1 / (1 + (in_ * in_ + side * side) / (HALFWAY * HALFWAY)));
  }
  return best;
};

/** does a part of a tile belong to it? (some are told to those beside it too) */
const mine = (x: number, z: number) => x >= 0 && z >= 0 && x < TILE && z < TILE;
/** the way the tunnels run at a place (a unit step): along the lights nearest to it */
export function waysOf(parts: readonly Part[]): (x: number, z: number) => { dx: number; dz: number } | null {
  const all = parts.filter((q) => q.t === PART.lamp && q.p[1]).map(({ p, pts }) => ({ x: pts[0] / 100, z: pts[1] / 100, dx: Math.sin((p[0] / 128) * Math.PI), dz: Math.cos((p[0] / 128) * Math.PI) }));
  return (x, z) => {
    let best = null, far = Infinity;
    for (const l of all) {
      const d = Math.hypot(l.x - x, l.z - z);
      if (d < far) (far = d), (best = l);
    }
    return best;
  };
}

/** heights over the road are told to the lining in so many metres, from `LOW` on */
export const HIGH = 8, LOW = -0.5;
/** what a point of the lining says instead of a colour: how much daylight it gets, how high over the road it is, ceiling or wall (`Solids` keeps roots) */
export const lining = (light: number, up: number, ceiling: boolean): Paint => [light * light, Math.min(1, Math.max(0, (up - LOW) / HIGH)) ** 2, ceiling ? 1 : 0, STUFF.lining];

/** the longest piece of a wall that is drawn as one: the daylight on it is told at its ends (m) */
const PIECE = 4;
/** a tunnel's wall along the edges `from` … `to` of its floor's rim, from a little under the road to the ceiling */
export function lined(out: Solids, r: Rim, from: number, to: number, roof: Roof, light: (x: number, z: number) => number) {
  const n = r.x.length;
  for (let e = from; e <= to; e++) {
    const i = e % n, j = (i + 1) % n, dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], L = Math.hypot(dx, dz);
    if (L < 0.01) continue;
    const k = Math.max(1, Math.ceil(L / PIECE)), at = (t: number) => {
      const x = r.x[i] + dx * t, z = r.z[i] + dz * t, y = r.y[i] + (r.y[j] - r.y[i]) * t, top = roof(x, z, y), l = light(x, z);
      // (the road is on the left)
      return [out.vertex(x, top, z, dz / L, 0, -dx / L, lining(l, top - y, false)), out.vertex(x, y - 0.2, z, dz / L, 0, -dx / L, lining(l, -0.2, false))];
    };
    let a = at(0);
    for (let q = 1; q <= k; q++) {
      const b = at(q / k);
      out.index.push3(a[0], b[0], b[1]), out.index.push3(a[0], b[1], a[1]);
      a = b;
    }
  }
}

const FACE = paint('#b2aea3', STUFF.concrete), SLAB = paint('#96938a', STUFF.concrete);
/** the breadth of a portal's outer pillars, how far its face stands before the walls, how high it goes up over the ceiling (m) */
const PIER = 0.6, PROUD = 0.35, HEAD = 0.95;
/** … what goes on behind an outer pillar, along the opening's edge: how thick, how far in (m) */
const BACK = 0.3, REACH = 3.4;

/** Draws the portals whose middle lies in this tile. */
export function addPortals(o: { corner?: readonly [number, number]; solids: Solids; low: Solids; stops: number[] }, fronts: readonly Front[], roof: Roof, far = false) {
  for (const front of fronts) {
    const { x, y, z, dx, dz, deep, open } = front;
    if (!mine(x, z) || addGyoenTunnel(o, front, far)) continue;
    const at = (u: number, v: number): [number, number] => [x - dz * u + dx * v, z + dx * u + dz * v];
    // (`box` runs to the right along the front; its left side looks into the tunnel, its right one out of it)
    const box = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, c: Paint, faces: number) => o.solids.box(...at((u0 + u1) / 2, (v0 + v1) / 2), y0, y1, u1 - u0, v1 - v0, -dz, dx, c, faces);
    const stand = (u0: number, u1: number, v1: number, y0: number, y1: number) => {
      box(u0, u1, -PROUD - 0.05, v1, y0, y1, FACE, 0b011111);
      if (far) return;
      const c = [at(u0, -PROUD), at(u1, -PROUD), at(u1, v1), at(u0, v1)];
      c.forEach(([a, b], i) => o.stops.push(a, b, ...c[(i + 1) % 4], y0, y0 + 4));
    };
    const roads = open.map(({ up }) => y + up), lid = open.map(({ from, to }, i) => (deep > 0 ? roads[i] + CLEAR : Math.min(...[0.15, 0.5, 0.85].map((t) => roof(...at(from + (to - from) * t, 0.8), roads[i]))))), n = open.length;
    open.forEach(({ from, to }, i) => {
      box(from - 0.02, to + 0.02, -PROUD, 0.15, lid[i] - 0.12, lid[i] + HEAD, FACE, 0b111100);
      if (deep > 0) box(from - (i ? (from - open[i - 1].to) / 2 : PIER), to + (i + 1 < n ? (open[i + 1].from - to) / 2 : PIER), 0.15, deep + 0.9, lid[i], lid[i] + 0.4, SLAB, 0b010000);
    });
    stand(open[0].from - PIER, open[0].from, 0.15, roads[0] - 0.5, lid[0] + HEAD + 0.05), stand(open[n - 1].to, open[n - 1].to + PIER, 0.15, roads[n - 1] - 0.5, lid[n - 1] + HEAD + 0.05);
    // (behind them the tunnel's own walls begin where its floor does, up to a step further in: without this one looks past them into the sky)
    if (!far) for (const [i, u0, u1] of [[0, open[0].from - BACK, open[0].from], [n - 1, open[n - 1].to, open[n - 1].to + BACK]]) box(u0, u1, 0.15, Math.max(REACH, deep), roads[i] - 0.5, lid[i] + 0.1, FACE, 0b001111);
    for (let i = 0; i + 1 < n; i++) {
      // the pillar between two openings, with the black and yellow board that says one goes past it
      const m = (open[i].to + open[i + 1].from) / 2, w = Math.max(0.25, (open[i + 1].from - open[i].to) / 2), foot = Math.max(roads[i], roads[i + 1]);
      stand(m - w, m + w, Math.max(0.6, deep), Math.min(roads[i], roads[i + 1]) - 0.5, Math.max(lid[i], lid[i + 1]) + HEAD + 0.05);
      if (!far) stripes(o.low, ...at(m, 0), foot + 0.5, -dx, -dz, Math.min(0.45, w - 0.04), 1.2, PROUD + 0.06);
    }
  }
}

/** For the light it gives a tunnel's lamp hangs so far over the ceiling (m): as even as from the rows on both sides; and nothing over the ceiling gets any of it (`lampFieldNode.ts`) */
export const RISE = 2.1;
/** … the tone that says so, between a warm one and a cool one, and how strong it is beside a mountain road's lamp */
export const INDOORS = 0.5;
const POWER = 0.42;
/** the fittings: how far from the walls, how long, wide and deep (m) */
const FITTING = { off: 0.55, l: 1.25, w: 0.3, d: 0.11 };
const TUBE = paint('#fff4e2', STUFF.tube), CASE = paint('#8b8f8e', STUFF.metal);

/** a light's place between a tunnel's walls: how far they are to its left and right (m), and which of them have a row of fittings of its own (1 left, 2 right: the others belong to another way's row in the same hall) */
const wallsOf = (p: readonly number[]) => ({ left: p[2] / 10, right: (p[3] ?? p[2]) / 10, walls: p[4] ?? 3 });

/** The rows of lights along both sides of a tunnel, just under its ceiling, and the lamps for them; which of the street's lamps those are, and between which walls each hangs. `road`: the road's height at a place near `y`. */
export function addLights(street: StreetOut, parts: readonly Part[], roof: Roof, road: Roof): Map<number, Hall> {
  const halls = new Map<number, Hall>(), out = street.tall, { off, l, w, d } = FITTING;
  for (const { t, p, pts } of parts) {
    if (t !== PART.lamp || !p[1] || !mine(pts[0] / 100, pts[1] / 100)) continue;
    const a = (p[0] / 128) * Math.PI, dx = Math.sin(a), dz = Math.cos(a), { left, right, walls } = wallsOf(p), x = pts[0] / 100, z = pts[1] / 100, y = pts[2] / 100, top = roof(x, z, y) + RISE;
    for (const u of [...(walls & 1 ? [off - left] : []), ...(walls & 2 ? [right - off] : [])]) for (const v of [-3, 3]) {
      const at = (r: number, f: number): [number, number, number] => {
        const X = x - dz * (u + r) + dx * (v + f), Z = z + dx * (u + r) + dz * (v + f);
        return [X, Z, roof(X, Z, road(X, Z, y)) - 0.02];
      };
      const c = [at(-w / 2, -l / 2), at(-w / 2, l / 2), at(w / 2, l / 2), at(w / 2, -l / 2)], under = Math.min(...c.map((q) => q[2])) - d, corner = (i: number, h: number): V3 => [c[i][0], h, c[i][1]];
      // (the pane it shines through; its case; seen from below the corners run that way round)
      out.quad(corner(0, under), corner(1, under), corner(2, under), corner(3, under), TUBE);
      for (let i = 0; i < 4; i++) out.quad(corner((i + 1) % 4, under), corner(i, under), corner(i, under + d + 0.05), corner((i + 1) % 4, under + d + 0.05), i % 2 ? TUBE : CASE);
    }
    halls.set(street.lamps.length / LAMP, { dx, dz, left, right });
    street.lamps.push(x, top, z, INDOORS, POWER, top - y);
  }
  return halls;
}

const SHUTTER = paint('#8f9896', STUFF.siding), FRAME = paint('#a09c92', STUFF.concrete), STEEL = paint('#a3a8aa', STUFF.metal);
/** The streets that end at a way under the ground nobody can drive (PART.closed): a frame with its shutter down before the wall they run up to, or a row of barriers where all is level; the sign that says so. `put`: how high the posts since the last call stand. */
export function addClosed(o: { solids: Solids; low: Solids; stops: number[] }, street: StreetOut, parts: readonly Part[], put: (y: number) => void) {
  for (const { t, p, pts } of parts) {
    if (t !== PART.closed) continue;
    const a = (p[0] / 128) * Math.PI, s = Math.sin(a), c = Math.cos(a), half = p[1] / 10, high = p[2] / 10, x = pts[0] / 100, z = pts[1] / 100, y = pts[2] / 100;
    // (u to the left of whoever comes up to it, f towards them)
    const at = (u: number, f: number): [number, number] => [x + c * u + s * f, z - s * u + c * f], stop = (u0: number, u1: number, f0: number, f1: number, y1: number) => o.stops.push(...at(u0, f0), ...at(u1, f1), y - 0.4, y1);
    if (high > 0) {
      const H = Math.max(2.6, Math.min(4.6, high - 0.35)), corner = (u: number, h: number): V3 => [at(u, 0)[0], y + h, at(u, 0)[1]];
      for (const k of [-1, 1]) o.solids.box(...at(k * (half + 0.3), -0.8), y - 0.5, y + H + 0.75, 0.6, 2.5, c, -s, FRAME);
      o.solids.box(...at(0, -0.8), y + H, y + H + 0.7, 2 * half, 2.4, c, -s, FRAME, 0b111100);
      o.solids.quad(corner(-half, -0.2), corner(half, -0.2), corner(half, H), corner(-half, H), SHUTTER);
      // (the rails it runs in, its lower edge)
      for (const k of [-1, 1]) o.low.box(...at(k * (half - 0.05), 0.04), y - 0.1, y + H, 0.1, 0.09, c, -s, STEEL, 0b001111);
      o.low.box(...at(0, 0.05), y, y + 0.12, 2 * half - 0.2, 0.07, c, -s, STEEL, 0b011111);
      stop(-half - 0.6, half + 0.6, 0.02, 0.02, y + H);
      for (const k of [-1, 1]) stop(k * half, k * half, 0, 0.45, y + H), stop(k * (half + 0.6), k * half, 0.45, 0.45, y + H);
    } else {
      const n = Math.max(2, Math.round((2 * half + 0.4) / 1.9)), step = (2 * half) / n, w = step / 2 - 0.12;
      for (let i = 0; i < n; i++) {
        const u = -half + (i + 0.5) * step;
        for (const f of [1, -1]) stripes(o.low, ...at(u, 0), y + 0.62, s * f, c * f, w, 0.26, 0.03);
        for (const e of [-1, 1]) for (const f of [-1, 1]) {
          // (legs that lean against each other)
          const [bx, bz] = at(u + e * (w - 0.08), 0.32 * f), [tx, tz] = at(u + e * (w - 0.08), 0.02 * f);
          o.low.quad([bx - c * 0.025, y, bz + s * 0.025], [bx + c * 0.025, y, bz - s * 0.025], [tx + c * 0.025, y + 0.95, tz - s * 0.025], [tx - c * 0.025, y + 0.95, tz + s * 0.025], STEEL);
          o.low.quad([bx + c * 0.025, y, bz - s * 0.025], [bx - c * 0.025, y, bz + s * 0.025], [tx - c * 0.025, y + 0.95, tz + s * 0.025], [tx + c * 0.025, y + 0.95, tz - s * 0.025], STEEL);
        }
      }
      stop(-half - 0.2, half + 0.2, 0, 0, y + 1.3);
    }
    for (const k of half > 3.4 ? [-1, 1] : [1]) {
      const [X, Z] = at(k * (half - 0.45), high > 0 ? 0.75 : 0.6);
      addThing(street, { t: PROP.sign, x: X, y, z: Z, a, p: SIGN.noVehicles }, 0, 0), put(y);
    }
  }
}

/** Where a tunnel's ceiling keeps the rain off: per light the piece of road round it, four corners x, z in turn, then the ceiling's height (m from the tile's corner). */
export function roofsOf(parts: readonly Part[], roof: Roof): number[] {
  const out: number[] = [];
  for (const { t, p, pts } of parts) {
    if (t !== PART.lamp || !p[1] || !mine(pts[0] / 100, pts[1] / 100)) continue;
    const a = (p[0] / 128) * Math.PI, dx = Math.sin(a), dz = Math.cos(a), { left, right } = wallsOf(p), a0 = -left - 0.8, a1 = right + 0.8, x = pts[0] / 100, z = pts[1] / 100, l = 6.6;
    for (const [u, v] of [[a0, -l], [a1, -l], [a1, l], [a0, l]]) out.push(x - dz * u + dx * v, z + dx * u + dz * v);
    out.push(roof(x, z, pts[2] / 100));
  }
  return out;
}
