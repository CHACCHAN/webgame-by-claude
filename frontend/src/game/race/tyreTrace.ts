import { Vector3 } from 'three';
import type { VehicleSim, WheelState } from '../vehicle/VehicleSim';

type Wheel = Pick<WheelState, 'contactPoint' | 'contactNormal' | 'front' | 'grounded' | 'skid'>;
export type TyreSource = Pick<VehicleSim, 'velocity'> & { wheels: readonly Wheel[] };

/** Scratch space for one replay pose. The contact points are in the world
 * frame, just as they are for a live car. */
export class TyrePose implements TyreSource {
  /** The last presented run, separate per player so dropping the frame
   * containing a jump still breaks the two runs of marks. */
  run = 0;
  startsRun = false;
  readonly velocity = new Vector3();
  readonly wheels = Array.from({ length: 4 }, (_, i) => ({
    contactPoint: new Vector3(), contactNormal: new Vector3(), front: i < 2, grounded: false, skid: 0,
  }));
}

// One sample is a run number, velocity and four sets of (ground point,
// normal, slip). 64 bytes × 20 Hz = 75 KiB per minute, allocated a page
// at a time. Store millimetres from the chassis to retain the tyre
// paths even at the far end of the motorway. Never feed this to the solver.
const PAGE = 128, STRIDE = 32, UNIT = 32767, SPEED = 64;

/** Only the immediate replay has this information. A ghost downloaded from
 * the leaderboard has no tyre effects, just like the translucent ghost. */
export class TyreTrace {
  private readonly pages: Int16Array[] = [];
  private run = 1;

  write(index: number, origin: Vector3, car: TyreSource, cut: boolean) {
    const page = this.pages[Math.floor(index / PAGE)] ??= new Int16Array(STRIDE * PAGE);
    let n = (index % PAGE) * STRIDE;
    if (cut) this.run = this.run % 32767 + 1;
    page[n++] = this.run;
    page[n++] = Math.round(car.velocity.x * SPEED);
    page[n++] = Math.round(car.velocity.y * SPEED);
    page[n++] = Math.round(car.velocity.z * SPEED);
    for (let i = 0; i < 4; i++, n += 7) {
      const w = car.wheels[i];
      if (!w?.grounded) {
        page[n + 6] = -1;
        continue;
      }
      const p = w.contactPoint, normal = w.contactNormal;
      page[n] = Math.round((p.x - origin.x) * 1000);
      page[n + 1] = Math.round((p.y - origin.y) * 1000);
      page[n + 2] = Math.round((p.z - origin.z) * 1000);
      page[n + 3] = Math.round(normal.x * UNIT);
      page[n + 4] = Math.round(normal.y * UNIT);
      page[n + 5] = Math.round(normal.z * UNIT);
      page[n + 6] = Math.round(w.skid * UNIT);
    }
  }

  /** Interpolate at the same instant as the pose. Never draw through a
   * respawn, a gap in contact or the hold at the end of a recording. */
  read(i: number, j: number, t: number, origin: Vector3, out: TyrePose) {
    if (i === j) return;
    const a = this.pages[Math.floor(i / PAGE)], b = this.pages[Math.floor(j / PAGE)];
    const lo = (i % PAGE) * STRIDE, hi = (j % PAGE) * STRIDE;
    if (!a?.[lo] || b?.[hi] !== a[lo]) return;
    out.startsRun = out.run !== a[lo];
    out.run = a[lo];
    const value = (n: number) => a[lo + n] * (1 - t) + b[hi + n] * t;
    out.velocity.set(value(1), value(2), value(3)).multiplyScalar(1 / SPEED);
    for (let k = 0, n = 4; k < 4; k++, n += 7) {
      const w = out.wheels[k];
      w.grounded = a[lo + n + 6] >= 0 && b[hi + n + 6] >= 0;
      if (!w.grounded) continue;
      w.contactPoint.set(value(n), value(n + 1), value(n + 2)).multiplyScalar(0.001).add(origin);
      w.contactNormal.set(value(n + 3), value(n + 4), value(n + 5)).normalize();
      w.skid = value(n + 6) / UNIT;
    }
    return out;
  }
}
