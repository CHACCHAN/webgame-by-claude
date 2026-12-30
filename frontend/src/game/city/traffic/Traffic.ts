// The town's traffic round the player, frame by frame. `schedule.ts` (in a worker) says second by second where each
// vehicle is; between two seconds its speed changes evenly, along the line it is given: everybody who is on time stands
// at the same place on every player's screen, and nothing about it is sent.
//
// What a player does to it is this machine's own business. A vehicle that finds somebody in its way leaves its time and
// drives by its own clock (`MODE.late`): it brakes, waits, sounds its horn, goes round what does not move, and a little
// faster than usual until it is on time again. One that is hit (`MODE.loose`) is a body among others until it stands,
// with its hazard lights on; when nobody looks it is back where its time has it. The parked ones (`Parked.ts`) are among
// the others in all this, but that they have no time: they stand at their place, and are back there after a hit.
//
// No DOM, no React, no renderer (`TrafficView.ts` draws what stands in `shown`).
import * as THREE from 'three';
import { GROUP_CAR, GROUP_PROXY, GROUP_WALL, RAPIER, groups } from '../../vehicle/PhysicsWorld';
import { KIND, type Controller } from '../format';
import { light } from '../signals';
import type { LevelCrossings } from './crossings';
import type { Kind } from './fleet';
import { APART, BACK, FIELD, FIELDS, FLAG, SPOT, wanted, type Second } from './schedule';
import { EPOCH } from './timetable';

/** somebody who is not part of the timetable: the own vehicle (`solid`: it has a body here), online peers */
export interface Player {
  x: number;
  z: number;
  /** the middle of its box */
  y?: number;
  /** 0 = +z, a quarter turn = +x */
  heading: number;
  /** m/s along the heading (< 0 backwards) */
  speed: number;
  halfLength: number;
  halfWidth: number;
  solid?: boolean;
  /** just put down there (a start, a battle's grid, R, a station): what stood at that place gives way */
  put?: boolean;
}
/** what the traffic asks of the ground (`CityPhysics`) */
export interface Ground {
  surface(x: number, z: number, from: number): number | null;
  heightAt(x: number, z: number): number | null;
  /** KIND at a place, −1 = not known */
  kindAt(x: number, z: number): number;
  /** whether a place at the height `y` (m) is in a tunnel */
  indoors?(x: number, z: number, y: number): boolean;
}
/** a model's measures: from its origin to its nose, to the front and the rear axle (m, + ahead), half the distance between left and right wheels, a wheel's radius, its height */
export interface Build {
  nose: number;
  front: number;
  rear: number;
  track: number;
  radius: number;
  height: number;
}

export const MODE = { time: 0, late: 1, loose: 2, parked: 3 } as const;

/** places kept of the line a vehicle drives along (one a second at most; as many as that of one that has been held up), numbers a place; seconds kept, numbers a second */
const LINE = 64, LONGEST = 512, L = 8, SECS = 16, S = 4;
/** m between the places where the ground under a vehicle is measured, and how many of them are kept */
const KNOT = 1.5, KNOTS = 32;
/** m of ground over a carriageway that make a tunnel of it (4.5 m for the vehicles, and what carries the ground) */
const COVER = 6;
/** m ahead of a vehicle's nose at which the road is measured for the light of its lamps, and how far away that is still done */
export const LAY = [2.6, 7.5, 15], LAID = 135;
/** m: closer than this a vehicle has a body, and it keeps it up to there; how many bodies there are */
const SOLID = 42, SOFT = 56, BODIES = 24;
/** m: nobody sees a car come or go beyond this; nor behind the camera, unless it is this close */
const SIGHT = 430, CLOSE = 32;
/** m/s² it brakes with when it must; what it leaves between itself and the one before it, and what it leaves to be able to go round what should not stand there (m) */
const HARD = 7.5, SOFTLY = 3, STAND = 1.8, ROUND = 5;
/** m from the stop line before a level crossing to its gate */
const LINE_OFF = 2;
/** m/s: a push that changes its speed by more than this is a hit */
const HIT = 0.9;
/** m that are free before and behind somebody who is put down on the road, and beside him */
const FREE = { ahead: 9, behind: 3, beside: 0.35 };
/** rad: a vehicle that would stand parked more tilted than this is not there (`parking.ts` looks for level ground: `STEEP`) */
const TILT = 0.1;
/** the point of a vehicle that is on its line: so much of the wheelbase ahead of the rear axle (√½: the rear axle runs as far inside a bend as the front one outside) */
const TOW = Math.SQRT1_2;
/** s a parked vehicle that was hit has its hazard lights on */
const ALARM = 25;
/** m/s² of a locked wheel along and across */
const SKID = 6.4;

const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Sphere(), _m = new THREE.Matrix4();

export class Car {
  mode: number = MODE.time;
  /** drawn, solid, in the others' way */
  shown = false;
  // ---- as it is drawn: the middle of its length on the road, 0 = +z, the slope along and across (nose up and right side down > 0)
  x = 0;
  y = NaN;
  z = 0;
  heading = 0;
  pitch = 0;
  roll = 0;
  /** m/s along its line; radians its wheels have turned and its front wheels are turned (+ = to the left) */
  v = 0;
  spin = 0;
  steer = 0;
  brake = false;
  /** −1 left, 1 right, 2 both (hazard lights), 0 none */
  blink = 0;
  /** in a tunnel, where everybody has his lamps on by day too */
  indoors = false;
  /** how much of its lamps is seen (the motorway's fade in and out far ahead) */
  fade = 1;
  /** m from the camera */
  far = 0;
  /** how long it has been shown (s; the lamps come up over a moment) */
  age = 0;

  // ---- its time
  /** where its time has it (odometer, m), how fast, how it gathers speed there; false: nothing is known for this moment */
  so = 0;
  sv = 0;
  sa = 0;
  known = false;
  flags = 0;
  /** SECS × (second, odometer, speed, flags) */
  readonly secs = new Float64Array(SECS * S).fill(-1);
  last = -1;
  /** it is not told about any more from this second on (`out`: it drives out of the map) */
  goneAt = Infinity;
  out = false;
  /** in sight still, and nothing is known of it: it stands there with its hazard lights on until nobody looks */
  lost = false;
  // ---- its line: LINE (or more: `extend`) × (odometer, x, z, dx, dz, free speed, height of the bridge or underpass, 1 = that of an underpass), the newest at `n − 1`
  line = new Float64Array(LINE * L);
  /** it is told no further: its place is too far behind */
  cut = false;
  n = 0;
  /** m it can still go on before it will have to stand behind somebody, or at a light (`drive`) */
  stops = 1e9;
  /** stop lines it has to pass if it is late: 8 (or more: `stopAt`) × (odometer, light; `Second.lines`) */
  halts = new Float64Array(16).fill(-1);
  halt = 0;

  // ---- on its own clock
  /** odometer of its front */
  o = 0;
  /** beside its line (m to the right): from q0 to q1 over `ql` m from `qo` on */
  q0 = 0;
  q1 = 0;
  qo = 0;
  ql = 1;
  /** back into its lane from this odometer on */
  until = Infinity;
  /** where the one stands it is going round */
  bx = NaN;
  bz = NaN;
  /** s it has waited for somebody who is in its way, and for whom; another vehicle it does not wait for, and until when */
  wait = 0;
  waits: Car | Player | null = null;
  bold = 0;
  over: Car | null = null;
  horns = 0;
  /** what is left of a turn it was given (rad); how far it is pushed off its line (m) */
  turned = 0;
  offX = 0;
  offZ = 0;
  // ---- hit
  vx = 0;
  vz = 0;
  w = 0;
  /** s it has stood, how hard it was hit (m/s) */
  stood = 0;
  force = 0;
  /** nod and lean of the body on its springs (rad; the wheels stay on the road) */
  nod = 0;
  lean = 0;
  /** the way its body points (rad) with the place `trail` puts on the line at this odometer reading (NaN: not worked out yet) */
  yaw = 0;
  /** … and the way its line goes there */
  way = 0;
  towO = NaN;
  /** the odometer reading its place was last worked out for: whoever stands is left standing (NaN: anew) */
  posed = NaN;
  /** the place of its line it was last found behind: the next one is looked for from there */
  near = 0;
  /** heights of the road `LAY` m ahead of its nose, a metre to the left and to the right of its way (NaN: not known) */
  readonly lay = new Float32Array(2 * LAY.length).fill(NaN);

  // ---- the ground under its line
  readonly hk = new Int32Array(KNOTS).fill(-1);
  readonly hl = new Float32Array(KNOTS);
  readonly hr = new Float32Array(KNOTS);
  hy = NaN;

