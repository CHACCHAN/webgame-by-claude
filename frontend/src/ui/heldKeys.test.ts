import { describe, expect, it } from 'vitest';
import { ownKeys, pressedHere } from './heldKeys';

describe('a key that stays down', () => {
  it('repeats for whoever saw it pressed, not for whoever came after', () => {
    const before = pressedHere();
    expect(before({ code: 'KeyW', repeat: false })).toBe(true);
    expect(before({ code: 'KeyW', repeat: true })).toBe(true);
    const after = pressedHere();
    expect(after({ code: 'KeyW', repeat: true })).toBe(false);
    // (let go and pressed anew it is meant for the one who is there now)
    expect(after({ code: 'KeyW', repeat: false })).toBe(true);
    expect(after({ code: 'KeyW', repeat: true })).toBe(true);
  });

  it('writes nothing into a field that opened under it', () => {
    const typed: string[] = [], field = ownKeys();
    const down = (code: string, repeat = false) => {
      let stopped = false;
      field({ code, repeat, preventDefault: () => (stopped = true) });
      if (!stopped) typed.push(code);
    };
    for (let i = 0; i < 20; i++) down('KeyW', true);
    expect(typed).toEqual([]);
    down('KeyA');
    down('KeyA', true);
    down('Enter');
    expect(typed).toEqual(['KeyA', 'KeyA', 'Enter']);
  });
});
