// Walk the front at Naruko-sakashita. Compare the two sets of tile
// digests produced by door-apron.ts when paths are provided.
//   bun --smol tools/city/naruko-front.ts [before.json after.json]
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { type HouseOut, Walls } from '../../src/game/city/houses';
import { Solids } from '../../src/game/city/mesh';
import { addNarukoFront } from '../../src/game/city/narukoFront';
import { isNarukoFront } from '../../src/game/city/narukoFrontPlan';
import { TICKS } from '../../src/game/city/people/told';
import { Walkers } from '../../src/game/city/people/Walkers';
import { PART, Relief, PUT } from '../../src/game/city/relief/parts';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { surveyPeople } from './people-survey';
import { citySheet } from './plant-survey';
import { World } from './ride-world';

type Bundle = { name: string; k: number; quality: string; view: string };
const bundles = (file: string): Bundle[] => JSON.parse(readFileSync(file,'utf8'));
if (process.argv[2]) {
  const before = bundles(process.argv[2]), after = bundles(process.argv[3]);
  assert.equal(before.length,128);
  assert.equal(after.length,before.length);
  const changed = [];
  for (const [i,{ view, ...old }] of before.entries()) {
    const { view: look, ...now } = after[i];
    assert.deepEqual(now,old); // includes physics, paving, props and their counts
    if (now.name==='-4_0' && now.k===12) {
      assert.notEqual(view,look);
      changed.push(now.quality);
    } else assert.equal(view,look);
  }
  assert.deepEqual(changed,['low','medium','high','ultra']);
  console.log('unchanged physics, props, ground',after.length,'view changed -4_0/12',changed);
}

const b = citySheet('-4_0').tiles[12]!.buildings[4];
assert(isNarukoFront(b));
const L = Math.hypot(34.64,12.69), ux = 34.64/L, uz = 12.69/L;
const local = (x:number,z:number) => [(x-84.18)*ux+(z-52.73)*uz, (z-52.73)*ux-(x-84.18)*uz];
const boxes: number[][] = [];

// Conservative bounds around each triangle at foot, torso or head
// height. The only extra parts at the highest quality are railings.
for (const detail of ['far','near','full']) {
  const o: HouseOut = { solids:new Solids(), walls:new Walls(), low:new Solids(), stops:[], names:new Map(), glows:[],
    relief:detail==='full' ? new Relief(-2048,384) : undefined };
  addNarukoFront(o,b.ring.map(v=>v/100),detail!=='far');
  const { relief } = o.relief?.finish() ?? {};
  if (relief) {
    const p = new Float32Array(relief.buffer,relief.byteOffset,relief.length);
    for (let i=1; i<p.length; i+=PUT) assert(p[i]>=30.49 && (relief[i+2]&255)===PART.rail);
  }
  const solids = o.solids.buffers(), walls = o.walls.buffers();
  const triangles = (solids.index.length+walls.index.length)/3;
  const bytes = [solids,walls].reduce((s,g)=>s+g.index.byteLength+
    Object.values(g.attributes).reduce((v,a)=>v+a.array.byteLength,0),0);
  console.log(detail,{ triangles, bytes, railings:(relief?.length ?? 0)/PUT });
  for (const g of [solids,walls]) {
    const p = g.attributes.position.array;
    for (let i=0; i<g.index.length; i+=3) {
      const corners = [0,1,2].map(j=>3*g.index[i+j]);
      const y = corners.map(k=>p[k+1]);
      if (Math.max(...y)<26.3 || Math.min(...y)>28.95) continue;
      const points = corners.map(k=>local(p[k],p[k+2])), u = points.map(q=>q[0]), d = points.map(q=>q[1]);
      if (Math.max(...d)>-1.5) boxes.push([Math.min(...u),Math.max(...u),Math.min(...d),Math.max(...d)]);
    }
  }
}
function gap(u:number, d:number) {
  let least = 4;
  for (const [a,b,c,e] of boxes) {
    const x = Math.max(0,a-u,u-b), z = Math.max(0,c-d,d-e);
    least = Math.min(least,x*x+z*z);
  }
  return Math.sqrt(least);
}

await initRapier();
const scene = new World(), physics = scene.physics, eye = { x:-1947, y:28.5, z:447 };
assert(scene.round(eye.x,eye.z));

// Include every destination found by the surrounding regions, even
// those that no party uses in this hour. Keep room behind the wall line
// until a walker has faded from view.
const probe = surveyPeople().cast;
let routes = 0;
for (const i of [-4,-5]) for (const j of [0,1]) {
  const { doors,ground } = probe.region(i,j)!;
  for (const p of doors) {
    const [u,d] = local(p.x+ground.x0+2048,p.z+ground.z0-384);
    if (u<0 || u>L || Math.abs(d)>.02) continue;
    assert(gap(u,-.36)>.36,JSON.stringify({i,j,u,d}));
    routes++;
  }
}
assert.equal(routes,16);
console.log('walking destinations',routes);

// Same interpolation and physics heights as on the page, without
// steering round live traffic or loose props. Inspect partially visible
// walkers too. Vehicle reactions are checked separately in city-look.
for (const hour of ['dawn','night']) {
  const { cast } = surveyPeople();
  const walkers = new Walkers({
    surface:(x,z,h)=>physics.surface(x,z,h) ?? scene.heightAt(x,z) ?? 0,
    land:(x,z)=>physics.heightAt(x,z), kindAt:(x,z)=>physics.kindAt(x,z),
  });
  walkers.unseen = true;
  const fps = 10, start = 1798099792, seen = new Set<number>();
  let next = start*TICKS-1, samples = 0, least = Infinity, id = -1, when = 0;
  const groups = [0,0,0,0];
  for (let k=0; k<3600*fps; k++) {
    const now = start+k/fps;
    while (next<=now*TICKS+3) walkers.feed(cast.at(next++,eye.x,eye.z,hour));
    walkers.update(now,1/fps,eye);
    for (const w of walkers.shown) {
      w.drawnAt = k;
      if (w.there<=.01) continue;
      const [u,d] = local(w.x+2048,w.z-384);
      if (u<0 || u>L || d<-1.5 || d>2.5) continue;
      seen.add(w.id);
      samples++;
      if (d<0) groups[u<9 ? 0 : u<20 ? 1 : u<29 ? 2 : 3]++;
      const space = gap(u,d);
      if (space<least) { least=space; id=w.id; when=now; }
    }
  }
  console.log(hour,{ people:seen.size, samples, groups, least, id, when });
  assert(groups.every(n=>n>0) && least>.36);
}
