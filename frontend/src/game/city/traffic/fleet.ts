// What drives in the town's traffic: the town's own taxis, cars, vans, trucks, scooter and bus; without the release switch `cityfleet` the game's own cars, the everyday ones first.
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
  /** one of the town's own vehicles, out of the one file of all (`fleet.bin`, tools/blender/fleet), not a car of the game */
  town?: boolean;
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
export const NIGHT = [{ x: -525, z: 490, r: 330 }, { x: -135, z: 1090, r: 170 }, { x: 1172, z: 1086, r: 200 },
  // (西新宿 between its towers: offices, hotels, the coaches' and the taxis' way round the station; by their class alone its avenues stood empty)
  { x: -1480, z: 1020, r: 430, avenues: 4 }];

/**
 * The town's own vehicles (switch `cityfleet`; tools/blender/fleet), as they fill its streets on a weekday's evening. A
 * colour named twice is twice as frequent, a red one is one of a dozen (in the sun one sees it before all others).
 */
export const TOWN: Kind[] = [
  // the taxis: the tall ones, and the saloons there still are
  { id: 'taxi', town: true, length: 4.4, width: 1.695, mass: 1480, share: 24, parks: 0, waits: true, drops: 20, wheel: 0.3, paints: ['#11151f'] },
  { id: 'cab', town: true, length: 4.72, width: 1.8, mass: 1450, share: 9, parks: 0, waits: true, drops: 7, wheel: 0.325, paints: ['#101216', '#101216', '#101216', '#101216', '#101216', '#d8a21c', '#1c4a34', '#b7411f'] },
  { id: 'saloon', town: true, length: 4.72, width: 1.8, mass: 1500, share: 8, parks: 10, drops: 3, wheel: 0.325, paints: ['#121315', '#121315', '#121315', '#e3e4e3', '#e3e4e3', '#e3e4e3', '#a7abae', '#a7abae', '#1d2638', '#53575b'] },
  { id: 'kei', town: true, length: 3.395, width: 1.475, mass: 950, share: 7, parks: 14, drops: 6, wheel: 0.279, paints: ['#e9e7de', '#e9e7de', '#e9e7de', '#e9e7de', '#b9bdc0', '#b9bdc0', '#121315', '#121315', '#b5a58a', '#7f9fae', '#7a2628', '#d9c7b6'] },
  { id: 'keivan', town: true, length: 3.395, width: 1.475, mass: 1000, share: 9, drops: 30, wheel: 0.268, paints: ['#e9eae8', '#e9eae8', '#e9eae8', '#a9adb0'] },
  { id: 'hatchback', town: true, length: 4, width: 1.695, mass: 1100, share: 9, parks: 14, drops: 5, wheel: 0.305, paints: ['#e3e4e3', '#e3e4e3', '#e3e4e3', '#e3e4e3', '#121315', '#121315', '#a7abae', '#a7abae', '#a7abae', '#5c6064', '#5c6064', '#6d1115', '#22395c'] },
  { id: 'suv', town: true, length: 4.18, width: 1.765, mass: 1300, share: 8, parks: 14, drops: 4, wheel: 0.345, paints: ['#e4e4e2', '#e4e4e2', '#e4e4e2', '#e4e4e2', '#131416', '#131416', '#a4a8ab', '#a4a8ab', '#6b6f72', '#6b6f72', '#5b6152', '#6a1c1c', '#2c3e52'] },
  { id: 'minivan', town: true, length: 4.69, width: 1.73, mass: 1750, share: 9, parks: 16, drops: 8, wheel: 0.318, paints: ['#e4e4e1', '#e4e4e1', '#e4e4e1', '#101113', '#101113', '#9ea2a6', '#4a4d52'] },
  { id: 'van', town: true, length: 4.7, width: 1.695, mass: 2000, share: 7, drops: 24, wheel: 0.33, paints: ['#e6e7e5', '#e6e7e5', '#e6e7e5', '#aab0b4', '#17181a'] },
  { id: 'scooter', town: true, length: 1.9, width: 0.7, mass: 200, share: 3, parks: 0, wheel: 0.235, paints: ['#e2e2df', '#1a1c20', '#8e1c1c', '#26466e'] },
  { id: 'truck', town: true, length: 6.2, width: 1.9, mass: 4500, share: 7, drops: 22, wheel: 0.37, paints: ['#e2e4e3'], heavy: { streets: [4, 7], bend: 6.5, pull: 0.65 } },
  { id: 'refuse', town: true, length: 5.75, width: 1.9, mass: 5200, share: 1, drops: 3, wheel: 0.37, paints: ['#dfe3e4'], heavy: { streets: [4, 7], bend: 6.5, pull: 0.6 } },
  { id: 'bus', town: true, length: 10.5, width: 2.49, mass: 11000, share: 4, wheel: 0.478, paints: ['#e6e2d3'], heavy: { streets: [5, 6], bend: 10, pull: 0.55, calls: 15 } },
];

/** … and what comes the other way on the motorway (`render/autobahnTraffic.ts`): the same bodies in the colours of a German one, and its lorries */
const GERMAN = ['#101113', '#101113', '#101113', '#4a4d52', '#4a4d52', '#6b6f72', '#a7abae', '#a7abae', '#e2e3e2', '#e2e3e2', '#1a2438', '#24406b', '#5c1216'];
const there = (id: string, paints = GERMAN): Kind => ({ ...TOWN.find((k) => k.id === id)!, paints });
export const MOTORWAY: Kind[] = [
  there('saloon'), there('suv'), there('hatchback'), there('minivan'), there('van', ['#e6e7e5', '#e6e7e5', '#e6e7e5', '#aab0b4', '#1a2438', '#c79a1c']), there('truck'),
  { id: 'lorry', town: true, length: 16.5, width: 2.55, mass: 30000, share: 0, wheel: 0.5, paints: ['#e2e4e3', '#e2e4e3', '#24406b', '#8e1c1c', '#a7abae', '#1d4632', '#d08a1a'], heavy: { streets: [6, 6], bend: 12, pull: 0.4 } },
];

export const FLEET: Kind[] = RELEASED.cityfleet && TOWN.length ? TOWN : CARS;

/** what the timetable needs to know of a fleet */
export const fleetOf = (kinds: readonly Kind[]): Fleet => ({ length: kinds.map((k) => k.length), share: kinds.map((k) => k.share), heavy: kinds.map((k) => k.heavy) });
