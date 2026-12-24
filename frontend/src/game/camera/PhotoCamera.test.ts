import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LENSES, PhotoCamera, fovOf, type PhotoPlace } from './PhotoCamera';
import { coursePlace, hiddenBehind, townRoof } from './photoPlace';

const FLAT: PhotoPlace = { groundAt: () => 0, roofAt: () => Infinity, openWay: null };

/** a vehicle of boxes on the ground, its nose along `heading` */
function vehicle(heading = 0.7, cars = 1, half = new THREE.Vector3(0.9, 0.65, 2.2)) {
  const root = new THREE.Group();
  root.position.set(120, 0, -40);
  root.rotation.y = heading;
  const motion = Array.from({ length: cars }, (_, k) => {
    const node = new THREE.Group();
    node.position.z = -k * (2 * half.z + 0.6);
    root.add(node);
    return { node, center: new THREE.Vector3(0, half.y + 0.1, 0), half };
  });
  return { root, motion };
}
const lens = (aspect = 16 / 9) => new THREE.PerspectiveCamera(60, aspect, 0.25, 16000);
/** long enough for the camera to have arrived */
const settle = (p: PhotoCamera, s = 2) => {
  for (let k = 0; k < s * 60; k++) p.place(1 / 60);
};
/** the corners of a box in the picture (−1 … 1) */
function corners(car: ReturnType<typeof vehicle>, cam: THREE.PerspectiveCamera, k = 0) {
  cam.updateMatrixWorld();
  car.root.updateWorldMatrix(true, true);
  const { node, center, half } = car.motion[k];
  return Array.from({ length: 8 }, (_, c) => node.localToWorld(new THREE.Vector3(center.x + (c & 1 ? half.x : -half.x), center.y + (c & 2 ? half.y : -half.y), center.z + (c & 4 ? half.z : -half.z))).project(cam));
}
const inside = (car: ReturnType<typeof vehicle>, at: THREE.Vector3, grown = 0) => car.motion.some(({ node, center, half }) => {
  const p = node.worldToLocal(at.clone()).sub(center);
  return Math.abs(p.x) < half.x + grown && Math.abs(p.y) < half.y + grown && Math.abs(p.z) < half.z + grown;
});
/** the lowest of the four corners of the nearest thing the camera draws */
function lowest(cam: THREE.PerspectiveCamera) {
  cam.updateMatrixWorld();
  return Math.min(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => new THREE.Vector3(x, y, -1).unproject(cam).y));
}

