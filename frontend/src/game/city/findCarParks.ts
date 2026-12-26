// Finds the town's car parks: rows of bays that belong to one yard, whose it is, where its mast stands beside the way in and
// where the machine one pays at. For `tools/city/car-parks.ts` and its test only; the game reads the result (`carParks.json`).
import { KIND, PER, SHEET, TILE, type CityIndex, type Roads, type Sheet } from './format';
import { withStations } from './stations';
import { CLOSED } from './traffic/fleet';
import { BAY, park, strips } from './traffic/parking';
import { roll } from './traffic/timetable';

/** numbers a row (x, z of its back edge's end in dm; the way along it × 1000; bays + 64 · whose + 256 · how the wheels are stopped), a mast (x, z in dm, the way it faces in 1/256 turns, whose), a machine (x, z, the way it faces) */
export const ROW = 5, MAST = 4, DESK = 3;
/** whose a yard is: somebody's own, paid by the hour, let by the month */
export const YARD = { own: 0, coin: 1, let: 2 } as const;
export interface CarParks {
  rows: number[];
  masts: number[];
  desks: number[];
}
const CELL = 0.5, N = SHEET / CELL;
/** bays there are at least and at most in a yard with a mast (more: a hospital's, an estate's); how many of a hundred such yards one pays in, how many are let */
const LEAST = 3, MOST = 40, COIN = 0.62, LET = 0.22;

