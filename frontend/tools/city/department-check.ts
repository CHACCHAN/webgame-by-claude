// bun tools/city/department-check.ts [--marue|--southeast] [before.json] > after.json
// Use the same copy of this tool on the two builds, in frontend.
import { deepStrictEqual, ok } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildFar, buildNear } from '../../src/game/city/build';
import { PER, SHEET, TILE, decodeRoads, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { asked } from '../../src/game/city/shops';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { AT, KINDS, PUT, THING } from '../../src/game/city/things/kinds';
import { lifeOf } from '../../src/game/city/towns';

// --marue checks the two southwest lots, --southeast checks the other
// chamfer. Keep all loose signs identical on all four tiles.
const southwest = process.argv.includes('--marue');
const southeast = process.argv.includes('--southeast');
const shops = southwest || southeast;
const previous = process.argv.slice(2).find((item) => !item.startsWith('--'));
const base = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
const read = (name: string) => gunzipSync(readFileSync(base + '/' + name + '.bin'));
const roads = decodeRoads(read('roads'));
const population = index.towns.map((t) => lifeOf(t.name));
const life = (i: number) => population[i] ?? .28;
const boards = { ...boardsOf(index), marks: landmarksOf(base) };
const hash = (data: NodeJS.ArrayBufferView | string) => createHash('sha256').update(data).digest('hex');
// Sidewalk furniture projected onto each doorway, using the actual
// scaled and rotated footprint. A negative margin overlaps the door's
// clear width. Keep the nearest item's name to locate it in the views.
function approaches(fronts: Float32Array, things: number[]) {
  const doors: [number, number, number, number, string, number | null][] = [];
  for (let i = 0; i < fronts.length; i += 12) {
    const width = fronts[i + 11];
    if (!width) continue;
    const ux = fronts[i + 3], uz = fronts[i + 4], x = fronts[i] + ux * fronts[i + 10], z = fronts[i + 2] + uz * fronts[i + 10];
    let nearest = Infinity, label = '';
    for (let k = 0; k < things.length; k += PUT) {
      const dx = things[k + AT.x] - x, dz = things[k + AT.z] - z;
      const kind = KINDS[things[k + AT.kind]], scale = things[k + AT.scale], rot = things[k + AT.turn];
      const across = Math.abs(ux * Math.cos(rot) - uz * Math.sin(rot));
      const along = Math.abs(ux * Math.sin(rot) + uz * Math.cos(rot));
      const depth = (kind.size[2] * across + kind.size[0] * along) * scale / 2;
      const d = -dx * uz + dz * ux;
      if (d - depth > 1.2 || d + depth < 0) continue;
      const r = (kind.size[0] * across + kind.size[2] * along) * scale / 2;
      const margin = Math.abs(dx * ux + dz * uz) - r - width / 2;
      if (margin < nearest) {
        nearest = margin;
        label = kind.id;
      }
    }
    const round = (v: number) => Math.round(v * 1000) / 1000;
    doors.push([round(x), round(z), fronts[i + 8], round(width), label, label ? round(nearest) : null]);
  }
  return doors;
}

const rows = [];
// Some doors (e.g. the one by the crossing) are on the next tile
// from the building. Project all four sidewalks in the town's frame.
const furniture: number[][] = [[], []];
const shopfronts = new Map<number, Float32Array>();
for (const [name, k] of [['-1_1', 12], ['-1_1', 8], ['-2_1', 15], ['-1_2', 0]] as const) {
  const sheet = withStations(decodeSheet(read(name)));
  for (const finer of [false, true]) {
    const requests: number[][] = [];
    asked.by = (x, z, kind) => requests.push([x, z, kind]);
    const near = buildNear(sheet, k, life, { tops: null, key: [0, 1, 0], depths: false, finer },
      boards, true, true, finer, finer ? { roads } : undefined)!;
    asked.by = null;
    const fixed: Record<string, string> = {
      names: hash(JSON.stringify(requests)),
      decks: hash(JSON.stringify([near.solid, near.points, near.floors, near.roofs])),
    };
    // Only the two measured uprights are new. Compare the whole old
    // prefix in order and check the extra records, including their Y.
    // This file runs on both source trees, even on the one without the marker.
    const marker = southeast && name === '-1_2' && k === 0;
    const tail = marker && near.posts.at(-8) === Math.fround(50.424);
    if (marker && (tail || previous)) {
      const points = [[50.424, 3.014, .078, .717], [50.125, 3.13, .063, 2.699]];
      deepStrictEqual(near.posts.slice(-8), Float32Array.from(points.flat()));
      deepStrictEqual(near.feet.slice(-2), Float32Array.from(points.map(([x, z]) =>
        36.76975 - .0099 * (x - 51) - .00842 * (z - 3.326))));
    }
    for (const key of ['kinds', 'raise', 'stops', 'posts', 'feet', 'things', 'gates', 'towns',
      'nearness', 'lamps'] as const) {
      const a = near[key];
      if (a) fixed[key] = hash(tail && (key === 'posts' || key === 'feet') ? a.subarray(0, key === 'posts' ? -8 : -2) : a);
    }
    const department = !shops && name === '-1_1' && k === 12;
    const main = southeast ? name === '-1_2' : southwest ? name !== '-1_1' : department;
    const stands: number[][] = [];
    if (near.loose) {
      const a = near.loose.slice(), ring = department ? sheet.tiles[k]!.buildings[1].ring : [];
      if (department) for (let i = 0; i < a.length; i += PUT) {
        if (a[i + AT.kind] !== THING.lit) continue;
        // Compare all twelve fields except the actual print of a stand
        // against one of the department store's street walls.
        const x = a[i + AT.x], z = a[i + AT.z];
        if (![0, 1, 2, 3, 4, 5, 6, 20, 21].some((j) => {
          const t = (2 * j + 2) % ring.length, ax = ring[j * 2] / 100, az = ring[j * 2 + 1] / 100;
          const dx = ring[t] / 100 - ax, dz = ring[t + 1] / 100 - az;
          const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(x - ax - dx * u, z - az - dz * u) <= .56;
        })) continue;
        stands.push([i / PUT, a[i + AT.look]]);
        a[i + AT.look] = 0;
      }
      fixed.loose = hash(a);
    }
    let triangles = 0, bytes = 0;
    for (const kind of ['ground', 'walls', 'solids', 'little', 'tall', 'wires'] as const) {
      const m = near[kind], idx = m.drawIndex ?? m.index;
      const check = createHash('sha256').update(m.index);
      if (idx !== m.index) check.update(idx);
      triangles += idx.length / 3;
      bytes += idx.byteLength;
      for (const att of Object.values(m.attributes)) {
        check.update(att.array);
        bytes += att.array.byteLength;
      }
      ok(m.attributes.position.array.every(Number.isFinite));
      if (kind === 'ground' || !main) fixed[kind] = check.digest('hex');
    }
    if (!main && near.fronts) fixed.fronts = hash(near.fronts);
    const far = main && !finer ? buildFar(sheet, life, true) : null;
    const access: ReturnType<typeof approaches> | undefined = shops && main ? [] : undefined;
    if (shops) {
      const x = sheet.i * SHEET + (k % PER) * TILE;
      const z = sheet.j * SHEET + Math.floor(k / PER) * TILE;
      if (near.loose) {
        const all = furniture[Number(finer)];
        for (let i = 0; i < near.loose.length; i += PUT) {
          const p = near.loose.slice(i, i + PUT);
          p[AT.x] += x;
          p[AT.z] += z;
          all.push(...p);
        }
      }
      if (main && near.fronts) {
        const p = near.fronts.slice();
        for (let i = 0; i < p.length; i += 12) {
          p[i] += x;
          p[i + 2] += z;
        }
        shopfronts.set(rows.length, p);
      }
    }
    rows.push({ name, k, finer, access, fixed, stands, triangles, bytes, fronts: near.fronts?.length, relief: near.relief?.length,
      distant: far && (far.solids.index.length + far.walls.index.length) / 3 });
  }
}
for (const [i, fronts] of shopfronts) {
  rows[i].access = approaches(fronts, furniture[Number(rows[i].finer)]);
}
console.log(JSON.stringify(rows, null, 2));
if (previous) {
  type Check = { name: string; k: number; finer: boolean; fixed: Record<string, string>; stands: number[][] };
  const before: Check[] = JSON.parse(readFileSync(previous, 'utf8'));
  const stable = ({ name, k, finer, fixed }: Check) => ({ name, k, finer, fixed });
  deepStrictEqual(rows.map(stable), before.map(stable));
  if (shops) {
    // Walk the openings in the measured frontage order, also
    // across the tile boundary at x = -512 m. The assigned strip in
    // front of every door must be clear to at least 1.2 m out.
    for (const finer of [false, true]) {
      const doors: ReturnType<typeof approaches> = rows.flatMap((r) => r.finer === finer ? r.access ?? [] : []);
      const entries = southeast ?
        [[-470.13, 1043.09, 2.2], [-464.95, 1037.01, 1.6], [-447.2, 1036.68, 1.64]] :
        [[-511.06, 1003.11, 3.45], [-524.07, 995.93, 1.94], [-546.49, 983.56, 1.47],
          [-496.16, 1042.76, 1.4], [-489.97, 1018.73, 2.19]];
      for (const [x, z, width] of entries) {
        const hit = doors.filter(([u, v]) => Math.hypot(u - x, v - z) < .05);
        ok(hit.length === 1 && hit[0][3] === width, `missing door at ${x},${z}`);
        const [, , , , kind, gap] = hit[0];
        ok(gap === null || gap >= .15, `${kind} at door ${x},${z} (margin ${gap} m)`);
      }
    }
  }
  for (const [i, row] of rows.entries()) {
    deepStrictEqual(row.stands.map(([j]) => j), before[i].stands.map(([j]) => j));
    for (const [n, [, look]] of row.stands.entries()) {
      if (before[i].stands[n][1] !== look) ok([26, 9, 12, 14].includes(look));
    }
  }
}
