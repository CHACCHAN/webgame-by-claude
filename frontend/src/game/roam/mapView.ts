import { wrap } from './StreetNet';

/**
 * How the town lies on a map: metres (x east, z south) to pixels (x right, y down) and back. One map stands still with
 * north up, one turns with the vehicle (the way it looks is up). Numbers only: canvases are `ui/roam/mapPaint.ts`.
 */
export interface MapView {
  /** what lies in the middle (m) */
  x: number;
  z: number;
  /** pixels a metre takes */
  scale: number;
  /** how far the map is turned, clockwise as seen (rad; 0: north is up) */
  turn: number;
  /** the middle on the canvas (px) */
  cx: number;
  cy: number;
}

export interface Px {
  x: number;
  y: number;
}
export interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** the turn at which a heading (0 = +z, south) points up */
export const headingUp = (heading: number) => wrap(heading + Math.PI);

export function toScreen(v: MapView, x: number, z: number, out: Px = { x: 0, y: 0 }): Px {
  const dx = (x - v.x) * v.scale, dy = (z - v.z) * v.scale, c = Math.cos(v.turn), s = Math.sin(v.turn);
  out.x = v.cx + dx * c - dy * s;
  out.y = v.cy + dx * s + dy * c;
  return out;
}

export function toWorld(v: MapView, px: number, py: number): { x: number; z: number } {
  const dx = (px - v.cx) / v.scale, dy = (py - v.cy) / v.scale, c = Math.cos(v.turn), s = Math.sin(v.turn);
  return { x: v.x + dx * c + dy * s, z: v.z - dx * s + dy * c };
}

/** the way a heading points on the map, clockwise from up (rad): what a marker drawn pointing up is turned by */
export const bearing = (v: MapView, heading: number) => wrap(Math.PI - heading + v.turn);

/** Nearer or further, with the place under a pixel staying under it. */
export function zoomAt(v: MapView, px: number, py: number, factor: number, min: number, max: number): MapView {
  const scale = Math.min(max, Math.max(min, v.scale * factor)), p = toWorld(v, px, py), to = { ...v, scale }, q = toWorld(to, px, py);
  return { ...to, x: v.x + p.x - q.x, z: v.z + p.z - q.z };
}

/** The middle stays over the town. */
export const within = (v: MapView, b: Box): MapView => ({ ...v, x: Math.min(b.x1, Math.max(b.x0, v.x)), z: Math.min(b.z1, Math.max(b.z0, v.z)) });

/** The view in which a box is seen whole, `pad` px from the edges of a canvas `w` × `h`. */
export function fitBox(b: Box, w: number, h: number, pad = 0): MapView {
  const scale = Math.max(1e-4, Math.min((w - 2 * pad) / Math.max(1, b.x1 - b.x0), (h - 2 * pad) / Math.max(1, b.z1 - b.z0)));
  return { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, scale, turn: 0, cx: w / 2, cy: h / 2 };
}

/** The part of the town a canvas `w` × `h` shows (upright: around it when the map is turned). */
export function seen(v: MapView, w: number, h: number): Box {
  const out: Box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const [px, py] of [[0, 0], [w, 0], [0, h], [w, h]]) {
    const p = toWorld(v, px, py);
    out.x0 = Math.min(out.x0, p.x), out.x1 = Math.max(out.x1, p.x), out.z0 = Math.min(out.z0, p.z), out.z1 = Math.max(out.z1, p.z);
  }
  return out;
}

/**
 * Where a place is marked on a round map of radius `r` px: itself, or, further off, on the rim in its direction
 * (`off`: so the mark can say that it only points there).
 */
export function onRim(v: MapView, x: number, z: number, r: number): Px & { off: boolean } {
  const p = toScreen(v, x, z), dx = p.x - v.cx, dy = p.y - v.cy, d = Math.hypot(dx, dy);
  return d <= r ? { ...p, off: false } : { x: v.cx + (dx * r) / d, y: v.cy + (dy * r) / d, off: true };
}

/** The town cut into square pictures, each drawn once: `px` pixels a side, at a few scales a factor of two apart. */
export interface TileGrid {
  px: number;
  /** pixels a metre takes, from the coarsest on */
  scales: readonly number[];
}
export interface TileKey {
  level: number;
  i: number;
  j: number;
}

/** The pictures a view needs, the ones in the middle first: at the scale that is drawn no more than a little too large. */
export function tilesOf(v: MapView, w: number, h: number, g: TileGrid): TileKey[] {
  let level = g.scales.findIndex((s) => s >= v.scale * 0.72);
  if (level < 0) level = g.scales.length - 1;
  const size = g.px / g.scales[level], b = seen(v, w, h), out: TileKey[] = [];
  for (let i = Math.floor(b.x0 / size); i <= Math.floor(b.x1 / size); i++) for (let j = Math.floor(b.z0 / size); j <= Math.floor(b.z1 / size); j++) out.push({ level, i, j });
  const d = (t: TileKey) => ((t.i + 0.5) * size - v.x) ** 2 + ((t.j + 0.5) * size - v.z) ** 2;
  return out.sort((a, c) => d(a) - d(c));
}
