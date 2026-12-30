// Where people cross the kerb is let down: at a zebra crossing the pavement comes down to the carriageway but for two
// centimetres one feels with a stick, over a metre and a half of its depth, and the kerb's stones slope to both sides of it.
// And where one drives over the pavement into a car park: there five centimetres stay (the lowered kerb of a 車両乗入部).
// Told from the crossings painted in a tile and from its tarred yards: the borders with the points a slope needs, the points
// behind the kerb where it begins, and how far down the pavement is at a place. The drawn ground, the wheels and the people all take it from the
// triangles (`ground.ts`). (DOM-free: the city's workers.)
import { KIND, LEVEL, TILE, type Border, type Tile } from './format';
import { NEAR, type GroundOptions } from './ground';
import { keepNarukoProfile, narukoMouth } from './narukoVerge';
import { groundOfTile } from './traffic/parking';

const SIDE = TILE * 100;
/** cm: how deep the slope is, how long the kerb's own slope beside the crossing, how far apart its points at most */
const DEEP = 150, SLOPE = 80, STEP = 150;
/** … how far beyond the paint's ends a kerb counts as the crossing's, and how much of the crossing's width is level */
const REACH = 300, INSET = 10;
/**
 * A drive (cm): how wide at least and at most, one in how much of a yard's front, how deep the pavement before it may be and how much of
 * the yard must lie open behind; how far down it comes (of what a crossing does); how far from a crossing
 */
const DRIVE = { least: 350, most: 520, every: 2400, deep: 700, yard: 400, down: 0.77, apart: 300 };

export interface Drops {
  /** the tile's borders, with points where the slopes begin and end */
  borders: Border[];
  /** x, z (cm) behind the kerbs, where the slopes begin */
  points: number[];
  /** 0 … 1 how far down a pavement or an island is there */
  at(x: number, z: number): number;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const apart = (x: number, z: number, s: readonly number[]) => {
  const ex = s[2] - s[0], ez = s[3] - s[1], t = clamp(((x - s[0]) * ex + (z - s[1]) * ez) / (ex * ex + ez * ez || 1));
  return Math.hypot(x - s[0] - ex * t, z - s[1] - ez * t);
};
const turn = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
/** whether the way a → b crosses the way c → d */
const crosses = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) =>
  turn(ax, az, bx, bz, cx, cz) > 0 !== turn(ax, az, bx, bz, dx, dz) > 0 && turn(cx, cz, dx, dz, ax, az) > 0 !== turn(cx, cz, dx, dz, bx, bz) > 0;
const walked = (k: number) => k === KIND.pavement || k === KIND.island;

/** a place where kerbs are let down: its middle, the way over them and along them, half of its width, how far the kerbs are at most, how far down */
interface Spot { x: number; z: number; cx: number; cz: number; ax: number; az: number; half: number; far: number; down: number; kerbs: number[][] }

/** what `kerbDrops` reads of a tile; without the rest of it there are no drives */
type Told = Pick<Tile, 'borders' | 'bars'> & Partial<Tile>;

/** how the ground of a tile near the player is laid out */
export const letDown = (tile: Told): GroundOptions => ({ ...NEAR, drops: kerbDrops(tile) });

