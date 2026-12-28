// Offline fit of the built lip to two uncalibrated photos.
//   bun tools/city/west-fit.ts <cameras.json from west-review.cjs>
// Coordinates are hand-picked observations on the 880 px copies, no bitmaps.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet, PER, TILE } from '../../src/game/city/format';
import { straightened } from '../../src/game/city/kerbLines';
import { Solids } from '../../src/game/city/mesh';
import { frontsOf, roofsOf } from '../../src/game/city/tunnels';
import { addWestRotary } from '../../src/game/city/westRotary';

type Camera = { fov: number; view: number[] };
if (!process.argv[2]) throw Error('Pass cameras.json from west-review.cjs');
const cameras = JSON.parse(readFileSync(process.argv[2], 'utf8')) as Record<string, Camera>;
const profile = new Map<string, number[]>(), masks: { x: number; z: number; p: number[]; fresh: boolean }[] = [];
for (let i = -10; i <= -8; i++) for (let j = 6; j <= 8; j++) {
  const u = Math.floor(i / PER), v = Math.floor(j / PER), k = (j - v * PER) * PER + i - u * PER;
  const tile = decodeSheet(gunzipSync(readFileSync(`public/city/shinjuku/${u}_${v}.bin`))).tiles[k];
  if (!tile) continue;
  const solids = new Solids(true), roofs: number[] = [];
  addWestRotary({ solids, low: new Solids(true), stops: [] }, [i * TILE, j * TILE],
    straightened(tile.borders), frontsOf(tile.parts), tile.props, roofs);
  for (let q = 0; q < solids.pos.n; q += 3) {
    const x = solids.pos.a[q] + i * TILE, y = solids.pos.a[q + 1], z = solids.pos.a[q + 2] + j * TILE;
    if (Math.abs(y - 38.06) < 1e-4) profile.set(x.toFixed(4) + ',' + z.toFixed(4), [x, y, z]);
  }
  const include = (r: number[], fresh: boolean) => {
    for (let m = 0; m < r.length; m += 9) {
      const p = r.slice(m, m + 8).map((c, n) => c + (n % 2 ? j : i) * TILE);
      masks.push({ p, fresh, x: (p[0] + p[2] + p[4] + p[6]) / 4, z: (p[1] + p[3] + p[5] + p[7]) / 4 });
    }
  };
  include(roofs, true);
  // The rain pass chooses by distance in xz only.
  include(roofsOf(tile.parts, () => 38), false);
}
const azimuth = ([x, , z]: number[]) => Math.atan2(z - 972, x + 1034);
const lip = [...profile.values()].sort((p, q) => azimuth(p) - azimuth(q));
assert(lip.length > 70);
const distance = (x: number, z: number, u: number, v: number, a: number, b: number) => {
  const dx = a - u, dz = b - v;
  const t = Math.min(1, Math.max(0, ((x - u) * dx + (z - v) * dz) / (dx ** 2 + dz ** 2 || 1)));
  return Math.hypot(x - u - dx * t, z - v - dz * t);
};
function fit(key: string, height: number, picked: number[][]) {
  const { view, fov } = cameras[key], f = height / (2 * Math.tan(fov * Math.PI / 360));
  const projected = lip.map(p => {
    const coord = (k: number) => p.reduce((sum, v, i) => sum + view[k + i] * (v - view[12 + i]), 0);
    const ratio = f / -coord(8);
    return [440 + ratio * coord(0), height / 2 - ratio * coord(4)];
  });
  const residual = picked.map(([x, y]) => Math.min(...projected.map(([a, b], i) => {
    const [u, v] = projected[(i + 1) % lip.length];
    return distance(x, y, a, b, u, v);
  })));
  const rms = Math.sqrt(residual.reduce((sum, d) => sum + d * d, 0) / picked.length);
  console.log(key, { vertices: lip.length, points: picked.length, rms, max: Math.max(...residual) });
}
fit('dawn-west-photo', 660, [[167,251],[178,222],[209,202],[251,185],[304,172],[365,165],[441,162],[507,164],[561,169],[621,178],[678,193],[711,210],[730,226],[741,252],[742,278],[724,342],[701,385],[681,399],[620,405],[550,411],[355,401],[286,381],[225,351],[193,318],[175,284]]);
fit('night-west-night', 421, [[102,167],[116,134],[152,94],[200,70],[255,59],[307,55],[369,63],[426,79],[487,105],[533,128],[566,159],[576,183],[567,218],[546,248],[515,265],[468,288],[410,300],[267,300],[202,291],[162,265],[127,238],[101,207]]);

// Rain.pickCovers keeps the nearest sixteen centres inside 67 m. Report
// previously selected tunnel quads displaced by the new sectors separately.
let oldEdge = Infinity, newEdge = Infinity, oldCentre = Infinity, worst = 0, atView = Infinity;
function inspect(x: number, z: number, camera: boolean) {
  const all = masks.map(m => ({ ...m, d: Math.hypot(m.x - x, m.z - z) }))
    .filter(m => m.d < 67).sort((a, b) => a.d - b.d);
  let count = 0, displaced = 0;
  for (const [i, m] of all.entries()) {
    if (!m.fresh && ++count > 16) continue;
    if (i < 16) continue;
    const p = m.p;
    const edge = Math.min(...[0, 2, 4, 6].map(k => distance(x, z, p[k], p[k + 1], p[(k + 2) % 8], p[(k + 3) % 8])));
    if (m.fresh) newEdge = Math.min(newEdge, edge);
    else {
      displaced++;
      oldEdge = Math.min(oldEdge, edge);
      oldCentre = Math.min(oldCentre, m.d);
      if (camera) atView = Math.min(atView, m.d);
    }
  }
  worst = Math.max(worst, displaced);
}
for (const { view } of Object.values(cameras)) inspect(view[12], view[14], true);
for (let x = -1152; x <= -975; x++) for (let z = 894; z <= 1042; z++) inspect(x, z, false);
console.log('Rain', { masks: masks.length, worst, atView, oldEdge, oldCentre, newEdge });
