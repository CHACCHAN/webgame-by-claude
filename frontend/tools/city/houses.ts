// Step 6: the buildings as they go into the pack: outlines cleaned, turned one way round and kept off the carriageway,
// heights above the ground as we have it, and for every wall what it looks at (the gap to the next building, the
// street in front), which decides between shopfront, windows, a blank side wall and nothing at all. Surveyed roofs
// (LOD2) come along as their pieces.
//   CITY_WORK=… npx tsx tools/city/houses.ts → houses.ndjson, towns.json, skyline.json
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GAP, STREET, USE, type Building, type Wall } from '../../src/game/city/format';
import { AREA, TILE } from './area';
import { Sides } from './land';
import { RANK, type Edge, type Rail } from './network';
import type { RawBuilding, Ring } from './plateau';
import { area, simplify } from './raster';
import { SPAN, Strips, lay, readSpans } from './spans';
import { zone } from './tiles';

const work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL, TX = (AREA.x1 - AREA.x0) / TILE;
const surface = readFileSync(path.join(work, 'surface.bin')), built = readFileSync(path.join(work, 'built.bin')), deck = new Uint16Array(new Uint8Array(readFileSync(path.join(work, 'deck.bin'))).buffer);
const height = new Int16Array(new Uint8Array(readFileSync(path.join(work, 'height.bin'))).buffer), gx = (AREA.x1 - AREA.x0) / 2 + 1;
const at = (x: number, z: number) => {
  const i = Math.floor((x - AREA.x0) / CELL), j = Math.floor((z - AREA.z0) / CELL);
  return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
};
const lattice = (x: number, z: number) => {
  const u = Math.min(gx - 1.001, Math.max(0, (x - AREA.x0) / 2)), v = Math.min((AREA.z1 - AREA.z0) / 2 - 0.001, Math.max(0, (z - AREA.z0) / 2)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * gx + i;
  return ((height[k] * (1 - a) + height[k + 1] * a) * (1 - b) + (height[k + gx] * (1 - a) + height[k + gx + 1] * a) * b) / 100;
};
/** the ground just inside a corner; beside a wall the lattice is a slope: there the land on this side of it */
const sides = new Sides((x, z) => surface[at(x, z)] ?? 3, null);
const groundAt = (x: number, z: number, cx: number, cz: number) => {
  const l = Math.hypot(cx - x, cz - z) || 1, px = x + ((cx - x) / l) * Math.min(0.8, l), pz = z + ((cz - z) / l) * Math.min(0.8, l);
  const i = Math.min(gx - 2, Math.max(0, Math.floor((px - AREA.x0) / 2))), j = Math.min((AREA.z1 - AREA.z0) / 2 - 1, Math.max(0, Math.floor((pz - AREA.z0) / 2))), k = j * gx + i, four = [height[k], height[k + 1], height[k + gx], height[k + gx + 1]];
  return Math.max(...four) - Math.min(...four) > 60 ? sides.land(px, pz) : lattice(x, z);
};
const ROAD = 0, VOID = 10, road = (x: number, z: number) => {
  const k = at(x, z);
  return k >= 0 && (surface[k] === ROAD || surface[k] === VOID || surface[k] === 2);
};
/** the streets' bridges and the expressway; the carriageways of the streets on the ground */
const { decks, streets } = (() => {
  const { edges } = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[] }, { rails, y, half, ramps } = JSON.parse(readFileSync(path.join(work, 'profiles.json'), 'utf8')) as { rails: Rail[]; y: number[][]; half: [number, number][]; ramps: number[] };
  const low = new Set(ramps), wide = (e: Edge, dm: number) => y[e.id].map(() => Math.min(dm, Math.max(1, e.fwd + e.back) * 17.5 + 10));
  return {
    decks: new Strips(readSpans(work, edges, rails).filter((s) => s.t === SPAN.deck || s.t === SPAN.viaduct), 0),
    streets: new Strips(edges.filter((e) => !e.level && RANK[e.cls] >= RANK.street && !low.has(e.id)).map((e) => lay({ t: SPAN.deck, edge: e.id, level: RANK[e.cls], a: e.a, b: e.b, y: y[e.id], l: wide(e, half[e.id][0]), r: wide(e, half[e.id][1]) }, e.line)), 0),
  };
})();
/** the road of a bridge that runs through what stands from `lo` to `hi` at a place: its height, NaN where none does */
const through = (x: number, z: number, lo: number, hi: number) => {
  for (const o of decks.at(x, z)) if (o.in > 0.1 && hi > o.y - 1.2 && lo < o.y + 4.8) return o.y;
  return NaN;
};
const USES: Record<number, number> = {
  401: USE.office, 402: USE.shop, 403: USE.hotel, 404: USE.shop, 411: USE.house, 412: USE.flats, 413: USE.mixed, 414: USE.mixed, 415: USE.works, 421: USE.public, 422: USE.school,
  431: USE.transport, 441: USE.factory, 451: USE.other, 452: USE.transport, 454: USE.other, 461: USE.other,
};

