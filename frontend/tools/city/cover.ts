// What of the ground lies under which deck, cell by cell (0 … 255 of each half metre): the strips of `spans.json` with
// the survey's outlines where it has them. The ground leaves out what a ramp or an abutment stands on, the decks are
// cut from the same numbers: so the wall between the two stands on both their edges.
import { openSync, readSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
import { Grid, distance } from './raster';
import { SPAN, outline, type Laid } from './spans';

const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
/** two strips closer to each other than twice this are one deck (m) */
const CLOSE = 1.3;
/** as far as this to both sides of its line a bridge is there, whatever outline the survey gives it (m) */
const CORE = 2.4;

export interface Item {
  s: Laid;
  from?: number;
  to?: number;
  /** metres beyond its ends */
  past?: [number, number];
}
/** a window of cells */
export interface Window { i0: number; j0: number; w: number; h: number }
export const windowOf = (x0: number, z0: number, x1: number, z1: number, margin = 0): Window => {
  const i0 = Math.max(0, Math.floor((x0 - margin - AREA.x0) / CELL)), j0 = Math.max(0, Math.floor((z0 - margin - AREA.z0) / CELL));
  return { i0, j0, w: Math.max(0, Math.min(nx, Math.ceil((x1 + margin - AREA.x0) / CELL)) - i0), h: Math.max(0, Math.min(nz, Math.ceil((z1 + margin - AREA.z0) / CELL)) - j0) };
};
/** the box round a strip (m): x0, z0, x1, z1 */
export const boxOf = (s: Laid): [number, number, number, number] => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  s.at.forEach((p, k) => {
    const m = Math.max(s.L[k], s.R[k]) + 2;
    (x0 = Math.min(x0, p.x - m)), (x1 = Math.max(x1, p.x + m)), (z0 = Math.min(z0, p.z - m)), (z1 = Math.max(z1, p.z + m));
  });
  return [x0, z0, x1, z1];
};

export class Files {
  private readonly fd = new Map<string, number>();
  constructor(private readonly work: string) {}
  /** the bytes of one of the 0.5 m rasters in a window */
  read(name: string, { i0, j0, w, h }: Window): Uint8Array {
    let fd = this.fd.get(name);
    if (fd === undefined) this.fd.set(name, (fd = openSync(path.join(this.work, name), 'r')));
    const g = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) readSync(fd, g, j * w, w, (j0 + j) * nx + i0);
    return g;
  }
}

/** how much of each cell of a window the decks cover */
export function cover(files: Files, items: Item[], v: Window): Uint8Array {
  const { w, h } = v, fresh = () => new Grid(AREA.x0 + v.i0 * CELL, AREA.z0 + v.j0 * CELL, CELL, w, h), out = new Uint8Array(w * h);
  const strips = fresh(), decks = items.filter((t) => t.s.t === SPAN.deck);
  let bare = false;
  for (const { s, from = 0, to = s.at.length - 1, past = [0, 0] } of items) {
    if (s.t !== SPAN.deck) strips.fill(outline(s, from, to, 0, past)), (bare = true);
    // (where no survey outlines a bridge its strip does)
    for (const [a, b] of s.free ?? []) {
      const p = Math.max(from, a - 0.75), q = Math.min(to, b + 0.75);
      if (q > p) strips.fill(outline(s, p, q, 0, [p === from ? past[0] : 0, q === to ? past[1] : 0])), (bare = true);
    }
  }
  if (bare) {
    // (narrow slits between two strips are closed)
    const { data } = strips, grown = new Uint8Array(w * h), d = distance(data, w, h, CELL);
    for (let k = 0; k < grown.length; k++) grown[k] = d[k] <= CLOSE ? 255 : 0;
    const c = distance(grown, w, h, CELL, true);
    // (only what lies well inside: the strips' own edges stay as they are)
    for (let k = 0; k < out.length; k++) out[k] = data[k] < 255 && d[k] <= CLOSE && c[k] > CLOSE + 0.3 ? 255 : data[k];
  }
  if (decks.length) {
    const whole = files.read('whole.bin', v), bridge = files.read('bridge.bin', v);
    for (const { s, from = 0, to = s.at.length - 1, past = [0, 0] } of decks) {
      const strip = fresh(), wide = fresh();
      strip.fill(outline(s, from, to, 0.4, past)), wide.fill(outline(s, from, to, 1.6, past));
      const core = fresh();
      core.fill(outline({ ...s, L: s.L.map((l) => Math.min(l, CORE)), R: s.R.map((r) => Math.min(r, CORE)) }, from, to, 0, past));
      for (let k = 0; k < out.length; k++) if (wide.data[k]) out[k] = Math.max(out[k], core.data[k], Math.min(strip.data[k], whole[k]), Math.min(wide.data[k], bridge[k]));
    }
  }
  return out;
}
