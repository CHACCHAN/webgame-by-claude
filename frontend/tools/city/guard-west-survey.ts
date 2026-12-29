// Candidate façades, terraces and towers between 大ガード and the high-rises.
//   bun tools/city/guard-west-survey.ts > /tmp/west.json
//   "$PY" tools/city/guard-west-fit.py /tmp/west.json
// The reported positions are metres, absolute, in the same order as each ring.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PER, SHEET, TILE, decodeSheet } from '../../src/game/city/format';
import { tileOf } from '../../src/game/city/ground';

const blocks = [];
for (const i of [-2, -3, -4]) for (const j of [0, 1, 2]) {
  const src = 'public/city/shinjuku/' + i + '_' + j + '.bin';
  const sheet = decodeSheet(gunzipSync(readFileSync(src)));
  for (let k = 0; k < PER * PER; k++) {
    const x0 = i * SHEET + (k % PER) * TILE, z0 = j * SHEET + Math.floor(k / PER) * TILE;
    const plan = (xy: number[]) => Array.from({ length: xy.length / 2 }, (_, l) => [
      (x0 * 100 + xy[2 * l]) / 100, (z0 * 100 + xy[2 * l + 1]) / 100,
    ]);
    for (const [n, b] of (tileOf(sheet, k).tile?.buildings ?? []).entries()) {
      const near = x0 >= -1152 && x0 <= -896 && z0 >= 512 && z0 <= 768;
      if (b.height < (near ? 115 : 470)) continue;
      const ring = plan(b.ring);
      const min = Math.min(...ring.map(([x]) => x));
      if (min > -934) continue;
      const id = i + '_' + j + '/' + k + '/' + n;
      const roofs = b.roofs.map((r) => ({ ring: plan(r.ring), top: r.y.map((v) => (v + b.base) / 10) }));
      blocks.push({ id, ring, base: b.base / 10, top: (b.base + b.height) / 10, roofs });
    }
  }
}
console.log(JSON.stringify(blocks));
