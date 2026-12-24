/**
 * A request for a battle is seen on the vehicles as well, as drivers do it (パッシング): the asker flashes the headlights
 * three times, whoever says yes answers with two; a no flashes nothing. The rhythm, as numbers; what a vehicle's lamps
 * make of it is `CarVisual.flash`, whose lamps and when is `RoamDrive.flash`.
 */
export const FLASH = { on: 0.12, off: 0.12, ask: 3, yes: 2 };
/** a lamp comes up and dies down in about so long (s) */
const UP = 0.03, DOWN = 0.05;

/** s that so many flashes take, to the last of their light */
export const flashTime = (times: number) => times * FLASH.on + (times - 1) * FLASH.off + DOWN;

/** How far the main beam is on (0 … 1) `t` s after the first of so many flashes began; null: not begun, or over. */
export function flashLevel(t: number, times: number): number | null {
  if (!(times > 0 && t >= 0 && t < flashTime(times))) return null;
  const u = t % (FLASH.on + FLASH.off);
  return u < FLASH.on ? Math.min(1, u / UP) : Math.max(0, 1 - (u - FLASH.on) / DOWN);
}
