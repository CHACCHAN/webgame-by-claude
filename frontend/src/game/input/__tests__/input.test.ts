import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../Input';
import type { VehicleInput } from '../../vehicle/VehicleSim';

/** a window that only hands on what the keys do */
class Keys {
  private on: Record<string, ((e: unknown) => void)[]> = {};
  addEventListener(type: string, f: (e: unknown) => void) { (this.on[type] ??= []).push(f); }
  removeEventListener() {}
  key(type: 'keydown' | 'keyup', code: string) { for (const f of this.on[type] ?? []) f({ code, key: code, repeat: false, preventDefault() {} }); }
}
const still = (): VehicleInput => ({ steer: 0, throttle: 0, brake: 0, handbrake: false, shiftUp: false, shiftDown: false }) as VehicleInput;
const pad = (pressed: number[], axes = [0, 0, 0, 0]) => ({ connected: true, axes, buttons: Array.from({ length: 17 }, (_, k) => ({ pressed: pressed.includes(k), value: pressed.includes(k) ? 1 : 0 })) });

describe('driving on while a small panel is open', () => {
  afterEach(() => vi.unstubAllGlobals());

  const held = (codes: string[], panel: boolean) => {
    const w = new Keys(), input = new InputManager(w as unknown as Window), out = still();
    input.panel = panel;
    for (const c of codes) w.key('keydown', c);
    for (let k = 0; k < 30; k++) input.poll(1 / 30, out);
    return out;
  };

  it('leaves the arrows to the panel, and W A S D to the vehicle', () => {
    expect(held(['ArrowUp', 'ArrowLeft'], false)).toMatchObject({ throttle: 1, steer: -1 });
    expect(held(['ArrowUp', 'ArrowLeft'], true)).toMatchObject({ throttle: 0, steer: 0 });
    expect(held(['KeyW', 'KeyA', 'Space'], true)).toMatchObject({ throttle: 1, steer: -1, handbrake: true });
  });

  it('leaves the pad\'s cross and face buttons to the panel, and stick, triggers and RB to the vehicle', () => {
    let now = pad([]);
    vi.stubGlobal('navigator', { getGamepads: () => [now] });
    const input = new InputManager(new Keys() as unknown as Window), out = still();
    input.panel = true;
    now = pad([0, 1, 2, 3, 12, 7, 5], [0.8, 0, 0, 0]);
    input.poll(1 / 60, out);
    expect(out).toMatchObject({ throttle: 1, brake: 0, handbrake: true, shiftUp: false });
    expect(out.steer).toBeGreaterThan(0.5);
    expect(input.menuPressed('camera')).toBe(false);
    // … and they do not wait until it has closed: the cross up is the camera's
    now = pad([]);
    input.poll(1 / 60, out);
    input.panel = false;
    input.poll(1 / 60, out);
    expect(input.menuPressed('camera')).toBe(false);
    expect(out.shiftUp).toBe(false);
    now = pad([0, 1]);
    input.poll(1 / 60, out);
    expect(out).toMatchObject({ throttle: 1, handbrake: true });
  });
});

describe('the press that closes a menu', () => {
  afterEach(() => vi.unstubAllGlobals());
  const start = () => {
    const w = new Keys(), hand = { now: pad([]) }, out = still();
    vi.stubGlobal('navigator', { getGamepads: () => [hand.now] });
    const input = new InputManager(w as unknown as Window);
    const frame = (...pressed: number[]) => ((hand.now = pad(pressed)), input.poll(1 / 60, out), out);
    frame();
    return { w, input, frame };
  };

  it('is not the handbrake while B is still down, nor a gear or the camera', () => {
    const { input, frame } = start();
    // (nobody asks for the vehicle's hands while the menu is up)
    input.clearPressed();
    expect(frame(1, 3, 5, 12)).toMatchObject({ handbrake: false, shiftUp: false });
    expect(frame(1, 5).handbrake).toBe(false);
    expect(input.menuPressed('camera')).toBe(false);
    frame();
    expect(frame(1).handbrake).toBe(true);
  });

  it('is a small panel’s as well, whichever of the two hears of it first', () => {
    for (const seen of [true, false]) {
      const { input, frame } = start();
      input.panel = true;
      frame();
      if (seen) frame(1);
      input.panel = false;
      expect(frame(1).handbrake).toBe(false);
      expect(frame(1).handbrake).toBe(false);
      frame();
      expect(frame(1).handbrake).toBe(true);
    }
  });

  it('leaves what the vehicle held before the menu where it was', () => {
    const pads = start();
    pads.frame(0, 5);
    pads.input.clearPressed();
    expect(pads.frame(0, 5)).toMatchObject({ throttle: 1, handbrake: true });
    const { w, input, frame } = start();
    w.key('keydown', 'Space');
    frame();
    input.clearPressed();
    expect(frame().handbrake).toBe(true);
    w.key('keyup', 'Space');
    expect(frame().handbrake).toBe(false);
  });

  it('with the space bar is not the handbrake either', () => {
    const { w, input, frame } = start();
    w.key('keydown', 'Space');
    input.clearPressed();
    expect(frame().handbrake).toBe(false);
    expect(frame().handbrake).toBe(false);
    w.key('keyup', 'Space');
    w.key('keydown', 'Space');
    expect(frame().handbrake).toBe(true);
    // held into the menu, let go of there and pressed for a line of it
    w.key('keyup', 'Space');
    w.key('keydown', 'Space');
    input.clearPressed();
    expect(frame().handbrake).toBe(false);
  });
});

describe('the keys of the gears', () => {
  it('are E and Q, and never a Ctrl key: with W held for the throttle the browser closes the tab', () => {
    const w = new Keys(), input = new InputManager(w as unknown as Window);
    const after = (code: string) => {
      const out = still();
      w.key('keydown', code);
      input.poll(1 / 60, out);
      w.key('keyup', code);
      return [out.shiftUp, out.shiftDown];
    };
    expect(after('KeyE')).toEqual([true, false]);
    expect(after('KeyQ')).toEqual([false, true]);
    expect(after('ControlRight')).toEqual([false, false]);
    expect(after('ControlLeft')).toEqual([false, false]);
  });
});
