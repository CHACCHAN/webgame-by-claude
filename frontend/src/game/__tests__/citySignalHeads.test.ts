import { describe, expect, it } from 'vitest';
import { PROP, signalP } from '../city/format';
import { signal, walkSignal } from '../city/furniture';
import { Walls } from '../city/houses';
import { Solids, STUFF, Wires } from '../city/mesh';
import type { StreetOut } from '../city/street';

// Measure the finished geometry in the frame of a post. The right
// of the arm is +x, facing the approach is +z. Use a real controller
// with the high bit set, from 四谷四丁目.
function make(fine: boolean, walk: boolean, reach = 5, a = 70 * Math.PI / 128) {
  const o: StreetOut = {
    tall: new Solids(!fine), low: new Solids(!fine), faces: new Walls(), wires: new Wires(),
    lamps: [], posts: [], boards: { guides: [], plates: [] }, fine,
  };
  const x = 120.82, z = 5.13, y = 33.109;
  const t = walk ? PROP.walkSignal : PROP.signal, p = signalP(345, walk ? 1 : 0, reach);
  (walk ? walkSignal : signal)(o, { x, z, y, a, t, p }, 901);
  const { attributes: { position, look }, index } = o.tall.buffers();
  const P = position.array, L = look.array, c = Math.cos(a), s = Math.sin(a);
  const vertices = Array.from({ length: P.length / 3 }, (_, i) => {
    const u = P[3 * i] - x, v = P[3 * i + 2] - z;
    return [c * u - s * v, P[3 * i + 1] - y, s * u + c * v,
      ...L.slice(4 * i, 4 * i + 4)];
  });
  const triangles = Array.from({ length: index.length / 3 }, (_, i) =>
    [0, 1, 2].map((k) => vertices[index[3 * i + k]]));
  return { triangles, vertices, posts: o.posts };
}

// Positive twice-area in two local axes, preserving winding.
const det = ([a, b, c]: number[][], i: number, j: number) =>
  (b[i] - a[i]) * (c[j] - a[j]) - (b[j] - a[j]) * (c[i] - a[i]);

