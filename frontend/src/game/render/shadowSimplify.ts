import type * as THREE from 'three';

const ERROR = 0.00055; // metres in the spinning wheel's frame

/** the place of each value among the different ones, in rising order (texture coordinates: a hair apart is the same) */
function ranks(data: ArrayLike<number>, from: number) {
  const key = (i: number) => Math.round(data[i] * 8192);
  const seen = new Set<number>();
  for (let i = from; i < data.length; i += 2) seen.add(key(i));
  const place = new Map([...seen].sort((a, b) => a - b).map((v, i) => [v, i]));
  return { count: place.size, of: (i: number) => place.get(key(i))! };
}

/**
 * A road tyre is a grid: the columns go round the axle, the rows follow the profile from bead to bead, grooves
 * included. At a hard edge a row has every corner twice. Only accept the complete grid: a block tread, an atlas, or even
 * a missing triangle keeps its own shape. Gives the vertices of each corner of the grid, row by row.
 */
function tyreGrid(g: THREE.BufferGeometry) {
  const uv = g.attributes.uv, n = g.attributes.position.count;
  if (!g.index || !uv || uv.itemSize !== 2 || uv.count !== n || uv.normalized || 'isInterleavedBufferAttribute' in uv) return;
  const round = ranks(uv.array, 0), along = ranks(uv.array, 1);
  const cols = round.count, rows = along.count;
  if (cols < 9 || cols > 256 || rows < 3 || rows > 128 || g.index.count !== (rows - 1) * (cols - 1) * 6) return;
  const grid: number[][] = Array.from({ length: rows * cols }, () => []), slot = new Uint32Array(n);
  for (let i = 0; i < n; i++) grid[(slot[i] = along.of(2 * i + 1) * cols + round.of(2 * i))].push(i);
  if (grid.some((c) => !c.length)) return;
  // Each quad can use either diagonal. Check that both halves are present once.
  const cells = new Uint8Array(rows * cols), ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const a = slot[ix[i]], b = slot[ix[i + 1]], c = slot[ix[i + 2]];
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c);
    const mid = a + b + c - lo - hi;
    let at = lo, half: number;
    if (hi - lo === cols + 1 && mid === lo + 1) half = 1;
    else if (hi - lo === cols + 1 && mid === lo + cols) half = 2;
    else if (hi - lo === cols && mid === lo + 1) half = 4;
    else if (hi - lo === cols && mid === hi - 1) { half = 8; at--; }
    else return;
    if (at < 0 || at % cols === cols - 1 || (cells[at] & half) !== 0) return;
    cells[at] |= half;
  }
  if (cells.some((c) => c && c !== 3 && c !== 12)) return;
  return { cols, grid };
}

/**
 * Fold a row onto its neighbour only if every original point is within ERROR of
 * the segment between the adjacent rows, at the same angle. Skip the next row
 * so these errors never accumulate. Only the hull's scratch positions change.
 * The exact weld then removes the repeated corners and collapsed triangles.
 */
export function simplifyTyre(g: THREE.BufferGeometry, p: Float32Array, offset: number) {
  const found = tyreGrid(g);
  if (!found) return;
  const { cols, grid } = found;
  const at = (k: number) => 3 * (offset + grid[k][0]);
  // (the corners of a hard edge lie in one place, or this is not the tyre it looks like)
  for (const corner of grid) for (const i of corner) for (let c = 0; c < 3; c++) if (p[3 * (offset + i) + c] !== p[3 * (offset + corner[0]) + c]) return;
  row: for (let i = cols; i < grid.length - cols; i += cols) {
    for (let k = i; k < i + cols; k++) {
      const a = at(k - cols), b = at(k), c = at(k + cols);
      const x = p[c] - p[a], y = p[c + 1] - p[a + 1], z = p[c + 2] - p[a + 2];
      const u = p[b] - p[a], v = p[b + 1] - p[a + 1], w = p[b + 2] - p[a + 2];
      // Keep the crown and sidewall extrema even on a very shallow arc.
      if (u * (x - u) < 0 || v * (y - v) < 0 || w * (z - w) < 0) continue row;
      const t = (x * u + y * v + z * w) / (x * x + y * y + z * z);
      if (!(t > 0 && t < 1) || (u - t * x) ** 2 + (v - t * y) ** 2 + (w - t * z) ** 2 > ERROR ** 2) continue row;
    }
    for (let k = i; k < i + cols; k++) {
      const a = at(k - cols);
      for (const v of grid[k]) p.copyWithin(3 * (offset + v), a, a + 3);
    }
    i += cols;
  }
}
