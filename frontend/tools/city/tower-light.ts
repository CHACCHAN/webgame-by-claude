// Compare the hotel's light strips at street scale. Input from city-look.cjs.
// bun tools/city/tower-light.ts night-tower.jpg after.log toho_Nacasa_7909.jpg
// Measurements only. Keep the photograph and captures outside Git.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { COURSES, DISPLAY } from '../../src/game/city/cinema';

const [image, log, reference] = process.argv.slice(2);
const bytes = readFileSync(image);
const hash = createHash('sha256').update(bytes).digest('hex');
const record = readFileSync(log, 'utf8').split('\n').find(line => /^(TRIAL )?night tower \{/.test(line) && line.includes(hash));
assert(record, 'No matching city-look capture for this night tower image');
const { view, fov, size, errors, streetErrors, sha256, hour, name } = JSON.parse(record.slice(record.indexOf('{')));
assert.equal(hash, sha256);
assert.equal(hour, 'night');
assert.equal(errors, '', 'CityStream must report no tile errors');
assert.deepEqual(streetErrors, []);
assert(view.length === 16 && view.every(Number.isFinite) && fov > 0);
const [width, height] = size;
const camera = new PerspectiveCamera(fov, width / height);
const worldToClip = camera.projectionMatrix.clone().multiply(new Matrix4().fromArray(view).invert());
const { x, z, base, nx, nz, w } = DISPLAY;
function project(h: number, lateral = 0) {
  const point = new Vector3(x + nz * lateral, base + h, z - nx * lateral).applyMatrix4(worldToClip);
  return [(point.x + 1) * width / 2, (1 - point.y) * height / 2];
}

// Solve the projected ordinate for height. Pixel coordinates refer to edges.
function elevation(row: number) {
  const v = 1 - 2 * row / height, m = worldToClip.elements;
  return ((v*m[3]-m[1])*x + (v*m[11]-m[9])*z + v*m[15]-m[13]) / (m[5]-v*m[7]) - base;
}
const top = COURSES[0][1], bottom = COURSES.at(-1)![1];
for (const [, h] of COURSES) assert(Math.abs(elevation(project(h)[1])-h) < 1e-6);

// The two end stripes anchor the transformation measured in SHINJUKU.md.
// Invert its perspective term to locate a row in the night photograph.
function photoRow(y: number) {
  const t = (top - elevation(y)) / (top - bottom);
  return 74.5 + 1063*t / (1.042 - .042*t);
}
async function read(input: string | Buffer, dimensions: number[]) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [...dimensions, 3]);
  return (left: number, right: number, a: number, b: number) => {
    assert(left >= 0 && right <= info.width && right > left && a >= 0 && b <= info.height && b > a);
    const sums = [0, 0, 0];
    for (let i = Math.floor(a); i < b; i++) {
      const share = Math.min(b, i + 1) - Math.max(a, i);
      for (let j = left; j < right; j++)
        for (let c = 0; c < 3; c++) sums[c] += share * data[(i * info.width + j) * 3 + c];
    }
    return sums.map(s => s / ((right - left) * (b - a)));
  };
}

const capture = await read(bytes, size), photo = await read(reference, [1280, 1920]);
function summary(rows: number[][]) {
  const avg = (c: number) => rows.reduce((s, row) => s + row[c], 0) / rows.length;
  // Display values after tone mapping and JPEG compression. Not photometry.
  const luma = rows.map(([r, g, b]) => .2126*r + .7152*g + .0722*b).sort((a, b) => a - b);
  const q = (p: number) => luma[Math.floor(p * luma.length)];
  return [avg(0), avg(1), avg(2), q(.10), q(.90), q(.90)-q(.10)].map(n => +n.toFixed(1));
}

// The luminous face runs from about column 622 to 776. Keep clear of
// both dark returns, as on the central two thirds of the game display.
console.log(name ?? 'capture', 'central two thirds, mean RGB, luma p10 / p90 / span (8 bit)');
for (const [label, start, end] of [['upper', 0, 1], ['middle', 1, 2], ['lower', 2, 3]] as const) {
  const boundary = (k: number) => Math.round(project(top - (top-bottom)*k/3)[1]);
  const gameRows = [], referenceRows = [];
  for (let y = boundary(start); y < boundary(end); y++) {
    const h = elevation(y + .5);
    const left = Math.round(project(h, -w/3)[0]), right = Math.round(project(h, w/3)[0]);
    gameRows.push(capture(left, right, y, y+1));
    referenceRows.push(photo(648, 750, photoRow(y), photoRow(y+1)));
  }
  console.log(label, gameRows.length, 'rows', 'game', summary(gameRows), 'photo', summary(referenceRows));
}
