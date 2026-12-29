// Audit pedestrian changes at identical times and positions.
//   bun tools/city/people-route.ts [guard,arcade,ichiban,east,ring] [night] [second] [samples] [step s]
// A gate is a section across a physical walk. Count distinct, fully planned
// parties seen in the sample whose path crosses all its gates, in order.
// Count people separately, from Cast after giving way, as in the worker.
import { SHEET } from '../../src/game/city/format';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import type { Party } from '../../src/game/city/people/trips';
import { LINK } from '../../src/game/city/people/ways';
import { roll } from '../../src/game/city/traffic/timetable';
import { surveyPeople } from './people-survey';

type Gate = [x: number, z: number, endX: number, endZ: number];
interface Location { at: [number, number]; walks?: Record<string, Gate[]> }
const places: Record<string, Location> = {
  guard: { at: [-923, 708], walks: {
    gallery: [[-941, 680.1, -941, 683.35], [-924, 679.2, -924, 682.34], [-904, 678.3, -904, 681.3]],
    north: [[-941, 684.25, -941, 686.5], [-924, 683.35, -924, 685.4], [-904, 682.3, -904, 683.9]],
    south: [[-932, 728, -932, 731.2], [-916, 732.7, -916, 735.3], [-893, 737.5, -893, 740.7]],
  } },
  arcade: { at: [-969, 755], walks: {
    roof: [[-972, 746, -966.5, 746], [-969, 769, -963.8, 769], [-965.3, 799, -960, 799]],
  } },
  ichiban: { at: [-819.2, 699] }, east: { at: [-817, 881] }, ring: { at: [-1410, 821] },
};
const [which = Object.keys(places).join(','), hour = 'night', from = '1798099792', count = '12', step = '37'] = process.argv.slice(2);
if (!['night', 'rain', 'dawn'].includes(hour) || !Number.isSafeInteger(+from * TICKS) || !Number.isSafeInteger(+step * TICKS) || +step <= 0 || !Number.isSafeInteger(+count) || +count < 1) throw new Error('invalid hour, clock or sample size');

function crosses(p: Party, [x, z, u, v]: Gate) {
  if (Math.min(x, u) > p.box[2] || Math.max(x, u) < p.box[0] || Math.min(z, v) > p.box[3] || Math.max(z, v) < p.box[1]) return -1;
  for (let k = 1; k < p.n; k++) {
    const a = p.x[k - 1] + p.x0, b = p.z[k - 1] + p.z0;
    const dx = p.x[k] - p.x[k - 1], dz = p.z[k] - p.z[k - 1], det = dx * (v - z) - dz * (u - x);
    if (!det) continue;
    const t = ((x - a) * (v - z) - (z - b) * (u - x)) / det, s = ((x - a) * dz - (z - b) * dx) / det;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return k - 1 + t;
  }
  return -1;
}

const { cast } = surveyPeople();
for (const place of which.split(',')) {
  const { at: [x, z], walks = {} } = places[place], counts: number[] = [], local: number[] = [], half: number[] = [];
  const gates = Object.entries(walks).map(([name, walk]) => ({ name, walk, hit: walk.map(() => 0), both: [0, 0] }));
  const seen = new WeakSet<Party>();
  for (let k = 0; k < +count; k++) {
    const t = (+from + k * +step) * TICKS, tick = cast.at(t, x, z, hour);
    let n = 0, near = 0, shown = 0;
    for (let i = 0; i < tick.data.length; i += FIELDS) {
      if (tick.data[i + FIELD.there] <= 0.5) continue;
      n++;
      // Same party selection as Walkers.feed at medium detail. This is
      // before movement around vehicles and the page's fade-in.
      const id = tick.ids[i / FIELDS];
      if (roll(id - id % 4, 0x5a, 0x71) < 0.5) shown++;
      if (Math.hypot(tick.data[i] - x, tick.data[i + 1] - z) <= 60) near++;
    }
    counts.push(n);
    local.push(near);
    half.push(shown);
    if (gates.length) for (const region of cast.regions.values()) for (const p of region?.parties ?? []) {
      if (p.plan || seen.has(p) || p.start > t / TICKS || p.end < t / TICKS || !p.near(x, z, 100)) continue;
      seen.add(p);
      for (const { walk, hit, both } of gates) {
        const ts = walk.map(g => crosses(p, g));
        ts.forEach((d, i) => { if (d >= 0) hit[i]++; });
        if (ts.some(d => d < 0)) continue;
        if (ts.every((d, i) => !i || d > ts[i - 1])) both[0]++;
        if (ts.every((d, i) => !i || d < ts[i - 1])) both[1]++;
      }
    }
  }
  // Use a single region's graph, including its rim. Counting the common
  // parts of two neighbouring graphs twice would hide missing links.
  const { ways: w, ground: g, doors } = cast.region(Math.floor(x / SHEET), Math.floor(z / SHEET))!;
  const inside = (u: number, v: number) => Math.hypot(u + g.x0 - x, v + g.z0 - z) <= 100;
  const zebra = w.links.filter(l => l.kind === LINK.zebra && inside((l.ax + l.bx) / 2, (l.az + l.bz) / 2));
  let open = 0;
  for (let q = 0; q < w.n; q++) if (inside(w.x[q], w.z[q]) && !w.gap(q)) open++;
  const average = (ns: number[]) => Math.round(ns.reduce((a, b) => a + b) / ns.length * 10) / 10;
  console.log(JSON.stringify({ place, hour, from: +from, step: +step, counts, mean: average(counts), medium: [half[0], average(half)], within60: average(local), within100: { open, doors: doors.filter(d => inside(d.x, d.z)).length, crossings: zebra.length, withLight: zebra.filter(l => l.signal >= 0).length }, paths: gates.map(({ name, hit, both }) => ({ name, hit, both })) }));
}
