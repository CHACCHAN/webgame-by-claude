import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nextGrain } from '../../render/grain';
import { PeopleView, type PeopleFiles } from './PeopleView';
import { readFigures } from './figures';
import type { Person } from './gait';
import { lookOf } from './looks';
import { KIND, MODE } from './told';

const figures = readFigures(new Uint8Array(gunzipSync(readFileSync(new URL('../../../../public/models/people/people.bin', import.meta.url)))));
const picture = { width: 2048, height: 1504, close() {} } as unknown as ImageBitmap;
const made = (shadows = true) => {
  const view = new PeopleView({ figures, cloth: picture, dye: picture } satisfies PeopleFiles, { shadows });
  view.dress({ night: 1, rain: 0 });
  return view;
};
let id = 100;
const at = (x: number, z: number, more: Partial<Person> = {}): Person => ({ id: (id += 4), kind: KIND.casual, look: lookOf(id, KIND.casual), x, y: 0, z, heading: 0, speed: 1.3, mode: MODE.walk, head: 0, there: 1, far: Math.hypot(x, z), drawn: null, ...more });
/** a camera at the origin that looks along +z */
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3000);
camera.position.set(0, 1.4, 0), camera.lookAt(0, 1.4, 10), camera.updateMatrixWorld(true);
/** the records a batch draws, 24 numbers each */
const records = (view: PeopleView, name: string) => {
  const m = view.group.children.find((c) => c.name === name) as THREE.Mesh<THREE.InstancedBufferGeometry>, a = m.geometry.getAttribute('manAt') as THREE.InterleavedBufferAttribute, n = m.visible ? m.geometry.instanceCount : 0;
  return Array.from({ length: n }, (_, i) => Array.from((a.data.array as Float32Array).subarray(24 * i, 24 * (i + 1))));
};
const LEVELS = ['people-0', 'people-1', 'people-2', 'people-3'];

