import type { RoamBattle, RoamRoute } from '../../api/roam';
import type { CarId } from '../vehicle/carSpecs';
import { GRID_FRONT, GRID_WIDTH, onlineGrid } from '../net/grid';
import { RouteLine } from './route';

/**
 * A battle through the city, as numbers only: who stands where on the grid, what the lights show, how far somebody has
 * come along the route, who leads. Everybody works it out alike from the battle the server tells (`RoamBattle`); the
 * times and the result are the server's word. No scene, no DOM (`battle.test.ts`).
 */

/** a checkpoint is passed within so many metres of it, whichever way one comes … */
export const GATE_RADIUS = 22;
/** … and the finish line reaches so far to either side */
export const FINISH_HALF = 22;
/** the lights count the last seconds down */
const COUNT_FROM = 3;
/** so far from the route (m) somebody is off it: on another street, which is allowed, but the way must be shown */
const OFF_ROUTE = 60;
/** driving against the route is told after this long (s) */
const WRONG_WAY = 1.5;

// ------------------------------------------------------------------ the start

export interface GridPlace {
  x: number;
  z: number;
  heading: number;
  row: number;
}

/**
 * Where everybody stands: behind the start line in rows, in the server's order (`RoamBattle.racers`), as the online
 * battles' grid places them (`net/grid.ts`). `width`: the road there is to stand on (m), its middle being the route's
 * start. The front row is `GRID_FRONT` behind the line; `depth` tells how much straight road a grid needs.
 */
export function gridPlaces(racers: readonly { car_id: CarId }[], start: RoamRoute['start'], width = GRID_WIDTH): GridPlace[] {
  // (a line far from the road's beginning: `onlineGrid` moves a deep grid forward where the road begins)
  const line = 10_000;
  const spots = onlineGrid(racers.map((r, slot) => ({ slot, carId: r.car_id })), line, width);
  const [x, z, heading] = start, sin = Math.sin(heading), cos = Math.cos(heading);
  return racers.map((_, slot) => {
    const spot = spots.get(slot)!, back = line - spot.s;
    // (right of the heading is (−cos, sin))
    return { x: x - sin * back - cos * spot.lateral, z: z - cos * back + sin * spot.lateral, heading, row: spot.row };
  });
}

/** Metres of road behind the start line that a grid takes up, from the line to the origin of the last vehicle. */
export function gridDepth(racers: readonly { car_id: CarId }[], width = GRID_WIDTH) {
  return racers.length ? Math.max(GRID_FRONT, ...gridPlaces(racers, [0, 0, 0], width).map((p) => -p.z)) : 0;
}

export type BattlePhase =
  /** lined up, waiting */
  | 'grid'
  /** the last seconds: `count` 3, 2, 1 */
  | 'count'
  | 'racing'
  /** this racer has finished, others have not */
  | 'home'
  /** this racer gave up, left or was too late */
  | 'out'
  | 'over';

/**
 * What a battle looks like for one of its racers at `now` (server's clock, ms). `left`: ms to the green light, then
 * to the moment the server closes the battle.
 */
export function phaseOf(b: RoamBattle, racerId: number, now: number): { phase: BattlePhase; count: number; left: number } {
  const me = b.racers.find((r) => r.id === racerId);
  const wait = b.start_at_ms - now;
  const as = (phase: BattlePhase, left: number, count = 0) => ({ phase, count, left: Math.max(0, left) });
  if (b.status !== 'racing') return as('over', 0);
  if (!me || me.retired) return as('out', b.ends_at_ms - now);
  if (me.finish_ms !== null) return as('home', b.ends_at_ms - now);
  if (wait > COUNT_FROM * 1000) return as('grid', wait);
  if (wait > 0) return as('count', wait, Math.ceil(wait / 1000));
  return as('racing', b.ends_at_ms - now);
}

// ------------------------------------------------------------------ under way

/**
 * One racer's way along the route. Checkpoints have to be passed in their order; between two of them any street will
 * do. How far somebody has come (`s`) is the nearest place on the route between the last one passed and the next, so a
 * short cut or a street that runs beside a later part of the route brings nothing.
 *
 * `step` is given every place of the vehicle in turn (each physics step, or each frame) with the race's time there: the
 * finish is taken where the way between two of them crosses the line, to the millisecond, at any frame rate.
 */
export class BattleRun {
  readonly line: RouteLine;
  /** metres come along the route */
  s = 0;
  /** checkpoints passed; all of them: only the finish is left */
  passed = 0;
  /** the race's time at each of them (ms) */
  readonly splits: number[] = [];
  /** the finish (ms); null: under way */
  finishMs: number | null = null;
  /** metres from the route, and whether that is off it (the way has to be shown) */
  off = 0;
  offRoute = false;
  /** has been driving against it for a while */
  wrongWay = false;
  private last: { x: number; z: number; ms: number } | null = null;
  private against = 0;

  constructor(readonly route: RoamRoute) {
    this.line = new RouteLine(route.points);
  }

  /** metres to the finish, along the route */
  get toGo() {
    return this.line.length - this.s;
  }

