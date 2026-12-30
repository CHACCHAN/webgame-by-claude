// bun --smol tools/city/halc-north-support.ts
// The bottoms of the loose stands on the emitted stone, including
// front feet of sandwich boards that may land on the adjacent grade.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildNear } from '../../src/game/city/build';
import { decodeSheet, type CityIndex } from '../../src/game/city/format';
import { edge } from '../../src/game/city/halcParts';
import { halcStands } from '../../src/game/city/halcStands';
import { landmarksOf } from '../../src/game/city/landmarks';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { standing } from '../../src/game/city/things/Things';
import { AT, KINDS, PUT, type ThingName } from '../../src/game/city/things/kinds';
import { LOOKS_OF } from '../../src/game/city/things/looks';
import { CORNER, readParts } from '../../src/game/city/things/shapes';
import { lifeOf } from '../../src/game/city/towns';
import { surface } from './halc-surface';

const dir = 'public/city/shinjuku/';
const index = JSON.parse(readFileSync(dir + 'index.json', 'utf8')) as CityIndex;
const towns = index.towns.map(t => lifeOf(t.name));
const boards = { ...boardsOf(index), marks: landmarksOf(dir) };
const sheet = withStations(decodeSheet(gunzipSync(readFileSync(dir + '-3_1.bin'))));
const tile = sheet.tiles[11]!, ring = tile.buildings[14].ring.map(p => p / 100);
const move = halcStands([-1152, 768], tile)!;
const before = structuredClone(sheet);
before.tiles[11]!.buildings[14].roofs[3].ring[0]++;
const draw = (s: typeof sheet) => buildNear(s, 11, t => towns[t] ?? .3, undefined, boards, true, true, true)!;
const next = draw(sheet), a = next.loose!, b = draw(before).loose!;
assert.equal(a.length, b.length);
const glb = new Uint8Array(readFileSync('public/models/things/things.glb'));
const scene = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.buffer, '');
const parts = new Map(readParts(scene.scene).map(p => [p.name, p.corners]));
const near = (l: number, r: number, m: number, n: number) => l < -1024 && r > -1089 && m < 840 && n > 795;
const stone = surface(next.solids, -1152, near), paving = surface(next.ground, -1152, near);
const pt = new THREE.Vector3(), q = new THREE.Quaternion();
let count = 0;
for (let i = 0; i < a.length; i += PUT) {
  const kind = a[i + AT.kind], k = KINDS[kind], looks = LOOKS_OF[kind];
  const to = move.move(k.id as ThingName, b[i + AT.x], b[i + AT.z]);
  if (!to) continue;
  assert(Math.hypot(a[i + AT.x] - to.x, a[i + AT.z] - to.z) < .0001, 'Move group rolled back');
  count++;
  const f = edge(ring, to.support ? 6 : 10), look = looks[a[i + AT.look] % looks.length];
  standing(a[i + AT.turn], a[i + AT.pitch], k.rolls ? 0 : a[i + AT.roll], q);
  for (let level = 0; level <= 2; level++) {
    const all = look.parts.flatMap(p => [parts.get(p + '-' + level), parts.get(p + '-' + level + '-thin')])
      .filter((x): x is Float32Array => !!x);
    assert(all.length);
    let bottom = Infinity, wall = Infinity, sink = Infinity, rise = -Infinity, onStone = 0, onGround = 0;
    for (const p of all) for (let j = 0; j < p.length; j += CORNER) bottom = Math.min(bottom, p[j + 1]);
    for (const p of all) for (let j = 0; j < p.length; j += CORNER) {
      pt.fromArray(p, j).multiplyScalar(a[i + AT.scale]).applyQuaternion(q);
      const x = pt.x + a[i + AT.x], z = pt.z + a[i + AT.z];
      wall = Math.min(wall, (x - f.bx) * f.nx + (z - f.bz) * f.nz);
      // Keep the lowest eight millimetres of the mesh. Subtract only
      // the original stack height, not the total height of the prop.
      if (p[j + 1] > bottom + .008) continue;
      const stoneY = stone(x - 1152, z + 768), ground = paving(x - 1152, z + 768);
      const delta = pt.y + a[i + AT.y] - a[i + AT.lift] - Math.max(stoneY, ground);
      if (stoneY > ground) onStone++;
      else onGround++;
      sink = Math.min(sink, delta);
      rise = Math.max(rise, delta);
    }
    const label = [i / PUT, k.id, level].join('/');
    assert(sink > -.01 && rise < .01 && onStone + onGround > 0, 'Support ' + label);
    assert(wall > (to.support ? .19 : .02), 'Wall ' + label);
    console.log(to.support ? 'west' : 'north', i / PUT, k.id, level, a[i + AT.when],
      onStone, onGround, ...[sink, rise, wall].map(x => +x.toFixed(5)));
  }
}
assert.equal(count, 25);
