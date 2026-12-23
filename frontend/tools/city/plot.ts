// A map of the intermediates, to look at before anything is built from them.
//   CITY_WORK=… npx tsx tools/city/plot.ts <out.png> [x0 z0 x1 z1] [metres per pixel]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { Furniture, RawBuilding, RoadArea } from './plateau';

const work = process.env.CITY_WORK ?? '.';
const [out, ...rest] = process.argv.slice(2);
const [x0 = -4000, z0 = -4000, x1 = 4000, z1 = 4000, mpp = 4] = rest.map(Number);
const W = Math.round((x1 - x0) / mpp), H = Math.round((z1 - z0) / mpp);
const lines = <T>(f: string) => readFileSync(path.join(work, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as T);
const px = (v: number, o: number) => ((v - o) / mpp).toFixed(2);
const d = (r: number[]) => {
  let s = '';
  for (let i = 0; i < r.length; i += 2) s += `${i ? 'L' : 'M'}${px(r[i], x0)} ${px(r[i + 1], z0)}`;
  return s + 'Z';
};
const seen = (r: number[]) => {
  let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
  for (let i = 0; i < r.length; i += 2) (a = Math.min(a, r[i])), (b = Math.max(b, r[i])), (c = Math.min(c, r[i + 1])), (e = Math.max(e, r[i + 1]));
  return b > x0 && a < x1 && e > z0 && c < z1;
};
const layers = (process.env.LAYERS ?? 'road,area,bldg,frn').split(',');
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#d9d6cc"/>`;
if (layers.includes('road')) {
  for (const lod of [1, 2, 3]) for (const a of lines<RoadArea>('roadareas.ndjson')) {
    if (a.lod !== lod || !seen(a.ring)) continue;
    const fill = lod === 1 ? '#8f959c' : a.kind === 2000 ? '#c9b48a' : a.kind === 3000 ? '#6f9a55' : a.kind === 1020 ? '#4d545c' : '#5f676f';
    if (lod > 1 && !layers.includes('area')) continue;
    svg += `<path d="${d(a.ring)}${a.holes.map(d).join('')}" fill="${fill}" fill-rule="evenodd"/>`;
  }
}
if (layers.includes('bldg')) for (const b of lines<RawBuilding>('buildings.ndjson')) {
  if (!seen(b.ring)) continue;
  const h = b.top - b.base, t = Math.min(1, Math.log2(Math.max(h, 3) / 3) / 6);
  svg += `<path d="${d(b.ring)}" fill="hsl(${220 - t * 210} ${b.roofs ? 85 : 45}% ${62 - t * 18}%)" stroke="#333" stroke-width="${mpp < 1.5 ? 0.4 : 0}"/>`;
}
if (layers.includes('frn')) for (const f of lines<Furniture>('furniture.ndjson')) {
  const c = f.kind === 1110 ? '#fff' : f.kind === 1120 ? '#ff0' : f.kind < 2000 ? '#fd8' : f.kind === 2000 ? '#0aa' : f.kind < 4000 ? '#06f' : f.kind === 4200 ? '#f80' : f.kind === 4900 ? '#f0f' : '#a00';
  if (f.max[0] < x0 || f.min[0] > x1 || f.max[2] < z0 || f.min[2] > z1) continue;
  if (f.rings) for (const r of f.rings) svg += `<path d="${d(r)}" fill="${c}"/>`;
  else svg += `<circle cx="${px((f.min[0] + f.max[0]) / 2, x0)}" cy="${px((f.min[2] + f.max[2]) / 2, z0)}" r="${mpp < 1 ? 3 : 1.5}" fill="${c}"/>`;
}
svg += '</svg>';
await sharp(Buffer.from(svg), { unlimited: true }).png().toFile(out);
console.log(out, W, H);
