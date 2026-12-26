import * as THREE from 'three';
import type { ForestSpecies, Planted } from './vegetation';

const CELL = 8;
const key = (x: number, z: number) => x + z * 65536;

type Grid<T> = Map<number, T[]>;
function index<T extends THREE.Triangle>(cells: Grid<T>, item: T) {
  const { a, b, c } = item;
  const x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
  for (let z = Math.floor(Math.min(a.z, b.z, c.z) / CELL); z <= z1; z++) {
    for (let x = Math.floor(Math.min(a.x, b.x, c.x) / CELL); x <= x1; x++) {
      const k = key(x, z);
      let list = cells.get(k);
      if (!list) cells.set(k, list = []);
      list.push(item);
    }
  }
}

// The hollow over one floor triangle. Its two corners along a lip have
// the same depth. The third is deeper (or shallower) by depthDelta.
class Floor extends THREE.Triangle {
  constructor(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, readonly depth: number, readonly depthDelta: number) {
    super(a, b, c);
  }
}

interface Level { geo: THREE.BufferGeometry; fit: number; radius: number }

function radiusOf(geo: THREE.BufferGeometry) {
  const a = geo.getAttribute('position');
  let r2 = 0;
  for (let i = 0; i < a.count; i++) r2 = Math.max(r2, a.getX(i) ** 2 + a.getY(i) ** 2 + a.getZ(i) ** 2);
  return Math.sqrt(r2);
}

// Forest draws the first variant at the two coarser levels, fitted to the height
// of the chosen one. A wide shape can then reach well beyond its near mesh.
function rockLevels({ model }: ForestSpecies) {
  const height = (geo: THREE.BufferGeometry) => {
    if (!geo.boundingBox) geo.computeBoundingBox();
    return Math.max(0.01, geo.boundingBox!.max.y);
  };
  return model.variants.map(({ lods }) => lods.flatMap((own, i) => {
    const geo = i === 0 ? own : model.variants[0].lods[i];
    if (!own || !geo) return [];
    const fit = height(own) / height(geo);
    return [{ geo, fit, radius: fit * radiusOf(geo) }];
  }).sort((a, b) => b.radius - a.radius));
}

type Rock = THREE.Matrix4 | Planted;
const across = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3();
const local = new THREE.Matrix4(), instance = new THREE.Matrix4(), size = new THREE.Vector3();
const tri = new THREE.Triangle(), codes: number[] = [];

// Clip only triangles that straddle the edges. A coarse rock can block the
// whole channel without putting a single vertex inside it.
function crosses(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, section: Floor) {
  let poly = [a, b, c];
  const edges: ((p: THREE.Vector3) => number)[] = [
    p => p.x, p => p.z, p => 1 - p.x - p.z, p => p.y, p => section.depth + p.x * section.depthDelta - p.y,
  ];
  for (const distance of edges) {
    const next: THREE.Vector3[] = [];
    let prev = poly[poly.length - 1], u = distance(prev);
    for (const p of poly) {
      const v = distance(p);
      if ((u < 0) !== (v < 0)) next.push(prev.clone().lerp(p, u / (u - v)));
      if (v >= 0) next.push(p);
      prev = p;
      u = v;
    }
    if (!next.length) return false;
    poly = next;
  }
  return true;
}

// Only build the transform once a rock can reach the drain.
function rockPose(p: Rock) {
  if (p instanceof THREE.Matrix4) return p;
  const width = p.scale * p.girth;
  return instance.makeRotationY(p.yaw).scale(size.set(width, p.scale, width)).setPosition(p.x, p.y, p.z);
}

function blocks(section: Floor, rock: Rock, levels: Level[], reach: number) {
  // Each floor triangle in its own frame. x,z are barycentric coordinates
  // and y is the vertical height above the graded, banked floor.
  const { a, b, c } = section;
  local.makeBasis(across.subVectors(b, a), up, along.subVectors(c, a)).setPosition(a).invert().multiply(rockPose(rock));
  for (const { geo, fit, radius } of levels) {
    if (radius < reach) break;
    const pos = geo.getAttribute('position'), ix = geo.index?.array;
    // Transform each vertex once for its five plane tests. Only revisit
    // vertices of faces that cannot be ruled out by a common separating plane.
    const m = local.elements;
    const at = (i: number, p: THREE.Vector3) => {
      const x = pos.getX(i) * fit, y = pos.getY(i) * fit, z = pos.getZ(i) * fit;
      return p.set(m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14]);
    };
    let outside = 0b11111;
    for (let i = 0; i < pos.count; i++) {
      const p = at(i, tri.a);
      const mask = (p.x < 0 ? 1 : 0) | (p.z < 0 ? 2 : 0) | (p.x + p.z > 1 ? 4 : 0)
        | (p.y < 0 ? 8 : 0) | (p.y > section.depth + p.x * section.depthDelta ? 16 : 0);
      if (!mask) return true;
      codes[i] = mask;
      outside &= mask;
    }
    if (outside) continue;
    for (let i = 0; i < (ix?.length ?? pos.count); i += 3) {
      const j = ix?.[i] ?? i, k = ix?.[i + 1] ?? i + 1, l = ix?.[i + 2] ?? i + 2;
      if (codes[j] & codes[k] & codes[l]) continue;
      if (crosses(at(j, tri.a), at(k, tri.b), at(l, tri.c), section)) return true;
    }
  }
  return false;
}

