// The town's trees as numbers: what becomes of the survey's places once it is known what stands round each of them
// (DOM-free: the city's workers run it, `trees.ts` draws the result). A tree beside a street is kept as the ward keeps
// it: cut back from the houses, its crown led out over the road, its stem in a pit of soil behind the kerb stone or in
// the planting strip, where azaleas are clipped to a low bank.
import { KIND, LEVEL, PER, PROP, RUN, SHEET, TILE, TREE, type Run, type Sheet, type Tile } from './format';
import { MARK, PIT_GRATE, PIT_SOIL, type Layer } from './paving';
import { Dice, STUFF, hash, paint, type Solids } from './mesh';
import { Heights, upAt } from './ground';
import { crownWall } from './treeCanopy';
import { parkTrees } from './parkGreen';
import { clearCentre, gyoenTile } from './gyoenLot';
import { offWays } from './parks';

/**
 * The species by TREE (`format.ts`): the model (tools/blender/nature/<id>.py) and, measured on it at its own size (m),
 * how tall it is, its stem's radius at bumper height and how far its crown reaches from the stem; `pruned`: what is
 * left of that reach beside a street, where the ward cuts it back every year or two; `grown`: how much taller it gets where
 * it has the room.
 */
export const STREET_TREES = [
  { id: 'icho', tall: 11.3, stem: 0.18, reach: 1.7, pruned: 1, grown: 0.2 },
  { id: 'keyaki', tall: 12.2, stem: 0.27, reach: 3.6, pruned: 0.92, grown: 0.34 },
  { id: 'suzukake', tall: 8.8, stem: 0.26, reach: 2.1, pruned: 1, grown: 0.3 },
  { id: 'sakura', tall: 7.7, stem: 0.28, reach: 3.85, pruned: 0.8, grown: 0.12 },
  { id: 'kusu', tall: 11.9, stem: 0.3, reach: 3.7, pruned: 0.86, grown: 0.24 },
  { id: 'shirakashi', tall: 8.3, stem: 0.1, reach: 1.1, pruned: 1, grown: 0.1 },
  { id: 'tsutsuji', tall: 0.7, stem: 0.42, reach: 0.58, pruned: 1, grown: 0 },
] as const;

/** numbers a thing is handed over with: PROP, x, y, z (m), the way it faces (rad), its own number; a tree's then: height and width by its model's, how far its crown leans east and south per metre of height */
export const THING = 10;

export interface Tree {
  species: number;
  /** m from the tile's corner */
  x: number;
  z: number;
  a: number;
  p: number;
  scale: number;
  girth: number;
  lx: number;
  lz: number;
  /** the kerb it stands behind: how far off, along it, and the way to the road */
  kerb: { d: number; tx: number; tz: number; nx: number; nz: number } | null;
  /** it stands in a planting strip */
  strip: boolean;
  /** m to the nearest wall */
  wall: number;
}

interface House { x: number; z: number; r: number; ring: Float32Array }
const known = new WeakMap<Sheet, House[]>();
/** a sheet's houses (m from its corner), once per sheet */
function housesOf(sheet: Sheet): House[] {
  let out = known.get(sheet);
  if (out) return out;
  out = [];
  for (const [k, t] of sheet.tiles.entries()) for (const b of t?.buildings ?? []) {
    const shape = crownWall(b);
    if (!shape) continue;
    const ox = (k % PER) * TILE, oz = Math.floor(k / PER) * TILE, n = shape.length / 2, ring = new Float32Array(2 * n);
    let x = 0, z = 0, r = 0;
    for (let i = 0; i < n; i++) (x += ring[2 * i] = shape[2 * i] / 100 + ox), (z += ring[2 * i + 1] = shape[2 * i + 1] / 100 + oz);
    (x /= n), (z /= n);
    for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(ring[2 * i] - x, ring[2 * i + 1] - z));
    out.push({ x, z, r, ring });
  }
  known.set(sheet, out);
  return out;
}

