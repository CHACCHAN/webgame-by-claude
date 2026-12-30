// Reproduce the night corner from l-deck-route.ts (HALC, north stair).
// bun --smol tools/city/halc-walk.ts
// Keep the clock, observer and full worker sequence. On the page follow
// this one person, without a local car or loose-prop avoidance.
import { strict as assert } from 'node:assert';
import { NORTH } from '../../src/game/city/lDeckPlan';
import { addSteps } from '../../src/game/city/lDeckSteps';
import { Solids, type V3 } from '../../src/game/city/mesh';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import { Walkers } from '../../src/game/city/people/Walkers';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { surveyPeople } from './people-survey';
import { World } from './ride-world';

const ox = -1152, oz = 768, radius = .24;
const start = 1798099792, k0 = 226, id = 1351137136;
const eye = { x: -1034, y: 40, z: 853 };
const freq = 5000;
const round = (x: number) => +x.toFixed(6);
const place = (p: V3) => [p[0] + ox, p[1], p[2] + oz].map(round);

await initRapier();
const world = new World(), physics = world.physics, { cast } = surveyPeople();
assert(world.round(eye.x, eye.z) && world.round(-1075, 830));
const page = new Walkers({
  surface: (x, z, h) => physics.surface(x, z, h) ?? world.heightAt(x, z) ?? 0,
  land: (x, z) => physics.heightAt(x, z), kindAt: (x, z) => physics.kindAt(x, z),
});
page.unseen = true;
const pair: number[][] = [];
for (let k = 0; k <= k0 + 5; k++) {
  const { t, data, ids } = cast.at(TICKS * start + k, eye.x, eye.z, 'night');
  if (k < k0 - 4) continue;
  const i = ids.indexOf(id);
  assert(i >= 0, 'The reference trip changed');
  const values = data.slice(i * FIELDS, (i + 1) * FIELDS);
  page.feed({ t, data: values, ids: ids.slice(i, i + 1) });
  if (k === k0 || k === k0 + 1) pair.push([values[FIELD.x] - ox, values[FIELD.z] - oz]);
}

const straight: V3[] = [], drawn: V3[] = [];
let speed = 0;
for (let i = -freq / TICKS; i <= 2 * freq / TICKS; i++) {
  const now = start + k0 / TICKS + i / freq;
  page.update(now, 1 / freq, eye);
  const w = page.shown[0];
  w.drawnAt = i;
  assert(w.id === id && w.there > .5 && !w.own);
  drawn.push([w.x - ox, w.y, w.z - oz]);
  speed = Math.max(speed, Math.hypot(w.vx, w.vz));
  if (i >= 0 && i <= freq / TICKS) {
    const t = i / freq * TICKS;
    straight.push([pair[0][0] * (1 - t) + pair[1][0] * t, w.y, pair[0][1] * (1 - t) + pair[1][1] * t]);
  }
}

// Clip to a horizontal band before taking the plan of a face. Use the
// lowest foot and highest shoulder seen over the ENTIRE passage; the
// face retained at any one time can only be smaller.
function clip(input: V3[], h: number, side: number) {
  const out: V3[] = [];
  for (let i = 0; i < input.length; i++) {
    const a = input[i], b = input[(i + 1) % input.length];
    if ((a[1] - h) * side >= 0) out.push(a);
    if ((a[1] - h) * (b[1] - h) < 0) {
      const t = (h - a[1]) / (b[1] - a[1]);
      out.push([a[0] + t * (b[0] - a[0]), h, a[2] + t * (b[2] - a[2])]);
    }
  }
  return out;
}

const low = Math.min(...drawn.map(p => p[1])), high = Math.max(...drawn.map(p => p[1]));
const bounds = [0, 2].map(axis => [Math.min(...drawn.map(p => p[axis])) - 1.5,
  Math.max(...drawn.map(p => p[axis])) + 1.5]);
function nearby(s: Solids, foot: number, shoulder: number) {
  const pts = s.pos.out, ix = s.index.out, faces: V3[][] = [];
  const point = (i: number): V3 => [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]];
  for (let j = 0; j < ix.length; j += 3) {
    const tri = [point(ix[j]), point(ix[j + 1]), point(ix[j + 2])];
    if (bounds.some(([a, b], k) => tri.every(p => p[2 * k] < a) || tri.every(p => p[2 * k] > b))) continue;
    const face = clip(clip(tri, low + foot, 1), high + shoulder, -1);
    if (face.length) faces.push(face);
  }
  return faces;
}

function closest(path: V3[], faces: V3[][], when: number) {
  let least = Infinity, step = -1, hit: V3 = [0, 0, 0];
  for (let i = 0; i < path.length; i++) {
    const [x, , z] = path[i];
    for (const f of faces) {
      let plus = false, minus = false;
      for (let j = 0; j < f.length; j++) {
        const a = f[j], b = f[(j + 1) % f.length];
        const u = b[0] - a[0], v = b[2] - a[2], h = u * u + v * v;
        const dx = x - a[0], dz = z - a[2];
        const cross = u * dz - v * dx;
        plus ||= cross > 0;
        minus ||= cross < 0;
        const t = h ? Math.min(1, Math.max(0, (dx * u + dz * v) / h)) : 0;
        const d = (dx - t * u) ** 2 + (dz - t * v) ** 2;
        if (d < least) {
          least = d;
          step = i;
          hit = [a[0] + t * u, a[1] + t * (b[1] - a[1]), a[2] + t * v];
        }
      }
      if (f.length >= 3 && plus !== minus) throw Error('Centre inside projected stair');
    }
  }
  const gap = Math.sqrt(least) - radius;
  assert(Number.isFinite(gap) && gap > speed / freq, 'Check clearance or extend the mesh sample');
  return { faces: faces.length, gap: round(gap), when: when + step / freq, foot: place(path[step]), hit: place(hit) };
}

console.log({ id, start, freq, speed, step: speed / freq, low, high, radius, drawn: drawn.length, straight: straight.length });
for (const [level, near, plain] of [['far', false, true], ['near', true, true], ['ultra', true, false]] as const) {
  const s = new Solids(plain);
  addSteps(s, NORTH, near);
  for (const [a, b] of [[0, 1.9], [1.2, 1.6]]) {
    const faces = nearby(s, a, b);
    const t = start + k0 / TICKS;
    console.log(JSON.stringify({ level, band: [a, b], linear: closest(straight, faces, t),
      onPage: closest(drawn, faces, t - 1 / TICKS) }));
  }
}