describe('the photo mode\'s camera', () => {
  it('opens on the whole vehicle, filling most of the picture', () => {
    for (const [cars, half, aspect] of [[1, undefined, 16 / 9], [1, new THREE.Vector3(0.4, 0.8, 1), 16 / 9], [3, new THREE.Vector3(1.45, 1.8, 10), 2.16]] as const) {
      const car = vehicle(2.1, cars, half), cam = lens(aspect), p = new PhotoCamera(car, cam, FLAT);
      p.place(1 / 60);
      const c = corners(car, cam), wide = Math.max(...c.map((v) => Math.abs(v.x))), high = Math.max(...c.map((v) => Math.abs(v.y)));
      expect(Math.max(wide, high)).toBeGreaterThan(0.55);
      expect(Math.max(wide, high)).toBeLessThan(0.66);
      expect(cam.fov).toBeCloseTo(fovOf(p.mm), 5);
      expect(fovOf(50)).toBeCloseTo(26.99, 1);
    }
  });

  it('composes for the frame the picture will be cut to, until the hand has moved the view', () => {
    const car = vehicle(2.1), cam = lens(), p = new PhotoCamera(car, cam, FLAT);
    const filled = (frame: number) => Math.max(...corners(car, cam).map((v) => Math.max(Math.abs(v.x) / Math.min(1, frame / cam.aspect), Math.abs(v.y) / Math.min(1, cam.aspect / frame))));
    for (const frame of [16 / 9, 3 / 2, 2.39, 1, 4 / 5]) {
      p.cut(frame);
      p.place(1 / 60);
      expect(filled(frame)).toBeGreaterThan(0.55);
      expect(filled(frame)).toBeLessThan(0.66);
    }
    p.orbit(0.2, 0);
    settle(p);
    const from = cam.position.clone();
    p.cut(null);
    settle(p);
    expect(cam.position.distanceTo(from)).toBeLessThan(1e-6);
  });

  it('goes round the vehicle with the hand, and no nearer than its skin', () => {
    const car = vehicle(), cam = lens(), p = new PhotoCamera(car, cam, FLAT), middle = car.root.position.clone().setY(0.75);
    settle(p);
    const from = cam.position.clone(), side = corners(car, cam)[0].x;
    // the hand to the right: the vehicle's near side goes along, the camera to the left
    p.orbit(0.02, 0);
    settle(p);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    expect(cam.position.clone().sub(from).dot(right)).toBeLessThan(-0.1);
    expect(Math.abs(corners(car, cam)[0].x - side)).toBeGreaterThan(0.001);
    for (let k = 0; k < 40; k++) p.dolly(0.8);
    for (let k = 0; k < 24; k++) {
      p.orbit(0.12, k % 5 === 0 ? -0.2 : 0.08);
      settle(p, 0.7);
      expect(inside(car, cam.position, 0.1)).toBe(false);
      expect(cam.position.distanceTo(middle)).toBeLessThan(6);
    }
    for (let k = 0; k < 60; k++) p.dolly(1.3);
    settle(p);
    expect(cam.position.distanceTo(middle)).toBeGreaterThan(20);
    expect(cam.position.distanceTo(middle)).toBeLessThan(28);
  });

  it('stays outside when it looks at a place beside the vehicle', () => {
    const car = vehicle(0), cam = lens(), p = new PhotoCamera(car, cam, FLAT);
    // (from ahead, looking past the nose, then round to where the vehicle stands between)
    settle(p);
    for (let k = 0; k < 12; k++) p.pan(0.3, 0);
    for (let k = 0; k < 40; k++) p.dolly(0.8);
    for (let k = 0; k < 60; k++) {
      p.orbit(0.05, 0);
      settle(p, 0.5);
      expect(inside(car, cam.position, 0.05)).toBe(false);
    }
  });

  it('keeps what it draws over the ground, with every lens and tilt', () => {
    const slope: PhotoPlace = { ...FLAT, groundAt: (x) => (x - 120) * 0.12 };
    for (const where of [FLAT, slope]) for (const mm of LENSES) for (const roll of [0, 20, -45]) {
      const cam = lens(), p = new PhotoCamera(vehicle(), cam, where);
      p.mm = mm;
      p.roll = roll;
      p.orbit(0.3, -2);
      settle(p);
      const under = where.groundAt(cam.position.x, cam.position.z, 0);
      expect(cam.position.y).toBeGreaterThan(under + 0.05);
      // (near enough to the road for a low picture)
      expect(cam.position.y).toBeLessThan(under + 0.45);
      expect(lowest(cam)).toBeGreaterThan(under - 0.03);
    }
  });

  it('comes nearer where a house, a bank or a bridge stands in the way, and is free again beside it', () => {
    const car = vehicle(0), middle = car.root.position.clone().setY(0.75);
    // a wall 3 m to the left, a bank as steep 3 m to the right, a deck 5 m up behind
    const where: PhotoPlace = {
      groundAt: (x, _z, from) => (x < 117 && from < 1e6 ? 6 : 0),
      roofAt: (_x, z) => (z < -45 ? 4.9 : Infinity),
      openWay: (a, b) => (b.x > 123 ? Math.max(0, (123 - a.x) / (b.x - a.x)) : 1),
    };
    const at = (yaw: number, pitch: number) => {
      const cam = lens(), p = new PhotoCamera(car, cam, { ...FLAT });
      Object.assign(p, { where, yaw, pitch, dist: 15 });
      settle(p);
      return cam;
    };
    const left = at(Math.PI / 2, 0.1), right = at(-Math.PI / 2, 0.1), ahead = at(0, 0.1), behind = at(Math.PI, 0.6), above = at(0, 0.6);
    expect(left.position.x).toBeLessThan(123);
    expect(left.position.x).toBeGreaterThan(121);
    expect(right.position.x).toBeGreaterThan(117 - 0.6);
    expect(right.position.y).toBeLessThan(3);
    expect(ahead.position.distanceTo(middle)).toBeCloseTo(15, 1);
    expect(behind.position.y).toBeLessThan(4.9);
    expect(above.position.y).toBeGreaterThan(8);
  });

  it('opens where there is room, with a wider lens in a lane', () => {
    // (the vehicle's right and front are walled off, 2.5 m away)
    const open: PhotoPlace['openWay'] = (a, b) => {
      const s = [b.x < 117.5 ? (117.5 - a.x) / (b.x - a.x) : 1, b.z > -36 ? (-36 - a.z) / (b.z - a.z) : 1];
      return Math.max(0, Math.min(...s));
    };
    const cam = lens(), p = new PhotoCamera(vehicle(0), cam, { ...FLAT, openWay: open });
    p.place(1 / 60);
    expect(cam.position.x).toBeGreaterThan(120);
    expect(cam.position.z).toBeLessThan(-42);
    expect(p.mm).toBe(50);
    const lane: PhotoPlace['openWay'] = (a, b) => Math.max(0, Math.min(1, 1.8 / Math.max(1e-6, Math.abs(b.x - a.x)), 7 / Math.max(1e-6, Math.abs(b.z - a.z))));
    const narrow = lens(), q = new PhotoCamera(vehicle(0), narrow, { ...FLAT, openWay: lane });
    q.place(1 / 60);
    expect(q.mm).toBeLessThan(35);
    expect(Math.abs(narrow.position.x - 120)).toBeLessThan(1.81);
  });

  it('opens where no post stands before the vehicle, and inside a ring of them with a wider lens', () => {
    const box = (x: number, y: number, z: number, wide: number, high: number, long: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(wide, high, long, 8, 8, 8));
      mesh.position.set(x, y, z);
      return mesh;
    };
    const body = box(120, 0.75, -40, 1.8, 1.3, 4.4), cam = lens(), first = new PhotoCamera(vehicle(0), cam, FLAT);
    first.place(1 / 60);
    // half way to where it would open
    const eye = cam.position.clone(), one = new THREE.Group().add(box((eye.x + 120) / 2, 2, (eye.z - 40) / 2, 0.4, 4, 0.4)), hidden = hiddenBehind(body, one, () => false);
    expect(hidden(eye)).toBeGreaterThan(0.05);
    const beside = new PhotoCamera(vehicle(0), cam, { ...FLAT, hidden });
    beside.place(1 / 60);
    expect(cam.position.distanceTo(eye)).toBeGreaterThan(3);
    expect(hidden(cam.position)).toBe(0);
    expect(beside.mm).toBe(50);
    // (what is said to be none of these hides nothing)
    expect(hiddenBehind(body, one, (o) => o === one)(eye)).toBe(0);
    const posts = Array.from({ length: 40 }, (_, k) => box(120 + 6.5 * Math.sin((k * Math.PI) / 20), 2, -40 + 6.5 * Math.cos((k * Math.PI) / 20), 0.3, 4, 0.3));
    const about = hiddenBehind(body, new THREE.Group().add(...posts), () => false), ringed = new PhotoCamera(vehicle(0), cam, { ...FLAT, hidden: about });
    expect(about(eye)).toBeGreaterThan(0.1);
    ringed.place(1 / 60);
    expect(ringed.mm).toBeLessThan(50);
    expect(about(cam.position)).toBeLessThan(0.03);
  });

  it('passes over a train\'s next car', () => {
    const train = vehicle(0, 3, new THREE.Vector3(1.45, 1.8, 10)), cam = lens(), p = new PhotoCamera(train, cam, FLAT);
    for (let k = 0; k < 30; k++) {
      p.orbit(0.08, 0);
      settle(p, 0.6);
      expect(inside(train, cam.position, 0.02)).toBe(false);
    }
  });

  it('starts anew as it opened, with the light and the look as they were set', () => {
    const cam = lens(), p = new PhotoCamera(vehicle(), cam, FLAT);
    p.place(1 / 60);
    const from = cam.position.clone(), turn = cam.quaternion.clone();
    p.orbit(1, 0.4), p.pan(0.2, 0.1), p.dolly(0.5), p.lens(1);
    (p.roll = 12), (p.ev = 1), (p.stop = 2), (p.look = 3);
    settle(p);
    p.reset();
    p.place(1 / 60);
    expect(cam.position.distanceTo(from)).toBeLessThan(1e-6);
    expect(cam.quaternion.angleTo(turn)).toBeLessThan(1e-6);
    expect([p.mm, p.roll, p.ev, p.stop, p.look]).toEqual([50, 0, 1, 2, 3]);
  });
});