/** Only index the actual walls and channel runs. Built for planting, then discarded. */
export class WallClearance {
  private readonly cells: Grid<THREE.Triangle> = new Map();
  private readonly gutters: Grid<Floor> = new Map();
  private halfDepth = 0;
  private readonly foot = new THREE.Vector3();
  private readonly nearest = new THREE.Vector3();

  /** The roadside update can keep the builder alive for the life of a cached course. */
  release() {
    this.cells.clear();
    this.gutters.clear();
    this.halfDepth = 0;
  }

  add(geometry: THREE.BufferGeometry) {
    const pos = geometry.getAttribute('position'), ix = geometry.index;
    const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, ix ? ix.getX(i) : i);
    for (let i = 0; i < (ix?.count ?? pos.count); i += 3) {
      const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
      index(this.cells, new THREE.Triangle(a, b, c));
    }
  }

  /** the face between the foot and the top of a swept wall (`Roadside.sweep`'s points, row after row) */
  addFace(rows: THREE.Vector3[][]) {
    for (let r = 1; r < rows.length; r++) {
      const [a, b] = rows[r - 1], [c, d] = rows[r];
      index(this.cells, new THREE.Triangle(a, b, c));
      index(this.cells, new THREE.Triangle(b, d, c));
    }
  }

  /** Inner and outer floor points in two successive rows, and the depths at those lips. */
  addGutter(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, inner: number, outer: number) {
    // Match the diagonal in Roadside.sweep. In each triangle a and c follow one lip.
    this.halfDepth = Math.max(this.halfDepth, inner / 2, outer / 2);
    index(this.gutters, new Floor(a, b, c, inner, outer - inner));
    index(this.gutters, new Floor(d, c, b, outer, inner - outer));
  }

  /** Also used for the procedural substitute if no cover models loaded. */
  keepRock(geo: THREE.BufferGeometry) {
    if (!this.gutters.size) return () => true;
    const levels = [{ geo, fit: 1, radius: radiusOf(geo) }];
    return (pose: THREE.Matrix4) => this.clearGutter(pose, levels);
  }

  private clearGutter(rock: Rock, levels: Level[]) {
    if (!levels.length) return true;
    const p = this.foot;
    let scale: number;
    if (rock instanceof THREE.Matrix4) {
      p.setFromMatrixPosition(rock);
      scale = rock.getMaxScaleOnAxis();
    } else {
      p.set(rock.x, rock.y, rock.z);
      scale = rock.scale * Math.max(1, rock.girth);
    }
    const r = levels[0].radius * scale;
    const x0 = Math.floor((p.x - r) / CELL), x1 = Math.floor((p.x + r) / CELL);
    const z0 = Math.floor((p.z - r) / CELL), z1 = Math.floor((p.z + r) / CELL);
    // The whole drain is within halfDepth of a copy of its floor raised by halfDepth.
    // Move the query down instead and bound each level by its own sphere.
    p.y -= this.halfDepth;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const floors = this.gutters.get(key(x, z));
      if (floors) for (const floor of floors) {
        const dist = floor.closestPointToPoint(p, this.nearest).distanceTo(p) - this.halfDepth;
        if (dist <= r && blocks(floor, rock, levels, dist / scale)) return false;
      }
    }
    return true;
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
    const radius = species.map(({ model, look }) => {
      let r = 0;
      for (const v of model.variants) for (const geo of v.lods) if (geo) r = Math.max(r, radiusOf(geo));
      // (creepers root behind the coping and hang over it by a hand)
      return look.drape ? r * 0.85 : r;
    });
    const clear = (p: Planted) => this.clear(p, radius[p.species] * p.scale * Math.max(1, p.girth));
    if (!this.gutters.size || !species.some(sp => sp.look.kind === 'rock')) return clear;
    const rocks = species.map(sp => sp.look.kind === 'rock' ? rockLevels(sp) : null);
    return (p: Planted) => {
      if (!clear(p)) return false;
      const variants = rocks[p.species];
      return !variants || this.clearGutter(p, variants[p.variant % variants.length]);
    };
  }
}
