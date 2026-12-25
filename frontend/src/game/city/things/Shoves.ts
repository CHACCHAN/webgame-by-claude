// Lets vehicles knock the streets' loose things over. `Things.ts` has the things and draws them where this file leaves
// them; the bodies are Rapier's, in the town's own world (`CityPhysics`).
//
//  - A vehicle never meets a thing with its own body: under a floor on springs a crate would lift it, jam or stop it.
//    Every vehicle pushes a blade instead (`Blade`): a kinematic body, round as its nose, from its waist down into the
//    ground, that meets nothing but things. What the player's own blade gives them of its momentum is taken off his
//    vehicle afterwards, never more than `FELT` allows: a cone is not felt, a row of bicycles is.
//  - A thing gets one of the `BODIES` bodies when a blade or another thing on the move comes near; the body is no part
//    of the physics before something touches the thing (`touch`), nor when it lies still again. So nothing is simulated
//    while nothing is hit, and what a car only drives past does not stir. (Not with Rapier's sleep: in 0.21 a body put to
//    sleep by hand is woken by the ground it stands on, and what a new contact wakes falls through the ground at times.)
//  - What a vehicle would push along for longer goes under it after a while (`UNDER`), as it does in earnest; what is
//    caught between it and a wall at once. Nothing can be thrown out of there with a force no street ever saw.
//  - Rubber posts bend under a vehicle and come up again; a net against crows is dragged a little way off its bags.
//  - What was moved lies where it fell as long as somebody could see it, and stands in its place again when for `BACK`
//    seconds neither place was in sight. It is this machine's own: nothing of it is sent to the others.
//
// Everything goes by the game's clock and the steps of the physics: paused, or in the photo mode, it stands still.
import * as THREE from 'three';
import { GROUP_CAR, GROUP_GROUND, GROUP_THING, GROUP_WALL, PHYSICS_DT, RAPIER, groups } from '../../vehicle/PhysicsWorld';
import type { ShadeBox } from '../../render/vehicleShade';
import type { Car } from '../traffic/Traffic';
import type { Vehicle } from '../traffic/TownLife';
import type { Rolling } from '../traffic/Trains';
import { bladeOf, hullOf } from './hulls';
import { AT, KINDS, MADE, THING } from './kinds';
import { LOOKS_OF } from './looks';
import type { Things } from './Things';
import { BODIES, MOVE, REC, ROOM } from './ThingsView';

/** what the things' bodies know of the town */
export interface Around {
  readonly world: RAPIER.World;
  /** the highest ground under `from` at a place (m) */
  surface(x: number, z: number, from: number): number | null;
  /** everybody's vehicles as they are drawn, and which of them is the player's own */
  vehicles(): readonly Vehicle[];
  own(): Vehicle | null | undefined;
  /** the own vehicle's body in `world`: it feels what it runs into */
  body(): RAPIER.RigidBody | null | undefined;
  /** the town's traffic, as it is drawn */
  cars(): readonly Car[];
  /** the cars of trains that have a body, near a player */
  trains?(): readonly Rolling[];
  /** something was knocked: which kind and look, its weight (kg), how hard (m/s), where */
  heard?(kind: number, look: number, kg: number, hard: number, x: number, y: number, z: number): void;
}

const { abs, atan2, cos, hypot, max, min, sin } = Math;
/** m from the player's vehicle in which others knock things over: the ground stands as a collider round him only (`CityPhysics.round`) */
const WITHIN = 45;
/** half a train car's width and length (m), as its body has them (`Trains.ts`) */
const TRAIN = { x: 1.48, z: 9.85 };
/** vehicles that can push at once; m beside a blade at which a thing gets its body */
const BLADES = 14, EDGE = 0.3;
/** m/s the own vehicle loses at most: in a step (`VehicleSim.impact` takes more for a crash), and in all, gone again at `ease` m/s a second */
const FELT = { step: 0.11, all: 1.6, ease: 3 };
/** s a thing is pushed along until it goes under the vehicle; what caught it between two hard places (m/s in a step) */
const UNDER = 0.6, CAUGHT = 9;
/** s out of sight until a thing stands in its place again; m: nearer than this it counts as seen (`Traffic.ts`: `CLOSE`) */
const BACK = 14, CLOSE = 32;
/** m/s² */
const G = 9.81;
/** m/s in a step that are heard */
const LOUD = 0.7;
/** slower than this (m/s, rad/s) for so long (s) it lies still (Rapier's own answer takes two seconds) */
const STILL = { speed: 0.22, spin: 0.45, for: 0.6 };
/** m: so near is touched; m/s: slower than this nothing pushes the next one over; s on the move after which it lies wherever it is slow */
const TOUCH = 0.012, SLOW = 0.06, LONG = 14;
/** m/s: no thing flies faster than that, nor faster upwards */
const FASTEST = 60, HIGHEST = 8;

/** friction, bounce, how fast its spin dies down, by `MADE` */
const FEEL: readonly (readonly [number, number, number])[] = [];
for (const [made, feel] of [
  [MADE.plastic, [0.5, 0.25, 0.7]], [MADE.steel, [0.45, 0.25, 1]], [MADE.wood, [0.55, 0.12, 0.8]], [MADE.sack, [0.85, 0, 3]], [MADE.cycle, [0.55, 0.12, 0.9]], [MADE.clay, [0.6, 0.05, 0.9]],
  [MADE.foam, [0.5, 0.3, 1]], [MADE.rubber, [0.9, 0.2, 1]], [MADE.sheet, [0.5, 0.15, 0.8]],
] as const) (FEEL as (readonly [number, number, number])[])[made] = feel;

const MEETS = groups(GROUP_THING, GROUP_GROUND | GROUP_WALL | GROUP_CAR | GROUP_THING), PASSED = groups(GROUP_THING, GROUP_GROUND | GROUP_WALL | GROUP_THING), LAID = groups(GROUP_THING, GROUP_GROUND | GROUP_WALL), PUSHES = groups(GROUP_CAR, GROUP_THING);

