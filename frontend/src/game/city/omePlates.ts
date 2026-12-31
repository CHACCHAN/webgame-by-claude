// Five lane signs on either side of 新宿大ガード. Their feet meet the
// plate girders of structures.ts. Their faces use the street signs'
// retroreflective sheeting and the same picture as the junction plates.
import type { Storey } from './floors';
import { KIND } from './format';
import type { Walls } from './houses';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { rims } from './rims';
import { omePlateUv, type OmePlate } from './signs';

interface Out { walls: Walls; solids: Solids; low: Solids }

// World z where the incoming lanes go under the two edges, in the
// order a driver sees the boards from the left. The last one reaches
// a further 23 cm to clear the catenary mast's broad concrete foot.
type Lane = [z: number, name: OmePlate, reach?: number];
const WEST: Lane[] = [[691.38, 'ichigaya'], [694.61, 'ichigaya'], [697.94, 'ichigaya'], [701.29, 'east'], [704.96, 'east']];
const EAST: Lane[] = [[733.83, 'west'], [730.38, 'fork'], [727.55, 'ome'], [717.1, 'ome'], [713.59, 'ome', 0.64]];

const BLUE = paint('#164988', STUFF.paint), TIN = paint('#a9b1b1', STUFF.metal);
const POST = paint('#384849', STUFF.paint), SHOE = paint('#41584f', STUFF.metal);

function board(o: Out, x: number, y: number, z: number, nx: number, nz: number, name: OmePlate, reach: number, far: boolean) {
  const at = (u: number, h: number): V3 => [x + reach * nx + u * nz, y + h, z + reach * nz - u * nx];
  const w = 0.69, bottom = 0.28, top = 1.20, mid = (bottom + top) / 2;
  if (far) {
    o.solids.quad(at(-w, bottom), at(w, bottom), at(w, top), at(-w, top), BLUE);
    return;
  }
  const half = (lo: number, hi: number, lower: boolean) => {
    const [u, v, a, b] = omePlateUv(name, lower);
    o.walls.sheet([at(-w, lo), at(w, lo), at(w, hi), at(-w, hi)], [[u, v], [a, v], [a, b], [u, b]], nx, nz);
  };
  half(mid, top, false);
  half(bottom, mid, true);
  // Folded backing clear of the two cable runs. Each upright reaches
  // down to two shoes bolted directly to the girder web.
  const back = reach - 0.037;
  o.solids.box(x + nx * back, z + nz * back, y + bottom - 0.012, y + top + 0.012, 2 * w + 0.024, 0.054, nz, -nx, TIN, 63);
  for (const u of [-0.378, 0.378]) {
    const box = (off: number, lo: number, hi: number, width: number, thick: number, c: Paint) =>
      o.low.box(x + nx * off + nz * u, z + nz * off - nx * u, y + lo, y + hi, width, thick, nz, -nx, c, 63);
    box(reach - 0.094, -0.84, top - 0.055, 0.052, 0.07, POST);
    for (const h of [-0.74, 0.41]) {
      const length = reach - 0.11;
      box(length / 2, h - 0.04, h + 0.04, 0.112, length, SHOE);
      box(reach - 0.05, h - 0.025, h + 0.025, 0.05, 0.026, TIN);
    }
  }
}

export function omePlates(o: Out, deck: Storey, z0: number, far: boolean) {
  // Hang each sign on its own side of the actual deck, including its
  // grade. Half-open intervals prevent a double at a split in the rim.
  for (const r of rims(deck.m, (k) => k === KIND.ballast, (k) => k === KIND.air)) {
    const n = r.x.length;
    for (let i = 0; i < (r.closed ? n : n - 1); i++) {
      const j = (i + 1) % n, dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i];
      const l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
      if (Math.abs(nx) < 0.95) continue;
      for (const [z, name, reach = 0.41] of nx < 0 ? WEST : EAST) {
        const t = (z - z0 - r.z[i]) / dz;
        if (t >= 0 && t < 1) board(o, r.x[i] + t * dx, r.y[i] + t * (r.y[j] - r.y[i]), z - z0, nx, nz, name, reach, far);
      }
    }
  }
}
