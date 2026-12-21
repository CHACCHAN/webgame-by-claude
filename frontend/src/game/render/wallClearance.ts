import * as THREE from 'three';
import type { ForestSpecies, Planted } from './vegetation';

const CELL = 8;
const key = (x: number, z: number) => x + z * 65536;

/** A root behind a sloping wall can still send a boulder through the
 * concrete. Index only the actual faces of the retaining walls, including
 * the short, tapered ends. Used during planting and discarded afterwards. */
export class WallClearance {
  private cells = new Map<number, THREE.Triangle[]>();
  private readonly foot = new THREE.Vector3();
  private readonly nearest = new THREE.Vector3();

  add(geometry: THREE.BufferGeometry) {
    const pos = geometry.getAttribute('position'), ix = geometry.index;
    const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, ix ? ix.getX(i) : i);
    for (let i = 0; i < (ix?.count ?? pos.count); i += 3) {
      const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
      const triangle = new THREE.Triangle(a, b, c);
      const x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
      for (let z = Math.floor(Math.min(a.z, b.z, c.z) / CELL); z <= z1; z++) {
        for (let x = Math.floor(Math.min(a.x, b.x, c.x) / CELL); x <= x1; x++) {
          const k = key(x, z);
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, list = []);
          list.push(triangle);
        }
      }
    }
  }

  clear(p: { x: number; y: number; z: number }, r: number) {
    const x0 = Math.floor((p.x - r) / CELL), x1 = Math.floor((p.x + r) / CELL);
    const z0 = Math.floor((p.z - r) / CELL), z1 = Math.floor((p.z + r) / CELL);
    const foot = this.foot.set(p.x, p.y, p.z);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const faces = this.cells.get(key(x, z));
      if (faces) for (const face of faces) if (face.closestPointToPoint(foot, this.nearest).distanceToSquared(foot) <= r * r) return false;
    }
    return true;
  }

  /** Keep the rest of the forest in exactly the same places. Filtering
   * before drawing the random scale and yaw changes the rest of a run. */
  keep(species: readonly ForestSpecies[]) {
    const radius = species.map(({ model }) => {
      let r2 = 0;
      for (const v of model.variants) for (const geo of v.lods) {
        if (!geo) continue;
        const a = geo.getAttribute('position');
        for (let i = 0; i < a.count; i++) {
          r2 = Math.max(r2, a.getX(i) ** 2 + a.getY(i) ** 2 + a.getZ(i) ** 2);
        }
      }
      return Math.sqrt(r2);
    });
    return (p: Planted) => this.clear(p, radius[p.species] * p.scale * Math.max(1, p.girth));
  }
}
