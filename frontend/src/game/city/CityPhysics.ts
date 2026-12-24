import { GROUP_CAR, GROUP_GROUND, GROUP_WALL, PhysicsWorld, RAPIER, groups, type GroundHit } from '../vehicle/PhysicsWorld';
import type { Track } from '../track/Track';
import { QUARTERS, RASTER } from './build';
import type { CityStream, Near } from './CityStream';
import { KIND, LATTICE, POINTS, TILE, PER } from './format';

/**
 * The city under the wheels. A wheel does not ask a mesh for its ground but the survey itself: the lattice of heights
 * plus how far the kind of ground stands above it, eased over half a metre at a kerb (as a tyre rolls over it; a mesh's
 * upright kerb is a step no ray sees coming), and any bridge deck or underpass there (`levels`). Only bodies meet
 * colliders: the ground for a vehicle on its roof, the walls of the houses, poles. Those stand round the vehicles only.
 */
interface Ground {
  t: Near;
  x: number;
  z: number;
  y: Int16Array | null;
  o: number;
  bodies: RAPIER.Collider[];
}
/** a driving surface that is not the ground: its height (m) at a place, or null beside it */
export type Level = (x: number, z: number) => number | null;

const CELL = TILE / RASTER, N = TILE / LATTICE;
const key = (x: number, z: number) => (Math.floor(x / TILE) + 4096) * 8192 + Math.floor(z / TILE) + 4096;
/** colliders stand within this of a vehicle (m), and go beyond that */
const STAND = 70, GO = 150;

export class CityPhysics extends PhysicsWorld {
  override readonly wheelsOnly = true;
  private readonly tiles = new Map<number, Ground>();
  /** decks and underpasses (`structures.ts`) */
  readonly levels: Level[] = [];
  constructor(track: Track, private readonly stream: CityStream) {
    super(track, true);
  }

  add(t: Near) {
    this.tiles.set(key(t.x + 1, t.z + 1), { t, x: t.x, z: t.z, y: null, o: Math.floor(t.k / PER) * N * POINTS + (t.k % PER) * N, bodies: [] });
  }
  remove(t: Near) {
    const k = key(t.x + 1, t.z + 1), g = this.tiles.get(k);
    if (!g) return;
    this.clear(g);
    this.tiles.delete(k);
  }
  private clear(g: Ground) {
    for (const c of g.bodies) this.world.removeCollider(c, false);
    g.bodies.length = 0;
  }

  /** Per frame: colliders round these places (the simulated vehicles'), one tile at a time. */
  round(places: readonly { x: number; z: number }[]) {
    let best: Ground | null = null, near = STAND;
    for (const g of this.tiles.values()) {
      let d = Infinity;
      for (const p of places) d = Math.min(d, Math.hypot(Math.max(g.x - p.x, 0, p.x - g.x - TILE), Math.max(g.z - p.z, 0, p.z - g.z - TILE)));
      if (g.bodies.length) {
        if (d > GO) this.clear(g);
      } else if (d < near) (near = d), (best = g);
    }
    if (best) this.stand(best);
  }

  private stand(g: Ground) {
    const { data, x, z } = g.t, ground = data.ground;
    const put = (d: RAPIER.ColliderDesc) => g.bodies.push(this.world.createCollider(d.setTranslation(x, 0, z)));
    const n = data.solid, v = ground.attributes.position.array as Float32Array;
    put(RAPIER.ColliderDesc.trimesh(v.slice(0, data.points * 3), Uint32Array.from(ground.index.subarray(0, n))).setCollisionGroups(groups(GROUP_GROUND, GROUP_CAR)).setFriction(0.9));
    const s = data.stops, walls = s.length / 6;
    if (walls) {
      const p = new Float32Array(walls * 12), q = new Uint32Array(walls * 6);
      for (let i = 0; i < walls; i++) {
        const o = 6 * i;
        p.set([s[o], s[o + 4], s[o + 1], s[o + 2], s[o + 4], s[o + 3], s[o + 2], s[o + 5], s[o + 3], s[o], s[o + 5], s[o + 1]], 12 * i);
        q.set([4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3], 6 * i);
      }
      put(RAPIER.ColliderDesc.trimesh(p, q).setCollisionGroups(groups(GROUP_WALL, GROUP_CAR)).setFriction(0.05).setRestitution(0.15));
    }
    const posts = g.t.data.posts;
    for (let i = 0; i < posts.length; i += 4) {
      const h = posts[i + 3] / 2, y = this.heightAt(x + posts[i], z + posts[i + 1]) ?? 0;
      g.bodies.push(this.world.createCollider(RAPIER.ColliderDesc.cylinder(h, posts[i + 2]).setTranslation(x + posts[i], y + h, z + posts[i + 1]).setCollisionGroups(groups(GROUP_WALL, GROUP_CAR)).setFriction(0.2).setRestitution(0.1)));
    }
  }

