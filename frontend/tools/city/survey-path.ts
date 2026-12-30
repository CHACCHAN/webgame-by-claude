// Adding a turn on the other side of town renumbers the edges of the web.
// Identify a photographed lane by its directed streets and slot, and a
// turn by both lanes. Forks can have the same first pose.
import type { Web } from '../../src/game/city/traffic/paths';

export function surveyPath(web: Web) {
  const lanes = Array.from({ length: web.lanes }, (_, e) => {
    const r = web.runs[web.runOf[e]];
    return r.pieces.map((p) => p.street + (p.back ? 'b' : '')).join('/') + '#' + web.slotOf[e];
  });
  return (e: number) => e < web.lanes ? lanes[e] : lanes[web.from[e]] + '→' + lanes[web.to[e]];
}
