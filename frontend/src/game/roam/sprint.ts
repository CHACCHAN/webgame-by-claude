import type { RoamLimits, RoamRoute } from '../../api/roam';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import { ROAD, type CityIndex, type Street } from '../city/format';
import { GRID_WIDTH } from '../net/grid';
import { gridDepth } from './battle';
import { ROUTE_LIMITS, RouteLine, routeFrom } from './route';
import { ROOM, StreetNet, wrap, type OnStreet, type Way } from './StreetNet';
import { turnsOf } from './turns';

/**
 * A sprint through the city, thought out: goals worth driving to from here, a stretch of road near the asker on which
 * everybody can be lined up, and the way between the two as the server takes it. Everything from the street network
 * alone. No scene, no DOM (`sprint.test.ts`).
 */

type Place = CityIndex['places'][number];

/** a landmark one can finish at */
export interface Goal {
  name: string;
  kind: Place['kind'];
  /** the place itself */
  x: number;
  z: number;
  /** the street one comes to it by: its place there, on each carriageway when it has two */
  on: OnStreet[];
}

/** … as it is offered to somebody: how far by road, and about how long */
export interface Offer {
  goal: Goal;
  length: number;
  seconds: number;
}

/** where a grid can stand: the start line's middle and the way it looks */
export interface Site {
  start: [number, number, number];
  /** the start line's place on its street, and the way the street is driven */
  on: OnStreet;
  dir: 0 | 1;
  /** metres from the asker */
  away: number;
}

export interface Sprint {
  goal: Goal;
  site: Site;
  route: RoamRoute;
  seconds: number;
}

/** the streets a sprint starts and finishes on */
const wide = (s: Street) => s.level === 0 && s.cls >= ROAD.street && s.cls <= ROAD.trunk;
/** what may be driven on the way: no motorway, no footpath */
const drivable = (s: Street) => s.cls !== ROAD.walk && s.cls !== ROAD.motorway;
/** road a grid needs beyond the last vehicle's middle and ahead of the line (m) */
const TAIL = 5, AHEAD = 70;
/** a grid's line may leave the middle of the road by so much (m) */
const STRAY = 0.9;
/** by road (m) */
const NEAR = 1400, FAR = 5600;
/** the last corner is at least so far before the finish (m), the first one so far after the start where that can be had */
const RUN_IN = 70, RUN_OUT = 60;

/** a rough figure for a drive through these streets by somebody who hurries (s) */
export const roughly = (length: number, turns: number) => length / 26 + turns * 2.2 + 3;

/** `from` metres on along a street and the ones that go straight on from it; the places it comes by, every `step` m. */
function onward(net: StreetNet, on: OnStreet, dir: 0 | 1, from: number, metres: number, step: number, fits: (s: Street, k: number) => boolean, back = false): { x: number; z: number; heading: number; street: number; dir: 0 | 1; s: number; nodes: number }[] | null {
  const out: { x: number; z: number; heading: number; street: number; dir: 0 | 1; s: number; nodes: number }[] = [];
  let k = on.street, d = dir, s = from, left = 0, nodes = 0;
  /** +1: the line's own direction is the way we walk */
  let sign = (d === 0) !== back ? 1 : -1;
  for (let guard = 0; guard < 400; guard++) {
    const len = net.length[k];
    if (s >= 0 && s <= len) {
      const p = net.along(k, s), mid = net.middle(k), h = p.heading;
      out.push({ x: p.x - Math.cos(h) * mid, z: p.z + Math.sin(h) * mid, heading: wrap(h + (d ? Math.PI : 0)), street: k, dir: d, s, nodes });
      if (left >= metres) return out;
      const go = Math.min(step, metres - left);
      left += go;
      s += sign * go;
      continue;
    }
    // over the end of this street: into the one that goes on straightest
    const over = s < 0 ? -s : s - len, st = net.streets[k], n = s < 0 ? st.a : st.b;
    const h = net.along(k, s < 0 ? 0 : len).heading + (d ? Math.PI : 0);
    let best = -1, bd: 0 | 1 = 0, least = 0.3;
    for (const j of net.at(n)) {
      const t = net.streets[j];
      if (j === k || !fits(t, j)) continue;
      for (const e of [0, 1] as const) {
        if (e && t.oneway) continue;
        // (walking on, it has to begin here; walking back, to end here)
        const begins = e ? t.b : t.a, ends = e ? t.a : t.b;
        if ((back ? ends : begins) !== n) continue;
        const a = Math.abs(wrap(net.along(j, (e === 0) !== back ? 0 : net.length[j]).heading + (e ? Math.PI : 0) - h));
        if (a < least) (least = a), (best = j), (bd = e);
      }
    }
    if (best < 0) return null;
    if (net.at(n).length > 2) nodes++;
    k = best;
    d = bd;
    sign = (d === 0) !== back ? 1 : -1;
    s = sign > 0 ? over : net.length[k] - over;
  }
  return null;
}