  body: Body | null = null;

  /** `home`: where it stands parked (it has no time then); `waits`: a taxi, its driver at the wheel; `stops`: it has stopped at the kerb for a moment, its hazard lights on */
  constructor(readonly key: number, readonly epoch: number, readonly id: number, readonly type: number, readonly kind: Kind, readonly build: Build, readonly home: { x: number; z: number; heading: number; waits?: boolean; stops?: boolean } | null = null) {
    if (home) (this.mode = MODE.parked), (this.shown = true), (this.x = home.x), (this.z = home.z), (this.heading = home.heading), (this.age = 9);
  }
  /** the ground under it is measured anew */
  anew() {
    this.hk.fill(-1);
    this.posed = NaN;
  }
}

/** a rigid body lent to a vehicle near the player */
interface Body {
  rigid: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  type: number;
  car: Car | null;
  /** the velocity it was given at the last step */
  vx: number;
  vz: number;
  w: number;
  armed: boolean;
  /** m others have pushed it lately, in touches that were no hits */
  push: number;
  /** where the car's own pose is, at the time `since` 0 of this frame, and how fast it goes on from there */
  x: number;
  z: number;
  heading: number;
}

/** a sound at a place */
export interface Call {
  x: number;
  y: number;
  z: number;
  car: Car;
}

export class Traffic {
  readonly cars = new Map<number, Car>();
  // The worker tells several seconds ahead. A number leaving the west
  // edge of the map can already be due at a different entrance. Feed
  // each trip its own line and switch bodies only when the next is due.
  private readonly arrivals = new Map<number, { t: number; car: Car }[]>();
  /** those that stand parked near the player (`Parked.ts`) */
  readonly parked = new Set<Car>();
  /** those that are drawn, solid and in the way, for this frame */
  readonly shown: Car[] = [];
  /** horns sounded in this frame */
  readonly horns: Call[] = [];
  /** how many of all the vehicles there are (0 … 1); the same ones for everybody */
  share = 1;
  /** the level crossings that shut (null: there are none that do) */
  crossings: LevelCrossings | null = null;
  /** live numbers for a probe */
  readonly count = { shown: 0, late: 0, loose: 0, parked: 0, bodies: 0, hidden: 0 };

  private readonly pool: Body[] = [];
  private readonly solid: RAPIER.Collider[] = [];
  private readonly loose: Car[] = [];
  private readonly frustum = new THREE.Frustum();
  private looks = false;
  private readonly eye = new THREE.Vector3(NaN, 0, 0);
  private now = 0;
  private since = 0;
  /** until then vehicles may appear in full view (nothing was there before: the loading screen, a jump across the town) */
  private open = -1;
  private newest = 0;
  private turn = 0;
  /** s without a step of the physics (the game is paused): the bodies stay where they were meanwhile */
  private quiet = 0;
  // the last answer of `at`
  private px = 0;
  private pz = 0;
  private pdx = 0;
  private pdz = 1;
  private pf = 0;
  private py = NaN;
  private pu = 0;

  constructor(private readonly ground: Ground, private readonly fleet: readonly Kind[], private readonly builds: readonly Build[], private readonly controllers: readonly Controller[], private readonly physics: { world: RAPIER.World } | null = null) {}

  /** the last second that was told (−1 = none yet) */
  told = -1;
  /** vehicles of the last epoch are in sight still: they have to be told on */
  old = false;

  // ---- what the worker says
  feed(second: Second) {
    const { cars, born, lines, epoch, t } = second;
    this.told = Math.max(this.told, t), (this.newest = Math.max(this.newest, epoch));
    const fresh = new Map<number, number>();
    for (let i = 0; i < born.length; i += 1 + BACK * SPOT) fresh.set(born[i], i + 1);
    for (let i = 0; i < cars.length; i += FIELDS) {
      const id = cars[i + FIELD.id], key = epoch * 8192 + id, flags = cars[i + FIELD.flags];
      if (!wanted(id, this.share)) continue;
      const queue = this.arrivals.get(key);
      let c = queue?.at(-1)?.car ?? this.cars.get(key);
      if (flags & FLAG.gone) {
        if (c) (c.goneAt = Math.min(c.goneAt, t)), (c.out = (flags & FLAG.out) !== 0);
        continue;
      }
      const at = fresh.get(id);
      if (at !== undefined) {
        const type = cars[i + FIELD.type], car = new Car(key, epoch, id, type, this.fleet[type], this.builds[type]);
        if (queue) {
          if (!c?.out) queue.pop(); // a refresh of the same upcoming trip
          queue.push({ t, car });
        } else if (c?.out) this.arrivals.set(key, [{ t, car }]);
        else {
          if (c) this.drop(c);
          this.cars.set(key, car);
        }
        c = car;
        for (let k = 0; k < BACK; k++) {
          const b = at + k * SPOT;
          if (!Number.isNaN(born[b])) this.extend(c, born[b], born[b + 1], born[b + 2], born[b + 3], born[b + 4], born[b + 5], born[b + 6], born[b + 7]);
        }
      } else if (!c) continue;
      const o = cars[i + FIELD.odo], k = (t & (SECS - 1)) * S;
      (c.secs[k] = t), (c.secs[k + 1] = o), (c.secs[k + 2] = cars[i + FIELD.v]), (c.secs[k + 3] = flags), (c.last = t);
      if (!c.n || o - Traffic.end(c) >= APART) this.extend(c, o, cars[i + FIELD.x], cars[i + FIELD.z], cars[i + FIELD.dx], cars[i + FIELD.dz], cars[i + FIELD.free], cars[i + FIELD.y], cars[i + FIELD.under]);
    }
    for (let i = 0; i < lines.length; i += 3) {
      const key = epoch * 8192 + lines[i];
      const c = this.arrivals.get(key)?.at(-1)?.car ?? this.cars.get(key);
      if (c) this.stopAt(c, lines[i + 1], lines[i + 2]);
    }
  }
  private stopAt(c: Car, o: number, line: number) {
    let i = 2 * (c.halt % (c.halts.length / 2));
    // (one that has been held up has the oldest of them still before it)
    if (c.halts[i] > c.o && c.mode !== MODE.time && c.halts.length < 128) {
      const more = new Float64Array(2 * c.halts.length).fill(-1);
      more.set(c.halts), (c.halt = c.halts.length / 2), (c.halts = more), (i = 2 * c.halt);
    }
    (c.halts[i] = o), (c.halts[i + 1] = line), c.halt++;
  }
  private extend(c: Car, o: number, x: number, z: number, dx: number, dz: number, free: number, y: number, under: number) {
    if (c.cut) return;
    let a = c.line;
    const m = a.length / L, end = Traffic.end(c);
    // the places it has yet to drive over are kept, however late somebody in its way has made it
    if (c.n >= m && c.mode !== MODE.time && a[((c.n + 1) % m) * L] > c.o - c.kind.length - 3 * APART) {
      // (kilometres: it goes on to the end of what it knows, and is gone when nobody looks)
      if (m >= LONGEST) return void ((c.cut = true), (c.goneAt = Math.min(c.goneAt, c.last)));
      a = new Float64Array(2 * a.length);
      for (let k = c.n - m; k < c.n; k++) a.set(c.line.subarray((k % m) * L, (k % m) * L + L), (k % (2 * m)) * L);
      c.line = a;
    }
    const i = (c.n++ % (a.length / L)) * L;
    // the ground past the end of its line was measured straight on: it may turn off there
    for (let k = 0; k < KNOTS; k++) if (c.hk[k] * KNOT > end) c.hk[k] = -1;
    (a[i] = o), (a[i + 1] = x), (a[i + 2] = z), (a[i + 3] = dx), (a[i + 4] = dz), (a[i + 5] = free), (a[i + 6] = y), (a[i + 7] = under);
  }

  /** the odometer reading its line is known up to */
  private static end(c: Car) {
    return c.n ? c.line[((c.n - 1) % (c.line.length / L)) * L] : 0;
  }

  /** Where its time has a vehicle now. */
  private due(c: Car, now: number) {
    const k = Math.floor(now), a = c.secs, i = (k & (SECS - 1)) * S, j = ((k + 1) & (SECS - 1)) * S;
    if (a[i] !== k) {
      c.known = false;
      return;
    }
    const x = now - k, v0 = a[i + 2], v1 = a[j] === k + 1 ? a[j + 2] : v0;
    (c.known = true), (c.so = a[i + 1] + v0 * x + ((v1 - v0) * x * x) / 2), (c.sv = v0 + (v1 - v0) * x), (c.sa = v1 - v0), (c.flags = a[i + 3]);
  }

