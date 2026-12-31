// Goes along every street of a pack, at every level and on its outer lanes too, and asks what a vehicle would ask: does
// the ground go on, without a hole and without a step, at the height the network says, and does nothing stand in the way
// that a vehicle would run into? `drive.ts` drives a vehicle along a few of them; this looks at all of them.
//   bun tools/city/ride.ts [--pack=<dir>] [--list=12] [--level=1] [--near=x,z,r] [--walk] [--out=<all faults.json>] [--workers=1] [--progress]
// `--raw`: skip the parks, stations and landmarks added to the sheets by the city worker (for a comparison with the pack).
// `--tracks`: along the railway's tracks instead, which have to lie on the ground or a bridge at the height the trains run at.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, type Street } from '../../src/game/city/format';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { PACK, World, index, opt } from './ride-world';

const SHARDS = Math.max(1, +opt('workers', '1')), WALK = process.argv.includes('--walk'), TRACKS = process.argv.includes('--tracks');

/** a place where something is wrong, on street `s` */
interface Fault { what: string; x: number; z: number; y: number; by: number; s: number; level: number; off: number; text: string; body?: string }
/** what is ridden, and how a fault on it is called; `least`: how far off its height counts (m) */
type Way = Pick<Street, 'line' | 'y' | 'l' | 'r' | 'level' | 'cls' | 'ma' | 'mb'>;
const ways = (): { list: Way[]; call: (id: number) => string } => {
  if (!TRACKS) {
    const roads = decodeRoads(gunzipSync(readFileSync(`${PACK}/roads.bin`)));
    return { list: roads.streets, call: (id) => `class ${roads.streets[id].cls} street ${id} ${roads.names[roads.streets[id].name] ?? ''}` };
  }
  const { tracks, lines } = index;
  return {
    list: tracks.map(({ pts, level }) => ({ line: pts.filter((_, i) => i % 3 < 2).map((v) => v * 10), y: pts.filter((_, i) => i % 3 === 2).map((v) => v * 100), l: 0, r: 0, level, cls: 1, ma: 0, mb: 0 })),
    call: (id) => `track ${id} ${lines[tracks[id].name] || 'a siding'}${tracks[id].main ? '' : ' (siding)'}`,
  };
};

const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) => {
  const D = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
  if (Math.abs(D) < 1e-9) return false;
  const u = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / D, v = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / D;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1;
};

