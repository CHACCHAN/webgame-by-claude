import { create } from 'zustand';
import { api, loadPlayer } from '../api/client';
import type { RoamBattle, RoamSeat } from '../api/roam';
import { RoamNet } from '../game/net/RoamNet';
import { parseImpairment } from '../game/net/transport';
import { NOWHERE, RoamSession, underWay, type RoamEvent, type RoamStatus, type RoamView } from '../game/roam/RoamSession';
import { joinRoom, useOnline } from './online';
import { openPusher, pageSocket, roamSocket } from './realtime';

/**
 * The free mode on the page: `useRoam` is what the screens read (status, members, requests, the battle), `roam` what
 * they do (`game/roam/RoamSession.ts`), `roamNet` the other players' vehicles for the engine (`game/net/RoamNet.ts`),
 * `onRoam` what just happened (a request came in, a battle begins, somebody says something).
 *
 * Without a server or without a live channel the mode goes on alone (`status: 'solo'`) and this comes back by itself.
 */
export const useRoam = create<RoamView>(() => NOWHERE);

export const roamNet = new RoamNet();

const listeners = new Set<(e: RoamEvent) => void>();
/** Tells `f` what happens from now on; what comes back ends that. */
export const onRoam = (f: (e: RoamEvent) => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

const GUEST = '名無しの走り屋';
let name = GUEST;

/** who is under way in which battle (for `RoamNet`: they are solid to each other only) */
const racing = (battles: RoamBattle[]) => new Map(battles.flatMap((b) => b.racers.filter((r) => underWay(b, r.id)).map((r): [number, number] => [r.id, b.id])));

export const roam = new RoamSession(
  {
    api: api.roam,
    player: () => api.ensurePlayer(name),
    async connect(channel, player, hears) {
      const info = await api.realtime();
      return info.enabled && info.key ? roamSocket(openPusher(info.key, pageSocket(), (id, ch) => api.channelAuth(player, id, ch)), channel, hears) : null;
    },
    place: () => roamNet.place,
    now: () => performance.now(),
    after(ms, fn) {
      const t = window.setTimeout(fn, ms);
      return () => clearTimeout(t);
    },
  },
  (view) => {
    const before = useRoam.getState();
    useRoam.setState(view, true);
    if (view.members !== before.members || view.selfId !== before.selfId) roamNet.setMembers(view.members, view.selfId);
    if (view.battles !== before.battles) roamNet.setBattles(racing(view.battles));
  },
  (e) => {
    if (e.type === 'link') {
      // (testing: `?netsim=50,20,2` makes this client's network worse, as in the rooms)
      const worse = e.states && parseImpairment(new URLSearchParams(location.search).get('netsim'));
      if (worse && !roamNet.link.impaired) roamNet.link.impair(worse);
      roamNet.attach(e.states);
    }
    for (const f of [...listeners]) f(e);
  },
);

/**
 * Into the free mode. `as`: a guest's name (a member has theirs). Resolves with how it stands: `online`, `solo`, or
 * `off` when the server refused (`useRoam` `error`: no such world, it is full).
 */
export function enterRoam(seat: RoamSeat, as?: string): Promise<RoamStatus> {
  back = null;
  name = as?.trim() || loadPlayer()?.name || GUEST;
  return roam.enter(seat);
}

export function leaveRoam() {
  back = null;
  roam.leave();
}

/** the server's time (ms since 1970): the city's traffic lights go by it, the same for everybody */
export const roamServerNow = () => roam.clock.serverNow();

// ---- a battle on one of the game's courses (`onRoam` `{ type: 'room' }`): it is fought in a room of the online battles

/** the seat to come back to after it */
let back: RoamSeat | null = null;

/** Out of the city and into the room; false: the room could not be entered (`useOnline` `error`), the city is left all the same. */
export async function goToCourseBattle(code: string): Promise<boolean> {
  const seat = roam.seatNow;
  roam.leave();
  back = seat;
  useOnline.getState().set({ player: loadPlayer(), error: null, ...(seat ? { carId: seat.car_id, carColor: seat.color } : {}) });
  await joinRoom(code);
  return useOnline.getState().room?.code === code;
}

/**
 * Back to the streets after a battle on a course: to the same world if it has a free seat, else to another. `accepts`:
 * whether requests are welcome (the seat one left took none, if the battle began while one was in the garage).
 */
export function backToCity(accepts: boolean): Promise<RoamStatus> {
  const seat = back;
  back = null;
  return seat ? roam.enter({ ...seat, accepts }, false) : Promise.resolve(roam.view.status);
}

/** there is a city to go back to (the rooms' results show a way there) */
export const cameFromCity = () => back !== null;
/** the seat one left for it: what was driven there, under which sky */
export const seatToReturnTo = () => back;

// ---- the page comes and goes

let hidden: RoamSeat | null = null;
// closing it frees the seat at once; else the others would see it for another minute and a half
window.addEventListener('pagehide', () => {
  hidden = roam.seatNow;
  if (hidden) roam.leave();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted && hidden) void roam.enter(hidden, false);
  hidden = null;
});
window.addEventListener('online', () => roam.retry());
// a page in the background gets its timers once a minute: what it missed, as soon as it is looked at again
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) roam.refresh();
});

// for probes, as `__app`, `__game` and `__online` are
(window as unknown as { __roam?: unknown }).__roam = { store: useRoam, session: roam, net: roamNet, on: onRoam, enter: enterRoam, leave: leaveRoam, serverNow: roamServerNow };