/** the nearest place to (x, z) on a line of points, if it is nearer than `best`: how far, where, and that piece's direction */
function nearest(pts: ArrayLike<number>, closed: boolean, x: number, z: number, best: number): [number, number, number, number, number] | null {
  let out: [number, number, number, number, number] | null = null;
  const n = pts.length / 2;
  for (let i = closed ? 0 : 1, j = closed ? n - 1 : 0; i < n; j = i++) {
    const ax = pts[2 * j], az = pts[2 * j + 1], bx = pts[2 * i], bz = pts[2 * i + 1];
    if ((ax - x > best && bx - x > best) || (x - ax > best && x - bx > best) || (az - z > best && bz - z > best) || (z - az > best && z - bz > best)) continue;
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0, qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < best && L) (best = d), (out = [d, qx, qz, dx / Math.sqrt(L), dz / Math.sqrt(L)]);
  }
  return out;
}

/** m a crown keeps from a wall */
const CLEAR = 0.35;
/** m: as far as a wall is looked for */
const FAR = 12;
/** the most a crown is led away from a wall, per metre of height */
const LEAN = 0.07;

/** m a park's tree keeps from the edge of a way */
const ASIDE = 0.9;

/** The trees of one tile. The same for the tile up close and for the sheet it is seen in from afar. */
export function treesOf(sheet: Sheet, k: number): Tree[] {
  const tile = sheet.tiles[k], out: Tree[] = [];
  if (!tile) return out;
  const houses = housesOf(sheet), ox = (k % PER) * TILE, oz = Math.floor(k / PER) * TILE, X = sheet.i * SHEET + ox, Z = sheet.j * SHEET + oz;
  const kerbs = tile.borders.filter((b) => (b.left === KIND.road) !== (b.right === KIND.road)), strips = tile.runs.filter((r) => r.t === RUN.hedge && r.level === LEVEL.ground);
  for (const p of tile.props) {
    if (p.t !== PROP.tree || p.level !== LEVEL.ground) continue;
    const species = Math.min(STREET_TREES.length - 1, p.p >> 3), S = STREET_TREES[species], x = p.x / 100, z = p.z / 100, d = new Dice(hash(Math.round(X * 100) + p.x, Math.round(Z * 100) + p.z) * 0x7fffffff);
    let edge: ReturnType<typeof nearest> = null, road = 1;
    for (const b of kerbs) {
      const q = nearest(b.pts, b.closed, p.x, p.z, edge ? edge[0] : 260);
      if (q) (edge = q), (road = b.left === KIND.road ? 1 : -1);
    }
    let wall: ReturnType<typeof nearest> = null;
    for (const h of houses) {
      const far: number = wall ? wall[0] : FAR;
      if (Math.abs(h.x - x - ox) > h.r + far || Math.abs(h.z - z - oz) > h.r + far) continue;
      wall = nearest(h.ring, true, x + ox, z + oz, far) ?? wall;
    }
    // (the pack says how tall within the species' range: 2 a young one … 6 one that was planted with the street; a
    // shrub that stands by itself is an old one, wider than those in a row)
    const size = Math.max(0, p.p & 7), street = edge !== null, old = species === TREE.shrub ? 1.45 : street ? 1 : 1.06, free = Math.max(0, Math.min(1, ((wall ? wall[0] : FAR) - 5) / (FAR - 5)));
    // (where the houses stand far back nobody tops it: the zelkovas before the towers of the west are 15 m high and meet over the road)
    const scale = (0.8 + 0.08 * Math.min(4.5, Math.max(0, size - 2)) + 0.03 * (d.next() - 0.5)) * old * (1 + S.grown * free * free * (3 - 2 * free));
    const reach = S.reach * scale * (street ? S.pruned : 1), room = (wall ? wall[0] : FAR) - CLEAR, over = Math.max(0, reach - room);
    let lx = (d.next() - 0.5) * 0.03, lz = (d.next() - 0.5) * 0.03, led = 0;
    if (over > 0 && wall && wall[0] > 0.05) {
      // (half of what is too much by growing away from the wall, the rest by the saw)
      led = Math.min(LEAN, over / 2 / 6);
      (lx += ((x + ox - wall[1]) / wall[0]) * led), (lz += ((z + oz - wall[2]) / wall[0]) * led);
    }
    const girth = (street ? S.pruned : 1) * Math.max(0.6, Math.min(1, (room + led * 6) / reach)) * d.range(0.95, 1.05);
    out.push({
      species, x, z, a: (p.a / 128) * Math.PI, p: p.p, scale, girth, lx: species === TREE.shrub ? 0 : lx, lz: species === TREE.shrub ? 0 : lz,
      // (left of the way is (tz, −tx))
      kerb: edge && { d: edge[0] / 100, tx: edge[3], tz: edge[4], nx: edge[4] * road, nz: -edge[3] * road },
      strip: strips.some((r) => nearest(r.pts, false, p.x, p.z, r.p * 5 + 50) !== null), wall: wall ? wall[0] : Infinity,
    });
  }
  const wallAt = (x: number, z: number, most: number) => {
    let far = most;
    for (const h of houses) if (Math.abs(h.x - x - ox) < h.r + far && Math.abs(h.z - z - oz) < h.r + far) far = nearest(h.ring, true, x + ox, z + oz, far)?.[0] ?? far;
    return far;
  };
  const mapped = out.length, taken = (x: number, z: number) => out.slice(0, mapped).some((t) => Math.hypot(t.x - x, t.z - z) < 4) || offWays(tile, x, z, ASIDE) < ASIDE;
  const h = new Heights(sheet, k % PER, Math.floor(k / PER)), falls = (x: number, z: number) => Math.sqrt(Math.max(0, 1 / upAt(h, x * 100, z * 100)[1] ** 2 - 1));
  const centre = X === -256 && (Z === 1152 || Z === 1280) && sheet.tiles[6] && gyoenTile(X, 1152, sheet.tiles[6]);
  for (const t of parkTrees(tile, X, Z, wallAt, taken, falls)) {
    if (centre && clearCentre(t.x, t.z + Z - 1152)) continue;
    out.push({ ...t, p: t.species * 8 + 5, lx: (hash(X + t.x, Z + t.z, 1) - 0.5) * 0.1, lz: (hash(X + t.x, Z + t.z, 2) - 0.5) * 0.1, kerb: null, strip: false, wall: Infinity });
  }
  return out;
}

