// The cars of the trains near the eye: for their shade on the ground (`render/vehicleShade.ts`: no street lamp behind a
// train throws its light through it), and as what hides a lamp behind them from the wet road before them (`clear`). No
// renderer here.
import * as THREE from 'three';
import type { ShadeBody, ShadeBox } from '../../render/vehicleShade';

/** so many cars count for the shade (a loop in every pixel of the road), and so near (m, to their middle) */
const MOST = 3, REACH = 90;
/** … and for what they hide; numbers per car: its middle, its axis forward (unit, level) and the axis' rise */
const HIDE = 48, HIDE_REACH = 180, CAR = 6;
/** from one car to the next (m): what is between them hides like them */
const GAP = 0.2;

class Car implements ShadeBody {
  readonly root = new THREE.Object3D();
  readonly shade: ShadeBox[];
  shadeSlot = -1;
  shadeSlots = 0;
  shadeShare = 0;
  id = NaN;
  constructor(center: THREE.Vector3, half: THREE.Vector3) {
    this.root.matrixAutoUpdate = false;
    this.shade = [{ node: this.root, center, half }];
  }
}
/** a car of this frame: which one, how far off, its place, its axis forward */
interface Seen { id: number; d: number; x: number; y: number; z: number; fx: number; fy: number; fz: number }

/** where a line comes into a box and goes out of it (shares of its way), side by side */
let enter = 0, leave = 1;
function slab(p: number, d: number, h: number) {
  if (Math.abs(d) < 1e-9) return Math.abs(p) <= h;
  const u = (-h - p) / d, v = (h - p) / d;
  (enter = Math.max(enter, Math.min(u, v))), (leave = Math.min(leave, Math.max(u, v)));
  return enter < leave;
}

const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _u = new THREE.Vector3();

export class TrainShade {
  private readonly cars: Car[];
  /** the nearest first; one more than counts: where it is the others have faded out */
  private readonly seen: Seen[] = [];
  private n = 0;
  private readonly all = new Float32Array(HIDE * CAR);
  private many = 0;

  /** `center`, `half`: a car's body in its own frame (+z forward) */
  constructor(private readonly center: THREE.Vector3, private readonly half: THREE.Vector3) {
    this.cars = Array.from({ length: MOST }, () => new Car(center, half));
    for (let i = 0; i <= MOST; i++) this.seen.push({ id: NaN, d: Infinity, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1 });
  }

  begin() {
    this.n = this.many = 0;
  }
  /** a car of a train: which one (the same number from frame to frame), m to the eye, its place and its axis (any length) */
  offer(id: number, d: number, x: number, y: number, z: number, fx: number, fy: number, fz: number) {
    const { seen, all } = this;
    if (d < HIDE_REACH && this.many < HIDE) {
      const l = Math.hypot(fx, fz) || 1;
      all.set([x, y, z, fx / l, fz / l, fy / l], CAR * this.many++);
    }
    if (d >= REACH || (this.n > MOST && d >= seen[MOST].d)) return;
    let k = Math.min(this.n, MOST);
    const s = seen[k];
    for (; k > 0 && seen[k - 1].d > d; k--) seen[k] = seen[k - 1];
    seen[k] = s;
    (s.id = id), (s.d = d), (s.x = x), (s.y = y), (s.z = z), (s.fx = fx), (s.fy = fy), (s.fz = fz);
    if (this.n <= MOST) this.n++;
  }
  /** no train stands between two places (1) or one does (0) */
  clear(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): number {
    const { all, center, half } = this, long = half.z + GAP;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    for (let o = 0; o < this.many * CAR; o += CAR) {
      const x = from.x - all[o], z = from.z - all[o + 2], fx = all[o + 3], fz = all[o + 4], rise = all[o + 5];
      // along the car, across it, over its floor
      const a = x * fx + z * fz, da = dx * fx + dz * fz, b = x * fz - z * fx, db = dx * fz - dz * fx;
      const c = from.y - all[o + 1] - center.y - a * rise, dc = dy - da * rise;
      (enter = 0), (leave = 1);
      if (slab(b, db, half.x) && slab(c, dc, half.y) && slab(a, da, long)) return 0;
    }
    return 1;
  }
  /** the nearest ones, added to `near` */
  add(near: ShadeBody[]) {
    const { seen, cars } = this, n = Math.min(this.n, MOST), edge = this.n > MOST ? seen[MOST].d : REACH;
    for (const c of cars) {
      let there = false;
      for (let i = 0; i < n; i++) if (seen[i].id === c.id) there = true;
      if (!there) c.id = NaN;
    }
    for (let i = 0; i < n; i++) {
      const s = seen[i], c = cars.find((q) => q.id === s.id) ?? cars.find((q) => Number.isNaN(q.id))!;
      c.id = s.id;
      // (cars that change places at the end of the list are as far off as each other there, and count for nothing)
      c.shadeShare = 1 - THREE.MathUtils.smoothstep(s.d, edge * 0.8, edge);
      _f.set(s.fx, s.fy, s.fz).normalize(), _l.set(_f.z, 0, -_f.x).normalize(), _u.crossVectors(_f, _l);
      c.root.matrix.makeBasis(_l, _u, _f).setPosition(s.x, s.y, s.z);
      c.root.position.set(s.x, s.y, s.z), (c.root.matrixWorldNeedsUpdate = true);
      near.push(c);
    }
  }
}