const cls = (v: number, steps: number[]) => {
  let k = 0;
  while (k < steps.length && v >= steps[k]) k++;
  return k;
};
/** what lies ahead of a wall at one place: the gap to the next building, the first street and its width */
function look(x: number, z: number, ox: number, oz: number) {
  let gap = 32, first = -1, last = -1, open = false;
  for (let t = 0.3; t < 44; t += 0.25) {
    const k = at(x + ox * t, z + oz * t);
    if (k < 0) break;
    if (built[k] >= 128) {
      if (open || t > 0.9) {
        gap = t;
        break;
      }
      if (t > 0.6) {
        gap = 0;
        break;
      }
    } else open = true;
    const s = surface[k];
    if (s <= 2 || deck[k]) {
      if (first < 0) first = t;
      last = t;
    } else if (first >= 0 && t - last > 1.5) break;
  }
  return { gap, first, width: first < 0 ? 0 : last - first };
}
const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

/** corners with what they carry (x, z, and a height if they have one) */
type Corner = number[];
/** Cuts a ring along the line `u` = (x, z) · n: the pieces of it on the side below. */
function below(ring: Corner[], nX: number, nZ: number, u: number): Corner[][] {
  const at = (c: Corner) => c[0] * nX + c[1] * nZ - u, all: { c: Corner; on: number }[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], p = at(a) || 1e-9, q = at(b) || 1e-9;
    all.push({ c: a, on: -1 });
    if (p < 0 !== q < 0) all.push({ c: a.map((v, k) => v + ((b[k] - v) * p) / (p - q)), on: 0 });
  });
  const cuts = all.map((o, i) => ({ o, i })).filter(({ o }) => o.on === 0).sort((a, b) => a.o.c[0] * -nZ + a.o.c[1] * nX - (b.o.c[0] * -nZ + b.o.c[1] * nX));
  if (!cuts.length) return at(ring[0]) < 0 ? [ring] : [];
  // (along the line the pieces' edges run from each odd one to the next)
  const mate = new Map<number, number>();
  for (let k = 0; k + 1 < cuts.length; k += 2) mate.set(cuts[k].i, cuts[k + 1].i), mate.set(cuts[k + 1].i, cuts[k].i);
  const out: Corner[][] = [], done = new Set<number>();
  all.forEach((o, s) => {
    if (o.on === 0 || at(o.c) >= 0 || done.has(s)) return;
    const piece: Corner[] = [];
    for (let i = s, n = 0; !done.has(i) && n < 4 * all.length; n++) {
      done.add(i), piece.push(all[i].c);
      let next = (i + 1) % all.length;
      if (all[next].on === 0) {
        piece.push(all[next].c);
        const m = mate.get(next);
        if (m === undefined) break;
        piece.push(all[m].c), (next = (m + 1) % all.length);
      }
      i = next;
    }
    if (piece.length > 2) out.push(piece);
  });
  return out;
}
const corners = (r: Ring): Corner[] => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]]);
/**
 * A building that a street, on a bridge or on the ground, runs through without taking up much of it (two houses joined
 * over the street): in pieces, what stands on either side and what lies over the road, each as high as the surveyed
 * roof over it.
 */
