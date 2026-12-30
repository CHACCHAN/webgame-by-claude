// bun tools/city/gyoen-tunnel-fit.ts [capture.log ...]
// Measurements on the eastbound-facing portal in docs/realism/gyoen-tunnel.
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet } from '../../src/game/city/format';
import { frontsOf } from '../../src/game/city/tunnels';
import { photoPose } from './landmark-camera';

const sh = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/0_2.bin')));
const views = JSON.parse(readFileSync('../docs/realism/views/gyoen-tunnel.json', 'utf8'));
const f = frontsOf(sh.tiles[15]!.parts)[0];
const x = 384 + f.x, z = 1408 + f.z, { dx, dz, y } = f;

// Right, up and in from the survey origin (m), then column and row
// on the photo. The beam height and the bevels are estimates.
const marks = [
  [-10.88, 7.96, -.93, 265, 195], [-9.6, 5.39, .15, 325, 325],
  [-1.51, 4.95, -.39, 731, 315], [-1.51, .49, -.39, 737, 550],
  [1.51, 4.95, -.39, 895, 307], [-9.6, .49, .1, 320, 553],
  [-1.94, 5.39, .15, 704, 291], [1.94, 5.39, .15, 917, 274], [0, 7.96, -.93, 808, 126],
].map(([u, h, v, a, b]) => ({ X: x - dz * u + dx * v, Y: y + h, Z: z + dx * u + dz * v, u: a, v: b }));
// Keep the camera over the right-hand lane, clear of the divider.
function onLane(X: number, Z: number) {
  const u = dx * (Z - z) - dz * (X - x), s = -dx * (X - x) - dz * (Z - z);
  return s > 9 && s < 21 && u < .105 * s - 2.82 && u > .105 * s - 4.93;
}
const read = photoPose('entrance', 1200, 675, marks, [442, 1413, -76, 11, 750], 34.6, views, 2, onLane);
const face = { bx: x, bz: z, nx: -dx, nz: -dz, rx: -dz, rz: dx, zero: y };
const plate = [[711, 164], [879, 146], [711, 185], [879, 168]].map(([a, b]) => read(face, a, b, .94));
const mesh = [[373, 114], [370, 151], [740, 102], [639, 76], [457, 99], [295, 162], [635, 137]]
  .map(([a, b]) => read(face, a, b, .23));
console.log({ plate, mesh });
ok(Math.abs(plate[1][0] - plate[0][0] - 2.93) < .03 && Math.abs(plate[0][1] - plate[2][1] - .41) < .03);
ok(mesh[3][1] > 9.7 && mesh[3][1] < 10 && mesh[1][1] > 8.5 && mesh[1][1] < 8.9);
