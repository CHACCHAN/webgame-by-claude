// Holds what the steps wrote against the ground, from the files alone: is every painted spot on a carriageway, does
// nothing stand on one, in a building, in water, over an opening or in something else?
//   CITY_WORK=… npx tsx tools/city/check.ts   (LIST=<n> names the worst places)
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { GLYPH_SIZE, PART, PROP, RUN, STAIRS, type Bar, type Glyph, type Line, type Part, type Prop, type Run } from '../../src/game/city/format';
import { AREA, TILE } from './area';
import { samples } from './network';
import { Grid } from './raster';
import { CELL, cellOf, loadCity, log, json, tileOf, work } from './streets';

const c = loadCity();
/** the carriageways of bridges that the ground's labels do not show */
const ways = existsSync(path.join(work, 'deckways.json')) ? json<{ edge: number; ring: number[] }[]>('deckways.json').map(({ ring: r }) => {
  let a = Infinity, b = -Infinity, u = Infinity, v = -Infinity;
  for (let i = 0; i < r.length; i += 2) (a = Math.min(a, r[i])), (b = Math.max(b, r[i])), (u = Math.min(u, r[i + 1])), (v = Math.max(v, r[i + 1]));
  const g = new Grid(Math.floor(a) - 1, Math.floor(u) - 1, CELL, Math.ceil((b - a + 3) / CELL), Math.ceil((v - u + 3) / CELL));
  g.fill(r);
  return g;
}) : [];
/** 0 = on a carriageway; 1 = on one that deckways.json has to put right first; 2 = beside it */
const under = c.under.map((u) => ({ u, pts: u.pts, half: u.half }));
function off(x: number, z: number, level: number): 0 | 1 | 2 {
  const k = cellOf(x, z);
  if (k < 0) return 2;
  if (level === 2) {
    for (const { pts, half } of under) for (let i = 0; i + 5 < pts.length; i += 3) {
      const dx = pts[i + 3] - pts[i], dz = pts[i + 4] - pts[i + 1], l = Math.hypot(dx, dz) || 1, t = ((x - pts[i]) * dx + (z - pts[i + 1]) * dz) / l;
      if (t > -0.3 && t < l + 0.3 && Math.abs((x - pts[i]) * dz - (z - pts[i + 1]) * dx) / l < half + 0.05) return 0;
    }
    return 2;
  }
  if (level === 1) return !c.deck[k] ? 2 : c.label[k] === 2 || c.label[k] === 3 ? (ways.some((g) => g.at(x, z) >= 100) ? 1 : 2) : 0;
  return c.surface[k] === 0 && !c.hole(x, z) ? 0 : 2;
}
const sum: Record<string, [number, number, number]> = {}, worst: { what: string; x: number; z: number; share: number }[] = [];
const test = (what: string, spots: Iterable<[number, number]>, level: number) => {
  const s = (sum[what] ??= [0, 0, 0]);
  let n = 0, bad = 0, x0 = 0, z0 = 0;
  for (const [x, z] of spots) {
    const v = off(x, z, level);
    s[v]++, n++;
    if (v === 2) bad++;
    (x0 = x), (z0 = z);
  }
  if (bad > 3 && bad / n > 0.2) worst.push({ what, x: x0, z: z0, share: bad / n });
};
function* rect(x: number, z: number, a: number, w: number, l: number): Generator<[number, number]> {
  const t = (a / 256) * 2 * Math.PI, dx = Math.sin(t), dz = Math.cos(t), nu = Math.max(1, Math.round(l / 0.25)), nv = Math.max(1, Math.round(w / 0.25));
  for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++) {
    const p = ((u + 0.5) / nu - 0.5) * l, q = ((v + 0.5) / nv - 0.5) * w;
    yield [x + dx * p - dz * q, z + dz * p + dx * q];
  }
}
function* stroke(l: Line, ox: number, oz: number): Generator<[number, number]> {
  let s = l.on ? l.phase / 10 : 0;
  const on = l.on / 10, period = on + l.off / 10;
  for (let k = 2; k < l.pts.length; k += 2) {
    const ax = l.pts[k - 2] / 100, az = l.pts[k - 1] / 100, dx = l.pts[k] / 100 - ax, dz = l.pts[k + 1] / 100 - az, d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / 0.25));
    for (let u = 0; u < n; u++) {
      const f = (u + 0.5) / n;
      if (!period || (s + d * f) % period < on) for (const v of [-0.5, 0, 0.5]) yield [ox + ax + dx * f - (dz / (d || 1)) * v * (l.width / 100), oz + az + dz * f + (dx / (d || 1)) * v * (l.width / 100)];
    }
    s += d;
  }
}
for (const text of readFileSync(path.join(work, 'marks.ndjson'), 'utf8').trim().split('\n')) {
  const t = JSON.parse(text) as { i: number; j: number; lines: Line[]; bars: Bar[]; glyphs: Glyph[] }, ox = AREA.x0 + t.i * TILE, oz = AREA.z0 + t.j * TILE;
  for (const l of t.lines) test('lines', stroke(l, ox, oz), l.level);
  for (const b of t.bars) test(b.zebra ? 'crossings' : 'stop lines', rect(ox + b.x / 100, oz + b.z / 100, b.a, b.w / 100, b.l / 100), b.level);
  for (const g of t.glyphs) test('writing', rect(ox + g.x / 100, oz + g.z / 100, g.a, GLYPH_SIZE[g.g][0], GLYPH_SIZE[g.g][1]), g.level);
}
let all = 0, bad = 0;
for (const [k, [a, b, d]] of Object.entries(sum)) {
  (all += a + b + d), (bad += d);
  log(`${k}: ${a + b + d} spots, off the carriageway ${((100 * d) / (a + b + d)).toFixed(3)} %, on bridges to be put right by deckways.json ${((100 * b) / (a + b + d)).toFixed(3)} %`);
}
log(`all paint: ${((100 * bad) / all).toFixed(3)} % off the carriageway`);
worst.sort((a, b) => b.share - a.share);
if (process.env.LIST) for (const w of worst.slice(0, +process.env.LIST)) console.log(w.what, w.x.toFixed(1), w.z.toFixed(1), w.share.toFixed(2));
log(`${worst.length} pieces more than a fifth off`);

