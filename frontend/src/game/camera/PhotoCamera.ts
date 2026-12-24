import * as THREE from 'three';
import { clamp } from '../util/math';
import type { MotionBody } from '../render/motionBlur';

/**
 * The photo mode's camera: the world stands still (`Game.openPhoto`) and one walks round one's own vehicle with a
 * still camera. What the screen sets are `mm`, `stop`, `roll`, `ev` and `look`, and by `orbit`, `pan` and `dolly` where
 * the camera stands; `place` puts the game's camera there each frame, eased, and keeps it where a camera can be: over
 * the ground, under a bridge's deck, on this side of the houses, outside the vehicle.
 *
 * Lenses are those of a still camera (a frame 24 mm high, as in `depthOfField.ts`): the same millimetres look the same
 * in the garage's, the title's and this lens.
 */
export const LENSES = [16, 20, 24, 28, 35, 50, 70, 85, 105, 135, 200] as const;
/** the f-numbers; 0: everything is sharp */
export const STOPS = [0, 8, 5.6, 4, 2.8, 2, 1.4, 1] as const;
/**
 * … those of a plate camera with a frame four times as high, as the garage's lens (`depthOfField.ts` `FOCUS.garage`): on a
 * small frame a whole car and the shops three metres behind it are equally sharp at f/2
 */
const PLATE = 4;
/** the steps and the ends of the exposure (stops) and of the horizon's tilt (degrees) */
export const EV = { step: 1 / 3, most: 2 };
export const ROLL = { step: 1, most: 45 };

/** half the frame's height (mm) */
const HALF_FRAME = 12;
/** how far down and up one can look from (rad) */
const LOW = -0.35, HIGH = 1.4;
/** the vehicle's share of the picture's width (or height) as the mode opens, and from how high it is seen (rad) */
const FILL = 0.62, FIRST_PITCH = 0.1;
/** off the vehicle's nose or tail: the three-quarter views (rad) */
const QUARTER = 0.62;
/** the lens keeps this far off the vehicle's box, and off a wall (m) */
const OFF_VEHICLE = 0.35, OFF_WALL = 0.2;
/** a surface this much over the one before it on the way is a bridge's, not the ground's (m) */
const STOREY = 1.2;
/** what may stand before the vehicle in the first view without another being looked for (share of the vehicle) */
const HIDDEN = 0.03;
/** how fast the camera follows the hand, and how fast it gets round what is in its way (1/s) */
const FOLLOW = 16, ROUND = 22;

/** where a camera can stand (`photoPlace.ts`) */
export interface PhotoPlace {
  /** the surface at a place that one comes to at the height `from`: the road, on a bridge the bridge */
  groundAt(x: number, z: number, from: number): number;
  /** the underside of what covers a place whose ground is at `ground`: a bridge, a rock shed, a tunnel; Infinity: the sky */
  roofAt(x: number, z: number, ground: number): number;
  /** the share of a straight way that no house stands in (the town only) */
  openWay: ((from: THREE.Vector3, to: THREE.Vector3) => number) | null;
  /** the share of the vehicle that a post, a rail or a sign hides from a place (asked for the first view only) */
  hidden?: ((eye: THREE.Vector3) => number) | null;
  /** towards the sun or the moon, where that is what lights the picture */
  light?: THREE.Vector3 | null;
}

const _dir = new THREE.Vector3(), _eye = new THREE.Vector3(), _at = new THREE.Vector3(), _p = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _q = new THREE.Quaternion(), _turn = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _ground: number[] = [];
const UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, -1);

interface Box {
  center: THREE.Vector3;
  half: THREE.Vector3;
  turn: THREE.Quaternion;
  back: THREE.Quaternion;
}

export class PhotoCamera {
  /** the lens (mm), its opening (f-number, 0 = everything sharp), the horizon's tilt (degrees), the exposure (stops), the look (`grade.ts` `LOOKS`) */
  mm = 50;
  stop = 0;
  roll = 0;
  ev = 0;
  look = 0;

  /** the opening for `focusScene`: that of the small frame it reckons with */
  get opening(): number {
    return this.stop / PLATE;
  }