  /** The place on a vehicle's line at an odometer reading: a curve through the places it is given, whose directions are known too. */
  private at(c: Car, o: number) {
    const a = c.line, n = c.n, size = a.length / L, oldest = Math.max(0, n - size);
    let k = Math.max(oldest, Math.min(n - 1, c.near));
    while (k < n - 1 && a[((k + 1) % size) * L] <= o) k++;
    while (k > oldest && a[(k % size) * L] > o) k--;
    c.near = k;
    const i = (k % size) * L, d = o - a[i];
    if (k === n - 1 || d < 0) {
      // before the first place or past the last one: straight on
      (this.pdx = a[i + 3]), (this.pdz = a[i + 4]), (this.px = a[i + 1] + this.pdx * d), (this.pz = a[i + 2] + this.pdz * d), (this.pf = a[i + 5]), (this.py = a[i + 6]), (this.pu = a[i + 7]);
      return;
    }
    const j = ((k + 1) % size) * L, h = a[j] - a[i], f = d / h, f2 = f * f, f3 = f2 * f, h1 = (f3 - 2 * f2 + f) * h, h2 = 3 * f2 - 2 * f3, h0 = 1 - h2, h3 = (f3 - f2) * h;
    this.px = h0 * a[i + 1] + h1 * a[i + 3] + h2 * a[j + 1] + h3 * a[j + 3];
    this.pz = h0 * a[i + 2] + h1 * a[i + 4] + h2 * a[j + 2] + h3 * a[j + 4];
    const g0 = (6 * f2 - 6 * f) / h, g1 = 3 * f2 - 4 * f + 1, g3 = 3 * f2 - 2 * f, dx = g0 * (a[i + 1] - a[j + 1]) + g1 * a[i + 3] + g3 * a[j + 3], dz = g0 * (a[i + 2] - a[j + 2]) + g1 * a[i + 4] + g3 * a[j + 4], m = Math.hypot(dx, dz) || 1;
    (this.pdx = dx / m), (this.pdz = dz / m);
    (this.pf = f < 0.5 ? a[i + 5] : a[j + 5]), (this.pu = f < 0.5 ? a[i + 7] : a[j + 7]);
    const y0 = a[i + 6], y1 = a[j + 6];
    this.py = Number.isNaN(y0) ? (f > 0.5 ? y1 : NaN) : Number.isNaN(y1) ? (f < 0.5 ? y0 : NaN) : y0 + (y1 - y0) * f;
  }
  /** m to the right of its line it drives at an odometer reading */
  private static aside(c: Car, o: number) {
    if (!c.q0 && !c.q1) return 0;
    const f = Math.min(1, Math.max(0, (o - c.qo) / c.ql));
    return c.q0 + (c.q1 - c.q0) * f * f * (3 - 2 * f);
  }
  private onLine(c: Car, o: number) {
    this.at(c, o);
    const q = Traffic.aside(c, o);
    if (q) (this.px -= this.pdz * q), (this.pz += this.pdx * q);
  }

  // ---- a frame
  /**
   * `now`: s of the clock all players share; `eye`: the camera's place (and the camera itself, to know what is in
   * view); `players`: everybody the vehicles must look out for.
   */
  update(now: number, dt: number, eye: THREE.Vector3, players: readonly Player[], camera?: THREE.Camera) {
    this.now = now;
    this.since = 0;
    this.horns.length = 0;
    // (what they are behind by then is no push)
    if ((this.quiet += dt) > 0.1) for (const b of this.pool) b.armed = false;
    if (this.told < 0 || !(this.eye.distanceToSquared(eye) < 150 * 150)) this.open = now + 3;
    this.eye.copy(eye);
    this.looks = !!camera;
    if (camera) this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const { shown, loose, count } = this;
    for (const [key, queue] of this.arrivals) {
      while (queue.length && queue[0].t <= now) {
        const old = this.cars.get(key);
        if (old) this.drop(old);
        this.cars.set(key, queue.shift()!.car);
      }
      if (!queue.length) this.arrivals.delete(key);
    }
    for (const p of players) if (p.put) this.part(p);
    // ---- who is where by the timetable, who comes, who goes
    loose.length = 0;
    let seam = false;
    for (const c of this.cars.values()) {
      this.due(c, now);
      const old = now >= (c.epoch + 1) * EPOCH, early = now < c.epoch * EPOCH;
      if (!c.shown) {
        // nothing is known of it any more, or its epoch is over
        if (now > c.goneAt || old || (now > c.last + 1 && c.last < this.told - 2)) this.drop(c);
        else if (c.known && !early && c.n > 1) this.appear(c, now, players);
        continue;
      }
      const lost = (c.lost = !c.known || now >= c.goneAt);
      // (where the map ends it drives on for a little, and is gone)
      if (((lost || old) && !this.seen(c.x, c.y, c.z)) || (lost && c.out && c.o > Traffic.end(c) + 20)) {
        this.drop(c);
        continue;
      }
      if (old) seam = true;
      if (lost && c.mode === MODE.time) this.leave(c);
    }
    // ---- those in the way: whoever is not on time (and as long as two epochs' vehicles are on the road, the old ones)
    shown.length = 0;
    for (const c of this.cars.values()) if (c.shown) {
      shown.push(c);
      if (c.mode !== MODE.time || (seam && now >= (c.epoch + 1) * EPOCH)) loose.push(c);
    }
    const driven = shown.length;
    for (const c of this.parked) {
      if (c.mode === MODE.parked && Number.isNaN(c.y)) {
        // (told anew, or back in its bay unseen: where a player stands by now the bay is his until he has been far away)
        if (players.some((p) => this.overlap(p, c))) {
          this.drop(c);
          continue;
        }
        this.wheels(c, 1);
      }
      // (the ground there is not what the survey's lattice says: nobody would have left it so)
      if (c.mode === MODE.parked && Math.max(Math.abs(c.pitch), Math.abs(c.roll)) > TILT && this.ground.kindAt(c.x, c.z) >= 0) {
        this.drop(c);
        continue;
      }
      shown.push(c);
      if (c.mode === MODE.loose) loose.push(c);
    }
    for (const c of shown) {
      if (c.mode === MODE.loose) this.slide(c, dt);
      else if (!c.home) this.drive(c, dt, players);
    }
    for (const p of players) if (!p.solid) this.ram(p);
    count.shown = driven;
    count.parked = shown.length - driven;
    count.late = count.loose = 0;
    // the ground is measured anew for a few in every frame (a tile may have come since)
    for (let i = 0; i < 3 && shown.length; i++) {
      const c = shown[this.turn++ % shown.length];
      if (c.home) this.wheels(c, 1);
      else c.anew();
    }
    for (const c of shown) {
      if (c.mode === MODE.parked) this.rest(c);
      else if (c.mode !== MODE.loose) this.pose(c, dt);
      c.age += dt;
      c.far = Math.hypot(c.x - eye.x, (Number.isNaN(c.y) ? eye.y : c.y) - eye.y, c.z - eye.z);
      // (each is asked every 16th frame)
      if (!c.home && (c.id + this.turn) % 16 === 0) c.indoors = this.ground.indoors?.(c.x, c.z, c.y + 1) ?? false;
      if (c.mode === MODE.late) count.late++;
      else if (c.mode === MODE.loose) count.loose++;
    }
    this.old = seam;
    count.hidden = this.cars.size - driven;
    this.lend(players);
  }

  /** nothing was there before (the loading screen, a jump across the town): whoever comes now may be seen to come */
  get fresh() {
    return this.now < this.open;
  }
  /** whether somebody who looks through the camera could see a car there */
  seen(x: number, y: number, z: number) {
    const { eye } = this, d = Math.hypot(x - eye.x, z - eye.z);
    if (d < CLOSE) return true;
    if (d > SIGHT) return false;
    if (!this.looks) return true;
    _s.center.set(x, Number.isNaN(y) ? eye.y : y + 1, z), (_s.radius = 5);
    return this.frustum.intersectsSphere(_s);
  }

