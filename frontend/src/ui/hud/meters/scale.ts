/**
 * What the instruments compute: value ↔ needle angle, the marks of a dial, a lever's notches. No DOM, no React: the
 * unit tests (scale.test.ts) check these against the figures measured on the real instruments (docs/METERS.md).
 * Angles are degrees clockwise from 12 o'clock, as a dial is read.
 */

/** A dial's scale: [value, angle] pairs in rising order, straight between them (two pairs: an even scale). */
export type Scale = readonly (readonly [number, number])[];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export const first = (s: Scale) => s[0];
export const last = (s: Scale) => s[s.length - 1];

/**
 * Where the needle stands for a value. Past an end it runs on for at most `over` degrees and stays at its stop: a
 * Japanese car's speedometer ends at 180 km/h and the needle lies against the pin beyond it.
 */
export function angleOf(s: Scale, value: number, over = 0): number {
  let i = 1;
  while (i < s.length - 1 && value > s[i][0]) i++;
  const [v0, a0] = s[i - 1], [v1, a1] = s[i];
  const a = a0 + ((value - v0) / (v1 - v0)) * (a1 - a0);
  const lo = first(s)[1], hi = last(s)[1];
  return hi > lo ? clamp(a, lo - over, hi + over) : clamp(a, hi - over, lo + over);
}

/** The value an angle stands for (the inverse of `angleOf` within the scale). */
export function valueAt(s: Scale, deg: number): number {
  const up = last(s)[1] > first(s)[1] ? 1 : -1;
  let i = 1;
  while (i < s.length - 1 && deg * up > s[i][1] * up) i++;
  const [v0, a0] = s[i - 1], [v1, a1] = s[i];
  return clamp(v0 + ((deg - a0) / (a1 - a0)) * (v1 - v0), first(s)[0], last(s)[0]);
}

/** Every `step` of a scale between two values (its whole length by default), with the angle of each. */
export function marks(s: Scale, step: number, from = first(s)[0], to = last(s)[0]): { v: number; deg: number }[] {
  const out: { v: number; deg: number }[] = [];
  // (counted, not added up: 0.1 added thirty times is not 3)
  for (let k = Math.ceil(from / step - 1e-6); k * step <= to + 1e-6 * step; k++) {
    const v = Math.round(k * step * 1e6) / 1e6 + 0; // (+ 0: a nought without a sign)
    out.push({ v, deg: angleOf(s, v) });
  }
  return out;
}

const n = (v: number) => String(Math.round(v * 100) / 100);

/** A point on a circle, as a dial's angle. */
export const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
};

/** An arc between two angles (any sweep up to a full turn), as an SVG path. */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0, sweep = a1 > a0 ? 1 : 0;
  return `M${n(x0)},${n(y0)} A${n(r)},${n(r)} 0 ${large} ${sweep} ${n(x1)},${n(y1)}`;
}

/** A band between two radii (a red zone), as a closed SVG path. */
export function band(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r0, a0), [x1, y1] = polar(cx, cy, r1, a0), [x2, y2] = polar(cx, cy, r1, a1), [x3, y3] = polar(cx, cy, r0, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0, out = a1 > a0 ? 1 : 0, back = 1 - out;
  return `M${n(x0)},${n(y0)} L${n(x1)},${n(y1)} A${n(r1)},${n(r1)} 0 ${large} ${out} ${n(x2)},${n(y2)} L${n(x3)},${n(y3)} A${n(r0)},${n(r0)} 0 ${large} ${back} ${n(x0)},${n(y0)} Z`;
}

/** Tick marks from radius r0 to r1 at the given angles, as one path. */
export const spokes = (cx: number, cy: number, r0: number, r1: number, degs: readonly number[]): string =>
  degs
    .map((d) => {
      const [x0, y0] = polar(cx, cy, r0, d), [x1, y1] = polar(cx, cy, r1, d);
      return `M${n(x0)},${n(y0)}L${n(x1)},${n(y1)}`;
    })
    .join('');

/**
 * Intake pressure (kg/cm², gauge) as the driver's boost gauge shows it: what the simulation has is the throttle and
 * the turbo's build-up (0…1); a closed throttle pulls a vacuum, the turbo adds its full pressure `max`.
 */
export const intake = (throttle: number, boost: number, max: number, vacuum = -0.62): number =>
  boost > 0.02 ? Math.max(vacuum * (1 - throttle), boost * max) : vacuum * (1 - throttle);

// ------------------------------------------------------------------------------------------------ a train's lever

/** The notches of a master controller: power and service brake steps, and whether it is one lever or two. */
export interface Notches {
  power: number;
  brake: number;
  /** the share of the emergency brake's rate that the last service step gives (the simulation's full brake is the
   * emergency rate) */
  service: number;
}