/** a planted tree's numbers as they are handed over (THING), `ox`, `oz` m added to its place */
export function treeRows(trees: readonly Tree[], y: (x: number, z: number) => number, out: number[], ox = 0, oz = 0) {
  for (const t of trees) out.push(PROP.tree, t.x + ox, y(t.x, t.z), t.z + oz, t.a, t.p, t.scale, t.girth, t.lx, t.lz);
}

/** m: how wide a pit is and how long along the street, how near its middle comes to the kerb line and how far it stays from it (the blind's blocks run 1.35 m behind) */
const PIT = { wide: 1, long: 1.3, near: 0.7, far: 0.83 };
const STONE = paint('#a5a29a', STUFF.concrete);
const PAVED = (1 << KIND.pavement) | (1 << KIND.lot) | (1 << KIND.tarred) | (1 << KIND.tiled) | (1 << KIND.island) | (1 << KIND.site);

/**
 * What the tile's trees and hedges stand in where the ground is paved: bare soil along a planting strip; for a tree by
 * itself a pit, soil between raised stones or, in some quarters (`iron`), a grate where the pavement is wide enough
 * for people to walk over it. A park's ground needs none.
 */
export function beds(l: Layer, tile: Tile, trees: readonly Tree[], iron: boolean, kindAt: (x: number, z: number) => number, y: (x: number, z: number) => number, out: Solids) {
  for (const r of tile.runs) {
    if (r.t !== RUN.hedge || r.level !== LEVEL.ground) continue;
    const w = r.p * 5 + 6;
    l.strip(r.pts, false, -w, w, PAVED, MARK.pit, PIT_SOIL, 0.55);
  }
  for (const t of trees) {
    const kind = kindAt(t.x * 100, t.z * 100);
    if (t.strip || kind < 0 || !((PAVED >> kind) & 1)) continue;
    // behind a kerb it lies along that; elsewhere as the tree happens to stand
    const b = t.kerb && t.kerb.d < 1.6 ? t.kerb : null, tx = t.kerb ? t.kerb.tx : Math.sin(t.a), tz = t.kerb ? t.kerb.tz : Math.cos(t.a), nx = tz, nz = -tx;
    const off = b ? (b.d - Math.min(PIT.far, Math.max(PIT.near, b.d))) * (b.nx * nx + b.nz * nz) : 0, x = t.x + nx * off, z = t.z + nz * off;
    // (a grate's opening is round the stem)
    const grate = iron && kind === KIND.pavement && Math.abs(off) < 0.12 && t.wall > 3.5;
    l.rect(x * 100, z * 100, Math.atan2(tx, tz), PIT.wide * 100, PIT.long * 100, PAVED, MARK.pit, grate ? PIT_GRATE : PIT_SOIL, 0.6);
    if (grate) continue;
    const w = 0.1, h = 0.07, g = y(t.x, t.z), half = (PIT.wide - w) / 2, end = (PIT.long - w) / 2;
    for (const s of [1, -1]) {
      out.box(x + nx * s * half, z + nz * s * half, g - 0.05, g + h, PIT.long, w, tx, tz, STONE);
      out.box(x + tx * s * end, z + tz * s * end, g - 0.05, g + h, w, PIT.wide - 2 * w, tx, tz, STONE);
    }
  }
}

