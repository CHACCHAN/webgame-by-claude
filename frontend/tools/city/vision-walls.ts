// The two groups of screens between the east exit and Seibu-Shinjuku.
// Inspect the surveyed façades, not the fitted screen coordinates.
//   bun tools/city/vision-walls.ts [-832,816,18 ...]     x,z,radius in m
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PER, SHEET, TILE, decodeSheet } from '../../src/game/city/format';
import { latticeAt } from '../../src/game/city/build';
import { tileOf } from '../../src/game/city/ground';

const dir = 'public/city/shinjuku';
const where = process.argv.slice(2);
const circles = (where.length ? where : ['-801,828,3', '-832,814,10', '-850,797,3', '-838,735,8', '-1022,685,3'])
  .map(s => s.split(',').map(Number));
const sheets = new Set<string>();
for (const [x, z, r] of circles) {
  if (!(r > 0 && r <= TILE) || !Number.isFinite(x + z + r)) throw Error('expected x,z,radius (0 < radius <= 128)');
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const d = TILE + r;
    sheets.add(Math.floor((x + a * d) / SHEET) + '_' + Math.floor((z + b * d) / SHEET));
  }
}

const num = (v: number) => +v.toFixed(3);
for (const key of sheets) {
  const sheet = decodeSheet(gunzipSync(readFileSync(dir + '/' + key + '.bin')));
  for (let k = 0; k < PER * PER; k++) {
    const x0 = sheet.i * SHEET + (k % PER) * TILE, z0 = sheet.j * SHEET + Math.floor(k / PER) * TILE;
    const { tile } = tileOf(sheet, k);
    for (const [id, b] of (tile?.buildings ?? []).entries()) {
      const walls = b.walls.map((wall, i) => {
        const a = 2 * i, c = (a + 2) % b.ring.length;
        const x = x0 + b.ring[a] / 100, z = z0 + b.ring[a + 1] / 100;
        const u = x0 + b.ring[c] / 100, v = z0 + b.ring[c + 1] / 100;
        const l = Math.hypot(u - x, v - z), nx = (v - z) / l, nz = (x - u) / l;
        const near = circles.some(([px, pz, r]) => {
          const t = Math.min(l, Math.max(0, (px - x) * -nz + (pz - z) * nx));
          return Math.hypot(px - x + t * nz, pz - z - t * nx) < r;
        });
        const ground = latticeAt(sheet.y, (x + u) / 2 + 2 * nx - sheet.i * SHEET, (z + v) / 2 + 2 * nz - sheet.j * SHEET);
        return { near, line: [i, x, z, u, v, l, nx, nz, wall.street, wall.gap, wall.set, ground].map(num).join(' ') };
      });
      if (!walls.some(w => w.near)) continue;
      console.log(key + '/' + k + '/' + id, 'base/top/floors', b.base / 10, (b.base + b.height) / 10, b.storeys, 'roof', [...new Set(b.roofs.flatMap(p => p.y.map(y => (b.base + y) / 10)))]);
      console.log('  # startX Z endX Z width normalX Z street gap setback ground2m');
      for (const w of walls) console.log(w.near ? '*' : ' ', w.line);
    }
  }
}
