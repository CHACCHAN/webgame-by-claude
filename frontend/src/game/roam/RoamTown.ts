import type { CityIndex, Roads, Street } from '../city/format';
import { ROAD } from '../city/format';
import type { Spot } from './roamHud';
import { SprintPlanner } from './sprint';
import { StreetNet, type OnStreet, type Way } from './StreetNet';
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
export interface Berth extends Spot {
  on: OnStreet;
}

interface BerthOptions {
  max?: number;
  heading?: number;
  wide?: boolean;
  inside?: boolean;
  width?: number;
  least?: number;
  but?: ReadonlySet<number>;
}

/** a junction with a name on its signals' plates: where people say they are */
export interface Crossing {
  name: string;
  x: number;
  z: number;
}

const NO_ROADS: Roads = { names: [''], nodes: [], streets: [], controllers: [] };
/** open to vehicles */
export const drivable = (s: Street) => s.cls !== ROAD.walk && s.cls !== ROAD.motorway;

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
    this.net = new StreetNet(roads, (x, z) => this.ward.open(x, z));
    this.planner = new SprintPlanner(this.net, index.places, inside);
    const had = new Set<string>();
    for (const p of index.places) {
      if (p.kind !== 'station' && p.kind !== 'park' && p.kind !== 'sight') continue;
      const id = placeId(p.kind, p.name);
      if (had.has(id) || !inside(p.x, p.z)) continue;
      // (from a street one can drive up on: not from the lane behind the shrine that only its steps come to)
      const on = this.net.nearest(p.x, p.z, { max: 400, only: (s, k) => drivable(s) && s.level === 0 && this.net.joined(k) });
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
   * The nearest lane to a place that a vehicle can be put down in (null: no street within `max` m), one that leads on
   * into the town. `heading`: rather one that goes that way. `wide`: a street the longest and the widest vehicles stand
   * on as well. `width`: the vehicle's (m), it stands clear of the kerbs; `least`: the street's at least; `but`: not on
   * these streets. (A piece wider than it is long is no street: it joins some inside a junction, and what it has for a
   * width is the junction's.)
   */
  berth(x: number, z: number, { max = 600, heading, wide = false, inside = false, width, least = 0, but }: BerthOptions = {}): Berth | null {
    const fits = (s: Street, k: number) => {
      const w = this.net.width(k);
      return drivable(s) && s.level === 0 && this.net.joined(k) && w >= (wide ? 5 : least) && w < this.net.length[k] && (!wide || s.cls >= ROAD.street) && !but?.has(k);
    };
    for (const reach of [Math.min(120, max), max]) {
      const on = this.net.nearest(x, z, { max: reach, heading, only: fits });
      if (!on) continue;
      if (inside && !this.ward.inside(on.x, on.z)) continue;
      // (not in the middle of a junction: some metres into the street)
      const s = this.net.streets[on.street], len = this.net.length[on.street], a = Math.min(len / 2, s.ma / 10 + 3), b = Math.max(len / 2, len - s.mb / 10 - 3);
      const at = on.s < a ? this.net.along(on.street, a) : on.s > b ? this.net.along(on.street, b) : on;
      const dir = s.oneway || heading === undefined || Math.cos(at.heading - heading) >= 0 ? 0 : 1;
      return { ...this.net.lane(at, dir, width), on: at };
    }
    return null;
  }

  /** … inside the ward, from anywhere: over the border it is looked for from ever further in */
  berthInside(x: number, z: number, of: Pick<BerthOptions, 'heading' | 'width' | 'least' | 'but'> = {}): Berth | null {
    if (this.ward.margin(x, z) > 0) {
      const b = this.berth(x, z, { ...of, inside: true });
      if (b) return b;
    }
    const { x0, x1, z0, z1 } = this.ward.box, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, far = Math.hypot(mx - x, mz - z) || 1;
    for (let d = 10; d < far; d += 20) {
      const px = x + ((mx - x) * d) / far, pz = z + ((mz - z) * d) / far;
      if (this.ward.margin(px, pz) < 25) continue;
      const b = this.berth(px, pz, { ...of, max: 160, inside: true });
      if (b) return b;
    }
    return null;
  }

  /**
   * The way from where a vehicle stands to a place, as a navigation gives it: to the street nearest to it; where no way
   * leads to that one, to the nearest that can be driven to. Whoever stands in such a corner themselves is led from the
   * nearest street that goes on. null: no street anywhere near, or one is there already.
   */
  lead(x: number, z: number, heading: number, to: { x: number; z: number }): Way | null {
    const { net } = this, joined = (_: Street, k: number) => net.joined(k);
    const from = net.nearest(x, z, { max: 260, heading }), goal = net.nearest(to.x, to.z, { max: 60, only: drivable }) ?? net.nearest(to.x, to.z, { max: 500, only: drivable });
    const opts = { heading, motorway: !!from && net.streets[from.street].cls === ROAD.motorway };
    const at = (a: OnStreet | null, b: OnStreet | null) => (a && b ? net.way(a, net.sides(b), opts) : null);
    let way = at(from, goal);
    if (!way) {
      const near = net.nearest(to.x, to.z, { max: 1200, only: joined });
      way = at(from, near) ?? at(net.nearest(x, z, { max: 1200, heading, only: joined }), near);
    }
    return way && way.points.length > 1 ? way : null;
  }

  /** how far the road goes on straight ahead of a place (m, up to `most`): until one would drive into a bend's outside or a house */
  openAhead(b: { x: number; z: number; heading: number }, most = 90): number {
    const dx = Math.sin(b.heading), dz = Math.cos(b.heading);
    for (let d = 6; d <= most; d += 6) {
      const on = this.net.nearest(b.x + dx * d, b.z + dz * d, { max: 16, heading: b.heading, only: (s) => drivable(s) && s.level === 0 });
      // (beyond the end of a street there is no road, however near its line ends)
      if (!on || on.off ** 2 - on.side ** 2 > 16 || Math.abs(on.side - this.net.middle(on.street)) > this.net.width(on.street) / 2 - 0.8 || Math.cos(on.heading - b.heading) ** 2 < 0.75) return d - 6;
    }
    return most;
  }

  /**
   * Where a newcomer begins: in some lane within a few hundred metres of a place, so that they do not all stand on one
   * spot, with the road open ahead (who holds the throttle from the first moment is not in a wall two seconds later).
   * `width`: the vehicle's (m).
   */
  arrival(x: number, z: number, width?: number, random: () => number = Math.random): Berth | null {
    let best: Berth | null = null, most = -1;
    for (let i = 0; i < 24 && most < 90; i++) {
      const a = random() * Math.PI * 2, r = 30 + random() * 130, b = this.berth(x + Math.sin(a) * r, z + Math.cos(a) * r, { max: 90, wide: true, inside: true, width });
      if (!b) continue;
      const open = this.openAhead(b);
      if (open > most) (most = open), (best = b);
    }
    return best;
  }

  /** the street somebody drives on: near it, and about its way (null: beside the streets, or it has no name) */
  streetAt(x: number, z: number, heading: number): { name: string; on: OnStreet } | null {
    const on = this.net.nearest(x, z, { max: 30, heading, only: (s) => s.cls !== ROAD.walk });
    if (!on || Math.abs(on.side - this.net.middle(on.street)) > this.net.width(on.street) / 2 + 3) return null;
    return { name: this.net.name(on.street), on };
  }
}