/** where one drives over the pavement into a tarred yard: nothing stands at the kerb there, on the pavement or in the yard behind it */
export function drives(tile: Tile): Spot[] {
  const out: Spot[] = [], kerbs = tile.borders.filter((b) => !b.y && (b.left === KIND.road ? b.right : b.right === KIND.road ? b.left : -1) === KIND.pavement);
  if (!kerbs.length || !tile.borders.some((b) => b.left === KIND.tarred || b.right === KIND.tarred)) return out;
  const { g, n, cell } = groundOfTile(tile), at = (x: number, z: number) => (x < 0 || z < 0 || x >= SIDE || z >= SIDE ? KIND.void : g[Math.floor(z / cell) * n + Math.floor(x / cell)]);
  const open = (x: number, z: number, nx: number, nz: number) => {
    let d = 30, k: number = KIND.pavement;
    // (the cells know the kerb to half a metre)
    while (d < 60 && at(x + nx * d, z + nz * d) === KIND.road) d += 15;
    for (; d < DRIVE.deep && (k = at(x + nx * d, z + nz * d)) === KIND.pavement; d += 25);
    if (k !== KIND.tarred) return false;
    for (const e = d + DRIVE.yard; d < e; d += 25) if (at(x + nx * d, z + nz * d) !== KIND.tarred) return false;
    return true;
  };
  for (const b of kerbs) {
    const road = b.left === KIND.road ? 1 : -1, m = b.pts.length / 2;
    /** the open places along the kerb so far, one every half metre: x, z, the way behind it */
    let row: number[][] = [];
    const end = () => {
      const L = row.length * 50, some = Math.max(1, Math.round(L / DRIVE.every)), wide = Math.min(DRIVE.most, L - 50);
      if (wide >= DRIVE.least) for (let k = 0; k < some; k++) {
        const [x, z, nx, nz] = row[Math.floor(((k + 0.5) / some) * row.length)];
        // (not into a bend, where the kerb leaves the line it is measured by)
        if (row.some((r) => Math.hypot(r[0] - x, r[1] - z) < wide / 2 && r[2] * nx + r[3] * nz < 0.94)) continue;
        out.push({ x, z, cx: nx, cz: nz, ax: -nz, az: nx, half: wide / 2, far: 60, down: DRIVE.down, kerbs: [] });
      }
      row = [];
    };
    for (let i = 0; i < (b.closed ? m : m - 1); i++) {
      const j = (i + 1) % m, x0 = b.pts[2 * i], z0 = b.pts[2 * i + 1], ex = b.pts[2 * j] - x0, ez = b.pts[2 * j + 1] - z0, L = Math.hypot(ex, ez);
      if (L < 1) continue;
      const nx = (ez / L) * -road, nz = (-ex / L) * -road;
      for (let s = Math.min(25, L / 2); s < L; s += 50) {
        const x = x0 + (ex * s) / L, z = z0 + (ez * s) / L;
        if (open(x, z, nx, nz)) row.push([x, z, nx, nz]);
        else end();
      }
    }
    end();
  }
  return out;
}

