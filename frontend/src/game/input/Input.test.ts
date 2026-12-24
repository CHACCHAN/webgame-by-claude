import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyInput } from '../vehicle/VehicleSim';
import { emptyHands, InputManager, noTouch } from './Input';

/** The window as the input manager uses it: what listens to the keys, and which of it before anything on the page. */
function hands() {
  const on = new Map<string, { fn: (e: unknown) => void; first: boolean }>();
  const input = new InputManager({ addEventListener: (type: string, fn: (e: unknown) => void, first: unknown) => on.set(type, { fn, first: first === true }), removeEventListener: () => {} } as unknown as Window);
  const out = emptyInput();
  return {
    input, out,
    /** (`kept`: in a text field that keeps its keys to itself; only who listens first hears of them) */
    key: (code: string, down = true, kept = false) => {
      const { fn, first } = on.get(down ? 'keydown' : 'keyup')!;
      if (first || !kept) fn({ code, key: code, preventDefault: () => {} });
    },
    run: (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) input.poll(1 / 60, out);
      return out;
    },
  };
}

describe('keys', () => {
  it('one let go of in a text field that has just appeared is let go of', () => {
    const { run, key } = hands();
    // (フリーモード chosen with the space bar: the next screen asks for a name)
    key('Space');
    expect(run(0.1).handbrake).toBe(true);
    key('Space', false, true);
    expect(run(0.1).handbrake).toBe(false);
    // what is typed there drives nothing
    key('KeyW', true, true);
    expect(run(0.5).throttle).toBe(0);
  });
});

describe('the touch screen’s pedals and levers', () => {
  it('reach what the finger asks for, exactly, and let go completely', () => {
    const { input, run } = hands();
    input.touch = { ...noTouch(), active: true, throttle: 0.4 };
    expect(run(0.5).throttle).toBe(0.4);
    input.touch.throttle = 1;
    expect(run(0.5).throttle).toBe(1);
    input.touch.throttle = 0.25;
    expect(run(0.5).throttle).toBe(0.25);
    input.touch.throttle = 0;
    input.touch.brake = 0.84;
    const { throttle, brake } = run(0.5);
    expect([throttle, brake]).toEqual([0, 0.84]);
  });

  it('a pedal goes down no faster than a key takes it down', () => {
    const { input, run } = hands();
    input.touch = { ...noTouch(), active: true, throttle: 1 };
    expect(run(1 / 60).throttle).toBeCloseTo(8 / 60, 6);
  });

  it('a key comes before a lever left in its notch, and takes the reverser out of it', () => {
    const { input, run, key } = hands();
    input.touch = { ...noTouch(), active: true, throttle: 0.6, way: -1 };
    expect(run(0.5)).toMatchObject({ throttle: 0.6, brake: 0, way: -1 });
    key('ArrowDown');
    expect(run(0.5)).toMatchObject({ throttle: 0, brake: 1, way: 0 });
    key('ArrowDown', false);
    expect(run(0.5)).toMatchObject({ throttle: 0.6, brake: 0, way: -1 });
  });

  it('without fingers on it the touch screen asks for nothing', () => {
    const { input, run } = hands();
    input.touch = { ...noTouch(), throttle: 1, way: 1 };
    expect(run(0.5)).toMatchObject({ throttle: 0, brake: 0, way: 0 });
  });
});

describe('gamepads', () => {
  /** pads as the browser lists them: a hole where none is */
  let pads: (ReturnType<typeof pad> | null)[] = [];
  const pad = (index: number) => ({ index, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
  const push = (index: number, button: number, value = 1) => (pads[index]!.buttons[button] = { pressed: value > 0.1, value });
  beforeEach(() => {
    pads = [null, null, null, null];
    vi.stubGlobal('navigator', { getGamepads: () => pads });
  });
  afterEach(() => vi.unstubAllGlobals());
  const RT = 7;

  it('one that was put down leaves the driving to the fingers', () => {
    const { input, run } = hands();
    pads[0] = pad(0);
    input.touch = { ...noTouch(), active: true };
    push(0, RT);
    expect(run(0.5).throttle).toBe(1);
    push(0, RT, 0);
    expect(run(0.5).throttle).toBe(0);
    input.touch.throttle = 1;
    input.touch.steer = -1;
    expect(run(0.5)).toMatchObject({ throttle: 1, steer: -1 });
    // (and drives again as soon as it is taken up)
    input.touch = { ...noTouch(), active: true };
    push(0, RT, 0.5);
    expect(run(0.5).throttle).toBe(0.5);
  });

  it('drives a tank with its left stick alone, and aims with its right one alone', () => {
    const { input, run } = hands();
    pads[0] = pad(0);
    input.gunMode = true;
    pads[0].axes = [0, -1, 0, 0];
    expect(run(0.5).throttle).toBe(1);
    const other = hands();
    other.input.gunMode = true;
    pads[0].axes = [0, 0, 1, 0];
    other.run(0.5);
    expect(other.input.pollGun(1 / 60, emptyHands()).dx).toBeGreaterThan(0);
  });

  it('of several, the one in the player’s hands: the last one a button was pressed on', () => {
    const { input, run } = hands();
    [pads[0], pads[1]] = [pad(0), pad(1)];
    run(1 / 60);
    push(1, RT);
    expect(run(0.5).throttle).toBe(1);
    // (it stays that one while nothing is pressed, and when the other one's stick has slipped)
    push(1, RT, 0);
    pads[0]!.axes = [-1, 0, 0, 0];
    expect(run(0.5)).toMatchObject({ throttle: 0, steer: 0 });
    // a press that takes a pad up counts as one
    push(0, 8);
    run(1 / 60);
    expect(input.menuPressed('reset')).toBe(true);
    // pulled out: the other one, with what it holds
    pads[0] = null;
    push(1, RT);
    expect(run(0.5).throttle).toBe(1);
  });
});