/**
 * The lever's place for what the train is being asked: + = power steps, 0 = off (N, 切), − = brake steps, and
 * −(brake + 1) = emergency. A brake takes the lever from the power side, as on the real one-handle.
 */
export function notchOf(throttle: number, brake: number, emergency: boolean, k: Notches): number {
  if (emergency || brake > k.service + (1 - k.service) * 0.5) return -(k.brake + 1);
  if (brake > 0.02) return -Math.min(k.brake, Math.max(1, Math.ceil((brake / k.service) * k.brake - 1e-6)));
  if (throttle > 0.02) return Math.min(k.power, Math.max(1, Math.ceil(throttle * k.power - 1e-6)));
  return 0;
}

/** The pedals a lever's place stands for (the touch lever: the middle of the step, so `notchOf` gives it back). */
export function askOf(notch: number, k: Notches): { throttle: number; brake: number } {
  if (notch > 0) return { throttle: Math.min(1, notch / k.power), brake: 0 };
  if (notch < -k.brake) return { throttle: 0, brake: 1 };
  if (notch < 0) return { throttle: 0, brake: (-notch / k.brake) * k.service };
  return { throttle: 0, brake: 0 };
}

/** How a notch is written on the plate: `EB`, `B8`…`B1`, `N`, `P1`…`P5`. */
export const notchName = (notch: number, k: Notches): string =>
  notch > 0 ? `P${notch}` : notch === 0 ? 'N' : notch < -k.brake ? 'EB' : `B${-notch}`;

// ------------------------------------------------------------------------------------------------ with the drive

/*
 * What goes on by itself while a vehicle is driven goes by the drive's clock (`drive.time`, s), never by the wall's: it
 * stands in the pause and on the grid, and a new drive, whose clock begins at nought, begins it anew.
 */

/** The last `n` values of a curve, one taken every quarter of a second: all of them when one has come in, else null. */
export function curve(n: number) {
  let at = -1, v: number[] = [];
  return (time: number, value: number): readonly number[] | null => {
    if (time < at) (at = -1), (v = []);
    if (time - at < 0.25) return null;
    at = time;
    v.push(value);
    if (v.length > n) v.shift();
    return v;
  };
}

/** The ground that has passed under a runner at `speed` (m/s), in the picture's units: slower than the real thing as it
 * gets faster, or the grain would stand still in the eye. */
export function ground() {
  let at = 0, run = 0;
  return (time: number, speed: number) => {
    if (speed >= 0.2) run += 74 * Math.sqrt(speed) * clamp(time - at, 0, 0.1);
    at = time;
    return run;
  };
}

// ------------------------------------------------------------------------------------------------ figures

/** Digits of a whole number, right-aligned in `width` places; null = a dark place (LCD, drum). */
export function places(value: number, width: number, lead = false): (number | null)[] {
  const v = Math.max(0, Math.min(10 ** width - 1, Math.round(value)));
  const out: (number | null)[] = [];
  for (let i = width - 1, p = 10 ** (width - 1); i >= 0; i--, p /= 10) {
    const d = Math.floor(v / p) % 10;
    out.push(!lead && v < p && i > 0 ? null : d);
  }
  return out;
}

/** The segments of a 7-segment figure (a top, b upper right, c lower right, d bottom, e lower left, f upper left, g middle). */
export const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
  '-': 'g', ' ': '', A: 'abcefg', b: 'cdefg', C: 'adef', d: 'bcdeg', E: 'adefg', F: 'aefg', n: 'ceg', r: 'eg', R: 'eg', N: 'ceg', P: 'abefg', o: 'cdeg', L: 'def', H: 'bcefg',
};

/**
 * A 7-segment figure as one path in a box of `w` × `h` (segments `t` thick with bevelled ends, `gap` between them):
 * setting a figure is one attribute.
 */
export function segments(ch: string, w: number, h: number, t: number, gap = t * 0.12): string {
  const m = h / 2, k = t / 2, g = gap;
  const H = (y: number) => `M${n(k + g)},${n(y)}L${n(k + g + k)},${n(y - k)}L${n(w - k - g - k)},${n(y - k)}L${n(w - k - g)},${n(y)}L${n(w - k - g - k)},${n(y + k)}L${n(k + g + k)},${n(y + k)}Z`;
  const V = (x: number, y0: number, y1: number) => `M${n(x)},${n(y0 + g)}L${n(x + k)},${n(y0 + g + k)}L${n(x + k)},${n(y1 - g - k)}L${n(x)},${n(y1 - g)}L${n(x - k)},${n(y1 - g - k)}L${n(x - k)},${n(y0 + g + k)}Z`;
  const seg: Record<string, string> = { a: H(k), g: H(m), d: H(h - k), f: V(k, k, m), b: V(w - k, k, m), e: V(k, m, h - k), c: V(w - k, m, h - k) };
  return [...(SEGMENTS[ch] ?? '')].map((s) => seg[s]).join('');
}