/** along one street, `off` m to the left of its line. `apart`: how often the network's height is so many cm off the ground, by what it is */
function ride(w: World, s: Way, id: number, off: number, faults: Fault[], apart: number[][]): number {
  const n = s.line.length / 2, run = [0], P: { x: number; z: number; dx: number; dz: number; s: number }[] = [];
  for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(s.line[2 * i] - s.line[2 * i - 2], s.line[2 * i + 1] - s.line[2 * i - 1]) / 10);
  const L = run[n - 1], from = off ? Math.min(L / 2, Math.max(8, s.ma / 10 + 2)) : 0, to = off ? Math.max(L / 2, L - Math.max(8, s.mb / 10 + 2)) : L;
  for (let i = 1, u = from; i < n; i++) {
    const ax = s.line[2 * i - 2] / 10, az = s.line[2 * i - 1] / 10, l = run[i] - run[i - 1], dx = (s.line[2 * i] / 10 - ax) / (l || 1), dz = (s.line[2 * i + 1] / 10 - az) / (l || 1);
    for (; u <= Math.min(run[i], to); u += 0.5) P.push({ x: ax + dx * (u - run[i - 1]) + dz * off, z: az + dz * (u - run[i - 1]) - dx * off, dx, dz, s: u });
  }
  const told = (u: number) => {
    if (s.y.length < 2) return null;
    const f = (u / (L || 1)) * (s.y.length - 1), i = Math.min(s.y.length - 2, Math.floor(f));
    return (s.y[i] + (s.y[i + 1] - s.y[i]) * (f - i)) / 100;
  };
  const say = (what: string, p: { x: number; z: number }, y: number, by: number, text = '', body?: string) => faults.push({ what, x: p.x, z: p.z, y, by, s: id, level: s.level, off, text, body });
  let gone = 0;
  // (a street on the ground from its middle to both ends: it may begin under the bridge it leads up to)
  const mid = s.level ? 0 : P.length >> 1;
  for (const way of mid ? [P.slice(mid), P.slice(0, mid + 1).reverse()] : [P]) {
    let y: number | null = null, last: (typeof P)[number] | null = null;
    for (const p of way) {
      if (!w.round(p.x, p.z)) {
        (y = null), (last = null);
        continue;
      }
      gone += 0.5;
      const t = told(p.s), now = w.physics.surface(p.x, p.z, (t !== null ? t + 0.4 : y ?? w.physics.heightAt(p.x, p.z) ?? 0) + 0.6);
      if (now === null) {
        say('hole', p, y ?? t ?? 0, 0);
        (y = null), (last = null);
        continue;
      }
      if (t !== null && !off) apart[s.level ? 1 : 0][Math.min(200, Math.round(Math.abs(now - t) * 100))]++;
      // (who is put down on the road, or a gate that stands there, takes the network's word for it)
      if (t !== null && !off && !TRACKS && Math.abs(now - t) > 0.1) say('high', p, now, now - t);
      if (t !== null && Math.abs(now - t) > (TRACKS ? 0.3 : 0.6) && !off) say('off', p, now, now - t, `the network says ${t.toFixed(1)}`);
      if (y !== null && last && Math.hypot(p.x - last.x, p.z - last.z) < 1.2) {
        if (Math.abs(now - y) > 0.24) say('step', p, now, now - y);
        const seen = new Set<string>(), mx = (p.x + last.x) / 2, mz = (p.z + last.z) / 2;
        // A crossing is <0.6 m from the midpoint, a wall sample at most another 0.5 m.
        for (let a = Math.floor((mx - 1.1) / 4); a <= Math.floor((mx + 1.1) / 4); a++)
          for (let b = Math.floor((mz - 1.1) / 4); b <= Math.floor((mz + 1.1) / 4); b++)
            for (const { t: T, k } of w.walls.get(World.cell(4 * a, 4 * b)) ?? []) {
              const q = T.data.stops;
              if (seen.has(`${T.key}/${k}`)) continue;
              seen.add(`${T.key}/${k}`);
              if (q[k + 5] < now + 0.2 || q[k + 4] > now + 1.4 || !cross(last.x, last.z, p.x, p.z, T.x + q[k], T.z + q[k + 1], T.x + q[k + 2], T.z + q[k + 3])) continue;
              say('wall', p, now, 0, `${q[k + 4].toFixed(1)}…${q[k + 5].toFixed(1)}`, `${T.key}/${k / 6}`);
            }
        for (const { t: T, k } of w.posts.get(World.cell(p.x, p.z)) ?? []) {
          const q = T.data.posts, foot = T.data.feet[k / 4], d = Math.hypot(T.x + q[k] - p.x, T.z + q[k + 1] - p.z);
          if (d < q[k + 2] + 0.8 && foot < now + 1.4 && foot + q[k + 3] > now + 0.2) say('post', p, now, d, `r ${q[k + 2].toFixed(2)}`, `${T.key}/${k / 4}`);
        }
      }
      (y = now), (last = p);
    }
  }
  return gone;
}

// The first node of a long street can be well outside the requested spot.
function passes(line: number[], near: number[]) {
  if (near.length < 3) return true;
  const [x, z, r] = near;
  for (let i = 2; i < line.length; i += 2) {
    const ax = line[i - 2] / 10, az = line[i - 1] / 10, dx = line[i] / 10 - ax, dz = line[i + 1] / 10 - az;
    const u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(ax + dx * u - x, az + dz * u - z) < r) return true;
  }
  return false;
}

