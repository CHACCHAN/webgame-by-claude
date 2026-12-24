import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { qualityProfile, type QualityLevel } from '../../store/settings';
import { FOCUS, blurRadius, depthRange, focusFrame, focusScene, focusState } from './depthOfField';
import type { MotionBody } from './motionBlur';

const W = 1920, H = 1080;

function camera(fov: number) {
  const c = new THREE.PerspectiveCamera(fov, W / H, 0.1, 5000);
  c.position.set(3, 2, -5);
  c.lookAt(3, 2, 100);
  c.updateMatrixWorld();
  return c;
}
/** a vehicle whose box reaches from `near` to `far` metres before `camera()` */
function vehicle(near: number, far: number): MotionBody {
  const root = new THREE.Group();
  root.position.set(3, 1, -5 + (near + far) / 2);
  return { root, motion: [{ node: root, center: new THREE.Vector3(), half: new THREE.Vector3(0.9, 0.7, (far - near) / 2) }] };
}
afterEach(() => focusScene(0, []));

describe('depth of field', () => {
  it('takes the depth its subjects fill, all of them together', () => {
    const c = camera(35);
    expect(depthRange(c, [vehicle(8, 12)])!.map((d) => +d.toFixed(6))).toEqual([8, 12]);
    expect(depthRange(c, [vehicle(8, 12), vehicle(15, 19)])!.map((d) => +d.toFixed(6))).toEqual([8, 19]);
    expect(depthRange(c, [])).toBeNull();
    expect(depthRange(c, [vehicle(-12, -8)])).toBeNull();
    const hidden = vehicle(8, 12);
    hidden.root.visible = false;
    expect(depthRange(c, [hidden])).toBeNull();
  });

  it('keeps the whole subject sharp and blurs what lies before and behind it more the further off it is', () => {
    focusScene(FOCUS.garage, [vehicle(8, 12)]);
    expect(focusFrame(camera(35), W, H)).toBe(true);
    for (const d of [8, 9, 10, 12]) expect(blurRadius(d)).toBeCloseTo(0, 6);
    const behind = [13, 16, 25, 80, 1e6].map(blurRadius), before = [7, 5, 3, 2].map(blurRadius);
    behind.reduce((was, now) => (expect(now).toBeGreaterThan(was), now), 0);
    before.reduce((was, now) => (expect(now).toBeLessThan(was), now), 0);
    for (const d of [0.1, 0.5]) expect(blurRadius(d)).toBe(-FOCUS.cap * H);
  });

  it("is a thin lens' own blur", () => {
    const stop = 2, near = 20, far = 24;
    focusScene(stop, [vehicle(near, far)]);
    const c = camera(8);
    focusFrame(c, W, H);
    // the focal length that gives this field of view on a 24 mm high frame, and the disc of a point far behind the focus
    const f = 0.012 / Math.tan((8 * Math.PI) / 360);
    const disc = (d: number, focus: number) => (((f / stop) * f * Math.abs(d - focus)) / (d * (focus - f))) * (H / 0.024);
    for (const d of [40, 100]) {
      const px = Math.min(disc(d, far) / 2, FOCUS.cap * H);
      expect(Math.abs(blurRadius(d) / px - 1)).toBeLessThan(0.02);
    }
  });

  it('has nothing to do for a small opening at a wide angle, without a subject (a race), with the lens off, or before the picture is there', () => {
    const car = [vehicle(18, 22)];
    focusScene(8, car);
    expect(focusFrame(camera(75), W, H)).toBe(false);
    focusScene(FOCUS.film, car);
    expect(focusFrame(camera(8), W, H)).toBe(true);
    expect(focusState().on).toBe(true);
    expect(focusFrame(camera(8), W, H, false)).toBe(false);
    focusScene(FOCUS.film, []);
    expect(focusFrame(camera(8), W, H)).toBe(false);
    expect(focusState().on).toBe(false);
    focusScene(0, car);
    expect(focusFrame(camera(8), W, H)).toBe(false);
  });

  it('belongs to ultra only', () => {
    const levels: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];
    expect(levels.filter((q) => qualityProfile(q, 1).focus)).toEqual(['ultra']);
  });
});
