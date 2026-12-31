// Intersections of the generated tactile paving and carriageway with
// sections normal to the north wall. Include both sides of x = -1024.
import { KIND } from '../../src/game/city/format';
import type { Buffers } from '../../src/game/city/mesh';
import { MARK } from '../../src/game/city/paving';
import type { Plane } from '../../src/game/city/shops';

type Mark = 'kerb' | 'guide' | 'warning';
type Side = { a: number; b: number; min: number; max: number; mark: Mark };

export function rowsOf(f: Plane) {
  const rows: Side[] = [];
  function add(g: Buffers, solid: number, origin: number) {
    const { position, area } = g.attributes;
    const p = position.array, ix = g.index;
    function local(k: number) {
      const x = origin + p[3 * k] + 1152 - f.bx, z = p[3 * k + 2] - f.bz;
      return [f.rx * x + f.rz * z, f.nx * x + f.nz * z];
    }
    for (let i = 0; i < ix.length; i += 3) {
      const j = ix[i], s = area.array[4 * j + 1];
      let mark: Mark;
      if (p[3 * j + 1] > 38.5 || p[3 * j + 1] < 35.3) continue;
      if (i >= ix.length - solid && area.array[4 * j] === KIND.road) mark = 'kerb';
      else if (s === MARK.guide) mark = 'guide';
      else if (s === MARK.warn || s === MARK.zebra || s === MARK.stripe) mark = 'warning';
      else continue;
      const t = [local(j), local(ix[i + 1]), local(ix[i + 2])];
      if (!t.some(p => p[1] >= 0) || !t.some(p => p[1] < 5)) continue;
      for (let k = 0; k < 3; k++) {
        const [u, v] = t[k], [x, d] = t[(k + 1) % 3];
        const min = Math.min(u, x), max = Math.max(u, x);
        if (min === max || min > f.L + 2 || max < -2) continue;
        const a = (d - v) / (x - u);
        rows.push({ min, max, a, b: v - a * u, mark });
      }
    }
  }
  function at(u: number) {
    let kerb = Infinity, inner = Infinity, outer = -Infinity, warn = Infinity;
    for (const r of rows) {
      if (u < r.min || u > r.max) continue;
      const v = r.a * u + r.b;
      if (v < 0 || v > 6) continue;
      if (r.mark === 'kerb') kerb = Math.min(kerb, v);
      if (r.mark === 'warning') warn = Math.min(warn, v);
      if (r.mark === 'guide') {
        inner = Math.min(inner, v);
        outer = Math.max(outer, v);
      }
    }
    return { kerb, inner, outer, warn };
  }
  return { add, at };
}
