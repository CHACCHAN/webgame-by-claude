import type { VehicleInput } from '../vehicle/VehicleSim';
import type { RouteLine } from './route';
import { wrap } from './StreetNet';
import type { Turn } from './turns';

/**
 * Drives along a route by itself: for tests and pictures (`?autodrive=1`), as the courses' AI driver does there. It
 * keeps to the left half of the road, slows down for the corners, halts before a level crossing that is shut (`barred`: a
 * place nobody may go onto now) and hits what stands in the way like anybody else.
 */
const CRUISE = 21, BRAKING = 4.2;
/** m from the vehicle's middle to the gate when it has halted */
const HALT = 6.5;
const CORNER: Record<Turn['kind'], number> = { slight: 10, turn: 6, sharp: 4.2, back: 3.5 };

export function chauffeur(line: RouteLine, turns: readonly Turn[], s: number, car: { x: number; z: number; heading: number; speed: number }, out: VehicleInput, barred?: (x: number, z: number) => boolean) {
  const left = Math.min(1.7, Math.max(0, (line.length - s) / 40)), look = Math.max(6, Math.min(20, 4 + car.speed * 0.75)), p = line.sample(s + look);
  const x = p.x + Math.cos(p.heading) * left, z = p.z - Math.sin(p.heading) * left;
  const err = wrap(Math.atan2(x - car.x, z - car.z) - car.heading);
  let v = CRUISE;
  for (const t of turns) {
    const d = t.s - s - 9;
    if (d < -14 || d > 160) continue;
    v = Math.min(v, Math.sqrt(CORNER[t.kind] ** 2 + 2 * BRAKING * Math.max(0, d)));
  }
  if (Math.abs(err) > 0.5) v = Math.min(v, 6);
  // (whoever is on the rails already goes on)
  if (barred && !barred(car.x, car.z)) for (let d = 2; d < 72; d += 2) {
    const q = line.sample(s + d);
    if (!barred(q.x, q.z)) continue;
    v = Math.min(v, Math.sqrt(2 * BRAKING * Math.max(0, d - HALT)));
    break;
  }
  out.steer = Math.max(-1, Math.min(1, -err * 1.9));
  const over = car.speed - v;
  out.throttle = over < 0 ? Math.min(1, 0.25 - over * 0.35) : 0;
  out.brake = over > 1 ? Math.min(1, over * 0.22) : 0;
  out.handbrake = v < 0.5 && car.speed < 1.5;
}
