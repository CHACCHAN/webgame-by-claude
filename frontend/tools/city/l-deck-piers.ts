// Survey the line of the west bearing, without the two west piers.
// Count half-second chords passing within 91 cm of each possible stem.
// Run separately from a simulation. bun --smol tools/city/l-deck-piers.ts
import { BEAMS, BRIDGE, SUPPORTS } from '../../src/game/city/lDeckPlan';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import { surveyPeople } from './people-survey';

const n = 23, start = 1798099792, duration = 240, room = .91;
const choices = Array.from({ length: n }, (_, i) => ({ u: 4.45 + i * .25, hits: [0, 0] }));
const west = SUPPORTS.shift()!;
try {
  for (const hour of ['dawn', 'night', 'rain']) {
    const { cast } = surveyPeople();
    const seen = new Map<number, { u: number; v: number; k: number }>();
    for (let k = 0; k < TICKS * duration; k++) {
      const { ids, data } = cast.at(start * TICKS + k, -1034, 853, hour);
      for (let j = 0; j < ids.length; j++) {
        const o = j * FIELDS, x = data[o + FIELD.x], z = data[o + FIELD.z];
        if (x < -1096 || x > -1078 || z < 850 || z > 870 || data[o + FIELD.there] < .5) continue;
        const p: [number, number, number] = [x + 1152, 0, z - 768];
        const u = BRIDGE.u(p), v = BRIDGE.v(p), old = seen.get(ids[j]);
        seen.set(ids[j], { u, v, k });
        if (!old || old.k !== k - 1) continue;
        const du = old.u - u, dv = old.v - v, length2 = du * du + dv * dv;
        for (const q of choices) for (let i = 0; i < BEAMS.length; i++) {
          const eu = q.u - u, ev = BEAMS[i] - v;
          const t = Math.max(0, Math.min(1, (du * eu + dv * ev) / (length2 || 1)));
          if (Math.hypot(du * t - eu, dv * t - ev) < room) q.hits[i]++;
        }
      }
    }
  }
} finally {
  SUPPORTS.unshift(west);
}
for (const { u, hits } of choices)
  console.log(u.toFixed(2), hits[0], hits[1], hits[0] + hits[1], u === west ? 'chosen' : '');
