// The trees of parks, shrine groves and planted yards. The survey has a tree only where somebody mapped it by itself (a street's,
// mostly): a park came as bare ground. Its woods and lawns are mapped, though, and here the trees stand on them, from the place
// alone, so everybody has the same ones, near and from afar (DOM-free: the city's workers; `planting.ts` hands them on).
import { KIND, TREE, TILE, type Tile } from './format';
import { hash } from './mesh';

/** m between two trees of a wood, and how far each may stand off its place in the row */
const EVERY = 7.8, OFF = 3.4;
/** m free to where one walks, to a carriageway or rails, to water, to other planted ground, to a wall */
const FREE = { path: 1.1, road: 1.7, water: 0.9, green: 0.4, wall: 2.6 };
/** ground that bears trees */
const WOODED = (1 << KIND.wood) | (1 << KIND.green);
const ROADS = (1 << KIND.road) | (1 << KIND.ballast) | (1 << KIND.void);

export interface ParkTree {
  species: number;
  x: number;
  z: number;
  /** the way it faces (rad); how tall and how wide by its model's */
  a: number;
  scale: number;
  girth: number;
}

/** a smooth number 0 … 1 over the town, its hills some `size` m apart */
function slow(x: number, z: number, size: number, n: number): number {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g);
  const a = hash(i, j, n), b = hash(i + 1, j, n), c = hash(i, j + 1, n), d = hash(i + 1, j + 1, n);
  return a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t;
}

/** the kind of the ground at a place (cm) and how far it is to the nearest other one, by the borders alone: which side of the nearest it lies on */
export function groundAt(tile: Pick<Tile, 'mid' | 'borders'>, x: number, z: number): { kind: number; other: number; far: number } {
  let far = Infinity, kind = tile.mid, other = tile.mid;
  for (const b of tile.borders) {
    const p = b.pts, n = p.length / 2;
    for (let i = b.closed ? 0 : 1, j = b.closed ? n - 1 : 0; i < n; j = i++) {
      const ax = p[2 * j], az = p[2 * j + 1], bx = p[2 * i], bz = p[2 * i + 1];
      if ((ax - x > far && bx - x > far) || (x - ax > far && x - bx > far) || (az - z > far && bz - z > far) || (z - az > far && z - bz > far)) continue;
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
      if (!L) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)), qx = ax + dx * t - x, qz = az + dz * t - z, d = Math.sqrt(qx * qx + qz * qz);
      if (d >= far) continue;
      far = d;
      // (left of the way a → b is (dz, −dx))
      const left = (x - ax) * dz - (z - az) * dx > 0;
      (kind = left ? b.left : b.right), (other = left ? b.right : b.left);
    }
  }
  return { kind, other, far };
}

/**
 * The trees of a tile's woods and lawns: a wood stands full, a lawn has groups of them and its rim. (x0, z0): the tile's corner in
 * the town (m); `wall`: m to the nearest house from a place in the tile, `taken`: whether the survey has one of its own there; `falls`: how
 * far the ground falls there a metre.
 */
export function parkTrees(tile: Pick<Tile, 'mid' | 'borders'>, x0: number, z0: number, wall: (x: number, z: number, most: number) => number, taken: (x: number, z: number) => boolean, falls: (x: number, z: number) => number = () => 0): ParkTree[] {
  const out: ParkTree[] = [];
  if (!((WOODED >> tile.mid) & 1) && !tile.borders.some((b) => ((WOODED >> b.left) & 1) || ((WOODED >> b.right) & 1))) return out;
  // (places of a grid over the whole town, not of the tile: no seam between two tiles)
  for (let j = Math.floor(z0 / EVERY) - 1; j * EVERY < z0 + TILE + OFF; j++) for (let i = Math.floor(x0 / EVERY) - 1; i * EVERY < x0 + TILE + OFF; i++) {
    const X = i * EVERY + (j & 1) * EVERY * 0.5 + (hash(i, j, 71) - 0.5) * 2 * OFF, Z = j * EVERY + (hash(i, j, 72) - 0.5) * 2 * OFF, x = X - x0, z = Z - z0;
    if (x < 0.05 || z < 0.05 || x >= TILE - 0.05 || z >= TILE - 0.05) continue;
    const g = groundAt(tile, x * 100, z * 100);
    if (!((WOODED >> g.kind) & 1)) continue;
    const free = (ROADS >> g.other) & 1 ? FREE.road : g.other === KIND.water ? FREE.water : (WOODED >> g.other) & 1 ? FREE.green : FREE.path;
    if (g.far < free * 100) continue;
    // a wood has gaps where the light comes in; a lawn is open only where it is wide (Gyoen's): there it has its groups. Beside a street, round
    // its edge and in the little parks, which are all edge, one stands under trees
    const group = slow(X, Z, 34, 73) * 0.7 + slow(X, Z, 13, 74) * 0.3, open = Math.max(0, Math.min(1, (g.far - 900) / 2200));
    // (and nobody lies on a hillside: a park's mound is wooded, bare it was a green cone)
    const hill = g.kind === KIND.wood ? 0 : Math.max(0, Math.min(1, (falls(x, z) - 0.1) / 0.14));
    if (g.kind === KIND.wood ? hash(i, j, 75) > 0.9 || group > 0.86 : group < (0.34 + 0.26 * open) * (1 - 0.72 * hill) || hash(i, j, 75) > 0.84) continue;
    if (wall(x, z, FREE.wall) < FREE.wall || taken(x, z)) continue;
    // groves of one kind, with others among them
    const own = slow(X, Z, 48, 76) * 0.75 + hash(i, j, 77) * 0.25, species = own < 0.4 ? TREE.camphor : own < 0.58 ? TREE.zelkova : own < 0.64 ? TREE.ginkgo : TREE.cherry;
    // (old trees: a park's are never topped)
    const old = 0.55 + 0.45 * slow(X, Z, 27, 78), scale = (species === TREE.cherry ? 0.85 + 0.4 * old * hash(i, j, 79) : 1 + 0.6 * old * hash(i, j, 79) ** 0.7);
    out.push({ species, x, z, a: hash(i, j, 80) * 2 * Math.PI, scale, girth: g.kind === KIND.wood ? 0.86 + 0.2 * hash(i, j, 81) : 1 + 0.2 * hash(i, j, 81) });
  }
  return out;
}
