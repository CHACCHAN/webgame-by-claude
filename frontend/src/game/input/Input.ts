import { clamp } from '../util/math';
import type { VehicleInput } from '../vehicle/VehicleSim';
import { padInHand } from './pads';

/**
 * What the player's hands ask of a tank's gun in one frame (`pollGun`): the sight moved by `dx` to the right and
 * `dy` down (rad at the naked eye: the game divides by the sight's magnification), the gunner's sight, the trigger,
 * the turret back to the front, a step of magnification (+1 higher, −1 lower).
 */
export interface GunHands {
  dx: number;
  dy: number;
  scope: boolean;
  fire: boolean;
  recentre: boolean;
  zoom: number;
}

export const emptyHands = (): GunHands => ({ dx: 0, dy: 0, scope: false, fire: false, recentre: false, zoom: 0 });

/** What the fingers ask on a touch screen (`InputManager.touch`). */
export interface TouchHands {
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  way: -1 | 0 | 1;
  active: boolean;
}
export const noTouch = (): TouchHands => ({ steer: 0, throttle: 0, brake: 0, handbrake: false, way: 0, active: false });

/** a value on its way to another, no faster than `up` and `down` a frame; it arrives exactly */
const towards = (v: number, to: number, up: number, down: number) => (to > v ? Math.min(to, v + up) : Math.max(to, v - down));

/** radians of sight per count of mouse movement, per pixel of a finger's drag, and per second of a pad's stick held over */
const MOUSE_AIM = 0.0022;
const TOUCH_AIM = 0.005;
const PAD_AIM = 1.7;
/** the pad's face buttons and its cross, which work a small panel */
const PANEL_PAD = new Set([0, 1, 2, 3, 12, 13, 14, 15]);

/**
 * Keyboard + gamepad + touch input with analogue-like smoothing for keys (and touch buttons) so that
 * steering on a keyboard or a phone is progressive instead of on/off.
 *
 * A tank's gun (`gunMode`, set by the game while the player drives one): the mouse while the pointer is locked to
 * the page (movement = the sight, left button = fire, right button held = the gunner's sight, middle = turret to
 * the front, wheel = magnification); a pad's right stick, RT = fire, LT = sight, L3 = front, d-pad left / right =
 * magnification, and the pad then drives with the left stick alone (up = throttle, down = brake) or A / X, since
 * the triggers are the gun's; the touch overlay through `touchGun`.
 */
export class InputManager {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private steerKey = 0;
  private throttleKey = 0;
  private brakeKey = 0;
  gamepadConnected = false;
  lastDevice: 'keyboard' | 'gamepad' = 'keyboard';
  private prevPadButtons: boolean[] = [];
  private padPressed = new Set<number>();
  /** set by the touch overlay (ui/hud/TouchControls.tsx): the steering held like a key; the pedals as far down as the
   * finger presses them (0…1); `way`: a train's reverser (`VehicleInput.way`; 0 = none) */
  touch: TouchHands = noTouch();
  /** the player drives a tank: the pad's triggers and right stick are the gun's */
  gunMode = false;
  /**
   * a small panel stands beside the road (the free mode's): the arrow keys and the pad's cross and face buttons are
   * its; W A S D, Space, the stick, the triggers and RB drive on
   */
  get panel() {
    return this.panelUp;
  }
  set panel(up: boolean) {
    if (this.panelUp && !up) this.handedBack = true;
    this.panelUp = up;
  }
  private panelUp = false;
  /** A menu or a panel has had the hands since the last poll. What went down for it is its own until it is let go of:
   * B closes a menu and is the handbrake, the space bar takes a line of it and is the handbrake too. */
  private handedBack = false;
  private lent = new Set<number>();
  private spaceWas = false;
  /** set by the touch overlay: a finger's drag since the last frame (px), the two buttons */
  touchGun = { dx: 0, dy: 0, scope: false, fire: false, shot: false };
  /** (`shot`, here and above: the trigger was pulled since the last frame, however briefly: a tap or a click
   * shorter than a frame fires too) */
  private mouse = { dx: 0, dy: 0, fire: false, shot: false, scope: false, recentre: false, wheel: 0 };

  constructor(private target: Window = window) {
    target.addEventListener('keydown', this.onDown);
    // (before the page: a text field keeps its keys to itself, also the end of a press that began before it was there)
    target.addEventListener('keyup', this.onUp, true);
    target.addEventListener('blur', this.onBlur);
    target.addEventListener('mousemove', this.onMouseMove);
    target.addEventListener('mousedown', this.onMouseDown);
    target.addEventListener('mouseup', this.onMouseUp);
    target.addEventListener('wheel', this.onWheel, { passive: true });
  }

