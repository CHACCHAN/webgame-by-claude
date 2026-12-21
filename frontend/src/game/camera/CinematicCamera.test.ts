import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { COURSES, type CourseId } from '../track/courses';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import { CinematicCamera } from './CinematicCamera';

function film(course: CourseId, id: CarId) {
  const track = new Track(COURSES[course].design);
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 15000);
  const director = new CinematicCamera(), subject = new Vector3();
  const spec = CAR_SPECS[id], land = { heightAt: () => -1000 };
  const roofs: [number, number][] = track.zoneRanges('rockshed').map(([a, b]) => [a + 20, b - 10]);
  function step(s: number, lane = 0, time = 0, menu = false, head?: Object3D) {
    track.pointAt(s, lane * track.widthAt(s) / 2, subject).y += (spec.clearance ?? 0.16) + spec.size.height / 2;
    const cut = director.follow(camera, track, land, roofs, subject, s, spec, 1 / 60, time, menu, head);
    camera.updateMatrixWorld();
    return cut;
  }
  return { director, camera, track, step, roofs, subject };
}

describe('title and replay framing', () => {
  it('announces each cut once, even on a loop to the same angle', () => {
    const { director, step } = film('oboro-downhill', 'r34');
    expect(step(110)).toBe(true);
    expect(step(111)).toBe(false);
    director.t = 7;
    expect(step(112)).toBe(true);
    expect(step(113)).toBe(false);
    expect(step(114, 0, 0, true)).toBe(true);
    expect(step(115, 0, 0, true)).toBe(false);
    expect(step(116)).toBe(true);
    director.reset();
    expect(step(110)).toBe(true);
    director.reset();
    expect(step(110)).toBe(true);
    expect(step(111)).toBe(false);
  });

  it('keeps the stand still and opens the lens smoothly as the car draws level', () => {
    const { director, camera, step } = film('oboro-downhill', 'r34');
    director.shot = 1;
    step(190);
    const stand = camera.position.clone();
    expect(camera.fov).toBeLessThan(9);
    let largest = 0;
    for (let i = 1; i < 150; i++) {
      const previous = camera.fov;
      step(190 + i / 2);
      largest = Math.max(largest, Math.abs(previous - camera.fov));
    }
    expect(camera.position.distanceTo(stand)).toBe(0);
    expect(camera.fov).toBeGreaterThan(40);
    expect(largest).toBeLessThan(2.5);
  });

  it.each(['cybertruck', 'type10', 'l0'] as const)('keeps the %s in view beneath the shed and out of the camera', (id) => {
    const { track, director, roofs, step, camera, subject } = film('kirifuri-lakeside', id);
    const [start, end] = roofs[0];
    const nose = CAR_SPECS[id].train?.consist?.[0].front;
    for (const shot of [0, 2, 3]) {
      director.reset();
      director.shot = shot;
      // Follow each angle from the approach to the far side of the shed.
      let high = -Infinity, lost = 0, closest = Infinity;
      for (let s = start - 65; s <= end + 30; s += 0.9) {
        step(s, -0.81, s / 42);
        const eye = camera.position;
        const at = track.project(eye.x, eye.y, eye.z);
        if (at.s >= start && at.s < end) high = Math.max(high, eye.y - track.pointAt(at.s).y);
        if (nose) closest = Math.min(closest, at.s - s);
        const point = subject.clone().project(camera);
        if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || point.z > 1) lost++;
      }
      expect(high).toBeGreaterThan(0);
      expect(high).toBeLessThan(4.6);
      if (nose) expect(closest).toBeGreaterThan(nose);
      expect(lost).toBe(0);
    }
  });

  it('frames the long nose on the chord of the leading car through a turn', () => {
    const { director, step, track, camera } = film('kirifuri-lakeside', 'l0');
    const head = new Object3D();
    const { bogies, front } = CAR_SPECS.l0.train!.consist![0];
    for (const shot of [0, 2]) {
      director.reset();
      director.shot = shot;
      let widest = 0;
      for (let s = 310; s < 690; s += 2) {
        const a = track.pointAt(s), b = track.pointAt(s - bogies);
        head.position.copy(a).lerp(b, 0.5);
        head.lookAt(a);
        step(s, 0, s / 36, false, head);
        const p = new Vector3(0, 1.25, bogies / 2 + front).applyMatrix4(head.matrixWorld).project(camera);
        widest = Math.max(widest, Math.abs(p.x), Math.abs(p.y));
      }
      expect(widest).toBeLessThan(0.95);
    }
  });

  it('frames both the nose and tail out on the edge of a broad runway', () => {
    const { director, step, subject, camera, track } = film('edwards', 'su47');
    director.shot = 3;
    let worst = 0;
    for (let s = 3100; s < 3350; s += 1.6) {
      step(s, -0.81);
      const direction = track.pointAt(s + 1).sub(track.pointAt(s)).normalize();
      for (const end of [-0.5, 0.5]) {
        const p = subject.clone().addScaledVector(direction, CAR_SPECS.su47.size.length * end).project(camera);
        worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y));
      }
    }
    expect(worst).toBeLessThan(0.9);
  });
});
