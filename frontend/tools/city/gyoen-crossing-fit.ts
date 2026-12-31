// bun tools/city/gyoen-crossing-fit.ts
// January 2026 view from the north, docs/realism/gyoen-crossing.
// Coordinates in the 4896 by 3672 source, relative to (706, 1056).
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { geometryOf } from '../../src/game/city/CityStream';
import { decodeSheet, KIND } from '../../src/game/city/format';
import { Heights } from '../../src/game/city/ground';
import { crossingFront, gyoenCrossing } from '../../src/game/city/gyoenCrossing';
import { addBuilding, Walls, type HouseOut } from '../../src/game/city/houses';
import { STUFF, Solids } from '../../src/game/city/mesh';

const sheet = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-1_2.bin'))), tile = sheet.tiles[5]!;
const corner = [-384, 1152] as const;
const hall = tile.buildings.find((b) => gyoenCrossing(corner, b) === 'hall')!;
const cabin = tile.buildings.find((b) => gyoenCrossing(corner, b) === 'kiosk')!;
const f = 24 * Math.hypot(4896, 3672) / Math.hypot(36, 24);
const cx = 4896 / 2 - 706, cy = 3672 / 2 - 1056;
const marks = ([[hall, 2, 226], [hall, 1, 657], [cabin, 3, 471], [cabin, 2, 630], [cabin, 1, 680]] as const)
  .map(([b, i, col]) => ({ X: corner[0] + b.ring[2 * i] / 100, Z: corner[1] + b.ring[2 * i + 1] / 100,
    u: col - cx, angle: Math.atan((col - cx) / f) }));

// Solve first from the horizontal bearings to the five visible corners.
// The left wall and the back of the main roof are not control points.
function fit(points: typeof marks) {
  let best = { x: 0, z: 0, yaw: 0, rms: Infinity };
  for (let x = -324; x <= -302; x += .25) for (let z = 1160; z < 1188; z += .25) {
    const bearing = points.map(({ X, Z }) => Math.atan2(x - X, Z - z));
    const yaw = points.reduce((a, p, i) => a + bearing[i] - p.angle, 0) / points.length;
    const rms = Math.sqrt(points.reduce((a, p, i) => a + (f * Math.tan(bearing[i] - yaw) - p.u) ** 2, 0) / points.length);
    if (rms < best.rms) best = { x, z, yaw, rms };
  }
  return best;
}
const best = fit(marks);
const { x, z, yaw } = best;
ok(best.rms < 3);
const other = marks.map((_, i) => fit(marks.filter((_, j) => i !== j)));
const drift = Math.max(...other.map((p) => Math.hypot(x - p.x, z - p.z)));
console.log({ camera: [x, z], southToWest: yaw * 180 / Math.PI, horizontalRMS: best.rms, leaveOneOutMetres: drift });

// Project rays through the chosen pixels onto each vertical wall.
// Eye and inclination estimated from the surveyed ground and the sill.
// The eaves are measured at the lip, 42 cm in front of the wall.
const pitch = Math.atan(3.24 / 60), eye = 37.54, y0 = hall.base / 10;
function hit(col: number, row: number, index = 0, offset = 0) {
  const a = marks[index], b = marks[index + 1], length = Math.hypot(b.X - a.X, b.Z - a.Z);
  const rx = (b.X - a.X) / length, rz = (b.Z - a.Z) / length;
  const down = (row - cy) / f, right = (col - cx) / f, ahead = Math.cos(pitch) - down * Math.sin(pitch);
  const dx = -Math.sin(yaw) * ahead - Math.cos(yaw) * right, dz = Math.cos(yaw) * ahead - Math.sin(yaw) * right;
  const t = (-(a.X - x) * rz + (a.Z - z) * rx + offset) / (-dx * rz + dz * rx);
  return { u: (x + t * dx - a.X) * rx + (z + t * dz - a.Z) * rz,
    y: eye - y0 - t * (Math.sin(pitch) + down * Math.cos(pitch)) };
}
const left = hit(180, 255, 0, .42), right = hit(680, 255, 0, .42);
const span = Math.hypot(marks[1].X - marks[0].X, marks[1].Z - marks[0].Z);
const windows = [[342, 381], [395, 432], [447, 482], [498, 536]]
  .map(([l, r]) => [hit(l, 282).u, hit(r, 282).u]);
