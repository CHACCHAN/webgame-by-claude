import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GhostPlayer, GhostRecorder } from '../race/Ghost';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { trainBogiePath, trainCars } from '../vehicle/trains';
import { buildTrain } from './TrainModel';
import { TrainPath } from './TrainPath';

describe('reversing a train beyond its recorded path', () => {
  it.each(['e231', 'keikyu1000', 'e5', 'l0'] as const)('keeps every bogie behind the cab from rest and after a jump (%s)', (id) => {
    const spec = CAR_SPECS[id], rig = buildTrain(spec);
    const cars = trainCars(spec.train!), path = trainBogiePath(spec.train!);
    for (const start of [0, 200]) {
      rig.root.rotation.set(0.06, start ? 1.8 : 0.2, 0, 'YXZ');
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.root.quaternion);
      for (const back of [0, 0.1, 0.6, 6, 6.9, 9, 18, 37, 37, 34]) {
        rig.root.position.set(start, 3, 0).addScaledVector(fwd, -back);
        rig.train.update(rig.root);
        rig.root.updateMatrixWorld(true);
        rig.train.cars.forEach((car, k) => {
          for (const end of [0, 1]) {
            const actual = car.localToWorld(new THREE.Vector3(0, 0, (0.5 - end) * cars[k].bogies));
            const expected = rig.root.position.clone().addScaledVector(fwd, -path[k][end]);
            expect(actual.distanceTo(expected)).toBeLessThan(1e-7);
          }
        });
      }
    }
  });

  it('backs past the oldest retained point without swinging the tail with the steering', () => {
    const path = new TrainPath(), head = new THREE.Vector3(), fwd = new THREE.Vector3(0, 0, 1);
    for (let z = 0; z <= 120; z++) path.advance(head.setZ(z), fwd);
    const tail = new THREE.Vector3();
    for (let z = 120; z >= 0; z--) {
      path.advance(head.setZ(z), fwd.set(Math.sin(z) * 0.1, 0, 1).normalize());
      expect(path.at(67.5, tail).distanceTo(new THREE.Vector3(0, 0, z - 67.5))).toBeLessThan(1e-7);
    }
  });
});