/** half of what a box measures along a direction: its three half sides as vectors, nine numbers */
const along = (a: Float64Array, x: number, y: number, z: number) => abs(a[0] * x + a[1] * y + a[2] * z) + abs(a[3] * x + a[4] * y + a[5] * z) + abs(a[6] * x + a[7] * y + a[8] * z);
/** a thing's outline at size 1: its corners, and the box round them */
interface Outline {
  readonly points: Float32Array;
  readonly lo: readonly number[];
  readonly hi: readonly number[];
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _a = new THREE.Vector3(), _s = new THREE.Sphere();
const _t = { x: 0, y: 0, z: 0 }, _v = { x: 0, y: 0, z: 0 }, _w = { x: 0, y: 0, z: 0 }, _o = { x: 0, y: 0, z: 0, w: 1 }, NONE = { x: 0, y: 0, z: 0 }, UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

/** a vehicle, or one car of a train, as the things meet it: a box that moves */
class Mover {
  /** its middle, where it faces, its slope (nose up > 0), half its sides */
  x = NaN;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  w = 1;
  h = 1;
  l = 1;
  /** m/s, rad/s */
  vx = 0;
  vy = 0;
  vz = 0;
  spin = 0;
  frame = 0;
  own = false;
  /** m from the player's own */
  far = 0;
  blade: Blade | null = null;
  /** the frame in which something was near it */
  busy = -99;
}

interface Blade {
  readonly rigid: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  shape: string;
  of: Mover | null;
  // where it is, and how far the vehicle is from there in the picture: it is led there, not thrown
  x: number;
  y: number;
  z: number;
  yaw: number;
  ex: number;
  ey: number;
  ez: number;
  eyaw: number;
  // how fast it goes in the coming step (m/s)
  vx: number;
  vy: number;
  vz: number;
}

/** one of the things on the move, or about to be */
interface Slot {
  /** its place among those the view knows to be on the move */
  readonly i: number;
  readonly rigid: RAPIER.RigidBody;
  readonly hull: RAPIER.Collider;
  shape: string;
  /** its record; −1: nobody's */
  s: number;
  /** something touched it: its body is part of the physics; it has come to rest again */
  moving: boolean;
  rest: boolean;
  /** a cone: its bars have lost their hold */
  bare: boolean;
  /** the box round it: its middle, half its sides as vectors */
  readonly mid: Float64Array;
  readonly box: Float64Array;
  kg: number;
  /** m over the ground round its middle */
  r: number;
  /** what the air takes of its speed (1/m): a cone does not fly like a stone */
  air: number;
  /** its place and turn before the last step; its velocity then */
  readonly was: Float64Array;
  vx: number;
  vy: number;
  vz: number;
  /** s a vehicle has pushed it on; it lies under one now */
  pushed: number;
  under: boolean;
  /** s it has hardly moved; s since it was touched */
  still: number;
  since: number;
  /** the frame in which somebody was near; s until it is heard again */
  asked: number;
  quiet: number;
  /** a post: how far its top leans (rad), east and south, and how fast that changes; it needs no body */
  lean: Float64Array | null;
}

export class Shoves {
  /** live numbers for a probe */
  readonly count = { bodies: 0, moving: 0, blades: 0, lying: 0, hits: 0, spared: 0, felt: 0, ms: 0 };
  private readonly slots: Slot[] = [];
  private readonly free: Slot[] = [];
  private readonly slotOf: Int16Array;
  private readonly blades: Blade[] = [];
  private readonly byKey = new Map<object, Mover>();
  private readonly movers: Mover[] = [];
  private readonly unseen: Float32Array;
  private readonly hulls = new Map<string, Outline>();
  /** m: how far each kind reaches out from its place, at size 1 */
  private readonly round: number[] = [];
  private readonly found: number[] = [];
  private readonly ahead: number[] = [];
  private frame = 0;
  /** s the last frame took */
  private beat = 1 / 60;
  /** m/s the own vehicle has lost lately */
  private felt = 0;
  private stirred = false;
  /** bodies were put somewhere: their hulls follow before anybody asks where they are */
  private placed = false;
  /** m/s of the fastest vehicle that has just been among them */
  private quick = 0;

