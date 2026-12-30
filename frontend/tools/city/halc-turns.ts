// The warning near the L Tower crossing is on one of two turns between
// the same pair of streets. Only one is offered to a car on approach.
// bun --smol tools/city/halc-turns.ts [--epoch=1498416] [--count=1]
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { SLOTS } from '../../src/game/city/traffic/paths';
import { EPOCH, Timetable, TRAIL, routes } from '../../src/game/city/traffic/timetable';
import { opt } from './ride-world';
import { trafficWorld } from './traffic-world';

const { web, roads, crossings } = await trafficWorld();
const start = +opt('epoch', String(Math.floor(1798099200 / EPOCH))), count = +opt('count', '1');
if (!Number.isSafeInteger(start) || !Number.isSafeInteger(count) || count < 1) throw Error('Check epoch and count');
const heavy = FLEET.filter(k => k.share && k.heavy).map(k => ({ kind: k.id, on: routes(web, k.heavy!) }));
const turns = new Map<number, string>();
function match(a: number, b: number, target: number) {
  const label = `${a}/0 → ${b}/${target}`;
  const found = [];
  for (let e = web.lanes; e < web.n; e++) {
    const i = web.from[e], j = web.to[e];
    if (web.slotOf[i] || web.slotOf[j] !== target) continue;
    const r = web.runs[web.runOf[i]].pieces.at(-1)!, s = web.runs[web.runOf[j]].pieces[0];
    if ((r.back ? -r.street : r.street) === a && (s.back ? -s.street : s.street) === b) found.push(e);
  }
  if (found.length !== 1) throw Error(`Check ${label} on this survey (${found.length} ways)`);
  turns.set(found[0], label);
}
match(-13708, 13703, 0);
match(-13708, 13703, 1);
match(13720, 13719, 0);
match(13719, 13700, 0);
const picked = (e: number) => web.moves.way[web.moveOf[e] * SLOTS + web.slotOf[web.from[e]]];
for (const [e, label] of turns) {
  const allowed = heavy.filter(({ on }) => on[e]).map(({ kind }) => kind);
  console.log(label, { way: e, picked: picked(e), where: turns.get(picked(e)), allowed, length: web.length[e] });
}
for (let epoch = start; epoch < start + count; epoch++) {
  const t = new Timetable(web, roads.controllers, fleetOf(FLEET), 20, epoch, 1,
    crossings.length ? new LevelCrossings(crossings) : null);
  const from = EPOCH * epoch, before = t.trail.slice();
  const entries = new Map([...turns.keys()].map(e => [e, new Map<string, number>()]));
  while (t.t < from + EPOCH - 1) {
    before.set(t.trail);
    t.step();
    if (t.t < from) continue;
    for (let i = 0; i < t.n; i++) {
      if (t.trail[i] - before[i] > TRAIL) throw Error('Incomplete history');
      // Include a turn begun and left between two successive samples.
      for (let n = before[i] + 1; n <= t.trail[i]; n++) {
        const e = t.trailEl[i * TRAIL + n % TRAIL], totals = entries.get(e);
        if (!totals) continue;
        if (e !== picked(e)) throw Error('Unexpected second way on ' + turns.get(e));
        const kind = FLEET[t.type[i]].id;
        totals.set(kind, (totals.get(kind) ?? 0) + 1);
      }
    }
  }
  for (const [e, byKind] of entries) console.log(JSON.stringify({ epoch, label: turns.get(e), entries: Object.fromEntries(byKind) }));
}
