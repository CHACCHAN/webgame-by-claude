// The town's finer light (`src/game/city/transport.ts`) beside a path tracer's: is it light and dark in the same places?
//   npx tsx tools/city/light-proof.ts scene <view.json> <dir>     the houses round a view with what shines there, for Blender
//   blender -b -P tools/city/light-proof.py -- <dir> [samples]    Cycles: the light on every point the picture shows
//   npx tsx tools/city/light-proof.ts ours <dir>                  ours at the same points; both compared in numbers
// view.json: { from, at: [x, y over the sea, z], fov, told }: `told` = `game.city.finer.told` (the sky, the sun, what burns).
// Every surface has the colour the workers take it for (`LightFacts.skin`, `floor`), so what differs is the light alone.
// `light-proof.py` also makes the two pictures, through the game's tone curve, from the same colours.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TILE } from '../../src/game/city/format';
import { lampLevel } from '../../src/game/city/lampLevel';
import { CELLS, RECT, STEP, lampOnFace, transport, type TileTransport } from '../../src/game/city/transport';
import { lightAt } from '../../src/game/city/transportRead';
import { tilesOf } from './made';

const [what, a, b] = process.argv.slice(2), dir = what === 'scene' ? b : a;
interface View { from: number[]; at: number[]; fov: number; told: { sky: number[] | Record<string, number>; key: number[]; sun: number[]; burn: { glass: number; sign: number; rooms: number; lamps: number } } }
if (what === 'scene') mkdirSync(dir, { recursive: true }), writeFileSync(path.join(dir, 'view.json'), readFileSync(a));
const view = JSON.parse(readFileSync(path.join(dir, 'view.json'), 'utf8')) as View, { from, told } = view, tile = tilesOf(told.key), I = Math.floor(from[0] / TILE), J = Math.floor(from[2] / TILE);
const sky = Float32Array.from(Object.values(told.sky));
/** how bright a lamp of tile i, j burns, by night among shops or without */
const burning = (l: Float32Array, q: number, i: number, j: number) => l[q + 4] * told.burn.lamps * lampLevel(l[q], l[q + 2], (u, v) => tile(i + u, j + v)?.shine);
/** tiles each way round the eye's */
const N = 2;