if (process.argv[2] === 'shard') {
  await initRapier();
  const w = new World(), k = +process.argv[3], only = opt('level', ''), near = opt('near', '').split(',').map(Number), faults: Fault[] = [], gone: Record<number, number> = {}, apart = [0, 1].map(() => new Array<number>(201).fill(0));
  // (street by street, those of one neighbourhood together)
  const place = (s: Way) => Math.floor(s.line[1] / 10 / 256) * 1000 + Math.floor(s.line[0] / 10 / 256), list = ways().list.map((s, id) => ({ s, id })).filter(({ s }) => (WALK || s.cls > 0) && (only === '' || Math.abs(s.level) >= +only) && passes(s.line, near)).sort((a, b) => place(a.s) - place(b.s) || a.id - b.id);
  const batch = list.slice(Math.floor((k * list.length) / SHARDS), Math.floor(((k + 1) * list.length) / SHARDS));
  let done = 0;
  for (const { s, id } of batch) {
    // (streets under the ground that no underpass of ours are, are not in the list)
    const l = s.l / 10, r = s.r / 10;
    for (const off of l + r > 5 ? [0, l - 1.3, 1.3 - r] : [0]) gone[s.level] = (gone[s.level] ?? 0) + ride(w, s, id, off, faults, apart);
    done++;
    if (process.argv.includes('--progress') && (done % 500 === 0 || done === batch.length))
      console.error(`shard ${k}: ${done}/${batch.length} streets, ${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
  }
  // (whole: what does not go into the pipe at once is lost when the process ends)
  await new Promise<void>((ok) => process.stdout.write(JSON.stringify({ faults, gone, apart }) + '\n', () => ok()));
  process.exit(0);
}

const t0 = performance.now(), parts = await Promise.all(Array.from({ length: SHARDS }, (_, k) => new Promise<{ faults: Fault[]; gone: Record<number, number>; apart: number[][] }>((ok, bad) => {
  const c = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), 'shard', `${k}`, ...process.argv.slice(2)], { stdio: ['ignore', 'pipe', 'inherit'] }), out: Buffer[] = [];
  c.stdout.on('data', (b: Buffer) => out.push(b));
  c.on('error', bad);
  c.on('close', (code, signal) => {
    if (code !== 0 || signal) return bad(new Error(`shard ${k}: ${signal ?? code}`));
    try {
      ok(JSON.parse(Buffer.concat(out).toString().trim().split('\n').pop()!));
    } catch (error) {
      bad(error);
    }
  });
}))), faults = parts.flatMap((p) => p.faults), gone: Record<string, number> = {};
for (const p of parts) for (const [l, m] of Object.entries(p.gone)) gone[l] = (gone[l] ?? 0) + m;
console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s; metres ridden by level: ${Object.entries(gone).map(([l, m]) => `${l}: ${m.toFixed(0)}`).join(', ')}`);
for (const k of [0, 1]) {
  const n = parts.reduce((sum, p) => sum.map((v, i) => v + p.apart[k][i]), new Array<number>(201).fill(0)), all = n.reduce((a, b) => a + b, 0), at = (share: number) => {
    let i = 0;
    for (let left = all * share; i < 200 && (left -= n[i]) > 0; i++);
    return i;
  };
  if (all) console.log(`the network's height ${k ? 'over or under the ground' : 'on the ground'}: ${at(0.5)} cm off the driven one at half of ${all} places, ${at(0.95)} cm at 95 %, ${at(0.99)} cm at 99 %, over 10 cm at ${((100 * n.slice(11).reduce((a, b) => a + b, 0)) / all).toFixed(2)} %`);
}
if (opt('out', '')) writeFileSync(opt('out', ''), JSON.stringify(faults));
const { call } = ways(), LIST = +opt('list', '12');
for (const what of ['hole', 'off', 'high', 'step', 'wall', 'post']) for (const deck of [false, true]) {
  const list = faults.filter((f) => f.what === what && (f.level !== 0) === deck).sort((a, b) => Math.abs(b.by) - Math.abs(a.by)), at: { f: Fault; n: number; x1: number; z1: number }[] = [];
  for (const f of list) {
    const o = at.find((a) => Math.hypot(a.f.x - f.x, a.f.z - f.z) < 12 && Math.abs(a.f.y - f.y) < 4);
    if (o) o.n++;
    else at.push({ f, n: 1, x1: f.x, z1: f.z });
  }
  console.log(`${what.padEnd(5)} ${deck ? 'over or under the ground' : 'on the ground           '}: ${String(list.length).padStart(5)} spots at ${at.length} places`);
  for (const { f, n } of at.sort((a, b) => (what === 'step' || what === 'off' || what === 'high' ? Math.abs(b.f.by) - Math.abs(a.f.by) : b.n - a.n)).slice(0, LIST)) console.log(`      (${f.x.toFixed(1)}, ${f.z.toFixed(1)}) y ${f.y.toFixed(1)}${f.by ? ` ${f.by > 0 ? '+' : ''}${f.by.toFixed(2)} m` : ''}, ${n} spots, L${f.level} ${call(f.s)} off ${f.off.toFixed(1)} ${f.text}${f.body ? ' ' + f.body : ''}`);
}
