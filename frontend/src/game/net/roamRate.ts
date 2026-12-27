/**
 * How often a vehicle's state is sent in the free mode. In a race everybody sends 30 times a second to four others;
 * in a city with 24 players on one channel every message goes out 23 times, whoever needs it (the relay passes a client
 * event to the whole channel), so 30 a second from everyone would be 16 500 relayed messages a second. So a vehicle
 * sends as often as the closest of the others needs it, and a crowd shares what the channel can carry.
 *
 * Pure functions (`roamRate.test.ts`); `RoamNet` feeds them with where everybody is.
 */

/** metres to the closest of the others … */
export const RANGE = { near: 60, mid: 200, far: 600 } as const;
/** … and the states a second somebody at that distance needs. Whoever stands still says so four times a second (on a battle's grid in full: the engine is heard there). */
export const RATE = { near: 30, mid: 12, far: 4, idle: 1, parked: 4 } as const;
/**
 * messages relayed in a world per second, all players together, that the rates are shared out for: 4000 is what the
 * socket server is to carry for one world, and hits and the games' different views of the crowd come on top of it
 */
export const RELAY_BUDGET = 3600;
/** two who drive at each other are counted as this many seconds closer than they are (the rate is up before they meet) */
const LEAD = 1;
/** slower than this (m/s) is standing */
const STILL = 0.3;

/** One player's vehicle on the map: place and velocity (m, m/s), and the battle they are under way in (0: none). */
export interface Placed {
  x: number;
  z: number;
  vx: number;
  vz: number;
  battle: number;
}

/** States a second a vehicle is wanted for when the closest of the others is `nearest` metres away. */
export function rateAt(nearest: number) {
  return nearest <= RANGE.near ? RATE.near : nearest <= RANGE.mid ? RATE.mid : nearest <= RANGE.far ? RATE.far : RATE.idle;
}

/** What each of the players is wanted for (states a second): by the closest of the others, in full by whom they race. */
export function wantedRates(all: readonly Placed[]): number[] {
  const nearest = all.map(() => Infinity), rivals = all.map(() => false);
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.sqrt(dx * dx + dz * dz);
      const closing = d > 0 ? -((b.vx - a.vx) * dx + (b.vz - a.vz) * dz) / d : 0;
      const near = d - Math.max(0, closing) * LEAD;
      nearest[i] = Math.min(nearest[i], near);
      nearest[j] = Math.min(nearest[j], near);
      if (a.battle && a.battle === b.battle) rivals[i] = rivals[j] = true;
    }
  }
  return all.map((a, i) => {
    if (rivals[i]) return RATE.near;
    const want = rateAt(nearest[i]);
    return a.vx * a.vx + a.vz * a.vz < STILL * STILL ? Math.min(want, RATE.parked) : want;
  });
}

/**
 * The most anybody may send per second so that the world stays within the budget: those who want less keep what they
 * want, the others share the rest evenly. Every game works this out for itself from what it knows of the others, so
 * nobody has to tell anybody.
 */
export function fairRate(wants: readonly number[], budget = RELAY_BUDGET) {
  const others = wants.length - 1;
  if (others < 1) return Infinity;
  let left = budget / others;
  const sorted = [...wants].sort((a, b) => a - b);
  for (let k = 0; k < sorted.length; k++) {
    const share = left / (sorted.length - k);
    if (sorted[k] > share) return share;
    left -= sorted[k];
  }
  return Infinity;
}

/** a frame that comes this much early (ms) counts as on time: at 60 frames a second 30 states are every second one */
const EARLY = 2;

/**
 * When a state goes out, and what it says about the next one: every packet names the longest the next may be away
 * (`NetState.gap`), and none comes later than the one before it has said. So a rate that falls is announced by a
 * packet sent at the old one, and a receiver never carries a car on for less time than it has to.
 */
export class Pacer {
  private last = -Infinity;
  private promised = Infinity;

  /**
   * The gap to announce (ms) if a state is due at `now` (ms) at `rate` a second, else 0. `urgent`: something has just
   * happened to the vehicle (a hit) that nobody can foresee: at once, but never faster than the quickest rate.
   */
  due(now: number, rate: number, urgent = false) {
    const gap = 1000 / Math.max(0.1, rate);
    const wait = urgent ? 1000 / RATE.near : Math.min(gap, this.promised);
    const since = now - this.last;
    if (since < wait - EARLY) return 0;
    // (kept to the beat, so that the frames' own rhythm does not slow it down; not after a pause or a hit)
    this.last = !urgent && since < 1.5 * wait ? this.last + wait : now;
    this.promised = gap;
    return gap;
  }

  reset() {
    this.last = -Infinity;
    this.promised = Infinity;
  }
}
