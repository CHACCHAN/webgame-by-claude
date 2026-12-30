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
const east = withStations(decodeSheet(gunzipSync(readFileSync(dir + '-2_1.bin'))));
const right = buildNear(east, 8, t => towns[t] ?? .3, undefined, boards, true, true, true)!;
const near = (l: number, r: number, m: number, n: number) => l < -985 && r > -1089 && m < 840 && n > 795;
const stone = surface(next.solids, -1152, near);
const westPaving = surface(next.ground, -1152, near), eastPaving = surface(right.ground, -1024, near);
const pt = new THREE.Vector3(), q = new THREE.Quaternion(), north = edge(ring, 10);
let stands = 0, moved = 0, rank = 0;
for (const [origin, list] of [[-1152, a], [-1024, right.loose!]] as const) {
  for (let i = 0; i < list.length; i += PUT) {
    const kind = list[i + AT.kind], k = KINDS[kind], looks = LOOKS_OF[kind];
    const x0 = list[i + AT.x], z0 = list[i + AT.z];
    let side = 'east';
    if (origin === -1152) {
      const to = move.move(k.id as ThingName, b[i + AT.x], b[i + AT.z]);
      if (!to) continue;
      assert(Math.hypot(x0 - to.x, z0 - to.z) < .0001, 'Move group rolled back');
      side = to.support ? 'west' : (x0 - north.bx) * north.nx + (z0 - north.bz) * north.nz < 1.23 ? 'north' : 'kerb';
      if (side === 'kerb') moved++;
      else stands++;
    } else {
      const u = (x0 + 128 - north.bx) * north.rx + (z0 - north.bz) * north.rz;
      const d = (x0 + 128 - north.bx) * north.nx + (z0 - north.bz) * north.nz;
      if ((k.id !== 'bicycle' && k.id !== 'mama') || u < 0 || u > 31 || d < 1.23 || d > 3.2) continue;
      rank++;
    }
    const f = side === 'west' ? edge(ring, 6) : north, look = looks[list[i + AT.look] % looks.length];
    standing(list[i + AT.turn], list[i + AT.pitch], k.rolls ? 0 : list[i + AT.roll], q);
    for (let level = 0; level <= 2; level++) {
      const all = look.parts.flatMap(p => [parts.get(p + '-' + level), parts.get(p + '-' + level + '-thin')])
        .filter((x): x is Float32Array => !!x);
      assert(all.length);
      let bottom = Infinity, wall = Infinity, sink = Infinity, rise = -Infinity, onStone = 0, onGround = 0;
      for (const p of all) for (let j = 0; j < p.length; j += CORNER) bottom = Math.min(bottom, p[j + 1]);
      for (const p of all) for (let j = 0; j < p.length; j += CORNER) {
        pt.fromArray(p, j).multiplyScalar(list[i + AT.scale]).applyQuaternion(q);
        const x = pt.x + x0 + origin + 1152, z = pt.z + z0;
        wall = Math.min(wall, (x - f.bx) * f.nx + (z - f.bz) * f.nz);
        // Keep the lowest eight millimetres of the mesh. Subtract only
        // the original stack height, not the total height of the prop.
        if (p[j + 1] > bottom + .008) continue;
        const stoneY = stone(x - 1152, z + 768), ground = Math.max(westPaving(x - 1152, z + 768), eastPaving(x - 1152, z + 768));
        const delta = pt.y + list[i + AT.y] - list[i + AT.lift] - Math.max(stoneY, ground);
        if (stoneY > ground) onStone++;
        else onGround++;
        sink = Math.min(sink, delta);
        rise = Math.max(rise, delta);
      }
      const label = [i / PUT, k.id, level].join('/');
      const reach = (x0 + origin + 1152 - f.bx) * f.nx + (z0 - f.bz) * f.nz - wall;
      assert(Number.isFinite(sink) && Number.isFinite(rise) && onStone + onGround > 0, 'Support ' + label);
      if (side === 'north' || side === 'west') assert(sink > -.01 && rise < .01, 'Shop ' + label);
      else assert(sink > -.005 && rise < .015, 'Kerb ' + label);
      if (side === 'east') assert(reach < .45, 'Basket ' + label);
      assert(wall > (side === 'west' ? .19 : .02), 'Wall ' + label);
      console.log(side, i / PUT, k.id, level, list[i + AT.when],
        onStone, onGround, ...[sink, rise, wall, reach].map(x => +x.toFixed(5)));
    }
  }
}
assert.deepEqual([stands, moved, rank], [25, 6, 31]);
