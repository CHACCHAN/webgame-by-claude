// Real game respawns and rolling camera placements. Drive straight for
// the same 45 frames as shots.cjs. A wall in a bend is a real impact,
// not a landing. Keep the two counts separate.
//   npx tsx tools/restart-check.ts [r34,hayate]    STEP=154 in metres
import { RacingLine } from '../src/game/ai/RacingLine';
import { ALL_COURSES, COURSES } from '../src/game/track/courses';
import { Track } from '../src/game/track/Track';
import { CAR_SPECS, vehiclesFor } from '../src/game/vehicle/carSpecs';
import { GROUP_WALL, PHYSICS_DT, PhysicsWorld, initRapier } from '../src/game/vehicle/PhysicsWorld';
import { VehicleSim } from '../src/game/vehicle/VehicleSim';

const cars = process.argv[2]?.split(',');
const step = Number(process.env.STEP ?? 154);
if (!Number.isFinite(step) || step < 1 || cars?.some(id => !Object.hasOwn(CAR_SPECS, id))) throw Error('Check STEP and car ids');
await initRapier();

let samples = 0, impacts = 0, airborne = 0;
for (const course of ALL_COURSES) {
  const track = new Track(COURSES[course].design), line = new RacingLine(track);
  const physics = new PhysicsWorld(track);
  let count = 0, walls = 0;
  try {
    for (const id of vehiclesFor(course)) {
      if (cars && !cars.includes(id)) continue;
      const v = new VehicleSim(physics, CAR_SPECS[id], track.pointAt(60), track.headingAt(60));
      physics.step();
      for (const speed of [0, 16.7]) {
        for (let s = 60; s < track.finishS - 30; s += step) {
          const lat = Math.max(-2, Math.min(2, line.offsetAt(s)));
          v.resetOnTrack(s, lat, speed);
          let impact = 0, wall = false;
          for (let i = 0; i < 90; i++) {
            v.preStep(PHYSICS_DT);
            physics.step();
            v.postStep(PHYSICS_DT);
            if (!wall) physics.world.contactPairsWith(v.collider, other => {
              if (((other.collisionGroups() >>> 16) & GROUP_WALL) === 0) return;
              physics.world.contactPair(v.collider, other, m => {
                for (let j = 0; j < m.numContacts(); j++) if (m.contactDist(j) <= 0.02) wall = true;
              });
            });
            if (!wall) impact = Math.max(impact, v.impact);
          }
          count++;
          if (wall) walls++;
          const missed = !wall && v.wheels.some(w => !w.grounded);
          if (missed) airborne++;
          if (impact > 0.25) impacts++;
          if (missed || impact > 0.25) console.error({ course, id, s, lat, speed, missed, impact });
        }
      }
      v.dispose();
    }
    samples += count;
    console.log({ course, count, walls });
  } finally {
    physics.dispose();
  }
}
console.log({ samples, impacts, airborne });
if (!samples || impacts || airborne) process.exitCode = 1;
