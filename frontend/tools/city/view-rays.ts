// Check city-look camera positions against the static packed city, before
// running a browser. Vehicles, people, free-standing props drawn as instances,
// and a view's optional snap to the road/walk still need the actual game.
//   bun tools/city/view-rays.ts ../docs/realism/views/entrances.json [name ...] [--scan]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { buildNear, latticeAt } from '../../src/game/city/build';
import { PER, SHEET, TILE, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { withStations } from '../../src/game/city/stations';
import { landmarksOf } from '../../src/game/city/landmarks';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';

const dir = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(dir + '/index.json', 'utf8'));
const life = index.towns.map((t) => lifeOf(t.name));
const boards = { ...boardsOf(index), marks: landmarksOf(dir) };
const tiles = new Set<string>(), sheets = new Map<string, Sheet>();
const mat = new MeshBasicMaterial({ side: DoubleSide }), meshes: Mesh[] = [];
const sheet = (i: number, j: number) => {
  const key = i + '_' + j;
  if (!sheets.has(key)) sheets.set(key, withStations(decodeSheet(gunzipSync(readFileSync(dir + '/' + key + '.bin')))));
  return sheets.get(key)!;
};

type Place = [number, number | string, number];
const at = ([x, h, z]: Place) => {
  const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET);
  const y = typeof h === 'string' ? Number(h) : h + latticeAt(sheet(i, j).y, x - i * SHEET, z - j * SHEET);
  return new Vector3(x, y, z);
};

function stand(a: Vector3, b: Vector3) {
  const min = (p: number, q: number) => Math.floor((Math.min(p, q) - 30) / TILE);
  const max = (p: number, q: number) => Math.floor((Math.max(p, q) + 30) / TILE);
  for (let i = min(a.x, b.x); i <= max(a.x, b.x); i++) for (let j = min(a.z, b.z); j <= max(a.z, b.z); j++) {
    const key = i + '_' + j;
    if (tiles.has(key)) continue;
    tiles.add(key);
    const u = Math.floor(i / PER), v = Math.floor(j / PER), k = i - u * PER + (j - v * PER) * PER;
    const tile = buildNear(sheet(u, v), k, (n) => life[n] ?? 0.28, undefined, boards);
    if (!tile) continue;
    for (const name of ['ground', 'walls', 'solids', 'little', 'tall'] as const) {
      const { attributes, index } = tile[name];
      const shape = new BufferGeometry();
      shape.setAttribute('position', new BufferAttribute(attributes.position.array, 3));
      shape.setIndex(new BufferAttribute(tile[name].drawIndex ?? index, 1));
      const part = new Mesh(shape, mat);
      part.name = name;
      part.position.set(i * TILE, 0, j * TILE);
      part.updateMatrixWorld();
      meshes.push(part);
    }
  }
}

const shoot = (from: Vector3, target: Vector3) => {
  const ray = new Raycaster(from, target.clone().sub(from).normalize(), 0.05, from.distanceTo(target) + 1);
  return ray.intersectObjects(meshes, false)[0];
};
const num = (v: number) => Math.round(v * 10) / 10;
const args = process.argv.slice(3), names = args.filter((x) => !x.startsWith('--'));
const views: [string, Place, Place][] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const [key, eye, aim] of views) {
  if (names.length && !names.includes(key)) continue;
  const from = at(eye), to = at(aim);
  stand(from, to);
  const hit = shoot(from, to);
  console.log(key, num(from.distanceTo(to)), 'm to target,', hit ? [hit.object.name, num(hit.distance), 'm at', ...hit.point.toArray().map(num)].join(' ') : 'open');
  if (!args.includes('--scan')) continue;
  for (const z of [-6, -3, 0, 3, 6]) {
    const row = [];
    for (let dx = -10; dx <= 10; dx += 2) {
      const x = eye[0] + dx, p = at([x, eye[1], eye[2] + z]), nearest = shoot(p, to);
      if (!nearest || nearest.distance > p.distanceTo(to) * 0.8) row.push(x);
    }
    console.log('  z', eye[2] + z, 'clear x', row.join(' '));
  }
}