/**
 * Where these racers can be lined up near a place: a straight piece of road, wide enough for the grid
 * (`gridPlaces` with its own width: every game has to come to the same places from the route alone), with a run
 * ahead of the line. The best first. `clear`: whether a place is open road as far as is known (posts, islands).
 */
export function findSites(net: StreetNet, x: number, z: number, racers: readonly { car_id: CarId }[], { max = 900, inside = () => true, clear = () => true, count = 6 }: { max?: number; inside?: (x: number, z: number) => boolean; clear?: (x: number, z: number) => boolean; count?: number } = {}): Site[] {
  const depth = gridDepth(racers) + TAIL, half = GRID_WIDTH / 2;
  const fits = (s: Street, k: number) => wide(s) && net.width(k) >= GRID_WIDTH - 0.3 && net.joined(k);
  const found: { site: Site; cost: number }[] = [];
  const near = net.about(x, z, max).filter((k) => fits(net.streets[k], k)).map((k) => {
    const m = net.along(k, net.length[k] / 2);
    return { k, least: Math.hypot(m.x - x, m.z - z) - net.length[k] / 2 };
  }).sort((a, b) => a.least - b.least);
  for (const { k, least } of near) {
    // (nothing from here on can be nearer than what there is already)
    if (least > max || (found.length > count * 4 && least > 260 + Math.min(...found.map((f) => f.cost)))) break;
    const st = net.streets[k], len = net.length[k];
    // (on the open street, not in the junctions at its ends)
    const from = Math.max(2, st.ma / 10 + 2), to = len - Math.max(2, st.mb / 10 + 2);
    for (const dir of [0, 1] as const) {
      if (dir && st.oneway) continue;
      for (let s = from; s <= to; s += 15) {
        const on = net.along(k, s), mid = net.middle(k), heading = wrap(on.heading + (dir ? Math.PI : 0));
        const sx = on.x - Math.cos(on.heading) * mid, sz = on.z + Math.sin(on.heading) * mid, d = Math.hypot(sx - x, sz - z);
        if (d > max || !inside(sx, sz)) continue;
        const rows = onward(net, on, dir, s, depth, 4, fits, true);
        if (!rows) continue;
        const sin = Math.sin(heading), cos = Math.cos(heading);
        const stray = (p: { x: number; z: number }) => Math.abs((p.x - sx) * -cos + (p.z - sz) * sin);
        if (rows.some((p) => stray(p) > STRAY || !inside(p.x, p.z))) continue;
        const run = onward(net, on, dir, s, AHEAD, 10, (t) => wide(t));
        if (!run || run.some((p) => Math.abs(wrap(p.heading - heading)) > 0.35)) continue;
        let open = true;
        for (let b = 0; b <= depth && open; b += 3) for (const u of [-half + 0.4, -half / 2, 0, half / 2, half - 0.4]) if (!clear(sx - sin * b - cos * u, sz - cos * b + sin * u)) open = false;
        if (!open) continue;
        const cost = d + rows[rows.length - 1].nodes * 40 + (st.oneway ? 0 : 30) - (st.cls - ROAD.street) * 25;
        found.push({ site: { start: [sx, sz, heading], on: { ...on, s }, dir, away: d }, cost });
      }
    }
  }
  found.sort((a, b) => a.cost - b.cost);
  // (one per street and direction: the others are the same place a little further on)
  const out: Site[] = [], had = new Set<number>();
  for (const { site } of found) {
    const key = 2 * site.on.street + site.dir;
    if (had.has(key)) continue;
    had.add(key);
    if (out.push(site) >= count) break;
  }
  return out;
}

export class SprintPlanner {
  private known: Goal[] | null = null;