function parted(b: RawBuilding, ring: Ring): { b: RawBuilding; ring: Ring; above?: number }[] | null {
  const box = [1e9, 1e9, -1e9, -1e9];
  for (let i = 0; i < ring.length; i += 2) (box[0] = Math.min(box[0], ring[i])), (box[1] = Math.min(box[1], ring[i + 1])), (box[2] = Math.max(box[2], ring[i])), (box[3] = Math.max(box[3], ring[i + 1]));
  const inside = (r: Corner[], x: number, z: number) => {
    let odd = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
    return odd;
  };
  const own = corners(ring), met: { x: number; z: number; dx: number; dz: number; deep: number; y: number }[] = [], high = b.top - b.base > 8;
  let cells = 0;
  for (let z = box[1] + 0.5; z < box[3]; z++) for (let x = box[0] + 0.5; x < box[2]; x++) {
    if (!inside(own, x, z)) continue;
    cells++;
    const d = decks.at(x, z).find((q) => q.in > 0.1 && b.top > q.y + 4.8 && b.base < q.y - 1.6), o = d ?? streets.at(x, z).find((q) => q.in > 0.1 && b.top > q.y + 4.8 && (high || streets.list[q.n].level > RANK.street));
    if (!o) continue;
    const { at } = (d ? decks : streets).list[o.n], p = at[Math.min(at.length - 1, Math.round(o.k))];
    met.push({ x, z, dx: p.dx, dz: p.dz, deep: o.in, y: o.y });
  }
  if (met.length < 12 || met.length > 0.25 * cells || Math.max(...met.map((m) => m.deep)) < 2.2) return null;
  let dx = 0, dz = 0;
  for (const m of met) {
    const s = m.dx * met[0].dx + m.dz * met[0].dz < 0 ? -1 : 1;
    (dx += s * m.dx), (dz += s * m.dz);
  }
  const l = Math.hypot(dx, dz) || 1, X = -dz / l, Z = dx / l, u = met.map((m) => m.x * X + m.z * Z), lo = Math.min(...u) - 1, hi = Math.max(...u) + 1, road = Math.max(...met.map((m) => m.y));
  // (each piece of the ring with the roofs over it, cut the same way)
  const cut = (c: Corner[]) => [below(c, X, Z, lo), below(c, X, Z, hi).flatMap((q) => below(q, -X, -Z, -lo)), below(c, -X, -Z, -hi)], roofs = (b.roofs ?? []).map((r) => cut(Array.from({ length: r.length / 3 }, (_, i) => [r[3 * i], r[3 * i + 2], r[3 * i + 1]])));
  return cut(own).flatMap((side, k) => side.map((q) => {
    const flat = q.flatMap(([x, z]) => [x, z]), over = roofs.flatMap((r) => r[k]).filter((r) => inside(q, r.reduce((t, c) => t + c[0], 0) / r.length, r.reduce((t, c) => t + c[1], 0) / r.length)), tops = over.map((r) => ({ a: Math.abs(area(r.flatMap(([x, z]) => [x, z]))), y: Math.max(...r.map((c) => c[2])) }));
    const top = tops.length ? Math.max(...tops.filter((t) => t.a > 6 || tops.length === 1).map((t) => t.y), -Infinity) : b.top;
    return { b: { ...b, top: top > b.base + 2.2 ? Math.min(top, b.top) : b.top, roofs: over.length ? over.map((r) => r.flatMap(([x, z, y]) => [x, y, z])) : undefined }, ring: flat, above: k === 1 ? road : undefined };
  })).filter((p) => Math.abs(area(p.ring)) > 4 && (p.above === undefined || p.b.top > p.above + 6.5));
}

function wall(ax: number, az: number, bx: number, bz: number): Wall {
  const L = Math.hypot(bx - ax, bz - az), ox = (bz - az) / (L || 1), oz = -(bx - ax) / (L || 1);
  const n = L < 2 ? 1 : L < 8 ? 3 : Math.min(9, Math.ceil(L / 3)), g: number[] = [], w: number[] = [], f: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, r = look(ax + (bx - ax) * t, az + (bz - az) * t, ox, oz);
    g.push(r.gap);
    if (r.first >= 0 && r.first < 20) w.push(r.width), f.push(r.first);
  }
  const seen = f.length * 2 >= n;
  return { gap: cls(median(g), GAP), street: seen ? Math.max(1, cls(median(w), STREET)) : 0, set: seen ? cls(median(f), [1.2, 3, 7]) : 0 };
}

