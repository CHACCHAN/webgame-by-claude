// The free mode's part of the API (backend: App\Http\Controllers\Api\RoamController, App\Services\RoamStreet). It is
// handed the `request` it speaks through (`client.ts` has the page's), so that the tools can use it from Node.
import type { CarId } from '../game/vehicle/carSpecs';
import type { TimeOfDay } from '../game/render/Environment';
import type { StoredPlayer } from './client';

/** A player's seat in a street scene ("world"). */
export interface RoamMember {
  id: number;
  name: string;
  /** the seat: 0 … 23, nobody else's in this world while they are in it */
  slot: number;
  car_id: CarId;
  /** the paint they picked (#rrggbb; null: the vehicle's default) */
  color: string | null;
  /** the sky they drive under: their own affair, a battle has the asker's */
  time_of_day: TimeOfDay;
  /** takes battle requests */
  accepts: boolean;
  /** where their last report had them, to 10 m (null: no report yet); the exact place comes over the channel */
  x: number | null;
  z: number | null;
  /** when they last came in (server's clock, ms) */
  since_ms: number;
  wins: number;
  losses: number;
}

/** A sprint's way through the city (made by `game/roam/route.ts`, checked by the server's App\Support\RoamRoute). */
export interface RoamRoute {
  /** the start line's middle (m) and the way the grid looks (rad, 0 = +z) */
  start: [number, number, number];
  /** the road from the start line to the finish, [x, z] in whole metres */
  points: [number, number][];
  /** metres along the points, and where on them the checkpoints are */
  length_m: number;
  checkpoints: number[];
  laps: 1;
}

export type RoamKind = 'sprint' | 'course';

export interface RoamChallenge {
  id: number;
  from: number;
  /** who was asked, and what they have said so far (null: nothing) */
  to: { id: number; accept: boolean | null }[];
  kind: RoamKind;
  status: 'open' | 'accepted' | 'refused' | 'withdrawn' | 'expired';
  time_of_day: TimeOfDay;
  /** a sprint's */
  route: RoamRoute | null;
  /** a course battle's */
  track_id: string | null;
  /** server's clock (ms) */
  expires_at_ms: number;
  /** what an accepted one became: a battle here, or a room of the online battles (told only to those in it) */
  battle_id: number | null;
  room_code: string | null;
}

export interface RoamRacer {
  id: number;
  name: string;
  car_id: CarId;
  color: string | null;
  slot: number;
  finish_ms: number | null;
  /** gave up, left, or was not home in time */
  retired: boolean;
  /** once it is over (null: did not come home) */
  place: number | null;
}

export interface RoamBattle {
  id: number;
  /** void: it never came to a race, or nobody came home */
  status: 'racing' | 'finished' | 'void';
  /** the same number for everybody in it */
  seed: number;
  time_of_day: TimeOfDay;
  route: RoamRoute;
  /** in the order of the grid */
  racers: RoamRacer[];
  /** the green light, and when the server closes it at the latest (server's clock, ms) */
  start_at_ms: number;
  ends_at_ms: number;
}

export interface RoamLimits {
  max_players: number;
  /** how many can be asked at once */
  max_asked: number;
  /** how often a game reports itself, how long a request stays open */
  beat_ms: number;
  ask_ms: number;
  route: { min_m: number; max_m: number; max_points: number; max_checkpoints: number };
}

/** A world as one of its members sees it: what every request but `count` and `leave` answers with. */
export interface RoamWorld {
  /** what friends come in by */
  code: string;
  city: string;
  /** the presence channel of its news and its vehicles' states */
  channel: string;
  /** how much has happened in it: one up for each piece of news on the channel (`game/roam/WorldBook.ts`) */
  rev: number;
  /** the server's clock as the answer left, and how much of the wait for it the server worked (`game/roam/serverClock.ts`) */
  server_time_ms: number;
  server_took_ms: number;
  me: number;
  members: RoamMember[];
  challenges: RoamChallenge[];
  battles: RoamBattle[];
  /** with the answer to `join` */
  limits?: RoamLimits;
}

/** How many are driving now, all cities together and each. */
export interface RoamCount {
  players: number;
  cities: { id: string; name: string; players: number; worlds: number }[];
}

export interface RoamSeat {
  city: string;
  car_id: CarId;
  color: string | null;
  time_of_day: TimeOfDay;
  /** takes battle requests (left out: yes) */
  accepts?: boolean;
  /** a certain world; without it the fullest with a free seat */
  code?: string;
}

/** What a request for a battle says: along a route through the city, or on one of the game's courses. */
export type RoamAsk = { to: number[]; time_of_day: TimeOfDay } & ({ kind: 'sprint'; route: RoamRoute } | { kind: 'course'; track_id: string });

export type Request = <T>(path: string, init?: RequestInit, token?: string) => Promise<T>;

/**
 * an answer that has not come after this long (ms) is not coming: the network has changed under it, or the machine has
 * slept. A browser alone waits for minutes, and with it the seat's next beat or the time of somebody who is home
 */
const PATIENCE_MS = 15_000;

export function roamApi(call: Request) {
  const request: Request = (path, init, token) => call(path, { signal: AbortSignal.timeout?.(PATIENCE_MS), ...init }, token);
  const to = (code: string, path: string) => `/roam/${encodeURIComponent(code)}${path}`;
  const send = (method: string, body: object = {}): RequestInit => ({ method, body: JSON.stringify(body) });
  return {
    count: () => request<RoamCount>('/roam'),
    join: (p: StoredPlayer, seat: RoamSeat) => request<RoamWorld>('/roam/join', send('POST', seat), p.token),
    /** the player's own seat: vehicle, paint, sky, whether requests are welcome (what is left out stays) */
    update: (p: StoredPlayer, code: string, me: Partial<Pick<RoamMember, 'car_id' | 'color' | 'time_of_day' | 'accepts'>>) =>
      request<RoamWorld>(to(code, '/me'), send('PATCH', me), p.token),
    /** "still here", every `beat_ms`; the answer is the whole world as it is */
    beat: (p: StoredPlayer, code: string, place: { x: number; z: number } | null) =>
      request<RoamWorld>(to(code, '/beat'), send('POST', place ? { x: Math.round(place.x), z: Math.round(place.z) } : {}), p.token),
    /** (`keepalive`: it arrives although the page is being closed; nobody waits for its answer) */
    leave: (p: StoredPlayer, code: string) => call<{ left: boolean }>(to(code, '/me'), { method: 'DELETE', keepalive: true }, p.token),
    ask: (p: StoredPlayer, code: string, ask: RoamAsk) => request<RoamWorld>(to(code, '/challenges'), send('POST', ask), p.token),
    answer: (p: StoredPlayer, code: string, id: number, accept: boolean) =>
      request<RoamWorld>(to(code, `/challenges/${id}/answer`), send('POST', { accept }), p.token),
    withdraw: (p: StoredPlayer, code: string, id: number) => request<RoamWorld>(to(code, `/challenges/${id}`), { method: 'DELETE' }, p.token),
    finish: (p: StoredPlayer, code: string, id: number, timeMs: number) =>
      request<RoamWorld>(to(code, `/battles/${id}/finish`), send('POST', { time_ms: Math.round(timeMs) }), p.token),
    retire: (p: StoredPlayer, code: string, id: number) => request<RoamWorld>(to(code, `/battles/${id}/retire`), send('POST'), p.token),
  };
}

export type RoamApi = ReturnType<typeof roamApi>;