  constructor(private readonly things: Things, private readonly around: Around) {
    const { world } = around, n = things.x.length;
    this.slotOf = new Int16Array(n).fill(-1);
    this.unseen = new Float32Array(n);
    for (let i = 0; i < BODIES; i++) {
      const rigid = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -900 - 3 * i, 0).setCanSleep(false).setEnabled(false)), hull = world.createCollider(RAPIER.ColliderDesc.cuboid(0.2, 0.2, 0.2).setDensity(0).setCollisionGroups(MEETS).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), rigid);
      const p: Slot = { i, rigid, hull, shape: '', s: -1, moving: false, rest: false, bare: false, mid: new Float64Array(3), box: new Float64Array(9), kg: 1, r: 1, air: 0, was: new Float64Array(7), vx: 0, vy: 0, vz: 0, pushed: 0, under: false, still: 0, since: 0, asked: 0, quiet: 0, lean: null };
      this.slots.push(p), this.free.push(p);
    }
    for (let i = 0; i < BLADES; i++) {
      const rigid = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -950 - 9 * i, 0).setEnabled(false)), collider = world.createCollider(RAPIER.ColliderDesc.cuboid(1, 1, 2).setCollisionGroups(PUSHES).setFriction(0.25).setRestitution(0.1), rigid);
      this.blades.push({ rigid, collider, shape: '', of: null, x: 0, y: 0, z: 0, yaw: 0, ex: 0, ey: 0, ez: 0, eyaw: 0, vx: 0, vy: 0, vz: 0 });
    }
    // (now, behind the loading screen, not at the first hit)
    LOOKS_OF.forEach((looks, kind) => (this.round[kind] = max(...looks.map((_, look) => {
      const { lo, hi } = this.outline(kind, look);
      return hypot(max(-lo[0], hi[0]), max(-lo[2], hi[2]));
    }))));
  }

  // ------------------------------------------------------------- the vehicles

  /** where everybody's vehicles are, and how fast they go: from the picture, frame to frame */
  private gather(dt: number) {
    const { around, movers } = this, own = around.own() ?? null, all = around.vehicles();
    this.frame++;
    movers.length = 0;
    if (own) this.vehicle(own, true, dt);
    for (const v of all) if (v !== own) this.vehicle(v, false, dt);
    // (the town's own vehicles only where the ground has a body, and only what the player has beside him moves)
    const at = movers[0];
    if (at?.own) for (const c of around.cars()) {
      if (Number.isNaN(c.y) || abs(c.x - at.x) > WITHIN || abs(c.z - at.z) > WITHIN) continue;
      const tall = c.kind.length > 5.6, top = tall ? c.build.height : min(1, c.build.height * 0.62), s = sin(c.heading), k = cos(c.heading);
      const m = this.mover(c);
      (m.x = c.x), (m.y = c.y + (top + 0.18) / 2), (m.z = c.z), (m.yaw = c.heading), (m.pitch = c.pitch), (m.w = c.kind.width / 2), (m.h = (top - 0.18) / 2), (m.l = c.kind.length / 2);
      const slid = c.vx !== 0 || c.vz !== 0;
      (m.vx = slid ? c.vx : s * c.v), (m.vy = 0), (m.vz = slid ? c.vz : k * c.v), (m.spin = 0), (m.far = hypot(c.x - at.x, c.z - at.z));
    }
    // (a train clears its rails: from a hand over them up to its windows)
    if (at?.own && around.trains) for (const t of around.trains()) {
      if (abs(t.x - at.x) > WITHIN || abs(t.z - at.z) > WITHIN) continue;
      const m = this.mover(t);
      (m.x = t.x), (m.y = t.y + 1.2), (m.z = t.z), (m.yaw = t.heading), (m.pitch = t.pitch), (m.w = TRAIN.x), (m.h = 1.02), (m.l = TRAIN.z);
      (m.vx = sin(t.heading) * t.v), (m.vy = 0), (m.vz = cos(t.heading) * t.v), (m.spin = 0), (m.far = hypot(t.x - at.x, t.z - at.z));
    }
    for (const [key, m] of this.byKey) if (m.frame !== this.frame) this.idle(m), this.byKey.delete(key);
  }
  private mover(key: object) {
    let m = this.byKey.get(key);
    if (!m) this.byKey.set(key, (m = new Mover()));
    m.frame = this.frame;
    this.movers.push(m);
    return m;
  }
  private vehicle(v: Vehicle, own: boolean, dt: number) {
    if (!v.root.visible) return;
    const cars = v.spec.train ? v.shade.length : 1;
    for (let k = 0; k < cars; k++) if (v.shade[k]) this.box(v.shade[k], own, dt);
  }
  private box(b: ShadeBox, own: boolean, dt: number) {
    b.node.updateWorldMatrix(true, false);
    _p.copy(b.center).applyMatrix4(b.node.matrixWorld), _q.setFromRotationMatrix(b.node.matrixWorld);
    const { x, y, z, w } = _q, fx = 2 * (x * z + w * y), fy = 2 * (y * z - w * x), fz = 1 - 2 * (x * x + y * y);
    const m = this.mover(b), yaw = atan2(fx, fz), first = this.movers[0];
    if (dt > 1e-4) {
      const dx = _p.x - m.x, dy = _p.y - m.y, dz = _p.z - m.z;
      // (put somewhere else: that was no speed)
      if (!(hypot(dx, dz) < 12)) (m.vx = m.vy = m.vz = m.spin = 0), m.blade && ((m.blade.of = null), m.blade.rigid.setEnabled(false), (m.blade = null));
      else (m.vx = dx / dt), (m.vy = dy / dt), (m.vz = dz / dt), (m.spin = turn(yaw - m.yaw) / dt);
    }
    (m.x = _p.x), (m.y = _p.y), (m.z = _p.z), (m.yaw = yaw), (m.pitch = Math.asin(max(-0.7, min(0.7, fy)))), (m.w = b.half.x), (m.h = b.half.y), (m.l = b.half.z), (m.own = own), (m.far = own ? 0 : hypot(m.x - first.x, m.z - first.z));
  }
  /** It has just been put down somewhere: the way there was no drive, however short it is (`mover` begins anew). */
  putDown(v: Vehicle) {
    for (const b of v.shade) {
      const m = this.byKey.get(b);
      if (m) this.idle(m), this.byKey.delete(b);
    }
  }
  private idle(m: Mover) {
    if (!m.blade) return;
    m.blade.rigid.setEnabled(false);
    m.blade.of = m.blade = null;
  }

  // ------------------------------------------------------------- who meets whom

  /** what is near a vehicle, or something on the move, gets a body */
  private reach() {
    const { things, found, movers, frame } = this, { x, y, z, kind, off } = things, ahead = 2 * this.beat + 2 * PHYSICS_DT;
    for (const m of movers) {
      if (m.far > WITHIN + 20) continue;
      const s = sin(m.yaw), c = cos(m.yaw), R = hypot(m.w, m.l) + 0.6, gx = m.vx * ahead, gz = m.vz * ahead, gu = gx * c - gz * s, gf = gx * s + gz * c;
      found.length = 0;
      things.near(min(0, gx) + m.x - R, min(0, gz) + m.z - R, max(0, gx) + m.x + R, max(0, gz) + m.z + R, found);
      for (const k of found) {
        const r = this.wide(k), dx = x[k] - m.x, dz = z[k] - m.z, u = dx * c - dz * s, f = dx * s + dz * c;
        if (u < min(0, gu) - m.w - r - EDGE || u > max(0, gu) + m.w + r + EDGE || f < min(0, gf) - m.l - r - EDGE || f > max(0, gf) + m.l + r + EDGE) continue;
        // (over or under a bridge it is not met)
        const foot = m.y - m.h - m.pitch * -f;
        if (y[k] > foot + 2 * m.h + 0.3 || y[k] + KINDS[kind[k]].size[1] < foot - 0.7) continue;
        m.busy = frame;
        const at = this.slotOf[k];
        if (at < 0 && abs(u) < m.w - 0.22 && abs(f) < m.l - 0.3 - abs(gf)) {
          // (what it left lying went under it)
          if (off[k]) continue;
          // the vehicle was put down there: it is not to be seen standing in it, and nobody ran it over
          if (!KINDS[kind[k]].fixed) things.gone(k), (this.unseen[k] = 0);
          else this.take(k);
          continue;
        }
        const p = at < 0 ? this.take(k) : this.slots[at];
        if (p) p.asked = frame;
        if (p && kind[k] === THING.net && !p.moving && off[k] === 0 && abs(u) < m.w + 0.35 && abs(f) < m.l + 0.35) this.drag(p, m);
      }
    }
    // (a row falls like dominoes)
    for (const p of this.slots) {
      if (p.s < 0 || !p.moving || p.lean) continue;
      const speed = hypot(p.vx, p.vz), R = p.r + 1 + speed * ahead, k = p.s;
      if (speed < 0.12) continue;
      found.length = 0;
      things.near(x[k] - R, z[k] - R, x[k] + R, z[k] + R, found);
      for (const o of found) {
        if (o === k || KINDS[kind[o]].fixed || kind[o] === THING.net || hypot(x[o] - x[k], z[o] - z[k]) > p.r + this.wide(o) + 0.12 + speed * ahead) continue;
        const at = this.slotOf[o], q = at < 0 ? this.take(o) : this.slots[at];
        if (q) q.asked = frame;
      }
    }
    // blades for whoever has something before him: the player first, then the nearest
    let left = 0;
    for (const b of this.blades) if (b.of && frame - b.of.busy > 12) this.idle(b.of);
    for (const b of this.blades) if (!b.of) left++;
    if (left) for (const m of movers) {
      if (m.busy !== frame || m.blade) continue;
      this.arm(m);
      if (!--left) break;
    }
  }
  private wide(s: number) {
    return this.round[this.things.kind[s]] * this.things.view.records[s * ROOM + REC.size];
  }

  private arm(m: Mover) {
    const b = this.blades.find((e) => !e.of);
    if (!b) return;
    const shape = `${m.w.toFixed(2)} ${m.h.toFixed(2)} ${m.l.toFixed(2)}`;
    if (b.shape !== shape) b.collider.setShape(new RAPIER.ConvexPolyhedron(bladeOf(m.w, m.h, m.l))), (b.shape = shape);
    (b.of = m), (m.blade = b), (b.x = m.x), (b.y = m.y), (b.z = m.z), (b.yaw = m.yaw), (b.ex = b.ey = b.ez = b.eyaw = 0);
    b.rigid.setEnabled(true);
    b.rigid.setTranslation({ x: b.x, y: b.y, z: b.z }, true), b.rigid.setRotation(_q.setFromEuler(_e.set(-m.pitch, m.yaw, 0)), true), (this.placed = true);
  }

  /** (whatever is put together from the same parts has the same outline) */
  private hullKey(kind: number, look: number) {
    return `${kind} ${LOOKS_OF[kind][look].parts.join()}`;
  }
  private outline(kind: number, look: number): Outline {
    const key = this.hullKey(kind, look), known = this.hulls.get(key);
    if (known) return known;
    let h = hullOf(this.things.files.shapes, kind, look);
    const made = new RAPIER.ConvexPolyhedron(h).intoRaw() as { free(): void } | undefined;
    // (an outline without a volume is none: a box then)
    if (made) made.free();
    else {
      const [w, t, l] = KINDS[kind].size;
      h = Float32Array.from([0, 1].flatMap((b) => [[-w, -l], [-w, l], [w, l], [w, -l]].flatMap(([x, z]) => [x * 0.48, b * t, z * 0.48])));
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    h.forEach((v, i) => ((lo[i % 3] = min(lo[i % 3], v)), (hi[i % 3] = max(hi[i % 3], v))));
    const out = { points: h, lo, hi };
    this.hulls.set(key, out);
    return out;
  }
  private hull(kind: number, look: number, scale: number) {
    const { points } = this.outline(kind, look);
    return scale === 1 ? points : points.map((v) => v * scale);
  }
  /** the box round a thing in some place and turn */
  private boxed(p: Slot, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number) {
    const { things } = this, { s, mid, box } = p, { lo, hi } = this.outline(things.kind[s], things.look[s]), size = things.view.records[s * ROOM + REC.size] / 2;
    // (the three columns of the turn's matrix)
    const ax = 1 - 2 * (qy * qy + qz * qz), ay = 2 * (qx * qy + qz * qw), az = 2 * (qx * qz - qy * qw), bx = 2 * (qx * qy - qz * qw), by = 1 - 2 * (qx * qx + qz * qz), bz = 2 * (qy * qz + qx * qw), cx = 2 * (qx * qz + qy * qw), cy = 2 * (qy * qz - qx * qw), cz = 1 - 2 * (qx * qx + qy * qy);
    const mx = (lo[0] + hi[0]) * size, my = (lo[1] + hi[1]) * size, mz = (lo[2] + hi[2]) * size, hx = (hi[0] - lo[0]) * size, hy = (hi[1] - lo[1]) * size, hz = (hi[2] - lo[2]) * size;
    (mid[0] = x + ax * mx + bx * my + cx * mz), (mid[1] = y + ay * mx + by * my + cy * mz), (mid[2] = z + az * mx + bz * my + cz * mz);
    (box[0] = ax * hx), (box[1] = ay * hx), (box[2] = az * hx), (box[3] = bx * hy), (box[4] = by * hy), (box[5] = bz * hy), (box[6] = cx * hz), (box[7] = cy * hz), (box[8] = cz * hz);
  }

  /** a thing gets a body, which waits; null when all are on the move */
  private take(s: number): Slot | null {
    const { things, free } = this, { records } = things.view, kind = things.kind[s], K = KINDS[kind], o = s * ROOM, scale = records[o + REC.size];
    const net = kind === THING.net, shape = `${this.hullKey(kind, things.look[s])} ${scale.toFixed(3)}`;
    if (!free.length) {
      // (whoever waits longest without being touched makes room)
      let least = this.frame, last: Slot | null = null;
      for (const e of this.slots) if (!e.moving && e.asked < least) (least = e.asked), (last = e);
      if (!last) return this.count.spared++, null;
      this.give(last);
    }
    // (best one that has this shape already)
    const same = K.fixed ? -1 : free.findIndex((e) => e.shape === shape), p = same < 0 ? free.pop()! : free.splice(same, 1)[0];
    (p.s = s), (this.slotOf[s] = p.i), (p.moving = p.rest = p.under = p.bare = false), (p.asked = this.frame), (p.pushed = p.quiet = p.still = p.since = p.vx = p.vy = p.vz = 0), (p.kg = K.kg * scale * scale), (p.r = this.wide(s));
    if (K.fixed) return (p.lean = new Float64Array(4)), p;
    const { rigid, hull } = p, [w, h, l] = K.size, heart = K.heart * h * scale, m = p.kg / 12;
    // (half the density of air × drag × what it holds against it on average: a quarter of its surface, and that has holes)
    p.air = (0.55 * 0.5 * (w * h + h * l + l * w) * (K.made === MADE.cycle ? 0.3 : 0.55)) / K.kg;
    if (p.shape !== shape) {
      hull.setShape(new RAPIER.ConvexPolyhedron(this.hull(kind, things.look[s], scale))), hull.setDensity(0);
      const [friction, bounce, damp] = FEEL[K.made];
      hull.setFriction(friction), hull.setRestitution(bounce), rigid.setAngularDamping(damp), rigid.setLinearDamping(0.05);
      const a = w * scale, b = h * scale, c = l * scale;
      rigid.setAdditionalMassProperties(p.kg, { x: 0, y: heart, z: 0 }, { x: m * (b * b + c * c), y: m * (a * a + c * c), z: m * (a * a + b * b) }, UPRIGHT, false);
      rigid.setEnabledRotations(!net, true, !net, false);
      p.shape = shape;
    }
    hull.setCollisionGroups(net ? LAID : MEETS);
    (_t.x = records[o]), (_t.y = records[o + 1]), (_t.z = records[o + 2]), (_o.x = records[o + REC.qx]), (_o.y = records[o + REC.qy]), (_o.z = records[o + REC.qz]), (_o.w = records[o + REC.qw]);
    rigid.setTranslation(_t, false), rigid.setRotation(_o, false), rigid.setLinvel(NONE, false), rigid.setAngvel(NONE, false);
    this.boxed(p, _t.x, _t.y, _t.z, _o.x, _o.y, _o.z, _o.w);
    this.placed = true;
    return p;
  }
  /** a body goes back to the pool */
  private give(p: Slot) {
    if (p.moving && !p.lean) p.rigid.setEnabled(false), p.rigid.enableCcd(false);
    this.slotOf[p.s] = -1;
    (p.s = -1), (p.moving = p.rest = false), (p.lean = null);
    this.free.push(p);
  }

  /** something touched it; `alone`: whoever stands on it knows */
  private start(p: Slot, alone = false) {
    const { things } = this, { s } = p;
    p.moving = true;
    if (!p.lean) p.rigid.setEnabled(true);
    this.pose(p);
    things.stir(s, p.i), (this.unseen[s] = 0), (this.stirred = true);
    this.count.hits++;
    // what stood on it comes down (a bar only when its cone is gone from under it: `follow`)
    if (alone || p.lean || things.kind[s] === THING.cone) return;
    this.above(p, 0.4);
  }
  /** starts what stood on a thing, or hung on it, up to `far` m from its place */
  private above(p: Slot, far: number) {
    const { things } = this, { s } = p, home = things.place(s);
    const { ahead } = this, { x, z } = things;
    ahead.length = 0;
    things.near(home.x - far, home.z - far, home.x + far, home.z + far, ahead);
    for (const o of ahead) {
      if (o === s || things.off[o] || !(things.at(o, AT.lift) > 0) || hypot(x[o] - home.x, z[o] - home.z) > far) continue;
      const at = this.slotOf[o], q = at < 0 ? this.take(o) : this.slots[at];
      if (q && !q.moving) (q.asked = this.frame), this.start(q, true);
    }
  }
  private pose(p: Slot) {
    const t = p.rigid.translation(_t), q = p.rigid.rotation(_o);
    (p.was[0] = t.x), (p.was[1] = t.y), (p.was[2] = t.z), (p.was[3] = q.x), (p.was[4] = q.y), (p.was[5] = q.z), (p.was[6] = q.w);
  }

  /** a net that a vehicle drives into: off its bags, dragged a little way, and flat on the ground */
  private drag(p: Slot, m: Mover) {
    const { things } = this, speed = hypot(m.vx, m.vz), k = min(1, 3 / max(speed, 0.01)) * 0.8;
    if (speed < 0.5) return;
    things.fall(p.s);
    this.start(p);
    const look = things.look[p.s], scale = things.view.records[p.s * ROOM + REC.size];
    p.hull.setShape(new RAPIER.ConvexPolyhedron(this.hull(THING.net, look, scale))), p.hull.setDensity(0), (p.shape = `${this.hullKey(THING.net, look)} ${scale.toFixed(3)}`);
    p.rigid.setLinvel({ x: m.vx * k, y: 0.4, z: m.vz * k }, true), p.rigid.setAngvel({ x: 0, y: (things.beat(p.s) - 0.5) * 1.6, z: 0 }, true);
  }

  // ------------------------------------------------------------- the physics' steps

  /** Before each step of the physics: what the last one did, and where the vehicles' blades go in the next. */
  step(dt: number) {
    const { around, things } = this, { world } = around;
    this.felt = max(0, this.felt - FELT.ease * dt);
    let lost = 0, any = false;
    this.quick *= 1 - 0.6 * dt;
    for (const b of this.blades) if (b.of) this.quick = max(this.quick, hypot(b.of.vx, b.of.vz));
    const { quick } = this;
    for (const p of this.slots) {
      if (!p.moving || p.lean || p.rest) continue;
      const { rigid } = p;
      any = true;
      const v = rigid.linvel(_v), jump = hypot(v.x - p.vx, v.y - p.vy + G * dt, v.z - p.vz);
      p.quiet -= dt;
      if (jump > LOUD && p.quiet <= 0) {
        rigid.translation(_t);
        around.heard?.(things.kind[p.s], things.look[p.s], p.kg, jump, _t.x, _t.y, _t.z);
        p.quiet = 0.07 + 0.08 * things.beat(p.s);
      }
      // (nothing flies faster than what hit it could have thrown it)
      const speed = hypot(v.x, v.y, v.z), most = min(FASTEST, max(7, 1.2 * quick + 2.5)), k = min(1, most / max(speed, 1e-6)) * (speed > 3 ? 1 - p.air * speed * dt : 1), up = min(v.y * k, HIGHEST, 2.5 + 0.15 * quick), w = rigid.angvel(_w), whirl = hypot(w.x, w.y, w.z);
      if (k < 1 || up < v.y) (v.x *= k), (v.y = up), (v.z *= k), rigid.setLinvel(v, true);
      if (whirl > 15) (w.x *= 15 / whirl), (w.y *= 15 / whirl), (w.z *= 15 / whirl), rigid.setAngvel(w, true);
      p.still = speed < STILL.speed && whirl < STILL.spin ? p.still + dt : 0;
      if (p.still > STILL.for || ((p.since += dt) > LONG && speed < 1.5)) {
        p.rest = true;
        continue;
      }
      rigid.enableCcd(speed > 9);
      (p.vx = v.x), (p.vy = v.y), (p.vz = v.z);
      this.pose(p);
      // who pushes it, and how hard (the player's vehicle feels what that did to the thing, not what the ground gave back)
      let push = 0;
      const felt = p.kg * (jump + 0.6 * G * dt);
      for (const b of this.blades) {
        const m = b.of;
        if (!m || p.under || abs(p.was[0] - b.x) > m.l + p.r + 1.5 || abs(p.was[2] - b.z) > m.l + p.r + 1.5) continue;
        const s = sin(b.yaw), c = cos(b.yaw), going = m.vx * s + m.vz * c < 0 ? -1 : 1;
        world.contactPair(b.collider, p.hull, (manifold) => {
          let sum = 0;
          for (let i = manifold.numContacts(); i-- > 0; ) sum += manifold.contactImpulse(i);
          if (sum <= 0) return;
          push += sum;
          const n = manifold.normal();
          if (m.own) lost += min(sum * abs(n.x * s + n.z * c), felt) * going;
        });
      }
      p.pushed = push > 0 ? p.pushed + dt : max(0, p.pushed - 0.2 * dt);
      if (push > CAUGHT * p.kg && jump < 0.4 * push / p.kg) p.pushed += 0.3;
      if (p.pushed > UNDER * (0.7 + 0.6 * things.beat(p.s))) (p.under = true), (p.pushed = 0), p.hull.setCollisionGroups(PASSED);
    }
    if (lost) this.slow(lost);
    if (!any && !this.movers.length) return;
    const body = around.body();
    for (const b of this.blades) {
      const m = b.of;
      if (!m) continue;
      if (m.own && body) {
        // (its own speed as it is now: it may just have met a wall)
        body.linvel(_v), body.angvel(_w), body.translation(_t);
        const rx = b.x - _t.x, rz = b.z - _t.z;
        (m.vx = _v.x + _w.y * rz), (m.vz = _v.z - _w.y * rx), (m.vy = _v.y), (m.spin = _w.y);
      }
      const k = 1 - Math.exp(-dt / 0.05), ix = b.ex * k, iy = b.ey * k, iz = b.ez * k, it = b.eyaw * k;
      (b.ex -= ix), (b.ey -= iy), (b.ez -= iz), (b.eyaw -= it), (b.vx = m.vx + ix / dt), (b.vy = m.vy + iy / dt), (b.vz = m.vz + iz / dt);
      (b.x += b.vx * dt), (b.y += b.vy * dt), (b.z += b.vz * dt), (b.yaw += m.spin * dt + it);
      (_t.x = b.x), (_t.y = b.y), (_t.z = b.z);
      b.rigid.setNextKinematicTranslation(_t), b.rigid.setNextKinematicRotation(_q.setFromEuler(_e.set(-m.pitch, b.yaw, 0)));
    }
    this.touch(dt);
  }

  /**
   * What waits is part of the physics from the step in which something meets it: a vehicle's blade, or a thing on the move.
   * (Two hulls that are further apart than they close in on each other along the way between them do not meet in this step.)
   */
  private touch(dt: number) {
    const { slots, things } = this;
    if (this.placed) (this.placed = false), this.around.world.propagateModifiedBodyPositionsToColliders();
    for (const b of this.blades) {
      const m = b.of;
      if (!m) continue;
      const s = sin(b.yaw), c = cos(b.yaw), px = b.x - b.vx * dt, pz = b.z - b.vz * dt, way = hypot(b.vx, b.vz) * dt, tilt = abs(sin(m.pitch)) * m.l;
      for (const p of slots) {
        if (p.s < 0 || p.moving || p.lean || things.kind[p.s] === THING.net) continue;
        const { mid, box } = p, dx = mid[0] - px, dz = mid[2] - pz, u = abs(dx * c - dz * s), f = abs(dx * s + dz * c);
        if (u > m.w + along(box, c, 0, -s) + way + TOUCH || f > m.l + along(box, s, 0, c) + way + TOUCH || abs(mid[1] - b.y) > m.h + 0.45 + tilt + along(box, 0, 1, 0)) continue;
        const near = b.collider.contactCollider(p.hull, way + 3 * TOUCH);
        if (!near) continue;
        const n = near.normal1, at = near.point1, vx = b.vx + m.spin * (at.z - pz), vz = b.vz - m.spin * (at.x - px);
        if (near.distance - (vx * n.x + b.vy * n.y + vz * n.z) * dt > TOUCH) continue;
        this.start(p);
        if (way > 0.4 * m.l) this.fling(p, m, s, c);
      }
    }
    // (a row falls like dominoes; what stood on another meets it when it comes down)
    for (const p of slots) {
      if (!p.moving || p.lean || p.rest || things.kind[p.s] === THING.net) continue;
      const v = p.rigid.linvel(_v), w = p.rigid.angvel(_w), speed = hypot(v.x, v.y, v.z) + hypot(w.x, w.y, w.z) * p.r;
      if (speed < SLOW) continue;
      let known = false;
      for (const q of slots) {
        if (q.s < 0 || q.moving || q.lean || things.kind[q.s] === THING.net || (things.kind[q.s] === THING.bar && speed < 0.6) || abs(q.mid[0] - p.was[0]) > 2.6 || abs(q.mid[2] - p.was[2]) > 2.6) continue;
        const t = p.rigid.translation(_t);
        if (!known) {
          const o = p.rigid.rotation(_o);
          this.boxed(p, t.x, t.y, t.z, o.x, o.y, o.z, o.w), (known = true);
        }
        const { mid, box } = p, way = speed * dt + TOUCH;
        if (abs(q.mid[0] - mid[0]) > along(box, 1, 0, 0) + along(q.box, 1, 0, 0) + way || abs(q.mid[1] - mid[1]) > along(box, 0, 1, 0) + along(q.box, 0, 1, 0) + way || abs(q.mid[2] - mid[2]) > along(box, 0, 0, 1) + along(q.box, 0, 0, 1) + way) continue;
        const near = p.hull.contactCollider(q.hull, way);
        if (!near) continue;
        const n = near.normal1, at = near.point1, rx = at.x - t.x, ry = at.y - t.y, rz = at.z - t.z;
        if (near.distance - ((v.x + w.y * rz - w.z * ry) * n.x + (v.y + w.z * rx - w.x * rz) * n.y + (v.z + w.x * ry - w.y * rx) * n.z) * dt < TOUCH) this.start(q);
      }
    }
  }
  /** whoever goes from before a thing to behind it in a step pushes nothing: it is thrown, and he is past it */
  private fling(p: Slot, m: Mover, s: number, c: number) {
    const o = p.s * ROOM, { records } = this.things.view, speed = hypot(m.vx, m.vz), way = m.vx * s + m.vz * c < 0 ? -1 : 1, u = (records[o] - m.x) * c - (records[o + 2] - m.z) * s, v = min(speed, FASTEST) * 0.7 * way, k = this.things.beat(p.s), side = max(-1, min(1, u / m.w)) * 0.4 * abs(v);
    p.rigid.setLinvel({ x: s * v + c * side, y: abs(v) * 0.12 * k, z: c * v - s * side }, true), p.rigid.setAngvel({ x: c * 9 * k * way, y: 6 * (k - 0.5), z: -s * 9 * k * way }, true);
    (p.under = true), p.hull.setCollisionGroups(PASSED);
  }

  /** what the things took of the own vehicle's momentum (kg m/s, > 0: ahead) */
  private slow(lost: number) {
    const body = this.around.body();
    if (!body) return;
    const kg = body.mass(), v = body.linvel(_v), speed = hypot(v.x, v.z), dv = min(abs(lost) / kg, FELT.step, max(0, FELT.all - this.felt), 0.5 * speed);
    if (!(dv > 1e-5)) return;
    this.felt += dv, (this.count.felt += dv);
    body.applyImpulse({ x: (-v.x / speed) * dv * kg, y: 0, z: (-v.z / speed) * dv * kg }, true);
  }

  // ------------------------------------------------------------- the frames

  /** Per frame, after the vehicles have been drawn: `dt` s of the game's clock since the last, `alpha` how far between the physics' last two steps. */
  update(dt: number, alpha: number, eye: THREE.Vector3, frustum: THREE.Frustum | null) {
    const from = performance.now();
    if (dt > 1e-4) this.beat = min(0.1, dt);
    this.gather(dt);
    // where the picture has the vehicles, carried on to the moment the physics is at
    const on = (1 - alpha) * PHYSICS_DT;
    for (const b of this.blades) {
      const m = b.of;
      if (!m) continue;
      (b.ex = m.x + m.vx * on - b.x), (b.ey = m.y + m.vy * on - b.y), (b.ez = m.z + m.vz * on - b.z), (b.eyaw = turn(m.yaw + m.spin * on - b.yaw));
      if (hypot(b.ex, b.ez) > 0.8 || abs(b.ey) > 0.5) {
        (b.x += b.ex), (b.y += b.ey), (b.z += b.ez), (b.yaw += b.eyaw), (b.ex = b.ey = b.ez = b.eyaw = 0);
        (_t.x = b.x), (_t.y = b.y), (_t.z = b.z), b.rigid.setTranslation(_t, true), (this.placed = true);
      }
    }
    this.reach();
    this.follow(alpha, dt);
    this.mend(dt, eye, frustum);
    const { count } = this;
    (count.bodies = BODIES - this.free.length), (count.blades = this.blades.reduce((n, b) => n + (b.of ? 1 : 0), 0)), (count.lying = this.things.lie.size);
    count.ms += (performance.now() - from - count.ms) * 0.05;
  }

  /** what is on the move goes to its place in the picture; what lies still gives its body back */
  private follow(alpha: number, dt: number) {
    const { things } = this, { moves } = things.view;
    let moving = 0;
    for (const p of this.slots) {
      const { s } = p;
      if (s < 0) continue;
      if (p.lean) this.bend(p, dt);
      if (p.s < 0) continue;
      if (!p.moving) {
        if (this.frame - p.asked > 30) this.give(p);
        continue;
      }
      moving++;
      this.stirred = true;
      const o = p.i * MOVE;
      if (!p.lean) {
        const { was } = p, t = p.rigid.translation(_t), q = p.rigid.rotation(_o);
        _q.set(was[3], was[4], was[5], was[6]).slerp(_r.set(q.x, q.y, q.z, q.w), alpha);
        _p.set(was[0] + (t.x - was[0]) * alpha, was[1] + (t.y - was[1]) * alpha, was[2] + (t.z - was[2]) * alpha);
      }
      things.move(s, p.i, _p, _q);
      if (p.lean) continue;
      if (p.under && !this.covered(moves[o], moves[o + 2], p.r * 0.7)) (p.under = false), p.hull.setCollisionGroups(things.kind[s] === THING.net ? LAID : MEETS);
      if (things.kind[s] === THING.cone && !p.bare) {
        const home = things.place(s);
        if (hypot(_p.x - home.x, _p.z - home.z) > 0.12) (p.bare = true), this.above(p, 1.25);
      }
      const ground = this.around.surface(_p.x, _p.z, _p.y + 1.5);
      if (ground === null || _p.y < ground - 2.5) this.give(p), things.gone(s);
      else if (p.rest) this.settle(p, ground);
    }
    this.count.moving = moving;
    if (this.stirred) (this.stirred = moving > 0), things.view.moved();
  }
  /** it lies still: that is its place now */
  private settle(p: Slot, ground: number) {
    const { s } = p, { things } = this, h = this.hull(things.kind[s], things.look[s], things.view.records[s * ROOM + REC.size]);
    p.rigid.translation(_t), p.rigid.rotation(_o);
    _p.set(_t.x, _t.y, _t.z), _q.set(_o.x, _o.y, _o.z, _o.w);
    // where it touches the ground, for the dark under it: along its longest way there
    let far = 0, ax = 1, az = 0, high = 0;
    const low: number[] = [];
    for (let i = 0; i < h.length; i += 3) {
      _a.set(h[i], h[i + 1], h[i + 2]).applyQuaternion(_q);
      if (_a.y + _p.y - ground < 0.22) low.push(_a.x, _a.z);
      high = max(high, _a.y + _p.y - ground);
    }
    for (let i = 0; i < low.length; i += 2) for (let j = i + 2; j < low.length; j += 2) {
      const dx = low[j] - low[i], dz = low[j + 1] - low[i + 1], d = hypot(dx, dz);
      if (d > far) (far = d), (ax = dx / d), (az = dz / d);
    }
    let a0 = 0, a1 = 0, b0 = 0, b1 = 0;
    for (let i = 0; i < low.length; i += 2) {
      const a = low[i] * ax + low[i + 1] * az, b = -low[i] * az + low[i + 1] * ax;
      if (!i) (a0 = a1 = a), (b0 = b1 = b);
      (a0 = min(a0, a)), (a1 = max(a1, a)), (b0 = min(b0, b)), (b1 = max(b1, b));
    }
    const a = (a0 + a1) / 2, b = (b0 + b1) / 2, x = _p.x + a * ax - b * az, z = _p.z + a * az + b * ax, y = this.around.surface(x, z, ground + 0.4) ?? ground;
    this.give(p);
    things.lay(s, _p, _q, low.length > 2 ? { x, y, z, turn: atan2(ax, az), wide: max(0.05, (b1 - b0) * 0.42), long: max(0.05, (a1 - a0) * 0.45), high } : null);
  }

  /** a rubber post: pressed down by whoever is over it, up again and a little beyond when he is gone */
  private bend(p: Slot, dt: number) {
    const { things } = this, { s } = p, a = p.lean!, { x, z } = things;
    let deep = 0, dx = 0, dz = 0;
    for (const m of this.movers) {
      if (m.far > WITHIN + 20) continue;
      const sn = sin(m.yaw), c = cos(m.yaw), ex = x[s] - m.x, ez = z[s] - m.z, u = ex * c - ez * sn, f = ex * sn + ez * c, speed = hypot(m.vx, m.vz), back = m.vx * sn + m.vz * c < 0 ? -1 : 1;
      if (abs(u) > m.w + 0.03 || abs(f) > m.l) continue;
      // (its foot is that far behind the bumper that bends it)
      const d = Math.atan2(m.l - f * back + 0.02, 0.42);
      if (d > deep) (deep = min(1.47, d)), speed > 0.3 ? ((dx = m.vx / speed), (dz = m.vz / speed)) : hypot(a[0], a[1]) > 0.05 ? ((dx = a[0] / hypot(a[0], a[1])), (dz = a[1] / hypot(a[0], a[1]))) : ((dx = sn * back), (dz = c * back));
    }
    if (deep) {
      p.asked = this.frame;
      if (!p.moving) {
        this.start(p);
        const o = s * ROOM, { records } = things.view;
        this.around.heard?.(things.kind[s], things.look[s], p.kg, 3, records[o], records[o + 1], records[o + 2]);
      }
      if (hypot(a[0], a[1]) < deep || a[0] * dx + a[1] * dz < 0) (a[0] = dx * deep), (a[1] = dz * deep);
      a[2] = a[3] = 0;
    } else if (p.moving) {
      // (2.4 swings a second, gone after about as many)
      const W = 15, D = 0.16, n = 4, h = dt / n;
      for (let i = 0; i < n; i++) for (const k of [0, 1]) (a[k + 2] += (-W * W * a[k] - 2 * D * W * a[k + 2]) * h), (a[k] += a[k + 2] * h);
      if (hypot(a[0], a[1]) < 0.008 && hypot(a[2], a[3]) < 0.1) return this.give(p), things.back(s);
    } else return;
    const lean = min(1.5, hypot(a[0], a[1])), o = s * ROOM, { records } = things.view;
    _p.set(records[o], records[o + 1], records[o + 2]);
    _q.set(records[o + REC.qx], records[o + REC.qy], records[o + REC.qz], records[o + REC.qw]);
    if (lean > 1e-4) _q.premultiply(_r.setFromAxisAngle(_a.set(a[1], 0, -a[0]).normalize(), lean));
  }

  /** some vehicle stands over this place */
  private covered(x: number, z: number, r: number) {
    for (const m of this.movers) {
      const s = sin(m.yaw), c = cos(m.yaw), dx = x - m.x, dz = z - m.z;
      if (abs(dx * c - dz * s) < m.w + r && abs(dx * s + dz * c) < m.l + r) return true;
    }
    return false;
  }

  // ------------------------------------------------------------- in its place again

  private mend(dt: number, eye: THREE.Vector3, frustum: THREE.Frustum | null) {
    const { things, unseen } = this, { x, y, z } = things;
    if (dt <= 0) return;
    for (const s of things.lie) {
      if (this.slotOf[s] >= 0) {
        unseen[s] = 0;
        continue;
      }
      const home = things.place(s);
      if ((things.off[s] === 1 && this.seen(s, x[s], y[s], z[s], eye, frustum)) || this.seen(s, home.x, home.y, home.z, eye, frustum)) unseen[s] = 0;
      else if ((unseen[s] += dt) > BACK && !this.covered(home.x, home.z, this.wide(s) + 0.3)) things.back(s);
    }
  }
  /** whether somebody who looks through the camera could see it there */
  private seen(s: number, x: number, y: number, z: number, eye: THREE.Vector3, frustum: THREE.Frustum | null) {
    const d = hypot(x - eye.x, z - eye.z);
    if (d < CLOSE) return true;
    if (d > this.things.far[s] + 4) return false;
    if (!frustum) return true;
    _s.center.set(x, y + 0.5, z), (_s.radius = 2);
    return frustum.intersectsSphere(_s);
  }

  /** a record is given back: whatever it had here too */
  forget(s: number) {
    const at = this.slotOf[s];
    if (at >= 0) this.give(this.slots[at]);
    this.unseen[s] = 0;
  }

  dispose() {
    // (the bodies go with their world)
    this.byKey.clear(), (this.movers.length = 0);
  }
}

/** an angle between −π and π */
function turn(a: number) {
  const t = a % (2 * Math.PI);
  return t > Math.PI ? t - 2 * Math.PI : t < -Math.PI ? t + 2 * Math.PI : t;
}
