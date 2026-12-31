// Count small gaps along a road, especially when the nose of the
// vehicle ahead has left the lane. A negative value on a merge does
// not establish a collision: use traffic-replay.ts for oriented bodies.
//   bun --smol tools/city/traffic-queues.ts [--epoch=1498416] [--periods=1]
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { SLOTS } from '../../src/game/city/traffic/paths';
import { EPOCH, Timetable, TRAIL } from '../../src/game/city/traffic/timetable';
import { opt } from './ride-world';
import { trafficWorld } from './traffic-world';

const firstEpoch = +opt('epoch', '1498416'), periods = +opt('periods', '1');
if (!Number.isSafeInteger(firstEpoch) || !Number.isSafeInteger(periods) || periods < 1) throw Error('Check epoch and periods');
const { web, roads, crossings } = await trafficWorld();
const first = new Int32Array(web.n), last = new Int32Array(web.n);
for (let epoch = firstEpoch; epoch < firstEpoch + periods; epoch++) {
  const T = new Timetable(web, roads.controllers, fleetOf(FLEET), 20, epoch, 1, crossings.length ? new LevelCrossings(crossings) : null);
  const counts = () => ({ close: 0, negative: 0, least: 4, worst: '' });
  const stats = { enter: counts(), fork: counts(), exit: counts(), merge: counts() };
  let active = 0, moving = 0;
  const note = (k: keyof typeof stats, c: number, q: number, d: number) => {
    if (d > 4 || c === q) return;
    const group = stats[k];
    group.close++;
    if (d < 0) group.negative++;
    if (d < group.least) {
      group.least = d;
      group.worst = [T.t, c, q, T.el[c], T.el[q]].join(' ');
    }
  };
  while (T.t < (epoch + 1) * EPOCH - 1) {
    T.step();
    if (T.t < epoch * EPOCH) continue;
    first.fill(-1);
    last.fill(-1);
    for (let c = 0; c < T.n; c++) {
      const e = T.el[c];
      if (e < 0) continue;
      active++;
      if (T.v[c] > .25) moving++;
      if (first[e] < 0 || T.s[c] > T.s[first[e]]) first[e] = c;
      if (last[e] < 0 || T.s[c] < T.s[last[e]]) last[e] = c;
    }
    for (let e = 0; e < web.n; e++) {
      const c = first[e];
      if (c < 0) continue;
      const x = web.length[e] - T.s[c];
      if (x > 15) continue;
      if (e >= web.lanes) {
        const q = last[web.to[e]];
        if (q < 0) continue;
        // Where two ways meet, a vehicle may enter the shared lane
        // from a different direction while we are still waiting.
        const from = T.trail[q] > 1 ? T.trailEl[q * TRAIL + (T.trail[q] - 1) % TRAIL] : -1;
        note(from === e ? 'exit' : 'merge', c, q, x + T.s[q] - T.len[q]);
      } else {
        const m = T.move(c), w = m < 0 ? -1 : web.moves.way[m * SLOTS + web.slotOf[e]];
        if (w < 0) continue;
        const q = last[w];
        if (q >= 0) note('enter', c, q, x + T.s[q] - T.len[q]);
        for (let i = web.forkAt[w]; i < web.forkAt[w + 1]; i++) {
          const g = last[web.fork.way[i]];
          if (g >= 0 && T.s[g] < T.len[g]) note('fork', c, g, x + T.s[g] - T.len[g]);
        }
      }
    }
  }
  console.log(JSON.stringify({ epoch, active, moving, taken: T.taken, stats }));
}
