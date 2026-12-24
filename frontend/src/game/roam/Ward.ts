import type { CityIndex } from '../city/format';

/**
 * The part of the town one may drive in: the ward's border and its quarters' names (`CityIndex`). The streets are built
 * a little beyond it on every side, so whoever crosses it drives on and is told; only after a while they are brought
 * back (`RoamDrive`). Metres. No scene, no DOM.
 */
export class Ward {
  /** the border's pieces, by the 64 m strips of z they touch (for the inside test) */
  private readonly strips = new Map<number, number[]>();
  /** x0, z0, x1, z1 of every piece */
  private readonly edge: Float32Array;
  readonly box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };

  constructor(readonly border: readonly number[][], private readonly towns: CityIndex['towns']) {
    const edge: number[] = [];
    for (const ring of border) {
      for (let i = 0, n = ring.length / 2; i < n; i++) {
        const j = (i + 1) % n, x0 = ring[2 * i], z0 = ring[2 * i + 1], x1 = ring[2 * j], z1 = ring[2 * j + 1];
        if (x0 === x1 && z0 === z1) continue;
        for (let s = Math.floor(Math.min(z0, z1) / 64); s <= Math.floor(Math.max(z0, z1) / 64); s++) {
          const list = this.strips.get(s);
          if (list) list.push(edge.length);
          else this.strips.set(s, [edge.length]);
        }
        edge.push(x0, z0, x1, z1);
        const b = this.box;
        b.x0 = Math.min(b.x0, x0), b.x1 = Math.max(b.x1, x0), b.z0 = Math.min(b.z0, z0), b.z1 = Math.max(b.z1, z0);
      }
    }
    this.edge = Float32Array.from(edge);
  }

  inside(x: number, z: number) {
    if (!this.edge.length) return true;
    let odd = false;
    const e = this.edge;
    for (const k of this.strips.get(Math.floor(z / 64)) ?? []) {
      const z0 = e[k + 1], z1 = e[k + 3];
      if (z0 > z !== z1 > z && x < e[k] + ((z - z0) / (z1 - z0)) * (e[k + 2] - e[k])) odd = !odd;
    }
    return odd;
  }

  /** metres to the border: more than 0 inside, less outside */
  margin(x: number, z: number) {
    const e = this.edge;
    if (!e.length) return Infinity;
    let best = Infinity;
    for (let k = 0; k < e.length; k += 4) {
      const dx = e[k + 2] - e[k], dz = e[k + 3] - e[k + 1], u = Math.max(0, Math.min(1, ((x - e[k]) * dx + (z - e[k + 1]) * dz) / (dx * dx + dz * dz)));
      const px = x - e[k] - dx * u, pz = z - e[k + 1] - dz * u, d = px * px + pz * pz;
      if (d < best) best = d;
    }
    return Math.sqrt(best) * (this.inside(x, z) ? 1 : -1);
  }

  /** The quarter a place lies in, as an address calls it ('' : none known there): the one whose middle is nearest for its size. */
  town(x: number, z: number) {
    let best = '', least = Infinity;
    for (const t of this.towns) {
      if (!t.name) continue;
      const d = ((x - t.x) ** 2 + (z - t.z) ** 2) - t.r * t.r;
      if (d < least) (least = d), (best = t.name);
    }
    return least > 250 * 250 ? '' : best;
  }
}
