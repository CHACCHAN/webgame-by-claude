// bun tools/city/yotsuya-light.ts <capture directory> ...
// Project the tubes below the eastern landings into the actual night
// frame. Compare JPEG values in the game. These are not light levels.
import { ok } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { decodeSheet } from '../../src/game/city/format';
import { Plane } from '../../src/game/city/shops';
import { YOTSUYA } from '../../src/game/city/yotsuyaLot';

const sh = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/0_2.bin')));
const b = sh.tiles[11]!.buildings[16], q = b.ring;
function wall(i: number) {
  const x = 384 + q[2 * i] / 100, z = 1280 + q[2 * i + 1] / 100;
  const a = 384 + q[2 * i + 2] / 100, c = 1280 + q[2 * i + 3] / 100;
  return new Plane(x, z, a, c, b.base / 10, Math.hypot(x - a, z - c));
}
const end = wall(10);

async function capture(path: string, view: string) {
  const bytes = readFileSync(join(path, 'night-' + view + '.jpg'));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const line = readFileSync(join(path, 'capture.log'), 'utf8').split('\n')
    .find((s) => s.startsWith('night ' + view + ' ') && s.includes(hash));
  ok(line, path);
  const row = JSON.parse(line.slice(line.indexOf('{')));
  ok(row.sha256 === hash && row.clock === 1798099792 && !row.errors && row.streetErrors.length === 0);
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  ok(w === row.size[0] && h === row.size[1] && w === 1280 && h === 720 && info.channels === 3);
  const clip = new PerspectiveCamera(row.fov, w / h).projectionMatrix.multiply(new Matrix4().fromArray(row.view).invert());
  const luma = (u: number, v: number) => {
    const i = 3 * (v * w + u);
    return .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
  };
  function project(f: Plane, u: number, y: number, d: number) {
    const p = new Vector3(...f.p(u, y, d)).applyMatrix4(clip);
    return { u: (p.x + 1) * w / 2, v: (1 - p.y) * h / 2 };
  }
  // Include the frames, handrails and anyone in front of them. Collect
  // each actual pixel once, testing its centre against all four edges.
  function panel(f: Plane, left: number, right: number, low: number, high: number, d: number) {
    const corners = [[left, high], [right, high], [right, low], [left, low]].map(([u, y]) => project(f, u, y, d));
    const sx = corners.map((p) => p.u), sy = corners.map((p) => p.v);
    const x0 = Math.floor(Math.min(...sx)), x1 = Math.ceil(Math.max(...sx));
    const y0 = Math.floor(Math.min(...sy)), y1 = Math.ceil(Math.max(...sy));
    ok(x0 >= 0 && x1 <= w && y0 >= 0 && y1 <= h, view);
    const shades: number[] = [];
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
      if (corners.every((a, i) => {
        const b = corners[(i + 1) % corners.length];
        return (b.u - a.u) * (v + .5 - a.v) >= (b.v - a.v) * (u + .5 - a.u);
      })) shades.push(luma(u, v));
    }
    ok(shades.length > 100, view);
    shades.sort((p, q) => p - q);
    const quantile = (p: number) => Math.round(shades[Math.floor(p * shades.length)]);
    return [shades.length, quantile(.1), quantile(.5), quantile(.9), quantile(.95)];
  }
  return { project, luma, panel };
}

for (const path of process.argv.slice(2)) {
  const { project, luma, panel } = await capture(path, 'fork');
  const profiles: number[] = [], dark: number[] = [];
  for (let i = 0; i < 24; i++) {
    const y = i ? 6.23 + i * (b.height / 10 - 6.23) / 24 - .09 : 5.85;
    const d = i === 0 ? -.89 : i % 2 ? -.6 : -.302;
    const [l, r] = [1.38, 3.25].map((u) => project(end, u, y, d));
    if (Math.min(l.v, r.v) < 7 || Math.max(l.v, r.v) >= 720 - 7) continue;
    const span: number[] = [];
    for (let u = Math.ceil(l.u); u < Math.floor(r.u); u++) {
      const v = Math.floor(l.v + (u + .5 - l.u) * (r.v - l.v) / (r.u - l.u));
      const peak = Math.max(...[-2, -1, 0, 1, 2].map((off) => luma(u, v + off)));
      span.push(peak - (luma(u, v - 6) + luma(u, v + 6)) / 2);
    }
    ok(span.length > 15);
    const contrast = span.sort((p, q) => p - q)[Math.floor(span.length / 2)];
    profiles.push(Math.round(contrast));
    if (contrast < 50) dark.push(i);
  }
  ok(profiles.length === 22);
  console.log({ path, profiles, dark });
  console.log('area in pixels, p10, median, p90, p95');
  console.log('fork', panel(end, .17, 4.36, 6.3, 51.6, 0));
  const blade = await capture(path, 'blade');
  console.log('blade', blade.panel(end, .17, 4.36, 6.3, 51.6, 0));
  for (const [name, view] of [['west', 'entrance'], ['northSide', 'lobby'], ['stair', 'garage']] as const) {
    const door = await capture(path, view), { wall: i, width, sill, depth, u } = YOTSUYA[name];
    console.log(name, door.panel(wall(i), u - width / 2, u + width / 2, sill + .12, sill + 2.14, -depth));
  }
}
