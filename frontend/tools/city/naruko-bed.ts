// Compare the northern pavement at 成子坂下 before and after the planting.
//   bun --smol tools/city/door-apron.ts > "$R/old.json"
//   bun --smol tools/city/naruko-bed.ts > "$R/walks.json"
// Repeat door-apron.ts as new.json. Then run naruko-bed.ts "$R".
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeTops, PROP, TREE } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { THING } from '../../src/game/city/planting';
import { TICKS } from '../../src/game/city/people/told';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { surveyPeople } from './people-survey';
import { cityIndex, citySheet, PACK, readCity } from './plant-survey';

const dir = process.argv[2];
const length = Math.hypot(4.61, 1.74), u = 4.61 / length, v = 1.74 / length;
const local = (x: number, z: number) => [(x - 103.45) * u + (z - 68.94) * v, (z - 68.94) * u - (x - 103.45) * v];
const within = (x: number, z: number) => {
  const [s,d] = local(x,z);
  return s > -.55 && s < length + 1.7 && Math.abs(d) < .65;
};

function scene() {
  const sheet = citySheet('-4_0'), roads = decodeRoads(readCity('roads')), tops = decodeTops(readCity('tops'));
  const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
  const rows = [];
  for (const detail of ['plain', 'low', 'medium', 'high', 'ultra']) {
    const planted = detail !== 'plain', relief = detail === 'ultra';
    const near = buildNear(sheet, 12, i => life[i] ?? .3, { tops, key: [-.5,.45,.6], depths: false, finer: relief },
      boards, planted, planted && detail !== 'low', relief, relief || detail === 'high' ? { roads } : undefined)!;
    const keep = [], feet = [], other = [], footprint = [];
    for (let i = 0; i < near.posts.length; i += 4) {
      const [x,z,r,h] = near.posts.subarray(i,i+4);
      if (within(x,z)) footprint.push([i / 4,x,z,r,h,near.feet[i/4]]);
      else { keep.push(x,z,r,h); feet.push(near.feet[i/4]); }
    }
    assert.equal(footprint.length, 8, detail);
    const crowns = [];
    for (let i = 0; i < near.things.length; i += THING) {
      const a = near.things.slice(i,i + THING);
      if (a[0] === PROP.tree && a[5] >> 3 === TREE.shrub && within(a[1],a[3])) crowns.push(a);
      else other.push(...a);
    }
    assert.equal(crowns.length, dir && planted ? 8 : 0, detail);
    const hash = createHash('sha256');
    for (const a of [Float32Array.from(keep), Float32Array.from(feet), Float32Array.from(other), near.loose, near.lamps,
      near.stops, near.gates, near.raise, near.kinds, near.wires.index, near.fronts, near.relief, ...near.floors.map(f => f.y)])
      hash.update(String(a?.length)).update(a ?? new Uint8Array());
    for (const b of [near.ground, near.walls, near.tall, near.solids]) {
      hash.update(b.index);
      for (const att of Object.values(b.attributes)) hash.update(att.array);
    }
    rows.push({ detail, digest: hash.digest('hex'), indices: footprint.map(row => row[0]),
      faces: near.little.index.length / 3, bushes: crowns.length });
  }
  return rows;
}

// Worker positions before the page reacts to vehicles. Examine the segment
// between ticks at 20 Hz too. Never replace the actual traffic replay with this.
function walks(hour: string) {
  const { cast } = surveyPeople(), hash = createHash('sha256'), seen = new Set<number>();
  const prev = new Map<number, number[]>(), first = 1798099792;
  let poses = 0, samples = 0, gap = Infinity, who = -1, when = 0;
  const check = (id: number, now: number, x: number, z: number) => {
    const [s,d] = local(x+2048,z-384);
    if (s < -2 || s > length + 2 || d > 2 || d < -4) return;
    seen.add(id);
    samples++;
    const distance = Math.hypot(Math.max(0, -s, s - length), Math.max(0, Math.abs(d) - .45));
    if (distance < gap) { gap = distance; who = id; when = now; }
  };
  for (let t = first*TICKS; t < (first + 3600)*TICKS; t++) {
    const { ids, data } = cast.at(t,-1943,454,hour);
    poses += ids.length;
    hash.update(String(ids.length)).update(ids).update(data);
    for (let i = 0; i < ids.length; i++) {
      const x = data[i*9], z = data[i*9+1];
      if (Math.abs(x + 1943) > 13 || Math.abs(z - 454) > 10) continue;
      const id = ids[i], p = prev.get(id);
      if (p && t === p[0]+1) for (let j = 1; j < 10; j++) {
        const f = j/10;
        check(id,(p[0]+f)/TICKS,p[1]+f*(x-p[1]),p[2]+f*(z-p[2]));
      }
      check(id,t/TICKS,x,z);
      prev.set(id,[t,x,z]);
    }
  }
  assert(seen.size > 20 && gap > .24, JSON.stringify({hour,who,when,gap}));
  return { hour, poses, digest: hash.digest('hex'), people: seen.size, samples, who, when, gap };
}

const result = { scene: scene(), walks: [walks('dawn'), walks('night')] };
if (!dir) console.log(JSON.stringify(result));
else {
  const read = (n: string) => JSON.parse(readFileSync(join(dir, n + '.json'), 'utf8'));
  const base: typeof result = read('walks');
  assert.deepEqual(result.walks,base.walks);
  console.table(result.walks.map(({ digest: _, ...row }) => row));
  result.scene.forEach(({ faces,bushes, ...kept }, i) => {
    const { faces: old, bushes: _, ...previous } = base.scene[i];
    assert.deepEqual(kept,previous);
    console.log(kept.detail, 'small street furniture triangles', faces-old, 'additional bushes', bushes);
  });
  const was = read('old'), now = read('new');
  assert.equal(was.length,128);
  assert.equal(now.length,was.length);
  let count = 0;
  for (let i = 0; i < now.length; i++) {
    const a = was[i], b = now[i];
    if (a.name !== '-4_0' || a.k !== 12) assert.deepEqual(a,b);
    else {
      count++;
      for (const key of ['name','k','quality','paving','triangles','vertices']) assert.equal(a[key],b[key]);
    }
  }
  assert.equal(count,4);
  console.log('124 identical builds, four with the same ground and unchanged surroundings');
}