// ---- the things
if (existsSync(path.join(work, 'props.ndjson'))) {
  const built = readFileSync(path.join(work, 'built.bin')), SOLID = new Set([0, 8, 9, 10, 12]), GROUND: Record<number, string> = { 0: 'a carriageway', 8: 'the tracks', 9: 'water', 10: 'an opening', 12: 'a building site' };
  /** what is wrong with a place, '' = nothing */
  const wrong = (x: number, z: number, level: number) => {
    const k = cellOf(x, z), t = tileOf(x, z);
    if (k < 0 || t < 0 || !c.zone[t]) return 'nowhere';
    if (level === 1) return !c.deck[k] ? 'the air' : off(x, z, 1) < 2 ? 'a carriageway' : '';
    if (level === 2) return 'an underpass';
    return SOLID.has(c.surface[k]) ? GROUND[c.surface[k]] : built[k] > 127 ? 'a building' : c.hole(x, z) ? 'an opening' : '';
  };
  const name = Object.fromEntries(Object.entries(PROP).map(([k, v]) => [v, k])), bad: Record<string, number> = {}, where: string[] = [];
  const fault = (what: string, x: number, z: number) => ((bad[what] = (bad[what] ?? 0) + 1), where.push(`${what} ${x.toFixed(1)} ${z.toFixed(1)}`));
  /** half the size of what stands on the ground: along the way it faces, across it (m) */
  const half = (p: Prop): [number, number] => (p.t === PROP.subway ? [STAIRS.long / 2, STAIRS.wide / 2 - 0.1] : p.t === PROP.busStop && p.p ? [0.6, 1.8] : p.t === PROP.piece ? ([[0.06, 0.06], [0.25, 0.25], [0.05, 0.05], [0.25, 0.5], [0.3, 0.9], [0.25, 0.7], [0.05, 0.05], [0.45, 0.45], [0.3, 0.3]][p.p] as [number, number]) : p.t === PROP.tree ? [0.18, 0.18] : [0.1, 0.1]);
  const all: { p: Prop; x: number; z: number; box: [number, number][] }[] = [], cells = new Map<number, number[]>(), cell = (x: number, z: number) => Math.floor(x / 4) * 8192 + Math.floor(z / 4);
  const inside = (o: (typeof all)[number], x: number, z: number, grow = 0) => {
    const t = (o.p.a / 256) * 2 * Math.PI, dx = Math.sin(t), dz = Math.cos(t), [a, b] = half(o.p), rx = x - o.x, rz = z - o.z;
    return Math.abs(rx * dx + rz * dz) <= a + grow && Math.abs(-rx * dz + rz * dx) <= b + grow;
  };
  const runs: { r: Run; ox: number; oz: number }[] = [];
  let most = 0;
  for (const text of readFileSync(path.join(work, 'props.ndjson'), 'utf8').trim().split('\n')) {
    const t = JSON.parse(text) as { i: number; j: number; props: Prop[]; runs: Run[] }, ox = AREA.x0 + t.i * TILE, oz = AREA.z0 + t.j * TILE;
    most = Math.max(most, t.props.length);
    for (const p of t.props) {
      const a = (p.a / 256) * 2 * Math.PI, dx = Math.sin(a), dz = Math.cos(a), [u, v] = half(p), on = p.t === PROP.subway ? STAIRS.long / 2 : 0;
      if (tileOf(ox + p.x / 100, oz + p.z / 100) !== t.j * 64 + t.i) fault('a thing in another tile', ox + p.x / 100, oz + p.z / 100);
      // (the stairs' place is that of their mouth)
      const x = ox + p.x / 100 + dx * on, z = oz + p.z / 100 + dz * on;
      const box = [[0, 0], [u, v], [u, -v], [-u, v], [-u, -v], [u, 0], [-u, 0]].map(([q, w]): [number, number] => [x + dx * q - dz * w, z + dz * q + dx * w]);
      const w = box.map((q) => wrong(q[0], q[1], p.level)).find((q) => q);
      if (w) fault(`${name[p.t]} on or in ${w}`, x, z);
      const n = all.push({ p, x, z, box }) - 1;
      (cells.get(cell(x, z)) ?? cells.set(cell(x, z), []).get(cell(x, z))!).push(n);
    }
    for (const r of t.runs) runs.push({ r, ox, oz });
  }
  const round = (x: number, z: number) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => cells.get(cell(x + 4 * a, z + 4 * b)) ?? []));
  all.forEach((o, n) => {
    for (const m of round(o.x, o.z)) if (m > n && all[m].p.level === o.p.level && (all[m].box.some((q) => inside(o, q[0], q[1], 0.02)) || o.box.some((q) => inside(all[m], q[0], q[1], 0.02)))) fault(`${name[o.p.t]} in ${name[all[m].p.t]}`, o.x, o.z);
  });
  // (… which are longer than the cells: two of them may go down into each other from further apart)
  const stairs = all.filter((o) => o.p.t === PROP.subway), lined = (o: (typeof all)[number]) => [-1, -0.5, 0, 0.5, 1].map((f): [number, number] => [o.x + (Math.sin((o.p.a / 128) * Math.PI) * STAIRS.long * f) / 2, o.z + (Math.cos((o.p.a / 128) * Math.PI) * STAIRS.long * f) / 2]);
  stairs.forEach((o, n) => stairs.slice(n + 1).forEach((m) => {
    if (Math.hypot(o.x - m.x, o.z - m.z) < STAIRS.long + 2 && [...m.box, ...lined(m)].some((q) => inside(o, q[0], q[1], 0.3))) fault('stairs into stairs', o.x, o.z);
  }));
  const length: Record<string, [number, number]> = {}, kinds = Object.fromEntries(Object.entries(RUN).map(([k, v]) => [v, k]));
  for (const { r, ox, oz } of runs) {
    const s = (length[kinds[r.t]] ??= [0, 0]);
    for (let k = 2; k < r.pts.length; k += 2) {
      const ax = ox + r.pts[k - 2] / 100, az = oz + r.pts[k - 1] / 100, dx = ox + r.pts[k] / 100 - ax, dz = oz + r.pts[k + 1] / 100 - az, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 0.25));
      let walls = 0;
      for (let u = 0; u < n; u++) {
        const x = ax + (dx * (u + 0.5)) / n, z = az + (dz * (u + 0.5)) / n;
        if (r.t === RUN.wires) {
          const q = cellOf(x, z);
          if (built[q] > 150 || c.deck[q]) walls++;
          continue;
        }
        if (wrong(x, z, r.level)) s[1] += L / n;
        if (r.t !== RUN.fence) for (const m of round(x, z)) if (all[m].p.level === r.level && !(r.t === RUN.hedge && (all[m].p.t === PROP.tree || all[m].p.t === PROP.lamp)) && inside(all[m], x, z, 0.02)) fault(`${kinds[r.t]} through ${name[all[m].p.t]}`, x, z);
      }
      s[0] += L;
      if (walls > 6) fault('wires over a roof or a bridge', ax, az);
    }
  }
  log(`${all.length} things (at most ${most} in one tile), ${runs.length} runs: ${Object.entries(length).map(([k, [a, b]]) => `${k} ${(a / 1000).toFixed(1)} km${k === 'wires' ? '' : ` (${b.toFixed(1)} m on wrong ground)`}`).join(', ')}`);
  log(where.length ? `${where.length} faults: ${Object.entries(bad).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${v}`).join(', ')}` : 'no thing stands where it may not');
  if (process.env.LIST) console.log(where.slice(0, +process.env.LIST).join('\n'));
}

// ---- the columns of the bridges
if (existsSync(path.join(work, 'floors.ndjson'))) {
  const built = readFileSync(path.join(work, 'built.bin')), bad: Record<string, number> = {}, where: string[] = [];
  // (beside a track there is room for a column; what a train needs is 1.7 m to either side of its middle)
  const C = 16, tracks = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(z / C) * 4096 + Math.floor(x / C);
  for (const r of json<{ rails: { level: number; line: number[] }[] }>('profiles.json').rails) if (r.level <= 0) for (let i = 0; i + 3 < r.line.length; i += 2) {
    const [ax, az, bx, bz] = r.line.slice(i, i + 4), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let q = 0; q <= n; q++) {
      const x = ax + ((bx - ax) * q) / n, z = az + ((bz - az) * q) / n;
      (tracks.get(key(x, z)) ?? tracks.set(key(x, z), []).get(key(x, z))!).push(x, z);
    }
  }
  const onTrack = (x: number, z: number) => [-1, 0, 1].some((b) => [-1, 0, 1].some((a) => {
    const l = tracks.get(key(x + a * C, z + b * C)) ?? [];
    for (let i = 0; i < l.length; i += 2) if (Math.hypot(l[i] - x, l[i + 1] - z) < 1.7) return true;
    return false;
  }));
  let all = 0, based = 0, wet = 0;
  for (const text of readFileSync(path.join(work, 'floors.ndjson'), 'utf8').trim().split('\n')) {
    const t = JSON.parse(text) as { i: number; j: number; parts: Part[] };
    for (const { t: kind, p, pts } of t.parts) if (kind === PART.pier) {
      const x = AREA.x0 + t.i * TILE + pts[0] / 100, z = AREA.z0 + t.j * TILE + pts[1] / 100, a = (p[0] / 128) * Math.PI, dx = Math.sin(a), dz = Math.cos(a), on = new Set<string>();
      for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) {
        const X = x - dz * u * (p[2] / 10) + dx * v * (p[3] / 10), Z = z + dx * u * (p[2] / 10) + dz * v * (p[3] / 10), k = cellOf(X, Z);
        if (k < 0) continue;
        if (c.surface[k] === 0 && !p[5]) on.add('a carriageway');
        else if (onTrack(X, Z)) on.add('a track');
        else if (c.surface[k] === 10 || c.hole(X, Z)) on.add('an opening');
        else if (built[k] > 127) on.add('a building');
        else if (c.surface[k] === 9 && !u && !v) wet++;
      }
      all++, (based += p[5] ? 1 : 0);
      for (const w of on) (bad[w] = (bad[w] ?? 0) + 1), where.push(`a column on or in ${w} ${x.toFixed(1)} ${z.toFixed(1)}`);
    }
  }
  log(`${all} columns under the bridges, ${based} of them with a base on asphalt between the ways, ${wet} in a river: ${where.length ? Object.entries(bad).map(([k, v]) => `${v} on or in ${k}`).join(', ') : 'none where it may not stand'}`);
  if (process.env.LIST) console.log(where.slice(0, +process.env.LIST).join('\n'));

  // ---- what stands and hangs along the railway: nothing in a train's way or on a street
  const beds = new Map<number, number[]>(), wrong: Record<string, number> = {}, at: string[] = [], n = { masts: 0, wires: 0, platforms: 0, lights: 0 };
  for (const r of json<{ rails: { level: number; line: number[]; y: number[] }[] }>('profiles.json').rails) if (r.level >= 0) samples(r.line, 4).forEach((q, i, l) => {
    const o = l[i + 1];
    if (o) for (let u = 0; u < 4; u++) {
      const x = q.x + ((o.x - q.x) * u) / 4, z = q.z + ((o.z - q.z) * u) / 4;
      (beds.get(key(x, z)) ?? beds.set(key(x, z), []).get(key(x, z))!).push(x, z, (r.y[i] + ((r.y[i + 1] - r.y[i]) * u) / 4) / 100, r.level);
    }
  });
  /** the nearest track of those between `low` and `high` over the sea */
  const track = (x: number, z: number, low: number, high: number) => {
    let d = Infinity, y = NaN, level = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const l = beds.get(key(x + a * C, z + b * C)) ?? [];
      for (let i = 0; i < l.length; i += 4) if (l[i + 2] >= low && l[i + 2] <= high && Math.hypot(l[i] - x, l[i + 1] - z) < d) (d = Math.hypot(l[i] - x, l[i + 1] - z)), (y = l[i + 2]), (level = l[i + 3]);
    }
    return { d, y, level };
  };
  const fault = (what: string, x: number, z: number) => ((wrong[what] = (wrong[what] ?? 0) + 1), at.push(`${what} ${x.toFixed(1)} ${z.toFixed(1)}`));
  for (const text of readFileSync(path.join(work, 'floors.ndjson'), 'utf8').trim().split('\n')) {
    const t = JSON.parse(text) as { i: number; j: number; parts: Part[] }, X = AREA.x0 + t.i * TILE, Z = AREA.z0 + t.j * TILE;
    for (const { t: kind, p, pts } of t.parts) {
      const x = X + pts[0] / 100, z = Z + pts[1] / 100, y = pts[2] / 100;
      if (kind === PART.lamp) n.lights += +(p.length > 2);
      else if (kind === PART.mast) {
        n.masts++;
        if (track(x, z, y - 8, y + 8).d < 1.85) fault('a mast on a track', x, z);
        // (on a railway's bridge it stands over the street)
        const k = cellOf(x, z);
        if (k >= 0 && c.surface[k] === 0 && !track(x, z, y - 1.5, y + 1.5).level) fault('a mast on a carriageway', x, z);
      } else if (kind === PART.wire) for (let i = 0; i < pts.length; i += 3) {
        const a = X + pts[i] / 100, b = Z + pts[i + 1] / 100, h = pts[i + 2] / 100, q = track(a, b, h - 8, h - 2);
        n.wires++;
        if (q.d < 1 && h - q.y < 4.4) fault('a wire too low for a train', a, b);
      } else if (kind === PART.platform) {
        n.platforms++;
        for (let i = 0; i < pts.length; i += 3) if (track(X + pts[i] / 100, Z + pts[i + 1] / 100, pts[i + 2] / 100 - 2.5, pts[i + 2] / 100 + 3).d < 1.4) fault('a platform in the way of a train', X + pts[i] / 100, Z + pts[i + 1] / 100);
      }
    }
  }
  log(`${n.lights} lights in the tunnels; along the railway ${n.masts} masts, ${n.wires} points of wire, ${n.platforms} pieces of platforms: ${at.length ? Object.entries(wrong).map(([k, v]) => `${k} ${v}`).join(', ') : 'nothing in the way of a train or on a street'}`);
  if (process.env.LIST) console.log(at.slice(0, +process.env.LIST).join('\n'));
}