  private appear(c: Car, now: number, players: readonly Player[]) {
    this.onLine(c, c.so - c.build.nose);
    const { px: x, pz: z } = this;
    if (now > this.open && this.seen(x, NaN, z)) return;
    // not into a player
    for (const p of players) if (Math.abs(p.x - x) < 40 && Math.abs(p.z - z) < 40) {
      this.at(c, c.so);
      if (this.close(p, x, z, this.pdx, this.pdz, c.sv, c.kind)) return;
    }
    // not into another one
    for (const q of this.shown) if (q.shown && Math.abs(q.x - x) < 9 && Math.abs(q.z - z) < 9 && Math.hypot(q.x - x, q.z - z) < (q.kind.length + c.kind.length) / 2 + 0.6) {
      this.at(c, c.so);
      // (side by side in two lanes is well)
      const dx = q.x - x, dz = q.z - z;
      if (Math.abs(-dx * this.pdz + dz * this.pdx) < (q.kind.width + c.kind.width) / 2 + 0.2) return;
    }
    (c.shown = true), (c.mode = MODE.time), (c.o = c.so), (c.v = c.sv), (c.age = now > this.open ? 0 : 9);
    (c.q0 = c.q1 = c.turned = c.offX = c.offZ = c.wait = c.horns = c.force = c.stood = 0), (c.until = Infinity), (c.bx = c.bz = NaN);
    c.anew(), (c.hy = NaN);
    this.shown.push(c);
  }
  /** Somebody is put down on the road: those that stand there, or could not stop before him, are gone until nobody looks. */
  part(p: Player) {
    for (const c of this.shown) if (Math.abs(p.x - c.x) < 40 && Math.abs(p.z - c.z) < 40 && this.close(p, c.x, c.z, this.sinOf(c), this.cosOf(c), c.v, c.kind)) {
      if (c.home) this.drop(c);
      else this.give(c), (c.shown = false), (c.mode = MODE.time);
    }
  }
  /** whether a vehicle there (its direction, m/s) stands in the room a player needs, or cannot stop before it */
  private close(p: Player, x: number, z: number, dx: number, dz: number, v: number, kind: Kind) {
    const sin = Math.sin(p.heading), cos = Math.cos(p.heading), on = (v * v) / (2 * HARD), rx = x + (dx * on) / 2 - p.x, rz = z + (dz * on) / 2 - p.z;
    const hl = (kind.length + on) / 2, hw = kind.width / 2, a = Math.abs(sin * dx + cos * dz), b = Math.abs(sin * dz - cos * dx), half = p.halfLength + (FREE.ahead + FREE.behind) / 2, mid = (FREE.ahead - FREE.behind) / 2, wide = p.halfWidth + FREE.beside;
    const cx = rx - sin * mid, cz = rz - cos * mid;
    return Math.abs(cx * sin + cz * cos) < half + a * hl + b * hw && Math.abs(cx * cos - cz * sin) < wide + b * hl + a * hw && Math.abs(cx * dx + cz * dz) < hl + a * half + b * wide && Math.abs(cx * dz - cz * dx) < hw + b * half + a * wide;
  }
  /** it is gone, or too far away to matter */
  drop(c: Car) {
    this.give(c);
    if (c.home) this.parked.delete(c);
    else this.cars.delete(c.key);
  }
  /** it is on its own from now on */
  private leave(c: Car) {
    (c.mode = MODE.late), (c.o = c.so), (c.v = c.sv);
  }

  // ---- driving
  private readonly way = new Float64Array(24 * 4);
  private ways = 0;
  /** m between the places looked at: closer while it goes round something */
  private pace = 3;
  /** m ahead of its front to what is in the way, and how fast that goes in its direction */
  private gap = 1e9;
  private lead = 0;
  private who: Car | Player | null = null;
  /** m until it will have to stand, reckoned from where those ahead will */
  private stops = 1e9;
  /** somebody who is not in a queue, but in the way: more room is left before him */
  private static strange(who: Car | Player, lead: number) {
    return (!(who instanceof Car) || who.mode === MODE.loose || who.lost) && Math.abs(lead) < 1;
  }

  /** Looks along the line ahead (from its front, `reach` m) for a box. */
  private look(c: Car, reach: number, x: number, z: number, sin: number, cos: number, hl: number, hw: number, v: number, who: Car | Player) {
    // (far off, or behind it)
    const a = this.way;
    if (!this.ways) {
      this.pace = c.q0 || c.q1 ? 1.2 : 3;
      const n = Math.min(24, 2 + Math.ceil(reach / this.pace));
      for (let k = 0; k < n; k++) this.onLine(c, c.o + this.pace * k), (a[4 * k] = this.px), (a[4 * k + 1] = this.pz), (a[4 * k + 2] = this.pdx), (a[4 * k + 3] = this.pdz);
      this.ways = n;
    }
    for (let k = 0; k < this.ways; k++) {
      const dx = a[4 * k + 2], dz = a[4 * k + 3], rx = x - a[4 * k], rz = z - a[4 * k + 1], s = rx * dx + rz * dz, al = Math.abs(sin * dx + cos * dz), ac = Math.abs(sin * dz - cos * dx), el = al * hl + ac * hw;
      if (s > this.pace + el || s < -el - (k ? 0 : 0.4)) continue;
      // how far beside the way it is, where the way comes to it
      const f = k < this.ways - 1 ? Math.min(1, Math.max(0, (s - el) / this.pace)) : 0, q = (rz - (f ? (a[4 * k + 5] - a[4 * k + 1]) * f : 0)) * dx - (rx - (f ? (a[4 * k + 4] - a[4 * k]) * f : 0)) * dz;
      // (the one it is going round it passes closely)
      if (Math.abs(q) > ac * hl + al * hw + c.kind.width / 2 + (Math.abs(x - c.bx) < 1 && Math.abs(z - c.bz) < 1 ? -0.15 : 0.25)) continue;
      const g = this.pace * k + s - el;
      const lead = (sin * dx + cos * dz) * v;
      if (g < this.gap) (this.gap = g), (this.lead = lead), (this.who = who);
      // (whoever comes first may go round one further on, who stays)
      this.stops = Math.min(this.stops, Math.max(0, g - (Traffic.strange(who, lead) ? ROUND : STAND)) + (who instanceof Car ? who.stops : lead > 0 ? (lead * lead) / (2 * SOFTLY) : 0));
      return;
    }
  }

  /** the stop line before rails that is next (its place in `halts`), and which is near before or behind it: −1 = none */
  private rails = -1;
  private byRails = false;
  private findRails(c: Car, reach: number) {
    (this.rails = -1), (this.byRails = false);
    if (this.crossings) for (let i = 0; i < c.halts.length; i += 2) {
      const d = c.halts[i] - c.o;
      if (c.halts[i + 1] >= -1 || c.halts[i] < 0 || d < -45 || d > reach) continue;
      this.byRails = true;
      // (who has come to stand a little over the line is not on the rails yet)
      if (d >= 0.8 - LINE_OFF && this.rails < 0) this.rails = i;
    }
  }