  /** where the camera is to stand: its bearing off the vehicle's nose (rad, + = left), its height angle, how far (m) */
  private yaw = 0;
  private pitch = FIRST_PITCH;
  private dist = 6;
  /** what it looks at, from the vehicle's middle (m, in the world) */
  private readonly aim = new THREE.Vector3();
  /** … and as it is now, on its way there; `eye`: where it has got round what stood in its way (NaN: at once) */
  private readonly now = { yaw: 0, pitch: 0, dist: 0, mm: 50, roll: 0, aim: new THREE.Vector3(), eye: new THREE.Vector3(NaN, 0, 0) };
  /** something stands in the way: nearer than asked for (m), else 0 */
  private stopped = 0;
  /** the shape of what will be cut out of the picture (width / height; null: all of it), and whether the hand has moved the view since it was composed */
  private frame: number | null = null;
  private moved = false;

  /** the vehicle as it stands (a train: its cars, the leading one first) */
  private readonly boxes: Box[];
  private readonly heading: number;
  private readonly most: number;
  /** how far from the vehicle's middle one can aim (m) */
  private readonly reach: number;

  constructor(subject: MotionBody, private readonly camera: THREE.PerspectiveCamera, private readonly where: PhotoPlace) {
    subject.root.updateWorldMatrix(true, true);
    this.boxes = subject.motion.map(({ node, center, half }) => {
      const turn = node.getWorldQuaternion(new THREE.Quaternion());
      return { center: node.localToWorld(center.clone()), half: half.clone(), turn, back: turn.clone().invert() };
    });
    const first = this.boxes[0];
    _dir.set(0, 0, 1).applyQuaternion(first.turn);
    this.heading = Math.atan2(_dir.x, _dir.z);
    this.most = 24 + 1.2 * first.half.z;
    this.reach = 3 + Math.max(...this.boxes.map((b) => b.center.distanceTo(first.center) + b.half.z));
    this.reset();
  }

  /**
   * As the mode opens: a three-quarter view with the vehicle filling most of the picture, from the corner with the most
   * room and the least before it and, of two such, from the side the light comes from. In a lane too narrow for the lens
   * a wider one.
   * (The exposure, the opening and the look stay as they were set.)
   */
  reset() {
    const box = this.boxes[0], long = box.half.z > 5, { light } = this.where;
    // (without a light of its own the right: where one drives on the left, the road's middle is there)
    const side = light ? Math.sign(_p.set(1, 0, 0).applyQuaternion(box.turn).dot(light)) || -1 : -1;
    this.roll = 0;
    this.moved = false;
    this.aim.set(0, 0, 0);
    let best = { score: -1, yaw: 0, mm: 50, dist: 6 };
    for (const mm of LENSES.filter((l) => l <= (long ? 28 : 50)).reverse()) {
      for (const yaw of [side * QUARTER, -side * QUARTER, side * (Math.PI - QUARTER), -side * (Math.PI - QUARTER)]) {
        const dist = Math.min(this.most, this.fit(yaw, FIRST_PITCH, mm)), room = this.stand(yaw, FIRST_PITCH, dist, mm, 0, this.aim) / dist;
        const hidden = this.where.hidden?.(_eye) ?? 0, score = room * (hidden > HIDDEN ? 1 - hidden : 1);
        if (score > best.score + 0.02) best = { score, yaw, mm, dist };
      }
      if (best.score > 0.97) break;
    }
    Object.assign(this, { yaw: best.yaw, pitch: FIRST_PITCH, dist: best.dist, mm: best.mm });
    // (there at once)
    const { now } = this;
    (now.yaw = this.yaw), (now.pitch = this.pitch), (now.dist = this.dist), (now.mm = this.mm), (now.roll = 0), now.aim.copy(this.aim), (now.eye.x = NaN);
  }

  /** The picture will be cut to this shape (width / height; null: not at all): a view nobody has touched yet is composed for it. */
  cut(frame: number | null) {
    this.frame = frame;
    if (!this.moved) this.reset();
  }

  /** round the vehicle, by shares of the picture's height: the scene goes with the hand (right, down: +) */
  orbit(dx: number, dy: number) {
    this.moved = true;
    this.yaw -= dx * 2.6;
    this.pitch = clamp(this.pitch + dy * 2.2, LOW, HIGH);
  }

  /** what is looked at, moved in the picture's plane: the scene goes with the hand here too */
  pan(dx: number, dy: number) {
    const { now, aim } = this, high = (2 * now.dist * HALF_FRAME) / now.mm, { half } = this.boxes[0];
    this.moved = true;
    this.towards(now.yaw, now.pitch, _z);
    _x.crossVectors(UP, _z).normalize();
    _y.crossVectors(_z, _x);
    aim.addScaledVector(_x, -dx * high).addScaledVector(_y, dy * high).clampLength(0, this.reach);
    aim.y = clamp(aim.y, 0.05 - half.y, half.y + 2.5);
  }