/**
 * Azaleas along a planting strip: a clipped bank, one bush in the next; THING numbers each. A garden's hedge at a man's chest
 * (`RUN.fence`, 2) is two tiers of them: a clipped box of leaves has the depth of its twigs too, and no ruled face.
 */
export function azaleas(r: Run, y: (x: number, z: number) => number, seed: number, out: number[]) {
  const tall = r.t === RUN.fence, n = r.pts.length / 2, wide = tall ? 0.52 : Math.max(0.4, r.p / 10 - 0.1), rows = !tall && wide > 1 ? 2 : 1, d = new Dice(seed ^ 0x51f), step = tall ? 0.72 : 0.62, own = STREET_TREES[TREE.shrub].reach * 2;
  let whole = 0;
  for (let i = 1; i < n; i++) whole += Math.hypot(r.pts[2 * i] - r.pts[2 * i - 2], r.pts[2 * i + 1] - r.pts[2 * i - 1]) / 100;
  // (what a crossing or a gate has left of a strip: a single bush in the middle of a pavement)
  if (!tall && whole < 2.6) return;
  // (nobody clips a whole street alike: a strip reaches to the knee or, in two tiers, to the hip, only a wide one stays low; here and there a bush is new)
  const high = d.range(0.9, 1.12), gap = d.range(0, 0.07), hip = rows === 1 && d.chance(0.45), tiers = tall || hip ? 2 : 1, lift = tall ? 0.5 : d.range(0.2, 0.36);
  for (let q = 0; q < rows * tiers; q++) {
    const side = rows > 1 ? (q - 0.5) * (wide - wide / 2) : 0, up = tiers > 1 && q ? lift : 0;
    // (half a bush in from the strip's end)
    let s = 0.42 + (q * step) / 2, run = 0;
    for (let i = 1; i < n; i++) {
      const ax = r.pts[2 * i - 2] / 100, az = r.pts[2 * i - 1] / 100, dx = r.pts[2 * i] / 100 - ax, dz = r.pts[2 * i + 1] / 100 - az, L = Math.hypot(dx, dz);
      if (L < 1e-3) continue;
      for (; s < run + L - (i === n - 1 ? 0.3 : 0); s += step * d.range(0.92, 1.08)) {
        const u = (s - run) / L, w = side + d.range(-0.05, 0.05), x = ax + dx * u + (dz / L) * w, z = az + dz * u - (dx / L) * w, scale = d.range(0.82, 0.96) * (tall ? 1.06 : high) * (d.next() < gap ? 0.62 : 1);
        const girth = tall ? ((wide + 0.24) / (own * scale)) * d.range(0.95, 1.05) : Math.min(1.25, Math.max(0.8, (wide / rows + 0.3) / (own * scale))) * d.range(0.95, 1.06);
        out.push(PROP.tree, x, y(x, z) + up, z, d.next() * 2 * Math.PI, TREE.shrub * 8 + 3, scale, girth, 0, 0);
      }
      run += L;
    }
  }
}