export function kerbDrops(tile: Told): Drops | null {
  const spots = tile.bars.filter((b) => b.zebra && b.level === LEVEL.ground).map((b): Spot => {
    const a = (b.a / 128) * Math.PI;
    return { x: b.x, z: b.z, cx: -Math.cos(a), cz: Math.sin(a), ax: Math.sin(a), az: Math.cos(a), half: b.l / 2 + 20, far: b.w / 2 + REACH, down: 1, kerbs: [] };
  });
  if (tile.buildings && tile.props && tile.runs) {
    const own = drives(tile as Tile), n = spots.length;
    for (const d of own) if (!spots.slice(0, n).some((s) => Math.abs((d.x - s.x) * s.ax + (d.z - s.z) * s.az) < s.half + d.half + 2 * SLOPE + DRIVE.apart && Math.abs((d.x - s.x) * s.cx + (d.z - s.z) * s.cz) < s.far + 100)) spots.push(d);
  }
  const mouth = narukoMouth(tile);
  if (mouth) spots.push({ ...mouth, down: DRIVE.down, kerbs: [] });
  if (!spots.length) return null;
  let any = false;
  const points: number[] = [], stood: number[][] = [];
  const borders = tile.borders.map((b): Border => {
    const road = b.left === KIND.road ? 1 : b.right === KIND.road ? -1 : 0;
    if (!road || !walked(road > 0 ? b.right : b.left) || b.y) return b;
    const pts: number[] = [], n = b.pts.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = b.pts[2 * i], z0 = b.pts[2 * i + 1], x1 = b.pts[2 * j], z1 = b.pts[2 * j + 1], L = Math.hypot(x1 - x0, z1 - z0);
      pts.push(x0, z0);
      if ((j === 0 && !b.closed) || L < 1) continue;
      const cuts: number[] = [];
      for (const s of spots) {
        const a0 = (x0 - s.x) * s.ax + (z0 - s.z) * s.az, a1 = (x1 - s.x) * s.ax + (z1 - s.z) * s.az, c0 = (x0 - s.x) * s.cx + (z0 - s.z) * s.cz, c1 = (x1 - s.x) * s.cx + (z1 - s.z) * s.cz;
        // (the part of this piece of kerb that lies in the crossing's strip)
        let t0 = 0, t1 = 1;
        for (const [p, q, m] of [[a0, a1, s.half + SLOPE], [c0, c1, s.far]]) {
          if (Math.abs(q - p) < 1e-6) {
            if (Math.abs(p) > m) t1 = -1;
            continue;
          }
          const u = (-m - p) / (q - p), v = (m - p) / (q - p);
          (t0 = Math.max(t0, Math.min(u, v))), (t1 = Math.min(t1, Math.max(u, v)));
        }
        if (t1 <= t0) continue;
        any = true;
        s.kerbs.push([x0, z0, x1, z1]);
        cuts.push(t0, t1);
        if (Math.abs(a1 - a0) > 1) for (const m of [-s.half + INSET, s.half - INSET]) cuts.push((m - a0) / (a1 - a0));
        for (let k = 1, parts = Math.ceil(((t1 - t0) * L) / STEP); k < parts; k++) cuts.push(t0 + ((t1 - t0) * k) / parts);
      }
      let last = 0;
      const nx = ((z1 - z0) / L) * -road, nz = (-(x1 - x0) / L) * -road;
      if (cuts.length) stood.push([x0, z0, nx, nz]);
      for (const t of cuts.filter((v) => v > 0 && v < 1).sort((p, q) => p - q)) {
        if ((t - last) * L < 45 || (1 - t) * L < 45) continue;
        last = t;
        const x = Math.round(x0 + (x1 - x0) * t), z = Math.round(z0 + (z1 - z0) * t);
        pts.push(x, z), stood.push([x, z, nx, nz]);
      }
    }
    return { ...b, pts };
  });
  if (!any) return null;
  if (mouth) keepNarukoProfile(borders);
  // the points behind the kerb: where the pavement is deep enough for them (a border's bounds first: a tile has hundreds of borders)
  const bounds = tile.borders.map(({ pts: q }) => {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < q.length; i += 2) (b[0] = Math.min(b[0], q[i])), (b[1] = Math.min(b[1], q[i + 1])), (b[2] = Math.max(b[2], q[i])), (b[3] = Math.max(b[3], q[i + 1]));
    return b;
  });
  for (const [x, z, nx, nz] of stood) {
    const px = Math.round(x + nx * DEEP), pz = Math.round(z + nz * DEEP);
    if (px < 60 || pz < 60 || px > SIDE - 60 || pz > SIDE - 60) continue;
    let free = true;
    for (let k = 0; k < points.length && free; k += 2) free = (points[k] - px) ** 2 + (points[k + 1] - pz) ** 2 > 4900;
    const ax = x + nx * 5, az = z + nz * 5, bx = px + nx * 40, bz = pz + nz * 40, x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    for (let b = 0; free && b < tile.borders.length; b++) {
      if (bounds[b][0] > x1 || bounds[b][1] > z1 || bounds[b][2] < x0 || bounds[b][3] < z0) continue;
      const { pts: q, closed } = tile.borders[b], n = q.length;
      for (let i = 0; free && i < n - (closed ? 0 : 2); i += 2) {
        const cx = q[i], cz = q[i + 1], dx = q[(i + 2) % n], dz = q[(i + 3) % n];
        if ((cx < x0 && dx < x0) || (cx > x1 && dx > x1) || (cz < z0 && dz < z0) || (cz > z1 && dz > z1)) continue;
        free = !crosses(ax, az, bx, bz, cx, cz, dx, dz);
      }
    }
    if (free) points.push(px, pz);
  }
  return {
    borders, points,
    at: (x, z) => {
      let low = 0;
      for (const s of spots) {
        if (!s.kerbs.length) continue;
        const a = Math.abs((x - s.x) * s.ax + (z - s.z) * s.az), c = Math.abs((x - s.x) * s.cx + (z - s.z) * s.cz), side = clamp((s.half + SLOPE - a) / (SLOPE + INSET));
        if (side * s.down <= low || c > s.far + DEEP) continue;
        let d = Infinity;
        for (const k of s.kerbs) d = Math.min(d, apart(x, z, k));
        low = Math.max(low, s.down * side * clamp(1 - d / DEEP));
      }
      // (the tile beside this one knows nothing of it)
      return low && low * clamp(Math.min(x, z, SIDE - x, SIDE - z) / 100);
    },
  };
}