  private drive(c: Car, dt: number, players: readonly Player[]) {
    const late = c.mode === MODE.late, v = late ? c.v : c.sv;
    if (!late) c.o = c.so;
    let reach = 5 + 1.2 * v + (v * v) / (2 * SOFTLY);
    this.findRails(c, reach);
    // (before rails it looks as far as the place behind them where it would come to stand; just behind them it sees early
    // how far it will get, for those who follow)
    const { rails } = this, line = rails < 0 ? 0 : c.halts[rails] - c.o, beyond = rails < 0 ? 0 : line + LINE_OFF + 2 * this.crossings!.list[-2 - c.halts[rails + 1]].deep + c.kind.length;
    if (this.byRails) reach = Math.max(reach, 25, beyond + ROUND + 1);
    // ---- what is in the way
    (this.gap = this.stops = 1e9), (this.ways = 0), (this.who = null);
    const hx = c.x, hz = c.z, r = reach + 14;
    for (const p of players) {
      const dx = p.x - hx, dz = p.z - hz;
      if (dx * dx + dz * dz > r * r || (dx * this.sinOf(c) + dz * this.cosOf(c) < -4)) continue;
      const sin = Math.sin(p.heading), cos = Math.cos(p.heading), ahead = Math.min(6, Math.abs(p.speed) * 0.6), m = Math.sign(p.speed) * ahead * 0.5;
      // (whoever crosses is reckoned with where he will be in a moment)
      this.look(c, reach, p.x + sin * m, p.z + cos * m, sin, cos, p.halfLength + ahead / 2, p.halfWidth, p.speed, p);
    }
    if (this.now >= c.bold) c.over = null;
    for (const q of late || this.now >= (c.epoch + 1) * EPOCH ? this.shown : this.loose) {
      if (q === c || q === c.over || q.mode === MODE.parked) continue;
      const dx = q.x - hx, dz = q.z - hz;
      if (dx * dx + dz * dz > r * r || dx * this.sinOf(c) + dz * this.cosOf(c) < -4) continue;
      const sin = this.sinOf(q), cos = this.cosOf(q), ahead = sin * this.sinOf(c) + cos * this.cosOf(c) < 0.8 ? Math.min(7, q.v * 0.7) : 0;
      this.look(c, reach, q.x + (sin * ahead) / 2, q.z + (cos * ahead) / 2, sin, cos, (q.kind.length + ahead) / 2, q.kind.width / 2, q.v, q);
    }
    const who = this.who as Car | Player | null, strange = !!who && Traffic.strange(who, this.lead), free = this.gap - (strange ? ROUND : STAND), u = Math.max(0, this.lead);
    // the speed from which it can still stop behind it
    let most = 1e9;
    if (who) most = free <= 0 ? 0 : Math.sqrt(0.25 * SOFTLY * SOFTLY + 2 * SOFTLY * free + u * u) - 0.5 * SOFTLY;
    // no room behind the rails: it waits before them
    c.stops = this.stops;
    const wait = rails >= 0 && c.stops < beyond ? Math.sqrt(2 * SOFTLY * Math.max(0, line - 1)) : 1e9;
    if (!late) {
      if (c.sv <= Math.min(most, wait) + 0.15) return;
      this.leave(c);
    }

    // ---- by its own clock
    const was = c.v, behind = c.so - c.o;
    this.at(c, c.o);
    let want = this.pf * (behind > 3 ? 1.22 : 1.04);
    // (a line that ends: it is told no further)
    const end = c.out ? 99 : Traffic.end(c) - c.o;
    want = Math.min(want, Math.sqrt(2 * SOFTLY * Math.max(0, end)), this.now < c.goneAt && c.known ? Math.sqrt(c.sv * c.sv + 2 * 1.6 * Math.max(0, behind)) : 99);
    if (c.q0 || c.q1) want = Math.min(want, 4.5);
    // the lights and stop lines its time has taken it over already
    let red = false;
    for (let i = 0; i < c.halts.length; i += 2) {
      const d = c.halts[i] - c.o, k = c.halts[i + 1];
      if (c.halts[i] < 0 || d < 0.2 || c.halts[i] > c.so + 0.5 || d > reach + 10) continue;
      if (k < -1 && this.crossings) {
        // before the rails: not while they are shut (nor while it could not stand behind them: `wait`)
        if (this.crossings.shut(-2 - k, this.now) && was * was < 2 * 3.4 * d) (want = Math.min(want, Math.sqrt(2 * SOFTLY * Math.max(0, d - 1)))), (red = red || d < reach), (c.stops = Math.min(c.stops, d));
        else want = Math.min(want, 2.5 + 0.9 * Math.sqrt(2 * SOFTLY * d));
      } else if (k < 0) want = Math.min(want, 2.5 + 0.9 * Math.sqrt(2 * SOFTLY * d));
      else {
        const s = light(this.controllers[k >> 1], (k & 1) as 0 | 1, this.now);
        if (s === 'red' || (s === 'yellow' && was * was < 2 * 3.4 * d)) (want = Math.min(want, Math.sqrt(2 * SOFTLY * Math.max(0, d - 1)))), (red = red || d < reach), (c.stops = Math.min(c.stops, d));
      }
    }
    // (before the rails too it goes round whoever stands behind them)
    const held = most < want ? most < 0.4 : strange && wait < 0.4;
    want = Math.min(want, most, wait);
    // (never quicker than tyres allow; in an emergency as hard as they do)
    const limit = Math.min(most, wait) < was - 1.5 ? HARD : 3.4;
    let next = Math.max(was - limit * dt, Math.min(was + 2.3 * dt, want));
    if (next < 0.03 && want < 0.05) next = 0;
    c.v = Math.max(0, next);
    c.sa = (c.v - was) / Math.max(1e-3, dt);
    let to = c.o + ((was + c.v) / 2) * dt;
    if (c.known && this.now < c.goneAt && to >= c.so - 0.02) {
      // never before its time; and on time again once nothing holds it up
      to = c.so;
      if (Math.min(most, wait) >= c.sv && Math.abs(c.v - c.sv) < 0.8 && !c.q0 && !c.q1) {
        (c.mode = MODE.time), (c.wait = c.horns = 0), (c.o = c.so), (c.v = c.sv);
        return;
      }
      c.v = Math.min(c.v, c.sv + 0.4);
    }
    c.o = Math.max(c.o, to);
    this.settle(c);
    // ---- it cannot get on
    // (nobody minds waiting where he would stand anyhow, in the queue at a red light)
    if (held && c.v < 0.3 && !red && (c.sv > 1 || behind > 20)) this.stuck(c, dt, players);
    else if (c.v > 1.5) c.wait = c.horns = 0;
  }

  /** beside its line: back again behind what it went round; and the way that has been driven is done with */
  private settle(c: Car) {
    if (c.o > c.until) (c.until = Infinity), (c.bx = c.bz = NaN), (c.q0 = c.q1), (c.q1 = 0), (c.qo = c.o), (c.ql = Math.max(9, 4 * Math.abs(c.q0))), c.anew();
    else if (c.q1 === 0 && c.q0 !== 0 && c.o - c.kind.length - 1 > c.qo + c.ql) c.q0 = 0;
  }

  /** It stands before something: the horn, then a way round it. */
  private stuck(c: Car, dt: number, players: readonly Player[]) {
    const who = this.who!, own = (c.id * 0.618034) % 1, player = !(who instanceof Car);
    c.bx = c.bz = NaN;
    c.wait += dt;
    if (player && this.gap < 12 && c.wait > 2.2 + 3 * own + 9 * c.horns && c.horns < 2) c.horns++, this.horns.push({ x: c.x, y: c.y, z: c.z, car: c });
    c.waits = who;
    // two that wait for each other (or more of them, in a ring): one of them goes
    if (!player && who.mode === MODE.late && c.wait > 5 && c.id < who.id && who.wait > 1 && (who.waits === c || (c.wait > 20 && Math.abs(this.sinOf(c) * this.cosOf(who) - this.cosOf(c) * this.sinOf(who)) > 0.5))) (c.over = who), (c.bold = this.now + 3), (c.wait = 0);
    if (c.wait < 6 + 4 * own || (!player && who.mode !== MODE.loose && !(who.lost && who.v < 0.1))) return;
    c.wait = 5;
    // how much room it takes: beside the box, on the road, and nobody there or coming
    const a = this.way, sin = player ? Math.sin(who.heading) : this.sinOf(who), cos = player ? Math.cos(who.heading) : this.cosOf(who), hl = player ? who.halfLength : who.kind.length / 2, hw = player ? who.halfWidth : who.kind.width / 2;
    let k = 0;
    while (k < this.ways - 1 && this.pace * (k + 1) < this.gap + hl) k++;
    const dx = a[4 * k + 2], dz = a[4 * k + 3], q = (who.z - a[4 * k + 1]) * dx - (who.x - a[4 * k]) * dz, wide = Math.abs(sin * dz - cos * dx) * hl + Math.abs(sin * dx + cos * dz) * hw + c.kind.width / 2 + 0.6, long = this.gap + 2 * hl + 4;
    for (const side of [q + wide, q - wide]) {
      if (Math.abs(side) > 4.4 || this.gap < 3) continue;
      if (!this.room(c, side, long, players)) continue;
      // (the wheels hard over: its corner has to be past the other's before it is there)
      (c.q0 = Traffic.aside(c, c.o)), (c.q1 = side), (c.qo = c.o), (c.ql = Math.max(2.5, Math.min(this.gap - 0.3, 2.4 * Math.abs(side - c.q0)))), (c.until = c.o + long + c.kind.length);
      (c.bx = who.x), (c.bz = who.z), (c.wait = 0), c.anew();
      return;
    }
  }
  /** Whether it can drive `q` m beside its line for the next `long` m. */
  private room(c: Car, q: number, long: number, players: readonly Player[]) {
    const w = c.kind.width / 2 + 0.2;
    for (let s = 3; s < long + c.kind.length; s += 3) {
      this.at(c, c.o + s);
      const f = Math.min(1, s / 6), x = this.px - this.pdz * q * f, z = this.pz + this.pdx * q * f;
      for (const e of [-w, w]) if (this.ground.kindAt(x - this.pdz * e, z + this.pdx * e) > KIND.road) return false;
      if (f < 1) continue;
      for (const o of this.shown) if (o !== c && this.hits(o.x + this.sinOf(o) * o.v, o.z + this.cosOf(o) * o.v, this.sinOf(o), this.cosOf(o), o.kind.length / 2 + o.v, o.kind.width / 2, x, z, w)) return false;
      for (const p of players) if (this.hits(p.x, p.z, Math.sin(p.heading), Math.cos(p.heading), p.halfLength + Math.abs(p.speed), p.halfWidth, x, z, w)) return false;
    }
    return true;
  }
  /** whether a box comes within `r` m of a place */
  private hits(bx: number, bz: number, sin: number, cos: number, hl: number, hw: number, x: number, z: number, r: number) {
    const dx = x - bx, dz = z - bz;
    return Math.abs(dx * sin + dz * cos) < hl + r && Math.abs(dx * cos - dz * sin) < hw + r;
  }

