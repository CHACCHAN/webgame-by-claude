import { describe, expect, it } from 'vitest';
import { emptyInput } from '../vehicle/VehicleSim';
import { InputManager, noTouch } from './Input';

/** The window as the input manager uses it: what listens to the keys. */
function hands() {
  const on = new Map<string, (e: unknown) => void>();
  const input = new InputManager({ addEventListener: (type: string, fn: (e: unknown) => void) => on.set(type, fn), removeEventListener: () => {} } as unknown as Window);
  const out = emptyInput();
  return {
    input, out,
    key: (code: string, down = true) => on.get(down ? 'keydown' : 'keyup')!({ code, key: code, preventDefault: () => {} }),
    run: (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) input.poll(1 / 60, out);
      return out;
    },
  };
}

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
