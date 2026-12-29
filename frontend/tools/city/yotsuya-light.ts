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

const sh = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/0_2.bin')));
const b = sh.tiles[11]!.buildings[16], q = b.ring;
const x = 384 + q[20] / 100, z = 1280 + q[21] / 100;
const a = 384 + q[22] / 100, c = 1280 + q[23] / 100;
const end = new Plane(x, z, a, c, b.base / 10, Math.hypot(x - a, z - c));

for (const path of process.argv.slice(2)) {
  const bytes = readFileSync(join(path, 'night-fork.jpg'));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const line = readFileSync(join(path, 'capture.log'), 'utf8').split('\n').find((s) => s.startsWith('night fork ') && s.includes(hash));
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
  const profiles: number[] = [], dark: number[] = [];
  for (let i = 0; i < 24; i++) {
    const y = i ? 6.23 + i * (b.height / 10 - 6.23) / 24 - .09 : 5.85;
    const d = i === 0 ? -.89 : i % 2 ? -.6 : -.302;
    const [l, r] = [1.38, 3.25].map((u) => {
      const p = new Vector3(...end.p(u, y, d)).applyMatrix4(clip);
      return { u: (p.x + 1) * w / 2, v: (1 - p.y) * h / 2 };
    });
    if (Math.min(l.v, r.v) < 7 || Math.max(l.v, r.v) >= h - 7) continue;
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
}
