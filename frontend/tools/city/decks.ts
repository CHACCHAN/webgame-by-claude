// The bridges' decks as they go into the pack: each group of joined decks by itself, its borders between carriageway,
// pavement and air, as a tile's ground has them. The survey's road areas know no carriageway on many bridges: there the
// streets' own cross-sections say where it runs (`deckways.json`, of the step `roads`).
//   CITY_WORK=… npx tsx tools/city/decks.ts → decks.json
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { despeckle, thin, tidy, trace } from './arcs';
import { AREA } from './area';
import type { Edge } from './network';
import { Grid } from './raster';

const work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL, FINE = 0.11, AIR = 15;

export interface Deck {
  /** the cells' window (m) */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  edges: number[];
  /** as a tile's, from (x0, z0) */
  arcs: number[][];
  mid: number;
}

function decks(net: { edges: Edge[] }, list: number[], ways: Map<number, number[][]>): Deck[] {
  const deck = new Uint16Array(new Uint8Array(readFileSync(path.join(work, 'deck.bin'))).buffer), label = readFileSync(path.join(work, 'ground.bin'));
  // decks that touch are one: groups by a flood over their windows
  const up = list.map((_, i) => i), root = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const box = list.map(() => [1e9, 1e9, -1, -1]);
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const d = deck[k];
    if (!d) continue;
    const b = box[d - 1];
    if (i < b[0]) b[0] = i;
    if (i > b[2]) b[2] = i;
    if (j < b[1]) b[1] = j;
    if (j > b[3]) b[3] = j;
    for (const o of [1, 2, nx, 2 * nx]) {
      const e = deck[k + o];
      if (e && e !== d) {
        const x = root(d - 1), y = root(e - 1);
        if (x !== y && Math.abs(net.edges[list[d - 1]].level - net.edges[list[e - 1]].level) < 9) up[y] = x;
      }
    }
  }
  const groups = new Map<number, number[]>();
  list.forEach((_, i) => (groups.get(root(i)) ?? groups.set(root(i), []).get(root(i))!).push(i));
  const out: Deck[] = [];
  for (const g of groups.values()) {
    const i0 = Math.min(...g.map((d) => box[d][0])) - 4, j0 = Math.min(...g.map((d) => box[d][1])) - 4, i1 = Math.max(...g.map((d) => box[d][2])) + 5, j1 = Math.max(...g.map((d) => box[d][3])) + 5;
    const w = i1 - i0, h = j1 - j0;
    if (w <= 9 || h <= 9 || i0 < 0 || j0 < 0 || i1 > nx || j1 > nz) continue;
    const a = new Uint8Array(w * h).fill(AIR), of = new Set(g.map((d) => d + 1));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = (j0 + j) * nx + i0 + i;
      if (of.has(deck[k])) a[j * w + i] = label[k] === 2 ? 1 : label[k] === 3 ? 2 : 0;
    }
    const rings = g.flatMap((d) => ways.get(list[d]) ?? []);
    if (rings.length) {
      const v = new Grid(AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, w, h);
      for (const r of rings) v.fill(r);
      for (let q = 0; q < a.length; q++) if (a[q] === 1 && v.data[q] >= 128) a[q] = 0;
    }
    tidy(a, w, h);
    despeckle(a, w, h, 16);
    const arcs: number[][] = [];
    for (const arc of trace(a, w, h)) {
      const t = thin(arc, FINE / CELL), o = [t.left, t.right, t.closed ? 1 : 0];
      for (let q = 0; q < t.pts.length; q++) o.push(Math.round(t.pts[q] * CELL * 100));
      arcs.push(o);
    }
    out.push({ x0: AREA.x0 + i0 * CELL, z0: AREA.z0 + j0 * CELL, x1: AREA.x0 + i1 * CELL, z1: AREA.z0 + j1 * CELL, edges: g.map((d) => list[d]), arcs, mid: AIR });
  }
  return out;
}

const net = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[] };
const profiles = JSON.parse(readFileSync(path.join(work, 'profiles.json'), 'utf8')) as { decks: number[] };
const ways = new Map<number, number[][]>(), file = path.join(work, 'deckways.json');
if (existsSync(file)) for (const w of JSON.parse(readFileSync(file, 'utf8')) as { edge: number; ring: number[] }[]) (ways.get(w.edge) ?? ways.set(w.edge, []).get(w.edge)!).push(w.ring);
const d = decks(net, profiles.decks, ways);
writeFileSync(path.join(work, 'decks.json'), JSON.stringify(d));
log(`${d.length} groups of decks (${profiles.decks.length} bridge edges, the carriageway of ${ways.size} from the streets)`);