if (what === 'scene') {
  const save = (name: string, v: Float32Array | Uint32Array) => writeFileSync(path.join(dir, name), new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
  const at: number[] = [], colour: number[] = [], index: number[] = [], rects: number[] = [], lamps: number[] = [];
  const burns = [told.burn.glass, told.burn.sign, Math.max(told.burn.sign, told.burn.lamps)];
  for (let j = J - N; j <= J + N; j++) for (let i = I - N; i <= I + N; i++) {
    const t = tile(i, j);
    if (!t) continue;
    const f = t.facts!, ox = i * TILE, oz = j * TILE;
    const cell = (x: number, z: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(z / STEP))) * CELLS + Math.min(CELLS - 1, Math.max(0, Math.floor(x / STEP)));
    for (const [m, kind] of [[t.ground, 0], [t.walls, 1], [t.solids, 1], [t.tall, 2], [t.little, 2]] as const) {
      const p = m.attributes.position.array, q = m.index;
      for (let e = 0; e + 2 < q.length; e += 3) {
        const c = [0, 1, 2].map((k) => [p[3 * q[e + k]], p[3 * q[e + k] + 1], p[3 * q[e + k] + 2]]), u = c[1].map((v, k) => v - c[0][k]), v = c[2].map((w, k) => w - c[0][k]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
        if (l < 1e-7) continue;
        const mid = [0, 2].map((k) => (c[0][k] + c[1][k] + c[2][k]) / 3), s = 4 * cell(mid[0] - (n[0] / l) * 1.2, mid[1] - (n[2] / l) * 1.2), pale = f.floor[cell(mid[0], mid[1])] / 255;
        const rgb = kind === 0 ? [pale, pale, pale] : kind === 1 ? (n[1] / l > 0.7 ? [0.14, 0.14, 0.14] : [f.skin[s] / 255, f.skin[s + 1] / 255, f.skin[s + 2] / 255]) : [0.2, 0.2, 0.2];
        const first = at.length / 3;
        for (const w of c) at.push(w[0] + ox - from[0], w[1], w[2] + oz - from[2]);
        index.push(first, first + 1, first + 2), colour.push(...rgb);
      }
    }
    for (let q = 0; q < f.rects.length; q += RECT) {
      const r = f.rects.subarray(q, q + RECT), k = burns[r[10]];
      if (Math.max(r[7], r[8], r[9]) * k * r[5] * r[6] > 0.002) rects.push(r[0] + ox - from[0], r[1], r[2] + oz - from[2], r[3], r[4], r[5], r[6], r[7] * k, r[8] * k, r[9] * k);
    }
    if (told.burn.lamps > 0) for (let q = 0; q < f.lamps.length; q += 6) lamps.push(f.lamps[q] + ox - from[0], f.lamps[q + 1], f.lamps[q + 2] + oz - from[2], burning(f.lamps, q, i, j), f.lamps[q + 3]);
  }
  save('at.f32', Float32Array.from(at)), save('colour.f32', Float32Array.from(colour)), save('index.u32', Uint32Array.from(index)), save('rects.f32', Float32Array.from(rects)), save('lamps.f32', Float32Array.from(lamps)), save('sky.f32', sky);
  // (a lamp's light by the distance and by how far under its horizontal: × the distance² for a light that falls with its square)
  const fall = new Float32Array(128 * 64);
  for (let s = 0; s < 64; s++) for (let d = 0; d < 128; d++) {
    const far = ((d + 0.5) / 128) * 26, sine = (s + 0.5) / 64;
    fall[s * 128 + d] = lampOnFace(far * Math.sqrt(1 - sine * sine), far * sine) * far * far;
  }
  save('fall.f32', fall);
  console.log(`${index.length / 3} triangles, ${rects.length / 10} rectangles, ${lamps.length / 5} lamps`);
} else {
  // (x, y, z and the normal of every pixel, m from the eye's place in x and z: `light-proof.py`)
  const read = (name: string) => { const f = readFileSync(path.join(dir, name)); return new Float32Array(f.buffer, f.byteOffset, f.byteLength / 4); };
  const P = read('place.f32'), n = P.length / 6, out = new Float32Array(3 * n), made = new Map<string, TileTransport | null>();
  const lit = (i: number, j: number) => {
    const key = `${i},${j}`;
    if (!made.has(key)) {
      const round = [-1, 0, 1].flatMap((v) => [-1, 0, 1].map((u) => tile(i + u, j + v)));
      made.set(key, round[4] ? transport({ facts: round.map((t) => t?.facts ?? null), shade: round.map((t) => t?.light.shade ?? null), sky, key: told.key, sun: told.sun, burn: told.burn }) : null);
    }
    return made.get(key)!;
  };
  const lamps: number[][] = [];
  if (told.burn.lamps > 0) for (let j = J - N; j <= J + N; j++) for (let i = I - N; i <= I + N; i++) {
    const f = tile(i, j)?.facts;
    if (f) for (let q = 0; q < f.lamps.length; q += 6) lamps.push([f.lamps[q] + i * TILE, f.lamps[q + 1], f.lamps[q + 2] + j * TILE, burning(f.lamps, q, i, j), f.lamps[q + 3]]);
  }
  for (let q = 0; q < n; q++) {
    const x = P[6 * q] + from[0], y = P[6 * q + 1], z = P[6 * q + 2] + from[2], N3 = [P[6 * q + 3], P[6 * q + 4], P[6 * q + 5]];
    if (!(Math.hypot(...N3) > 0.5) || Math.hypot(x - from[0], z - from[2]) > 150) { out[3 * q] = -1; continue; }
    // (as the shader: from a place a little before a wall)
    const flat = 1.4, sx = x + N3[0] * flat, sz = z + N3[2] * flat, i = Math.floor(sx / TILE), j = Math.floor(sz / TILE), t = lit(i, j), g = tile(i, j);
    if (!t || !g) { out[3 * q] = -1; continue; }
    const c = Math.min(CELLS - 1, Math.floor((sz - j * TILE) / STEP)) * CELLS + Math.min(CELLS - 1, Math.floor((sx - i * TILE) / STEP)), ground = g.facts!.ground[c] / 100;
    out.set(lightAt(t, sx - i * TILE, ground, y - ground + 0.4 * N3[1], sz - j * TILE, N3, [x - i * TILE, y, z - j * TILE]), 3 * q);
  }
  writeFileSync(path.join(dir, 'ours.f32'), new Uint8Array(out.buffer));
  console.log(`${n} points; the light of ${made.size} tiles`);
}
