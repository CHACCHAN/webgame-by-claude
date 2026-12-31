// bun tools/city/fire-museum-fit.ts [capture.log ...]
// Photo and choice of optical centre in docs/realism/fire-museum.
import { readFileSync } from 'node:fs';
import { photoPose } from './landmark-camera';

const views = JSON.parse(readFileSync('../docs/realism/views/fire-museum.json', 'utf8'));
const marks = [
  [899.49, 1319.88, 41.6, 1125, 252], [912.6, 1318.31, 41.6, 1328, 111],
  [917.29, 1312.44, 41.6, 1516, 147],
  [878.99, 1322.24, 19.1, 909, 772], [899.49, 1319.88, 19.1, 1121, 708],
  [912.55, 1318.37, 10.9, 1326, 824], [917.29, 1312.44, 10.9, 1512, 835],
  [878.99, 1322.24, .85, 907, 1057], [912.55, 1318.37, .8, 1327, 1086],
  [917.29, 1312.44, .8, 1517, 1086], [921.73, 1290.26, 11, 1780, 890],
].map(([X, Z, Y, u, v]) => ({ X, Z, Y: Y + 34.3, u, v }));

// The 2535 by 1152 panorama has almost vertical piers. Its horizon
// runs through row ~1040. Treat the missing rows as a lower crop.
const ray = photoPose('align', 2535, 2080, marks, [953, 1355, -130, 1, 1300], 36.49, views, 9);
const frame = (bx: number, bz: number, a: number, b: number) => {
  const len = Math.hypot(a - bx, b - bz), rx = (a - bx) / len, rz = (b - bz) / len;
  return { bx, bz, rx, rz, nx: -rz, nz: rx, zero: 34.3 };
};
const south = frame(899.49, 1319.88, 912.55, 1318.37);
const door = frame(912.55, 1318.37, 917.29, 1312.44);
for (const [label, wall, points] of [
  ['south windows', south, [[1154, 430], [1188, 408], [1244, 378], [1282, 353],
    [1282, 442], [1282, 535], [1282, 623], [1282, 709], [1282, 805]]],
  ['sills and cornices', south, [[1282, 315], [1282, 244], [1282, 178], [1282, 874], [1282, 942], [1282, 966]]],
  ['west wing', south, [[944, 790], [1014, 767], [1063, 753], [1063, 784], [1063, 820], [1063, 854]]],
  ['pediment', door, [[1333, 964], [1423, 918], [1508, 969], [1423, 1014]]],
] as const) {
  console.log(label, points.map(([x, y]) => ray(wall, x, y).map((value) => +value.toFixed(2))));
}