  /** The next thing to pass: a checkpoint or the finish. */
  get next(): { s: number; x: number; z: number; heading: number; finish: boolean } {
    const finish = this.passed >= this.route.checkpoints.length;
    const s = finish ? this.line.length : this.route.checkpoints[this.passed];
    return { s, ...this.line.sample(s), finish };
  }

  /** The vehicle is at `x`, `z` when the race's clock says `ms` (below 0: on the grid). True when that passed a gate. */
  step(x: number, z: number, ms: number): boolean {
    const last = this.last;
    this.last = { x, z, ms };
    if (this.finishMs !== null) return false;
    let gate = false;
    const next = this.next;
    if (last && ms > 0) {
      if (next.finish) {
        const at = crossing(last, this.last, next);
        if (at !== null) {
          this.finishMs = Math.max(1, Math.round(last.ms + (ms - last.ms) * at));
          this.s = this.line.length;
          this.off = 0;
          this.offRoute = this.wrongWay = false;
          return true;
        }
      } else if (distance(last, this.last, next) <= GATE_RADIUS) {
        this.passed++;
        this.splits.push(Math.max(1, Math.round(ms)));
        this.s = Math.max(this.s, next.s);
        gate = true;
      }
    }
    this.place(last, ms);
    return gate;
  }

  /** The nearest place on the route between the last gate and the next: near where it was, unless that is nowhere near. */
  private place(last: { x: number; z: number; ms: number } | null, ms: number) {
    const { x, z } = this.last!, from = this.passed ? this.route.checkpoints[this.passed - 1] : 0, to = this.next.s;
    let at = this.line.nearest(x, z, Math.max(from, this.s - 80), Math.min(to, this.s + 160));
    if (at.off > OFF_ROUTE) {
      const other = this.line.nearest(x, z, from, to);
      if (other.off < at.off - 20) at = other;
    }
    const back = at.s < this.s - 1e-6;
    this.s = at.s;
    this.off = at.off;
    this.offRoute = at.off > OFF_ROUTE;
    if (!last || ms <= last.ms) return;
    const dt = (ms - last.ms) / 1000, heading = this.line.sample(at.s).heading;
    const along = ((x - last.x) * Math.sin(heading) + (z - last.z) * Math.cos(heading)) / dt, speed = Math.hypot(x - last.x, z - last.z) / dt;
    // (on another street the route's direction says nothing)
    const against = speed > 5 && along < -0.5 * speed && at.off < 25 && (back || at.s <= from);
    this.against = against ? this.against + dt : Math.max(0, this.against - 3 * dt);
    this.wrongWay = this.against > WRONG_WAY;
  }

  /** Put somewhere (R): the way from the old place to the new one was not driven. */
  moved() {
    this.last = null;
    this.against = 0;
    this.wrongWay = false;
  }
}

type P = { x: number; z: number };

/** How near the way from `a` to `b` comes to `p`. */
function distance(a: P, b: P, p: P) {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  const u = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0;
  return Math.hypot(a.x + dx * u - p.x, a.z + dz * u - p.z);
}

/** Where between `a` (0) and `b` (1) the way crosses the finish line, in the route's direction or against it; null: not. */
function crossing(a: P, b: P, line: P & { heading: number }): number | null {
  const sin = Math.sin(line.heading), cos = Math.cos(line.heading);
  const da = (a.x - line.x) * sin + (a.z - line.z) * cos, db = (b.x - line.x) * sin + (b.z - line.z) * cos;
  if ((da > 0) === (db > 0)) return null;
  const u = da / (da - db);
  const side = (a.x + (b.x - a.x) * u - line.x) * -cos + (a.z + (b.z - a.z) * u - line.z) * sin;
  return Math.abs(side) <= FINISH_HALF ? u : null;
}

// ------------------------------------------------------------------ who leads

export interface Runner {
  id: number;
  /** metres come along the route */
  s: number;
  finishMs: number | null;
  retired: boolean;
}

/**
 * The order at this moment: who is home by their times, then who is under way by how far they have come, then who
 * gave up. The same for everybody (a tie goes by the id).
 */
export function standings(runners: readonly Runner[]): Runner[] {
  const rank = (r: Runner) => (r.finishMs !== null ? 0 : r.retired ? 2 : 1);
  return [...runners].sort((a, b) => rank(a) - rank(b) || (a.finishMs !== null ? a.finishMs - b.finishMs! : b.s - a.s) || a.id - b.id);
}

/**
 * How one racer stands: the place (1 = leads), and the metres to whoever is right ahead and right behind on the road
 * (null: nobody, or they are home already).
 */
export function standing(runners: readonly Runner[], id: number): { place: number; of: number; ahead: number | null; behind: number | null } {
  const order = standings(runners), k = order.findIndex((r) => r.id === id), me = order[k];
  const gap = (r: Runner | undefined) => (me && r && r.finishMs === null && !r.retired && me.finishMs === null && !me.retired ? Math.abs(r.s - me.s) : null);
  return { place: k + 1, of: order.length, ahead: gap(order[k - 1]), behind: gap(order[k + 1]) };
}
