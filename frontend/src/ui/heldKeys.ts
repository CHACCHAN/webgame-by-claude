/**
 * A key that stays down repeats its keydown. Whoever begins to listen (a screen, a text field) takes only the repeats
 * of a key that was pressed there: one held from before has opened the screen, or was driving the car over the line.
 * DOM-free (heldKeys.test.ts). The answer: whether this keydown is meant for the one who asks.
 */
export function pressedHere() {
  let last = '';
  return (e: { code: string; repeat: boolean }) => (e.repeat ? e.code === last : ((last = e.code), true));
}

/** `onKeyDown` of a text field that takes the focus by itself: a key held from before writes nothing and sends no form. */
export function ownKeys() {
  const here = pressedHere();
  return (e: { code: string; repeat: boolean; preventDefault: () => void }) => void (here(e) || e.preventDefault());
}
