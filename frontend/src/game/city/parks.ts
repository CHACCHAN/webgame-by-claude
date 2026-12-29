// The ways through the parks, with their lamps and benches. The survey's ground knows a park's woods and lawns, but not the ways
// between them; the map has those (`tools/city/parks.ts` → `parks.bin`, © OpenStreetMap contributors). A sheet that is unpacked
// takes them in (`withParks`): the lamps and the benches as things like any other, a way as a strip laid on the grass (`layWays`), of which
// the trees, the shrubs and the wheels learn from the ground's raster (`tread`). DOM-free: the city's workers.
import { KIND, LEVEL, PER, PROP, SHEET, TILE, type Sheet, type Tile } from './format';
import { hash } from './mesh';
import { gyoenWays } from './gyoenLot';
import { WAY_LEVEL } from './mounds';
import { MARK, type Layer } from './paving';

/** a way: the ground it is made of (`KIND`), how wide it is (cm), its points (cm) */
export interface Way {
  kind: number;
  wide: number;
  pts: number[];
  /** Runtime only. Intersecting strips on a single court share the same joints. */
  paving?: { angle: number; row: number; plain: number; lift: number };
}
export interface Parks {
  /** in the town (cm from its middle) */
  ways: Way[];
  /** PROP.piece's or PROP.lamp's: which of the two (0 lamp, 1 bench), x, z (cm in the town), the way it faces (1/256 turns) */
  things: [number, number, number, number][];
}

/** what a way may be laid on */
export const GREENS = (1 << KIND.green) | (1 << KIND.wood);
/** cm a way's neighbours beyond the tile are looked for: a tree close to the side keeps off them too */
const BESIDE = 400;

export const encodeParks = (p: Parks): Uint8Array =>
  // (the points as steps from the one before: a quarter of the size once it is packed)
  new TextEncoder().encode(JSON.stringify({ ways: p.ways.map((w) => [w.kind, w.wide, ...w.pts.map((v, i) => (i < 2 ? v : v - w.pts[i - 2]))]), things: p.things }));
export function decodeParks(bytes: Uint8Array): Parks {
  const raw = JSON.parse(new TextDecoder().decode(bytes)) as { ways: number[][]; things: Parks['things'] };
  return {
    things: raw.things,
    ways: raw.ways.map(([kind, wide, ...pts]) => {
      for (let i = 2; i < pts.length; i++) pts[i] += pts[i - 2];
      return { kind, wide, pts };
    }),
  };
}

/** the sheet with the parks' ways, lamps and benches in its tiles */
export function withParks(sheet: Sheet, parks: Parks | null): Sheet {
  if (!parks) return sheet;
  const X = sheet.i * SHEET * 100, Z = sheet.j * SHEET * 100, S = TILE * 100;
  for (const [t, x, z, a] of parks.things) {
    const i = Math.floor((x - X) / S), j = Math.floor((z - Z) / S);
    if (i < 0 || j < 0 || i >= PER || j >= PER) continue;
    sheet.tiles[j * PER + i]?.props.push({ t: t ? PROP.piece : PROP.lamp, x: x - X - i * S, z: z - Z - j * S, a, p: t ? 5 : 3, level: LEVEL.ground });
  }
  for (const { kind, wide, pts, paving } of gyoenWays(sheet, parks.ways)) {
    // (a long way comes into a tile piece by piece: only what passes there)
    const runs = new Map<number, number[][]>(), far = wide / 2 + BESIDE;
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2] - X, az = pts[i - 1] - Z, bx = pts[i] - X, bz = pts[i + 1] - Z;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - far) / S)), i1 = Math.min(PER - 1, Math.floor((Math.max(ax, bx) + far) / S)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - far) / S)), j1 = Math.min(PER - 1, Math.floor((Math.max(az, bz) + far) / S));
      for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) {
        const k = j * PER + q, ox = q * S, oz = j * S, of = runs.get(k) ?? runs.set(k, []).get(k)!, last = of.at(-1);
        if (last && last.at(-2) === ax - ox && last.at(-1) === az - oz) last.push(bx - ox, bz - oz);
        else of.push([ax - ox, az - oz, bx - ox, bz - oz]);
      }
    }
    for (const [k, list] of runs) {
      const tile = sheet.tiles[k];
      if (tile) (tile.ways ??= []).push(...list.map((p) => paving ? { kind, wide, pts: p, paving } : { kind, wide, pts: p }));
    }
  }
  return sheet;
}