describe.each([false, true])('signals at Yotsuya, fine=%s', (fine) => {
  it('closes both tilted tube ends for every reach', () => {
    for (let reach = 1; reach <= 7; reach++) {
      const { triangles } = make(fine, false, reach, reach * .87);
      const x = reach + .4, n = fine ? 8 : 6;
      for (const y of [5.45, 5.9]) {
        const lid = triangles.filter((q) => q.every(([u, h, v]) =>
          Math.abs(Math.hypot(u - x, h - y, v) - .03) < .00002 &&
          Math.abs(u - x + .12 / x * (h - y)) < .00002));
        const area = lid.reduce((sum, q) => sum + det(q, 1, 2) / 2, 0);
        expect(lid).toHaveLength(n - 2);
        expect(area).toBeCloseTo(.5 * n * .03 ** 2 * Math.sin(2 * Math.PI / n) * x / Math.hypot(x, .12), 5);
      }
    }
  });

  it.each([false, true])('fits the full octagonal bottom of the case, walking=%s', (walk) => {
    const { triangles } = make(fine, walk, walk ? 0 : 5);
    const [h, w, d, r] = walk ? [2.42, .37, .09, .025] : [5.465, 1.16, .1, .03];
    const floor = triangles.filter((q) => q.every(([, y]) => Math.abs(y - h) < .00001));
    expect(floor).toHaveLength(6);
    expect(floor.every((q) => det(q, 0, 2) > 0)).toBe(true);
    expect(floor.reduce((a, q) => a + det(q, 0, 2) / 2, 0)).toBeCloseTo(w * d - 2 * r * r, 5);
  });

  it('keeps the dark interior, the 4 mm return and the field of view below each hood', () => {
    const { triangles } = make(fine, false);
    const n = fine ? 16 : 9;
    for (const x of [4.29, 4.65, 5.01]) {
      const shell = triangles.filter((q) => q.every(([r, y, v, , , , material]) =>
        material !== STUFF.signal && v > .1049 && v < .2351 && Math.abs(y - 5.67) < .18 && Math.abs(r - x) < .17));
      const edges = new Map<string, number>();
      let inside = 0, outside = 0, rim = 0;
      for (const q of shell) {
        const [a, b, c] = q;
        const radial = (p: number[]) => Math.hypot(p[0] - x, p[1] - 5.67 + (p[2] > .106 ? .02 : 0));
        const radius = q.map(radial);
        const outward = det(q, 1, 2) * (a[0] - x) + det(q, 2, 0) * (a[1] - 5.67 + (a[2] > .106 ? .02 : 0));
        if (radius.every((r) => Math.abs(r - .167) < .00002)) {
          if (outward > 0 && a[3] > 100) outside++;
        } else if (radius.every((r) => Math.abs(r - .163) < .00002)) {
          if (outward < 0 && a[3] < 80) inside++;
        } else if (q.every((v) => v[2] > .106) && det(q, 0, 1) > 0) rim++;
        // Every exposed edge must meet another face in reverse.
        const key = (v: number[]) => v.slice(0, 3).join(',');
        for (const [p, r] of [[a, b], [b, c], [c, a]]) {
          if (p[2] < .106 && r[2] < .106) continue;
          const u = key(p), v = key(r), id = u < v ? u + '/' + v : v + '/' + u;
          edges.set(id, (edges.get(id) ?? 0) + (u < v ? 1 : -1));
        }
      }
      expect({ inside, outside, rim }).toEqual({ inside: n * 2, outside: n * 2, rim: n * 2 });
      expect(shell).toHaveLength(6 * n + 4);
      expect([...edges.values()].every((v) => v === 0)).toBe(true);
    }
  });

  it('ties the zero-reach head to its pole above and below the lens centres', () => {
    const { triangles } = make(fine, false, 0, 138 * Math.PI / 128);
    for (const h of [5.55, 5.79]) {
      const rails = triangles.filter((q) => q.every(([, y]) => Math.abs(y - h) < .03) &&
        q.some(([x, , z]) => x < .06 && Math.hypot(x, z) < .07) &&
        q.some(([x]) => x > 1.11));
      expect(rails.length).toBeGreaterThanOrEqual(8);
      // Front of the rail runs into the back of the case (z=5 mm).
      expect(rails.some((q) => q.every(([, , z]) => z > .005 && z < .04))).toBe(true);
    }
  });

  it.each([false, true])('keeps a clear cone below each lit centre, walking=%s', (walk) => {
    // Project from a 100 mm square in the centre up to 45° to either
    // side and down to 60° (45° for pedestrians). Include the corner
    // rays: tan(pitch) / cos(yaw). Clip against all five planes so
    // a facet passing outside a corner does not hide the square.
    const { triangles } = make(fine, walk, walk ? 0 : 5);
    const face = walk ? .2 : .112, slope = walk ? Math.SQRT2 : Math.sqrt(6);
    const front = triangles.filter((q) => q.some(([, , z]) => z > face + .00002));
    expect(front.length).toBeGreaterThan(0);
    for (const [u, h] of walk ? [[0, 2.99], [0, 2.62]] : [[4.29, 5.67], [4.65, 5.67], [5.01, 5.67]]) {
      const distances = [
        ([, , z]: number[]) => z - face,
        ([x, , z]: number[]) => .05 + z - face - (x - u),
        ([x, , z]: number[]) => .05 + z - face + (x - u),
        ([, y]: number[]) => .05 - (y - h),
        ([, y, z]: number[]) => .05 + slope * (z - face) + (y - h),
      ];
      const inWay = front.filter((q) => {
        for (const d of distances) {
          q = q.flatMap((a, i) => {
            const b = q[(i + 1) % q.length], x = d(a), y = d(b), inside = x >= 0 ? [a] : [];
            if ((x >= 0) !== (y >= 0)) inside.push(a.slice(0, 3).map((v, j) => v + (b[j] - v) * (x / (x - y))));
            return inside;
          });
          if (!q.length) return false;
        }
        return true;
      });
      expect(inWay).toHaveLength(0);
    }
  });

  it.each([false, true])('preserves the poles, lamp centres and controller, walking=%s', (walk) => {
    const { vertices, posts } = make(fine, walk, walk ? 0 : 5);
    expect(posts).toEqual([120.82, 5.13, walk ? .07 : .12, walk ? 3 : 6]);
    const lamps = vertices.filter((v) => v[6] === STUFF.signal);
    expect(lamps).toHaveLength(walk ? 8 : 12);
    for (const [x, y, z, r, g, b] of lamps) {
      const which = b >> 5;
      expect(r + 256 * (g >> 5)).toBe(345);
      expect((g >> 4) & 1).toBe(+walk);
      const side = walk ? .3 : .33, u = walk ? 0 : 4.29 + .36 * which;
      const h = walk ? (which === 3 ? 2.62 : 2.99) : 5.67;
      expect(x).toBeCloseTo(u + ((b & 31) === 1 ? -.5 : .5) * side, 4);
      expect(y).toBeCloseTo(h + ((g & 15) === 1 ? -.5 : .5) * side, 4);
      expect(z).toBeCloseTo(walk ? .2 : .112, 4);
    }
  });
});
