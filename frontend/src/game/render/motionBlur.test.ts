import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MOTION, motionAt, motionBox, motionCut, motionFrame, motionScene, motionState, sampleWeight, type MotionBody } from './motionBlur';

const W = 1600, H = 900, DT = 1 / 60;

function camera() {
  const c = new THREE.PerspectiveCamera(60, W / H, 0.1, 2000);
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
}
/** half the view's width and height at 1 m (as `screenView` has it) */
const halfOf = (c: THREE.PerspectiveCamera) => new THREE.Vector2(1 / c.projectionMatrix.elements[0], 1 / c.projectionMatrix.elements[5]);
const mid = new THREE.Vector2(0.5, 0.5);

/** one game frame and one drawn frame */
function frame(c: THREE.Camera, bodies: readonly MotionBody[] = [], active = true, dt = DT) {
  motionScene(active, bodies, dt);
  return motionFrame(c, W, H);
}

describe('motion blur: the motion from the frame before', () => {
  it('resets temporal history once per cut even when motion blur is unavailable', () => {
    const c = camera();
    let resets = 0;
    const history = { resetHistory() { resets++; } };
    const draw = (active: boolean) => {
      motionScene(active, [], DT);
      motionFrame(c, W, H, active, history);
    };
    motionCut();
    motionCut();
    draw(false);
    draw(false);
    draw(true);
    expect(resets).toBe(1);
    c.position.x += 30;
    draw(true);
    draw(true);
    expect(resets).toBe(2);
    motionCut();
    draw(true);
    draw(true);
    expect(resets).toBe(3);
  });

  it('is nothing where nothing moved, and nothing in the frame after a cut', () => {
    const c = camera();
    motionCut();
    expect(frame(c)).toBe(true);
    expect(motionAt(mid, 20, halfOf(c)).v.length()).toBe(0);
    expect(frame(c)).toBe(true);
    expect(motionAt(new THREE.Vector2(0.2, 0.7), 35, halfOf(c)).v.length()).toBeLessThan(1e-6);
    c.position.x += 3;
    motionCut();
    frame(c);
    expect(motionAt(mid, 20, halfOf(c)).v.length()).toBe(0);
  });

  it('is the shutter’s share of the camera’s motion, in pixels, against the way it moved', () => {
    const c = camera();
    motionCut();
    frame(c);
    c.position.x += 0.5;
    frame(c);
    const half = halfOf(c);
    const { v, id } = motionAt(mid, 20, half);
    // the point was 0.5 m right of the middle a frame ago: (0.5 / (20 · half.x)) / 2 of the width, × exposure / (2 · dt)
    const px = (0.5 / (20 * half.x)) * 0.5 * W * (MOTION.exposure / (2 * DT));
    expect(id).toBe(-1);
    expect(v.x).toBeCloseTo(-px, 3);
    expect(Math.abs(v.y)).toBeLessThan(1e-6);
    // twice as far, half as much
    expect(motionAt(mid, 40, half).v.x).toBeCloseTo(-px / 2, 3);
  });

  it('is the same at any frame rate (a shutter, not a frame’s motion)', () => {
    const c = camera();
    motionCut();
    frame(c);
    c.position.x += 0.5;
    frame(c, [], true, DT);
    const at60 = motionAt(mid, 30, halfOf(c)).v.x;
    motionCut();
    frame(c);
    c.position.x += 1;
    frame(c, [], true, 2 * DT);
    expect(motionAt(mid, 30, halfOf(c)).v.x).toBeCloseTo(at60, 3);
  });

  it('never streaks longer than the cap', () => {
    const c = camera();
    motionCut();
    frame(c);
    c.position.x += 20;
    frame(c);
    const { v } = motionAt(mid, 5, halfOf(c));
    expect(v.length()).toBeCloseTo(MOTION.cap * H, 3);
  });

  it('turns only: the far plane moves by the turn alone', () => {
    const c = camera();
    motionCut();
    frame(c);
    c.rotation.y += 0.01;
    frame(c);
    const half = halfOf(c);
    const near = motionAt(mid, 10, half).v.x, far = motionAt(mid, 1500, half).v.x;
    expect(Math.abs(near)).toBeGreaterThan(1);
    expect(far).toBeCloseTo(near, 2);
  });

  it('keeps a vehicle the camera travels with still, and the world behind it streaking', () => {
    const c = camera();
    const root = new THREE.Object3D();
    root.position.set(0, 0, -10);
    const body: MotionBody = { root, motion: [motionBox(root, new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0.7, 2.2))] };
    motionCut();
    frame(c, [body]);
    for (let i = 0; i < 2; i++) {
      c.position.x += 0.5;
      root.position.x += 0.5;
      root.updateMatrixWorld();
      frame(c, [body]);
    }
    expect(motionState().boxes).toBe(1);
    const half = halfOf(c);
    const car = motionAt(mid, 10, half);
    expect(car.id).toBe(0);
    expect(car.v.length()).toBeLessThan(1e-4);
    const road = motionAt(mid, 40, half);
    expect(road.id).toBe(-1);
    expect(road.v.x).toBeLessThan(-1);
  });

  it('blurs a vehicle the camera does not follow by its own motion', () => {
    const c = camera();
    const root = new THREE.Object3D();
    root.position.set(0, 0, -10);
    const body: MotionBody = { root, motion: [motionBox(root, new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0.7, 2.2))] };
    motionCut();
    frame(c, [body]);
    root.position.x += 0.5;
    root.updateMatrixWorld();
    frame(c, [body]);
    const half = halfOf(c);
    const car = motionAt(new THREE.Vector2(0.5 + 0.25 / (10 * half.x) * 0.5, 0.5), 10, half);
    expect(car.id).toBe(0);
    expect(car.v.x).toBeGreaterThan(5);
    // the world round it stands still
    expect(motionAt(mid, 40, half).v.length()).toBeLessThan(1e-6);
  });

  it('is off outside the title and the replay, with no shutter, and holds a frame for a probe', () => {
    const c = camera();
    expect(frame(c, [], false)).toBe(false);
    expect(motionState().on).toBe(false);
    const exposure = MOTION.exposure;
    try {
      MOTION.exposure = 0;
      expect(frame(c)).toBe(false);
      MOTION.exposure = exposure;
      motionCut();
      frame(c);
      c.position.x += 0.5;
      frame(c);
      const half = halfOf(c);
      const was = motionAt(mid, 20, half).v.x;
      MOTION.hold = true;
      MOTION.exposure = exposure * 2;
      c.position.x += 5;
      expect(frame(c)).toBe(true);
      expect(motionState().held).toBe(true);
      expect(motionAt(mid, 20, half).v.x).toBeCloseTo(was * 2, 3);
      MOTION.exposure = 0;
      expect(frame(c)).toBe(false);
    } finally {
      MOTION.exposure = exposure;
      MOTION.hold = false;
    }
    // let go, the frame after is a cut
    frame(c);
    expect(motionAt(mid, 20, halfOf(c)).v.length()).toBe(0);
  });
});

