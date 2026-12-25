import { describe, expect, it, vi } from 'vitest';
import { Triangle, Vector3 } from 'three';
import { TyrePose } from '../race/tyreTrace';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import { SkidMarks, TireSmoke } from './TireEffects';
import { tyreTrails } from './tyreTrails';

vi.mock('../render/textures', () => ({ makeSmokeTexture: () => null }));

const up = new Vector3(0, 1, 0);
const at = (x: number, z: number) => new Vector3(x, 0, z);

describe('marks on the road', () => {
  it('keeps both triangles facing out of the pavement in a turn, a reversal and a sideways slide', () => {
    const s = new SkidMarks(1), g = s.mesh.geometry;
    const normal = new Vector3(0.06, 1, -0.12).normalize();
    for (const [x, z] of [[0, 0], [0, 1], [0.2, 2], [0.2, 1], [1.2, 1], [2.3, 1]]) {
      s.add(0, at(x, z).setY(-0.06 * x + 0.12 * z), normal, 0.75, 0.123, false);
    }
    expect(g.drawRange.count).toBe(5 * 6);
    const face = new Triangle(), outward = new Vector3();
    for (let i = 0; i < g.drawRange.count; i += 3) {
      const k = g.drawRange.start + i, ix = g.index!;
      face.setFromAttributeAndIndices(g.getAttribute('position'), ix.getX(k), ix.getX(k + 1), ix.getX(k + 2));
      expect(face.getNormal(outward).dot(normal)).toBeGreaterThan(0.999);
      if (i % 6 === 0) expect(face.a.distanceTo(face.c)).toBeCloseTo(0.246, 5);
    }
  });

  it('uses separate strips for the two racers, with no diagonal across a reset or an airborne wheel', () => {
    const s = new SkidMarks(8), g = s.mesh.geometry;
    const add = (wheel: number, z: number) => s.add(wheel, at(wheel, z), up, 0.8, 0.11, false);
    for (const w of [0, 4]) add(w, 0);
    for (const w of [0, 4]) add(w, 1);
    s.break(4);
    add(4, 2);
    add(0, -100);
    expect(g.drawRange.count).toBe(12);
    add(4, 3);
    expect(g.drawRange.count).toBe(18);
    s.update(30);
    expect(g.drawRange.count).toBe(18);
    s.clear();
    const { start, count } = g.drawRange;
    for (let i = start; i < start + count; i++) expect(g.attributes.trace.getW(g.index!.getX(i))).toBe(0);
  });

  it('retires only the refilled part of a wet wake even when it wraps across the ring', () => {
    const s = new SkidMarks(1), g = s.mesh.geometry;
    const n = g.getAttribute('position').count / 4;
    const add = (z: number) => s.add(0, at(0, z), up, 0.3, 0.1, true);
    for (let i = 0; i <= n - 2; i++) add(i);
    s.update(2);
    for (let i = n - 1; i <= n + 2; i++) add(i);
    expect(g.drawRange.count).toBe(n * 6);
    s.update(0.7);
    expect(g.drawRange.count).toBe(4 * 6);
    expect(g.drawRange.start).toBe((n - 2) * 6);
    const { start, count } = g.drawRange;
    expect(g.attributes.position.getZ(g.index!.getX(start))).toBe(n - 2);
    expect(g.attributes.position.getZ(g.index!.getX(start + count - 1))).toBe(n + 2);
    s.update(2);
    // The last print, refilled like the others: never an empty draw call.
    expect(g.drawRange.count).toBe(6);
    expect(g.attributes.position.getZ(g.index!.getX(g.drawRange.start + 5))).toBe(n + 2);
    s.add(0, at(0, n + 3), up, 0.3, 0.1, true);
    expect(g.drawRange.count).toBe(6);
    expect(g.attributes.position.getZ(g.index!.getX(g.drawRange.start + 5))).toBe(n + 3);
  });
});

describe('the contact patches seen behind a vehicle', () => {
  function stroke(id: CarId, wet: number, speed: number, skid: number) {
    const marks = new SkidMarks(8);
    const smoke = { density: 1, trail: vi.fn(), break: vi.fn() } as unknown as TireSmoke;
    const car = new TyrePose(), spec = CAR_SPECS[id];
    car.velocity.z = speed;
    for (const z of [0, 1]) {
      car.wheels.forEach((w, i) => {
        w.contactPoint.set((i % 2 ? -1 : 1) * spec.track / 2, 0, (w.front ? 1 : -1) * spec.wheelbase / 2 + z);
        w.contactNormal.copy(up);
        w.grounded = true;
        w.skid = skid;
      });
      tyreTrails(car, { spec, shade: [] }, wet, 1 / 60, smoke, marks, 0);
    }
    const { geometry: g } = marks.mesh;
    const pos = g.getAttribute('position'), strength = g.getAttribute('trace');
    const x = [];
    for (let k = 0; k < g.drawRange.count; k += 6) {
      const i = g.index!.getX(k);
      if (strength.getW(i)) x.push((pos.getX(i) + pos.getX(i + 1)) / 2);
    }
    return { x, trail: vi.mocked(smoke.trail) };
  }
  it('distinguishes sliding rubber from water carried by a rolling rear wheel', () => {
    expect(stroke('r34', 0, 30, 0).x).toHaveLength(0);
    expect(stroke('r34', 1, 3, 0).x).toHaveLength(0);
    expect(stroke('r34', 1, 30, 0).x).toHaveLength(2);
    for (const [, , , rate] of stroke('r34', 1, 30, 0).trail.mock.calls) expect(rate).toBeCloseTo(84);
    expect(stroke('r34', 0, 30, 0.9).x).toHaveLength(4);
    const { trail } = stroke('r34', 0, 30, 0.92);
    for (const [, , , rate, intensity] of trail.mock.calls) {
      expect(30 / rate).toBeLessThan(0.28);
      expect(rate * intensity).toBeCloseTo(38 * 0.92 ** 2, 6);
    }
  });
  it('uses a single contact for a bike, one or two nose wheels for jets and no tyre print from a train', () => {
    expect(stroke('ninjah2', 1, 28, 0).x).toEqual([0]);
    expect(stroke('ninjah2', 0, 28, 1).x).toEqual([0, 0]);
    expect(stroke('f15c', 0, 28, 1).x).toHaveLength(3);
    expect(stroke('su47', 0, 28, 1).x).toHaveLength(4);
    expect(stroke('e231', 1, 28, 1).x).toHaveLength(0);
    expect(stroke('l0', 1, 70, 1).trail).not.toHaveBeenCalled();
  });
});
