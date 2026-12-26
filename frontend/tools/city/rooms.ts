// Which rooms lie behind the town's shop fronts and how often one sees the same one twice: without a browser.
//   npx tsx tools/city/rooms.ts [x,z …]
// Per place the 9 × 9 tiles round it: how many fronts, of each room, and how many have the same room within 30 / 60 m that is
// also the same way round (and in the same colours with the same lamps on, `coatOf`, `outOf`; and with the same things at its window, `setOf`).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { PER, TILE, decodeSheet, decodeTops, type Sheet } from '../../src/game/city/format';
import { DICE, DISPLAY, FRONT_NUMBERS, coatOf, outOf, rnd, setOf } from '../../src/game/city/rooms/fronts';
import { HALL, SHOP } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';

const PACK = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/city/shinjuku'), places = process.argv.slice(2).filter((a) => /^-?\d/.test(a)).map((a) => a.split(',').map(Number));
if (!places.length) places.push([-760, 640], [-1630, 1150], [2300, -990], [510, -400]);
const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(path.join(PACK, name))));
const towns = (JSON.parse(readFileSync(path.join(PACK, 'index.json'), 'utf8')) as { towns: { name: string }[] }).towns.map((t) => lifeOf(t.name)), tops = decodeTops(read('tops.bin')), sheets = new Map<string, Sheet | null>();
const sheet = (name: string) => {
  if (!sheets.has(name)) {
    let s: Sheet | null = null;
    try { s = decodeSheet(read(`${name}.bin`)); } catch { /* none there */ }
    sheets.set(name, s);
  }
  return sheets.get(name)!;
};
const called = Object.fromEntries([...Object.entries(HALL), ...Object.entries(SHOP)].map(([k, v]) => [v, k]));
for (const [x, z] of places) {
  const all: { x: number; z: number; cell: number; way: number; coat: string; set: number; lit: boolean }[] = [];
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    const I = Math.floor(x / TILE) + i, J = Math.floor(z / TILE) + j, si = Math.floor(I / PER), sj = Math.floor(J / PER), s = sheet(`${si}_${sj}`), t = s && buildNear(s, (J - sj * PER) * PER + (I - si * PER), (town) => towns[town] ?? 0.3, { tops, key: [-0.5, 0.45, 0.6], depths: false });
    if (t?.fronts) for (let q = 0; q < t.fronts.length; q += FRONT_NUMBERS) {
      const [a, , b, , , , , seed, cell, light] = t.fronts.subarray(q, q + FRONT_NUMBERS);
      all.push({ x: I * TILE + a, z: J * TILE + b, cell, way: +(rnd(seed, 3, DICE.turned) < 0.5), coat: `${coatOf(seed, cell).join()} ${outOf(seed, cell)}`, set: cell < DISPLAY.shops ? setOf(seed, 0) : 0, lit: light > 0.1 });
    }
  }
  const n: Record<string, number> = {};
  for (const f of all) n[called[f.cell]] = (n[called[f.cell]] ?? 0) + 1;
  const twice = (r: number, same: (p: (typeof all)[0], q: (typeof all)[0]) => boolean) => all.filter((p) => all.some((q) => q !== p && q.cell === p.cell && Math.hypot(q.x - p.x, q.z - p.z) < r && same(p, q))).length;
  console.log(`${x},${z}: ${all.length} fronts, ${all.filter((f) => f.lit).length} lit; ${Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  for (const r of [30, 60]) console.log(`  the same room within ${r} m: ${twice(r, () => true)}, the same way round ${twice(r, (p, q) => p.way === q.way)}, in the same colours ${twice(r, (p, q) => p.way === q.way && p.coat === q.coat)}, with the same things at the window ${twice(r, (p, q) => p.way === q.way && p.coat === q.coat && p.set === q.set)}`);
}
