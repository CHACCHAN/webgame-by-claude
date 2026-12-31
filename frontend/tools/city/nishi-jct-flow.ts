// Compare queuing and westbound flow with and without the common deck.
//   bun --smol tools/city/nishi-jct-flow.ts [1498415 1498416 ...]
//   bun --smol tools/city/nishi-jct-flow.ts --study   # four layouts over 35 epochs
//   bun --smol tools/city/nishi-jct-flow.ts --confirm # 17.0 and 17.2 m, 35 different epochs
//   bun --smol tools/city/nishi-jct-flow.ts --departures 1498417
// Print the last street, lane or turn and time at rest for removals to stderr.
// The number and IDs of cars can change with the network. Count seconds
// per vehicle, not just the length of the longest queue in a photograph.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, readRoadSurvey } from '../../src/game/city/format';
import { fitHatsudai } from '../../src/game/city/hatsudai';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { courseOf } from '../../src/game/city/traffic/paths';
import { EPOCH, Timetable } from '../../src/game/city/traffic/timetable';
import { PACK } from './ride-world';
import { trafficPlan } from './traffic-world';

const bytes = gunzipSync(readFileSync(PACK + '/roads.bin'));
const args = process.argv.slice(2).filter(s => s !== '--departures');
const logDepartures = args.length !== process.argv.length - 2;
const study = args.length === 1 && args[0] === '--study';
const confirm = args.length === 1 && args[0] === '--confirm';
const epochs = confirm ? Array.from({ length: 35 }, (_, i) => 1498468 + i) : study ? [
  ...Array.from({ length: 25 }, (_, i) => 1498408 + i),
  1498438, 1498441, 1498443, 1498446, 1498451, 1498452, 1498454, 1498459, 1498464, 1498467,
] : args.length ? args.map(Number) : [1498415, 1498416, 1498417];
if (!epochs.every(Number.isSafeInteger)) throw Error('Expected epoch numbers');
const slips = new Set([15697, 16915, 17913, 17794, 16918, 16914, 17205, 16933]);
// 0 reverts the four streets, null uses the shipping taper (decimetres).
const choices = confirm ? [170, 172] : study ? [0, 150, 170, 172] : [0, null];
for (const choice of choices) {
  const common = choice !== 0;
  const network = decodeRoads(bytes);
  if (network.streets[17205].fwd !== 4) throw Error('Missing common deck');
  if (!common) {
    const survey = readRoadSurvey(bytes);
    fitHatsudai(survey);
    for (const i of [16914, 16933, 17205, 17190]) network.streets[i] = survey.streets[i];
    for (const i of [12682, 12696]) network.nodes[i] = survey.nodes[i];
  } else if (choice !== null) network.streets[17205].mb = choice;
  const taper = common ? network.streets[17205].mb : 0;
  const { roads, web, crossings } = trafficPlan(network);
  // Count ways with the street they leave. None of these long elevated
  // streets is subdivided by rails or crossings.
  // One transverse section through the unchanged bend (-2252.1, 2169.1).
  // Its station measured from the beginning of #17190 changes by 41.6 m.
  const west = courseOf(roads.streets[17190]);
  const at = west.s[west.x.findIndex((x, i) => x === -2252.1 && west.z[i] === 2169.1)];
  const street = new Int32Array(web.n);
  for (let e = 0; e < web.n; e++) {
    const run = web.runs[web.runOf[e < web.lanes ? e : web.from[e]]];
    const id = run.pieces[0].street;
    if (id === 17190 && !(run.pieces[0].skip === 0 && at > 0 && at < run.pieces[0].length)) {
      throw Error('Missing common measuring section');
    }
    if (slips.has(id) || id === 17190) street[e] = id;
  }
  for (const epoch of epochs) {
    const t = new Timetable(web, roads.controllers, fleetOf(FLEET), 20, epoch, 1,
      crossings.length ? new LevelCrossings(crossings) : null);
    const inside = (c: number) => {
      const e = t.el[c], id = street[e];
      return !!id && (id !== 17190 || (e < web.lanes && t.s[c] < at));
    };
    const previous = new Int32Array(t.n), delay = new Int32Array(t.n);
    let stopped = 0, peak = 0, longest = 0, seconds = 0, passed = 0, removed = 0;
    while (t.t < (epoch + 1) * EPOCH - 6) {
      for (let c = 0; c < t.n; c++) previous[c] = inside(c) ? t.el[c] : -1;
      t.step();
      if (t.t < epoch * EPOCH + 4) continue;
      seconds++;
      let queue = 0;
      for (let c = 0; c < t.n; c++) {
        const now = inside(c);
        if (previous[c] >= 0 && !now) {
          if (street[t.el[c]] === 17190) passed++;
          else if (t.el[c] < 0) {
            removed++;
            if (logDepartures) {
              const e = previous[c], turn = e >= web.lanes;
              console.error(JSON.stringify({
                epoch, taper, second: t.t - epoch * EPOCH, car: c, id: street[e],
                lane: web.slotOf[turn ? web.from[e] : e], turn, stopped: delay[c],
              }));
            }
          } else throw Error('Unexpected exit upstream of the section');
        }
        if (!now || t.v[c] >= .5) delay[c] = 0;
        else {
          queue++;
          longest = Math.max(longest, ++delay[c]);
        }
      }
      stopped += queue;
      peak = Math.max(peak, queue);
    }
    console.log(JSON.stringify({ common, taper, epoch, seconds, stopped, longest, peak, passed, removed }));
  }
}
