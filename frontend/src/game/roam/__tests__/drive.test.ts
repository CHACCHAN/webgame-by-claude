import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CityIndex } from '../../city/format';
import { RoamDrive, type RoamStage } from '../RoamDrive';
import { RoamMemory } from '../roamHud';
import { fakePlaces, fakeRoads } from './fakeTown';

// The drive through the town as the game runs it, on the made-up streets, without a page.

vi.mock('../Gates', async () => {
  const { Group } = await import('three');
  return { Gates: class { group = new Group(); bare() {} light() {} set() {} update() {} dispose() {} } };
});
beforeEach(() => void vi.useFakeTimers({ toFake: ['performance'] }));
afterEach(() => void vi.useRealTimers());

const index = { towns: [], border: [[-50, -50, 1650, -50, 1650, 1650, -50, 1650]], places: fakePlaces } as unknown as CityIndex;

/** `ground`: where there is any */
function start(x: number, z: number, ground: (x: number, z: number) => boolean = () => true) {
  const sim = { position: new THREE.Vector3(x, 0.5, z), forward: new THREE.Vector3(1, 0, 0), velocity: new THREE.Vector3(), isFlipped: false, spec: { id: 'hayate' } };
  const placed: [number, number][] = [], memory = new RoamMemory(), heightAt = (px: number, pz: number) => (ground(px, pz) ? 0 : null);
  const stage = {
    city: {
      files: { index, roads: fakeRoads(), far: { x0: -2000, z0: -2000, nx: 60, nz: 60, step: 100 } }, terrain: { heightAt: () => 0 },
      physics: { heightAt, surface: heightAt, kindAt: () => 0, townAt: () => 0 }, stream: { progress: (px: number, pz: number) => [ground(px, pz) ? 0 : 1, 1] },
    },
    root: new THREE.Group(), camera: new THREE.PerspectiveCamera(), track: {}, shadows: false, detail: 0,
    audio: () => null, car: () => ({ sim, visual: { flash() {} }, input: {} }), compile: () => null, rideHeight: () => 0, lamps: () => 1, night: () => 1,
    time: () => 'night', setTime() {}, timeScale: () => 1, serverNow: () => 0, toLocal: (ms: number) => ms, music() {},
    place(px: number, pz: number) {
      placed.push([px, pz]);
      sim.position.set(px, 0.5, pz);
      sim.isFlipped = false;
    },
  };
  const drive = new RoamDrive(stage as unknown as RoamStage, memory);
  /** so many seconds of frames; `each`: what the game does in a step */
  const run = (s: number, each: () => void = () => {}) => {
    for (let k = 0; k < s * 60; k++) {
      each();
      drive.frame(1 / 60, 1 / 60, performance.now());
      vi.advanceTimersByTime(1000 / 60);
    }
  };
  return { drive, sim, placed, memory, run };
}

describe('back onto the road', () => {
  it('goes through the dark once from a place far off, however often a vehicle on its roof asks for it', () => {
    const { drive, sim, placed, run } = start(2000, 900);
    sim.isFlipped = true;
    run(1.2, () => sim.isFlipped && drive.recover());
    expect(placed.length).toBeGreaterThan(0);
    expect(new Set(placed.map(String)).size).toBe(1);
    expect(drive.state.cuts).toBe(0);
    expect(drive.hud.fade).toBe(0);
  });

  it('is never where no ground has come to: rather back to where there was some', async () => {
    // (the line is lost: the next sheet of the town does not come)
    const { drive, sim, placed, memory, run } = start(950, 797, (x) => x < 1000);
    run(0.1);
    sim.position.x = 1010;
    run(1.5);
    expect(memory.at).toMatchObject({ x: 950, z: 797 });
    drive.recover();
    expect(placed.at(-1)).toEqual([950, 797]);
    // a station on the map: dark for a while, then one stands where one was
    const there = drive.warp(1560, 790);
    run(8);
    await there;
    expect(placed.at(-1)).toEqual([950, 797]);
    expect(drive.hud.fade).toBe(0);
  });
});
