// What the people's worker tells the page: where everybody near the player is, every half second, some seconds ahead.
// The people are the traffic's younger siblings (`../traffic/`): a function of the clock everybody shares, a seed and the
// survey, so nothing of them is sent between players; the page draws between two ticks (`Walkers.ts`) and gives way to
// vehicles on its own machine.
import type { Crossing } from '../traffic/crossings';

/** ticks a second; how far ahead the worker works things out (s) */
export const TICKS = 2, AHEAD = 5;
/** m: who is told about round the player, and when somebody told about is dropped again */
export const NEAR = 175, FAR = 200;
/**
 * m kept from a house's front (except where somebody goes in at a door) and from the kerb line's poles: what stands
 * loosely in the streets (`../things/`: bicycles, boards, plant pots) stands only within these, so the strip between is free
 */
export const FRONT = 0.9, KERB = 0.5;

/** numbers a person and tick (`Tick.data`) */
export const FIELD = {
  x: 0, z: 1,
  /** the way the body faces (0 = +z, a quarter turn = +x) */
  heading: 2,
  /** m/s along the way */
  speed: 3,
  /** `MODE`, + `DECK` on a bridge or a deck */
  mode: 4,
  /** `KIND`: what sort of clothes */
  kind: 5,
  /** how much of him is there, at a door he comes and goes: 0 … 1, and on beyond both (− 4 … 9): between two ticks on a straight line, then what is over 1 or under 0 cut off */
  there: 6,
  /** how far the head is turned to the left of the body (rad): to whom one talks, a shop's window */
  head: 7,
  /** m he is under the ground: on the stairs of the underground, whose steps are only drawn */
  sunk: 8,
} as const;
export const FIELDS = 9;

/** what somebody does */
export const MODE = { walk: 0, wait: 1, phone: 2, talk: 3, look: 4 } as const;
/** added to the mode of who is on a bridge: his height is the deck's, not the land's under it */
export const DECK = 16;
/** by the place and the hour (`looks.ts` dresses them) */
export const KIND = { casual: 0, office: 1, student: 2, older: 3, rider: 4, out: 5 } as const;

export interface Tick {
  /** half seconds of the shared clock */
  t: number;
  /** who (the same number for the same person on every machine), and `FIELDS` numbers each, in the same order */
  ids: Uint32Array;
  data: Float32Array;
}
/** page → worker */
export type Ask =
  /** `base`: where the pack lies, `stamp`: its version; `crossings`: the level crossings that shut for their trains (none: no train runs over any) */
  | { type: 'open'; base: string; stamp: string; crossings: Crossing[] }
  /** where the player is at which second of the clock; `serial` goes up when either has jumped; `hour`: a `TimeOfDay` */
  | { type: 'at'; x: number; z: number; now: number; serial: number; hour: string };
/** worker → page */
export type Told = { type: 'ticks'; serial: number; ticks: Tick[] } | { type: 'failed'; message: string };
