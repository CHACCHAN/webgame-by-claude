// What drives in the town's traffic: the town's own taxi, vans, hatchback, truck and bus (sheets:
// `docs/visuals/city/fleet-<id>.jpg`); without the release switch `cityfleet` the game's own cars, the everyday ones first.
//
// The list is part of the clockwork (`timetable.ts`): everybody must have the same one, or the cars differ.
import { RELEASED } from '../../release';
import { CAR_SPECS, type CarId } from '../../vehicle/carSpecs';
import type { Fleet, Heavy } from './timetable';

export interface Kind {
  id: string;
  /** m, over all; the timetable keeps the distances by the length */
  length: number;
  width: number;
  /** kg */
  mass: number;
  /** of a hundred */
  share: number;
  /** … among those that stand in the car parks, if that is another number (a taxi stands in its yard) */
  parks?: number;
  /** it waits at the kerbs of the quarters that live by night for those who want to go home */
  waits?: boolean;
  /** … of a hundred of those that stop at the kerb for a moment to deliver or to let somebody out (`parking.ts`, `DROP`) */
  drops?: number;
  /** a truck or a bus: the streets it keeps to; its engine is a diesel and its brakes let air off */
  heavy?: Heavy;
  /** no engine is heard */
  electric?: boolean;
  /** one of the town's own vehicles (`public/models/traffic/<id>.glb` from tools/blender/traffic), not a car of the game */
  town?: boolean;
  /** … one of those that are all in one file (`fleet.bin` from tools/blender/fleet): real panes, a cabin, lamps with an inside */
  whole?: boolean;
  /** paints, for the town's own ones; the game's cars take their maker's (`trafficPaints`) */
  paints?: string[];
  /** m: the wheels' radius, for the town's own ones */
  wheel?: number;
}

/** one of the game's cars, `share` of a hundred */
const car = (id: CarId, share: number): Kind => ({ id, length: CAR_SPECS[id].size.length, width: CAR_SPECS[id].size.width, mass: CAR_SPECS[id].mass + 75, share, electric: CAR_SPECS[id].engine.electric });
export const CARS: Kind[] = [car('su7', 25), car('raijin', 27), car('hayate', 14), car('s15', 11), car('r34', 9), car('shiden', 6), car('supra', 6), car('cybertruck', 1.5), car('u9', 0.5)];

/** quarters nobody drives through: 歌舞伎町's lanes belong to the people on foot */
export const CLOSED = [{ x: -650, z: 625, r: 140 }, { x: -542, z: 364, r: 156 }];
/** … and those that live by night (歌舞伎町, 新宿二丁目, 荒木町): who brings people there and fetches them fills the through streets, and taxis wait at their kerbs */
export const NIGHT = [{ x: -525, z: 490, r: 330 }, { x: -135, z: 1090, r: 170 }, { x: 1172, z: 1086, r: 200 }];

/**
 * The town's own vehicles (switch `cityfleet`; tools/blender/traffic), as they fill its streets on a weekday's evening. A
 * colour named twice is twice as frequent.
 */
export const TOWN: Kind[] = [
  { id: 'taxi', town: true, whole: true, length: 4.4, width: 1.695, mass: 1480, share: 33, parks: 0, waits: true, drops: 24, wheel: 0.3, paints: ['#181a30'] },
  { id: 'keivan', town: true, length: 3.395, width: 1.475, mass: 1000, share: 14, drops: 34, wheel: 0.268, paints: ['#e9eae8', '#e9eae8', '#e9eae8', '#a9adb0'] },
  { id: 'hatchback', town: true, length: 4, width: 1.695, mass: 1100, share: 20, drops: 8, wheel: 0.305, paints: ['#e3e4e3', '#e3e4e3', '#121315', '#121315', '#a7abae', '#5c6064', '#7a1216', '#24406b'] },
  { id: 'minivan', town: true, length: 4.69, width: 1.695, mass: 1750, share: 17, drops: 12, wheel: 0.318, paints: ['#e4e4e1', '#e4e4e1', '#e4e4e1', '#101113', '#101113', '#101113', '#9ea2a6', '#4a4d52'] },
  { id: 'truck', town: true, length: 6.2, width: 1.9, mass: 4500, share: 11, drops: 22, wheel: 0.37, paints: ['#e2e4e3'], heavy: { streets: [4, 7], bend: 6.5, pull: 0.65 } },
  { id: 'bus', town: true, length: 10.5, width: 2.49, mass: 11000, share: 5, wheel: 0.478, paints: ['#e6e2d3'], heavy: { streets: [5, 6], bend: 10, pull: 0.55, calls: 15 } },
];

export const FLEET: Kind[] = RELEASED.cityfleet && TOWN.length ? TOWN : CARS;

/** what the timetable needs to know of a fleet */
export const fleetOf = (kinds: readonly Kind[]): Fleet => ({ length: kinds.map((k) => k.length), share: kinds.map((k) => k.share), heavy: kinds.map((k) => k.heavy) });
