// The shapes the things in the street are put together from, besides the plain boxes and tubes of `Solids`: bars, discs, boxes with
// rounded edges (the light runs along such an edge: a box without one looks cut from paper), things turned on a lathe. DOM-free.
import type { Paint, Solids, V3 } from './mesh';

/** a round bar between two points, `n` sides, no caps */
export function bar(out: Solids, a: V3, b: V3, r0: number, r1: number, n: number, c: Paint) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz);
  if (l < 1e-3) return;
  n = out.sides(n);
  const ux = dx / l, uy = dy / l, uz = dz / l, s = Math.abs(uy) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let px = uy * s[2] - uz * s[1], py = uz * s[0] - ux * s[2], pz = ux * s[1] - uy * s[0];
  const pl = Math.hypot(px, py, pz);
  (px /= pl), (py /= pl), (pz /= pl);
  const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px, o = out.count;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, k = Math.cos(t), m = Math.sin(t), nx = px * k + qx * m, ny = py * k + qy * m, nz = pz * k + qz * m;
    out.vertex(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, c);
    out.vertex(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, c);
  }
  for (let i = 0; i < n; i++) {
    const k = o + 2 * i;
    out.index.push3(k, k + 2, k + 1);
    out.index.push3(k + 1, k + 2, k + 3);
  }
}
/** a bar through several places: a bent pipe, a cable */
export function pipe(out: Solids, p: readonly V3[], r: number, n: number, c: Paint) {
  for (let i = 0; i + 1 < p.length; i++) bar(out, p[i], p[i + 1], r, r, n, c);
}
/** a cable from a to b that hangs down `sag` in its middle */
export function slack(out: Solids, a: V3, b: V3, sag: number, r: number, k: number, c: Paint) {
  pipe(out, Array.from({ length: k + 1 }, (_, i): V3 => { const t = i / k; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }), r, 4, c);
}

/** a disc facing (s, c), `r` across half */
export function disc(out: Solids, x: number, y: number, z: number, s: number, c: number, r: number, n: number, col: Paint) {
  const m = out.vertex(x, y, z, s, 0, c, col), o = out.count;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, u = Math.cos(t) * r;
    out.vertex(x + c * u, y + Math.sin(t) * r, z - s * u, s, 0, c, col);
  }
  for (let i = 0; i < n; i++) out.index.push3(m, o + i, o + i + 1);
}

/**
 * An upright box with rounded edges: its middle (x, z), from y0 to y1, `w` along (dx, dz), `d` across, its upright edges `r` round, the
 * upper ones `top`; `cap` false leaves the lid off.
 */
export function rounded(out: Solids, x: number, z: number, y0: number, y1: number, w: number, d: number, dx: number, dz: number, r: number, c: Paint, top = r, cap = true) {
  const W = w / 2 - r, D = d / 2 - r, P: [number, number, number, number][] = [], o = out.count;
  for (const [i, j, n0, n1] of [[1, -1, [0, -1], [1, 0]], [1, 1, [1, 0], [0, 1]], [-1, 1, [0, 1], [-1, 0]], [-1, -1, [-1, 0], [0, -1]]] as const) for (const n of [n0, n1]) P.push([i * W + n[0] * r, j * D + n[1] * r, n[0], n[1]]);
  P.push(P[0]);
  const rings: [number, number, number][] = cap ? [[y0, 0, 0], [y1 - top, 0, 0], [y1, top, 1]] : [[y0, 0, 0], [y1, 0, 0]], m = rings.length;
  for (const [a, b, na, nb] of P) for (const [y, inset, up] of rings) {
    const p = a - na * inset, q = b - nb * inset, k = 1 - up;
    out.vertex(x + dx * p - dz * q, y, z + dz * p + dx * q, (dx * na - dz * nb) * k, up, (dz * na + dx * nb) * k, c);
  }
  for (let i = 0; i < 8; i++) for (let j = 0; j + 1 < m; j++) {
    const k = o + m * i + j;
    out.index.push3(k, k + 1, k + m), out.index.push3(k + 1, k + m + 1, k + m);
  }
  if (!cap) return;
  const mid = out.vertex(x, y1, z, 0, 1, 0, c);
  for (let i = 0; i < 8; i++) out.index.push3(mid, o + m * (i + 1) + 2, o + m * i + 2);
}

/** something turned on a lathe: round (x, z), through these heights and radii, `n` sides */
export function turned(out: Solids, x: number, z: number, profile: readonly (readonly [number, number])[], n: number, c: Paint) {
  n = out.sides(n);
  for (let k = 0; k + 1 < profile.length; k++) {
    const [y0, r0] = profile[k], [y1, r1] = profile[k + 1], o = out.count, dy = y1 - y0, dr = r0 - r1, l = Math.hypot(dy, dr) || 1;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, a = Math.cos(t), b = Math.sin(t);
      out.vertex(x + a * r0, y0, z + b * r0, (a * dy) / l, dr / l, (b * dy) / l, c), out.vertex(x + a * r1, y1, z + b * r1, (a * dy) / l, dr / l, (b * dy) / l, c);
    }
    for (let i = 0; i < n; i++) {
      const j = o + 2 * i;
      out.index.push3(j, j + 1, j + 2), out.index.push3(j + 1, j + 3, j + 2);
    }
  }
}
