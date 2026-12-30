// Shoes on the narrow stone adjoining HALC. Reproduce the worker
// and the page's interpolation without local vehicles or loose props.
// bun --smol tools/city/halc-doors.ts [seconds] [--fade]
import { strict as assert } from 'node:assert';
import { buildNear } from '../../src/game/city/build';
import type { Buffers } from '../../src/game/city/mesh';
import { onDoorstep } from '../../src/game/city/doorSteps';
import { edge } from '../../src/game/city/halcParts';
import { HALC_DOORS, HALC_RECESS, apronDepth, apronHeight, halcHalf, isHalc } from '../../src/game/city/halcPlan';
import { TICKS } from '../../src/game/city/people/told';
import { Walkers } from '../../src/game/city/people/Walkers';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { surveyPeople } from './people-survey';
import { World } from './ride-world';

const args = process.argv.slice(2);
const start = 1798099792, seconds = Number(args.find(a => a !== '--fade') ?? 240), fps = 60;
assert(Number.isSafeInteger(seconds) && seconds > 0);
// The regular count uses the same cut as city-look. --fade follows
// the fainter figures down to the lower bound in PeopleView.
const minimum = args.includes('--fade') ? .01 : .5;
const eye = { x: -1034, y: 40, z: 853 };
await initRapier();
const world = new World(), physics = world.physics;
const hall = world.sheet('-3_1')!.tiles[11]!.buildings[14];
assert(isHalc(hall));
for (const [x, z] of [[eye.x, eye.z], [-993, 856], [-991, 810], [-1053, 790], [-1070, 810]]) assert(world.round(x, z));
const sides = [2, 5, 6, 10, 11].map(side => ({
  f: edge(hall.ring.map(p => p / 100), side), centres: HALC_DOORS[side]!, side,
}));

// Collect rising faces from the emitted buffers around the doors, then
// cast down through both the stone and the original terrain separately.
function surface(mesh: Buffers, origin: number) {
  const p = mesh.attributes.position.array, ix = mesh.drawIndex ?? mesh.index;
  const parts: number[][] = [];
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    if (Math.min(p[a + 1], p[b + 1], p[c + 1]) > 39) continue;
    const l = origin + Math.min(p[a], p[b], p[c]), r = origin + Math.max(p[a], p[b], p[c]);
    const m = 768 + Math.min(p[a + 2], p[b + 2], p[c + 2]), n = 768 + Math.max(p[a + 2], p[b + 2], p[c + 2]);
    const u = p[b] - p[a], v = p[b + 2] - p[a + 2], h = p[c] - p[a], k = p[c + 2] - p[a + 2];
    const det = u * k - v * h;
    if (det >= -1e-7) continue;
    if (sides.some(({ f, centres }) => centres.some(t => {
      const x = f.x(t) - 1152, z = f.z(t) + 768;
      return x + 1.5 >= l && x - 1.5 <= r && z + 1.5 >= m && z - 1.5 <= n;
    }))) parts.push([a, b, c, u, v, h, k, det, l, r, m, n]);
  }
  return (x: number, z: number) => {
    let peak = -Infinity;
    for (const t of parts) {
      if (x < t[8] || x > t[9] || z < t[10] || z > t[11]) continue;
      const [a,b,c,u,v,h,k,det] = t;
      const dx = x - origin - p[a], dz = z - 768 - p[a + 2];
      const f = (dx * k - dz * h) / det, g = (u * dz - v * dx) / det;
      if (f < -1e-6 || g < -1e-6 || f + g > 1.000001) continue;
      const y = p[a + 1] + f * (p[b + 1] - p[a + 1]) + g * (p[c + 1] - p[a + 1]);
      if (y < 39) peak = Math.max(peak, y);
    }
    return peak;
  };
}
const west = buildNear(world.sheet('-3_1')!, 11, () => .3)!;
const east = buildNear(world.sheet('-2_1')!, 8, () => .3)!;
const threshold = surface(west.solids, -1152);
const terrain = [surface(west.ground, -1152), surface(east.ground, -1024)];

