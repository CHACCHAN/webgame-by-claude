import { describe, expect, it } from 'vitest';
import { pressedHere } from './heldKeys';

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
});
