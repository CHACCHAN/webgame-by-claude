import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Near } from '../city/CityStream';
import { bladeOf, hullOf } from '../city/things/hulls';
import { BAR_UP, KINDS, THING, type ThingName } from '../city/things/kinds';
import { knock, loudness } from '../city/things/knocks';
import { LOOKS_OF } from '../city/things/looks';
import { pack, readParts, type Shapes } from '../city/things/shapes';
import type { Around } from '../city/things/Shoves';
import { OFF, Things } from '../city/things/Things';
import { BODIES, REC, ROOM } from '../city/things/ThingsView';
import type { Vehicle } from '../city/traffic/TownLife';
import type { Car } from '../city/traffic/Traffic';
import type { Rolling } from '../city/traffic/Trains';
import { GROUP_CAR, GROUP_GROUND, GROUP_THING, GROUP_WALL, PHYSICS_DT, RAPIER, groups, initRapier } from '../vehicle/PhysicsWorld';

const MODEL = new URL('../../../public/models/things/things.glb', import.meta.url);

/** half its sides (m), its weight (kg), how high its middle is */
type Rider = readonly [half: readonly [number, number, number], kg: number, up: number];
const CAR: Rider = [[0.9, 0.36, 2.25], 1500, 0.52], BIKE: Rider = [[0.33, 0.45, 1.02], 250, 0.6], TANK: Rider = [[1.62, 0.65, 3.6], 44000, 0.95], TRAIN: Rider = [[1.4, 1.7, 9.8], 30000, 2], ROACH: Rider = [[0.55, 0.3, 0.9], 300, 0.4];
/** kind, m to the left, m ahead, which way it faces, m up */
type Put = readonly [ThingName, number, number, number?, number?, number?];

