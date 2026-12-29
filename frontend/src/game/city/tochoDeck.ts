// The two curved margins of the passage over Fureai-dori.
// The survey gives heights of 4.0 and 2.7 m, both lower than the open
// space beneath an elevated building. Drawing those as separate houses
// puts the top of the west deck through the roofs of passing trucks.
import { ears, paint, STUFF, type Solids, type V3 } from './mesh';

/** Match the soffit of the long span. Use its surveyed outlines on
 * either side, with a solid coping along the free edge of each slab. */
export function addTochoDeck(s: Solids, p: number[]) {
  const n = p.length / 2, t = ears(p), o = s.count;
  const foot = 46.2, floor = foot + .63, rail = floor + 1;
  const soffit = paint('#989693', STUFF.concrete, .8), surface = paint('#99958c', STUFF.tile);
  const wall = paint('#aeaba4', STUFF.concrete), cap = paint('#86898a', STUFF.metal);
  const inner = paint('#827f79', STUFF.concrete);
  for (let i = 0; i < n; i++) s.vertex(p[2 * i], foot, p[2 * i + 1], 0, -1, 0, soffit);
  for (let i = 0; i < n; i++) s.vertex(p[2 * i], floor, p[2 * i + 1], 0, 1, 0, surface);
  for (let q = 0; q < t.length; q += 3) {
    const a = o + t[q], b = o + t[q + 1], c = o + t[q + 2];
    s.index.push3(a, b, c);
    s.index.push3(a + n, c + n, b + n);
  }
  // Bisect each plan angle for a continuous 20 cm inward return.
  const edge = (i: number) => {
    const j = (i + 1) % n;
    const x = p[2 * j] - p[2 * i], z = p[2 * j + 1] - p[2 * i + 1], w = Math.hypot(x, z);
    return { x: -z / w, z: x / w, w };
  };
  const at = (i: number, y: number, inside = false): V3 => {
    const a = edge((i + n - 1) % n), b = edge(i);
    const f = inside ? .2 / (1 + a.x * b.x + a.z * b.z) : 0;
    return [p[2 * i] + f * (a.x + b.x), y, p[2 * i + 1] + f * (a.z + b.z)];
  };
  for (let i = 0; i < n; i++) {
    // The long chord terminates against the passage itself.
    const j = (i + 1) % n, { x, z, w } = edge(i);
    if (w > 25) {
      // The centimetre-rounded outlines differ by up to 9.85 mm where
      // the two soffits meet. Cover the joint on both viewing distances.
      const mx = (p[2 * i] + p[2 * j]) / 2, mz = (p[2 * i + 1] + p[2 * j + 1]) / 2;
      s.box(mx, mz, foot - .03, floor + .012, w + .06, .12, z, -x, inner, 63);
      continue;
    }
    s.quad(at(i, foot), at(i, rail), at(j, rail), at(j, foot), wall);
    s.quad(at(i, rail), at(i, rail, true), at(j, rail, true), at(j, rail), cap);
    s.quad(at(i, floor, true), at(j, floor, true), at(j, rail, true), at(i, rail, true), inner);
  }
}
