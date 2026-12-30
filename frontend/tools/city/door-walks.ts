// The people of both approaches, as their page interpolates them. No cars
// or loose-prop avoidance. --watch lists fixed times for city-look.cjs.
//   bun --smol tools/city/door-walks.ts [--watch] [--actors=7208812,7208813] [--seconds=300]
import { strict as assert } from 'node:assert';
import { doorBeds } from '../../src/game/city/doorBeds';
import { onDoorstep } from '../../src/game/city/doorSteps';
import { TICKS } from '../../src/game/city/people/told';
import { Walkers } from '../../src/game/city/people/Walkers';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { surveyPeople } from './people-survey';
import { World } from './ride-world';

const seconds = Number(process.argv.find(a => a.startsWith('--seconds='))?.slice(10) ?? 300);
assert(Number.isSafeInteger(seconds) && seconds >= 300, 'Use a whole number of seconds covering at least the first 300');
await initRapier();
const scene = new World(), physics = scene.physics, { cast } = surveyPeople();
const start = 1798099792, fps = 10, watch = process.argv.includes('--watch');
const actors = process.argv.find(a => a.startsWith('--actors='))?.slice(9).split(',').map(Number);
const rounded = (x: number) => +x.toFixed(3);
for (const back of [true, false]) {
  const corner: [number,number] = back ? [-1536,256] : [-1792,384];
  const f = doorBeds(corner, undefined)!.kept[0].f;
  const eye = back ? { x: -1525, y: 37, z: 325 } : { x: -1675, y: 37, z: 506 };
  assert(scene.round(eye.x, eye.z));
  for (const hour of ['dawn','night']) {
    const walkers = new Walkers({
      surface: (x,z,h) => physics.surface(x,z,h) ?? scene.heightAt(x,z) ?? 0,
      land: (x,z) => physics.heightAt(x,z), kindAt: (x,z) => physics.kindAt(x,z),
    });
    walkers.unseen = true;
    const seen = new Set<number>(), raised = new Set<number>(), best = new Map<number, number[]>();
    const parallel = new Set<number>();
    let next = start*TICKS - 1, crossings = 0, samples = 0, lifted = 0;
    for (let k = 0; k < fps*seconds; k++) {
      const now = start+k/fps;
      while (next <= now*TICKS+3) walkers.feed(cast.at(next++,eye.x,eye.z,hour));
      walkers.update(now,1/fps,eye);
      for (const w of walkers.shown) {
        w.drawnAt = k;
        if (w.there <= .5) continue;
        const dx = w.x - corner[0] - f.bx, dz = w.z - corner[1] - f.bz;
        const u = dx*f.rx + dz*f.rz, d = dx*f.nx + dz*f.nz;
        if (u < (back ? 2 : 31) || u > (back ? 4.4 : 43) || d < -.3 || d > 3.5) continue;
        seen.add(w.id);
        samples++;
        const y = onDoorstep(w.x,w.y,w.z), by = y-w.y;
        if (actors?.includes(w.id)) console.log('at',hour,w.id,now,...[u,d,w.y,y,w.there].map(rounded));
        const inStep = back ? u > 2.278 && u < 4.04 && d >= 0 && d <= .59
          : (u > 32.449 && u < 35.901 && d <= .51) || (u > 37.241 && u < 42.811 && d >= -.16 && d <= (u < 40.0261 ? .44 : .71));
        if (!inStep) assert.equal(by,0);
        // Crossing the fronts, moving mostly along the wall.
        const along = w.vx*f.rx + w.vz*f.rz, towards = w.vx*f.nx + w.vz*f.nz;
        if (d > .72 && d < 2 && Math.abs(along) > .8 && Math.abs(towards) < .4) {
          if (watch && !parallel.has(w.id)) console.log('pass', hour, w.id, now, rounded(u), rounded(d));
          parallel.add(w.id);
          crossings++;
          assert.equal(by,0);
        }
        if (!by) continue;
        raised.add(w.id);
        lifted++;
        if (!best.has(w.id) || best.get(w.id)![0] < by)
          best.set(w.id,[by,now,w.x,w.y,w.z,y,u,d]);
      }
    }
    assert(raised.size > 0, 'No visits on the steps');
    if (!back) assert(parallel.size > 0, 'No walkers along the bank');
    console.log({ back,hour,people:seen.size,samples,parallel:parallel.size,crossings,raised:raised.size,lifted });
    if (watch) for (const [id,data] of best) console.log('step',hour,id,...data.map(rounded));
  }
}
