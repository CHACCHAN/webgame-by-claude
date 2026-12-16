import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHADE_BODIES, clearance, measureBox, measureCar, shadeBodies, shadeCount, skyShade, type ShadeBody } from './vehicleShade';

/** the least over the segment of the box's distance as it grows (each side pushed out alike), by brute force */
function brute(o: THREE.Vector3, d: THREE.Vector3, h: THREE.Vector3) {
  let best = Infinity;
  for (let k = 0; k <= 20000; k++) {
    const t = k / 20000;
    const m = Math.max(Math.abs(o.x + t * d.x) - h.x, Math.abs(o.y + t * d.y) - h.y, Math.abs(o.z + t * d.z) - h.z);
    best = Math.min(best, m);
  }
  return best;
}

describe('vehicle shade', () => {
  it('works out how far a segment stays from a box as a brute force does', () => {
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let n = 0; n < 400; n++) {
      const h = new THREE.Vector3(0.9 + r() * 0.3, 0.65 + r() * 0.2, 2.25 + r() * 0.5);
      const o = new THREE.Vector3(r() * 8, r() * 3, r() * 8);
      const d = new THREE.Vector3(r() * 30, r() * 12, r() * 30);
      if (n % 5 === 0) d.x = 0;
      if (n % 7 === 0) (d.x = 0), (d.z = 0);
      expect(clearance(o, d, h)).toBeCloseTo(brute(o, d, h), 2);
    }
  });

  it('puts the road under a car in the shadow of a lamp overhead, not the road beside it', () => {
    const h = new THREE.Vector3(0.9, 0.65, 2.25);
    // the car's box stands on the road (its middle 0.65 m up); a lamp 8 m up straight over its roof
    const under = new THREE.Vector3(0.3, -0.65, 1), beside = new THREE.Vector3(1.6, -0.65, 1), lamp = new THREE.Vector3(0, 7.35, 0);
    expect(clearance(under, lamp.clone().sub(under), h)).toBeLessThan(-0.3);
    expect(clearance(beside, lamp.clone().sub(beside), h)).toBeGreaterThan(0.3);
    // a lamp low to the side throws the shadow away from it: 2 m beyond the car on the far side is in it
    const side = new THREE.Vector3(-12, 5.35, 0), far = new THREE.Vector3(2.9, -0.65, 0);
    expect(clearance(far, side.clone().sub(far), h)).toBeLessThan(0);
  });

  it('takes the sky over a car most under it, half at its side, little a car length away', () => {
    const h = new THREE.Vector3(0.9, 0.65, 2.25);
    const at = (x: number, z: number) => skyShade(new THREE.Vector3(x, -0.65, z), h);
    expect(at(0, 0)).toBeGreaterThan(0.9);
    expect(at(0.9, 0)).toBeCloseTo(0.5, 1);
    expect(at(0.9 + 0.5, 0)).toBeLessThan(0.4);
    expect(at(0.9 + 4.5, 0)).toBeLessThan(0.05);
    // the ends take less than the long sides at the same distance, the corners less again
    expect(at(0, 2.25 + 0.5)).toBeLessThan(at(0.9 + 0.5, 0));
    expect(at(0.9 + 0.5, 2.25 + 0.5)).toBeLessThan(at(0, 2.25 + 0.5));
    // nothing over the roof
    expect(skyShade(new THREE.Vector3(0, 0.7, 0), h)).toBe(0);
    for (let x = -4; x <= 4; x += 0.05) {
      const v = at(x, 0.3);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('measures a vehicle in its own frame and lists the nearest, each with its slots', () => {
    const root = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 4.5).translate(0, 0.65, 0));
    root.add(mesh);
    root.position.set(10, 0, 0);
    const box = measureBox(root)!;
    expect(box.half.toArray().map((v) => +v.toFixed(3))).toEqual([0.9, 0.65, 2.25]);
    expect(box.center.y).toBeCloseTo(0.65, 3);
    const body = (x: number, n = 1): ShadeBody => {
      const r = new THREE.Group();
      r.position.set(x, 0, 0);
      return { root: r, shade: Array.from({ length: n }, () => ({ node: r, center: new THREE.Vector3(), half: new THREE.Vector3(1, 1, 2) })), shadeSlot: -1, shadeSlots: 0 };
    };
    const bodies = [body(50, 3), body(5), body(20, 3), ...Array.from({ length: 10 }, (_, k) => body(30 + k)), body(400)];
    shadeBodies(new THREE.Vector3(), bodies);
    expect(bodies[1].shadeSlot).toBe(0);
    expect(bodies[2].shadeSlot).toBe(1);
    expect(bodies[2].shadeSlots).toBe(3);
    // full at 1 + 3 + 6 + … : the train at 50 m does not fit, nor what lies beyond the far edge
    expect(shadeCount()).toBeLessThanOrEqual(SHADE_BODIES);
    expect(bodies[0].shadeSlot).toBe(-1);
    expect(bodies[bodies.length - 1].shadeSlot).toBe(-1);
  });

  it('measures a car as its body and its roof, without the wing, the mirrors or the beam cones', () => {
    const root = new THREE.Group();
    // (finely divided along the car, as a model is)
    const add = (w: number, h: number, l: number, x: number, y: number, z: number, material?: THREE.Material) =>
      root.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, l, 2, 2, Math.ceil(l / 0.03)).translate(x, y, z), material));
    // body 1.8 × 0.8 × 4.5 on the road, cabin 1.4 wide and 2.2 long up to 1.36, a rear wing at 1.15 (as high as the
    // roof's line), mirrors at 0.95
    add(1.8, 0.8, 4.5, 0, 0.4, 0);
    add(1.4, 0.56, 2.2, 0, 1.08, -0.2);
    add(1.7, 0.1, 0.3, 0, 1.15, -2.1);
    add(2.1, 0.12, 0.1, 0, 0.95, 0.8);
    // a beam cone (glow drawn over the picture) 22 m ahead
    add(6.4, 6.4, 22, 0, 0.6, 13, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    root.position.set(3, 1, -2);
    root.rotation.y = 0.7;
    const [low, top] = measureCar(root)!;
    const r = (v: THREE.Vector3) => v.toArray().map((x) => +x.toFixed(2));
    // belt at 0.6 × 1.36 = 0.816: the body below it, the cabin's lower part counted in its footprint
    expect(r(low.half)).toEqual([0.9, 0.41, 2.25]);
    expect(low.center.y).toBeCloseTo(0.408, 2);
    // the roof: 1.4 × 2.2, from the belt to the top, not as long as the wing makes the car
    expect(r(top.half)).toEqual([0.7, 0.27, 1.1]);
    expect(top.center.z).toBeCloseTo(-0.2, 2);
    // one box round it all leaves the cone out too
    expect(r(measureBox(root)!.half)).toEqual([1.05, 0.68, 2.25]);
    // a coarse model (a box's corners only): its roof cannot be told from its wing, all of it is taken
    const coarse = new THREE.Group();
    coarse.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 4.5).translate(0, 0.4, 0)), new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.56, 2.2).translate(0, 1.08, 0)));
    expect(r(measureCar(coarse)![1].half)).toEqual([0.7, 0.27, 1.1]);
  });
});