/** how the slabs of a tiled way lie (`streetFloor.ts` `LAID`), by its place */
const look = (x: number, z: number) => (Math.floor(hash(Math.round(x), Math.round(z), 41) * 8) + 0.5) / 8;
/** cm over the grass, by what it is made of: where two of different kinds cross, the harder one goes on */
const LIFT: Record<number, number> = { [KIND.earth]: 0.42, [KIND.gravel]: 0.44, [KIND.tiled]: 0.46, [KIND.tarred]: 0.48 };

/** Lays the tile's ways on its lawns and woods: straight pieces, and round where they meet. */
export function layWays(l: Layer, tile: Tile, pictured = false) {
  const ways: Way[] = tile.ways ?? [];
  for (const { kind, wide, pts, paving } of ways) {
    const n = pts.length / 2, r = wide / 2, lift = paving?.lift ?? LIFT[kind] ?? 0.4;
    const row = paving ? (pictured ? paving.row : paving.plain) : look(pts[0], pts[1]);
    const uv = [paving?.angle ?? Math.atan2(pts[2] - pts[0], pts[3] - pts[1]), 0, 0, row, 0, 0];
    for (let i = 1; i < n; i++) {
      const ax = pts[2 * i - 2], az = pts[2 * i - 1], bx = pts[2 * i], bz = pts[2 * i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = ((bz - az) / L) * r, nz = (-(bx - ax) / L) * r;
      l.lay([ax - nx, az - nz, bx - nx, bz - nz, bx + nx, bz + nz, ax + nx, az + nz], uv, GREENS, MARK.none, WAY_LEVEL, lift, kind);
    }
    // (a disc at every bend that opens its outer side by more than a thumb, and at both ends)
    for (let i = 0; i < n; i++) {
      if (i && i < n - 1) {
        const ux = pts[2 * i] - pts[2 * i - 2], uz = pts[2 * i + 1] - pts[2 * i - 1], vx = pts[2 * i + 2] - pts[2 * i], vz = pts[2 * i + 3] - pts[2 * i + 1], turn = Math.abs(ux * vz - uz * vx) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1);
        if (turn * r < 3 && ux * vx + uz * vz > 0) continue;
      }
      l.lay(Array.from({ length: 24 }, (_, q) => pts[2 * i + (q & 1)] + r * (q & 1 ? Math.sin : Math.cos)(((q >> 1) * Math.PI) / 6)), uv, GREENS, MARK.none, WAY_LEVEL, lift, kind);
    }
  }
}

/** Marks the ways in the raster of the ground's kinds (`side` cells a side; `bits`: what else is kept in a cell); says which cells they are, or null without any. */
export function tread(kinds: Uint8Array, side: number, bits: number, tile: Tile): Uint8Array | null {
  if (!tile.ways?.length) return null;
  const mine = new Uint8Array(kinds.length), cell = (TILE * 100) / side;
  for (const { kind, wide, pts } of tile.ways) for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], az = pts[i - 1], ex = pts[i] - ax, ez = pts[i + 1] - az, l2 = ex * ex + ez * ez || 1, r = wide / 2, at = (v: number) => Math.min(side - 1, Math.max(0, Math.floor(v / cell)));
    for (let j = at(Math.min(az, az + ez) - r); j <= at(Math.max(az, az + ez) + r); j++) for (let q = at(Math.min(ax, ax + ex) - r); q <= at(Math.max(ax, ax + ex) + r); q++) {
      const x = (q + 0.5) * cell - ax, z = (j + 0.5) * cell - az, t = Math.min(1, Math.max(0, (x * ex + z * ez) / l2)), k = j * side + q;
      if ((x - ex * t) ** 2 + (z - ez * t) ** 2 > r * r || (!mine[k] && !((GREENS >> (kinds[k] & ~bits)) & 1))) continue;
      (kinds[k] = kind | (kinds[k] & bits)), (mine[k] = 1);
    }
  }
  return mine;
}

/** m from a place of the tile (m) to the edge of its nearest way, at most `most` */
export function offWays(tile: Pick<Tile, 'ways'>, x: number, z: number, most: number): number {
  let best = most;
  for (const { wide, pts } of tile.ways ?? []) for (let i = 2; i < pts.length; i += 2) {
    const px = x * 100 - pts[i - 2], pz = z * 100 - pts[i - 1], ex = pts[i] - pts[i - 2], ez = pts[i + 1] - pts[i - 1], t = Math.min(1, Math.max(0, (px * ex + pz * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, (Math.hypot(px - ex * t, pz - ez * t) - wide / 2) / 100);
  }
  return best;
}