/** is there a tile that is built in full next to this one? (beyond them low houses stand behind others) */
const beside = (i: number, j: number) => [-1, 0, 1].some((b) => [-1, 0, 1].some((a) => i + a >= 0 && i + a < TX && !!on[(j + b) * TX + i + a]));
const on = zone(), out = new Map<number, string[]>(), towns = new Map<string, { n: number; x: number; z: number; xs: number[]; zs: number[] }>(), sky: number[][] = [];
const names: string[] = [''];
let kept = 0, over = 0, pushed = 0, roofs = 0, pieces = 0, points = 0, party = 0, walls = 0, dropped = 0, stuck = 0, lowered = 0, split = 0;
for (const line of readFileSync(path.join(work, 'buildings.ndjson'), 'utf8').trim().split('\n')) {
  const b = JSON.parse(line) as RawBuilding;
  let ring: Ring = simplify(b.ring, b.ring.length > 80 ? 0.12 : 0.06);
  if (ring.length < 6) continue;
  if (area(ring) < 0) {
    const r: Ring = [];
    for (let i = ring.length - 2; i >= 0; i -= 2) r.push(ring[i], ring[i + 1]);
    ring = r;
  }
  const A = area(ring);
  let cx = 0, cz = 0;
  for (let i = 0, n = ring.length; i < n; i += 2) {
    const j = (i + 2) % n, c = ring[i] * ring[j + 1] - ring[j] * ring[i + 1];
    (cx += (ring[i] + ring[j]) * c), (cz += (ring[i + 1] + ring[j + 1]) * c);
  }
  (cx /= 6 * A), (cz /= 6 * A);
  const tall = b.top - b.base;
  if (A < 4 || tall < 2.2) {
    dropped++;
    continue;
  }
  const ti = Math.floor((cx - AREA.x0) / TILE), tj = Math.floor((cz - AREA.z0) / TILE), full = ti >= 0 && tj >= 0 && ti < TX && !!on[tj * TX + ti];
  if (tall >= 24 || A * tall > 60000 || (!full && (tall >= 12 || (tall >= 6 && beside(ti, tj))))) {
    // for the skyline, and what can be seen from inside the built zone: the box round it, turned as its longest side
    let best = 0, dir = 0;
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, l = Math.hypot(ring[j] - ring[i], ring[j + 1] - ring[i + 1]);
      if (l > best) (best = l), (dir = Math.atan2(ring[j + 1] - ring[i + 1], ring[j] - ring[i]));
    }
    const c = Math.cos(dir), s = Math.sin(dir);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let i = 0; i < ring.length; i += 2) {
      const u = ring[i] * c + ring[i + 1] * s, v = -ring[i] * s + ring[i + 1] * c;
      (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v));
    }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, fill = Math.sqrt(A / ((u1 - u0) * (v1 - v0)));
    sky.push([Math.round((um * c - vm * s) * 10), Math.round((um * s + vm * c) * 10), Math.round((u1 - u0) * fill * 5), Math.round((v1 - v0) * fill * 5), Math.round(dir * 1000), Math.round(b.base * 10), Math.round(tall * 10), USES[b.usage] ?? USE.other]);
  }
  if (!full) continue;
  const parts = parted(b, ring);
  if (parts) split++;
  for (const p of parts ?? [{ b, ring, above: undefined }]) put(p.b, p.ring, p.above);
}
/** one building into the tile it stands in; `above`: the height of the road it is known to stand over */
function put(b: RawBuilding, ring: Ring, above?: number) {
  const A = area(ring), tall = b.top - b.base;
  let cx = 0, cz = 0;
  for (let i = 0, n = ring.length; i < n; i += 2) {
    const j = (i + 2) % n, c = ring[i] * ring[j + 1] - ring[j] * ring[i + 1];
    (cx += (ring[i] + ring[j]) * c), (cz += (ring[i + 1] + ring[j + 1]) * c);
  }
  (cx /= 6 * A), (cz /= 6 * A);
  const ti = Math.floor((cx - AREA.x0) / TILE), tj = Math.floor((cz - AREA.z0) / TILE);
  if (!on[tj * TX + ti]) return;
  // off the carriageway: what stands in it by a metre or two is pushed back, what lies right across it stands over it
  const n = ring.length / 2;
  let inside = 0, cells = 0, met = 0, deckAt = 0;
  {
    let a = 1e9, c = -1e9, d = 1e9, e = -1e9;
    for (let i = 0; i < ring.length; i += 2) (a = Math.min(a, ring[i])), (c = Math.max(c, ring[i])), (d = Math.min(d, ring[i + 1])), (e = Math.max(e, ring[i + 1]));
    const step = Math.max(0.5, Math.sqrt(((c - a) * (e - d)) / 900));
    for (let z = d + step / 2; z < e; z += step) for (let x = a + step / 2; x < c; x += step) {
      let odd = false;
      for (let i = 0, j = n - 1; i < n; j = i++) if (ring[2 * i + 1] > z !== ring[2 * j + 1] > z && x < ((ring[2 * j] - ring[2 * i]) * (z - ring[2 * i + 1])) / (ring[2 * j + 1] - ring[2 * i + 1]) + ring[2 * i]) odd = !odd;
      if (!odd) continue;
      cells++;
      const k = at(x, z), y = through(x, z, b.base, b.top);
      if (k >= 0 && surface[k] === ROAD && !deck[k]) inside++;
      if (!Number.isNaN(y)) met++, (deckAt += y);
    }
  }
  // the same with a bridge: what is mostly on it stands on it, what is mostly under it ends under it, what lies across it
  // stands over its road; of anything else the corners go back from its edge
  let stand = NaN, whole = false;
  if (above !== undefined) (stand = above), (whole = true), over++;
  else if (met > 0.25 * cells) {
    const y = deckAt / met;
    if (b.base > y - 1.6) stand = y - 0.3;
    else if (b.top < y + 6) (b.top = Math.min(b.top, y - 1.6)), (b.roofs = undefined), lowered++;
    else (stand = y), (whole = true), over++;
    if (b.top - b.base < 2.2) {
      dropped++;
      return;
    }
  }
  const share = cells ? inside / cells : 0, across = whole || (share > 0.3 && inside * 1 > 12 && A > 40), blocked = (x: number, z: number) => road(x, z) || !Number.isNaN(through(x, z, b.base, b.top));
  if (across) over += whole ? 0 : 1;
  else if (share > 0 || (met && Number.isNaN(stand))) {
    // each corner that stands on the carriageway goes back towards the inside
    let moved = false;
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n, q = (i + 1) % n, x = ring[2 * i], z = ring[2 * i + 1];
      if (!blocked(x, z)) continue;
      const ux = x - ring[2 * p], uz = z - ring[2 * p + 1], vx = ring[2 * q] - x, vz = ring[2 * q + 1] - z, ul = Math.hypot(ux, uz) || 1, vl = Math.hypot(vx, vz) || 1;
      // (inwards: to the right of both edges)
      let ix = -uz / ul - vz / vl, iz = ux / ul + vx / vl;
      const l = Math.hypot(ix, iz);
      if (l < 0.2) continue;
      (ix /= l), (iz /= l);
      let t = 0.25;
      while (t <= 2 && blocked(x + ix * t, z + iz * t)) t += 0.25;
      if (t <= 2) (ring[2 * i] = x + ix * t), (ring[2 * i + 1] = z + iz * t), (moved = true);
      else stuck++;
    }
    if (moved) pushed++;
  }
  let base = Infinity;
  for (let i = 0; i < ring.length; i += 2) base = Math.min(base, groundAt(ring[i], ring[i + 1], cx, cz));
  base = Number.isNaN(stand) ? Math.max(base, b.base - 6) : stand;
  const cm = (r: Ring) => r.map((v, i) => Math.round((v - (i % 2 ? AREA.z0 + tj * TILE : AREA.x0 + ti * TILE)) * 100));
  const town = (b.town ?? '').replace(/^東京都/, '').replace(/^新宿区/, '');
  let ty = names.indexOf(town);
  if (ty < 0) ty = names.push(town) - 1;
  if (town) {
    const t = towns.get(town) ?? { n: 0, x: 0, z: 0, xs: [], zs: [] };
    t.n++, (t.x += cx), (t.z += cz), t.xs.push(cx), t.zs.push(cz);
    towns.set(town, t);
  }
  const h: Building = {
    ring: cm(ring), base: Math.round(base * 10), height: Math.max(22, Math.round((b.top - base) * 10)), storeys: b.storeys, use: USES[b.usage] ?? USE.other,
    build: across ? 3 : b.fire === 1001 ? 2 : b.fire === 1002 ? 1 : b.fire === 1003 ? 0 : tall > 11 || A > 220 ? 2 : 1, town: ty, walls: [], roofs: [],
  };
  for (let i = 0; i < n; i++) {
    const q = (i + 1) % n, w = wall(ring[2 * i], ring[2 * i + 1], ring[2 * q], ring[2 * q + 1]);
    h.walls.push(w), walls++;
    if (!w.gap) party++;
  }
  if (b.roofs) {
    let covered = 0;
    for (const r of b.roofs) {
      const flat: Ring = [], ys: number[] = [];
      for (let i = 0; i < r.length; i += 3) flat.push(r[i], r[i + 2]), ys.push(r[i + 1]);
      const lo = Math.min(...ys), hi = Math.max(...ys), level = hi - lo < 0.5, a = area(flat);
      if (Math.abs(a) < 2.5) continue;
      covered += Math.abs(a);
      const s = simplify(flat, 0.08);
      if (s.length < 6) continue;
      const y: number[] = [];
      if (level) y.push(Math.round(((lo + hi) / 2 - base) * 10));
      else for (let i = 0; i < s.length; i += 2) {
        let k = 0;
        for (let q = 0; q < ys.length; q++) if (flat[2 * q] === s[i] && flat[2 * q + 1] === s[i + 1]) k = q;
        y.push(Math.round((ys[k] - base) * 10));
      }
      const c = cm(s);
      if (a < 0) {
        for (let i = 0, j = c.length - 2; i < j; i += 2, j -= 2) [c[i], c[i + 1], c[j], c[j + 1]] = [c[j], c[j + 1], c[i], c[i + 1]];
        if (y.length > 1) y.reverse();
      }
      if (Math.max(...y) < 20) continue;
      h.roofs.push({ ring: c, y });
    }
    if (covered < A * 0.7 || h.roofs.length > 160) h.roofs = [];
    if (h.roofs.length === 1 && h.roofs[0].y.length === 1) (h.height = h.roofs[0].y[0]), (h.roofs = []);
    if (h.roofs.length) roofs++, (pieces += h.roofs.length);
  }
  points += n, kept++;
  const key = tj * TX + ti;
  (out.get(key) ?? out.set(key, []).get(key)!).push(JSON.stringify(h));
}
writeFileSync(path.join(work, 'houses.ndjson'), [...out].map(([k, l]) => `{"i":${k % TX},"j":${Math.floor(k / TX)},"b":[${l.join(',')}]}`).join('\n') + '\n');
writeFileSync(path.join(work, 'skyline.json'), JSON.stringify(sky));
const list = names.map((name) => {
  const t = towns.get(name);
  if (!t) return { name, x: 0, z: 0, r: 0 };
  const x = median(t.xs), z = median(t.zs);
  return { name, x: Math.round(x), z: Math.round(z), r: Math.round(median(t.xs.map((v, i) => Math.hypot(v - x, t.zs[i] - z)))) };
});
writeFileSync(path.join(work, 'towns.json'), JSON.stringify(list));
log(`${kept} buildings (${dropped} too small), ${(points / kept).toFixed(1)} corners each; ${pushed} pushed off the road (${stuck} corners could not be), ${over} stand over it, ${lowered} end under a bridge, ${split} in pieces: a bridge runs through`);
log(`${roofs} with a surveyed roof in ${pieces} pieces; ${((party / walls) * 100).toFixed(0)} % of ${walls} walls touch the next building; ${sky.length} in the skyline; ${names.length - 1} quarters`);
