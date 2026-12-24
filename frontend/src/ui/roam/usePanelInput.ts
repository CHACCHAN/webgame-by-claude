import { useEffect, useRef } from 'react';
import { padInHand } from '../../game/input/pads';
import { noteInput } from '../inputDevice';

export type PanelAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | `digit${number}`;

const KEYS: Record<string, PanelAction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'confirm', NumpadEnter: 'confirm', Escape: 'back', Backspace: 'back' };
const PAD: [button: number, action: PanelAction][] = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'], [0, 'confirm'], [1, 'back']];
/** a held direction repeats: first after, then every (ms) */
const FIRST = 380, NEXT = 130;

/**
 * For the small panels one works while driving (`InputManager.panel`): only what the driving leaves free: arrows,
 * Enter, Esc, digits; the pad's cross, A and B. W A S D, Space, the stick and the triggers go on driving, which is why
 * this is not `useMenuInput`. The menu of an online race, which does not stop, is worked in the same way.
 */
export function usePanelInput(handler: (a: PanelAction) => void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
      const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code), a = digit ? (`digit${Number(digit[1])}` as const) : KEYS[e.code];
      if (!a || (e.repeat && (a === 'confirm' || a === 'back' || digit))) return;
      e.preventDefault();
      noteInput('key');
      ref.current(a);
    };
    // (what is held as the panel opens has opened it)
    let raf = 0, was: boolean[] | null = null, since = 0;
    const poll = () => {
      raf = requestAnimationFrame(poll);
      const pad = padInHand();
      if (!pad) return;
      const now = performance.now(), on = PAD.map(([b]) => !!pad.buttons[b]?.pressed);
      if (was) on.forEach((held, k) => {
        if (!held || (was![k] && (k > 3 || now < since))) return;
        since = now + (was![k] ? NEXT : FIRST);
        noteInput('pad');
        ref.current(PAD[k][1]);
      });
      was = on;
    };
    raf = requestAnimationFrame(poll);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled]);
}
