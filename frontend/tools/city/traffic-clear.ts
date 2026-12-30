// Check where a vehicle envelope on the traffic worker's lanes or turns crosses
// a near tile's wall or post. The painted centre line is often a median. A
// geometric warning here still needs a look at the street: routes, lane
// changes, where buses can turn and the vehicle's actual hull matter.
//   bun --smol tools/city/traffic-clear.ts [--near=x,z,r] [--streets=15002,15014]
//     [--kind=taxi] [--height=metres] [--step=0.5] [--out=/tmp/hits.json]
import { writeFileSync } from 'node:fs';
import { SHEET } from '../../src/game/city/format';
import { TOWN } from '../../src/game/city/traffic/fleet';
import type { Spot } from '../../src/game/city/traffic/paths';
import { Tracks } from '../../src/game/city/traffic/tracks';
import { World, index, opt } from './ride-world';
import { fleetModels, trafficWorld } from './traffic-world';

const step = +opt('step', '0.5'), near = opt('near', '').split(',').map(Number);
const wanted = new Set(opt('streets', '').split(',').filter(Boolean).map(Number));
const kind = TOWN.find(t => t.id === opt('kind', 'taxi'));
const model = fleetModels().find(k => k.id === kind?.id);
if (!kind || !model) throw Error('Unknown traffic model');
const { wheel, box } = model, height = +opt('height', String(box[4]));
const track = Math.abs(wheel.at[0][0] - wheel.at[1][0]) / 2;
if (!(step > 0 && step <= 1) || !(height > 0 && height < 10) ||
    (opt('near', '') && (near.length !== 3 || !near.every(Number.isFinite) || near[2] <= 0))) throw Error('Check kind, step, height and near');
const l = Math.max(kind.length / 2, -box[2], box[5]), w = Math.max(kind.width / 2, -box[0], box[3]), reach = Math.hypot(l, w) + 0.5;

const { web, roads, marks, world } = await trafficWorld();
const tracks = new Tracks(web, roads, marks), pose: Spot = [0, 0, 0, 1];
const run = (lane: number) => web.runs[web.runOf[lane]];

// A path is checked by itself. At the very first metre of ground beyond a
// bridge the centre of the 50 cm cell can still be under its deck. A turn
// knows the lane it came from. For a lane require the same bridge height on
// every incoming connection, and no intervening stretch of open junction.
const approach = new Float64Array(web.n).fill(NaN);
const entered = new Uint8Array(web.lanes);
for (let turn = web.lanes; turn < web.n; turn++) {
  const from = web.from[turn], to = web.to[turn], { street, deck } = tracks.deckAt(from, web.length[from]);
  if (roads.streets[street].level > 0) approach[turn] = deck;
  const y = web.length[turn] < 1 ? approach[turn] : NaN;
  if (!entered[to]) approach[to] = y;
  else if (!(Math.abs(approach[to] - y) < 0.4)) approach[to] = NaN;
  entered[to] = 1;
}

// A wheel can leave the pack while the centre is still inside it.
const fallback = new Map<string, {
  street: number; sheet: string; outside: boolean; wheel: string; count: number;
  first: { path: number; along: number; x: number; z: number; height: number | null; deck: number };
}>();

function surface(e: number, s: number, x: number, z: number, dx: number, dz: number) {
  const { street, deck } = tracks.deckAt(e, s);
  // As in Traffic.knot, use an adjacent deck to set the search height only.
  // Never fill a hole with the height of an earlier street.
  const previous = s === 0 ? approach[e] : lastY;
  // Traffic.knot measures both wheel lines. An opening under the street
  // centre can just be the seam of two adjoining bridge decks.
  const from = Number.isFinite(deck) ? deck + 1.4 : Number.isFinite(previous) ? previous + 1.6 : (world.physics.heightAt(x, z) ?? 1e4) + 0.6;
  const support = (side: number) => {
    const wx = x + dz * side, wz = z - dx * side;
    const h = world.physics.surface(wx, wz, from);
    if (Number.isFinite(deck) && (h === null || h < deck - 1.4 || h > deck + (roads.streets[street].level < 1 ? 1.4 : 6))) {
      deckFallbacks++;
      const wheel = side > 0 ? 'left' : 'right', sheet = Math.floor(wx / SHEET) + '_' + Math.floor(wz / SHEET);
      const key = street + '/' + sheet + '/' + wheel, entry = fallback.get(key);
      if (entry) entry.count++;
      else fallback.set(key, { street, sheet, outside: !index.sheets.includes(sheet), wheel, count: 1,
        first: { path: e, along: s, x: wx, z: wz, height: h, deck } });
      return deck;
    }
    return h;
  };
  const left = support(track), right = support(-track);
  if (left === null || right === null) unsupported++;
  return { street, base: left === null ? right : right === null ? left : (left + right) / 2 };
}

// Separating axes of the vehicle rectangle and a vertical wall segment
// projected onto the road. (u, v) are longitudinal and lateral distances.
function wallGap(u: number, v: number, a: number, b: number) {
  const n = b - v, m = u - a;
  const normal = (Math.abs(n * u + m * v) - Math.abs(n) * l - Math.abs(m) * w) / (Math.hypot(n, m) || 1);
  return Math.max(normal, Math.min(u, a) - l, -Math.max(u, a) - l, Math.min(v, b) - w, -Math.max(v, b) - w);
}