export function findCarParks(index: Pick<CityIndex, 'sheets' | 'tracks'>, roads: Roads, sheet: (name: string) => Sheet): CarParks {
  const out: CarParks = { rows: [], masts: [], desks: [] }, shut = strips(roads, (index.tracks ?? []).map((t) => t.pts), CLOSED);
  /** the way along the nearest street within 14 m */
  const street = (x: number, z: number): [number, number] | null => {
    let best = 196, way: [number, number] | null = null;
    for (const { line: l, level } of roads.streets) if (!level) for (let i = 0; i + 3 < l.length; i += 2) {
      const ax = l[i] / 10, az = l[i + 1] / 10, dx = l[i + 2] / 10 - ax, dz = l[i + 3] / 10 - az, L = dx * dx + dz * dz || 1, f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L)), d = (ax + dx * f - x) ** 2 + (az + dz * f - z) ** 2;
      if (d < best) (best = d), (way = [dx / Math.sqrt(L), dz / Math.sqrt(L)]);
    }
    return way;
  };
  for (const name of index.sheets) {
    const s = withStations(sheet(name)), x0 = s.i * SHEET, z0 = s.j * SHEET;
    /** poles, lamps, signs and trees (m): behind one of them a mast is not read */
    const posts = s.tiles.flatMap((t, k) => (t?.props ?? []).filter((p) => p.level === 0).map((p) => [x0 + (k % PER) * TILE + p.x / 100, z0 + Math.floor(k / PER) * TILE + p.z / 100] as const));
    const hidden = (x: number, z: number) => posts.reduce((n, [a, b]) => Math.max(n, 3 - Math.hypot(a - x, b - z)), 0);
    park(s, null, shut, ({ rows, ground: g, way, taken }) => {
      // ---- the yards: tarred ground without a wall or a fence across it
      const yard = new Int32Array(N * N).fill(-1), at = (x: number, z: number) => Math.floor((z - z0) / CELL) * N + Math.floor((x - x0) / CELL), done: typeof rows[] = [], cells: number[][] = [];
      for (const r of rows) {
        const [x, z, ux, uz] = r, k = at(x + ux * BAY.wide / 2 - uz * 2.7, z + uz * BAY.wide / 2 + ux * 2.7);
        if (yard[k] < 0) {
          const list = [k], id = done.length;
          yard[k] = id;
          for (let i = 0; i < list.length; i++) for (const q of [list[i] - 1, list[i] + 1, list[i] - N, list[i] + N]) if (q >= 0 && q < N * N && yard[q] < 0 && g[q] === KIND.tarred) (yard[q] = id), list.push(q);
          done.push([]), cells.push(list);
        }
        done[yard[k]].push(r);
      }
      done.forEach((own, id) => {
        const bays = own.reduce((n, r) => n + r[4], 0), [sx, sz] = own[0], a = Math.round(10 * sx), b = Math.round(10 * sz), X = (k: number) => x0 + ((k % N) + 0.5) * CELL, Z = (k: number) => z0 + (Math.floor(k / N) + 0.5) * CELL;
        // ---- the way in: where a vehicle comes from the pavement or the road
        let gx = 0, gz = 0, m = 0;
        for (const k of cells[id]) if (way[k] && [k - 1, k + 1, k - N, k + N].some((q) => way[q] && g[q] !== KIND.tarred)) (gx += X(k)), (gz += Z(k)), m++;
        (gx /= m || 1), (gz /= m || 1);
        const dice = roll(a, b, 0x4b1);
        let whose: number = bays >= LEAST && bays <= MOST && m ? (dice < COIN ? YARD.coin : dice < COIN + LET ? YARD.let : YARD.own) : YARD.own;
        /** what lies within r cells of one: the kinds asked for */
        const by = (k: number, r: number, of: (kind: number) => boolean) => { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (of(g[k + v * N + u])) return true; return false; };
        const edge = (k: number) => { const u = k % N, v = Math.floor(k / N); return u < 4 || v < 4 || u > N - 5 || v > N - 5; }, free = (k: number) => !edge(k) && !taken[k] && [-1, 1, -N, N, -N - 1, 1 - N, N - 1, N + 1].every((q) => taken[k + q] !== 2);
        const solid = (kind: number) => kind >= 100, walk = (kind: number) => kind === KIND.pavement || kind === KIND.road;
        if (whose !== YARD.own) {
          // ---- the mast: a metre inside the edge, beside a wall or a fence, where nobody drives
          const list: [number, number][] = [];
          for (const k of cells[id]) if (free(k) && by(k, 2, walk) && !by(k, 1, walk) && !by(k, 1, solid)) list.push([0.4 * Math.hypot(X(k) - gx, Z(k) - gz) + (by(k, 3, solid) ? 0 : 5) + (way[k] ? 3 : 0) + 4 * hidden(X(k), Z(k)), k]);
          let mast = -1, near: [number, number] | null = null;
          for (const [, k] of list.sort((c, d) => c[0] - d[0]).slice(0, 12)) if ((near = street(X(k), Z(k)))) { mast = k; break; }
          if (!near) whose = YARD.own;
          else {
            const facing = (x: number, z: number) => ((Math.round((Math.atan2(x, z) / Math.PI) * 128) % 256) + 256) % 256;
            // (one sees the mast coming along the street; the board of a yard let by the month looks at the street)
            let wx = 0, wz = 0;
            for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) if (walk(g[mast + v * N + u])) (wx += u), (wz += v);
            out.masts.push(Math.round(10 * X(mast)), Math.round(10 * Z(mast)), whose === YARD.coin ? facing(near[0], near[1]) : facing(wx, wz), whose);
            // ---- the machine: its back to a wall, a fence or the yard's edge, as near to the way in as can be
            let far = 40, desk = -1;
            if (whose === YARD.coin) for (const k of cells[id]) if (free(k) && !way[k] && by(k, 2, (q) => q !== KIND.tarred) && !by(k, 1, (q) => q !== KIND.tarred) && !by(k, 3, walk)) {
              const d = Math.hypot(X(k) - gx, Z(k) - gz);
              if (d < far && Math.hypot(X(k) - X(mast), Z(k) - Z(mast)) > 2) (far = d), (desk = k);
            }
            if (desk >= 0) {
              let nx = 0, nz = 0;
              for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (g[desk + v * N + u] !== KIND.tarred) { const l = Math.hypot(u, v) || 1; (nx -= u / l), (nz -= v / l); }
              if (Math.hypot(nx, nz) > 1) out.desks.push(Math.round(10 * X(desk)), Math.round(10 * Z(desk)), facing(nx, nz));
            }
          }
        }
        const stops = Math.floor(3 * roll(a, b, 0x91d));
        if (whose !== YARD.own) for (const [x, z, ux, uz, n] of own) for (let k = 0; k < n; k += 60) out.rows.push(Math.round(10 * (x + ux * BAY.wide * k)), Math.round(10 * (z + uz * BAY.wide * k)), Math.round(1000 * ux), Math.round(1000 * uz), Math.min(60, n - k) + 64 * whose + 256 * stops);
      });
    });
  }
  return out;
}
