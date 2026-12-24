/**
 * A key that stays down repeats its keydown. Whoever begins to listen (a screen, a text field) takes only the repeats
 * of a key that was pressed there: one held from before has opened the screen, or was driving the car over the line.
 * DOM-free (heldKeys.test.ts). The answer: whether this keydown is meant for the one who asks.
 */
export function pressedHere() {
  let last = '';
  return (e: { code: string; repeat: boolean }) => (e.repeat ? e.code === last : ((last = e.code), true));
}