describe('motion blur: the gather’s weights', () => {
  const at = { dist: 4, dX: 20, dY: 20, lenX: 10, lenY: 10, idX: -1, idY: -1 };
  it('takes a sample only as far as its own streak reaches', () => {
    expect(sampleWeight({ ...at, lenX: 0.5, dY: 10, lenY: 3 })).toBe(0);
    expect(sampleWeight({ ...at, lenX: 0.5, dY: 10, lenY: 8 })).toBeGreaterThan(0);
  });
  it('lets what is behind a moving thing show through its streak', () => {
    // the pixel is the far road, a nearer moving thing's sample: no weight unless that streak reaches here
    expect(sampleWeight({ ...at, dX: 40, dY: 10, lenX: 0.5, lenY: 2 })).toBe(0);
    // the pixel is a moving thing, the sample is behind it: it counts by the pixel's own streak
    expect(sampleWeight({ ...at, dX: 10, dY: 40, lenX: 8, lenY: 0.5 })).toBeGreaterThan(0);
  });
  it('never takes a vehicle as the background of the world', () => {
    expect(sampleWeight({ ...at, dX: 10, dY: 10.5, lenX: 8, lenY: 0.5, idX: -1, idY: 0 })).toBe(0);
    expect(sampleWeight({ ...at, dX: 10, dY: 10.5, lenX: 8, lenY: 0.5, idX: 0, idY: -1 })).toBeGreaterThan(0);
  });
  it('lays the world over a vehicle only where it is clearly in front (not the road round the car)', () => {
    // the car's bumper 10 m away, the road just under it 0.3 m nearer, streaking over it
    expect(sampleWeight({ ...at, dX: 10, dY: 9.7, lenX: 0.5, lenY: 20, idX: 0, idY: -1 })).toBe(0);
    // a post 3 m in front of the car does pass over it
    expect(sampleWeight({ ...at, dX: 10, dY: 7, lenX: 0.5, lenY: 20, idX: 0, idY: -1 })).toBeGreaterThan(0);
    // between two parts of the world, near in depth is enough
    expect(sampleWeight({ ...at, dX: 10, dY: 9.7, lenX: 0.5, lenY: 20, idX: -1, idY: -1 })).toBeGreaterThan(0);
  });
  it('blends one surface with itself, but not two objects only because they are near in depth', () => {
    const same = sampleWeight({ ...at, dX: 10, dY: 10.2, idX: 1, idY: 1 });
    const other = sampleWeight({ ...at, dX: 10, dY: 10.2, idX: 1, idY: 2 });
    expect(same).toBeGreaterThan(other);
  });
});

describe('motion blur: a vehicle’s box', () => {
  it('is a margin larger, and stands off the road under the wheels', () => {
    const b = motionBox(new THREE.Object3D(), new THREE.Vector3(0, 0.65, 0.1), new THREE.Vector3(0.9, 0.65, 2.2));
    expect(b.half.x).toBeCloseTo(1.0);
    expect(b.half.z).toBeCloseTo(2.3);
    expect(b.center.y - b.half.y).toBeCloseTo(0.12);
    expect(b.center.y + b.half.y).toBeCloseTo(1.4);
  });
});
