import * as THREE from 'three';
import type { RoamBattle } from '../../api/roam';
import type { AudioEngine } from '../audio/AudioEngine';
import type { City } from '../city/City';
import { STAND } from '../city/CityPhysics';
import { KIND } from '../city/format';
import type { LocalState } from '../net/NetLink';
import { REACH, type RoamNet, type RoamPeer } from '../net/RoamNet';
import type { CarVisual } from '../render/CarVisual';
import type { TimeOfDay } from '../render/Environment';
import type { Track } from '../track/Track';
import type { CarId } from '../vehicle/carSpecs';
import type { VehicleInput, VehicleSim } from '../vehicle/VehicleSim';
import { BattleRun, gridPlaces, phaseOf, standing, type BattlePhase } from './battle';
import { chauffeur } from './chauffeur';
import { flashLevel } from './flash';
import { Gates } from './Gates';
import { goesOn, inSight, standsFree } from './houseSight';
import { rest, stand } from './pedals';
import { RoamPeers } from './RoamPeers';
import { drivable, RoamTown, type Berth } from './RoamTown';
import { emptyHud, type RoamHud, type RoamMemory, type RoamRow, type RoamTag, type Spot } from './roamHud';
import { RouteLine } from './route';
import type { Goal, Offer, Sprint } from './sprint';
import { ROOM, wrap } from './StreetNet';
import { kindOf, nextTurn, turnsOf, type Turn } from './turns';

/**
 * The free mode in the engine: everything `Game` does not do for a race on a course. The other players (drawn by
 * `RoamPeers`, heard over `RoamNet`), the way to a waypoint, the names of the streets, what is worth finding, the
 * ward's border, and a battle from the grid to the finish. `Game` owns the player's vehicle, the physics, the camera
 * and the sound and calls this once per physics step and once per frame; the interface reads `hud` and calls the
 * methods below. It knows nothing of the server (`ui/roam/link.ts` joins it to `store/roam.ts`).
 */

/** what it needs of the game (`Game.roamStage`) */
export interface RoamStage {
  readonly city: City;
  readonly root: THREE.Object3D;
  readonly camera: THREE.PerspectiveCamera;
  readonly track: Track;
  readonly shadows: boolean;
  /** 0 … 3 (`surfaceDetail`) */
  readonly detail: number;
  audio(): AudioEngine | null;
  car(): { sim: VehicleSim; visual: CarVisual; input: VehicleInput };
  /** the player's vehicle put on the ground somewhere, standing: everybody is told, nobody is solid at once */
  place(at: Spot): void;
  compile(o: THREE.Object3D, stale: () => boolean): Promise<unknown> | null;
  rideHeight(car: CarId): number;
  /** the vehicles' lamps at this time of day; 1 by night, 0 by day */
  lamps(): number;
  night(): number;
  time(): TimeOfDay;
  setTime(t: TimeOfDay): void;
  timeScale(): number;
  /** the server's clock (ms since 1970), and a moment of it on ours */
  serverNow(): number;
  toLocal(serverMs: number): number;
  /** music for a battle (true) or none */
  music(battle: boolean): void;
}

interface Path {
  line: RouteLine;
  turns: (Turn & { street: string })[];
  s: number;
  off: number;
  /** s it has been left for */
  lost: number;
}

interface Duel {
  b: RoamBattle;
  me: number;
  run: BattleRun;
  /** on our clock (ms) */
  start: number;
  lined: boolean;
  count: number;
  phase: BattlePhase;
  told: boolean;
  goal: string;
}

interface Cut {
  /** false: there is no reason for it any more, everything stays as it is */
  act: () => boolean | void;
  place: Spot | null;
  /** its ground could not be had: it leads back to where one was */
  back: boolean;
  /** `there`: at the place it was made for */
  done: (there: boolean) => void;
  /** 'due': once no lamps flash any more (a yes is seen before one is taken to the grid) */
  stage: 'due' | 'out' | 'wait';
  at: number;
}