const round = (x: number) => +x.toFixed(5);
const seen = new Set<string>();
for (const hour of ['dawn', 'night', 'rain']) {
  const { cast } = surveyPeople();
  const people = new Walkers({
    surface: (x, z, h) => physics.surface(x, z, h) ?? world.heightAt(x, z) ?? 0,
    land: (x, z) => physics.heightAt(x, z), kindAt: (x, z) => physics.kindAt(x, z),
  });
  people.unseen = true;
  let next = start * TICKS - 1;
  let frames = 0, parallel = 0, service = 0, lifted = 0, before = 0, after = 0;
  let tested = 0, obstacles = 0, frameGap = Infinity, frameWhere: number[] = [];
  let insidePoints = 0, insideLow = 0, insideWall = Infinity, insideDepth = Infinity;
  let insideWho: number[] = [];
  let raw = 0, error = 0, centre = 0, jump = 0;
  let where: number[] = [];
  let groundGap = 0, stoneGap = 0, mismatch = 0;
  let joined = 0, outside = 0, climb = 0, above = 0;
  let beside: number[] = [];
  const ids = new Set<number>(), adjusted = new Set<number>();
  const last = new Map<number, { frame: number; height: number; changed: boolean }>();
  for (let frame = 0; frame < seconds * fps; frame++) {
    const now = start + frame / fps;
    while (next <= now * TICKS + 3) people.feed(cast.at(next++, eye.x, eye.z, hour));
    people.update(now, 1 / fps, eye);
    for (const w of people.shown) {
      w.drawnAt = frame;
      if (w.there <= minimum || w.x < -1088 || w.x > -979 || w.z < 798 || w.z > 859) continue;
      const height = onDoorstep(w.x, w.y, w.z);
      assert(height >= w.y && height - w.y < .68);
      const changed = height !== w.y;
      const prev = last.get(w.id);
      if (prev?.frame === frame - 1 && (changed || prev.changed))
        jump = Math.max(jump, Math.abs(height - prev.height));
      last.set(w.id, { frame, changed, height });
      let inside = false;
      for (const { f, side, centres } of sides) {
        const x = w.x + 1152 - f.bx, z = w.z - 768 - f.bz;
        const u = f.rx * x + f.rz * z, d = f.nx * x + f.nz * z;
        if (u < 0 || u > f.L || d < -HALC_RECESS || d > 2) continue;
        const forward = w.vx * f.rx + w.vz * f.rz, across = w.vx * f.nx + w.vz * f.nz;
        if (d > .72 && Math.abs(forward) > .8 && Math.abs(across) < .4) {
          parallel++;
          assert(!changed, 'Parallel to the storefront');
        }
        // Compare the 24 cm shoulder with the full bounds of the
        // parked leaves and columns. Count off-centre
        // approaches from both sides of the sheet boundary.
        if (side !== 10 && d > -.24 && d < .485) {
          for (const t of centres) {
            if (Math.abs(u - t) > 2.5) continue;
            const a = Math.max(0, halcHalf(side, t) - .024 - Math.abs(u - t));
            const b = Math.max(0, d - .182, .008 - d);
            const gap = Math.hypot(a, b) - .24;
            if (gap < frameGap) {
              frameGap = gap;
              frameWhere = [w.id, now, side, t, u, d, w.x, w.z].map(round);
            }
            if (gap < 0) obstacles++;
            tested++;
          }
        }
        // The original pavement rises to the edge of the stone here.
        // A stride leaving the shop can cross the jamb diagonally onto
        // this triangle. Validate both surfaces over the entire join.
        if (side === 5 && u > 3.19 && u < 4.4 && d > .21 && d < .72) {
          inside = true;
          const ground = terrain[0](w.x, w.z);
          const stone = threshold(w.x, w.z);
          assert(Number.isFinite(ground));
          const h = Math.max(ground, stone);
          if (changed) {
            joined++;
            if (!Number.isFinite(stone)) outside++;
            above = Math.max(above, height - h);
          }
          if (h - height > climb) {
            climb = h - height;
            beside = [w.id, now, u, d, w.y, height, h].map(round);
          }
        }
        const at = centres.find(t => Math.abs(u - t) < halcHalf(side, t));
        if (!at) continue;
        if (side === 10) {
          service++;
          assert(!changed, 'North service entrance');
          continue;
        }
        if (d > apronDepth(side)) continue;
        inside = true;
        if (d < .04) {
          // Check the reveal back to the room as well as the outer frame.
          const gap = Math.min(halcHalf(side, at) - Math.abs(u - at), d + HALC_RECESS) - .24;
          if (gap < insideWall) {
            insideWall = gap;
            insideWho = [w.id, now, side, at, u, d, w.x, w.z].map(round);
          }
          insideDepth = Math.min(insideDepth, d);
          insidePoints++;
          const stone = threshold(w.x, w.z);
          assert(Number.isFinite(stone));
          mismatch = Math.max(mismatch, Math.abs(stone - apronHeight(side, u, d)));
          insideLow = Math.max(insideLow, stone - height);
          continue;
        }
        ids.add(w.id);
        seen.add(side + '/' + at);
        frames++;
        const foot = apronHeight(side, u, d);
        raw = Math.max(raw, foot - w.y);
        if (foot - w.y > .1) before++;
        const stone = threshold(w.x, w.z);
        const land = terrain[w.x < -1024 ? 0 : 1](w.x, w.z);
        assert(Number.isFinite(stone) && Number.isFinite(land));
        mismatch = Math.max(mismatch, Math.abs(stone - foot));
        if (foot - height > .1) after++;
        if (side === 5 && d > .45) {
          groundGap = Math.max(groundGap, land - height);
          stoneGap = Math.max(stoneGap, stone - height);
        }
        if (d < .45) centre = Math.max(centre, foot - height);
        if (foot - height > error) {
          error = foot - height;
          where = [w.id, now, side, u, d, height, foot, stone, land].map(round);
        }
        if (changed) {
          lifted++;
          adjusted.add(w.id);
        }
      }
      assert(!changed || inside, 'Outside the opening and stone');
    }
  }
  console.log({ hour, minimum, people: ids.size, frames, adjusted: adjusted.size, lifted, parallel, service,
    insidePoints, insideLow: round(insideLow), insideWall: round(insideWall),
    insideDepth: round(insideDepth), insideWho,
    tested, obstacles, frameGap: round(frameGap), frameWhere,
    joined, outside, climb: round(climb), above: round(above), beside,
    before, after, groundGap: round(groundGap), stoneGap: round(stoneGap), mismatch: round(mismatch), raw: round(raw), error: round(error), centre: round(centre), jump: round(jump), where });
  assert(parallel && service && frames && lifted && after < before);
  assert(tested && obstacles === 0, 'A visible shoulder reached the doorway hardware');
  assert(insidePoints && insideWall > 0, 'A visible shoulder reached the walls of the vestibule');
  assert(insideLow < .01, 'A foot fell below the inner threshold');
  assert(mismatch < .0001, 'Measured mesh disagrees with apron height');
  assert(jump < .05, 'Inspect frame-to-frame change of the foot');
}
assert.equal(seen.size, 10);
