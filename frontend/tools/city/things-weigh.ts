// What the loose things of Shinjuku's streets (`src/game/city/things/`) weigh, without a browser: the triangles and pieces of every look at its three
// levels of detail, then what a frame of them takes on the page and hands to the graphics card, from places in the town.
//   npx tsx tools/city/things-weigh.ts [--looks] [<x>,<z>] …     (default: Kabukicho, the square by the East exit, Shinjuku-dori, Okubo-dori)
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { PER, TILE, decodeSheet, type Sheet } from '../../src/game/city/format';
import { KINDS, PUT } from '../../src/game/city/things/kinds';
import { LOOKS_OF } from '../../src/game/city/things/looks';
import { pack, readParts } from '../../src/game/city/things/shapes';
import { Things } from '../../src/game/city/things/Things';
import { lifeOf } from '../../src/game/city/towns';

const args = process.argv.slice(2), PACK = new URL('../../public/city/shinjuku/', import.meta.url), MODEL = new URL('../../public/models/things/things.glb', import.meta.url);
const shapes = pack(readParts((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(readFileSync(MODEL)).buffer, '')).scene));
const picture = () => ({ width: 8, height: 8 }) as unknown as ImageBitmap;
console.log(`${shapes.pieces} pieces in the table, ${(shapes.table.byteLength / 1e6).toFixed(1)} MB`);
if (args.includes('--looks')) LOOKS_OF.forEach((looks, k) => looks.forEach((l, n) => console.log(`${KINDS[k].id} ${n}: ${[0, 1, 2].map((L) => `${l.parts.reduce((s, p) => s + shapes.size[p][L], 0)} (${shapes.of[k][n][L].solid.length}+${shapes.of[k][n][L].thin.length})`).join('  ')}`)));
const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(new URL(name, PACK)))), life = (JSON.parse(readFileSync(new URL('index.json', PACK), 'utf8')) as { towns: { name: string }[] }).towns.map((t) => lifeOf(t.name)), sheets = new Map<string, Sheet>();
const near = (I: number, J: number): Near => {
  const si = Math.floor(I / PER), sj = Math.floor(J / PER), name = `${si}_${sj}.bin`;
  if (!sheets.has(name)) sheets.set(name, decodeSheet(read(name)));
  const t0 = performance.now(), data = buildNear(sheets.get(name)!, (J - sj * PER) * PER + (I - si * PER), (t) => life[t] ?? 0.3, undefined, undefined, undefined, true);
  void t0;
  return { key: `${I},${J}`, x: I * TILE, z: J * TILE, data: data ?? { loose: new Float32Array() } } as unknown as Near;
};
const spots = args.filter((a) => /^-?[\d.]+,-?[\d.]+$/.test(a)).map((a) => a.split(',').map(Number));
for (const [X, Z] of spots.length ? spots : [[-761, 660], [-795, 880], [-420, 850], [-900, -160], [-627, 627]]) {
  const tiles: Near[] = [], things = new Things({ shapes, colour: picture(), surface: picture() }, { detail: 3, shadows: true });
  for (let I = Math.floor((X - 142) / TILE); I <= Math.floor((X + 142) / TILE); I++) for (let J = Math.floor((Z - 142) / TILE); J <= Math.floor((Z + 142) / TILE); J++) tiles.push(near(I, J));
  const most = Math.max(...tiles.map((t) => (t.data.loose?.length ?? 0) / PUT));
  for (const t of tiles) things.add(t);
  things.dress({ night: 1, rain: 0 });
  const camera = (turn: number) => { const c = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2000), y = 38; c.position.set(X, y, Z), c.lookAt(X + Math.sin(turn) * 10, y - 0.6, Z + Math.cos(turn) * 10), c.updateMatrixWorld(true); return c; };
  // (the ground's height there: the things' own)
  const list = tiles.flatMap((t) => { const l = t.data.loose ?? [], out: number[] = []; for (let i = 0; i < l.length; i += PUT) if (Math.hypot(l[i + 2] + t.x - X, l[i + 4] + t.z - Z) < 30) out.push(l[i + 3]); return out; }), ground = list.sort((a, b) => a - b)[list.length >> 1] ?? 30;
  const cams = Array.from({ length: 12 }, (_, i) => { const c = camera((i / 12) * Math.PI * 2); c.position.y = ground + 1.4, c.updateMatrixWorld(true); return c; });
  for (let i = 0; i < 400; i++) things.update(i / 60, cams[i % 12].position, cams[i % 12]);
  const max = { solid: 0, thin: 0, cast: 0, shown: 0 }, t0 = performance.now(), N = 1200;
  for (let i = 0; i < N; i++) {
    things.update(10 + i / 60, cams[i % 12].position, cams[i % 12]);
    for (const k of Object.keys(max) as (keyof typeof max)[]) max[k] = Math.max(max[k], things.count[k]);
  }
  const ms = (performance.now() - t0) / N;
  console.log(`${X}, ${Z}: ${things.count.there} there at night (${tiles.reduce((s, t) => s + (t.data.loose?.length ?? 0) / PUT, 0)} in the tiles, ${most} in one), no record for ${things.count.full}; at most ${max.shown} shown, ${max.solid} + ${max.thin} pieces, ${max.cast} for shadows; ${ms.toFixed(3)} ms a frame`);
}
