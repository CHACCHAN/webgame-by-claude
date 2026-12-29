// TP01. Projecting pairs of lights, flush with the narrow side
// strips, face the roads. The shorter returns carry stonework alone.
import { paint, STUFF, type V3 } from './mesh';
import type { Plane } from './shops';
import { Assembly, STONE as K, slab } from './tochoStone';
import { courses } from './tochoDrum';

const roof = paint('#898884', STUFF.membrane);
const top = 63.06;

// The inset stripes are in threes vertically. Keep the central,
// longest part at a distance too, against the neighbouring glazing.
function stripes(a: Assembly, f: Plane, u: number, v: number, lo: number, hi: number) {
  const { out, near } = a;
  slab(out, f, u, v, lo, hi, K.wall);
  const n = (v - u) < 2.45 ? 3 : 4, pitch = (v - u) / (n + 1);
  for (let i = 1; i <= n; i++) {
    const x = u + i * pitch, half = pitch * .232;
    slab(out, f, x - half, x + half, lo + 1.71, hi - 1.72, K.bronze, .038);
    if (near) for (const y of [lo + .37, hi - 1.35])
      slab(out, f, x - half, x + half, y, y + .98, K.bronze, .038);
  }
}

export function streetWall(a: Assembly, f: Plane, seed: number, visible: boolean) {
  const { near, out } = a, { L } = f, s = out.solids;
  if (!visible) {
    slab(out, f, 0, L, 34.1, top, K.joint);
    return;
  }
  const short = L < 10, start = short ? 0 : 3.46, end = L - start;
  const n = Math.round((end - start) / 6.3);
  slab(out, f, 0, L, 34.1, 36.94, K.wall);
  slab(out, f, 0, L, 61.16, top, K.wall);
  for (const [y, h] of [[36.94, 45.19], [45.19, 53.26], [53.26, 61.16]]) {
    if (short) {
      stripes(a, f, 0, L / 2, y, h);
      stripes(a, f, L / 2, L, y, h);
      continue;
    }
    stripes(a, f, 0, start, y, h);
    stripes(a, f, end, L, y, h);
    const pitch = (end - start) / n;
    a.pane(f, start, end, y, h, n * 4, seed + Math.round(y), 0, '#273439', 2);
    for (const [lo, hi] of [[y, y + 1.27], [y + 3.87, y + 4.96], [h - .75, h]])
      f.box(s, start, end, lo, hi, -.018, .22, K.wall, near ? 56 : 8);
    for (let j = 0; j <= n; j++) {
      const c = start + pitch * j, u = Math.max(start, c - .85), v = Math.min(end, c + .85);
      f.box(s, u, v, y, h, -.01, .298, K.wall, near ? 11 : 8);
      if (near) {
        const l = Math.max(start, c - .57), r = Math.min(end, c + .57);
        for (const z of [y + .26, y + 4.24]) slab(out, f, l, r, z, z + .46, K.bronze, .332);
        if (j < n) {
          const mid = c + pitch / 2;
          f.box(s, mid - .055, mid + .055, y, h, -.01, .14, K.sash, 11);
        }
      }
    }
  }
  courses(a, f, 61.16, top, 3);
  if (near) for (const y of [45.19, 53.26, 61.16]) {
    slab(out, f, 0, L, y - .024, y + .024, K.joint, .342);
    slab(out, f, 0, L, y - .88, y - .835, K.joint, .342);
  }
}

// The survey includes short fragments of a parapet above each flat
// roof. Join them continuously, mitring the inner edge at every bend.
export function wingRoof(a: Assembly, edges: Plane[], curved: Plane[], y: number) {
  const s = a.out.solids, n = edges.length;
  a.roof(edges.map(f => [f.ax, y, f.az]), roof);
  const inside = edges.map((f, i): V3 => {
    const g = edges[(i + n - 1) % n], d = .71 / (1 + f.nx * g.nx + f.nz * g.nz);
    return [f.ax - (f.nx + g.nx) * d, top, f.az - (f.nz + g.nz) * d];
  });
  for (let i = 0; i < n; i++) {
    const f = edges[i], front = curved.includes(f) ? .196 : 0;
    const b = inside[i], c = inside[(i + 1) % n];
    s.quad(f.p(0, top, front), f.p(f.L, top, front), b, c, K.cap);
    s.quad(c, b, [b[0], y, b[2]], [c[0], y, c[2]], K.joint);
    if (front) for (const [lo, hi] of [[45.24, 47.34], [53.16, 54.93], [60.98, top]])
      slab(a.out, f, 0, f.L, lo, hi, K.wall);
  }
}
