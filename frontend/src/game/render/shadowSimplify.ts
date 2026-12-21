import type * as THREE from 'three';

// The road tyres have 64 intervals around the axle (four UV repeats) and a UV seam.
// The other coordinate follows the profile from bead to bead, including the grooves.
const COLS = 65;
const ERROR = 0.00055; // metres in the spinning wheel's frame

/** Only accept the complete grid. A block tread, an atlas, or even a missing triangle keeps its own shape. */
function tyreGrid(g: THREE.BufferGeometry) {
  const uv = g.attributes.uv, n = g.attributes.position.count, rows = n / COLS;
  if (!Number.isInteger(rows) || rows < 3 || rows > 128 || g.index?.count !== (rows - 1) * (COLS - 1) * 6) return;
  if (!uv || uv.itemSize !== 2 || uv.count !== n || uv.normalized || 'isInterleavedBufferAttribute' in uv) return;
  const data = uv.array, order: number[] = [];
  for (let i = 0; i < n; i++) if (data[2 * i] === 0) order.push(data[2 * i + 1]);
  if (order.length !== rows) return;
  const row = new Map(order.sort((a, b) => a - b).map((v, i) => [v, i]));
  const grid = new Int32Array(n).fill(-1), slot = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const x = data[2 * i] * (COLS - 1) / 4, y = row.get(data[2 * i + 1]);
    if (y === undefined || !Number.isInteger(x) || x < 0 || x >= COLS) return;
    const at = y * COLS + x;
    if (grid[at] !== -1) return;
    grid[at] = i;
    slot[i] = at;
  }
  // Each quad can use either diagonal. Check that both halves are present once.
  const cells = new Uint8Array(n), ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const a = slot[ix[i]], b = slot[ix[i + 1]], c = slot[ix[i + 2]];
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c);
    const mid = a + b + c - lo - hi;
    let at = lo, half: number;
    if (hi - lo === COLS + 1 && mid === lo + 1) half = 1;
    else if (hi - lo === COLS + 1 && mid === lo + COLS) half = 2;
    else if (hi - lo === COLS && mid === lo + 1) half = 4;
    else if (hi - lo === COLS && mid === hi - 1) { half = 8; at--; }
    else return;
    if (at < 0 || at % COLS === COLS - 1 || (cells[at] & half) !== 0) return;
    cells[at] |= half;
  }
  for (let i = 0; i < n; i++) if (cells[i] && cells[i] !== 3 && cells[i] !== 12) return;
  return grid;
}

/**
 * Fold a row onto its neighbour only if every original point is within ERROR of
 * the segment between the adjacent rows, at the same angle. Skip the next row
 * so these errors never accumulate. Only the hull's scratch positions change.
 * The exact weld then removes the repeated corners and collapsed triangles.
 */
export function simplifyTyre(g: THREE.BufferGeometry, p: Float32Array, offset: number) {
  const grid = tyreGrid(g);
  if (!grid) return;
  row: for (let i = COLS; i < grid.length - COLS; i += COLS) {
    for (let k = i; k < i + COLS; k++) {
      const a = 3 * (offset + grid[k - COLS]), b = 3 * (offset + grid[k]), c = 3 * (offset + grid[k + COLS]);
      const x = p[c] - p[a], y = p[c + 1] - p[a + 1], z = p[c + 2] - p[a + 2];
      const u = p[b] - p[a], v = p[b + 1] - p[a + 1], w = p[b + 2] - p[a + 2];
      // Keep the crown and sidewall extrema even on a very shallow arc.
      if (u * (x - u) < 0 || v * (y - v) < 0 || w * (z - w) < 0) continue row;
      const t = (x * u + y * v + z * w) / (x * x + y * y + z * z);
      if (!(t > 0 && t < 1) || (u - t * x) ** 2 + (v - t * y) ** 2 + (w - t * z) ** 2 > ERROR ** 2) continue row;
    }
    for (let k = i; k < i + COLS; k++) {
      const a = 3 * (offset + grid[k - COLS]), b = 3 * (offset + grid[k]);
      p[b] = p[a];
      p[b + 1] = p[a + 1];
      p[b + 2] = p[a + 2];
    }
    i += COLS;
  }
}