  constructor(private readonly net: StreetNet, private readonly places: readonly Place[], private readonly inside: (x: number, z: number) => boolean, private readonly limits: RoamLimits['route'] = ROUTE_LIMITS) {}

  /** every landmark of the ward one can finish at, with the street one comes to it by */
  get goals(): Goal[] {
    if (this.known) return this.known;
    const names = new Set<string>();
    this.known = [];
    for (const p of this.places) {
      // (no race is sent to a school or a hospital)
      const fine = p.kind === 'station' || p.kind === 'sight' || p.kind === 'park' || (p.kind === 'public' && /都庁|区役所/.test(p.name));
      if (!fine || names.has(p.name) || !this.inside(p.x, p.z)) continue;
      const by = (max: number, least: number, width: number) => this.net.nearest(p.x, p.z, { max, only: (s, k) => wide(s) && s.cls >= least && this.net.width(k) >= width && this.net.joined(k) });
      const on = by(180, ROAD.secondary, 7) ?? by(p.kind === 'park' ? 420 : 260, ROAD.tertiary, 6) ?? by(160, ROAD.street, 5);
      if (!on || !this.inside(on.x, on.z)) continue;
      names.add(p.name);
      this.known.push({ name: p.name, kind: p.kind, x: p.x, z: p.z, on: this.net.sides(on) });
    }
    return this.known;
  }

  /**
   * What the game proposes from a place: landmarks 1.5 to 5 km off by road, in different directions and distances,
   * the first of them the one it would pick. `pick`: another number, another choice.
   */
  offers(x: number, z: number, count = 6, pick = 0): Offer[] {
    const from = this.net.nearest(x, z, { max: 400, only: (s, k) => drivable(s) && this.net.joined(k) });
    if (!from) return [];
    const reach = this.net.lengthsFrom(from, FAR * 1.5), all: (Offer & { angle: number; rank: number })[] = [];
    this.goals.forEach((goal, i) => {
      const crow = Math.hypot(goal.x - x, goal.z - z);
      if (crow < 700 || crow > FAR) return;
      const length = Math.min(...goal.on.map((on) => reach(on) ?? Infinity));
      if (length < NEAR || length > FAR) return;
      // (the known ones first, and then any)
      const known = goal.kind === 'station' ? 0 : goal.kind === 'public' ? 0.1 : goal.kind === 'park' ? 0.35 + Math.min(0.5, i * 0.004) : 0.3;
      const middling = Math.abs(length - 2800) / 2800;
      const chance = ((Math.sin((i + 1) * 12.9898 + pick * 78.233) * 43758.5453) % 1 + 1) % 1;
      all.push({ goal, length, seconds: roughly(length, length / 450), angle: Math.atan2(goal.x - x, goal.z - z), rank: known + middling * 0.4 + chance * 0.9 });
    });
    all.sort((a, b) => a.rank - b.rank);
    const out: typeof all = [];
    for (const least of [0.9, 0.45, 0]) {
      for (const o of all) {
        if (out.length >= count) break;
        if (out.includes(o) || out.some((p) => Math.abs(wrap(p.angle - o.angle)) < least && Math.abs(p.length - o.length) < 1200)) continue;
        out.push(o);
      }
    }
    return out.map(({ goal, length, seconds }) => ({ goal, length, seconds }));
  }

  /**
   * The whole sprint from near a place to a goal; null: no road to line up on, or no way of a length the server takes
   * that is wide enough for each of them. Thought out by whoever asks: the others get the route with the request.
   * `breathe` is waited for between two starts looked at (some ms of work each: a frame may be drawn meanwhile).
   */
  async plan(x: number, z: number, goal: Goal, racers: readonly { car_id: CarId }[], { clear, breathe }: { clear?: (x: number, z: number) => boolean; breathe?: () => Promise<unknown> } = {}): Promise<Sprint | null> {
    const least = Math.max(...racers.map((r) => CAR_SPECS[r.car_id].size.width)) + ROOM;
    let best: { sprint: Sprint; cost: number } | null = null;
    for (const site of findSites(this.net, x, z, racers, { inside: this.inside, clear, count: 4 })) {
      await breathe?.();
      const way = this.raceway(site, goal, least), sprint = way && this.lay(goal, site, way, least);
      if (!sprint) continue;
      // (no corner right behind the start line, with the whole grid side by side)
      const first = turnsOf(new RouteLine(sprint.route.points))[0]?.s ?? Infinity;
      const cost = site.away + sprint.route.length_m * 0.25 + (first < RUN_OUT / 2 ? 1200 : first < RUN_OUT ? 350 : 0);
      if (!best || cost < best.cost) best = { sprint, cost };
    }
    return best?.sprint ?? null;
  }