describe('train placement', () => {
  it.each(['oboro-downhill', 'kirifuri-lakeside', 'tenrou-skyline', 'autobahn', 'edwards'] as const)('starts on the grid grade on %s', (name) => {
    const track = new Track(COURSES[name].design);
    const spec = CAR_SPECS.e231, rig = buildTrain(spec);
    const s = track.startS - 6;
    rig.root.position.copy(track.pointAt(s));
    rig.root.rotation.y = track.headingAt(s);
    rig.train.startOnTrack(track);
    rig.train.update(rig.root, 1 / 60);
    const path = trainBogiePath(spec.train!), cars = trainCars(spec.train!);
    let tested = 0;
    for (const [i, car] of rig.train.cars.entries()) {
      for (const end of [0, 1]) {
        if (s < path[i][end]) continue;
        const p = new THREE.Vector3(0, 0, (0.5 - end) * cars[i].bogies).applyMatrix4(car.matrix);
        expect(Math.abs(track.project(p.x, p.y, p.z).height)).toBeLessThan(0.01);
        tested++;
      }
    }
    expect(tested).toBeGreaterThanOrEqual(3);
  });

  it('remembers cross-slope only where each car ran and leaves the lane with the driver', () => {
    const rig = buildTrain(CAR_SPECS.e231);
    for (let z = 0; z <= 90; z++) {
      rig.root.position.set(25, 8, z);
      rig.root.rotation.z = z < 75 ? 0 : 0.07;
      rig.train.update(rig.root, 1 / 60);
    }
    const [a, b, c] = rig.train.cars.map((car) => car.matrix);
    expect(a.elements[1]).toBeCloseTo(0.07, 2);
    for (const m of [b, c]) {
      expect(m.elements[1]).toBeCloseTo(0, 8);
      expect(m.elements[12]).toBeCloseTo(25, 8);
      expect(m.elements[13]).toBeCloseTo(8, 8);
    }
    for (const m of [a, b, c]) expect(m.determinant()).toBeCloseTo(1, 8);
  });

  it('forgets the old trail even on a short lateral respawn', () => {
    const track = new Track(COURSES.edwards.design);
    const rig = buildTrain(CAR_SPECS.e231), clean = buildTrain(CAR_SPECS.e231);
    for (let s = 110; s <= 150; s++) {
      rig.root.position.copy(track.pointAt(s, 4));
      rig.train.update(rig.root, 1 / 60);
    }
    for (const r of [rig, clean]) {
      r.train.startOnTrack(track);
      r.root.position.copy(track.pointAt(146, -1));
      r.root.rotation.y = track.headingAt(146);
      r.train.update(r.root, 1 / 60);
    }
    rig.train.cars.forEach((car, k) => expect(car.matrix).toEqual(clean.train.cars[k].matrix));
  });

  it.each([24, 60, 120])('does not carry the interpolated jump into the next 70 m at %i Hz', (hz) => {
    const track = new Track(COURSES.edwards.design);
    const rig = buildTrain(CAR_SPECS.e5), recorder = new GhostRecorder();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), track.headingAt(140));
    for (let i = 0; i <= 40; i++) recorder.sample(i * 0.05 + 1e-6, track.pointAt(140 + i * 0.5, i < 20 ? 7 : -7), q, 0);
    const player = new GhostPlayer(recorder.data());
    for (let i = 0; i <= 2 * hz; i++) {
      const t = i / hz;
      player.pose(t, rig.root.position, rig.root.quaternion);
      rig.train.replayOnTrack(track, player.data, t);
      rig.train.update(rig.root, 1 / hz);
    }
    const last = rig.train.cars[2];
    const p = new THREE.Vector3().setFromMatrixPosition(last.matrix);
    expect(track.project(p.x, p.y, p.z).lateral).toBeCloseTo(-7, 2);
    player.pose(0, rig.root.position, rig.root.quaternion);
    rig.train.replayOnTrack(track, player.data, 0);
    rig.train.update(rig.root, 1 / hz);
    p.setFromMatrixPosition(last.matrix);
    expect(track.project(p.x, p.y, p.z).lateral).toBeCloseTo(7, 2);
  });

  it('holds the L0 up on pause, then seats it on its tyres on a new grid', () => {
    const rig = buildTrain(CAR_SPECS.l0);
    for (let z = 0; z <= 200; z++) {
      rig.root.position.z = z;
      rig.train.update(rig.root, 1 / 60);
    }
    rig.train.update(rig.root, 0);
    for (const car of rig.train.cars) expect(car.matrix.elements[13]).toBeCloseTo(0.1, 8);
    const track = new Track(COURSES.edwards.design);
    rig.train.startOnTrack(track);
    rig.root.position.copy(track.pointAt(120));
    rig.train.update(rig.root, 0);
    for (const car of rig.train.cars) {
      const p = new THREE.Vector3().setFromMatrixPosition(car.matrix);
      expect(Math.abs(track.project(p.x, p.y, p.z).height)).toBeLessThan(0.005);
    }
  });

  it('keeps the L0 shared bogies together through a 40 m radius bend without scaling a car', () => {
    const rig = buildTrain(CAR_SPECS.l0);
    const cars = trainCars(CAR_SPECS.l0.train!);
    for (let i = 0; i <= 240; i++) {
      const angle = i / 80;
      rig.root.position.set(40 * Math.cos(angle), 0, 40 * Math.sin(angle));
      rig.root.rotation.y = -angle;
      rig.train.update(rig.root, 1 / 60);
    }
    const coach = rig.train.cars;
    for (const car of coach) expect(car.matrix.determinant()).toBeCloseTo(1, 8);
    for (let i = 0; i < 2; i++) {
      const a = new THREE.Vector3(0, 0, -cars[i].bogies / 2).applyMatrix4(coach[i].matrix);
      const b = new THREE.Vector3(0, 0, cars[i + 1].bogies / 2).applyMatrix4(coach[i + 1].matrix);
      expect(a.distanceTo(b)).toBeLessThan(0.06);
    }
  });
});
