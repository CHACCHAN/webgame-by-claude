// Door service by both regions. Count planned starts and finishes over a
// longer period than the expensive shoulder and shop-front walk-through.
// bun --smol tools/city/halc-north-trips.ts [6000|18000]
import { strict as assert } from 'node:assert';
import { surveyPeople } from './people-survey';

const { cast } = surveyPeople();
const start = 1798099792, seconds = Number(process.argv[2] ?? 6000);
assert(Number.isSafeInteger(seconds) && seconds > 0);
const dx = -58.81, dz = -11.71, length = Math.hypot(dx, dz);
const eye = { x: -1019, z: 800, r: 57 };
for (const i of [-3, -2]) {
  const g = cast.region(i, 1)!;
  const uv = (x: number, z: number) => {
    const a = x + g.ground.x0 + 989.35, b = z + g.ground.z0 - 813.06;
    return [(a * dx + b * dz) / length, (-a * dz + b * dx) / length];
  };
  const found = g.doors.map(d => uv(d.x, d.z)).filter(([u, v]) => Math.abs(v) < .1 && u > 0 && u < length).map(([u]) => u);
  console.log(i, 'north wall', found.map(u => +u.toFixed(3)));
  assert.equal(found.length, i === -3 ? 6 : 7);
  for (const hour of ['night', 'dawn', 'rain'] as const) {
    const seen = new Set<string>(), used = new Map<string, { parties: number; heads: number; id: number; first: number }>();
    for (let n = 0; n < seconds; n += 8) {
      g.think(start + n, 8, hour, eye.x, eye.z, eye.r);
      for (const p of g.parties) {
        // IDs alone wrap on the busiest routes.
        const key = p.id + '/' + p.start;
        if (seen.has(key) || p.plan || !p.n || !p.near(eye.x, eye.z, eye.r)) continue;
        seen.add(key);
        for (const back of [false, true]) {
          const j = back ? p.n - 1 : 0, t = back ? p.end : p.start;
          if (t < start || t >= start + seconds) continue;
          const [u, v] = uv(p.x[j], p.z[j]);
          if (Math.abs(v + p.deep) > .09 || u < 0 || u > length) continue;
          const d = found.reduce((a, b) => Math.abs(a - u) < Math.abs(b - u) ? a : b);
          if (Math.abs(d - u) > .4) continue;
          const name = (back ? 'in' : 'out') + '/' + d.toFixed(3);
          let row = used.get(name);
          if (!row) used.set(name, row = { parties: 0, heads: 0, id: p.id, first: t });
          row.parties++;
          row.heads += p.heads;
          if (t < row.first) row.first = t, row.id = p.id;
        }
      }
    }
    for (const [name, row] of used)
      console.log('arrive', i, hour, name, row.parties, row.heads, row.id, row.first.toFixed(3));
    console.log('examined', i, hour, seen.size);
  }
}
