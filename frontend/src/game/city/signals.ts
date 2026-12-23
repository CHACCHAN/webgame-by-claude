// What the city's signals show. A controller's round has two halves: phase 0 is the bigger street's, phase 1 the one
// across it; each half ends with yellow and a moment in which everything is red. The state follows from the clock
// alone, so everybody in a room sees the same light.
import type { Controller } from './format';

/** s: yellow, everything red, and how long before the vehicles' yellow the people's green blinks and is over */
export const YELLOW = 3, ALL_RED = 3, BLINK = 6, WALK_OVER = 4;

export type Light = 'green' | 'yellow' | 'red';
export type Walk = 'walk' | 'blink' | 'stop';

/** How far into its half a phase is (s; < 0 = the other half runs), and how long its green lasts. */
function half(c: Controller, phase: 0 | 1, t: number): [number, number] {
  const first = c.cycle * c.split, at = (((t + c.offset) % c.cycle) + c.cycle) % c.cycle;
  return phase === 0 ? [at < first ? at : -1, first - YELLOW - ALL_RED] : [at >= first ? at - first : -1, c.cycle - first - YELLOW - ALL_RED];
}
/** The light for the vehicles of a phase at a time `t` (s, a clock that all players share). */
export function light(c: Controller, phase: 0 | 1, t: number): Light {
  const [at, green] = half(c, phase, t);
  return at < 0 || at >= green + YELLOW ? 'red' : at < green ? 'green' : 'yellow';
}
/** The light for the people who cross while the vehicles of `phase` have green (they walk beside them). */
export function walk(c: Controller, phase: 0 | 1, t: number): Walk {
  const [at, green] = half(c, phase, t), end = green - WALK_OVER;
  return at < 0 || at >= end ? 'stop' : at < end - BLINK ? 'walk' : 'blink';
}
/** how long until a phase's green is over (s; 0 when it is not green) */
export function greenLeft(c: Controller, phase: 0 | 1, t: number): number {
  const [at, green] = half(c, phase, t);
  return at < 0 || at >= green ? 0 : green - at;
}
