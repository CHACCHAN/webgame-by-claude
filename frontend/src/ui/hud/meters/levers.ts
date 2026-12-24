import type { Notches } from './scale';

/**
 * What a finger does on a touch screen's pedals and levers. No DOM, no React (levers.test.ts). Places along a lever's
 * way are shares of its drawing: 0 = the upper (or left) edge … 1 = the lower (or right) one.
 */

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ------------------------------------------------------------------------------------------------ pedals

/** a thumb wanders this far on a pedal without meaning anything (px) */
const SLACK = 28;
/** a pedal eased off as far as it goes: the finger is still on it */
const LEAST = 0.1;
/**
 * How far a pedal is down under a finger that has slid `up` pixels from where it came down: all the way where it was
 * pressed (a press is full, as on a key), less the further the finger slides up over a pedal `height` pixels tall.
 */
export const eased = (up: number, height: number): number => clamp(1 - Math.max(0, up - SLACK) / (height * 0.5), LEAST, 1);

// ------------------------------------------------------------------------------------------------ levers

/** A lever's way: what a place on it stands for, and the place of a value. */
export interface Way {
  read: (u: number) => number;
  place: (v: number) => number;
}

/** Real notches: the lever stands in one of `values` (rising), each at its place; between two it falls into the nearer. */
export const notched = (values: readonly number[], place: (v: number) => number): Way => ({
  place,
  read: (u) => values.reduce((best, v) => (Math.abs(place(v) - u) < Math.abs(place(best) - u) ? v : best)),
});
/** a master controller's notches, emergency first */
export const steps = (k: Notches): number[] => Array.from({ length: k.brake + 2 + k.power }, (_, i) => i - k.brake - 1);

/**
 * A fighter's throttle from `idle` to `full` with the stop at military power between them, at `stop`: around it
 * (± `hold`) the lever stands at the stop until it is pushed on past it.
 */
export const quadrant = (idle: number, stop: number, full: number, mil: number, hold = 0.035): Way => {
  const len = full - idle, s = (stop - idle) / len, h = Math.abs(hold / len);
  return {
    place: (v) => idle + len * (v <= mil ? (v / mil) * s : s + ((v - mil) / (1 - mil)) * (1 - s)),
    read: (u) => {
      const w = clamp((u - idle) / len + 0, 0, 1);
      return w < s - h ? (mil * w) / (s - h) : w <= s + h ? mil : clamp(mil + ((1 - mil) * (w - s - h)) / (1 - s - h), mil, 1);
    },
  };
};

/**
 * A finger comes down at `u`: on the grip (it is drawn from … to beside the lever's place) it takes the lever along as
 * it is: what comes back is the finger's distance from that place, kept while it drags. Beside it the lever comes to
 * the finger (0).
 */
export const grab = (way: Way, value: number, u: number, [from, to]: readonly [number, number] = [-0.12, 0.12]): number => {
  const off = u - way.place(value);
  return off >= from && off <= to ? off : 0;
};
