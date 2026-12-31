import type { Buffers } from '../../src/game/city/mesh';

// Collect rising faces from the emitted buffers around the store, then
// cast down through both the stone and the original terrain separately.
export function surface(mesh: Buffers, origin: number,
                        near: (l: number, r: number, m: number, n: number) => boolean) {
  const p = mesh.attributes.position.array, ix = mesh.drawIndex ?? mesh.index;
  const parts: number[][] = [];
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    if (Math.min(p[a + 1], p[b + 1], p[c + 1]) > 39) continue;
    const l = origin + Math.min(p[a], p[b], p[c]), r = origin + Math.max(p[a], p[b], p[c]);
    const m = 768 + Math.min(p[a + 2], p[b + 2], p[c + 2]), n = 768 + Math.max(p[a + 2], p[b + 2], p[c + 2]);
    const u = p[b] - p[a], v = p[b + 2] - p[a + 2], h = p[c] - p[a], k = p[c + 2] - p[a + 2];
    const det = u * k - v * h;
    if (det >= -1e-7) continue;
    if (near(l, r, m, n)) parts.push([a, b, c, u, v, h, k, det, l, r, m, n]);
  }
  return (x: number, z: number) => {
    let peak = -Infinity;
    for (const t of parts) {
      if (x < t[8] || x > t[9] || z < t[10] || z > t[11]) continue;
      const [a, b, c, u, v, h, k, det] = t;
      const dx = x - origin - p[a], dz = z - 768 - p[a + 2];
      const f = (dx * k - dz * h) / det, g = (u * dz - v * dx) / det;
      if (f < -1e-6 || g < -1e-6 || f + g > 1.000001) continue;
      const y = p[a + 1] + f * (p[b + 1] - p[a + 1]) + g * (p[c + 1] - p[a + 1]);
      if (y < 39) peak = Math.max(peak, y);
    }
    return peak;
  };
}
