// Flights and intermediate landings. On the north and south sides
// the covered moving stair rises alongside the open flights.
import { FINISH as F, above, fence, level, rail, type Panel } from './lDeckParts';
import { meets, type Steps } from './lDeckPlan';
import type { Solids, V3 } from './mesh';

function flight(s: Solids, stair: Steps, near: boolean, index: number, lo: number, hi: number) {
  const f = stair.line, p = f.p;
  const [start, foot] = stair.flights[index - 1], [end, head, count] = stair.flights[index];
  const enclosed = end <= stair.solid;
  const bottom = (h: number) => enclosed ? 37.38 : h - .37;
  const front = (t: number, l: number, h: number, finish = F.slab) => {
    s.quad(p(t, lo, l), p(t, hi, l), p(t, hi, h), p(t, lo, h), finish);
  };
  if (index === 1) front(start, bottom(foot), foot);
  if (end === stair.solid) {
    s.quad(p(end, hi, bottom(head)), p(end, lo, bottom(head)), p(end, lo, head - .37), p(end, hi, head - .37), F.base);
  }
  if (!enclosed) s.quad(p(start, lo, bottom(foot)), p(end, lo, bottom(head)),
    p(end, hi, bottom(head)), p(start, hi, bottom(foot)), F.base);
  const n = near && count ? count : 1;
  for (let i = 0; i < n; i++) {
    const u = start + i * (end - start) / n, v = start + (i + 1) * (end - start) / n;
    const low = foot + i * (head - foot) / n, top = foot + (i + 1) * (head - foot) / n;
    const lip = near ? top : low;
    // Split both faces at the anti-slip nosing. A flush strip can be
    // seen from below and above without overlapping the paving.
    const edge = count && near ? u + .052 : u;
    if (count && near) {
      front(u, low, top - .024);
      front(u, top - .024, top, F.dark);
      s.quad(p(u, hi, top), p(edge, hi, top), p(edge, lo, top), p(u, lo, top), F.dark);
    }
    s.quad(p(edge, hi, lip), p(v, hi, top), p(v, lo, top), p(edge, lo, lip), F.stone);
    s.quad(p(v, lo, bottom(top)), p(u, lo, bottom(low)), p(u, lo, lip), p(v, lo, top), F.slab);
    s.quad(p(u, hi, bottom(low)), p(v, hi, bottom(top)), p(v, hi, top), p(u, hi, lip), F.slab);
  }
  for (const v of [lo + .056, hi - .056]) fence(s, p(start, v, foot), p(end, v, head), near, true);
}

// The posts meet the sloped carriage and both level ends. Extending all
// of them by the same length leaves tips hanging below the landing.
function movingY(stair: Steps, u: number) {
  const low = stair.flights[0][1] + .05, { start, end } = stair.covered!;
  return low + (stair.top - low) * Math.max(0, Math.min(1, (u - start) / (end - start)));
}

// Side-by-side escalator. The two high parts of the cover are measured
// separately; they are not a roof over the crossing. The arched cap is
// drawn in strips, with a lining under it visible from street level.
function canopy(s: Solids, stair: Steps, near: boolean) {
  const f = stair.line, { p, dx, dz } = f;
  const cover = stair.covered!;
  const lowY = stair.flights[0][1] + cover.low, highY = stair.top + cover.high;
  const bands = [[cover.foot, lowY], [cover.roofStart, lowY], [cover.roofEnd, highY], [cover.roofLip, highY]];
  const ribs = near ? 6 : 3;
  for (let i = 1; i < bands.length; i++) {
    const [a, low] = bands[i - 1], [b, high] = bands[i], n = Math.ceil((b - a) / 2.4);
    const at = (u: number, j: number, up: number) => {
      const phi = (2 * j / ribs - 1) * .92;
      return p(u, 1.05 + Math.sin(phi) * 1.09,
        low + (u - a) / (b - a) * (high - low) + up + .88 * (Math.cos(phi) - .625));
    };
    for (let j = 0; j < ribs; j++) {
      const panel = (u: number, v: number, h: number): Panel => [at(u, j, h), at(v, j, h), at(v, j + 1, h), at(u, j + 1, h)];
      level(s, panel(a, b, 0), .049, F.shell, F.steel, F.glass, 51);
      if (near) for (let k = 0; k < n; k++) {
        const u = a + (b - a) * k / n;
        level(s, panel(u, u + .064, .043), .14, F.steel, F.steel, F.post, 51);
      }
    }
    for (const v of [.17, 1.93]) {
      rail(s, p(a, v, low), p(b, v, high), -.138, .05, .116, F.steel);
      if (!near) continue;
      for (let k = 0; k < n || (i === bands.length - 1 && k === n); k++) {
        const u = a + (b - a) * k / n;
        const y = low + (high - low) * k / n;
        const [x, , z] = p(u, v, y);
        s.box(x, z, movingY(stair, u) - .041, y - .1, .109, .113, dx, dz, F.post);
      }
    }
  }
}

function moving(s: Solids, stair: Steps, near: boolean) {
  const p = stair.line.p;
  const part = (u: number, v: number, a: number, b: number) => {
    const across = (w: number): [V3, V3] => [p(u, w, a), p(v, w, b)];
    const l = across(.06), r = across(1.98);
    level(s, [l[0], l[1], r[1], r[0]], .52, F.steel, F.post, F.dark);
    for (const w of [.3, 1.74]) {
      const edge = across(w);
      rail(s, ...edge, 0, .82, .104, F.glass);
      rail(s, ...edge, .82, .907, .128, F.rubber);
    }
  };
  const { foot, start, end } = stair.covered!;
  const low = movingY(stair, foot), high = movingY(stair, stair.solid);
  // Box in the low part of the escalator, alongside the open flight.
  for (const [u, v, a, b] of [[foot, start, low, low], [start, stair.solid, low, high]]) {
    s.quad(p(u, 2, 37.62), p(v, 2, 37.62), p(v, 2, b), p(u, 2, a), F.slab);
  }
  s.quad(p(stair.solid, 2, 37.62), p(stair.solid, 0, 37.62),
    p(stair.solid, 0, high - .52), p(stair.solid, 2, high - .52), F.base);
  part(foot, start, low, low);
  part(start, end, low, stair.top);
  part(end, stair.flights[stair.flights.length - 1][0], stair.top, stair.top);
  if (near) for (let i = 0; i < 39; i++) {
    const t = i / 39, h = low + (stair.top - low) * t;
    const x = start + (end - start) * t;
    rail(s, p(x, .36, h), p(x, 1.68, h), -.01, .057, .068, F.joint);
  }
  canopy(s, stair, near);
}

export function addSteps(s: Solids, stair: Steps, near: boolean) {
  const { half: w, line: { p }, flights, top } = stair;
  const lo = -w, hi = stair.covered ? 0 : w;
  for (let i = 1; i < flights.length; i++) flight(s, stair, near, i, lo, hi);
  if (stair.covered) moving(s, stair, near);
  const last = flights[flights.length - 1][0], arrival = (v: number) => p(stair.arrival ?? meets(stair, v).u, v, top);
  const a = p(last, lo, top), b = arrival(lo), c = arrival(w), d = p(last, w, top);
  level(s, [a, b, c, d], .37, F.stone, F.slab, F.base, 60);
  for (const v of [lo, w]) {
    const end = arrival(v), start = p(last, v, top);
    fence(s, start, end, near);
    const p1 = above(start, -.37), p2 = above(end, -.37);
    rail(s, p1, p2, -.09, .09, .097, F.edge);
  }
}
