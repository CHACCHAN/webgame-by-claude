import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioEngine } from '../../audio/AudioEngine';
import { AT, CARS, PER } from '../../audio/city';
import { light, walk } from '../signals';
import type { LevelCrossings } from './crossings';
import type { Car, Traffic } from './Traffic';
import type { Trains } from './Trains';
import { TownSound, crossingsOf } from './TownSound';
import { heard, type Heard, type Train, type Way } from './rails';
import { testTown } from './testTown';

const roads = testTown(), NIGHT = { lampsOn: 1, rain: 0 };
let posts: unknown[];
beforeEach(() => {
  posts = [];
  vi.stubGlobal('AudioWorkletNode', class {
    port = { postMessage: (m: unknown) => posts.push(m instanceof Float32Array ? m.slice() : m) };
    connect() {}
    disconnect() {}
  });
});
afterEach(() => vi.unstubAllGlobals());

const audio = { ctx: { audioWorklet: { addModule: async () => undefined } }, sfx: {} } as unknown as AudioEngine;
const camera = new THREE.PerspectiveCamera();
/** somebody at a place who looks along +z (his right is −x) */
async function listener(x: number, z: number) {
  const sound = new TownSound(roads), eye = new THREE.Vector3(x, 1.5, z);
  camera.position.copy(eye), camera.lookAt(x, 1.5, z + 10), camera.updateMatrixWorld();
  sound.update(audio, 0, 0, eye, camera, null, null, NIGHT);
  await new Promise((r) => setTimeout(r));
  return { sound, eye };
}
let key = 0;
const vehicle = (x: number, z: number, v: number, heading: number, eye: THREE.Vector3, more = {}) => ({ key: ++key, id: key, x, y: 0, z, v, heading, far: Math.hypot(x - eye.x, z - eye.z), home: null, kind: {}, ...more }) as unknown as Car;
const town = (shown: Car[], horns: { x: number; z: number; car: Car }[] = []) => ({ shown, horns, share: 1 }) as unknown as Traffic;

