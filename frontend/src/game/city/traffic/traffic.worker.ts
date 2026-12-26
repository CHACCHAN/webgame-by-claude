// The worker of the town's traffic: weaves the streets into lanes, drives the timetable a few seconds ahead of the clock
// (`schedule.ts`) and fetches the sheets whose painted lines say where the lanes lie. What it says about a place is the
// same on every machine; `TownLife.ts` only tells it where the player is and what time it is.
import { SHEET, decodeRoads, decodeSheet, type Roads, type Sheet } from '../format';
import { withStations } from '../stations';
import stops from './busStops.json';
import { LevelCrossings, cut, type Crossing } from './crossings';
import { park, rank, strips, type Strip } from './parking';
import { weave } from './paths';
import { NEAR, Schedule, type Second } from './schedule';
import type { Fleet } from './timetable';
import { Marks } from './tracks';

export interface Open {
  job: 'open';
  /** where the packed town lies, and its stamp */
  base: string;
  stamp: string;
  /** the sheets there are */
  sheets: string[];
  /** quarters nobody drives through; railway lines that cross streets on the ground */
  closed: { x: number; z: number; r: number }[];
  rails: number[][];
  /** the level crossings that shut for their trains: those streets are driven (empty: they are not, `rails`) */
  crossings: Crossing[];
  /** quarters that live by night; whether taxis wait at their kerbs (`rank`) */
  nights: { x: number; z: number; r: number; avenues?: number }[];
  ranks: boolean;
  /** people walk in the town: whoever turns off at a signal lets them over first (`WebOptions.walkers`) */
  walkers: boolean;
  /** all the railway's tracks (x, z, y): nobody parks on them */
  tracks: number[][];
  fleet: Fleet;
  seed: number;
}
export interface At {
  job: 'at';
  /** goes up by one whenever the player is suddenly somewhere else: he hears everything anew then */
  serial: number;
  /** s of the clock everybody shares */
  now: number;
  x: number;
  z: number;
  /** vehicles of the last epoch are in sight still */
  keep: boolean;
}
export interface Told {
  serial: number;
  seconds: Second[];
  error?: string;
  /** who stands parked on a sheet (told once) */
  parked?: { name: string; stands: Float32Array; stripes: Float32Array };
}

/** ms of work at a time; downloads at a time; sheets kept; m to a sheet whose parked vehicles are told */
const SLICE = 40, LOADS = 3, KEPT = 40, PARKED = 300;

let open: Open | null = null, schedule: Schedule | null = null, aim: At | null = null, since = 0, awake = false;
/** the last serial that was told everything */
let told = -1;
const marks = new Marks(), there = new Set<string>(), asked = new Set<string>(), wants: string[] = [];
/** sheets whose bays are to be laid out still */
const bare = new Map<string, Sheet>(), laid = new Set<string>();
let streets: Roads | null = null, shut: Strip[] = [];

const middle = (name: string) => {
  const [i, j] = name.split('_').map(Number);
  return { x: (i + 0.5) * SHEET, z: (j + 0.5) * SHEET };
};
const away = (name: string) => {
  const m = middle(name);
  return aim ? Math.max(Math.abs(m.x - aim.x), Math.abs(m.z - aim.z)) : 0;
};

