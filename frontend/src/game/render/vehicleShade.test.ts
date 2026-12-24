import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHADE_BODIES, SHADE_FADE, clearance, measureBox, measureCar, measuringCar, shadeBodies, shadeCount, shadeTyre, shadeWeight, skyShade, type ShadeBody } from './vehicleShade';
import { CAR_SPECS } from '../vehicle/carSpecs';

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
  it('keeps the depth of hits parallel to two faces including a stationary point', () => {
    const h = new THREE.Vector3(1, 0.5, 2);
    for (const dir of [new THREE.Vector3(), new THREE.Vector3(10, 0, 0), new THREE.Vector3(0, -8, 0), new THREE.Vector3(0, 0, 12)]) {
      const o = dir.clone().multiplyScalar(-0.5);
      expect(clearance(o, dir, h)).toBeCloseTo(-0.5, 6);
      o.x += 1.8;
      expect(clearance(o, dir, h)).toBeCloseTo(brute(o, dir, h), 4);
    }
  });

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
    // and the same a piece at a time
    const fine = new THREE.Group();
    fine.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 4.5, 60, 60, 60).translate(0, 0.4, 0)), new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.56, 2.2, 40, 40, 40).translate(0, 1.08, 0)));
    const steps = measuringCar(fine);
    let n = 0, s = steps.next();
    for (; !s.done; s = steps.next()) n++;
    expect(n).toBeGreaterThan(3);
    expect(s.value).toEqual(measureCar(fine));
  });

  it("measures a car once per model, whatever its ride height (the race's copies measure for the race's cars)", async () => {
    const { CarVisual } = await import('./CarVisual');
    // (the race's copy in `prepareRace` stands at ride height 0, the race's car at its sim's)
    const copy = new CarVisual(CAR_SPECS.s15, { headlights: false, shadows: false, rideHeight: 0 });
    const boxes = copy.shade;
    const raced = new CarVisual(CAR_SPECS.s15, { headlights: false, shadows: false, rideHeight: 0.42 });
    const fresh = measureCar(raced.root)!;
    expect(raced.shade.length).toBe(boxes.length);
    raced.shade.forEach((b, i) => {
      expect(b.center.y).toBeCloseTo(boxes[i].center.y - 0.42, 6);
      expect(b.center.z).toBeCloseTo(boxes[i].center.z, 6);
      expect(b.half.toArray()).toEqual(boxes[i].half.toArray());
      // the same as measured on the raced car itself
      expect(b.center.y).toBeCloseTo(fresh[i].center.y, 5);
      expect(b.half.y).toBeCloseTo(fresh[i].half.y, 5);
    });
  });

  it('follows four suspension pivots in the lower box only and clears reused slots', async () => {
    const { CarVisual } = await import('./CarVisual');
    const car = new CarVisual(CAR_SPECS.r34, { headlights: false, shadows: false, rideHeight: 0.48 });
    car.root.position.set(4534, 694, -2438);
    car.root.rotation.set(0.12, 1.25, -0.07);
    const eye = car.root.position.clone();
    shadeBodies(eye, [car]);
    const foot = (i: number) => shadeTyre(car.shadeSlot, i);
    const initial = car.rig.wheels.map((_, i) => foot(i));
    expect(initial).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      expect(Math.sign(initial[i].x)).toBe(i % 2 === 0 ? 1 : -1);
      expect(Math.sign(initial[i].z)).toBe(i < 2 ? 1 : -1);
      expect(initial[i].w).toBeGreaterThan(0.08);
      expect(shadeTyre(car.shadeSlot + 1, i).w).toBe(0);
    }
    car.rig.wheels[2].pivot.position.y += 0.16;
    car.root.rotation.set(-0.15, -1.2, 0.1);
    shadeBodies(eye, [car]);
    for (let i = 0; i < 4; i++) {
      expect(foot(i).x).toBeCloseTo(initial[i].x, 6);
      expect(foot(i).y - initial[i].y).toBeCloseTo(i === 2 ? 0.16 : 0, 6);
      expect(foot(i).z).toBeCloseTo(initial[i].z, 6);
    }
    const [box] = car.shade;
    shadeBodies(eye, [{ root: car.root, shade: [{ ...box, tyres: undefined }], shadeSlot: -1, shadeSlots: 0 }]);
    for (let i = 0; i < 4; i++) expect(shadeTyre(0, i).w).toBe(0);
    car.dispose();
  });

  it('brings a body newly listed in over a moment, and lists no ghost', async () => {
    const { CarVisual } = await import('./CarVisual');
    const car = new CarVisual(CAR_SPECS.r34, { headlights: false, shadows: false, rideHeight: 0.3 });
    const ghost = new CarVisual(CAR_SPECS.r34, { headlights: false, shadows: false, ghost: true, rideHeight: 0.3 });
    car.root.position.set(4, 0, 0);
    ghost.root.position.set(2, 0, 0);
    // (the procedural model: a body and a roof)
    expect(car.shade.length).toBe(2);
    expect(ghost.shade.length).toBe(0);
    const eye = new THREE.Vector3();
    const seen: number[] = [];
    for (let k = 0; k < 4; k++) {
      shadeBodies(eye, [ghost, car], 0.1);
      seen.push(shadeWeight(0));
    }
    expect(shadeCount()).toBe(2);
    expect(ghost.shadeSlot).toBe(-1);
    expect(seen.map((w) => +w.toFixed(2))).toEqual([0.1 / SHADE_FADE, 0.2 / SHADE_FADE, 0.3 / SHADE_FADE, 0.4 / SHADE_FADE].map((w) => +Math.min(1, w).toFixed(2)));
    // left out for a frame (hidden), it comes in again from nothing; without a frame time, at once
    car.root.visible = false;
    shadeBodies(eye, [car], 0.1);
    car.root.visible = true;
    shadeBodies(eye, [car], 0.1);
    expect(shadeWeight(0)).toBeCloseTo(0.1 / SHADE_FADE, 5);
    shadeBodies(eye, [car]);
    expect(shadeWeight(0)).toBe(1);
  });

  it('shades the cockroach by its body, from its eyes back, not by its legs and feelers', async () => {
    const { CarVisual } = await import('./CarVisual');
    const { ROACH_BODY } = await import('./RoachModel');
    const roach = new CarVisual(CAR_SPECS.roach, { headlights: false, shadows: false, rideHeight: 0.44 });
    const [box] = roach.shade;
    const eye = roach.rig.anchors.headlights[0];
    expect(roach.shade.length).toBe(1);
    expect(box.center.z).toBeCloseTo(eye.z - ROACH_BODY.length / 2, 5);
    expect(box.half.toArray().map((v) => +v.toFixed(3))).toEqual([ROACH_BODY.width / 2, CAR_SPECS.roach.size.height / 2, ROACH_BODY.length / 2]);
    // standing on the road: the belly a hand over it, under the root (the sim's body rides 0.44 m up)
    expect(box.center.y - box.half.y).toBeCloseTo(-0.44 + ROACH_BODY.belly, 5);
  });

  it('measures a skinned part where it stands now, not where the last frame drew it', () => {
    // a tank's running gear or the cockroach: a skinned mesh with its bones under the vehicle's root
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    const geometry = new THREE.BoxGeometry(3.4, 1, 7.4).translate(0, 0.5, 0);
    const n = geometry.getAttribute('position').count;
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
    const mesh = new THREE.SkinnedMesh(geometry);
    mesh.add(bone);
    root.add(mesh);
    root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([bone]));
    // drawn in the garage (the renderer renews the matrices), then put on the start grid 300 m away
    root.position.set(-120, 30, 250);
    root.rotation.y = 2.1;
    const box = measureBox(root)!;
    const r = (v: THREE.Vector3) => v.toArray().map((x) => +x.toFixed(2) + 0);
    expect(r(box.half)).toEqual([1.7, 0.5, 3.7]);
    expect(r(box.center)).toEqual([0, 0.5, 0]);
  });
});
