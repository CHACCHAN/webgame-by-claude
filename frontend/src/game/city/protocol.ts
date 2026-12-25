// What the city's main thread and its workers say to each other.
import type { FarSheet, NearTile } from './build';
import type { Boards } from './signs';

export interface Hello {
  job: 'hello';
  /** where the files are, and the stamp of their content (they are cached for a week) */
  base: string;
  stamp: string;
  /** how lively each quarter is by night (0 … 1), by its index */
  life: number[];
  /** what is written on the guide signs and beside the signals */
  boards: Boards;
  /** the way to the sun or the moon (a unit vector) */
  key: number[];
  /** the lamps throw shadows */
  depths: boolean;
  /** the streets have their trees and azaleas (`release.ts` `citytrees`: a worker does not know how the page was built) */
  planted: boolean;
  /** what stands loosely in its streets is there (`citythings`) */
  strewn: boolean;
  /** what sticks out of the houses comes as parts (`relief/`), not as plain boxes in their walls */
  relieved: boolean;
}
export type Ask = { id: number } & ({ job: 'near'; sheet: string; k: number } | { job: 'shade'; sheet: string; k: number } | { job: 'far'; sheet: string } | { job: 'land'; sheet: string });
export interface Land {
  /** POINTS × POINTS heights (cm) */
  y: Int16Array;
}
export type Answer = { id: number; near?: NearTile | null; far?: FarSheet; land?: Land; shade?: Uint8Array | null; error?: string; ms: number };
