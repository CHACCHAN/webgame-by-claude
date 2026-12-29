/**
 * Where somebody who gets out of a vehicle's way cannot go, for the page (the worker has its own, finer: `ground.ts`): the
 * walls of the houses, poles, rails, fences, hedges. A raster a tile, worked out from what stops a vehicle there when
 * somebody first asks; it goes with the tile.
 */
import { TILE } from '../format';
import { floorAt, type FloorCells } from '../floors';
import { TSUNO_RAIL } from '../tsunohazuPassage';

/** what is asked of a tile (`NearTile`): walls (x0, z0, x1, z1, y0, y1), posts (x, z, radius, height), from the tile's corner */
export interface Stands {
  x: number;
  z: number;
  data: { stops: Float32Array; posts: Float32Array; feet?: Float32Array; floors?: FloorCells[] };
}
/** cells a side; m half a person is wide, before a wall and beside a post */
const N = 256, CELL = TILE / N, SHOULDER = 0.24;
/** posts of one rail, one hedge follow each other this close (m) */
const RAIL = 1.4;
/** m over the ground at which a wall is over one's head, and under which one steps over it */
const HEAD = 2.1, STEP = 0.3;

export class Closed {
  private readonly rasters = new WeakMap<object, Uint8Array>();
  /** `tile`: what stands at a place, null = nothing is known; `land`: the ground's height */
  constructor(private readonly tile: (x: number, z: number) => Stands | null, private readonly land: (x: number, z: number) => number | null) {}

  readonly at = (x: number, z: number): boolean => {
    const t = this.tile(x, z);
    if (!t) return false;
    let r = this.rasters.get(t);
    if (!r) this.rasters.set(t, (r = this.draw(t)));
    return r[Math.min(N - 1, Math.floor((z - t.z) / CELL)) * N + Math.min(N - 1, Math.floor((x - t.x) / CELL))] !== 0;
  };

  private draw({ x: ox, z: oz, data: { stops, posts, feet, floors } }: Stands): Uint8Array {
    const r = new Uint8Array(N * N), dot = (x: number, z: number) => {
      const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
      if (i >= 0 && j >= 0 && i < N && j < N) r[j * N + i] = 1;
    };
    // (a line as wide as two shoulders)
    const line = (ax: number, az: number, bx: number, bz: number, w: number) => {
      const dx = bx - ax, dz = bz - az, l = Math.sqrt(dx * dx + dz * dz), n = Math.max(1, Math.ceil(l / 0.3)), nx = l ? (dz / l) * w : w, nz = l ? (-dx / l) * w : 0;
      for (let k = 0; k <= n; k++) {
        const x = ax + (dx * k) / n, z = az + (dz * k) / n;
        dot(x, z), dot(x + nx, z + nz), dot(x - nx, z - nz);
      }
    };
    for (let i = 0; i < stops.length; i += 6) {
      const y = this.land(ox + (stops[i] + stops[i + 2]) / 2, oz + (stops[i + 1] + stops[i + 3]) / 2);
      if (y !== null && (stops[i + 4] > y + HEAD || stops[i + 5] < y + STEP)) continue;
      line(stops[i], stops[i + 1], stops[i + 2], stops[i + 3], SHOULDER);
    }
    // The mast at the seam of the two tiles stands on the ballast
    // above 角筈ガード. Its cylinder stops vehicles there, but the
    // raster used by walkers on the pavement sees its shadow only.
    const deck = floors?.find(f => f.id === TSUNO_RAIL);
    const overhead = (i: number) => {
      if (!deck || !feet) return false;
      const x = posts[i], z = posts[i + 1];
      if (floorAt(deck, x, z) === null) return false;
      const y = this.land(ox + x, oz + z);
      return y !== null && feet[i / 4] > y + HEAD;
    };
    for (let i = 0; i < posts.length; i += 4) {
      if (deck && overhead(i)) continue;
      const x = posts[i], z = posts[i + 1], w = posts[i + 2] + SHOULDER;
      for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) dot(x + a * w, z + b * w);
      // (what stands in a row this close is one rail)
      if (i + 7 < posts.length && Math.abs(posts[i + 6] - posts[i + 2]) < 0.01 && !(deck && overhead(i + 4))) {
        const dx = posts[i + 4] - x, dz = posts[i + 5] - z;
        if (dx * dx + dz * dz < RAIL * RAIL) line(x, z, posts[i + 4], posts[i + 5], SHOULDER);
      }
    }
    return r;
  }
}
