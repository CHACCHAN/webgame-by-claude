// bun tools/city/nichome-fit.ts [capture.log ...]
// Approximate the view from the north and the view from the west.
// Readings and limits in docs/realism/nichome. No photograph is needed.
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet } from '../../src/game/city/format';

const sh = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-1_2.bin')));

const views = JSON.parse(readFileSync('../docs/realism/views/nichome.json', 'utf8'));
const east = [
  [5, 7, 0, 31.75, 1380, 397], [5, 7, 1, 31.75, 1238, 619],
  [5, 7, 0, 8.1, 1414, 1155], [5, 7, 1, 0, 1269, 1415],
  [1, 2, 2, 9.8, 1481, 1060], [1, 2, 1, 9.8, 1542, 1040],
  [1, 0, 2, 13.9, 1571, 905], [1, 0, 1, 13.9, 1814, 884],
  [1, 0, 2, 0, 1605, 1430], [1, 0, 1, 0, 1856, 1430],
  [1, 20, 1, 0, 640, 1424],
];
const corner = [
  [5, 7, 0, 31.75, 364, 46], [5, 7, 1, 31.75, 232, 140],
  [5, 7, 0, 8.1, 361, 378],
  [1, 2, 2, 9.8, 384, 333], [1, 2, 1, 9.8, 432, 320],
  [1, 0, 2, 13.9, 447, 266], [1, 0, 1, 13.9, 561, 264],
  [1, 0, 2, 3.85, 451, 435], [1, 0, 1, 3.85, 571, 434],
  [1, 0, 0, 3.85, 648, 426],
];

// Each row gives a tile, building, vertex, metres above the base and
// pixel column and row. The two cornice levels are estimates.
function calibrate(label: string, w: number, h: number, marks: number[][], seed: number[]) {
  const controls = marks.map(([k, i, j, height, u, v]) => {
    const b = sh.tiles[k]!.buildings[i];
    return { X: -384 + b.ring[2 * j] / 100, Z: (k === 1 ? 1024 : 1152) + b.ring[2 * j + 1] / 100,
      Y: b.base / 10 + height, u, v };
  });

  const eye = 37.7, rad = Math.PI / 180;
  function project({ X, Z, Y }: typeof controls[number], [x, z, yaw, pitch, f]: number[]) {
    const a = yaw * rad, b = pitch * rad, d = Math.sin(a) * (X - x) + Math.cos(a) * (Z - z);
    const s = f / (d * Math.cos(b) + (Y - eye) * Math.sin(b));
    return [w / 2 + s * (Math.sin(a) * (Z - z) - Math.cos(a) * (X - x)),
      h / 2 - s * ((Y - eye) * Math.cos(b) - d * Math.sin(b))];
  }

  function rms(camera: number[], marks = controls) {
    return Math.sqrt(marks.reduce((sum, p) => {
      const [u, v] = project(p, camera);
      return sum + (u - p.u) ** 2 + (v - p.v) ** 2;
    }, 0) / marks.length);
  }

  // Fit metres, yaw, pitch and the focal length together.
  function fit(marks = controls) {
    const scale = [2, 2, 2, 2, 30];
    const loss = (p: number[]) => rms(p, marks);
    const simplex = [seed, ...scale.map((_, i) => seed.map((v, j) => i === j ? v + scale[i] : v))];
    for (let k = 0; k < 480; k++) {
      simplex.sort((a, b) => loss(a) - loss(b));
      const centre = seed.map((_, j) => simplex.slice(0, 5).reduce((sum, v) => sum + v[j] / 5, 0));
      const step = (gain: number) => centre.map((x, i) => x + gain * (x - simplex[5][i]));
      const p = step(1), l = loss(p);
      if (l < loss(simplex[0])) {
        const q = step(2);
        simplex[5] = loss(q) < l ? q : p;
      } else if (l < loss(simplex[4])) simplex[5] = p;
      else {
        const q = step(l < loss(simplex[5]) ? .5 : -.5);
        if (loss(q) < loss(simplex[5])) simplex[5] = q;
        else for (let i = 1; i <= 5; i++) simplex[i] = simplex[i].map((v, j) => .5 * (v + simplex[0][j]));
      }
    }
    return simplex[0];
  }

  const camera = fit();
  const [x, z, yaw, pitch, f] = camera;
  const positions = controls.map((p) => project(p, camera).map(Math.round));
  const other = controls.map((_, i) => fit(controls.filter((_, j) => j !== i)));
  const drift = Math.max(...other.map(([u, v]) => Math.hypot(x - u, z - v)));
  const fov = Math.atan(w * 9 / (32 * f)) * 360 / Math.PI;
  const aim = [x + 60 * Math.sin(rad * yaw), eye + 60 * Math.tan(rad * pitch), z + 60 * Math.cos(rad * yaw)];
  console.log({ label, camera, rms: rms(camera), positions, drift, fov, aim });

  const view = views.find((v: unknown[]) => v[0] === label);
  ok(Math.abs(fov - view[3].fov) < .001);
  for (const [i, value] of [x, eye, z, ...aim].entries()) ok(Math.abs(value - +view[i < 3 ? 1 : 2][i % 3]) < .001);
  ok(rms(camera) < .019 * w && drift < 5.2);

  // If a browser capture is given, reproject into the source image
  // with its actual world matrix. A 16:9 crop changes the vertical
  // bounds but keeps the optical centre and horizontal span.
  for (const log of process.argv.slice(2)) {
    const rows = readFileSync(log, 'utf8').trim().split('\n');
    for (const hour of ['dawn', 'night']) {
      const row = rows.find((line) => line.startsWith(hour + ' ' + label + ' '));
      ok(row, log + ' missing ' + label);
      const q: { view: number[]; size: number[]; fov: number } = JSON.parse(row.slice(row.indexOf('{')));
      const m = q.view, focal = w * q.size[1] / q.size[0] / (2 * Math.tan(q.fov * rad / 2));
      let sum = 0, shifted = 0;
      for (const p of controls) {
        const dot = (i: number) => (p.X - m[12]) * m[i] + (p.Y - m[13]) * m[i + 1] + (p.Z - m[14]) * m[i + 2];
        const size = focal / -dot(8), u = w / 2 + dot(0) * size, v = h / 2 - dot(4) * size;
        const [fitX, fitY] = project(p, camera);
        shifted = Math.max(shifted, Math.hypot(fitX - u, fitY - v));
        sum += (u - p.u) ** 2 + (v - p.v) ** 2;
      }
      const residual = Math.sqrt(sum / controls.length);
      console.log({ log, hour, label, residual, shifted });
      ok(Math.abs(residual - rms(camera)) < .02 && shifted < .12);
    }
  }
}