async function bytes(file: string): Promise<Uint8Array> {
  const res = await fetch(`${open!.base}/${file}?v=${open!.stamp}`);
  if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
  const b = new Uint8Array(await res.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** asks for a sheet's lines; true when there is nothing to wait for */
function sheet(name: string) {
  if (!there.has(name)) return true;
  if (!asked.has(name)) asked.add(name), wants.push(name), load();
  return false;
}
let loads = 0;
function load() {
  while (loads < LOADS && wants.length) {
    wants.sort((a, b) => away(b) - away(a));
    const name = wants.pop()!;
    loads++;
    bytes(`${name}.bin`).then(decodeSheet).then(withStations).then((s) => {
      marks.add(name, s);
      if (!laid.has(name)) bare.set(name, s);
      // (the furthest goes)
      if (marks.names.size > KEPT) {
        const last = [...marks.names].sort((a, b) => away(b) - away(a))[0];
        if (away(last) > NEAR + 2 * SHEET) marks.drop(last), schedule?.forget(last), asked.delete(last), bare.delete(last);
      }
    }).catch(() => void setTimeout(() => asked.delete(name), 4000)).finally(() => (loads--, load(), wake()));
  }
}

function wake() {
  if (awake) return;
  awake = true;
  setTimeout(work, 0);
}
function work() {
  awake = false;
  if (!schedule || !aim) return;
  const { serial, x, z, keep } = aim, now = aim.now + (performance.now() - since) / 1000, again = serial !== told;
  // the lanes of all that can be seen from there are laid first
  let ready = true;
  if (again) for (const name of there) {
    const m = middle(name);
    if (Math.hypot(Math.max(0, Math.abs(m.x - x) - SHEET / 2), Math.max(0, Math.abs(m.z - z) - SHEET / 2)) < 450 && !marks.has(name) && !sheet(name)) ready = false;
  }
  const seconds = schedule.advance(now, x, z, SLICE, { keep, again, mute: !ready || (again && schedule.behind) });
  if (again && ready && !schedule.behind) {
    if (!seconds.length) seconds.push(...schedule.advance(now, x, z, SLICE, { keep, again }));
    told = serial;
  }
  if (seconds.length) say({ serial, seconds });
  if (schedule.behind) wake();
  else if (told === serial) stand();
}
/** the distance from the player to a sheet (m) */
const until = (name: string) => {
  const m = middle(name);
  return Math.hypot(Math.max(0, Math.abs(m.x - aim!.x) - SHEET / 2), Math.max(0, Math.abs(m.z - aim!.z) - SHEET / 2));
};
/** The bays of the nearest sheet that has none yet, when there is nothing else to do. */
function stand() {
  let near = '', least = PARKED;
  for (const name of bare.keys()) if (until(name) < least) (least = until(name)), (near = name);
  // (its streets' lanes may lie on sheets nobody has asked for yet: those near the player are asked for here)
  for (const name of there) if (!marks.has(name) && until(name) < PARKED) sheet(name);
  if (!near) return;
  const s = bare.get(near)!;
  bare.delete(near), laid.add(near);
  const { stands, stripes } = park(s, streets, shut);
  self.postMessage({ serial: -1, seconds: [], parked: { name: near, stands, stripes } } satisfies Told, { transfer: [stands.buffer, stripes.buffer] as Transferable[] });
  wake();
}
function say(m: Told) {
  self.postMessage(m, { transfer: m.seconds.flatMap((s) => [s.cars.buffer, s.born.buffer, s.lines.buffer]) as Transferable[] });
}

self.onmessage = async (e: MessageEvent<Open | At>) => {
  const m = e.data;
  if (m.job === 'at') {
    (aim = m), (since = performance.now());
    wake();
    return;
  }
  open = m;
  for (const s of m.sheets) there.add(s);
  try {
    const roads = decodeRoads(await bytes('roads.bin'));
    if (m.ranks) rank(roads, m.nights);
    const { closed, rails, crossings, nights } = m, ways = crossings.length ? cut(roads, crossings) : roads;
    schedule = new Schedule(weave(ways, { closed, rails, crossings, nights, walkers: m.walkers, crosswalks: m.walkers ? (await import('../people/crosswalks.json')).default : undefined, stops: m.fleet.heavy?.some((h) => h?.calls) ? stops : undefined }), ways, m.fleet, m.seed, marks, sheet, crossings.length ? new LevelCrossings(crossings) : null);
    (streets = roads), (shut = strips(roads, m.tracks, m.closed));
    wake();
  } catch (err) {
    say({ serial: -1, seconds: [], error: String(err) });
  }
};