  /** along streets two can race side by side in, where that is no great detour; `least`: never along a narrower one (m) */
  private raceway(site: Site, goal: Goal, least: number): Way | null {
    const along = (minWidth: number) => this.net.way(site.on, goal.on, { heading: site.start[2], minWidth }), short = along(least);
    if (!short) return null;
    for (const minWidth of [7, 5]) {
      const way = along(minWidth);
      if (way && way.length <= short.length * 1.25 + 150) return way;
    }
    return short;
  }

  private lay(goal: Goal, site: Site, way: Way, least: number): Sprint | null {
    const points = way.points.slice();
    // the start line's middle is the road's, not its line's: from one to the other within the first metres it would
    // look like a corner, so the way comes over to its line on the straight behind the start
    const [sx, sz, look] = site.start;
    points[0] = [sx, sz];
    if (points.length < 2) return null;
    const ahead = (p: readonly number[], q: readonly number[]) => Math.abs(wrap(Math.atan2(q[0] - p[0], q[1] - p[1]) - look)) < 0.35;
    while (points.length > 2 && Math.hypot(points[1][0] - sx, points[1][1] - sz) < 30 && ahead(points[1], points[2])) points.splice(1, 1);
    let line = new RouteLine(points), turns = turnsOf(line);
    // the last corner stands a good way before the finish: else the finish goes on down the street it lies on
    const last = turns[turns.length - 1], short = last ? RUN_IN - (line.length - last.s) : 0;
    if (short > 0) {
      const leg = way.legs[way.legs.length - 1], on = goal.on.find((o) => o.street === leg.street) ?? goal.on[0];
      const more = onward(this.net, on, leg.dir, on.s, short, 8, (s, k) => drivable(s) && this.net.width(k) >= least);
      if (more && more.every((p) => this.inside(p.x, p.z))) {
        for (const p of more.slice(1)) points.push([p.x, p.z]);
        line = new RouteLine(points);
        turns = turnsOf(line);
      }
    }
    // the tunnels on the way, from where to where
    const tunnels: [number, number][] = [];
    way.legs.forEach((l, k) => {
      const to = way.legs[k + 1]?.s ?? way.length, before = tunnels[tunnels.length - 1];
      if (this.net.streets[l.street].level >= 0) return;
      if (before && l.s - before[1] < 1) before[1] = to;
      else tunnels.push([l.s, to]);
    });
    const route = routeFrom(points, { start: site.start, checkpoints: gatesOf(line.length, turns.map((t) => t.s), tunnels) }, this.limits);
    return route && { goal, site, route, seconds: roughly(route.length_m, turns.length) };
  }
}

/**
 * Checkpoints: a little after each corner (between two of them the way is everybody's own), and on the long straights.
 * A tunnel has no room for a gate (it stood on the land over it): there it comes behind the tunnel, or before it, or not
 * at all where the next one is near.
 */
export function gatesOf(length: number, turns: readonly number[], tunnels: readonly (readonly [number, number])[] = []): number[] {
  const out: number[] = [];
  const last = (l = out) => l[l.length - 1] ?? 0;
  const fill = (to: number) => {
    const gap = to - last(), n = Math.floor(gap / 650);
    for (let i = 1, at = last(); i <= n; i++) out.push(at + (i * gap) / (n + 1));
  };
  for (const t of turns) {
    const s = t + 32;
    if (s - last() < 160 || length - s < 120) continue;
    fill(s);
    out.push(s);
  }
  fill(length);
  const free: number[] = [];
  out.forEach((s, k) => {
    const t = tunnels.find(([a, b]) => s > a - 12 && s < b + 12), room = (q: number) => q - last(free) >= 120 && (out[k + 1] ?? length) - q >= 120;
    const at = t ? [t[1] + 30, t[0] - 30].find(room) : s;
    if (at !== undefined) free.push(Math.round(at));
  });
  return free;
}