  private sinOf(c: Car) {
    return Math.sin(c.heading);
  }
  private cosOf(c: Car) {
    return Math.cos(c.heading);
  }

  // ---- how it stands on the road
  /** A vehicle first seen on the join of a bridge and a street has no
   * previous wheel height. The last bridge sample may still be behind
   * the joint by half a second. Use the height beside it on its own line
   * to start the search, never to supply a missing surface. */
  private firstFrom(c: Car, x: number, z: number) {
    const a = c.line, size = a.length / L, k = c.near;
    for (let j = k; j < Math.min(k + 2, c.n); j++) {
      const i = (j % size) * L, y = a[i + 6];
      if (!Number.isNaN(y) && !a[i + 7]) return y + 1.6;
    }
    return (this.ground.heightAt(x, z) ?? 1e4) + 0.6;
  }
  /** The ground at one of the places along its line: the index of that place's heights. */
  private knot(c: Car, k: number) {
    const i = k & (KNOTS - 1);
    if (c.hk[i] === k) return i;
    this.onLine(c, k * KNOT);
    const { px: x, pz: z, pdx: dx, pdz: dz, py: deck, pu: under } = this, w = c.build.track;
    // (under a bridge: the road it has come by, not the deck above)
    const from = !Number.isNaN(deck) ? deck + 1.4 : !Number.isNaN(c.hy) ? c.hy + 1.6 : this.firstFrom(c, x, z);
    let l = this.ground.surface(x + dz * w, z - dx * w, from), r = this.ground.surface(x - dz * w, z + dx * w, from);
    if (!Number.isNaN(deck)) {
      // a bridge that is not there yet, and the ground over an underpass: its own height. Where the ground lies over a
      // "bridge" and leaves no room for a tunnel, the road is on the ground
      const low = deck - 1.4, high = deck + (under ? 1.4 : COVER);
      if (l === null || l < low || l > high) l = deck;
      if (r === null || r < low || r > high) r = deck;
    }
    const y = l ?? r ?? c.hy;
    (c.hl[i] = l ?? y), (c.hr[i] = r ?? y), (c.hk[i] = k);
    // (a guess past the end of its line: nothing goes by that height)
    if (k * KNOT <= Traffic.end(c)) c.hy = (c.hl[i] + c.hr[i]) / 2;
    return i;
  }
  private yl = 0;
  private yr = 0;
  private level(c: Car, o: number) {
    const u = o / KNOT, k = Math.floor(u), f = u - k, i = this.knot(c, k), a = c.hl[i], b = c.hr[i], j = this.knot(c, k + 1);
    (this.yl = a + (c.hl[j] - a) * f), (this.yr = b + (c.hr[j] - b) * f);
  }

  /**
   * How it stands on its line: the rear wheels roll, they do not slip sideways. The point `TOW` of its wheelbase ahead of the rear axle is on
   * the line, and the rest comes after it as a trailer does, so in a bend the rear axle runs a little inside the line and the front one as much
   * outside. That depends on the way behind it only (a few wheelbases of it), so it is the same on every screen. (With both axles on the line
   * a van went round a corner like a tram, its tail sliding out at half a metre a second.)
   */
  private trail(c: Car, o: number, a: number) {
    if (!(Math.abs(o - c.towO) < 3)) {
      // A long frame can skip the descent into an underpass. Reacquire
      // the surface on this part of the line along with the direction.
      if (!Number.isNaN(c.towO)) c.anew(), (c.hy = NaN);
      c.towO = o - 5 * a;
      c.yaw = c.way = this.wayAt(c, c.towO);
    }
    const from = c.towO, n = Math.max(1, Math.ceil(Math.abs(o - from) / 0.6)), h = (o - from) / n;
    for (let i = 1; i <= n; i++) {
      const was = c.way, next = (c.way = this.wayAt(c, i === n ? o : from + i * h)), half = c.yaw + (Math.sin(was - c.yaw) / a) * h * 0.5;
      // (the way half-way there: between the two, over the seam of the angles too)
      c.yaw += (Math.sin(was + Math.sin(next - was) / 2 - half) / a) * h;
    }
    c.towO = o;
  }
  /** the direction it drives in at an odometer reading (rad), a move into another lane included; leaves the place in px, pz */
  private wayAt(c: Car, o: number) {
    if (!c.q0 && !c.q1) {
      this.at(c, o);
      return Math.atan2(this.pdx, this.pdz);
    }
    this.onLine(c, o - 0.2);
    const x = this.px, z = this.pz;
    this.onLine(c, o + 0.2);
    const dx = this.px - x, dz = this.pz - z;
    (this.px = x + dx / 2), (this.pz = z + dz / 2);
    return Math.atan2(dx, dz);
  }
  private yMid = 0;
  private ySide = 0;
  /** the ground under an axle whose middle is at x, z (its wheels along dz, −dx), measured beside the line at an odometer reading */
  private axle(c: Car, o: number, x: number, z: number, dx: number, dz: number) {
    const u = o / KNOT, k = Math.floor(u), f = u - k, i = this.knot(c, k), j = this.knot(c, k + 1), w = c.build.track;
    const l = c.hl[i] + (c.hl[j] - c.hl[i]) * f, r = c.hr[i] + (c.hr[j] - c.hr[i]) * f;
    if (Math.abs(c.way - c.yaw) < 0.008 && !c.q0 && !c.q1) {
      // (straight on, as nearly always: the axle is on its line)
      (this.yMid = (l + r) / 2), (this.ySide = (l - r) / 2);
      return;
    }
    const across = (l - r) / (2 * w), along = (c.hl[j] + c.hr[j] - c.hl[i] - c.hr[i]) / (2 * KNOT);
    this.onLine(c, o);
    const { pdx, pdz } = this, ox = x - this.px, oz = z - this.pz;
    this.yMid = (l + r) / 2 + (ox * pdx + oz * pdz) * along + (ox * pdz - oz * pdx) * across;
    this.ySide = w * ((dz * pdx - dx * pdz) * along + (dz * pdz + dx * pdx) * across);
  }

  /** Puts a vehicle on its line, the wheels on the ground. */
  private pose(c: Car, dt: number) {
    const { build: b } = c, of = c.o - b.nose + b.front, or = c.o - b.nose + b.rear, base = b.front - b.rear, a = TOW * base, ease = Math.min(1, dt * 5);
    if (c.mode === MODE.time) c.v = c.sv;
    c.nod += (THREE.MathUtils.clamp(c.sa * 0.0045, -0.03, 0.02) - c.nod) * ease;
    // (whoever stands in a queue, and that is every second one, stands where he stood)
    if (c.posed !== c.o || c.turned || c.body) {
      if (c.towO !== or + a) this.trail(c, or + a, a);
      else this.wayAt(c, or + a);
      const dx = Math.sin(c.yaw), dz = Math.cos(c.yaw), off = c.way - c.yaw, slant = THREE.MathUtils.clamp(Math.atan2(Math.sin(off), Math.cos(off)), -1.2, 1.2);
      const rx = this.px - dx * a, rz = this.pz - dz * a, f = -b.rear / base;
      // what is left of a turn dies away as it drives on
      if (c.turned) c.turned = Math.abs(c.turned) < 0.003 ? 0 : c.turned * Math.exp((-c.v * dt) / 3.5);
      if (!c.body) c.offX = c.offZ = 0;
      (c.x = rx - dx * b.rear + c.offX), (c.z = rz - dz * b.rear + c.offZ);
      c.heading = Math.atan2(dx, dz) + c.turned;
      // the front wheels point where the front axle goes
      const tan = Math.tan(slant), turn = Math.atan(tan / TOW);
      c.steer += (THREE.MathUtils.clamp(turn, -0.62, 0.62) - c.steer) * Math.min(1, dt * 12);
      c.spin = (c.o / b.radius) % (2 * Math.PI);
      // the slope of the road and what the springs do
      this.axle(c, of, rx + dx * base, rz + dz * base, dx, dz);
      const front = this.yMid, tilt = this.ySide;
      this.axle(c, or, rx, rz, dx, dz);
      c.lean += (THREE.MathUtils.clamp((c.v * c.v * tan * 0.004) / a, -0.035, 0.035) - c.lean) * ease;
      c.y = front + (this.yMid - front) * (1 - f);
      c.pitch = Math.atan2(front - this.yMid, base);
      c.roll = Math.atan2(tilt + this.ySide, 2 * b.track);
      c.posed = c.o;
    } else c.lean -= c.lean * ease;
    // the road before it (as it drives on, these places are the ones under its wheels a moment later)
    if (c.far < LAID) {
      // A street can climb more than two metres in the next 15 m.
      // Start the next wheel search here, still under the bridge.
      const here = Number.isNaN(c.y) ? c.hy : c.y;
      for (let i = 0; i < LAY.length; i++) {
        this.level(c, c.o + LAY[i]);
        const mid = (this.yl + this.yr) / 2, side = (this.yl - this.yr) / (2 * b.track);
        (c.lay[2 * i] = mid + side), (c.lay[2 * i + 1] = mid - side);
      }
      c.hy = here;
    }
    // lamps
    c.brake = c.v < 0.25 || c.sa < -0.75;
    c.blink = c.flags & FLAG.left ? -1 : c.flags & FLAG.right ? 1 : 0;
    if (c.mode === MODE.late) {
      // (its time may be round the corner already)
      if (c.so - c.o > 12 && !c.q0 && !c.q1) c.blink = 0;
      if (c.q1 && c.o < c.qo + c.ql) c.blink = c.q1 > c.q0 ? 1 : -1;
      if (c.lost && !c.out && c.v < 0.3) c.blink = 2;
    }
  }