describe('what covers a place', () => {
  it('finds the lowest deck over a road, and a tunnel\'s roof', () => {
    const town = (land: number | null, floors: number[]) => ({
      heightAt: () => land,
      surface(_x: number, _z: number, from: number) {
        const f = floors.filter((y) => y <= from).sort((a, b) => b - a)[0] ?? null;
        return land !== null && land <= from ? (f !== null && f > land ? f : land) : f ?? land;
      },
    });
    expect(townRoof(town(10, []), 0, 0, 10)).toBe(Infinity);
    // an expressway 18 m over a street's bridge 7 m over the road
    expect(townRoof(town(10, [17, 28]), 0, 0, 10)).toBeCloseTo(17 - 1.3);
    expect(townRoof(town(10, [28]), 0, 0, 10)).toBeCloseTo(28 - 1.3);
    // a road 8 m under the land, and one so shallow that the earth is what is over its roof
    expect(townRoof(town(10, [2]), 0, 0, 2)).toBeCloseTo(2 + 4.9);
    expect(townRoof(town(10, [6]), 0, 0, 6)).toBeCloseTo(10 - 0.35);
    // an open cut
    expect(townRoof(town(null, [2]), 0, 0, 2)).toBe(Infinity);
  });

  it('finds a rock shed\'s roof', () => {
    const covers = new Float32Array([0, 0, 0, 10, 8, 10, 8, 0, 7, 0, 10, 0, 20, 8, 20, 8, 10, 7.5]), place = coursePlace(() => 0, covers, { x: 4, z: 0 }, null);
    expect(place.roofAt(4, 5, 0)).toBeCloseTo(5.5);
    expect(place.roofAt(4, 15, 0)).toBeCloseTo(6);
    expect(place.roofAt(9, 5, 0)).toBe(Infinity);
    // (one stands on it)
    expect(place.roofAt(4, 5, 7)).toBe(Infinity);
  });
});