describe.skipIf(!existsSync(MODEL))('the loose things of the streets under vehicles', () => {
  let shapes: Shapes;
  beforeAll(async () => {
    await initRapier();
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(readFileSync(MODEL)).buffer, '');
    shapes = pack(readParts(g.scene));
  });

  /** a flat street with things in it, and a vehicle that rolls along it (+z) at v m/s: the player's own, or somebody else's (another player's, the town's) while the own stands 12 m aside */
  function street(puts: readonly Put[], [half, kg, up]: Rider, v: number, { z0 = -9, wall = NaN, who = 'own' as 'own' | 'peer' | 'traffic' | 'rails' } = {}) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), n = 30, verts: number[] = [], idx: number[] = [];
    world.timestep = PHYSICS_DT;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) verts.push((i - n / 2) * 9 + 0.7, 0, (j - n / 2) * 9 + 1.1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(verts), Uint32Array.from(idx)).setCollisionGroups(groups(GROUP_GROUND, GROUP_CAR | GROUP_THING)).setFriction(0.9));
    if (!Number.isNaN(wall)) world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from([-30, -1, wall, 30, -1, wall, 30, 8, wall, -30, 8, wall]), Uint32Array.from([0, 1, 2, 0, 2, 3])).setCollisionGroups(groups(GROUP_WALL, GROUP_CAR | GROUP_THING)));
    const picture = { width: 8, height: 8 } as unknown as ImageBitmap, things = new Things({ shapes, colour: picture, surface: picture }, { detail: 3, shadows: false });
    things.add({ key: 't', x: -64, z: -64, data: { loose: Float32Array.from(puts.flatMap(([k, x, z, turn = 0, lift = 0, look = 0]) => [THING[k], look, x + 64, lift, z + 64, turn, 0, 0, 7, 0, 1, lift])) } } as unknown as Near);
    // (it rolls level, held by nothing but what it runs into)
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setGravityScale(0).setTranslation(0, up, z0).setLinvel(0, 0, v).setCanSleep(false));
    body.setEnabledRotations(false, true, false, true);
    world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setMass(kg).setCollisionGroups(groups(GROUP_CAR, GROUP_WALL)), body);
    const root = new THREE.Object3D(), vehicle = { root, spec: {}, shade: [{ node: root, center: new THREE.Vector3(), half: new THREE.Vector3(...half) }] } as unknown as Vehicle, heard: number[] = [];
    const aside = new THREE.Object3D(), mine = { root: aside, spec: {}, shade: [{ node: aside, center: new THREE.Vector3(), half: new THREE.Vector3(0.9, 0.36, 2.25) }] } as unknown as Vehicle, parked = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setGravityScale(0).setTranslation(12, 0.52, 0));
    aside.position.set(12, 0.52, 0), world.createCollider(RAPIER.ColliderDesc.cuboid(0.9, 0.36, 2.25).setMass(1500).setCollisionGroups(groups(GROUP_CAR, GROUP_WALL)), parked);
    const bus = { x: 0, y: 0, z: z0, v, vx: 0, vz: 0, heading: 0, pitch: 0, kind: { length: 2 * half[2], width: 2 * half[0] }, build: { height: 1.5 } } as unknown as Car, carriage = bus as unknown as Rolling;
    const around: Around = {
      world, surface: () => 0, vehicles: () => (who === 'own' ? [vehicle] : who === 'peer' ? [mine, vehicle] : [mine]), own: () => (who === 'own' ? vehicle : mine), body: () => (who === 'own' ? body : parked),
      cars: () => (who === 'traffic' ? [bus] : []), trains: () => (who === 'rails' ? [carriage] : []), heard: (_k, _l, _kg, hard) => void heard.push(hard),
    };
    things.meet(around);
    const eye = new THREE.Vector3(0, 3, -10), was = new THREE.Vector3(0, up, z0), now = was.clone();
    const s = { things, body, parked, heard, eye, time: 0, top: 0, low: 0, high: 0, most: 0, put: (i: number) => things.tiles.get('t')!.mine![i], run };
    // whatever is written into the pictures the graphics card reads the things from is sent there too
    const { view } = things, { recordTexture: r, moveTexture: m } = view as unknown as Record<'recordTexture' | 'moveTexture', THREE.Texture>, kept = [view.records.slice(), view.moves.slice()], sent = [0, 0];
    const watched = () => [view.records, view.moves].forEach((a, k) => {
      const { version } = k ? m : r, was = kept[k];
      let at = 0;
      if (version === sent[k]) while (at < a.length && a[at] === was[at]) at++;
      else was.set(a), (sent[k] = version), (at = a.length);
      if (at < a.length) expect.fail(`${k ? 'move' : 'record'} ${Math.floor(at / 16)}, number ${at % 16} written and not sent`);
    });
    let left = 0;
    root.position.copy(was), things.update(0, eye), watched();
    /** `seconds` of the game at 60 frames a second; `still`: paused, or the photo mode */
    function run(seconds: number, still = false) {
      for (let f = 0; f < Math.round(seconds * 60); f++) {
        if (!still) {
          (left += 1 / 60), (s.time += 1 / 60);
          for (; left >= PHYSICS_DT - 1e-9; left -= PHYSICS_DT) was.copy(body.translation()), things.step(PHYSICS_DT), world.step(), now.copy(body.translation());
        }
        (things.alpha = still ? 1 : left / PHYSICS_DT), root.position.lerpVectors(was, now, things.alpha), ((bus as { z: number }).z = root.position.z);
        things.update(s.time, eye);
        s.most = Math.max(s.most, things.shoves!.count.bodies);
        watched();
        for (const p of (things.shoves as unknown as { slots: { s: number; moving: boolean; lean: unknown; rigid: RAPIER.RigidBody }[] }).slots) if (p.s >= 0 && p.moving && !p.lean) {
          const u = p.rigid.linvel(), t = p.rigid.translation();
          (s.top = Math.max(s.top, Math.hypot(u.x, u.y, u.z))), (s.low = Math.min(s.low, t.y)), (s.high = Math.max(s.high, t.y));
        }
      }
      return s;
    }
    return s;
  }
  const speed = (s: { body: RAPIER.RigidBody }) => { const v = s.body.linvel(); return Math.hypot(v.x, v.z); };
  const row = (n: number, by: number, turn = 0): Put[] => Array.from({ length: n }, (_, i) => ['bicycle', (i - (n - 1) / 2) * by, 0, turn, 0, i]);

  it('have a hull for every look, as large as they are', () => {
    const bad: string[] = [];
    LOOKS_OF.forEach((looks, k) => looks.forEach((_, n) => {
      const h = hullOf(shapes, k, n), made = new RAPIER.ConvexPolyhedron(h).intoRaw() as { free(): void } | undefined, high = Math.max(...Array.from(h).filter((_v, i) => i % 3 === 1));
      if (!made) bad.push(`${KINDS[k].id} ${n}: no volume`);
      else made.free();
      if (high > KINDS[k].size[1] * 1.03 || high < KINDS[k].size[1] * (k === THING.net ? 0.2 : k === THING.bar || k === THING.pot ? 0.4 : 0.7)) bad.push(`${KINDS[k].id} ${n}: ${high.toFixed(2)} m high`);
    }));
    expect(bad).toEqual([]);
    expect(new RAPIER.ConvexPolyhedron(bladeOf(0.9, 0.36, 2.25)).intoRaw()).toBeTruthy();
  });

  it('do not stir when somebody drives past, however fast', () => {
    for (const [who, v] of [[CAR, 6], [CAR, 25], [BIKE, 14], [TANK, 12], [TRAIN, 20]] as const) {
      // (a hand's breadth beside its side; a stack, a bar on its two cones)
      const d = who[0][0] + 0.12, s = street([...Array.from({ length: 6 }, (_, i): Put => ['bicycle', d + 0.92, i * 0.7, Math.PI / 2]), ['crate', -d - 0.24, 1], ['crate', -d - 0.24, 1, 0.05, 0.314], ['cone', -d - 0.2, 3], ['cone', -d - 0.2, 4.5], ['bar', -d - 0.2, 3.75, Math.PI / 2, BAR_UP]], who, v, { z0: -who[0][2] - 4 }).run(24 / v + 0.6);
      expect(speed(s)).toBeCloseTo(v, 3);
      expect(s.things.lie.size, `at ${v} m/s`).toBe(0);
      expect(s.most).toBeGreaterThan(0);
      expect(s.things.shoves!.count.hits).toBe(0);
    }
  });

  it('fly aside, come to rest on the ground, and give their bodies back', () => {
    for (const [k, v] of [['cone', 14], ['bicycle', 9], ['sack', 12], ['pot', 15], ['lit', 11], ['flag', 9], ['keg', 25]] as const) {
      const s = street([[k, 0.2, 0, 0.6]], CAR, v).run(9), i = s.put(0), { things } = s, kg = KINDS[THING[k]].kg;
      expect(things.off[i], k).toBe(OFF.moved);
      expect(Math.hypot(things.x[i], things.z[i]), k).toBeGreaterThan(0.6);
      expect(s.top, k).toBeLessThan(1.3 * v + 4), expect(s.low, k).toBeGreaterThan(-0.12), expect(s.high, k).toBeLessThan(4.5);
      expect(things.shoves!.count.bodies, k).toBe(0);
      expect(things.view.records[i * ROOM + REC.body]).toBe(0);
      expect(s.heard.length, k).toBeGreaterThan(0);
      // the heavier it is the more the car feels it, and never more than the two would share
      expect(v - speed(s), k).toBeGreaterThan(0), expect(v - speed(s), k).toBeLessThan((2.2 * v * kg) / 1500 + 0.2);
    }
  });

  it('are felt by who runs into them: a cone hardly, a row of bicycles well, by a tank not at all', () => {
    const lost = (puts: readonly Put[], who: Rider, v = 10) => v - speed(street(puts, who, v).run(4));
    const cone = lost([['cone', 0, 0]], CAR), many = lost(row(10, 0.62, Math.PI / 2).map(([k, x, , t, u, l]): Put => [k, 0, x + 3, t, u, l]), CAR);
    expect(cone).toBeLessThan(0.15);
    expect(many).toBeGreaterThan(0.5), expect(many).toBeLessThan(2);
    const [bike, tank, train] = [BIKE, TANK, TRAIN].map((who) => lost(row(8, 0.62), who));
    expect(bike).toBeGreaterThan(0.2), expect(bike).toBeLessThan(4);
    expect(tank).toBeLessThan(0.2), expect(train).toBeLessThan(0.2);
  });

  it('are knocked over by other players and by the town’s own cars as well, which costs nobody anything', () => {
    for (const who of ['peer', 'traffic'] as const) {
      const s = street([['cone', 0.2, 0], ['bicycle', -0.4, 1.5, 0.5], ['cone', 9, 0]], CAR, 9, { who }).run(6), { things } = s, v = s.parked.linvel(), at = s.parked.translation();
      expect([0, 1, 2].map((i) => things.off[s.put(i)]), who).toEqual([OFF.moved, OFF.moved, OFF.home]);
      expect(Math.hypot(things.x[s.put(0)], things.z[s.put(0)]), who).toBeGreaterThan(0.6);
      expect(s.heard.length, who).toBeGreaterThan(0), expect(s.low, who).toBeGreaterThan(-0.12), expect(s.top, who).toBeLessThan(16);
      expect(speed(s)).toBeCloseTo(9, 3), expect([v.x, v.y, v.z, at.x, at.z].map((q) => +q.toFixed(4))).toEqual([0, 0, 0, 12, 0]), expect(things.shoves!.count.felt).toBe(0);
    }
  });

  it('are swept off the rails by a train of the town, and what stands beside them stays', () => {
    const s = street([['bicycle', 0.3, 0, 1.2], ['crate', -0.5, 0.8], ['bicycle', 2.9, 0.5, 0.1], ['cone', -1.9, 1]], TRAIN, 14, { who: 'rails', z0: -30 }).run(7), { things } = s;
    expect([0, 1, 2, 3].map((i) => things.off[s.put(i)])).toEqual([OFF.moved, OFF.moved, OFF.home, OFF.home]);
    expect(Math.hypot(things.x[s.put(0)] - 0.3, things.z[s.put(0)])).toBeGreaterThan(1.5);
    expect(s.heard.length).toBeGreaterThan(0), expect(s.low).toBeGreaterThan(-0.12), expect(s.top).toBeLessThan(25), expect(speed(s)).toBeCloseTo(14, 3);
  });

  it('are never thrown about by being caught, nor more than there are bodies for', () => {
    const wall = street([['bicycle', 0, 0, 1.5], ['pot', 0.6, 0], ['bucket', -0.6, 0], ['crate', 0.2, -0.5]], CAR, 10, { wall: 0.6 }).run(5);
    expect(wall.top).toBeLessThan(20), expect(wall.high).toBeLessThan(3), expect(wall.low).toBeGreaterThan(-0.15);
    const kinds: ThingName[] = ['bicycle', 'pot', 'crate', 'sack', 'board', 'bucket', 'cone', 'bin'], many = street(Array.from({ length: 90 }, (_, i): Put => [kinds[i % 8], ((i * 7) % 11) * 0.55 - 2.75, Math.floor(i / 5) * 0.9, i]), CAR, 10).run(5);
    expect(many.most).toBeLessThanOrEqual(BODIES), expect(many.top).toBeLessThan(22), expect(many.low).toBeGreaterThan(-0.15), expect(speed(many)).toBeGreaterThan(8);
    // (as fast as anything there is: Mach 1)
    const fast = street([...row(3, 0.5).map(([, x]): Put => ['cone', x, 0]), ['bicycle', 0, 2, 0.4]], ROACH, 340, { z0: -60 }).run(2);
    expect(fast.top).toBeLessThan(110), expect(fast.high).toBeLessThan(6), expect(fast.things.lie.size).toBe(4);
  });

  it('fall with what they stood on, and hang on while it stands', () => {
    // a stack hit at its foot
    const s = street([0, 1, 2, 3].map((i): Put => ['crate', 0, 0, 0.1 * i, 0.314 * i, 3]), CAR, 8).run(7);
    for (const i of [0, 1, 2, 3]) expect(s.things.y[s.put(i)], `crate ${i}`).toBeLessThan(0.75), expect(s.things.off[s.put(i)]).toBe(OFF.moved);
    // the bar comes down with its cone; the one further on keeps its place
    const b = street([['cone', 0, 0], ['cone', 1.5, 0], ['cone', 3, 0], ['cone', 4.5, 0], ['bar', 0.75, 0, 0, BAR_UP], ['bar', 3.75, 0, 0, BAR_UP]], BIKE, 9).run(6);
    expect(b.things.off[b.put(4)]).toBe(OFF.moved), expect(b.things.y[b.put(4)]).toBeLessThan(0.2);
    expect(b.things.off[b.put(5)]).toBe(OFF.home);
    // a net that somebody drove through lies there, off its bags
    const n = street([['net', 0, 0], ['sack', 0, 0], ['sack', 0.5, 0.1]], CAR, 9).run(6), i = n.put(0);
    expect(n.things.look[i]).toBeGreaterThan(1), expect(n.things.off[i]).toBe(OFF.moved), expect(n.things.y[i]).toBeLessThan(0.1);
  });

  it('stay where they are when somebody is put down before them, however near that is', () => {
    const jump = (who: 'own' | 'peer', told: boolean) => {
      const s = street([['cone', 0, 0], ['sack', 0.5, 0.6], ['bicycle', -0.4, 1]], CAR, 0, { z0: -8, who }).run(0.2), { things, body } = s, { around } = things.shoves as unknown as { around: Around }, v = around.vehicles().at(-1)!;
      body.setTranslation({ x: 0, y: CAR[2], z: -3.6 }, true), v.root.position.set(0, CAR[2], -3.6);
      if (told) things.shoves!.putDown(v);
      s.run(0.5);
      return things.lie.size;
    };
    expect([jump('own', true), jump('peer', true)]).toEqual([0, 0]);
    // (it is the word that does it: 4 m in a frame are 260 m/s)
    expect(jump('peer', false)).toBeGreaterThan(0);
  });

  it('bend and come up again where they are bolted to the road', () => {
    const s = street([['post', 0, 0], ['post', 2.4, 0]], CAR, 4), { things } = s, i = s.put(0);
    let deep = 0;
    for (let k = 0; k < 300; k++) {
      s.run(1 / 60);
      const o = things.view.records[i * ROOM + REC.body];
      if (o) deep = Math.max(deep, 2 * Math.acos(Math.min(1, Math.abs(things.view.moves[(o - 1) * 16 + 7]))));
    }
    expect(deep).toBeGreaterThan(1.2), expect(speed(s)).toBeCloseTo(4, 3);
    expect(things.off[i]).toBe(OFF.home), expect(things.off[s.put(1)]).toBe(OFF.home), expect(things.lie.size).toBe(0);
  });

  it('stand still while the game does, and stand in their places again when nobody has seen them for a while', () => {
    const s = street([['bicycle', 0.1, 0, 1], ['cone', -0.5, 0.4], ['crate', 0.6, 0]], CAR, 9).run(1.25), { things } = s, at = () => [0, 1, 2].map((i) => [things.x[s.put(i)], things.y[s.put(i)], things.z[s.put(i)]]);
    // the photo mode in the middle of it: no step, no time
    s.run(0.05, true);
    const held = at(), moves = things.view.moves.slice(), lying = things.lie.size;
    s.run(1.5, true);
    expect(at()).toEqual(held), expect([...things.view.moves]).toEqual([...moves]);
    expect(lying).toBe(3), expect(things.shoves!.count.moving).toBeGreaterThan(0);
    s.run(8);
    const lies = at();
    expect(lies).not.toEqual(held);
    // seen: they stay where they fell
    s.run(20);
    expect(at()).toEqual(lies), expect(things.lie.size).toBe(3);
    // out of sight, but not for long
    s.eye.set(0, 3, -118), s.run(6);
    expect(things.lie.size).toBe(3);
    s.eye.set(0, 3, -10), s.run(1), s.eye.set(0, 3, -118), s.run(10);
    expect(things.lie.size).toBe(3);
    s.run(6);
    expect(things.lie.size).toBe(0), expect(at().map(([x, y, z]) => [+x.toFixed(3), y, +z.toFixed(3)])).toEqual([[0.1, 0, 0], [-0.5, 0, 0.4], [0.6, 0, 0]]);
  });

  it('are in their places when the time of day changes, and forgotten with their tile', () => {
    const s = street([['bicycle', 0.1, 0, 1], ['bucket', -0.4, 0.4]], CAR, 9).run(1.3), { things } = s, free = (things as unknown as { free: number[] }).free.length;
    expect(things.lie.size).toBe(2);
    things.dress({ night: 1, rain: 0 });
    expect(things.lie.size).toBe(0), expect(things.shoves!.count).toBeTruthy();
    s.run(0.5);
    s.eye.set(0, 3, -900), s.run(0.1);
    expect(things.lie.size).toBe(0), expect(things.tiles.get('t')!.mine).toBeNull();
    expect((things as unknown as { free: number[] }).free.length).toBe(free + 2);
    expect(things.shoves!.count.bodies).toBe(0);
  });

  it('knock: short, never silent, never louder than they should', () => {
    for (let made = 0; made < 10; made++) {
      const a = knock(made, 1, 44100), b = knock(made, 2, 44100);
      expect(a.length / 44100).toBeLessThan(1), expect(a.every(Number.isFinite)).toBe(true);
      expect(Math.max(...a.map(Math.abs))).toBeCloseTo(1, 3), expect(Math.abs(a[a.length - 1])).toBeLessThan(0.01);
      expect(a.some((v, i) => Math.abs(v - b[i]) > 0.05)).toBe(true);
    }
    expect(loudness(2.7, 2)).toBeLessThan(loudness(18, 2)), expect(loudness(18, 2)).toBeLessThan(loudness(18, 9)), expect(loudness(5000, 90)).toBe(1);
  });
});
