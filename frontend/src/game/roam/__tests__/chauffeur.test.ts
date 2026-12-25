import { describe, expect, it } from 'vitest';
import type { VehicleInput } from '../../vehicle/VehicleSim';
import { chauffeur } from '../chauffeur';
import type { RouteLine } from '../route';

describe('the chauffeur', () => {
  /** straight on to +z, a level crossing from 150 to 161 m that is shut until `open` s */
  const drive = (open: number, seconds: number) => {
    const line = { length: 400, sample: (s: number) => ({ x: 0, z: s, heading: 0 }) } as unknown as RouteLine, input = { steer: 0, throttle: 0, brake: 0, handbrake: false } as VehicleInput, out = { most: 0, stood: 0, z: 0, inside: 0 };
    let z = 0, v = 0;
    for (let t = 0; t < seconds; t += 1 / 60) {
      const shut = (_: number, at: number) => t < open && at > 150 && at < 161;
      chauffeur(line, [], z, { x: 1.2, z, heading: 0, speed: v }, input, shut);
      v = Math.max(0, v + (input.throttle * 5 - input.brake * 9 - (input.handbrake ? 6 : 0) - 0.15) / 60);
      z += v / 60;
      if (t < open) out.most = Math.max(out.most, z);
      if (v < 0.05 && t > 1) out.stood += 1 / 60;
      if (shut(0, z)) out.inside += 1 / 60;
    }
    out.z = z;
    return out;
  };
  it('halts before a level crossing that is shut, and goes on when it opens', () => {
    const d = drive(40, 60);
    expect(d.most).toBeGreaterThan(139), expect(d.most).toBeLessThan(147.5);
    expect(d.stood).toBeGreaterThan(15);
    expect(d.inside).toBe(0);
    expect(d.z).toBeGreaterThan(200);
  });
  it('goes on over it when it shuts behind him', () => {
    expect(drive(0, 30).stood).toBe(0);
  });
});