  private last: Ground | null = null;
  private groundOf(x: number, z: number): Ground | null {
    const l = this.last;
    if (l && x >= l.x && z >= l.z && x < l.x + TILE && z < l.z + TILE) return l;
    return (this.last = this.tiles.get(key(x, z)) ?? null);
  }

  /** the kind of ground at a place (KIND), or −1 where no tile stands */
  kindAt(x: number, z: number) {
    const g = this.groundOf(x, z);
    return g ? g.t.data.kinds[Math.min(RASTER - 1, Math.floor((z - g.z) / CELL)) * RASTER + Math.min(RASTER - 1, Math.floor((x - g.x) / CELL))] : -1;
  }

  /** the quarter a place belongs to (index into `CityIndex.towns`), 0 where it is not known */
  townAt(x: number, z: number) {
    const g = this.groundOf(x, z), step = TILE / QUARTERS;
    return g ? g.t.data.towns[Math.min(QUARTERS - 1, Math.floor((z - g.z) / step)) * QUARTERS + Math.min(QUARTERS - 1, Math.floor((x - g.x) / step))] : 0;
  }

  /** how far the ground stands above the land here (m), eased between the raster's cells */
  private raiseAt(g: Ground, x: number, z: number) {
    const u = Math.min(RASTER - 1.001, Math.max(0, (x - g.x) / CELL - 0.5)), v = Math.min(RASTER - 1.001, Math.max(0, (z - g.z) / CELL - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, r = g.t.data.raise, k = j * RASTER + i;
    return ((r[k] * (1 - a) + r[k + 1] * a) * (1 - b) + (r[k + RASTER] * (1 - a) + r[k + RASTER + 1] * a) * b) / 100;
  }
  private landAt(g: Ground, x: number, z: number) {
    const y = (g.y ??= this.stream.land(g.t.sheet));
    if (!y) return this.stream.heightAt(x, z);
    const u = (x - g.x) / LATTICE, v = (z - g.z) / LATTICE, i = Math.min(N - 1, Math.max(0, Math.floor(u))), j = Math.min(N - 1, Math.max(0, Math.floor(v))), a = u - i, b = v - j, k = g.o + j * POINTS + i;
    return ((y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + POINTS] * (1 - a) + y[k + POINTS + 1] * a) * b) / 100;
  }
  /** the ground itself (no deck, no underpass), or null: not there, or open over an underpass */
  heightAt(x: number, z: number): number | null {
    const g = this.groundOf(x, z);
    if (!g) return this.stream.heightAt(x, z);
    if (this.kindAt(x, z) === KIND.void) return null;
    const y = this.landAt(g, x, z);
    return y === null ? null : y + this.raiseAt(g, x, z);
  }

  /** the highest surface at a place that lies under `from` (m); the ground also over it where there is nothing lower */
  surface(x: number, z: number, from: number): number | null {
    let best: number | null = null;
    const h = this.heightAt(x, z);
    if (h !== null && h <= from) best = h;
    for (const l of this.levels) {
      const y = l(x, z);
      if (y !== null && y <= from && (best === null || y > best)) best = y;
    }
    return best ?? h;
  }

  private readonly hit: GroundHit = { timeOfImpact: 0, normal: { x: 0, y: 1, z: 0 } };
  override castGround(ray: RAPIER.Ray, max: number): GroundHit | null {
    const { origin: o, dir: d } = ray;
    if (d.y > -0.25) return null;
    // (a wheel pressed a little under the surface still stands on it)
    const from = o.y + 0.45;
    let t = 0, y: number | null = null;
    for (let i = 0; i < 3; i++) {
      y = this.surface(o.x + d.x * t, o.z + d.z * t, from);
      if (y === null) return null;
      const n = (o.y - y) / -d.y;
      if (Math.abs(n - t) < 0.002) {
        t = n;
        break;
      }
      t = Math.min(max + 0.5, Math.max(0, n));
    }
    if (t > max) return null;
    const x = o.x + d.x * t, z = o.z + d.z * t, e = 0.35, h = this.hit, at = (a: number, b: number) => this.surface(x + a, z + b, from + 0.3) ?? (y as number);
    const gx = (at(e, 0) - at(-e, 0)) / (2 * e), gz = (at(0, e) - at(0, -e)) / (2 * e);
    // (over a kerb the tyre is lifted; it is not thrown aside as by a ramp of that slope)
    const s = Math.min(1, 0.16 / Math.max(1e-6, Math.hypot(gx, gz))), nx = -gx * s, nz = -gz * s, l = Math.hypot(nx, 1, nz);
    h.timeOfImpact = Math.max(0, t);
    h.normal.x = nx / l, (h.normal.y = 1 / l), (h.normal.z = nz / l);
    return h;
  }
}
