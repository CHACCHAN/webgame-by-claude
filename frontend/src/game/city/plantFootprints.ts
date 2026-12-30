// A tuft rooted 4.5 cm off a wall and a shrub on a slope need the
// actual footprint. A 25 cm raster cannot tell the two sides apart.
// A building belongs to a single tile, even when a wing extends into
// several more. The worker only has one sheet. The small edge list
// provides the missing outlines (tools/city/plant-edges.ts).
import { PER, TILE, type Building, type Sheet } from './format';
import edges from './plantEdges.json';

type Houses = readonly Pick<Building, 'build' | 'ring'>[];
type Interior = (x: number, z: number) => boolean;
export interface PlantGround {
  houses: Houses;
  /** Optional shared test for the entire tile, including neighbouring wings. */
  occupied?: Interior;
  /** Accepted roots for the offline survey, before checking other sheets. */
  survey?: (kind: 'bank' | 'park' | 'grass', x: number, z: number) => void;
}

// Each bin references whole rings that touch it. Keep the survey's
// centimetres until the final test. The bins do not snap the points.
const CELL = 800, LIMIT = TILE * 100, N = LIMIT / CELL;
type Bins = (number[][] | undefined)[];

function add(bins: Bins, houses: Houses, dx: number, dz: number) {
  for (const { build, ring } of houses) {
    if (build === 3) continue; // The street passes underneath.
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i] + dx, z = ring[i + 1] + dz;
      left = Math.min(left, x), right = Math.max(right, x);
      top = Math.min(top, z), bottom = Math.max(bottom, z);
    }
    if (right < 0 || bottom < 0 || left >= LIMIT || top >= LIMIT) continue;
    const p = dx || dz ? ring.map((v, i) => v + (i & 1 ? dz : dx)) : ring;
    const lastX = Math.min(N - 1, Math.floor(right / CELL)), lastZ = Math.min(N - 1, Math.floor(bottom / CELL));
    for (let j = Math.max(0, Math.floor(top / CELL)); j <= lastZ; j++) {
      for (let i = Math.max(0, Math.floor(left / CELL)); i <= lastX; i++) (bins[j * N + i] ??= []).push(p);
    }
  }
}

function inside(ring: number[], x: number, z: number) {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[i + 1], b = ring[j + 1];
    if ((a > z) !== (b > z) && x < ring[i] + ((ring[j] - ring[i]) * (z - a)) / (b - a)) odd = !odd;
  }
  return odd;
}

/** A test in metres from the current tile. Build the index only if a
 * plant needs it. Replace the tile itself with its local station plan. */
export function plantFootprints(houses: Houses, sheet?: Sheet, k = 0, extra?: readonly number[][]): Interior {
  let bins: Bins | undefined;
  return (x, z) => {
    if (x < 0 || z < 0 || x >= TILE || z >= TILE) return true;
    if (!bins) {
      bins = [];
      add(bins, houses, 0, 0);
      if (sheet) {
        for (const [q, t] of sheet.tiles.entries()) {
          if (!t || q === k) continue;
          const i = q % PER - k % PER, j = Math.floor(q / PER) - Math.floor(k / PER);
          add(bins, t.buildings, i * LIMIT, j * LIMIT);
        }
        // Read the import only here. Eagerly reading the property puts
        // a second copy of the table into the main browser bundle.
        const across = edges.tiles as Record<string, number[][]>;
        const more = extra ?? across[sheet.i + '_' + sheet.j + '/' + k];
        if (more) add(bins, more.map(ring => ({ build: 2, ring })), 0, 0);
      }
    }
    const X = x * 100, Z = z * 100;
    const choices = bins[Math.floor(Z / CELL) * N + Math.floor(X / CELL)];
    if (choices) for (const ring of choices) if (inside(ring, X, Z)) return true;
    return false;
  };
}
