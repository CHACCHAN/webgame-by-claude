import { Vector3 } from 'three';
import type { TyreSource } from '../race/tyreTrace';
import type { CarVisual } from '../render/CarVisual';
import { smoothstep } from '../util/math';
import { kindOf } from '../vehicle/kinds';
import type { SkidMarks, TireSmoke } from './TireEffects';

/** At 45 m/s each rear tyre leaves a thin puff about every 36 cm. Cap the rate for the runway, so four
 * tyres at top speed plus braking spray can coexist in the shared 700-slot pool. */
const SPRAY = { rate: 126, maxRate: 144, intensity: 0.061 };
const mid = { contactPoint: new Vector3(), contactNormal: new Vector3() };

/** The same contact information drives the live view and the immediate replay. */
export function tyreTrails(car: TyreSource, visual: Pick<CarVisual, 'shade' | 'spec'>, wet: number, dt: number,
                           smoke: TireSmoke, marks: SkidMarks, first: number) {
  const { velocity, wheels } = car;
  const { spec } = visual;
  const speed = velocity.length();
  const kind = kindOf(spec);
  const rubber = kind === 'car' || kind === 'bike' || kind === 'jet' || spec.tank?.running === 'wheels';
  const raised = spec.train?.maglev && speed * 3.6 > spec.train.maglev.lift;
  const spray = wet > 0 && !raised && speed > 9;
  const twinNose = spec.jet && spec.id === 'su47';
  for (let i = 0; i < wheels.length; i++) {
    const id = first + i;
    const a = wheels[i];
    let contact: typeof mid = a, slip = a.skid, grounded = a.grounded;
    // A bike balances on a pair of virtual contact points at each axle.
    // The aircraft's single nose wheel is also simulated by two rays.
    if (spec.bike || (spec.jet && a.front && !twinNose)) {
      const b = wheels[++i];
      grounded = a.grounded || b.grounded;
      slip = Math.max(a.grounded ? slip : 0, b.grounded ? b.skid : 0);
      if (a.grounded && b.grounded) {
        mid.contactPoint.lerpVectors(a.contactPoint, b.contactPoint, 0.5);
        mid.contactNormal.addVectors(a.contactNormal, b.contactNormal).normalize();
        contact = mid;
      } else if (b.grounded) contact = b;
    }
    if (!grounded || raised) {
      smoke.break(id);
      marks.break(id);
      continue;
    }
    const spraying = spray && !a.front;
    if (spraying || slip >= 0.25) {
      // A cloud of the same total opacity, sampled along the tyre's
      // path. At 30 m/s a fixed 38 Hz left 80 cm between puffs.
      const rolling = spraying ? Math.min(SPRAY.maxRate, wet * (speed / 45) * SPRAY.rate) : 0;
      const sliding = slip >= 0.25 ? slip * 38 * smoke.density : 0;
      const rate = sliding > 0 ? Math.max(rolling, sliding, Math.min(speed * 4.4, 126)) : rolling;
      const density = rolling * SPRAY.intensity + sliding * slip * (1 - 0.73 * wet);
      if (rate && density) smoke.trail(id, contact, velocity, rate, density / rate, wet > 0.5, dt);
    } else smoke.break(id);
    if (!rubber || (!spraying && slip < 0.25)) {
      marks.break(id);
      continue;
    }
    // Only rubber leaves a tyre print. On a wet road the visible contrast
    // is mostly the displaced water. Emit once at the rear, so fronts and
    // rears on the same path do not double the effect.
    let width: number;
    if (spec.bike) width = a.front ? 0.052 : 0.078;
    else if (twinNose) width = a.front ? 0.12 : 0.17; // su47_parts.py
    else if (spec.jet) width = a.front ? 0.079 : 0.12;
    else if (spec.tank) width = 0.18;
    else width = visual.shade[0]?.tyres?.[i]?.halfWidth ?? 0.11;
    const skid = smoothstep(0.19, 0.84, slip);
    const pressure = wet > 0 ? (spraying ? 0.43 * smoothstep(9, 26, speed) : 0) + skid * 0.27 : skid * 0.83;
    marks.add(id, contact.contactPoint, contact.contactNormal, pressure, width, wet > 0);
  }
}
