import { create } from 'zustand';
import type { CarId } from '../../game/vehicle/carSpecs';

/**
 * What the free mode's screens share among themselves: which panel is open over the town, what the feed says, the name
 * a guest goes by. How the stay stands (members, requests, the battle) is `store/roam.ts`; where one is, `game.roam.hud`.
 */

/** over the world, which never stops (but for the photo mode's own picture of it): the pause menu, the map, asking for a battle, a phrase, the sky, the controls, a friend's town, a photograph */
export type RoamPanel = 'none' | 'menu' | 'map' | 'ask' | 'say' | 'sky' | 'keys' | 'code' | 'photo';
/** those that cover the road and take every key: the vehicle rolls to a halt */
export const wholePanel = (p: RoamPanel) => p !== 'none' && p !== 'ask' && p !== 'say';

export interface FeedLine {
  n: number;
  kind: 'talk' | 'news' | 'found' | 'battle' | 'alert';
  who: { name: string; slot: number } | null;
  text: string;
  /** a line about the same thing takes the place of the one before it */
  about?: string;
}

interface RoamUi {
  panel: RoamPanel;
  feed: FeedLine[];
  /** a guest's name for the others, for as long as the page is open (null: none chosen yet) */
  name: string | null;
  /** takes requests for battles */
  accepts: boolean;
  /** the vehicle is being changed: the town goes on behind it, and it is returned to */
  inside: boolean;
  /** what is being driven (`driveOff`): the way back when the change is called off */
  driven: { carId: CarId; color: string | null } | null;
  /** why the town could not be entered */
  failed: string | null;
  /** the battle whose card, waiting for the others' times, was closed: its result comes as a line */
  putAway: number | null;
}

export const useRoamUi = create<RoamUi>(() => ({ panel: 'none', feed: [], name: null, accepts: true, inside: false, driven: null, failed: null, putAway: null }));

/** phrases over the vehicles: who said what, until when (`performance.now()` ms) */
export const said = new Map<number, { text: string; until: number }>();

const KEEP = { talk: 7000, news: 5000, found: 7000, battle: 8000, alert: 9000 } as const;
const LINES = 5;
let n = 0;

/** A line in the feed; it goes by itself. */
export function tell(kind: FeedLine['kind'], text: string, who: FeedLine['who'] = null, about?: string) {
  const line: FeedLine = { n: ++n, kind, who, text, about };
  useRoamUi.setState((s) => ({ feed: [...s.feed.filter((l) => !about || l.about !== about), line].slice(-LINES) }));
  setTimeout(() => useRoamUi.setState((s) => (s.feed.includes(line) ? { feed: s.feed.filter((l) => l !== line) } : s)), KEEP[kind]);
}
