import type { CarId } from '../vehicle/carSpecs';
import type { BattlePhase } from './battle';
import type { Find } from './RoamTown';
import type { Turn } from './turns';

/**
 * What the free mode's HUD and maps read, every frame, from one object that stays the same (`RoamDrive.hud`): the
 * interface writes it to the page, the engine never waits for anybody to look. Places on the screen are shares of it
 * (0 … 1 from the top left).
 */
export interface RoamHud {
  /** the player's vehicle */
  x: number;
  z: number;
  heading: number;
  /** the street and the quarter one is in ('': none, or it has no name); `placeSeq` changes with either */
  street: string;
  town: string;
  placeSeq: number;
  /** the named junction one is at ('': none near) */
  crossing: string;
  /** names over the vehicles in the picture, the nearest first */
  tags: RoamTag[];
  /** whom a battle can be asked for now: the nearest in reach who takes requests */
  near: { id: number; name: string; slot: number; car: CarId; distance: number } | null;
  /** the way ahead: to the waypoint, or a battle's route */
  guide: RoamGuide | null;
  waypoint: { x: number; z: number; name: string } | null;
  /** s until one is brought back into the ward; null: inside */
  outside: number | null;
  /** the picture is dark (0 … 1): one is being put somewhere */
  fade: number;
  /** what was found last; `seq` changes with every find */
  found: { find: Find; count: number; of: number; seq: number } | null;
  race: RoamRace | null;
}

export interface RoamTag {
  id: number;
  name: string;
  slot: number;
  distance: number;
  x: number;
  y: number;
  /** behind a house */
  hidden: boolean;
  /** in the same battle; in another one */
  rival: boolean;
  busy: boolean;
}

export interface RoamGuide {
  /** the line to draw on the maps, and how far along it one is (m); `seq` changes with every new line */
  line: readonly (readonly [number, number])[];
  s: number;
  toGo: number;
  seq: number;
  /** the next corner: how far, which way, into which street ('' : it has no name) */
  turn: { kind: Turn['kind']; left: boolean; distance: number; street: string } | null;
  /** beside the route: the way back to it is ahead (rad from straight ahead, + = left) */
  off: number | null;
}

export interface RoamRace {
  id: number;
  phase: BattlePhase;
  /** 3, 2, 1 before the green light; s left before it, then before the end */
  count: number;
  left: number;
  /** the race's clock (ms), or one's own time once home */
  ms: number;
  place: number;
  of: number;
  /** metres to whoever is right ahead and right behind */
  ahead: number | null;
  behind: number | null;
  toGo: number;
  gates: { passed: number; of: number };
  wrongWay: boolean;
  offRoute: boolean;
  rows: RoamRow[];
}

export interface RoamRow {
  id: number;
  name: string;
  slot: number;
  me: boolean;
  s: number;
  finMs: number | null;
  out: boolean;
}

export const emptyHud = (): RoamHud => ({
  x: 0, z: 0, heading: 0, street: '', town: '', placeSeq: 0, crossing: '', tags: [], near: null, guide: null, waypoint: null, outside: null, fade: 0, found: null, race: null,
});

/**
 * A place to stand. `y`: how high a vehicle's body was there (m over the sea); a bridge's road lies over other ground. Left
 * out: a street on the land.
 */
export interface Spot {
  x: number;
  z: number;
  heading: number;
  y?: number;
}

/** What a stay in the town leaves behind when the vehicle is changed or a battle is fought elsewhere. */
export class RoamMemory {
  waypoint: { x: number; z: number; name: string } | null = null;
  /** ids of the places found (`RoamTown.finds`) */
  readonly found = new Set<string>();
  /** where the vehicle stood last */
  at: Spot | null = null;
  /** told when something was found */
  onFound: ((find: Find) => void) | null = null;
}