type Hit = { path: number; turn: boolean; street: number; cls: number; name: string; body: string; along: number; gap: number; x: number; y: number; z: number; outline: number[] };
const hits = new Map<string, Hit>();
const paths = new Set<number>(), struck = new Set<number>();
let probes = 0, missing = 0, unsupported = 0, deckFallbacks = 0, lastY = NaN, jumps = 0;
const round = (n: number) => +n.toFixed(3);

function check(e: number, s: number) {
  const [x, z, dx, dz] = tracks.pose(e, s, 0, pose);
  if (near.length === 3 && Math.hypot(x - near[0], z - near[1]) > near[2] || !world.round(x, z)) {
    lastY = NaN;
    return;
  }
  const { street, base } = surface(e, s, x, z, dx, dz), { cls, name } = roads.streets[street];
  paths.add(e);
  probes++;
  const record = (body: string, gap: number, ...outline: number[]) => {
    const key = e + ':' + body;
    if (hits.has(key) && hits.get(key)!.gap <= gap) return;
    hits.set(key, { path: e, turn: e >= web.lanes, street, cls, name: roads.names[name], body, along: s,
      gap, x, y: base ?? NaN, z, outline });
  };
  if (base === null) {
    missing++;
    record('opening', 0);
    lastY = NaN;
    return;
  }
  if (Math.abs(base - lastY) > 0.24) {
    jumps++;
    record('step', -Math.abs(base - lastY), lastY);
  }
  lastY = base;
  for (let i = Math.floor((x - reach) / 4); i <= Math.floor((x + reach) / 4); i++) {
    for (let j = Math.floor((z - reach) / 4); j <= Math.floor((z + reach) / 4); j++) {
      const cell = World.cell(4 * i, 4 * j);
      for (const { t, k } of world.walls.get(cell) ?? []) {
        const q = t.data.stops;
        if (q[k + 5] <= base + 0.2 || q[k + 4] >= base + height) continue;
        const ax = t.x + q[k] - x, az = t.z + q[k + 1] - z, bx = t.x + q[k + 2] - x, bz = t.z + q[k + 3] - z;
        const gap = wallGap(ax * dx + az * dz, az * dx - ax * dz, bx * dx + bz * dz, bz * dx - bx * dz);
        if (gap >= 0) continue;
        struck.add(e);
        record(`wall ${t.key}/${k / 6}`, gap, x + ax, z + az, x + bx, z + bz, q[k + 4], q[k + 5]);
      }
      for (const { t, k } of world.posts.get(cell) ?? []) {
        const q = t.data.posts, foot = t.data.feet[k / 4];
        if (foot + q[k + 3] <= base + 0.2 || foot >= base + height) continue;
        const ax = t.x + q[k] - x, az = t.z + q[k + 1] - z;
        const u = Math.abs(ax * dx + az * dz) - l, v = Math.abs(az * dx - ax * dz) - w;
        const gap = Math.hypot(Math.max(0, u), Math.max(0, v)) + Math.min(0, Math.max(u, v)) - q[k + 2];
        if (gap >= 0) continue;
        struck.add(e);
        record(`post ${t.key}/${k / 4}`, gap, x + ax, z + az, q[k + 2], foot, foot + q[k + 3]);
      }
    }
  }
}

// Visit neighbouring routes together, keeping the near tile cache small.
const where = (e: number) => {
  const [x, z] = tracks.pose(e, web.length[e] / 2, 0, pose);
  return Math.floor(z / 256) * 1000 + Math.floor(x / 256);
};
const ids = Array.from(web.length, (_, e) => e).filter(e => !wanted.size ||
  (e < web.lanes ? [e] : [web.from[e], web.to[e]]).some(lane => run(lane).pieces.some(p => wanted.has(p.street))));
const order = ids.map(e => ({ e, place: where(e) })).sort((a, b) => a.place - b.place);
for (const [i, { e }] of order.entries()) {
  lastY = NaN;
  const n = Math.max(1, Math.ceil(web.length[e] / step));
  for (let k = 0; k <= n; k++) check(e, web.length[e] * k / n);
  if (process.argv.includes('--progress') && (i + 1) % 1000 === 0)
    console.error(`${i + 1}/${order.length} paths, ${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
}
const result = [...hits.values()].sort((a, b) => a.gap - b.gap);
const summary = { kind: kind.id, step, height, width: w * 2, length: l * 2, track, probes, missing, unsupported, deckFallbacks, jumps, paths: paths.size,
  lanes: [...paths].filter(e => e < web.lanes).length, struck: struck.size,
  walls: result.filter(q => q.body.startsWith('wall')).length, posts: result.filter(q => q.body.startsWith('post')).length };
console.log(JSON.stringify(summary));
for (const h of result.slice(0, +opt('list', '10')))
  console.log(`${h.turn ? 'turn' : 'lane'} ${h.path} street ${h.street} ${h.name || '-'} class ${h.cls} (${round(h.x)}, ${round(h.z)}) ${h.body} ${round(h.gap)} m`);
if (opt('out', '')) writeFileSync(opt('out', ''), JSON.stringify({ summary, hits: result, fallbacks: [...fallback.values()] }));