  /** nearer (< 1) or farther (> 1) */
  dolly(factor: number) {
    this.moved = true;
    // (from where a wall has stopped the camera, not from behind it: the hand would turn for nothing)
    if (this.stopped && factor < 1) this.dist = Math.min(this.dist, this.stopped);
    this.look3(this.aim);
    this.towards(this.yaw, this.pitch, _dir);
    this.dist = clamp(this.dist * factor, this.past(_at, _dir, 0.4), this.most);
  }

  /** the next longer or shorter lens */
  lens(step: 1 | -1) {
    const next = LENSES[LENSES.findIndex((l) => l === this.mm) + step];
    if (next) (this.mm = next), (this.moved = true);
  }

  /** Per frame, instead of whatever else moves the game's camera. */
  place(dt: number) {
    const { now, camera } = this, k = 1 - Math.exp(-FOLLOW * dt);
    now.yaw += (this.yaw - now.yaw) * k;
    now.pitch += (this.pitch - now.pitch) * k;
    now.dist += (this.dist - now.dist) * k;
    // (in the lens' own scale: from 16 to 20 mm is as far as from 160 to 200)
    now.mm *= Math.pow(this.mm / now.mm, k);
    now.roll += (this.roll - now.roll) * k;
    now.aim.lerp(this.aim, k);
    this.stand(now.yaw, now.pitch, now.dist, now.mm, now.roll, now.aim);
    if (Number.isNaN(now.eye.x)) now.eye.copy(_eye);
    else now.eye.lerp(_eye, 1 - Math.exp(-ROUND * dt));
    _eye.copy(now.eye);
    this.hold(now.roll);
    camera.position.copy(_eye);
    camera.quaternion.copy(_q);
    const fov = fovOf(now.mm);
    if (Math.abs(camera.fov - fov) > 1e-4) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  /** the direction from what is looked at to the camera */
  private towards(yaw: number, pitch: number, out: THREE.Vector3) {
    const a = this.heading + yaw, c = Math.cos(pitch);
    return out.set(Math.sin(a) * c, Math.sin(pitch), Math.cos(a) * c);
  }

  /** how far the camera has to stand for the vehicle to fill `FILL` of the picture's frame */
  private fit(yaw: number, pitch: number, mm: number) {
    const { half, turn } = this.boxes[0], { aspect } = this.camera, frame = this.frame ?? aspect;
    const v = (HALF_FRAME / mm) * Math.min(1, aspect / frame), h = (HALF_FRAME / mm) * Math.min(aspect, frame);
    this.towards(yaw, pitch, _z);
    _x.crossVectors(UP, _z).normalize();
    _y.crossVectors(_z, _x);
    let d = 0;
    for (let k = 0; k < 8; k++) {
      _p.set(k & 1 ? half.x : -half.x, k & 2 ? half.y : -half.y, k & 4 ? half.z : -half.z).applyQuaternion(turn);
      d = Math.max(d, _p.dot(_z) + Math.max(Math.abs(_p.dot(_x)) / h, Math.abs(_p.dot(_y)) / v) / FILL);
    }
    return d;
  }

  /** `_at`: what is looked at. Not behind a wall, and over the ground. */
  private look3(aim: THREE.Vector3) {
    const middle = this.boxes[0].center;
    _at.copy(middle).add(aim);
    const share = this.where.openWay && aim.lengthSq() > 0.25 ? this.where.openWay(middle, _at) : 1;
    if (share < 1) _at.lerpVectors(middle, _at, share);
    _at.y = Math.max(_at.y, this.where.groundAt(_at.x, _at.z, middle.y) + 0.3);
  }

  /** `far` along `dir` from `from`, or as far as one has to go to be out of the vehicle (its first box) again */
  private past(from: THREE.Vector3, dir: THREE.Vector3, far: number) {
    const { center, half, back } = this.boxes[0];
    _p.subVectors(from, center).applyQuaternion(back);
    _x.copy(dir).applyQuaternion(back);
    let enter = -Infinity, leave = Infinity;
    for (const a of ['x', 'y', 'z'] as const) {
      const h = half[a] + OFF_VEHICLE, d = Math.abs(_x[a]) < 1e-6 ? 1e-6 : _x[a], one = (-h - _p[a]) / d, two = (h - _p[a]) / d;
      enter = Math.max(enter, Math.min(one, two));
      leave = Math.min(leave, Math.max(one, two));
    }
    return far > enter && far < leave ? leave : far;
  }

  /** The camera's place (`_eye`) and how it is held (`_q`) for a view; how far off that has come out (m). */
  private stand(yaw: number, pitch: number, dist: number, mm: number, roll: number, aim: THREE.Vector3): number {
    const { where } = this;
    this.look3(aim);
    this.towards(yaw, pitch, _dir);
    const out = this.past(_at, _dir, 0.4);
    _eye.copy(_at).addScaledVector(_dir, this.past(_at, _dir, Math.max(dist, out)));
    // ---- the ground, walked over from the vehicle: from the road up a bank, not up to the bridge over it
    const wide = Math.hypot(_eye.x - _at.x, _eye.z - _at.z), steps = Math.min(48, Math.ceil(wide / 0.6) + 1);
    let g = where.groundAt(_at.x, _at.z, _at.y);
    for (let k = 0; k <= steps; k++) _ground[k] = g = where.groundAt(_at.x + ((_eye.x - _at.x) * k) / steps, _at.z + ((_eye.z - _at.z) * k) / steps, g + STOREY);
    this.lift(g, mm, roll);
    // ---- as far as nothing stands in the way: the land, the underside of a bridge, a house
    const whole = _eye.distanceTo(_at), rise = _eye.y - _at.y;
    let far = whole;
    for (let k = 1; k <= steps; k++) {
      const s = k / steps, y = _at.y + rise * s, low = _ground[k];
      if (y > low + 0.04 && (y < low + 2 || y < where.roofAt(_at.x + (_eye.x - _at.x) * s, _at.z + (_eye.z - _at.z) * s, low) - OFF_WALL)) continue;
      far = (whole * (k - 1)) / steps;
      break;
    }
    const open = where.openWay?.(_at, _eye) ?? 1;
    if (open < 1) far = Math.min(far, whole * open - OFF_WALL);
    // (a wall nearer than the camera likes to be to the vehicle: right at its side then)
    if (far < whole) far = Math.min(whole, Math.max(far, out - 0.7 * OFF_VEHICLE));
    this.stopped = far < whole - 0.05 ? far : 0;
    if (far < whole) {
      _eye.lerpVectors(_at, _eye, far / whole);
      this.lift(_ground[Math.round((steps * far) / whole)], mm, roll);
    }
    // (a train's next car: over its roof)
    for (let k = 1; k < this.boxes.length; k++) {
      const { center, half, back } = this.boxes[k];
      _p.subVectors(_eye, center).applyQuaternion(back);
      if (Math.abs(_p.x) < half.x + OFF_VEHICLE && Math.abs(_p.z) < half.z + OFF_VEHICLE) _eye.y += Math.max(0, half.y + OFF_VEHICLE - _p.y);
    }
    return far;
  }

  /** `_eye` over the ground there, so far that the lowest corner of what the camera draws nearest is over it too; `_q` with it */
  private lift(ground: number, mm: number, roll: number) {
    // (raised, it looks further down, and that corner lies elsewhere)
    for (let k = 0; k < 2; k++) {
      this.hold(roll);
      const v = HALF_FRAME / mm, h = v * this.camera.aspect;
      const corner = this.camera.near * (h * Math.abs(_x.set(1, 0, 0).applyQuaternion(_q).y) + v * Math.abs(_y.set(0, 1, 0).applyQuaternion(_q).y) - _z.set(0, 0, -1).applyQuaternion(_q).y);
      _eye.y = Math.max(_eye.y, ground + Math.max(0.05, corner) + 0.03);
    }
  }

  /** `_q`: looking from `_eye` at `_at`, tilted by `roll` */
  private hold(roll: number) {
    _q.setFromRotationMatrix(_m.lookAt(_eye, _at, UP));
    if (Math.abs(roll) > 1e-3) _q.multiply(_turn.setFromAxisAngle(AHEAD, THREE.MathUtils.degToRad(roll)));
  }
}

/** the camera's field of view (degrees, vertical) behind a lens of so many mm */
export const fovOf = (mm: number) => (2 * Math.atan(HALF_FRAME / mm) * 180) / Math.PI;
