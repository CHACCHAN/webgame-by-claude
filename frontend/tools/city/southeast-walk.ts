// bun tools/city/southeast-walk.ts [seconds=90]
// Check the three footprints against both versions of the distributed
// pavement, public furniture and straight segments between successive
// samples of the walking simulation. Run separately from the unit tests and the baseline build.
import { ok } from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, KIND, type CityIndex, type Sheet } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { MARK } from '../../src/game/city/paving';
import { BODY, Ground, Streets } from '../../src/game/city/people/ground';
import { Places } from '../../src/game/city/people/places';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELDS, TICKS } from '../../src/game/city/people/told';
import { boardsOf } from '../../src/game/city/signs';
import { oiwakeMarkers as stones } from '../../src/game/city/southeastLot';
import { withStations } from '../../src/game/city/stations';
import { AT, KINDS, PUT } from '../../src/game/city/things/kinds';
import { lifeOf } from '../../src/game/city/towns';
import { LevelCrossings, levelCrossings } from '../../src/game/city/traffic/crossings';
import { railways } from '../../src/game/city/traffic/rails';
import { RELEASED } from '../../src/game/release';

const seconds = Number(process.argv[2] ?? 90);
ok(Number.isInteger(seconds) && seconds > 0);
const base = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
const read = (name: string) => gunzipSync(readFileSync(base + '/' + name + '.bin'));
const roads = decodeRoads(read('roads')), tile = withStations(decodeSheet(read('-1_2')));
const population = index.towns.map((t) => lifeOf(t.name));
const life = (i: number) => population[i] ?? .28;
const boards = { ...boardsOf(index), marks: landmarksOf(base) };
for (const [i, p] of stones.entries()) for (const q of stones.slice(0, i)) {
  const gap = Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r;
  console.log(p.name, q.name, 'margin', gap.toFixed(4));
  ok(gap > .035);
}
function segment(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}
const round = (x: number) => Math.round(x * 10000) / 10000;
const marks = [MARK.kerb, MARK.guide, MARK.warn, MARK.zebra];
for (const finer of [false, true]) {
  const near = buildNear(tile, 0, life, { tops: null, key: [0, 1, 0], depths: false, finer },
    boards, true, true, finer, finer ? { roads } : undefined)!;
  const g = near.ground, pos = g.attributes.position.array, area = g.attributes.area.array;
  const pavement: number[][] = [];
  for (let j = 0; j < g.index.length; j += 3) {
    const p = g.index[j], q = g.index[j + 1], r = g.index[j + 2];
    if (area[4 * p] === KIND.pavement && !area[4 * p + 1]) pavement.push([p, q, r]);
  }
  for (const { name, x, z, r } of stones) {
    const clearance = marks.map((mark) => {
      let gap = Infinity;
      for (let j = 0; j < g.index.length; j += 3) {
        if (area[g.index[j] * 4 + 1] !== mark) continue;
        let min = Infinity, max = -Infinity;
        for (let k = 0; k < 3; k++) {
          const a = 3 * g.index[j + k], b = 3 * g.index[j + (k + 1) % 3];
          const ax = pos[a], az = pos[a + 2], bx = pos[b], bz = pos[b + 2];
          const side = (bx - ax) * (z - az) - (bz - az) * (x - ax);
          min = Math.min(min, side);
          max = Math.max(max, side);
          gap = Math.min(gap, segment(x, z, ax, az, bx, bz) - r);
        }
        if ((max > 0 && min >= 0) || (min < 0 && max <= 0)) gap = -r;
      }
      return round(gap);
    });
    let error = 0;
    for (let i = 0; i <= 64; i++) {
      const a = 2 * Math.PI * i / 64;
      const u = x + (i ? r * Math.cos(a) : 0), v = z + (i ? r * Math.sin(a) : 0);
      const side = (p: number, q: number) => (pos[q * 3] - pos[p * 3]) * (v - pos[p * 3 + 2]) -
        (pos[q * 3 + 2] - pos[p * 3 + 2]) * (u - pos[p * 3]);
      let h = NaN;
      for (const [p, q, r] of pavement) {
        const a = side(q, r), b = side(r, p), c = side(p, q);
        if (Math.min(a, b, c) < 0 && Math.max(a, b, c) > 0 || Math.abs(a + b + c) < 1e-8) continue;
        h = (a * pos[3 * p + 1] + b * pos[3 * q + 1] + c * pos[3 * r + 1]) / (a + b + c);
        break;
      }
      error = Math.max(error, Math.abs(36.76975 - .0099 * (u - 51) - .00842 * (v - 3.326) - h));
    }
    let furniture = Infinity;
    const props = near.loose ?? [];
    for (let j = 0; j < props.length; j += PUT) {
      const scale = props[j + AT.scale], [w, , d] = KINDS[props[j + AT.kind]].size;
      const dx = props[j + AT.x] - x, dz = props[j + AT.z] - z;
      const c = Math.cos(props[j + AT.turn]), s = Math.sin(props[j + AT.turn]);
      const across = Math.max(0, Math.abs(dx * c - dz * s) - w * scale / 2);
      const along = Math.max(0, Math.abs(dx * s + dz * c) - d * scale / 2);
      furniture = Math.min(furniture, Math.hypot(across, along) - r);
    }
    console.log({ finer, name, clearance, furniture: round(furniture), slopeErrorMM: round(1000 * error) });
    ok(clearance.every((v) => v > .035) && furniture > .15 && error < .002);
  }
}

const sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const name = i + '_' + j;
  if (!sheets.has(name)) sheets.set(name, existsSync(base + '/' + name + '.bin') ? decodeSheet(read(name)) : null);
  return sheets.get(name)!;
};
const cast = new Cast(roads, new Places(index, roads), sheet,
  RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);
const raised = stones.slice(1);
// The walking worker builds its own ground, including the margins of
// adjacent sheets. Both windows overlooking the corner must agree.
const streets = new Streets(roads);
for (const j of [1, 2]) {
  const g = new Ground(-1, j, sheet, streets);
  for (const p of stones) {
    let count = 0;
    for (const [k, t] of g.type.entries()) {
      if (t !== BODY.post) continue;
      const [x, z, a, b, r] = g.body.slice(k * 5, k * 5 + 5);
      if (Math.hypot(x + g.x0 - p.x + 512, z + g.z0 - p.z - 1024) > .001) continue;
      ok(a === x && b === z && r === p.r);
      count++;
    }
    ok(count === Number(p.h > 0), `sheet -1_${j} ${p.name} ${count}`);
  }
}
for (const hour of ['dawn', 'night', 'rain']) {
  const gaps = raised.map(() => Infinity);
  const walkers = new Set<number>();
  let last = new Map<number, [number, number]>();
  for (let t = 0; t <= seconds * TICKS; t++) {
    const tick = cast.at(1798099792 * TICKS + t, -461, 1027.326, hour);
    const next = new Map<number, [number, number]>();
    tick.ids.forEach((id, i) => {
      const u = tick.data[FIELDS * i] + 512, v = tick.data[FIELDS * i + 1] - 1024;
      if (Math.hypot(u - 51, v - 3.326) > 12) return;
      const [a, b] = last.get(id) ?? [u, v];
      next.set(id, [u, v]);
      walkers.add(id);
      raised.forEach(({ x, z, r }, j) => {
        gaps[j] = Math.min(gaps[j], segment(x, z, a, b, u, v) - r - .37);
      });
    });
    last = next;
  }
  console.log({ hour, seconds, people: walkers.size, shoulderMargin: gaps.map(round) });
  ok(walkers.size > 0 && gaps.every((v) => v > 0));
}