  /** The ground under the four wheels of one that follows no line; `ease` = how much of the way there it goes. */
  private wheels(c: Car, ease: number) {
    const s = this.sinOf(c), k = this.cosOf(c), { front, rear, track } = c.build, from = (Number.isNaN(c.y) ? (this.ground.heightAt(c.x, c.z) ?? 1e4) : c.y) + 1.2;
    const h = (a: number, b: number) => this.ground.surface(c.x + s * a + k * b, c.z + k * a - s * b, from) ?? c.y;
    const fl = h(front, track), fr = h(front, -track), rl = h(rear, track), rr = h(rear, -track);
    if (Number.isNaN(fl + fr + rl + rr)) return;
    const y = (fl + fr) / 2 + ((rl + rr - fl - fr) / 2) * (front / (front - rear));
    c.y = Number.isNaN(c.y) ? y : c.y + (y - c.y) * ease;
    c.pitch += (Math.atan2((fl + fr - rl - rr) / 2, front - rear) - c.pitch) * ease;
    c.roll += (Math.atan2((fl - fr + rl - rr) / 2, 2 * track) - c.roll) * ease;
  }
  /** parked: it stands (somebody leans on it) */
  private rest(c: Car) {
    if (!c.body) c.offX = c.offZ = 0;
    (c.x = c.home!.x + c.offX), (c.z = c.home!.z + c.offZ);
    if (Number.isNaN(c.y)) this.wheels(c, 1);
  }

  // ---- hits
  /** It has been hit: from now on it goes where it is pushed. */
  private knock(c: Car, vx: number, vz: number, w: number, force: number) {
    if (c.mode !== MODE.loose) (c.mode = MODE.loose), (c.force = 0), c.lay.fill(NaN);
    (c.vx = vx), (c.vz = vz), (c.w = THREE.MathUtils.clamp(w, -5, 5)), (c.stood = 0), (c.force = Math.max(c.force, force));
    (c.blink = 2), (c.brake = !c.home);
    const b = c.body;
    if (!b) return;
    (b.armed = false), (b.push = 0);
    b.collider.setCollisionGroups(LOOSE);
    b.rigid.setLinvel({ x: vx, y: 0, z: vz }, true), b.rigid.setAngvel({ x: 0, y: c.w, z: 0 }, true);
  }
  /** A vehicle that was hit: without a body here it slides by itself. */
  private slide(c: Car, dt: number) {
    if (!c.body) {
      this.rub(c, dt);
      (c.x += c.vx * dt), (c.z += c.vz * dt), (c.heading += c.w * dt);
    }
    c.v = Math.hypot(c.vx, c.vz);
    c.spin += ((c.vx * this.sinOf(c) + c.vz * this.cosOf(c)) * dt * 0.3) / c.build.radius;
    (c.blink = c.home && c.stood > ALARM ? 0 : 2), (c.brake = !c.home);
    if (c.v > 0.05 || Number.isNaN(c.y) || c.stood < 0.3) this.wheels(c, Math.min(1, dt * 14));
    if (c.v > 0.06 || Math.abs(c.w) > 0.05) {
      c.stood = 0;
      return;
    }
    c.stood += dt;
    if (c.stood < 3) return;
    // nobody looks: back into its place
    if (c.home) {
      if (this.seen(c.x, c.y, c.z) || this.seen(c.home.x, c.y, c.home.z)) return;
      (c.mode = MODE.parked), (c.x = c.home.x), (c.z = c.home.z), (c.heading = c.home.heading), (c.y = NaN), (c.vx = c.vz = c.v = c.w = c.offX = c.offZ = c.force = 0), (c.blink = c.home.stops ? 2 : 0);
      if (c.body) this.stand(c.body, c);
      return this.tame(c);
    }
    if (c.known && this.now < c.goneAt && !this.seen(c.x, c.y, c.z)) {
      this.at(c, c.so - c.build.nose);
      if (!this.seen(this.px, NaN, this.pz)) return this.again(c);
    }
    if (!c.known || this.now >= c.goneAt) return;
    // a touch only: after a while it drives on
    if (c.force < 2.6 && c.stood > 4 + 3 * ((c.id * 0.618034) % 1)) this.resume(c);
  }
  private again(c: Car) {
    (c.mode = MODE.time), (c.o = c.so), (c.v = c.sv), (c.q0 = c.q1 = c.turned = c.offX = c.offZ = c.wait = c.horns = c.force = c.stood = 0), (c.until = Infinity), (c.bx = c.bz = NaN), (c.age = 0);
    c.anew(), (c.hy = NaN);
    this.tame(c);
  }
  /** Its body goes where it drives again. */
  private tame(c: Car) {
    const b = c.body;
    if (b) (b.armed = false), (b.push = 0), b.collider.setCollisionGroups(DRIVEN);
  }
  /** Back onto its line from where it stands, if that is near (locked wheels carry it over 20 m on from where it was hit). */
  private resume(c: Car) {
    const half = c.build.nose;
    let best = 1e9, o = 0;
    for (let s = c.o - 12; s <= c.o + 28; s += 0.4) {
      this.at(c, s - half);
      const d = Math.hypot(this.px - c.x, this.pz - c.z);
      if (d < best) (best = d), (o = s);
    }
    this.at(c, o - half);
    const q = (c.z - this.pz) * this.pdx - (c.x - this.px) * this.pdz;
    let a = c.heading - Math.atan2(this.pdx, this.pdz);
    a -= 2 * Math.PI * Math.round(a / (2 * Math.PI));
    if (best > 2 || Math.abs(a) > 0.45 || o > c.so) return;
    (c.mode = MODE.late), (c.o = o), (c.v = 0), (c.q0 = q), (c.q1 = 0), (c.qo = o + 1), (c.ql = 8 + 4 * Math.abs(q)), (c.until = Infinity), (c.turned = a), (c.wait = c.horns = 0), (c.force = 0);
    (c.offX = c.offZ = 0), c.anew();
    this.tame(c);
  }
  /** locked wheels: what they take off its speed in `dt` */
  private rub(c: Car, dt: number) {
    const v = Math.hypot(c.vx, c.vz), k = v > 1e-3 ? Math.max(0, v - SKID * dt) / v : 0;
    (c.vx *= k), (c.vz *= k);
    const w = Math.abs(c.w), m = w > 1e-3 ? Math.max(0, w - (2.2 + 1.1 * w) * dt) / w : 0;
    c.w *= m;
  }
  /** Somebody whose vehicle has no body on this machine (an online peer) drives into the traffic. */
  private ram(p: Player) {
    if (Math.abs(p.speed) < 1.5) return;
    const sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    for (const c of this.shown) {
      const dx = c.x - p.x, dz = c.z - p.z;
      if (dx * dx + dz * dz > (p.halfLength + c.kind.length / 2 + 1) ** 2 || !this.overlap(p, c)) continue;
      const vx = sin * p.speed, vz = cos * p.speed, cx = c.mode === MODE.loose ? c.vx : this.sinOf(c) * c.v, cz = c.mode === MODE.loose ? c.vz : this.cosOf(c) * c.v, dvx = vx - cx, dvz = vz - cz, m = Math.hypot(dx, dz) || 1, into = (dvx * dx + dvz * dz) / m;
      if (into < 1) continue;
      // (as two cars of about the same weight that do not bounce much; it is carried along rather than thrown)
      const k = 0.62;
      this.knock(c, cx + dvx * k, cz + dvz * k, ((dz * dvx - dx * dvz) / m) * -0.18, into);
    }
  }
  private overlap(p: Player, c: Car) {
    const s = Math.sin(p.heading), k = Math.cos(p.heading), t = this.sinOf(c), u = this.cosOf(c), dx = c.x - p.x, dz = c.z - p.z, hl = c.kind.length / 2 - 0.1, hw = c.kind.width / 2 - 0.05, a = Math.abs(s * t + k * u), b = Math.abs(s * u - k * t);
    return (
      Math.abs(dx * s + dz * k) < p.halfLength + a * hl + b * hw && Math.abs(dx * k - dz * s) < p.halfWidth + b * hl + a * hw &&
      Math.abs(dx * t + dz * u) < hl + a * p.halfLength + b * p.halfWidth && Math.abs(dx * u - dz * t) < hw + b * p.halfLength + a * p.halfWidth
    );
  }