calibrate('front', 700, 467, corner, [-292, 1103, 32, 21, 470]);
calibrate('street', 2000, 1500, east, [-316, 1098, 50, 19, 1800]);

// Rectify the 600 by 800 elevation. The bottom left corner is partly
// behind a tree, and the top edge is the estimated cornice below the attic.
const roof = sh.tiles[5]!.buildings[7].ring;
const width = Math.hypot(roof[2] - roof[0], roof[3] - roof[1]) / 100;
const [x0, y0] = [105, 778], [x1, y1] = [356, 782], [x2, y2] = [317, 163], [x3, y3] = [134, 312];
const p = x1 - x2, q = x3 - x2, r = x0 - x1 + x2 - x3;
const s = y1 - y2, t = y3 - y2, u = y0 - y1 + y2 - y3;
const g = (r * t - q * u) / (p * t - q * s), k = (p * u - r * s) / (p * t - q * s);
function onWall(x: number, y: number) {
  const a = x1 - x0 + g * (x1 - x), b = x3 - x0 + k * (x3 - x);
  const d = y1 - y0 + g * (y1 - y), e = y3 - y0 + k * (y3 - y);
  const den = a * e - d * b;
  return [(e * (x - x0) - b * (y - y0)) * width / den,
    (a * (y - y0) - d * (x - x0)) * 31.75 / den];
}

const xs = [[133, 546], [164, 532], [193, 521], [228, 506], [263, 496], [304, 484]]
  .map(([x, y]) => onWall(x, y)[0]);
const ys = [[307, 531, 579], [305, 461, 505], [303, 402, 439], [302, 347, 378],
  [298, 300, 326], [295, 254, 276], [293, 202, 234]]
  .map(([x, a, b]) => (onWall(x, a)[1] + onWall(x, b)[1]) / 2);
const horizontal = (xs[5] - xs[0]) / 5, vertical = (ys[6] - ys[0]) / 6;
const peak = onWall(201, 580);
console.log({ width, xs, ys, horizontal, vertical, peak });
ok(Math.abs(horizontal - 3.35) < .12 && Math.abs(vertical - 3.29) < .12 && Math.abs(peak[1] - 9.8) < .15);
