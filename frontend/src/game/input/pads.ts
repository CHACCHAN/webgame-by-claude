let using = -1;
/** the buttons of each connected pad as they were last seen, by its place in the browser's list */
const seen = new Map<number, boolean[]>();

/**
 * The gamepad in the player's hands, as the browser has it now: menus, panels and the vehicle all listen to this one.
 * Of several connected ones it is the one on which a button was pressed last (until then the first): a second pad
 * taken up drives, and a wheel or a receiver that only lies there and is listed before it does not keep it out.
 */
export function padInHand(): Gamepad | null {
  const all = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  const pads = Array.from(all ?? []).filter((p): p is Gamepad => !!p && p.connected);
  if (pads.length > 1) {
    for (const p of pads) {
      const was = seen.get(p.index), now = p.buttons.map((b) => b.pressed);
      if (was && now.some((b, i) => b && !was[i])) using = p.index;
      seen.set(p.index, now);
    }
  }
  return pads.find((p) => p.index === using) ?? pads[0] ?? null;
}
