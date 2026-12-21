import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTougeStructures } from '../render/tougeStructures';
import { EDWARDS_FIELD } from '../track/courseDesign';
import { COURSES } from '../track/courses';
import { classifySides } from '../track/roadGeometry';
import { buildTerrain } from '../track/terrain';
import { Track } from '../track/Track';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { CinematicCamera } from './CinematicCamera';
import { panClear, placePan } from './trackside';

afterEach(() => vi.unstubAllGlobals());

function pass(id: 'oboro-downhill' | 'kirifuri-lakeside') {
  const pen = new Proxy({ measureText: (t: string) => ({ width: t.length * 16 }) },
    { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  const course = COURSES[id], track = new Track(course.design), land = buildTerrain(track, course.landform);
  const { group } = buildTougeStructures(track, land, classifySides(track, land), [], { courseId: id, shadows: false });
  group.updateMatrixWorld();
  const director = new CinematicCamera(), camera = new PerspectiveCamera(50, 16 / 9, 0.25, 16000);
  const ray = new Raycaster();
  function sight(x: number, y: number, far: number) {
    camera.updateMatrixWorld();
    ray.setFromCamera(new Vector2(x, y), camera);
    ray.far = far;
    return ray.intersectObject(group, true)[0]?.object.name;
  }
  return { director, camera, track, land, sight };
}

describe('clearance of title and replay shots', () => {
  it('holds the wet Oboro pan clear of the back of the information board', () => {
    const { director, camera, track, land, sight } = pass('oboro-downhill');
    director.shot = 1;
    for (const p of [new Vector3(-31.83, 424.908, -607.867), new Vector3(2.751, 423.233, -595.522)]) {
      const s = track.project(p.x, p.y, p.z).s;
      director.follow(camera, track, land, [], p, s, CAR_SPECS.r34, 1 / 60, 8);
    }
    expect(director.anchorS).toBeCloseTo(259.73, 1);
    expect(camera.position.equals(director.anchor)).toBe(true);
    expect(sight(0, 0, 34)).toBeUndefined();
    for (const x of [-0.99, 0.99]) for (const y of [-0.99, 0.99]) expect(sight(x, y, 45)).toBeUndefined();
  });

  it('keeps the opening swing below the start banner in front of the L0 cab', () => {
    const { director, camera, track, land, sight } = pass('kirifuri-lakeside');
    const cab = new Vector3(29.144, 469.636, 0.428);
    director.follow(camera, track, land, [], cab, 29.129, CAR_SPECS.l0, 1 / 60, 6.68);
    expect(camera.position.x).toBeGreaterThan(track.startS);
    expect(sight(0, 0.2, camera.position.distanceTo(cab))).toBeUndefined();
  });

  it('leaves space to look past the shed pier even with the car against the rail', () => {
    const track = new Track(COURSES['oboro-downhill'].design), land = { heightAt: () => -1000 };
    const s = 2160, eye = new Vector3(), p = track.pointAt(s, track.widthAt(s) * 0.4);
    p.y += 0.49;
    const at = placePan(track, land, p, s, eye);
    expect(panClear(track, land, eye, at, p, s)).toBe(true);
    const lateral = track.project(eye.x, eye.y, eye.z).lateral;
    expect(Math.abs(lateral - track.widthAt(at) * 0.4)).toBeGreaterThan(2);
  });

  it('looks down the runway from inside the arresting gear huts and the finish lights', () => {
    const track = new Track(COURSES.edwards.design), land = { heightAt: () => -1000 };
    const eye = new Vector3();
    for (const s of [3520, 7184, 11960]) {
      const p = track.pointAt(s);
      p.y += 2.1;
      const at = placePan(track, land, p, s, eye);
      expect(at - s).toBe(70);
      expect(Math.abs(track.project(eye.x, eye.y, eye.z).lateral)).toBeLessThan(EDWARDS_FIELD.runway.width / 2);
    }
    // Beyond the huts the same rule keeps the camera on the outer side.
    for (const side of [-1, 1]) {
      const p = track.pointAt(3520, side * 67.55);
      p.y += 2.1;
      placePan(track, land, p, 3520, eye);
      const view = track.project(eye.x, eye.y, eye.z);
      expect(side * view.lateral).toBeGreaterThan(68);
      expect(view.height).toBeGreaterThan(6.3);
    }
  });
});