/** ms the dark lasts at most until the houses stand, and until a place is given up whose ground does not come (a slow line) */
const DARKEN = 0.28, LIGHTEN = 0.5, WAIT = 7000, WAIT_GROUND = 40_000;
/** the ground has to stand within so much of where one is put (m) */
const GROUND = 110;
/** s outside the town (`Ward.open`) until one is brought back; at once so far beyond the ward's border (m), or so near the end of the land */
const OUTSIDE = 8, LOST = 280, END = 45;
/** m of free way before a vehicle that was put back: a pole nearer than that cannot be steered round */
const AWAY = 4;
/** the waypoint is reached (m) */
const THERE = 28;
/** somebody's name is shown up to so far away (m), so many of them */
const TAGS = 9, TAG_AT = 170, TAG_AT_BATTLE = 30;
const NEAR_TURN = 280;

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class RoamDrive {
  readonly town: RoamTown;
  readonly hud: RoamHud = emptyHud();
  readonly peers: RoamPeers;
  readonly gates: Gates;
  /** their shaders are there, or nobody wants them any more */
  private readonly made: Promise<void>;
  /** a menu lies over the picture: the vehicle rolls to a stop by itself */
  handsOff = false;
  /** whether somebody takes requests (their own setting: the server's list) */
  accepting: (id: number) => boolean = () => true;
  /** told when the player is home: the race's time (ms) */
  onHome: ((ms: number) => void) | null = null;
  /** told when a waypoint is reached */
  onArrive: ((name: string) => void) | null = null;
  private net: RoamNet | null = null;
  private duel: Duel | null = null;
  private path: Path | null = null;
  private pathSeq = 0;
  /** when a way to the waypoint was last looked for */
  private asked = -Infinity;
  private cuts: Cut[] = [];
  private own: TimeOfDay;
  private t = 0;
  private timers = { place: 0, find: 1.5, edge: 0, tags: 0, at: 0, route: 0, wet: 0, under: 0 };
  private out = 0;
  private street = { name: '', s: 0, none: 0 };
  private quarter = { name: '', s: 0 };
  /** put somewhere else: the names of the old place go at once */
  private jumped = false;
  private lastFrame = 0;
  private hidden = new Map<number, boolean>();
  private tagPool: RoamTag[] = [];
  /** s that the way to the waypoint has led off to the side, or back, from where one faces */
  private aside = 0;
  /** headlights being flashed: whose (null: ours), since when (s) and how often */
  private flashes = new Map<number | null, { at: number; times: number }>();
  private over = false;

  constructor(private readonly stage: RoamStage, readonly memory: RoamMemory) {
    const { city, detail } = stage;
    this.town = RoamTown.of(city.files);
    this.own = stage.time();
    this.peers = new RoamPeers({
      root: stage.root, shadows: stage.shadows && detail >= 2, track: stage.track, most: [4, 6, 9, 12][detail] ?? 9, reach: [220, 260, 320, 380][detail] ?? 320,
      rideHeight: (c) => stage.rideHeight(c), compile: (o, stale) => stage.compile(o, stale), lamps: () => stage.lamps(),
      putDown: (v) => city.life.putDown(v),
    });
    this.gates = new Gates(
      (x, z, y) => (y === null ? city.physics.heightAt(x, z) : city.physics.surface(x, z, y + 1)) ?? city.terrain.heightAt(x, z),
      (x, z, heading) => this.roadAt(x, z, heading),
    );
    // (made and compiled now, shown when there is a battle: none of it may build a shader while somebody drives)
    const g = this.gates.group, box = new THREE.Group().add(g), settled = () => {
      this.gates.bare(false);
      if (!this.over) stage.root.add(g);
      if (this.duel) this.mark(this.duel);
    };
    this.gates.light(stage.night());
    this.gates.bare(true);
    this.made = (stage.compile(box, () => this.over) ?? Promise.resolve()).catch(() => undefined).then(settled);
    this.hud.waypoint = memory.waypoint;
    this.pathSeq++;
  }

  // ------------------------------------------------------------------ the others

  /** The other players' vehicles (null: alone). */
  connect(net: RoamNet | null) {
    if (net === this.net) return;
    this.net?.enablePhysics(null);
    this.net = net;
    net?.enablePhysics(this.stage.city.physics);
  }

  /** before each physics step, which ends at `at` (ms, our clock); `now`: the frame's */
  beforeStep(at: number, now: number) {
    this.net?.step(at, now, this.stage.car().sim.position, this.stage.timeScale());
  }

  /** after it: the race's clock is read off the same moment */
  afterStep(at: number) {
    const d = this.duel;
    if (!d || !d.lined || d.told) return;
    const p = this.stage.car().sim.position;
    d.run.step(p.x, p.z, at - d.start);
    if (d.run.finishMs !== null) {
      d.told = true;
      this.onHome?.(d.run.finishMs);
    }
  }

  /** What of our state is the battle's, before it goes out (`RoamNet.send`). */
  send(state: LocalState, urgent: boolean) {
    const d = this.duel;
    if (d) {
      state.s = d.run.s;
      if (d.run.finishMs !== null) state.fin = d.run.finishMs;
    }
    return this.net?.send(state, this.stage.car().sim.spec.id, urgent) ?? false;
  }

  get colliders() {
    return this.net?.colliders() ?? [];
  }

  // ------------------------------------------------------------------ the player's hands

  /** the vehicle is held where it stands: on the grid, or in the dark */
  get holding() {
    const d = this.duel;
    return this.cuts.some((c) => c.stage === 'wait') || (!!d && d.lined && (d.phase === 'grid' || d.phase === 'count'));
  }

  /** While a menu lies over the road, or for `auto` driving: the input is set here. True when it was. */
  drive(input: VehicleInput, auto: boolean): boolean {
    const { sim } = this.stage.car();
    input.park = false;
    if (this.handsOff || this.cuts.some((c) => c.stage !== 'due')) {
      input.steer = 0;
      input.shiftUp = input.shiftDown = false;
      rest(sim, input);
      return true;
    }
    const path = this.path;
    if (!auto) return false;
    if (!path || (this.duel && this.duel.phase !== 'racing')) {
      input.steer = input.throttle = 0;
      input.brake = 0.25;
      input.handbrake = true;
      return true;
    }
    const f = sim.forward, { life } = this.stage.city, rails = life.crossings;
    chauffeur(path.line, path.turns, path.s, { x: sim.position.x, z: sim.position.z, heading: Math.atan2(f.x, f.z), speed: sim.forwardSpeed }, input, rails ? (x, z) => rails.shut(rails.at(x, z), life.now) : undefined);
    return true;
  }

  /** the player's own input, once a frame: with nothing touched a standing vehicle stays where it is */
  idle(input: VehicleInput) {
    stand(this.stage.car().sim, input);
  }

  /** Back on the road, in a lane (R, or a vehicle on its roof): in a battle where one left the route. */
  recover() {
    // (a vehicle on its roof asks at every step: one way through the dark is enough)
    if (this.cuts.some((c) => c.place)) return;
    const { sim } = this.stage.car(), p = sim.position, h = this.heading(), d = this.duel;
    let at: Spot | null = null;
    if (d && d.phase === 'racing') {
      // (where a house stands in the lane, or a pole right before it: a little further back on the route)
      let fits: Spot | null = null;
      for (let back = 2; back < 50 && !(at && this.goes(at)); back += 8) {
        const on = d.run.line.sample(Math.max(0, d.run.s - back)), b = this.town.berth(on.x, on.z, { max: 40, heading: on.heading, width: sim.spec.size.width });
        at = this.aloft(on.x, on.z, on.heading, 4) ?? (b && Math.cos(b.heading - on.heading) > 0 ? b : on);
        if (!fits && this.free(at)) fits = at;
      }
      if (fits && !this.goes(at!)) at = fits;
    } else {
      const road = this.stage.city.physics.floorUnder(p.x, p.z, p.y + 1);
      if (road !== null && road > p.y - 3) at = this.aloft(p.x, p.z, h, 12);
      if (!at || Math.abs(at.y! - p.y) > 2 || !this.free(at)) at = this.berthHere(p.x, p.z, h);
    }
    at ??= { x: p.x, z: p.z, heading: h };
    // (further off than that nobody knows yet whether a house stands there: through the dark, at the end of which it is
    // asked again. In a battle no second is lost with that)
    const far = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z) > (d ? 150 : STAND);
    // (no ground has come to there: rather where there was some last)
    if (!far(at) && this.bare(at) && this.memory.at) at = this.memory.at;
    if (far(at)) void this.cut(null, at);
    else this.put(at);
  }

  /** no ground has come to a place (a slow line, a lost one): nothing would carry a vehicle there */
  private bare(at: Spot) {
    return this.ground(at) === null;
  }
  private ground({ x, z, y }: Spot) {
    const { physics } = this.stage.city;
    return y === undefined ? physics.heightAt(x, z) : physics.surface(x, z, y + 0.5);
  }

  /**
   * The lane of the bridge or the tunnel at a place, on its own road. (`berth` knows the streets on the land only: under a
   * bridge that is the river, the railway or another street.) Null where the street there is one of those.
   */
  private aloft(x: number, z: number, heading: number, max: number): Spot | null {
    const { net } = this.town, on = net.nearest(x, z, { max, heading, only: drivable }), s = on && net.streets[on.street];
    if (!on || !s?.level || !net.joined(on.street) || net.height(on) === null) return null;
    return net.lane(on, s.oneway || Math.cos(on.heading - heading) >= 0 ? 0 : 1, this.size.width);
  }

  /**
   * The lane next to a place that has room for the vehicle. In many an alley a house, a garden's wall or a pole of the
   * survey stands inside the kerbs: then it is some metres further along, or on the next street (they are known only near
   * by; where none has room the first will do). Whoever stands with his nose at such a pole and asks for R wants to get
   * away from it: a place he can drive on from comes before one where he only fits.
   */
  private berthHere(x: number, z: number, heading: number): Berth | null {
    const but = new Set<number>(), of = { heading, ...this.size, but };
    let first: Berth | null = null, fits: Berth | null = null;
    while (but.size < 9) {
      const b = this.town.ward.open(x, z) ? this.town.berth(x, z, of) : this.town.berthInside(x, z, of);
      if (!b) break;
      for (const d of [0, 7, -7, 14, -14]) {
        const on = this.town.net.along(b.on.street, b.on.s + d), at = d ? this.town.berth(on.x, on.z, of) : b;
        if (at && this.goes(at)) return at;
        if (at && !fits && this.free(at)) fits = at;
      }
      first ??= b;
      but.add(b.on.street);
    }
    return fits ?? first;
  }
  /** no wall and no post is where the vehicle's body would be (nor known to be: their colliders stand round it only), and no rails: the next train comes before he has driven off */
  private free(at: Spot) {
    const { physics } = this.stage.city, { sim } = this.stage.car(), y = this.ground(at);
    // (a place with a height of its own lies on a bridge or in a tunnel)
    if (at.y === undefined && this.onRails(at.x, at.z, Math.max(3, sim.spec.size.length / 2))) return false;
    return y === null || standsFree(physics.world, sim.collider.shape, { x: at.x, y: y + sim.rideHeight + 0.05, z: at.z }, at.heading);
  }
  /** on a level crossing, or within `margin` m of it */
  private onRails(x: number, z: number, margin: number) {
    return (this.stage.city.life?.crossings?.at(x, z, margin) ?? -1) >= 0;
  }
  /** … and none is right before it: room enough to steer round the next pole */
  private goes(at: Spot) {
    if (!this.free(at)) return false;
    const { physics } = this.stage.city, { sim } = this.stage.car(), y = this.ground(at);
    if (y === null) return true;
    const on = this.ground({ ...at, x: at.x + Math.sin(at.heading) * AWAY, z: at.z + Math.cos(at.heading) * AWAY }) ?? y;
    return goesOn(physics.world, sim.collider.shape, { x: at.x, y: y + sim.rideHeight + 0.05, z: at.z }, at.heading, AWAY, on - y);
  }
  /** what a street has to have for this vehicle (a tank is wider than many an alley) */
  private get size() {
    const { width } = this.stage.car().sim.spec.size;
    return { width, least: width + ROOM };
  }

  private put(at: Spot) {
    const { position: p } = this.stage.car().sim;
    if (Math.hypot(at.x - p.x, at.z - p.z) > 80) (this.jumped = true), (this.timers.place = 0);
    this.stage.place(at);
    this.duel?.run.moved();
    if (this.path) this.path.lost = 0;
  }

  /** Somewhere else in the town, through the dark (a station on the map). Resolves when one is there; false: one is not. */
  async warp(x: number, z: number): Promise<boolean> {
    const at = this.town.berth(x, z, { max: 700, wide: true, inside: true, ...this.size }) ?? this.town.berthInside(x, z, this.size);
    return !!at && !this.duel && this.cut(null, at);
  }

  /**
   * The picture goes dark, `act` happens and the vehicle is put to `place`; it comes back once the ground there stands
   * (`City` builds it round the camera). Where none comes one is taken back to where there was some.
   */
  private cut(act: Cut['act'] | null, place: Cut['place']): Promise<boolean> {
    return new Promise((done) => this.cuts.push({ act: act ?? (() => undefined), place, back: false, done, stage: 'due', at: 0 }));
  }

  private darkness(real: number) {
    const c = this.cuts[0], now = performance.now();
    if (c?.stage === 'due' && !this.flashes.size) c.stage = 'out';
    if (!c || c.stage === 'due') {
      this.hud.fade = Math.max(0, this.hud.fade - real / LIGHTEN);
      return;
    }
    if (c.stage === 'out') {
      this.hud.fade = Math.min(1, this.hud.fade + real / DARKEN);
      if (this.hud.fade < 1) return;
      if (c.act() === false) c.place = null;
      if (c.place) this.put(c.place);
      c.stage = 'wait';
      c.at = now;
      return;
    }
    const s = now - c.at, coming = !!c.place && (s < 60 || this.stage.city.stream.progress(c.place.x, c.place.z, GROUND)[0] > 0);
    // no ground: it is waited for while it is on its way, else where there was some last (what could not be had is asked
    // for again). A grid's place holds the vehicle until the green light, and whoever goes on to one does not wait here.
    if (c.place && !this.duel && this.cuts.length < 2 && this.bare(c.place)) {
      if (c.back || !this.memory.at || (coming && s < WAIT_GROUND)) return;
      this.put((c.place = this.memory.at));
      c.back = true;
      c.at = now;
      return;
    }
    if (coming && s < WAIT) return;
    // (on the ground as it is now, which may lie a little higher than the one known from far; and not in a post there)
    if (c.place) this.put(this.duel || this.free(c.place) ? c.place : (this.berthHere(c.place.x, c.place.z, c.place.heading) ?? c.place));
    this.cuts.shift();
    c.done(!c.back);
  }

  // ------------------------------------------------------------------ the way

  setWaypoint(to: { x: number; z: number; name: string } | null) {
    this.memory.waypoint = this.hud.waypoint = to;
    this.timers.route = 0;
    if (!this.duel) this.path = null;
    if (to && !this.duel) this.route();
  }

  /** The way to the waypoint from here (none while none is set). */
  private route() {
    const to = this.memory.waypoint, { x, z } = this.stage.car().sim.position;
    this.path = null;
    this.asked = this.t;
    const way = to && this.town.lead(x, z, this.heading(), to);
    if (way) this.follow(new RouteLine(way.points));
  }

  private follow(line: RouteLine) {
    const net = this.town.net;
    this.path = {
      line, s: 0, off: 0, lost: 0,
      turns: turnsOf(line).map((t) => {
        const p = line.sample(t.s + 30), on = net.nearest(p.x, p.z, { max: 16, heading: p.heading });
        return { ...t, street: on ? net.name(on.street) : '' };
      }),
    };
    this.pathSeq++;
  }

  private guide(dt: number) {
    const { sim } = this.stage.car(), { x, z } = sim.position, d = this.duel, h = this.hud;
    const p = this.path;
    if (!p) {
      h.guide = null;
      // (none found from where one stood: asked again now and then)
      if (!d && this.memory.waypoint && this.t - this.asked > 4) this.route();
      return;
    }
    if (d) (p.s = d.run.s), (p.off = d.run.off);
    else {
      const at = p.line.nearest(x, z, Math.max(0, p.s - 60), p.s + 240);
      p.s = at.s;
      p.off = at.off;
      p.lost = at.off > 38 ? p.lost + dt : 0;
      const w = this.memory.waypoint;
      if (!w || Math.hypot(w.x - x, w.z - z) < THERE || p.line.length - p.s < 12) {
        this.path = null;
        h.guide = null;
        this.memory.waypoint = h.waypoint = null;
        this.stage.audio()?.chime([784, 1047, 1319]);
        if (w) this.onArrive?.(w.name);
        return;
      }
      if (p.lost > 1.2 && this.t - this.asked > 2.5) {
        this.route();
        if (!this.path) return;
      }
    }
    const q = this.path!, t = nextTurn(q.turns, q.s);
    let off: number | null = null;
    if (q.off > 38) {
      const to = q.line.sample(Math.min(q.line.length, q.s + 12));
      off = wrap(Math.atan2(to.x - x, to.z - z) - this.heading());
    }
    const g = (h.guide ??= { line: q.line.points, s: 0, toGo: 0, seq: -1, turn: null, off: null });
    if (g.seq !== this.pathSeq) (g.line = q.line.points), (g.seq = this.pathSeq);
    g.s = q.s;
    g.toGo = q.line.length - q.s;
    g.off = off;
    g.turn = t && t.s - q.s < NEAR_TURN * (d ? 1 : 1.6) ? { kind: t.kind, left: t.angle > 0, distance: t.s - q.s, street: t.street as string } : null;
    // (the way runs against us, as on a side of a street that is one-way the other way, or it leaves to the side right
    // where it begins: that comes before any corner of it. In a battle there is a word of its own, `wrongWay`)
    const aside = wrap(q.line.sample(Math.min(q.line.length, q.s + 6)).heading - this.heading()), kind = kindOf(Math.abs(aside));
    this.aside = d || off !== null || Math.abs(aside) < (q.s < 10 ? 0.85 : 2) ? 0 : this.aside + dt;
    if (this.aside > 0.5) g.turn = { kind, left: aside > 0 && kind !== 'back', distance: 0, street: '' };
  }

  private roadAt(x: number, z: number, heading: number) {
    const net = this.town.net, on = net.nearest(x, z, { max: 18, heading, only: drivable });
    if (!on || Math.abs(Math.cos(on.heading - heading)) < 0.7) return { x, z, half: 4, y: null };
    const m = net.middle(on.street);
    return { x: on.x - Math.cos(on.heading) * m, z: on.z + Math.sin(on.heading) * m, half: Math.max(1.8, net.width(on.street) / 2), y: net.height(on) };
  }

  // ------------------------------------------------------------------ a battle

  /** Goals for a sprint from here (`pick`: another number, another choice). */
  offers(pick = 0): Offer[] {
    const p = this.stage.car().sim.position;
    return this.town.planner.offers(p.x, p.z, 6, pick);
  }

  /** The sprint to a goal with these players (ids; ourselves first), as it would be asked for; null: no way or no place to start. */
  plan(goal: Goal, others: readonly number[]): Promise<Sprint | null> {
    const p = this.stage.car().sim.position, physics = this.stage.city.physics;
    const racers = [{ car_id: this.stage.car().sim.spec.id }, ...others.map((id) => ({ car_id: this.net?.peer(id)?.car ?? ('hayate' as CarId) }))];
    return this.town.planner.plan(p.x, p.z, goal, racers, {
      // (where the ground stands it has to be road: no island, no post; and nobody waits for the start on the rails)
      clear: (x, z) => {
        const k = physics.kindAt(x, z);
        return (k < 0 || k === KIND.road) && !this.onRails(x, z, 1);
      },
      breathe: () => new Promise((r) => setTimeout(r, 0)),
    });
  }

  /** The battle we are in as the server has it now (null: none any more). `me`: our id. */
  setBattle(b: RoamBattle | null, me: number) {
    const d = this.duel;
    if (d && b && d.b.id === b.id) {
      d.b = b;
      return;
    }
    if (d) this.leaveBattle(d);
    if (!b) return;
    const now = this.stage.serverNow(), at = phaseOf(b, me, now);
    if (at.phase === 'over' || at.phase === 'out' || at.phase === 'home') return;
    const fresh: Duel = { b, me, run: new BattleRun(b.route), start: this.stage.toLocal(b.start_at_ms), lined: false, count: 0, phase: at.phase, told: false, goal: this.goalOf(b.route) };
    this.duel = fresh;
    this.follow(fresh.run.line);
    const slot = Math.max(0, b.racers.findIndex((r) => r.id === me)), place = gridPlaces(b.racers, b.route.start)[slot];
    void this.cut(() => {
      if (this.duel !== fresh) return false;
      this.mark(fresh);
      if (b.time_of_day !== this.stage.time()) this.setSky(b.time_of_day);
      fresh.lined = true;
    }, place);
  }

  private mark(d: Duel) {
    if (this.gates.group.parent !== this.stage.root) return;
    this.gates.set(d.b.route, d.run.line, d.goal);
  }

  /** where a route ends, by name ('': nothing is near) */
  goalOf(route: { points: readonly (readonly [number, number])[] }) {
    const end = route.points[route.points.length - 1];
    return end ? this.goalName(end[0], end[1]) : '';
  }

  private goalName(x: number, z: number) {
    let best = '', least = 420;
    for (const g of this.town.planner.goals) for (const on of g.on) {
      const d = Math.hypot(on.x - x, on.z - z);
      if (d < least) (least = d), (best = g.name);
    }
    return best;
  }

  private leaveBattle(d: Duel) {
    this.duel = null;
    this.path = null;
    this.hud.race = null;
    this.gates.set(null, null);
    this.stage.music(false);
    if (d.lined && this.own !== this.stage.time()) void this.cut(() => {
      if (!this.duel) this.setSky(this.own);
    }, null);
    if (this.memory.waypoint) this.route();
  }

  private setSky(t: TimeOfDay) {
    this.stage.setTime(t);
    this.relight();
  }
  /** The sky of one's own (the battles have the asker's). */
  setTime(t: TimeOfDay) {
    this.own = t;
    if (!this.duel) this.setSky(t);
  }
  private relight() {
    this.peers.relight();
    this.gates.light(this.stage.night());
  }

  private race(now: number) {
    const d = this.duel, h = this.hud, audio = this.stage.audio();
    if (!d) return;
    const { b, run, me } = d;
    d.start = this.stage.toLocal(b.start_at_ms);
    const at = phaseOf(b, me, this.stage.serverNow());
    // (home by our own clock before the server has said so)
    const phase: BattlePhase = run.finishMs !== null && at.phase === 'racing' ? 'home' : at.phase;
    if (d.lined && phase === 'count' && at.count !== d.count) audio?.beep(660, 0.18, 'square', 0.18);
    d.count = at.count;
    if (phase !== d.phase) {
      const was = d.phase;
      d.phase = phase;
      if (phase === 'racing' && d.lined && (was === 'grid' || was === 'count')) {
        audio?.beep(1320, 0.5, 'square', 0.22);
        this.stage.music(true);
      }
    }
    const rows: RoamRow[] = b.racers.map((r) => {
      const peer = r.id === me ? null : this.net?.peer(r.id) ?? null;
      const s = r.id === me ? run.s : peer?.s ?? 0, fin = r.finish_ms ?? (r.id === me ? run.finishMs : peer?.fin ?? null);
      return { id: r.id, name: r.name, slot: r.slot, me: r.id === me, s, finMs: fin, out: r.retired };
    });
    const runners = rows.map((r) => ({ id: r.id, s: r.s, finishMs: r.finMs, retired: r.out })), st = standing(runners, me);
    rows.sort((x, y) => standing(runners, x.id).place - standing(runners, y.id).place);
    const race = (h.race ??= { id: b.id } as NonNullable<RoamHud['race']>);
    Object.assign(race, {
      id: b.id, phase: d.lined ? phase : 'grid', count: at.count, left: at.left / 1000, ms: run.finishMs ?? Math.max(0, now - d.start), place: st.place, of: st.of, ahead: st.ahead, behind: st.behind,
      toGo: run.toGo, gates: { passed: run.passed, of: b.route.checkpoints.length }, wrongWay: run.wrongWay && phase === 'racing', offRoute: run.offRoute && phase === 'racing', rows,
    });
    this.gates.update(run.passed, run.s, now / 1000);
  }

  /** the battle one is in, as the engine has it */
  get battle() {
    return this.duel && { id: this.duel.b.id, phase: this.duel.phase, goal: this.duel.goal, lined: this.duel.lined, run: this.duel.run };
  }

  // ------------------------------------------------------------------ headlights flashed

  /** A vehicle flashes its headlights so many times (`flash.ts`): ours (null) or another player's, if it is drawn. */
  flash(id: number | null, times: number) {
    this.flashes.set(id, { at: this.t, times });
  }

  private flashing() {
    for (const [id, f] of this.flashes) {
      const level = flashLevel(this.t - f.at, f.times);
      (id === null ? this.stage.car().visual : this.peers.visual(id))?.flash(level);
      if (level === null) this.flashes.delete(id);
    }
  }

  // ------------------------------------------------------------------ every frame

  /** Before the camera: `at` (ms, our clock) is the moment our own vehicle is drawn at. `real`: s of the wall clock. */
  frame(dt: number, real: number, at: number) {
    this.t += real;
    const { sim } = this.stage.car(), now = performance.now(), wallMs = Math.min(250, Math.max(0, at - this.lastFrame));
    this.lastFrame = at;
    if (this.net) {
      this.net.frame(at, wallMs, sim.position);
      this.peers.update(this.net.peers(), dt, wallMs, this.stage.timeScale());
    }
    this.flashing();
    this.darkness(real);
    this.race(now);
    this.guide(real);
    this.border(real);
    const h = this.hud;
    h.x = sim.position.x;
    h.z = sim.position.z;
    h.heading = this.heading();
    if ((this.timers.place -= real) <= 0) {
      this.timers.place = 0.25;
      this.names(0.25);
    }
    if ((this.timers.find -= real) <= 0) {
      this.timers.find = 0.5;
      this.find();
    }
    if ((this.timers.at -= real) <= 0 && !this.cuts.length && !sim.isFlipped && this.town.ward.open(h.x, h.z)) {
      const at = { x: h.x, z: h.z, heading: h.heading, y: sim.position.y };
      if (!this.bare(at)) (this.timers.at = 1), (this.memory.at = at);
    }
  }

  private heading() {
    const f = this.stage.car().sim.forward;
    return Math.atan2(f.x, f.z);
  }

  /** A name is taken once one has been on that street for a moment, and kept for a while where there is none. */
  private names(step: number) {
    const { x, z } = this.hud, h = this.hud, on = this.town.streetAt(x, z, h.heading), name = on?.name ?? '';
    const a = this.street;
    const near = h.crossing ? this.town.crossingAt(x, z, 130) : this.town.crossingAt(x, z, 70);
    h.crossing = near?.name ?? '';
    if (this.jumped) {
      this.jumped = false;
      h.street = name;
      h.town = '';
      h.placeSeq++;
    }
    if (name && name !== h.street) {
      a.s = a.name === name ? a.s + step : 0;
      a.name = name;
      if (a.s >= 0.75) (h.street = name), h.placeSeq++;
    } else a.s = 0;
    a.none = name ? 0 : a.none + step;
    if (a.none > 6 && h.street) (h.street = ''), h.placeSeq++;
    const { physics, files } = this.stage.city, town = files.index.towns[physics.townAt(x, z)]?.name || this.town.ward.town(x, z), b = this.quarter;
    if (town && town !== h.town) {
      b.s = b.name === town ? b.s + step : 0;
      b.name = town;
      if (b.s >= 1 || !h.town) (h.town = town), h.placeSeq++;
    } else b.s = 0;
  }

  private find() {
    const { x, z } = this.hud, m = this.memory;
    if (this.duel || this.hud.fade > 0) return;
    for (const f of this.town.finds) {
      if (m.found.has(f.id) || (f.x - x) ** 2 + (f.z - z) ** 2 > f.r * f.r) continue;
      m.found.add(f.id);
      this.hud.found = { find: f, count: this.town.finds.reduce((n, g) => n + (m.found.has(g.id) ? 1 : 0), 0), of: this.town.finds.length, seq: (this.hud.found?.seq ?? 0) + 1 };
      this.stage.audio()?.chime([988, 1319]);
      m.onFound?.(f);
      // (one at a time: the next in half a second)
      return;
    }
  }

  /** Nobody leaves the town: some way over the ward's border one is told and brought back after a while; at its end and in water at once. */
  private border(real: number) {
    const { x, z } = this.hud, h = this.hud, { sim } = this.stage.car();
    if (this.cuts.length || (this.timers.edge -= real) > 0) return;
    const step = 0.2;
    this.timers.edge = step;
    const { physics } = this.stage.city, over = sim.position.y + 1;
    // (a bridge's road lies over the water: whoever is on it is not in it)
    this.timers.wet = physics.kindAt(x, z) === KIND.water && physics.floorUnder(x, z, over) === null ? this.timers.wet + step : 0;
    // (nothing carries a vehicle that has got under the land)
    this.timers.under = (physics.surface(x, z, over) ?? -Infinity) > over ? this.timers.under + step : 0;
    if (this.timers.under > 0.5) return (this.timers.under = 0), this.recover();
    const f = this.stage.city.files.far, end = Math.min(x - f.x0, z - f.z0, f.x0 + (f.nx - 1) * f.step - x, f.z0 + (f.nz - 1) * f.step - z);
    this.out = this.town.ward.open(x, z) ? 0 : this.out + step;
    h.outside = this.out > 0 ? Math.max(0, OUTSIDE - this.out) : null;
    if (this.timers.wet > 1.5 || this.out > OUTSIDE || (this.out > 0 && (end < END || this.town.ward.margin(x, z) < -LOST))) {
      this.out = this.timers.wet = 0;
      h.outside = null;
      const d = this.duel;
      if (d && d.phase === 'racing') return this.recover();
      const at = this.berthHere(x, z, Math.atan2(-sim.forward.x, -sim.forward.z)) ?? this.berthHere(x, z, this.heading());
      if (at) void this.cut(null, at);
    }
  }

  /** After the camera: the names over the vehicles, whom one can ask, what one hears. */
  look(dt: number) {
    const { camera } = this.stage, h = this.hud, audio = this.stage.audio(), net = this.net, tags = h.tags;
    tags.length = 0;
    h.near = null;
    if (!net) return;
    camera.updateMatrixWorld();
    const test = (this.timers.tags -= dt) <= 0;
    if (test) this.timers.tags = 0.22;
    const busy = !!this.duel;
    for (const p of net.peers()) {
      if (!busy && !h.near && !p.inBattle && p.distance <= REACH && net.inRange(p.id) && this.accepting(p.id)) h.near = { id: p.id, name: p.name, slot: p.slot, car: p.car, distance: p.distance };
      // (in a battle of one's own the names are the rivals'; of the others only who is right here)
      if (tags.length >= TAGS || (!p.rival && p.distance > (busy ? TAG_AT_BATTLE : TAG_AT))) continue;
      if (!this.peers.over(p.id, _v)) {
        if (!p.rival || p.distance > 900) continue;
        // (a rival too far off to be drawn: the name says where)
        _v.copy(p.pose.position).y += 2.4;
      }
      if (test) this.hidden.set(p.id, !this.seen(p, _v));
      _w.copy(_v).project(camera);
      if (_w.z > 1 || Math.abs(_w.x) > 1.15 || Math.abs(_w.y) > 1.15) continue;
      const tag = (this.tagPool[tags.length] ??= {} as RoamTag);
      tag.id = p.id;
      tag.name = p.name;
      tag.slot = p.slot;
      tag.distance = p.distance;
      tag.x = (_w.x + 1) / 2;
      tag.y = (1 - _w.y) / 2;
      tag.hidden = this.hidden.get(p.id) ?? false;
      tag.rival = p.rival;
      tag.busy = p.inBattle && !p.rival;
      tags.push(tag);
    }
    if (audio) this.peers.sound(audio, camera.position);
  }

  private seen(p: RoamPeer, over: THREE.Vector3) {
    // (walls stand only round our own vehicle: a street further off is taken as open)
    return p.distance < 5 || inSight(this.stage.city.physics.world, this.stage.camera.position, over);
  }

  /** the vehicle's own specification, as the others see it: for probes */
  get state() {
    return { duel: this.battle, path: this.path && { length: this.path.line.length, s: this.path.s, turns: this.path.turns.length }, cuts: this.cuts.length, car: this.stage.car().sim.spec.id };
  }

  dispose() {
    this.over = true;
    // (the stay is over: nobody is to be told that a place was not reached)
    for (const c of this.cuts) c.done(true);
    this.cuts = [];
    this.connect(null);
    this.peers.dispose();
    this.gates.group.removeFromParent();
    // (never under their compile: it would hand them to the renderer again, and nobody would free them)
    void this.made.then(() => this.gates.dispose());
  }
}