describe('how the people are drawn', () => {
  it('puts a figure and its shadows on the service step without moving the traveller or a passer-by', () => {
    const view = made(), door = at(-1520.20,322.14,{ y: 35.65, far: 4 }), lane = at(-1521,322,{ y: 35.4, far: 4 });
    view.update([door,lane], 1000, 1/60, undefined);
    expect(records(view, 'people-0')[0][1]).toBeCloseTo(door.y, 4);
    door.x = -1519.65;
    view.update([door,lane], 1000 + 1/60, 1/60, undefined);
    for (const name of ['people-0','people-shadow','people-ground']) {
      const [p,q] = records(view, name);
      expect(p[1]).toBeCloseTo(35.78, 4);
      expect(p[17]).toBeCloseTo(35.65, 4);
      expect(q[1]).toBeCloseTo(lane.y, 4);
    }
    expect(door.y).toBe(35.65);
    view.dispose();
  });

  it('shows all of somebody at any distance: what one level leaves out the next one has', () => {
    const view = made();
    for (let z = 1.5; z < 149; z += 0.37) {
      const p = at(0, z);
      view.update([p], 1000, 1 / 60, camera);
      const parts = LEVELS.flatMap((n) => records(view, n)).map((r) => [r[7], r[23]]).sort((a, b) => a[0] - b[0]);
      expect(parts.length, `${z} m`).toBeGreaterThan(0);
      expect(parts.length, `${z} m`).toBeLessThan(3);
      expect(parts[0][0]).toBe(0);
      expect(parts.at(-1)![1]).toBe(1);
      if (parts.length === 2) expect(parts[0][1]).toBe(parts[1][0]);
    }
    // … and beyond the last one nobody
    view.update([at(0, 171)], 1000, 1 / 60, camera);
    expect(view.count.drawn).toBe(0);
  });

  it('fades somebody in and out only where frames are gathered: elsewhere he is there or not, never chequered', () => {
    const view = made(), p = at(0, 153), coming = at(1, 20, { there: 0.4 }), here = at(2, 20, { there: 0.6 }), whole = () => LEVELS.flatMap((n) => records(view, n)).map((r) => [r[7], r[23]]);
    view.update([p, coming, here], 1000, 1 / 60, camera);
    expect(whole()).toEqual([[0, 1], [0, 1]]);
    // … and does not come and go with every step at the edge: he goes at 160 m and comes at 150 m
    for (const [far, seen] of [[159, 1], [161, 0], [158, 0], [151, 0], [149, 1], [155, 1]]) {
      (p.z = p.far = far), view.update([p], 1000, 1 / 60, camera);
      expect(view.count.drawn, `${far} m`).toBe(seen);
    }
    nextGrain(true);
    (p.z = p.far = 157), view.update([p, coming], 1000, 1 / 60, camera);
    expect(whole().length).toBe(2);
    expect(whole().some(([lo, hi]) => lo > 0 && lo < 1 && hi === 1)).toBe(true);
    expect(whole().some(([, hi]) => Math.abs(hi - 0.4) < 1e-6)).toBe(true);
    nextGrain(false);
  });

  it('draws who is in the picture, and lets who stands beside it throw his shadow into it', () => {
    nextGrain(true);
    const view = made(), ahead = at(0, 20), beside = at(-20, 12), behind = at(0, -20), going = at(1, 20, { there: 0.4 }), gone = at(2, 20, { there: 0 });
    view.update([ahead, beside, behind, going, gone], 1000, 1 / 60, camera);
    expect(view.count.drawn).toBe(2);
    expect(records(view, 'people-shadow').map((r) => r[0])).toEqual([0]);
    view.update([at(-14.5, 12)], 1000, 1 / 60, camera);
    expect([view.count.drawn, view.count.casters]).toEqual([0, 1]);
    nextGrain(false);
    // (whom nobody has seen yet costs nothing)
    expect(behind.drawn).toBeNull();
    expect(ahead.drawn).not.toBeNull();
  });

  it('has room for a crowd: who does not fit into a level is drawn a coarser one', () => {
    const view = made(), crowd = Array.from({ length: 500 }, (_, i) => at((i % 25) * 0.2 - 2.4, 4 + Math.floor(i / 25) * 0.2));
    view.update(crowd, 1000, 1 / 60, camera);
    expect(view.count.drawn).toBe(500);
    expect(new Set(LEVELS.flatMap((n) => records(view, n)).map((r) => `${r[0]} ${r[2]}`)).size).toBe(500);
    expect(view.count.levels[0]).toBeLessThanOrEqual(24);
  });

  it('draws the nearest of a crowd finest, wherever they stand in the list', () => {
    const view = made(), crowd = Array.from({ length: 60 }, (_, i) => at(((i % 6) - 2.5) * 0.7, 9 - Math.floor(i / 6) * 0.7)), first = () => records(view, 'people-0').map((r) => Math.hypot(r[0], r[2]));
    view.update(crowd, 1000, 1 / 60, camera);
    const seen = LEVELS.flatMap((n) => records(view, n)).map((r) => Math.hypot(r[0], r[2])).sort((a, b) => a - b), fine = first();
    expect(fine.length).toBeGreaterThan(12);
    expect(fine.length).toBeLessThanOrEqual(24);
    // … nobody nearer than the farthest of them is without a place there
    expect(new Set(fine).size).toBe(new Set(seen.filter((d) => d <= Math.max(...fine) + 1e-6)).size);
    // … whoever is near stays whole in it, and it reaches out again once they have gone
    expect(records(view, 'people-0').filter((r) => Math.hypot(r[0], r[2]) < Math.max(...fine) - 2.05).every((r) => r[7] === 0 && r[23] === 1)).toBe(true);
    const few = [crowd[0], crowd[59]];
    for (let i = 0; i < 240; i++) view.update(few, 1000, 1 / 60, camera);
    expect(first().length).toBe(2);
  });

  it('opens umbrellas in the rain and closes them again', () => {
    const view = made(), some = Array.from({ length: 40 }, (_, i) => at((i % 8) - 3.5, 8 + Math.floor(i / 8)));
    view.update(some, 1000, 1 / 60, camera);
    expect(records(view, 'people-umbrellas').length).toBe(0);
    view.dress({ night: 1, rain: 1 });
    view.update(some, 1001, 1 / 60, camera);
    const up = some.filter((p) => view.looks[p.look].umbrella).length;
    expect(up).toBeGreaterThan(20);
    expect(records(view, 'people-umbrellas').length).toBe(up);
    expect(records(view, 'people-umbrellas-clear').length).toBe(some.filter((p) => view.looks[p.look].umbrella === 1).length);
    view.dress({ night: 1, rain: 0 });
    view.update(some, 1002, 1 / 60, camera);
    expect(records(view, 'people-umbrellas').length).toBe(0);
  });

  it('lets nothing move while the clock stands', () => {
    const view = made(), some = [at(0, 6), at(1, 6, { speed: 0, mode: MODE.wait }), at(-1, 6, { speed: 0, mode: MODE.talk })];
    for (let k = 0; k < 90; k++) view.update(some, 1000 + k / 60, 1 / 60, camera);
    const was = records(view, 'people-0');
    for (let k = 0; k < 30; k++) view.update(some, 1000 + 89 / 60, 0, camera);
    // (but for the way since the frame before, which is none now: `both` in `PeopleView.ts` has it over 4096)
    const own = (v: number) => v % 4096, way = (v: number) => Math.floor(v / 4096) - 2047, still = (r: number[]) => [...r.slice(0, 12), own(r[12]), ...r.slice(13, 16), own(r[22]), r[23]];
    expect(records(view, 'people-0').map(still)).toEqual(was.map(still));
    for (const r of records(view, 'people-0')) expect([r[16] - r[0], r[17] - r[1], r[18] - r[2], r[20], r[21], way(r[12]), way(r[22])]).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});
