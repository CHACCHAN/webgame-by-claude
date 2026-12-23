import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { GhostRecorder, GhostPlayer, decodeGhost, encodeGhost } from './Ghost';
import { TyrePose } from './tyreTrace';

const origin = new Vector3(18355, 1750, -6141), q = new Quaternion();
const up = new Vector3(0.076, 0.997, -0.032).normalize();
const sample = (g: GhostRecorder, t: number, p: Vector3, car?: TyrePose) => g.sample(t, p, q, 0, false, false, undefined, car);
function carAt(p: Vector3, slip = 0.72) {
  const car = new TyrePose();
  car.velocity.set(-20.9, 0.13, 71.12);
  car.wheels.forEach((w, i) => {
    w.grounded = true;
    w.contactPoint.set((i % 2 ? -1 : 1) * 0.7122, -0.8344, i < 2 ? 1.294 : -1.294).add(p);
    w.contactNormal.copy(up);
    w.skid = slip;
  });
  return car;
}
const at = (player: GhostPlayer, time: number, out = new TyrePose()) =>
  player.pose(time, new Vector3(), new Quaternion(), undefined, out).tyres;

describe('immediate replay of tyre effects', () => {
  it('keeps the four contacts on a bank to within a millimetre across a page boundary', () => {
    const g = new GhostRecorder();
    const position = (n: number) => origin.clone().add(new Vector3(0, 0.02 * n, 2.3 * n));
    for (let i = 0; i < 130; i++) {
      const p = position(i);
      const car = carAt(p, i % 2);
      sample(g, i / 20 + 1e-6, p, car);
      car.wheels[1].contactPoint.set(0, 0, 0);
    }
    const reference = carAt(position(127.25));
    const out = new TyrePose();
    expect(at(new GhostPlayer(g.data()), 127.25 / 20, out)).toBe(out);
    expect(out.velocity.distanceTo(reference.velocity)).toBeLessThan(0.014);
    for (const [i, w] of out.wheels.entries()) {
      expect(w.front).toBe(i < 2);
      expect(w.grounded).toBe(true);
      expect(w.skid).toBeCloseTo(0.75, 4);
      expect(w.contactPoint.distanceTo(reference.wheels[i].contactPoint)).toBeLessThan(0.001);
      expect(w.contactNormal.distanceTo(up)).toBeLessThan(3e-5);
    }
  });

  it('breaks between contacts even after a short reset, and emits nothing during the final hold', () => {
    const g = new GhostRecorder(), car = carAt(origin);
    sample(g, 0, origin, car);
    g.breakTrail();
    sample(g, 0.01, origin, car);
    sample(g, 0.05, origin, car);
    car.wheels[3].grounded = false;
    sample(g, 0.1, origin, car);
    car.wheels[3].grounded = true;
    sample(g, 0.151, origin, car);
    sample(g, 0.201, origin, car);
    const p = new GhostPlayer(g.data()), out = new TyrePose();
    expect(at(p, 0.025)).toBeUndefined();
    expect(at(p, 0.16, out)?.wheels[3].grounded).toBe(true);
    for (const t of [0.065, 0.12]) {
      const w = at(p, t, out)!.wheels;
      expect(w.map(x => x.grounded)).toEqual([true, true, true, false]);
    }
    expect(at(p, 0.2)).toBeUndefined();
    expect(at(p, 1.2)).toBeUndefined();
  });

  it('keeps the local trace across recorder reuse without adding a byte to a server ghost', async () => {
    const g = new GhostRecorder();
    const car = carAt(origin);
    sample(g, 0, origin, car);
    sample(g, 0.051, origin, car);
    const recording = g.data();
    g.reset();
    sample(g, 0, origin);
    sample(g, 0.051, origin);
    const fresh = g.data();
    expect(fresh.tyres).toBeUndefined();
    expect(at(new GhostPlayer(recording), 0.02)?.wheels[0].skid).toBeCloseTo(0.72, 4);
    const encoded = await encodeGhost(recording);
    expect(encoded).toEqual(await encodeGhost(fresh));
    expect(at(new GhostPlayer(await decodeGhost(encoded)), 0.02)).toBeUndefined();
  });

  it('drops a line even if a slow replay skipped right over the respawn sample', () => {
    const g = new GhostRecorder(), car = carAt(origin);
    for (let i = 0; i <= 6; i++) {
      if (i === 3) g.breakTrail();
      sample(g, i / 20 + 1e-6, origin, car);
    }
    const p = new GhostPlayer(g.data()), out = new TyrePose();
    expect(at(p, 0, out)?.startsRun).toBe(true);
    expect(at(p, 0.097, out)?.startsRun).toBe(false);
    expect(at(p, 0.186, out)?.startsRun).toBe(true);
    expect(at(p, 0.201, out)?.startsRun).toBe(false);
  });
});
