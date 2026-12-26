// The wires from the street's poles into the houses (引込線): one of power from under the cross arms, one of the telephone's from
// its cable, each to a hook on the wall that looks at the pole. Never through another house, never lower than 4.5 m on the
// way over a street. DOM-free, runs in the city's workers.
import { Dice, type V3, type Wires } from '../mesh';
import { PART, type Relief } from './parts';

/** numbers of a hook's place: x, y, z, the way its wall faces (nx, nz), the wall's other end (x, z), how far down its cable goes on the wall here and there (y) */
export const HOOK = 9;
/** m from which a pole reaches a house */
const REACH = 22;
const TUBES = ['#d6d2c4', '#a9aba8', '#8c8f8e', '#6a5a4c'];

type Built = readonly { ring: ArrayLike<number>; base: number; height: number }[];
/** does the way from a to b, `y` m high at its lowest, meet one of these houses? */
export function inTheWay(buildings: Built): (ax: number, az: number, bx: number, bz: number, y: number) => boolean {
  const boxes = buildings.map((b) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < b.ring.length; i += 2) (x0 = Math.min(x0, b.ring[i] / 100)), (x1 = Math.max(x1, b.ring[i] / 100)), (z0 = Math.min(z0, b.ring[i + 1] / 100)), (z1 = Math.max(z1, b.ring[i + 1] / 100));
    return [x0, z0, x1, z1, (b.base + b.height) / 10];
  });
  return (ax, az, bx, bz, y) => boxes.some(([x0, z0, x1, z1, top], k) => {
    if (top < y - 0.2 || Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(az, bz) < z0 || Math.min(az, bz) > z1) return false;
    const q = buildings[k].ring, n = q.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, cx = q[2 * i] / 100, cz = q[2 * i + 1] / 100, dx = q[2 * j] / 100, dz = q[2 * j + 1] / 100;
      const s = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), t = (bx - ax) * (dz - az) - (bz - az) * (dx - ax), u = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), v = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
      if (s * t < 0 && u * v < 0) return true;
    }
    return false;
  });
}

export function drops(r: Relief, wires: Wires, hooks: readonly number[], poles: readonly (readonly number[])[], buildings: Built) {
  const meets = inTheWay(buildings);
  const load = new Map<number, number>();
  for (let i = 0; i + HOOK <= hooks.length; i += HOOK) {
    const [x0, y, z0, nx, nz, x1, z1, y0, y1] = hooks.slice(i, i + HOOK), d = new Dice(Math.round(x0 * 31 + z0 * 17));
    let best: { p: number; x: number; z: number; low: number } | null = null, least = REACH;
    for (const [p, q] of poles.entries()) for (const [x, z, low] of [[x0, z0, y0], [x1, z1, y1]]) {
      const ox = q[0] - x, oz = q[2] - z, L = Math.hypot(ox, oz);
      if (L < 2.2 || L > least || (ox * nx + oz * nz) / L < 0.12 || (load.get(p) ?? 0) > 9 || q[1] + 5.9 < y - 2.5) continue;
      if (meets(x + nx * 0.15, z + nz * 0.15, q[0], q[2], y)) continue;
      (least = L), (best = { p, x, z, low });
    }
    if (!best) continue;
    load.set(best.p, (load.get(best.p) ?? 0) + 1);
    const q = poles[best.p], { x, z, low } = best, L = least, h = Math.atan2(nx, nz);
    r.put(PART.hook, x, y, z, h, { dirt: 0.3 });
    const n = Math.max(1, Math.round((y - 0.06 - low) / 1.5)), size = (y - 0.06 - low) / n, tint = d.pick(TUBES);
    for (let k = 0; k < n; k++) r.put(PART.conduit, x, low + k * size, z, h, { sy: size, tint, dirt: 0.3 });
    r.put(PART.pull, x, low - 0.1, z, h, { tint, dirt: 0.3 });
    // (it leaves the pole beside the arms, on the house's side)
    const line = (from: number, dy: number, out: number, w: number) => {
      const N = L > 12 ? 7 : 5, sag = L * L * 0.0016, a: V3 = [x + nx * out, y + dy, z + nz * out], b: V3 = [q[0] - ((q[0] - x) / L) * 0.16, q[1] + from, q[2] - ((q[2] - z) / L) * 0.16];
      wires.line(Array.from({ length: N + 1 }, (_, j): V3 => {
        const t = j / N;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      }), w);
    };
    line(8.7 + d.range(-0.4, 0.4), 0.05, 0.11, 0.012), line(5.95 + d.range(-0.1, 0.1), -0.03, 0.08, 0.006);
    if (d.chance(0.5)) line(6.05, -0.02, 0.09, 0.005);
  }
}
