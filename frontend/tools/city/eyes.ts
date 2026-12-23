// Views for `city-look.cjs` from a driver's seat: on the left lane of the street nearest to a place, looking along it.
//   npx tsx tools/city/eyes.ts '<label>:<x>,<z>[><x>,<z>]' … [--ahead=45] [--up=1.3] [--pack=<dir>]  > views.json
// `>` says which way (the end of the street nearer to that place); without it the way the lane runs that is not oneway's
// wrong one. `<label>:靖国通り@<x>,<z>` takes only the street of that name. --names[=<how many>] lists the streets' names.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { decodeRoads } from '../../src/game/city/format';

const opt = (n: string, d: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const pack = opt('pack', path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/city/shinjuku'));
const ahead = Number(opt('ahead', '45')), up = Number(opt('up', '1.3'));
const g = decodeRoads(gunzipSync(readFileSync(`${pack}/roads.bin`)));
type P = [number, number];
const lines: P[][] = g.streets.map((s) => Array.from({ length: s.line.length / 2 }, (_, k) => [s.line[2 * k] / 10, s.line[2 * k + 1] / 10] as P));

/** the piece of street nearest to a place, and how far along it */
function nearest(x: number, z: number, only?: string): { s: number; k: number; t: number; d: number } {
  let best = { s: -1, k: 0, t: 0, d: Infinity };
  g.streets.forEach((s, i) => {
    if (s.level < 0 || (only ? g.names[s.name] !== only : s.cls < 1)) return;
    for (let k = 1; k < lines[i].length; k++) {
      const [ax, az] = lines[i][k - 1], [bx, bz] = lines[i][k], L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
      const d = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
      if (d < best.d) best = { s: i, k, t, d };
    }
  });
  return best;
}

/** `far` metres on along the street and, at its end, along the straightest way on */
function along(s: number, away: boolean, k: number, t: number, far: number): { at: P; dir: P; s: number; away: boolean } {
  let left = far, pts = away ? lines[s] : [...lines[s]].reverse();
  let i = away ? k : pts.length - k, f = away ? t : 1 - t;
  for (let hops = 0; hops < 60; hops++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az) || 1e-6, dir: P = [(bx - ax) / L, (bz - az) / L];
    if (left <= L * (1 - f)) return { at: [ax + dir[0] * (L * f + left), az + dir[1] * (L * f + left)], dir, s, away };
    left -= L * (1 - f), (f = 0), i++;
    if (i < pts.length) continue;
    const node = away ? g.streets[s].b : g.streets[s].a;
    let pick = -1, way = true, best = -0.2;
    g.streets.forEach((o, j) => {
      if (j === s || (o.a !== node && o.b !== node)) return;
      const out = o.a === node, p = out ? lines[j] : [...lines[j]].reverse(), l = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1, c = ((p[1][0] - p[0][0]) * dir[0] + (p[1][1] - p[0][1]) * dir[1]) / l;
      if (c > best) (best = c), (pick = j), (way = out);
    });
    if (pick < 0) return { at: [bx + dir[0] * left, bz + dir[1] * left], dir, s, away };
    (s = pick), (away = way), (pts = away ? lines[s] : [...lines[s]].reverse()), (i = 1);
  }
  throw new Error('no way on');
}

if (process.argv.some((a) => a.startsWith('--names'))) {
  const by = new Map<string, { L: number; cls: number; x: number[]; z: number[] }>();
  g.streets.forEach((s, i) => {
    if (!g.names[s.name]) return;
    const o = by.get(g.names[s.name]) ?? { L: 0, cls: 0, x: [], z: [] };
    lines[i].forEach(([x, z], k) => (o.x.push(x), o.z.push(z), k && (o.L += Math.hypot(x - lines[i][k - 1][0], z - lines[i][k - 1][1]))));
    (o.cls = Math.max(o.cls, s.cls)), by.set(g.names[s.name], o);
  });
  const r = Math.round;
  for (const [n, o] of [...by].sort((a, b) => b[1].L - a[1].L).slice(0, Number(opt('names', '60')))) console.log(`${n}  ${r(o.L)} m, class ${o.cls}, x ${r(Math.min(...o.x))} … ${r(Math.max(...o.x))}, z ${r(Math.min(...o.z))} … ${r(Math.max(...o.z))}`);
  process.exit(0);
}

const views: unknown[] = [];
for (const arg of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
  const [label, rest] = arg.split(':'), [from, to] = rest.split('>');
  const [name, place] = from.includes('@') ? from.split('@') : [undefined, from], hit = nearest(...(place.split(',').map(Number) as P), name);
  if (hit.s < 0) throw new Error(`no street is called ${name}`);
  const s = g.streets[hit.s];
  let away = true;
  if (to && !s.oneway) {
    const [tx, tz] = to.split(',').map(Number), A = along(hit.s, true, hit.k, hit.t, 30).at, B = along(hit.s, false, hit.k, hit.t, 30).at;
    away = Math.hypot(A[0] - tx, A[1] - tz) <= Math.hypot(B[0] - tx, B[1] - tz);
  }
  const lane = (o: { s: number; away: boolean }) => {
    const r = g.streets[o.s], l = (o.away ? r.l : r.r) / 10, q = (o.away ? r.r : r.l) / 10;
    return r.oneway ? (l - q) / 2 : l * 0.5;
  };
  const a = along(hit.s, away, hit.k, hit.t, 0), b = along(hit.s, away, hit.k, hit.t, ahead), oa = lane(a), ob = lane(b);
  const put = (p: P, d: P, o: number, h: number) => [Math.round((p[0] + d[1] * o) * 10) / 10, h, Math.round((p[1] - d[0] * o) * 10) / 10];
  views.push([label, put(a.at, a.dir, oa, up), put(b.at, b.dir, ob, up + 0.6)]);
  console.error(`${label}: ${g.names[s.name] || '(no name)'}, class ${s.cls}, ${s.fwd}+${s.back} lanes, ${hit.d.toFixed(1)} m from the place asked for`);
}
console.log(JSON.stringify(views));
