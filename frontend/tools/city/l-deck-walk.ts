// Compare the pavements around L Tower with and without the crossing.
// bun --smol tools/city/l-deck-walk.ts [--flow]
import { KIND } from '../../src/game/city/format';
import { BODY, BUILT } from '../../src/game/city/people/ground';
import { FIELD, FIELDS, NEAR, TICKS } from '../../src/game/city/people/told';
import type { Door } from '../../src/game/city/people/trips';
import { LINK, walked } from '../../src/game/city/people/ways';
import { surveyPeople } from './people-survey';

const round = (x: number) => +x.toFixed(3);
function people(before: boolean) {
  const { sheet, cast } = surveyPeople();
  // A 1 cm shift on an upper parapet and a different yaw of the
  // tree by the covered stair, without moving either footprint.
  if (before) {
    sheet(-3, 1)!.tiles[11]!.buildings[16].roofs[14].ring[0]++;
    sheet(-2, 1)!.tiles[8]!.props.find(p => p.x === 738 && p.z === 9347)!.a++;
  }
  return cast;
}

const here = (x: number, z: number, east: boolean) =>
  x >= (east ? -1050 : -1105) && x < (east ? -975 : -1050) && z > (east ? 838 : 824) && z < 878;
function survey(before: boolean, east: boolean) {
  const cast = people(before);
  const { ways: w, ground: g, many, doors } = cast.region(east ? -2 : -3, 1)!;
  const local = (x: number, z: number) => here(x + g.x0, z + g.z0, east);
  const zebra = w.links.filter(l => l.kind === LINK.zebra && local((l.ax + l.bx) / 2, (l.az + l.bz) / 2))
    .map(l => [l.ax + g.x0, l.az + g.z0, l.bx + g.x0, l.bz + g.z0, l.signal]);
  const open = Array.from({ length: w.n }, (_, q) => q).filter(q => local(w.x[q], w.z[q]) && !w.gap(q));
  const entrances = doors.filter(d => local(d.x, d.z));
  const at = entrances.map(d => d.g);
  console.log({ east, before, open: open.length, doors: entrances.length, total: doors.length, zebra });
  console.log('local groups/s', entrances.reduce((n, d) => n + d.rate, 0));
  return { w, g, many, open, entrances, at, zebra, doors };
}

// Repeat Region.open's exit test even at the points skipped by the
// interval between doors. For the station steps the outlet is different.
function openExit({ x, z, ux, uz, deep, g: q, stairs }: Door, { g, w }: ReturnType<typeof survey>) {
  if (stairs) throw Error('Stairs need their own outlet');
  const long = deep - w.hi[q];
  for (let d = .8; d < long; d += .4) for (let o = -.45; o < .5; o += .45) {
    const a = x + ux * d + uz * o, b = z + uz * d - ux * o, k = g.kindAt(a, b);
    const bare = walked(k) || (k === KIND.road && (d > long - 1.2 || !g.inUse(a, b)));
    if ((!bare && (d > 1.5 || !o)) || (!o && g.clear(a, b) < (d > 1.5 ? .45 : .3))) return false;
  }
  for (let d = .1; d < .8; d += .3)
    if (g.clear(x + ux * d, z + uz * d, BODY.wall) < .42 && g.kindAt(x + ux * d, z + uz * d) !== BUILT) return false;
  return true;
}

function nearbyExit(d: Door, b: ReturnType<typeof survey>) {
  const { w, doors } = b;
  const free = (q: number) => {
    if (w.ring[q] !== w.ring[d.g] || Math.abs(q - d.g) > 36) return false;
    for (let i = Math.min(q, d.g); i <= Math.max(q, d.g); i++) if (w.gap(i)) return false;
    return true;
  };
  const distance = (n: Door) => Math.hypot(n.x - d.x, n.z - d.z);
  const other = doors.filter(n => !n.stairs && n.rate > 0 && free(n.g)).sort((a, b) => distance(a) - distance(b))[0];
  if (!other || !openExit(d, b) || !openExit(other, b)) throw Error('Check exit of ' + d.g);
  console.log('nearest', d.g, other.g, round(distance(other)), 'rates', d.rate.toFixed(5), other.rate.toFixed(5));
}

for (const east of [false, true]) {
  const a = survey(true, east), b = survey(false, east);
  const lost = a.open.filter(q => !b.open.includes(q));
  const added = b.open.filter(q => !a.open.includes(q));
  console.log({ lost, added });
  if (lost.length || added.length || JSON.stringify(a.zebra) !== JSON.stringify(b.zebra))
    process.exitCode = 1;
  // The generator changes the interval between origins above 0.12 people/m.
  // Distinguish resampling from a door with no way out to a free strip.
  for (const d of a.entrances) {
    if (!east) nearbyExit(d, b);
    const q = d.g;
    const reach = ({ w, g }: ReturnType<typeof survey>) =>
      g.front(w.x[q], w.z[q], w.nx[q], w.nz[q], w.hi[q] - .2, w.hi[q] + 20);
    const old = reach(a), current = reach(b);
    if (Math.abs(old - current) > .001) process.exitCode = 1;
    console.log('door', q, round(d.x + a.g.x0), round(d.z + a.g.z0),
      [round(a.many[q]), round(b.many[q])], 'wall', round(old), round(current),
      'depth', round(d.deep), 'used', b.at.includes(q));
  }
}

// Count the people visible to the worker, independently of render
// distance, time smoothing by Walkers and the player's vehicle.
if (process.argv.includes('--flow')) {
  const X = -1069, Z = 853, start = 1798099672, total = 720 * TICKS;
  for (const hour of ['dawn', 'night', 'rain']) for (const before of [true, false]) {
    const cast = people(before);
    const counts = [0, 0, 0, 0], seen = counts.map(() => new Set<number>());
    const blocks: number[][] = [], block = 120 * TICKS;
    for (let i = 0; i < total; i++) {
      const { ids, data } = cast.at(start * TICKS + i, X, Z, hour);
      if (i % block === 0) blocks.push([...counts].fill(0));
      for (let j = 0; j < ids.length; j++) {
        const k = j * FIELDS;
        if (data[k + FIELD.there] <= .5) continue;
        const x = data[k + FIELD.x], z = data[k + FIELD.z], d = Math.hypot(x - X, z - Z);
        const test = [d < NEAR, d < 55, here(x, z, false), here(x, z, true)];
        for (let q = 0; q < test.length; q++) if (test[q]) {
          counts[q]++;
          blocks.at(-1)![q]++;
          seen[q].add(ids[j]);
        }
      }
    }
    console.log(JSON.stringify({ hour, before, region: [NEAR, 55, 'west', 'east'],
      mean: counts.map(n => round(n / total)), unique: seen.map(s => s.size),
      blocks: blocks.map(a => a.map(n => round(n / block))) }));
  }
}
