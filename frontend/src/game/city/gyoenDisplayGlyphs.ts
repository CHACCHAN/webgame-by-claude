// The station name is the same on the western kerb of the civic
// centre and above the tunnel exit, with different width and layout.
import type { Paint, Solids, V3 } from './mesh';
import { stationGlyphs } from './stationGlyphs';

// A small road panel seen almost square on. u is to the driver's
// right, h vertical, depth measured out from the face, all metres.
export function roadPanel(g: Solids, x: number, z: number, h: number, fx: number, fz: number) {
  const p = (u: number, v: number, d = 0): V3 => [x + fz * u + fx * d, h + v, z - fx * u + fz * d];
  const rect = (a: number, b: number, c: number, e: number, d: number, col: Paint) =>
    g.quad(p(a, b, d), p(c, b, d), p(c, e, d), p(a, e, d), col);
  const stroke = (a: number, b: number, c: number, e: number, w: number, d: number, col: Paint) => {
    const f = .5 * w / Math.hypot(c - a, e - b), s = (b - e) * f, t = (c - a) * f;
    g.quad(p(a - s, b - t, d), p(c - s, e - t, d), p(c + s, e + t, d), p(a + s, b + t, d), col);
  };
  const box = (u: number, v: number, depth: number, w: number, height: number, thick: number, col: Paint) => {
    const [a, y, b] = p(u, v, depth);
    g.box(a, b, y - height / 2, y + height / 2, w, thick, fz, -fx, col, 63);
  };
  return { p, rect, stroke, box };
}

// Five characters and a small Latin line. The first three use the
// same strokes as the name on the building at the other end.
export const destination = [...stationGlyphs, [
  [8, 18, 92, 18], [15, 31, 85, 31, 85, 61, 15, 61, 15, 31], [17, 46, 82, 46],
  [50, 5, 50, 95], [48, 59, 29, 78, 6, 90], [52, 59, 71, 78, 94, 90],
], [[14, 91, 14, 16, 86, 16, 86, 91], [14, 82, 86, 82]]];
export const latin: Record<string, number[][]> = {
  S: [[5, 7, 4, 8, 1, 8, 0, 7, 0, 5, 5, 3, 5, 1, 4, 0, 1, 0, 0, 1]],
  h: [[0, 8, 0, 0], [0, 4, 2, 5, 4, 5, 5, 4, 5, 0]],
  i: [[2, 0, 2, 5], [2, 7, 2, 8]],
  n: [[0, 0, 0, 5], [0, 4, 2, 5, 4, 5, 5, 4, 5, 0]],
  j: [[3, 7, 3, 8], [3, 5, 3, -1, 2, -2, 0, -2]],
  u: [[0, 5, 0, 1, 1, 0, 3, 0, 5, 1], [5, 0, 5, 5]],
  k: [[0, 8, 0, 0], [0, 2, 5, 5], [2, 3, 5, 0]],
  t: [[2, 8, 2, 1, 3, 0, 5, 0], [0, 5, 5, 5]],
  a: [[5, 0, 5, 4, 4, 5, 1, 5], [5, 3, 1, 3, 0, 2, 0, 1, 1, 0, 4, 0, 5, 1]],
  '.': [[2, 0, 2, 1]], '-': [[0, 3, 5, 3]],
  E: [[5, 8, 0, 8, 0, 0, 5, 0], [0, 4, 4, 4]],
  '2': [[0, 6, 1, 8, 4, 8, 5, 7, 5, 5, 0, 0, 5, 0]],
  '8': [[1, 4, 0, 5, 0, 7, 1, 8, 4, 8, 5, 7, 5, 5, 4, 4, 1, 4, 0, 3, 0, 1, 1, 0, 4, 0, 5, 1, 5, 3, 4, 4]],
  '4': [[4, 0, 4, 8, 0, 3, 5, 3]],
  '0': [[1, 0, 0, 1, 0, 7, 1, 8, 4, 8, 5, 7, 5, 1, 4, 0, 1, 0]],
};