const mean = (fn: (p: number[]) => number) => windows.reduce((sum, w) => sum + fn(w), 0) / windows.length;
const measured = {
  eave: (left.y + right.y) / 2, crown: hit(425, 185, 0, .42).y, over: (right.u - left.u - span) / 2,
  band: hit(340, 474).y, head: hit(342, 282).y, bar: hit(340, 382).y, sill: hit(340, 447).y,
  first: windows[0][0], pitch: (windows[3][0] - windows[0][0]) / 3, wide: mean(([a, b]) => b - a),
  shutter: hit(351, 516).y, entry: hit(351, 516).u, span: hit(540, 516).u - hit(351, 516).u,
  boardLow: hit(598, 643, 2).y, boardHigh: hit(497, 568, 2).y, cap: hit(471, 520, 2).y,
};
console.log({ windows, measured });
for (const k of Object.keys(measured) as (keyof typeof measured)[]) {
  ok(Math.abs(measured[k] - crossingFront[k]) < .04, k);
}
const view = JSON.parse(readFileSync('../docs/realism/views/gyoen-crossing.json', 'utf8'))
  .find((v: unknown[]) => v[0] === 'front');
const aim = [x - 60 * Math.sin(yaw), eye - 60 * Math.tan(pitch), z + 60 * Math.cos(yaw)];
const fov = Math.atan(4896 * 9 / 16 / (2 * f)) * 360 / Math.PI;
ok(Math.abs(fov - view[3].fov) < .001);
for (const [i, value] of [x, eye, z, ...aim].entries()) ok(Math.abs(value - +view[i < 3 ? 1 : 2][i % 3]) < .001);

// Reproject the assembled meshes from the control view. Measure through
// the glazing and roof only, independent of other traffic and tree cover.
const h = new Heights(sheet, 1, 1);
const models = [hall, cabin].map((b) => {
  const out: HouseOut = { corner, solids: new Solids(true), low: new Solids(true),
    walls: new Walls(), glows: [], names: new Map(), stops: [] };
  addBuilding(out, b, h, .3, { kind: () => KIND.tiled, y: (x, z) => h.at(x * 100, z * 100) / 100 });
  const buf = out.solids.buffers();
  return { mesh: new THREE.Mesh(geometryOf(buf, new THREE.Vector3()), new THREE.MeshBasicMaterial()), look: buf.attributes.look.array };
});
const camera = new THREE.PerspectiveCamera(fov, 16 / 9, .1, 200);
camera.position.set(x - corner[0], eye, z - corner[1]);
camera.lookAt(aim[0] - corner[0], aim[1], aim[2] - corner[1]);
camera.updateMatrixWorld();
const caster = new THREE.Raycaster(), meshes = models.map((p) => p.mesh);
function surface(col: number, row: number) {
  caster.setFromCamera(new THREE.Vector2((col - cx) / 2448, (cy - row) / 1377), camera);
  const hit = caster.intersectObjects(meshes)[0];
  if (!hit) return -1;
  const i = hit.object === models[0].mesh ? 0 : 1;
  return i * 100 + models[i].look[hit.face!.a * 4 + 3];
}
const spans = (row: number, l: number, r: number, kind: number) => {
  const pairs: number[][] = [];
  for (let u = l; u <= r; u++) {
    if (surface(u, row) !== kind) continue;
    const last = pairs.at(-1);
    if (last && last[1] === u - 1) last[1] = u;
    else pairs.push([u, u]);
  }
  return pairs;
};
try {
  const panes = [345, 415].map((row) => spans(row, 300, 570, STUFF.glass));
  for (const [i, ranges] of panes.entries()) {
    ok(ranges.length === 4, 'unexpected slivers through the window frames');
    for (const [j, [a, b]] of ranges.entries()) {
      ok(b - a > 21 && b - a < 30 && Math.abs((a + b) / 2 - (362 + i + 52 * j)) < 5);
    }
  }
  // Reading the silhouette between the corners used in the fit. Omit
  // the trees, pole and left neighbour's roof crossing over the eave.
  const roof = [[205, 239], [241, 222], [275, 209], [310, 197], [365, 189], [401, 187],
    [535, 199], [562, 206], [590, 213], [618, 225], [642, 236]];
  const residuals = roof.map(([col, observed]) => {
    let row = observed - 20;
    while (row <= observed + 20 && surface(col, row) < 0) row++;
    return row - observed;
  });
  console.log({ panes, roofResidualPixels: residuals });
  ok(residuals.every((p) => Math.abs(p) <= 5));
} finally {
  for (const { mesh } of models) mesh.geometry.dispose(), mesh.material.dispose();
}
