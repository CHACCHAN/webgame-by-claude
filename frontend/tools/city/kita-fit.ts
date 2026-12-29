// Fit the outlines below the ring in C05. Project the western and eastern
// faces produced by addBuilding in both detail levels. No image is read.
// From frontend/ run bun tools/city/kita-fit.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet } from '../../src/game/city/format';
import { tileOf } from '../../src/game/city/ground';
import { addBuilding, type HouseOut, Walls } from '../../src/game/city/houses';
import { Solids, type V3 } from '../../src/game/city/mesh';
import { withStations } from '../../src/game/city/stations';
import { eyeC05, projectC05, rayC05 } from './kita-camera';

// [y, x] on the 2000 × 1500 source. Ignore the portions under foliage,
// inside the signal beam or obscured by the panel board at the foot.
const profiles = [
  { name: 'west, north outline', id: 3, east: false, first: true, readings: [
    [1000, 77], [1005, 81], [1015, 88], [1020, 95], [1025, 99], [1030, 104], [1035, 108],
    [1040, 113], [1045, 113], [1050, 112], [1060, 111], [1070, 109], [1080, 108],
    [1090, 106], [1100, 105], [1110, 104], [1118, 102],
  ] },
  { name: 'west, south edge', id: 3, east: false, first: false, readings: [
    [995, 200], [1000, 205], [1005, 208], [1010, 208], [1015, 207], [1020, 207],
    [1025, 206], [1030, 205], [1035, 205], [1040, 204], [1045, 203], [1050, 202],
    [1060, 201], [1070, 200], [1080, 199], [1090, 198], [1100, 196],
  ] },
  { name: 'east, south edge', id: 2, east: false, first: false, readings: [
    [1000, 311], [1005, 316], [1015, 311], [1020, 306], [1025, 300], [1030, 294],
    [1035, 287], [1040, 281], [1045, 276], [1050, 271],
  ] },
  { name: 'east, south outline', id: 2, east: true, first: false, readings: [
    [1015, 339], [1025, 329], [1030, 322], [1040, 312], [1045, 306], [1050, 303],
  ] },
];

const caps = new Map<number, number[][]>();
const file = new URL('../../public/city/shinjuku/-3_1.bin', import.meta.url);
const sheet = withStations(decodeSheet(gunzipSync(readFileSync(file))));
const h = tileOf(sheet, 9)!.h;
const land = { kind: () => 3, y: (x: number, z: number) => h.at(x * 100, z * 100) / 100 };
for (const near of [false, true]) for (const kiosk of [true, false]) {
  console.log(near ? 'near' : 'far', kiosk ? 'ordinary tower' : 'Kita-dori');
  for (const { id, east, first, readings, name } of profiles) {
    const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(),
      glows: [], stops: [], names: new Map(), corner: kiosk ? undefined : [-1408, 768] };
    const building = sheet.tiles[9]!.buildings[id];
    addBuilding(out, building, h, .3, near ? land : null);
    if (near && !kiosk && !caps.has(id)) {
      const p = out.solids.buffers().attributes.position.array;
      const y = Math.max(...p.filter((_, i) => i % 3 === 1)), roof = new Map<string, number[]>();
      for (let k = 0; k < p.length; k += 3) {
        if (p[k + 1] === y) roof.set(p[k] + '/' + p[k + 2], [p[k], p[k + 2], y]);
      }
      if (roof.size !== 4) throw Error('Expected four corners at the top');
      caps.set(id, Array.from(roof.values()));
    }
    const r = building.ring, o = east ? 0 : 4;
    const dx = r[o + 2] - r[o], dz = r[o + 3] - r[o + 1];
    const hits = readings.map(() => [] as number[]);
    for (const { attributes, index } of kiosk ? [out.walls.buffers()] : [out.solids.buffers()]) {
      const p = attributes.position.array;
      const point = (i: number): V3 => [p[3 * i] - 1408, p[3 * i + 1], p[3 * i + 2] + 768];
      for (let i = 0; i < index.length; i += 3) {
        const t = [point(index[i]), point(index[i + 1]), point(index[i + 2])];
        // Keep only triangles on the survey's gable plane. This excludes
        // the inner returns of the opening and the ends of the blades.
        if (t.some(([x, , z]) => Math.abs((x + 1408 - r[o] / 100) * dz - (z - 768 - r[o + 1] / 100) * dx) > .01)) continue;
        const q = t.map(p => projectC05(p)!);
        for (let k = 0; k < 3; k++) {
          const [x0, y0] = q[k], [x1, y1] = q[(k + 1) % 3];
          if (y0 === y1) continue;
          readings.forEach(([y], j) => {
            const t = (y - y0) / (y1 - y0);
            if (t >= 0 && t <= 1) hits[j].push(x0 + t * (x1 - x0));
          });
        }
      }
    }
    const diff = hits.flatMap((row, j) => row.length ? [(first ? Math.min(...row) : Math.max(...row)) - readings[j][1]] : []);
    const rms = Math.sqrt(diff.reduce((s, d) => s + d * d, 0) / diff.length);
    const max = Math.max(...diff.map(Math.abs));
    console.log(' ', name, diff.length + '/' + readings.length, 'RMS', rms.toFixed(2), 'max', max.toFixed(2), 'px');
    if (process.argv.includes('--residuals')) console.log('   ', diff.map(n => n.toFixed(1)).join(' '));
    if (!kiosk && (diff.length !== readings.length || max > 3 || !Number.isFinite(rms))) process.exitCode = 1;
  }
}

const path = process.argv.find(arg => arg.startsWith('--caps='))?.slice(7);
const rays = profiles.flatMap(({ readings }) => readings.map(([v, u]) => {
  const ray = rayC05(u, v), [x, y, z] = ray;
  const q = projectC05([eyeC05[0] + x, eyeC05[1] + y, eyeC05[2] + z]);
  if (!q || Math.hypot(q[0] - u, q[1] - v) > 1e-6) throw Error('C05 projection does not invert');
  return ray;
}));
if (path) writeFileSync(path, JSON.stringify({ west: caps.get(3), east: caps.get(2), eye: eyeC05, rays }) + '\n');
