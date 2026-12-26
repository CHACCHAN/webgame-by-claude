import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SKY_LEAST, drawIn, measureBox, skyShade } from './vehicleShade';

describe('continuous ground shade from the sky', () => {
  const h = new Vector3(0.89, 0.41, 2.30);
  it('meets the underside at half occlusion all around a rounded corner', () => {
    for (const r of [0.1, 0.3, 0.7]) for (let i = 0; i <= 24; i++) {
      const a = i * Math.PI / 48;
      for (const d of [-1e-7, 1e-7]) {
        const p = new Vector3(h.x - r + (r + d) * Math.cos(a), -h.y, h.z - r + (r + d) * Math.sin(a));
        expect(skyShade(p, h, r)).toBeCloseTo(0.5, 5);
      }
    }
  });

  it('blends the long and short walls across the diagonal and fades before culling', () => {
    for (const distance of [0.25, 0.6, 1.5, 2.9]) {
      const p = new Vector3(h.x + distance - 1e-6, -h.y, h.z + distance);
      const a = skyShade(p, h);
      p.x += 2e-6;
      expect(skyShade(p, h)).toBeCloseTo(a, 5);
    }
    expect(skyShade(new Vector3(h.x + 3.5 - 1e-5, -h.y, 0), h)).toBeLessThan(1e-7);
    expect(skyShade(new Vector3(0, -h.y - 1.5 + 1e-5, 0), h)).toBeLessThan(1e-7);
    expect(skyShade(new Vector3(0, -h.y, 0), h)).toBeCloseTo(1 - SKY_LEAST, 5);
    // (half a metre in under a sill that stands 15 cm over the road: next to nothing of the sky; under a motorcycle there is some)
    expect(skyShade(new Vector3(h.x - 0.5, -h.y - 0.15, 0), h)).toBeGreaterThan(0.95);
    expect(skyShade(new Vector3(0, -h.y - 0.15, 0), new Vector3(0.36, 0.5, 1))).toBeCloseTo(0.6, 5);
    expect(skyShade(new Vector3(h.x + 0.5, -h.y, 0), h, 0)).toBeGreaterThan(0.1);
  });

  it('leaves the ground beside a wall and under a high belly the light the vehicle sends back', () => {
    // (a train's side 3.4 m high: half of the sky is hidden at its foot, but no more than a third of the light is gone a metre off)
    const train = new Vector3(1.67, 1.7, 12);
    const beside = skyShade(new Vector3(train.x + 1, -train.y, 0), train);
    expect(beside).toBeGreaterThan(0.1);
    expect(beside).toBeLessThan(0.3);
    // (a fighter's belly a metre over the concrete)
    const jet = new Vector3(1.6, 1, 9);
    expect(skyShade(new Vector3(0, -jet.y - 0.95, 0), jet)).toBeLessThan(0.7);
  });

  it('ends a long nose where the body stands half its height', () => {
    // a side view: the back upright at z = -10, the roof 3.6 m high up to z = 0, from there a wedge down to its tip at z = 15
    const at: number[] = [];
    for (let z = -10; z <= 15; z += 0.05) for (const x of [-1.6, 1.6]) at.push(x, 0, z, x, 3.6 * Math.min(1, 1 - z / 15), z);
    const car = new Group(), side = new BufferGeometry();
    side.setAttribute('position', new Float32BufferAttribute(at, 3));
    car.add(new Mesh(side, new MeshBasicMaterial()));
    const box = drawIn(measureBox(car))!;
    expect(box.center.z + box.half.z).toBeGreaterThan(6.8);
    expect(box.center.z + box.half.z).toBeLessThan(7.6);
    expect(box.center.z - box.half.z).toBeCloseTo(-10, 0);
  });
});