  // ---- bodies
  /** The nearest vehicles have bodies. */
  private lend(players: readonly Player[]) {
    const { pool, shown, physics } = this;
    this.solid.length = 0;
    if (!physics) return;
    for (const c of shown) {
      let d = 1e9;
      for (const p of players) if (p.solid) d = Math.min(d, Math.hypot(c.x - p.x, c.z - p.z) - 0.7 * Math.abs(p.speed));
      if (c.body ? d > SOFT : d > SOLID) {
        this.give(c);
        continue;
      }
      if (c.body) continue;
      let b = pool.find((q) => !q.car);
      if (!b && pool.length < BODIES) pool.push((b = this.make()));
      if (!b) continue;
      if (players.some((p) => p.solid && this.overlap(p, c))) continue;
      this.take(b, c);
    }
    let n = 0;
    for (const b of pool) {
      const c = b.car;
      if (!c) continue;
      n++;
      this.solid.push(b.collider);
      (b.x = c.x - c.offX), (b.z = c.z - c.offZ), (b.heading = c.heading);
    }
    this.count.bodies = n;
  }
  private make(): Body {
    const { world } = this.physics!;
    const rigid = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setGravityScale(0).setCcdEnabled(true).setCanSleep(false).enabledRotations(false, true, false).enabledTranslations(true, false, true));
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(1, 1, 1).setFriction(0.25).setRestitution(0.08), rigid);
    collider.setEnabled(false);
    return { rigid, collider, type: -1, car: null, vx: 0, vz: 0, w: 0, armed: false, push: 0, x: 0, z: 0, heading: 0 };
  }
  private take(b: Body, c: Car) {
    const { kind, build } = c;
    if (b.type !== c.type) {
      const r = 0.1;
      b.collider.setShape(new RAPIER.RoundCuboid(kind.width / 2 - r - 0.02, (build.height - 0.2) / 2 - r, kind.length / 2 - r - 0.02, r));
      b.collider.setMass(kind.mass);
      b.type = c.type;
    }
    (b.car = c), (c.body = b), (b.armed = false), (b.push = 0);
    this.stand(b, c);
    b.collider.setCollisionGroups(c.mode === MODE.loose ? LOOSE : DRIVEN);
    b.collider.setEnabled(true);
  }
  private stand(b: Body, c: Car) {
    const y = Number.isNaN(c.y) ? this.eye.y : c.y;
    b.rigid.setTranslation({ x: c.x, y: y + 0.2 + (c.build.height - 0.2) / 2, z: c.z }, true);
    b.rigid.setRotation(_q.setFromEuler(_e.set(-c.pitch, c.heading, 0)), true);
    b.rigid.setLinvel({ x: c.mode === MODE.loose ? c.vx : 0, y: 0, z: c.mode === MODE.loose ? c.vz : 0 }, true);
    b.rigid.setAngvel({ x: 0, y: c.mode === MODE.loose ? c.w : 0, z: 0 }, true);
  }
  private give(c: Car) {
    const b = c.body;
    if (!b) return;
    (b.car = c.body = null), b.collider.setEnabled(false);
    b.rigid.setTranslation({ x: 0, y: -900, z: 0 }, false), b.rigid.setLinvel({ x: 0, y: 0, z: 0 }, false), b.rigid.setAngvel({ x: 0, y: 0, z: 0 }, false);
  }

  /** the bodies near the player */
  colliders(): readonly RAPIER.Collider[] {
    return this.solid;
  }

  /** Before each step of the physics (`dt` s): the bodies go on along their lines, or slide. */
  step(dt: number) {
    if (!this.physics) return;
    this.since += dt;
    this.quiet = 0;
    for (const b of this.pool) {
      const c = b.car;
      if (!c) continue;
      const p = b.rigid.translation(), v = b.rigid.linvel(), w = b.rigid.angvel().y;
      if (c.mode !== MODE.loose) {
        if (b.armed) {
          // what the last step changed was somebody's push
          const d = Math.hypot(v.x - b.vx, v.z - b.vz), push = d + Math.abs(w - b.w) * 0.8;
          b.push += (d - 0.4 * b.push) * dt;
          if (push > HIT) {
            (c.x = p.x), (c.z = p.z), (c.offX = c.offZ = 0);
            this.knock(c, v.x, v.z, w, push);
          }
        }
        if (c.mode !== MODE.loose) {
          // on along its line; a little push it gives way to, and comes back
          const sin = Math.sin(b.heading), cos = Math.cos(b.heading), t = this.since, x = b.x + sin * c.v * t, z = b.z + cos * c.v * t, ex = x - p.x, ez = z - p.z, e = Math.hypot(ex, ez);
          if (e > 0.5) {
            // pushed away bit by bit; or the frame took longer than the physics did, or its time took it elsewhere
            if (b.push > 0.25 && e < 3) this.knock(c, v.x, v.z, w, 1.2);
            else this.stand(b, c), (b.armed = false);
            continue;
          }
          (c.offX = e > 0.03 ? -ex : 0), (c.offZ = e > 0.03 ? -ez : 0);
          const k = Math.min(8, 1.2 / Math.max(e, 1e-3));
          (b.vx = sin * c.v + ex * k), (b.vz = cos * c.v + ez * k), (b.w = 0);
          b.rigid.setLinvel({ x: b.vx, y: 0, z: b.vz }, true);
          b.rigid.setAngvel({ x: 0, y: 0, z: 0 }, true);
          b.rigid.setRotation(_q.setFromEuler(_e.set(-c.pitch, b.heading, 0)), true);
          this.lift(b, c, p);
          b.armed = true;
          continue;
        }
      }
      // loose: its wheels are locked
      const q = b.rigid.rotation();
      (c.x = p.x), (c.z = p.z), (c.heading = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y))), (c.vx = v.x), (c.vz = v.z), (c.w = w);
      this.rub(c, dt);
      b.rigid.setLinvel({ x: c.vx, y: 0, z: c.vz }, true);
      b.rigid.setAngvel({ x: 0, y: c.w, z: 0 }, true);
      this.lift(b, c, p);
    }
  }
  /** the road goes up and down under it */
  private lift(b: Body, c: Car, p: { x: number; y: number; z: number }) {
    const y = c.y + 0.2 + (c.build.height - 0.2) / 2;
    if (Math.abs(y - p.y) > 0.015) b.rigid.setTranslation({ x: p.x, y, z: p.z }, true);
  }

  /** Everything away (the player goes elsewhere). */
  clear() {
    this.arrivals.clear();
    for (const c of [...this.cars.values(), ...this.parked]) this.drop(c);
    (this.shown.length = this.loose.length = this.solid.length = this.horns.length = 0), (this.told = -1), this.eye.set(NaN, 0, 0);
  }
  dispose() {
    this.clear();
    for (const b of this.pool) this.physics?.world.removeRigidBody(b.rigid);
    this.pool.length = 0;
  }
}

const DRIVEN = groups(GROUP_PROXY, GROUP_CAR), LOOSE = groups(GROUP_CAR, GROUP_CAR | GROUP_PROXY | GROUP_WALL);