  dispose() {
    this.target.removeEventListener('keydown', this.onDown);
    this.target.removeEventListener('keyup', this.onUp, true);
    this.target.removeEventListener('blur', this.onBlur);
    this.target.removeEventListener('mousemove', this.onMouseMove);
    this.target.removeEventListener('mousedown', this.onMouseDown);
    this.target.removeEventListener('mouseup', this.onMouseUp);
    this.target.removeEventListener('wheel', this.onWheel);
  }

  /** the mouse is the gun's only while the pointer is locked to the page (the HUD asks for it: ui/hud/GunSight.tsx) */
  private get locked() {
    return this.gunMode && typeof document !== 'undefined' && !!document.pointerLockElement;
  }
  private onMouseMove = (e: MouseEvent) => {
    if (!this.locked) return;
    this.mouse.dx += e.movementX;
    this.mouse.dy += e.movementY;
  };
  private onMouseDown = (e: MouseEvent) => {
    if (!this.locked) return;
    if (e.button === 0) this.mouse.fire = this.mouse.shot = true;
    else if (e.button === 2) this.mouse.scope = true;
    else if (e.button === 1) this.mouse.recentre = true;
  };
  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouse.fire = false;
    else if (e.button === 2) this.mouse.scope = false;
  };
  private onWheel = (e: WheelEvent) => {
    if (this.locked && e.deltaY) this.mouse.wheel += e.deltaY < 0 ? 1 : -1;
  };

  /** Call once per frame while the player drives a tank: what its hands ask of the gun. */
  pollGun(dt: number, out: GunHands) {
    const m = this.mouse;
    if (!this.locked) m.fire = m.shot = m.scope = false;
    out.dx = m.dx * MOUSE_AIM;
    out.dy = m.dy * MOUSE_AIM;
    out.scope = m.scope;
    out.fire = m.fire || m.shot;
    out.recentre = m.recentre;
    out.zoom = Math.sign(m.wheel);
    m.dx = m.dy = m.wheel = 0;
    m.recentre = m.shot = false;
    const t = this.touchGun;
    out.dx += t.dx * TOUCH_AIM;
    out.dy += t.dy * TOUCH_AIM;
    t.dx = t.dy = 0;
    out.scope ||= t.scope;
    out.fire ||= t.fire || t.shot;
    t.shot = false;
    const pad = padInHand();
    if (pad && this.lastDevice === 'gamepad') {
      const stick = (v: number) => (Math.abs(v) < 0.15 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.15) / 0.85) ** 1.6);
      out.dx += stick(pad.axes[2] ?? 0) * PAD_AIM * dt;
      out.dy += stick(pad.axes[3] ?? 0) * PAD_AIM * dt;
      out.scope ||= (pad.buttons[6]?.value ?? 0) > 0.3;
      out.fire ||= (pad.buttons[7]?.value ?? 0) > 0.5;
      out.recentre ||= this.consumePad(10);
      if (this.consumePad(15)) out.zoom = 1;
      if (this.consumePad(14)) out.zoom = -1;
    }
    return out;
  }

  private onDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    this.keys.add(e.code);
    this.pressed.add(e.code);
    this.lastDevice = 'keyboard';
  };
  private onUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'Space') this.spaceWas = false;
  };
  private onBlur = () => {
    this.keys.clear();
    this.spaceWas = false;
  };

  isDown(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  /** true once per key press (consumed) */
  consume(...codes: string[]) {
    let hit = false;
    for (const c of codes) {
      if (this.pressed.has(c)) {
        this.pressed.delete(c);
        hit = true;
      }
    }
    return hit;
  }

  /** A press from the touch overlay (shift, camera): handled like that key's press. */
  press(code: string) {
    this.pressed.add(code);
  }

  consumePad(button: number) {
    if (this.padPressed.has(button)) {
      this.padPressed.delete(button);
      return true;
    }
    return false;
  }

  /** Call once per frame. */
  poll(dt: number, out: VehicleInput) {
    const t = this.touch.active ? this.touch : null, { handedBack } = this;
    this.handedBack = false;
    if (handedBack && !this.spaceWas) this.keys.delete('Space');
    this.spaceWas = this.isDown('Space');
    const arrow = (code: string) => !this.panel && this.isDown(code);
    const left = arrow('ArrowLeft') || this.isDown('KeyA') || (t ? t.steer < -0.5 : false);
    const right = arrow('ArrowRight') || this.isDown('KeyD') || (t ? t.steer > 0.5 : false);
    // (a key pressed on a device that has both comes before the finger's lever)
    const up = arrow('ArrowUp') || this.isDown('KeyW'), down = arrow('ArrowDown') || this.isDown('KeyS'), keyed = up || down;
    const gas = up ? 1 : t && !keyed ? clamp(t.throttle, 0, 1) : 0;
    const stop = down ? 1 : t && !keyed ? clamp(t.brake, 0, 1) : 0;
    const target = (right ? 1 : 0) - (left ? 1 : 0);
    // keys ramp the steering; releasing returns faster
    const rate = target === 0 ? 7 : Math.sign(target) !== Math.sign(this.steerKey) ? 10 : 4.6;
    this.steerKey = clamp(this.steerKey + clamp(target - this.steerKey, -rate * dt, rate * dt), -1, 1);
    this.throttleKey = towards(this.throttleKey, gas, 8 * dt, 12 * dt);
    this.brakeKey = towards(this.brakeKey, stop, 10 * dt, 14 * dt);

    // (a finger on the glass takes over from a pad that lies there)
    if (t && (t.steer || t.throttle || t.brake || t.handbrake)) this.lastDevice = 'keyboard';
    out.steer = this.steerKey;
    out.throttle = this.throttleKey;
    out.brake = this.brakeKey;
    out.handbrake = this.isDown('Space') || !!t?.handbrake;
    out.way = keyed ? 0 : (t?.way ?? 0);
    // (a gear change asked for stands until a physics step has taken it: `Game.step`. Never a Ctrl key: with W held down
    // for the throttle it is the browser's "close this tab", which no page can take from it)
    out.shiftUp = this.consume('KeyE', 'ShiftRight') || !!out.shiftUp;
    out.shiftDown = this.consume('KeyQ') || !!out.shiftDown;

    // gamepad (standard mapping)
    const pad = padInHand();
    this.gamepadConnected = !!pad;
    if (pad) {
      const buttons = pad.buttons.map((b) => b.pressed);
      buttons.forEach((b, i) => {
        if (!b) this.lent.delete(i);
        else if (!this.prevPadButtons[i]) (handedBack || (this.panel && PANEL_PAD.has(i)) ? this.lent : this.padPressed).add(i);
      });
      this.prevPadButtons = buttons;
      const sx = pad.axes[0] ?? 0;
      const dead = 0.12;
      const steer = Math.abs(sx) < dead ? 0 : Math.sign(sx) * ((Math.abs(sx) - dead) / (1 - dead)) ** 1.4;
      const rt = pad.buttons[7]?.value ?? 0, lt = pad.buttons[6]?.value ?? 0;
      // (a tank is driven with the left stick up and down, and aimed with the right one)
      const sticks = this.gunMode && [1, 2, 3].some((k) => Math.abs(pad.axes[k] ?? 0) > 0.15);
      const usingPad = Math.abs(steer) > 0.02 || rt > 0.05 || lt > 0.05 || sticks || buttons.some(Boolean);
      if (usingPad) this.lastDevice = 'gamepad';
      if (this.lastDevice === 'gamepad') {
        out.steer = steer;
        // (a tank: the triggers are the gun's; the left stick drives, up for the throttle and down for the brake)
        const sy = this.gunMode ? (pad.axes[1] ?? 0) : 0;
        const push = (v: number) => (v < dead ? 0 : (v - dead) / (1 - dead));
        const on = (n: number) => !!pad.buttons[n]?.pressed && !this.lent.has(n), face = (n: number) => !this.panel && on(n);
        out.throttle = Math.max(this.gunMode ? push(-sy) : rt, face(0) ? 1 : 0);
        out.brake = Math.max(this.gunMode ? push(sy) : lt, face(2) ? 1 : 0);
        out.handbrake = face(1) || on(5);
        out.way = 0;
        out.shiftUp = out.shiftUp || this.consumePad(3);
        out.shiftDown = out.shiftDown || this.consumePad(4);
      }
    }
    return out;
  }

  /** Menu-style edge triggers shared by keyboard & pad. */
  menuPressed(action: 'pause' | 'reset' | 'camera' | 'confirm' | 'horn') {
    switch (action) {
      case 'pause':
        return this.consume('Escape', 'KeyP') || this.consumePad(9);
      case 'reset':
        return this.consume('KeyR') || this.consumePad(8);
      case 'camera':
        return this.consume('KeyC') || this.consumePad(12);
      case 'confirm':
        return this.consume('Enter') || this.consumePad(0);
      case 'horn':
        return this.consume('KeyH') || this.consumePad(11);
    }
  }

  /** The hands come back to the vehicle: from a menu, a panel, the grid before. */
  clearPressed() {
    this.pressed.clear();
    this.padPressed.clear();
    this.handedBack = true;
  }
}