describe('what is heard of the town', () => {
  it('tells of the nearest vehicles one by one, of the others as a murmur, and each keeps its voice', async () => {
    const { sound, eye } = await listener(40, 40), s = sound.scene;
    // one that comes from ahead on the left, one that goes on the right, a parked one, and a dozen further off
    const comes = vehicle(44, 60, 12, Math.PI, eye), goes = vehicle(34, 50, 9, 0, eye, { kind: { electric: true } }), parked = vehicle(38, 41, 0, 0, eye, { home: {} });
    const far = Array.from({ length: 12 }, (_, i) => vehicle(40 + 3 * i, 120 + 9 * i, 12, 0, eye));
    sound.update(audio, 1, 0.04, eye, camera, town([...far, parked, comes, goes]), null, NIGHT);
    const voice = (c: Car) => Array.from({ length: CARS }, (_, k) => AT.cars + k * PER.car).find((i) => s[i] === 1 + c.key)!;
    const a = voice(comes), b = voice(goes);
    expect(voice(parked)).toBeUndefined();
    expect(s[a + 1]).toBeCloseTo(comes.far, 4);
    expect(s[a + 2]).toBeLessThan(-0.1);
    expect(s[a + 4]).toBeGreaterThan(10);
    expect(s[a + 5]).toBe(1);
    expect(s[b + 2]).toBeGreaterThan(0.3);
    expect(s[b + 4]).toBeLessThan(-7);
    expect(s[b + 5]).toBe(0);
    expect(s[AT.murmur]).toBeGreaterThan(0.05);
    // (others come nearer: these two stay where they are)
    sound.update(audio, 1, 0.04, eye, camera, town([vehicle(41, 42, 12, 0, eye), vehicle(41, 38, 12, 0, eye), comes, goes]), null, NIGHT);
    expect(voice(comes)).toBe(a);
    expect(voice(goes)).toBe(b);
    expect(posts.length).toBeGreaterThan(1);
    sound.dispose();
    expect(posts.at(-1)).toBe('stop');
  });

  it('hears a horn once, by its number', async () => {
    const { sound, eye } = await listener(40, 40), car = vehicle(44, 48, 0, 0, eye), at = [0, 1].map((k) => AT.horns + k * PER.horn);
    sound.update(audio, 1, 0.04, eye, camera, town([car], [{ x: car.x, z: car.z, car }]), null, NIGHT);
    const first = at.map((i) => sound.scene[i]);
    sound.update(audio, 1, 0.04, eye, camera, town([car]), null, NIGHT);
    expect(at.map((i) => sound.scene[i])).toEqual(first);
    expect(first.filter((v) => v > 0)).toHaveLength(1);
  });

  it('has the big crossings call while people walk there, east and west as the cuckoo, and not at dawn', async () => {
    const list = crossingsOf(roads);
    // (every crossing with signals of the test's two avenues, none of its smaller streets)
    expect(list.length).toBe(roads.nodes.filter((n) => n.signal && (Math.abs(n.x - 3600) < 20 || Math.abs(n.z - 3600) < 20)).length);
    for (const c of list) expect(c.eastward).toEqual([true, false]);
    const c = list[0], { sound, eye } = await listener(c.x + 12, c.z - 14), g = roads.controllers[c.controller], heard_ = new Set<number>();
    for (let t = 0; t < g.cycle; t += 1) {
      sound.update(audio, t, 0.04, eye, camera, null, null, NIGHT);
      const i = AT.birds, on = sound.scene[i];
      for (const phase of [0, 1] as const) if (walk(g, phase, t) === 'walk') {
        expect(on).toBe(1 + 2 * c.controller + phase);
        expect(sound.scene[i + 4]).toBe(phase ? 0 : 1);
        expect(light(g, phase, t)).toBe('green');
        expect(sound.scene[i + 3]).toBeGreaterThanOrEqual(0);
        heard_.add(phase);
      }
      if (walk(g, 0, t) !== 'walk' && walk(g, 1, t) !== 'walk') expect(on).toBe(0);
      sound.update(audio, t, 0.04, eye, camera, null, null, { lampsOn: 0.15, rain: 0 });
      expect(sound.scene[i]).toBe(0);
    }
    expect(heard_.size).toBe(2);
  });

  it('hears the nearest part of a train: its front as it comes, what is beside one as it passes, its end as it goes', () => {
    // a straight way 2 km long, a bridge in its middle, the last part under the ground
    const n = 501, p = new Float64Array(3 * n), on = new Uint8Array(n), deep = new Uint8Array(n);
    for (let i = 0; i < n; i++) (p[3 * i] = 4 * i), (p[3 * i + 2] = 6), (on[i] = Math.abs(i - 250) < 10 ? 1 : 0), (deep[i] = i > 400 ? 1 : 0);
    const way = { p, on, line: { cars: 10 } } as unknown as Way, out: Heard[] = [], at = (s: number, x = 1000) => heard([way], [{ way: 0, k: 3, s, v: 20 } as Train], [deep], { x, y: 6, z: 12 }, 400, out);
    expect(at(700)).toBe(1);
    expect(out[0].x).toBeCloseTo(800, 6);
    expect(out[0].bridge).toBe(0);
    expect(out[0].past).toBeCloseTo(0, 6);
    expect(at(1010)).toBe(1);
    expect(out[0].d).toBeCloseTo(12, 6);
    expect(out[0].bridge).toBe(1);
    expect(out[0].past).toBeCloseTo(110, 6);
    expect(at(1210)).toBe(1);
    expect(out[0].x).toBeCloseTo(1110, 6);
    expect(at(300)).toBe(0);
    expect(at(1850, 1800)).toBe(0);
    const two = heard([way], [{ way: 0, k: 1, s: 1300, v: 9 }, { way: 0, k: 2, s: 1000, v: 9 }], [deep], { x: 1000, y: 6, z: 12 }, 400, out);
    expect(two).toBe(2);
    expect(out[0].d).toBeLessThan(out[1].d);
  });

  it('is still without an AudioWorklet, and never tells a number that is none', async () => {
    const { sound, eye } = await listener(40, 40), lost = new TownSound(roads);
    sound.update(audio, 1, 0, eye, camera, town([vehicle(40, 40, 5, 0, eye)]), { heard: () => 0 } as unknown as Trains, NIGHT);
    for (const m of posts) if (m instanceof Float32Array) expect(m.every(Number.isFinite)).toBe(true);
    lost.update({ ctx: {}, sfx: {} } as unknown as AudioEngine, 1, 0.04, eye, camera, null, null, NIGHT);
    await new Promise((r) => setTimeout(r));
    expect(lost.node).toBeNull();
  });

  it('rings at the level crossings that are shut, lower once the arms are down, and nowhere else', async () => {
    const { sound, eye } = await listener(40, 40), s = sound.scene, { bells } = AT;
    const rails = (shut: boolean, arm: number) => ({ list: [{ x: 40, z: 1000, deep: 5 }, { x: 20, z: 60, deep: 5 }], shut: () => shut, when: () => ({ from: 100, to: 150 }), arm: () => arm }) as unknown as LevelCrossings;
    sound.update(audio, 104, 0.04, eye, camera, town([]), null, NIGHT, rails(true, 0.4));
    expect(s[bells]).toBe(2);
    expect(s[bells + 1]).toBeCloseTo(Math.hypot(20, 20) - 5, 4);
    expect(s[bells + 2]).toBeCloseTo(Math.SQRT1_2, 2);
    expect(s[bells + 3]).toBeCloseTo(4, 5);
    expect(s[bells + 4]).toBe(0);
    expect(s[bells + PER.bell]).toBe(0);
    sound.update(audio, 112, 0.04, eye, camera, town([]), null, NIGHT, rails(true, 1));
    expect(s[bells + 4]).toBe(1);
    sound.update(audio, 151, 0.04, eye, camera, town([]), null, NIGHT, rails(false, 0.9));
    expect(s[bells]).toBe(0);
    // more of them than voices: the nearest; and one with nothing but lanes over it has no bell
    const many = { ...rails(true, 1), list: [{ x: 40, z: 190, deep: 5 }, { x: 150, z: 40, deep: 5 }, { x: 40, z: 30, deep: 5, still: true }, { x: 40, z: 60, deep: 5 }] } as unknown as LevelCrossings;
    sound.update(audio, 152, 0.04, eye, camera, town([]), null, NIGHT, many);
    expect([s[bells], s[bells + PER.bell]]).toEqual([4, 2]);
  });
});
