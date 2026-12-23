import type { CityIndex, Roads, Street } from '../city/format';
import { ROAD } from '../city/format';
import { SprintPlanner } from './sprint';
import { StreetNet, type OnStreet } from './StreetNet';
import { Ward } from './Ward';

/**
 * The town of the free mode as somebody who lives there knows it: the ward and its quarters, the streets, what is worth
 * finding, where a race can go. One of it for the engine, the maps and the loading screen, made once from the files of
 * the city (`City.files`). No scene, no DOM (`town.test.ts`).
 */

/** a place that counts as found once somebody has driven up to it */
export interface Find {
  /** short, the same in every game and in a member's save data */
  id: string;
  name: string;
  kind: 'station' | 'park' | 'sight';
  x: number;
  z: number;
  /** found from this near (m): one cannot drive up to a shrine behind its houses, nor to the middle of a park */
  r: number;
}

/** a place where a vehicle can be put down: on the road, in a lane, looking the way it goes */
export interface Berth {
  x: number;
  z: number;
  heading: number;
  on: OnStreet;
}

/** a junction with a name on its signals' plates: where people say they are */
export interface Crossing {
  name: string;
  x: number;
  z: number;
}

const NO_ROADS: Roads = { names: [''], nodes: [], streets: [], controllers: [] };
/** open to vehicles */
const drivable = (s: Street) => s.cls !== ROAD.walk && s.cls !== ROAD.motorway;

/** 32 bits of a name (FNV-1a) as six letters */
export function placeId(kind: string, name: string) {
  let h = 0x811c9dc5;
  for (const c of `${kind}:${name}`) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return h.toString(36);
}

export class RoamTown {
  private static known = new WeakMap<CityIndex, RoamTown>();
  /** the town of these files (worked out at the first call: some 60 ms for Shinjuku) */
  static of(files: { index: CityIndex; roads: Roads | null }): RoamTown {
    let t = this.known.get(files.index);
    if (!t) this.known.set(files.index, (t = new RoamTown(files.index, files.roads ?? NO_ROADS)));
    return t;
  }

  readonly ward: Ward;
  readonly net: StreetNet;
  readonly planner: SprintPlanner;
  readonly finds: Find[] = [];
  readonly crossings: Crossing[] = [];

  constructor(readonly index: CityIndex, roads: Roads) {
    this.ward = new Ward(index.border, index.towns);
    const inside = (x: number, z: number) => this.ward.inside(x, z);
    this.net = new StreetNet(roads, inside);
    this.planner = new SprintPlanner(this.net, index.places, inside);
    const had = new Set<string>();
    for (const p of index.places) {
      if (p.kind !== 'station' && p.kind !== 'park' && p.kind !== 'sight') continue;
      const id = placeId(p.kind, p.name);
      if (had.has(id) || !inside(p.x, p.z)) continue;
      const on = this.net.nearest(p.x, p.z, { max: 260, only: (s) => drivable(s) && s.level === 0 });
      if (!on) continue;
      had.add(id);
      this.finds.push({ id, name: p.name, kind: p.kind, x: p.x, z: p.z, r: Math.max(45, on.off + (p.kind === 'park' ? 70 : 25)) });
    }
    // (a junction lies in the middle of the nodes its signals stand at)
    const at = new Map<number, [x: number, z: number, n: number]>();
    for (const n of roads.nodes) if (n.signal >= 0) {
      const a = at.get(n.signal) ?? at.set(n.signal, [0, 0, 0]).get(n.signal)!;
      a[0] += n.x / 10, a[1] += n.z / 10, a[2]++;
    }
    for (const [name, controllers] of Object.entries(index.crossings ?? {})) for (const c of controllers) {
      const a = at.get(c);
      if (a) this.crossings.push({ name, x: a[0] / a[2], z: a[1] / a[2] });
    }
  }

  /** the named junction one is at (`max` m), or none */
  crossingAt(x: number, z: number, max: number): Crossing | null {
    let best: Crossing | null = null, least = max * max;
    for (const c of this.crossings) {
      const d = (c.x - x) ** 2 + (c.z - z) ** 2;
      if (d < least) (least = d), (best = c);
    }
    return best;
  }

  /**
   * The nearest lane to a place that a vehicle can be put down in (null: no street within `max` m). `heading`: rather
   * one that goes that way. `wide`: a street the longest and the widest vehicles stand on as well.
   */
  berth(x: number, z: number, { max = 600, heading, wide = false, inside = false }: { max?: number; heading?: number; wide?: boolean; inside?: boolean } = {}): Berth | null {
    const fits = (s: Street, k: number) => drivable(s) && s.level === 0 && (!wide || (s.cls >= ROAD.street && this.net.width(k) >= 5));
    for (const reach of [Math.min(120, max), max]) {
      const on = this.net.nearest(x, z, { max: reach, heading, only: fits });
      if (!on) continue;
      if (inside && !this.ward.inside(on.x, on.z)) continue;
      // (not in the middle of a junction: some metres into the street)
      const s = this.net.streets[on.street], len = this.net.length[on.street], a = Math.min(len / 2, s.ma / 10 + 3), b = Math.max(len / 2, len - s.mb / 10 - 3);
      const at = on.s < a ? this.net.along(on.street, a) : on.s > b ? this.net.along(on.street, b) : on;
      const dir = s.oneway || heading === undefined || Math.cos(at.heading - heading) >= 0 ? 0 : 1;
      return { ...this.net.lane(at, dir), on: at };
    }
    return null;
  }

  /** … inside the ward, from anywhere: over the border it is looked for from ever further in */
  berthInside(x: number, z: number, heading?: number): Berth | null {
    if (this.ward.margin(x, z) > 0) {
      const b = this.berth(x, z, { heading, inside: true });
      if (b) return b;
    }
    const { x0, x1, z0, z1 } = this.ward.box, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, far = Math.hypot(mx - x, mz - z) || 1;
    for (let d = 10; d < far; d += 20) {
      const px = x + ((mx - x) * d) / far, pz = z + ((mz - z) * d) / far;
      if (this.ward.margin(px, pz) < 25) continue;
      const b = this.berth(px, pz, { max: 160, heading, inside: true });
      if (b) return b;
    }
    return null;
  }

  /** the street somebody drives on: near it, and about its way (null: beside the streets, or it has no name) */
  streetAt(x: number, z: number, heading: number): { name: string; on: OnStreet } | null {
    const on = this.net.nearest(x, z, { max: 30, heading, only: (s) => s.cls !== ROAD.walk });
    if (!on || Math.abs(on.side - this.net.middle(on.street)) > this.net.width(on.street) / 2 + 3) return null;
    return { name: this.net.name(on.street), on };
  }
}
