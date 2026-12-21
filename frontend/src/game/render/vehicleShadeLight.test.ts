import { MathUtils, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { VEHICLE_SHADE, clearance } from './vehicleShade';

describe('a car in a local light', () => {
  it('rounds the two projected corners at Kirifuri while keeping the side in shadow', () => {
    // R34, road to fixture at s2609. Points and directions are local to the roof and the lower body.
    const roof = new Vector3(0.656, 0.272, 0.87), body = new Vector3(0.893, 0.408, 2.30);
    for (const [o, d, h] of [
      [new Vector3(2.01, -1.10, -0.47), new Vector3(-7.37, 7.43, -2.18), roof],
      [new Vector3(1.64, -0.43, -2.21), new Vector3(-7.00, 7.44, -0.78), body],
    ]) {
      expect(Math.abs(clearance(o, d, h))).toBeLessThan(0.01);
      expect(clearance(o, d, h, 0.3)).toBeGreaterThan(0.15);
      // The shadow follows the light to the other side of the car.
      o.x *= -1;
      expect(clearance(o, d, h, 0.3)).toBeGreaterThan(0.6);
      d.x *= -1;
      expect(clearance(o, d, h, 0.3)).toBeGreaterThan(0.15);
    }
    expect(clearance(new Vector3(1.75, -1.09, -0.18), new Vector3(-7.12, 7.42, -2.47), roof, 0.3)).toBeLessThan(0);
  });

  it('keeps the four tread contacts under street lamps and low headlights', () => {
    const h = new Vector3(0.893, 0.408, 2.30);
    for (const x of [-0.745, 0.745]) for (const z of [-1.30, 1.36]) for (const [lamp, face] of [
      [new Vector3(-5.35, 7.01, -3), VEHICLE_SHADE.face],
      [new Vector3(1.5, 0.30, -7), VEHICLE_SHADE.headFace],
      [new Vector3(-2, 0.22, 9), VEHICLE_SHADE.headFace],
    ] as const) {
      const o = new Vector3(x, -h.y, z), d = lamp.clone().sub(o);
      const soft = VEHICLE_SHADE.edge + face * o.length() / d.length();
      const through = (round: number) => MathUtils.smoothstep(clearance(o, d, h, round), -soft, soft);
      expect(through(0.3)).toBe(through(0));
      expect(clearance(o, d, h, 0.3)).toBeLessThan(0);
    }
  });

  it('keeps finite segments and axis-aligned rays, including a coincident light', () => {
    const h = new Vector3(0.9, 0.4, 2.3);
    expect(clearance(new Vector3(0, -1, 0), new Vector3(0, 0.4, 0), h, 0.3)).toBeGreaterThan(0);
    expect(clearance(new Vector3(0, -1, 0), new Vector3(0, 3, 0), h, 0.3)).toBeCloseTo(-0.4);
    expect(clearance(new Vector3(), new Vector3(), h, 0.3)).toBeCloseTo(-0.4);
    expect(clearance(new Vector3(0.89, -1, 2.29), new Vector3(0, 4, 0), h, 0.3)).toBeCloseTo(Math.hypot(0.29, 0.29) - 0.3);
  });
});
