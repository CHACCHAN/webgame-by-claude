// The worker's roads and fleet in a headless survey. Build every sheet's
// marks before scheduling a vehicle. Load only the collision tiles it needs.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, decodeSheet, type Roads } from '../../src/game/city/format';
import crosswalks from '../../src/game/city/people/crosswalks.json';
import { withStations } from '../../src/game/city/stations';
import stops from '../../src/game/city/traffic/busStops.json';
import { cut, levelCrossings } from '../../src/game/city/traffic/crossings';
import { CLOSED, FLEET, NIGHT } from '../../src/game/city/traffic/fleet';
import { readHead } from '../../src/game/city/traffic/fleetFile';
import { rank } from '../../src/game/city/traffic/parking';
import { weave } from '../../src/game/city/traffic/paths';
import { railways } from '../../src/game/city/traffic/rails';
import { Marks } from '../../src/game/city/traffic/tracks';
import { RELEASED } from '../../src/game/release';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { PACK, World, index } from './ride-world';

export function fleetModels() {
  const file = readFileSync(new URL('../../public/models/traffic/fleet.bin', import.meta.url));
  return readHead(file[0] === 31 ? gunzipSync(file) : file).head.kinds;
}

// Use the same crossing cuts, closures and fleet as traffic.worker.ts.
export function trafficPlan(town: Roads) {
  const crossings = RELEASED.cityline ? levelCrossings(town, railways(index.tracks, index.lines)) : [];
  const rails = RELEASED.cityline ? [] : index.tracks.filter(t => t.main && !t.level && /山手|中央|埼京|総武/.test(index.lines[t.name] ?? '')).map(t => t.pts.filter((_, i) => i % 3 < 2));
  if (FLEET.some(k => k.waits)) rank(town, NIGHT);
  const roads = crossings.length ? cut(town, crossings) : town;
  const web = weave(roads, { closed: CLOSED, crossings, rails, nights: NIGHT, walkers: RELEASED.citypeople,
    crosswalks: RELEASED.citypeople ? crosswalks : undefined, stops: FLEET.some(k => k.heavy?.calls) ? stops : undefined });
  return { roads, web, crossings };
}

export async function trafficWorld() {
  const bytes = (name: string) => gunzipSync(readFileSync(`${PACK}/${name}.bin`));
  const { roads, web, crossings } = trafficPlan(decodeRoads(bytes('roads')));
  const marks = new Marks();
  for (const name of index.sheets) marks.add(name, withStations(decodeSheet(bytes(name))));
  await initRapier();
  return { roads, web, marks, crossings, world: new World() };
}
