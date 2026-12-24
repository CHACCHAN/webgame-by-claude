import { useId, useRef, type ReactNode } from 'react';
import { c, Board, Face, Figure, Glow, Letter, Moving, Region, Segments, type Frame, type LetterProps } from '../kit';

/**
 * What a car's driver works with, drawn under the dials: the steering wheel, the pedals, the shift lever. All in the
 * units of the board they stand on.
 */

/** a colour every cluster shares (the interface's own black and white, for shadow and shine) */
export const g = (name: 'black' | 'white' | 'void', alpha = 1) => `rgb(var(--c-${name}) / ${alpha})`;

/** A gradient's stops from top to bottom: [offset, colour] pairs. `id` must be the cluster's own. */
export const Shade = ({ id, stops, flat, box }: { id: string; stops: [number, string][]; flat?: boolean; box?: [number, number, number, number] }) => (
  <linearGradient id={id} x1={box?.[0] ?? 0} y1={box?.[1] ?? 0} x2={box?.[2] ?? (flat ? 1 : 0)} y2={box?.[3] ?? (flat ? 0 : 1)} gradientUnits={box ? 'userSpaceOnUse' : undefined}>
    {stops.map(([o, color], i) => <stop key={i} offset={o} style={{ stopColor: color }} />)}
  </linearGradient>
);

/** The same from a middle outwards (fractions of the shape's box, or `box`: cx, cy, r in units). */
export const Spot = ({ id, stops, at = [0.5, 0.5, 0.5], box }: { id: string; stops: [number, string][]; at?: [number, number, number]; box?: [number, number, number] }) => (
  <radialGradient id={id} cx={(box ?? at)[0]} cy={(box ?? at)[1]} r={(box ?? at)[2]} gradientUnits={box ? 'userSpaceOnUse' : undefined}>
    {stops.map(([o, color], i) => <stop key={i} offset={o} style={{ stopColor: color }} />)}
  </radialGradient>
);

/** the drawn steering wheel turns this many times the front wheels' angle (a real rack: 13–17; in a drawing this
 * small that spins past reading) */
const WHEEL_GEAR = 6;
export const wheelTurn = (f: Frame) => `rotate(${Math.round(((f.d.wheel * 180) / Math.PI) * WHEEL_GEAR)}deg)`;

/**
 * The steering wheel: a round rim with its light standing still, and what turns with it (`children`: spokes and pad
 * around (0, 0), drawn to `r`, the rim's outside).
 */
export const SteeringWheel = ({ cx, cy, r, w = 5.4, children, rim = true }: { cx: number; cy: number; r: number; w?: number; children: ReactNode; rim?: boolean }) => (
  <>
    <Moving x={cx - r - 1} y={cy - r - 1} w={2 * r + 2} h={2 * r + 2} view={`${-r - 1} ${-r - 1} ${2 * r + 2} ${2 * r + 2}`} at={wheelTurn}>{children}</Moving>
    {rim && (
      <Face>
        <circle cx={cx} cy={cy} r={r - w / 2} fill="none" stroke={c('wheel')} strokeWidth={w} />
        <circle cx={cx} cy={cy} r={r - 0.4} fill="none" stroke={g('black', 0.55)} strokeWidth={0.8} />
        <circle cx={cx} cy={cy} r={r - w + 0.4} fill="none" stroke={g('black', 0.6)} strokeWidth={0.8} />
        <path d={`M${cx - r * 0.72},${cy - r * 0.6} A${r - w * 0.42},${r - w * 0.42} 0 0 1 ${cx + r * 0.72},${cy - r * 0.6}`} fill="none" stroke={g('white', 0.3)} strokeWidth={w * 0.24} strokeLinecap="round" />
      </Face>
    )}
  </>
);

export interface PedalShape {
  x: number;
  y: number;
  w: number;
  h: number;
  /** how far it goes down (units) */
  travel: number;
}

/**
 * A pedal from the driver's seat: the plate goes down with the foot on it, and its place lights up as far as it is
 * pressed.
 */
export function Pedal({ s, amount, children, tone = 'live' }: { s: PedalShape; amount: (f: Frame) => number; children?: ReactNode; tone?: string }) {
  const id = useId();
  const k = (f: Frame) => Math.round(Math.max(0, Math.min(1, amount(f))) * 25) / 25;
  return (
    <>
      <Glow x={s.x - 4} y={s.y + s.travel - 4} w={s.w + 8} h={s.h + 8} level={k}>
        <rect x={s.x - 2} y={s.y + s.travel - 2} width={s.w + 4} height={s.h + 4} rx={4} fill={c(tone, 0.28)} stroke={c(tone)} strokeWidth={1.4} />
      </Glow>
      <Moving
        x={s.x} y={s.y} w={s.w} h={s.h}
        at={(f) => {
          const v = k(f);
          return `translateY(${Math.round(((v * s.travel) / s.h) * 1000) / 10}%) scale(${1 - 0.06 * v})`;
        }}
      >
        <defs><Shade id={id} stops={[[0, c('pedal')], [1, c('pedal-2')]]} /></defs>
        <rect x={s.x + 0.4} y={s.y + 0.4} width={s.w - 0.8} height={s.h - 0.8} rx={2.4} fill={`url(#${id})`} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <path d={`M${s.x + 2.4},${s.y + 1.3}h${s.w - 4.8}`} stroke={g('white', 0.4)} strokeWidth={0.8} />
        {children ?? Array.from({ length: Math.floor((s.h - 5) / 3.6) }, (_, i) => (
          <path key={i} d={`M${s.x + 3},${s.y + 4.8 + i * 3.6}h${s.w - 6}`} stroke={g('black', 0.6)} strokeWidth={1.7} strokeLinecap="round" />
        ))}
      </Moving>
    </>
  );
}

/**
 * Clutch, brake and accelerator (`clutch` false: two pedals) with their arms, in a box of about 58 × 58. The clutch
 * goes down while the gearbox changes.
 */
export function Pedals({ x, y, clutch = true }: { x: number; y: number; clutch?: boolean }) {
  const b = clutch ? 20 : 4, bw = clutch ? 17 : 26;
  const arm = (px: number, py: number) => <path d={`M${x + px},${y - 3} V${y + py}`} stroke={c('pedal-2')} strokeWidth={3} />;
  return (
    <>
      <Face>
        {clutch && arm(7.5, 14)}
        {arm(b + bw / 2, 12)}
        {arm(49, 6)}
      </Face>
      {clutch && <Pedal s={{ x, y: y + 12, w: 15, h: 19, travel: 15 }} amount={(f) => (f.d.shifting ? 1 : 0)} tone="live-2" />}
      <Pedal s={{ x: x + b, y: y + 10, w: bw, h: 21, travel: 14 }} amount={(f) => f.d.brake} tone="stop" />
      <Pedal s={{ x: x + 43, y: y + 4, w: 12, h: 38, travel: 10 }} amount={(f) => f.d.throttle} />
    </>
  );
}

/** True for `ms` after the gearbox has gone up (`dir` 1) or down (−1) a gear: the hand's or the foot's move for it. */
export function useShift(dir: 1 | -1, ms: number) {
  const s = useRef({ gear: NaN, t0: -1e9 });
  return (f: Frame) => {
    const k = s.current;
    if (f.hud.gear !== k.gear) {
      if ((f.hud.gear - k.gear) * dir > 0) k.t0 = f.now;
      k.gear = f.hud.gear;
    }
    return f.now - k.t0 < ms;
  };
}

/** Where each gear lies in the gate: [column, −1 up / 1 down]. */
export type Gate = Record<string, readonly [number, -1 | 1]>;
/** five speeds, reverse under fifth */
export const GATE5: Gate = { '1': [0, -1], '2': [0, 1], '3': [1, -1], '4': [1, 1], '5': [2, -1], R: [2, 1] };
/** six speeds, reverse right of sixth */
export const GATE6: Gate = { '1': [0, -1], '2': [0, 1], '3': [1, -1], '4': [1, 1], '5': [2, -1], '6': [2, 1], R: [3, 1] };
/** six speeds, reverse left of first */
export const GATE6L: Gate = { R: [-1, -1], '1': [0, -1], '2': [0, 1], '3': [1, -1], '4': [1, 1], '5': [2, -1], '6': [2, 1] };

export const gearName = (f: Frame) => (f.hud.gear === -1 ? 'R' : f.hud.gear === 0 ? 'N' : String(f.hud.gear));

/** A change takes the lever this long through the gate (ms). */
const CHANGE = 150;
/**
 * The shift lever over its gate, (x, y) = the neutral gate under first and second: the pattern as it is engraved on
 * the knob, and the knob where the lever is. A change takes it through the neutral gate, as a hand does.
 */
export function Shifter({ x, y, gate, dx = 14, dy = 11.5, size = 8, knob, kr = 6.4 }: { x: number; y: number; gate: Gate; dx?: number; dy?: number; size?: number; knob: ReactNode; kr?: number }) {
  const slots = Object.entries(gate), cols = slots.map(([, [k]]) => k), c0 = Math.min(...cols), c1 = Math.max(...cols);
  const at = (gear: string): [number, number] => (gate[gear] ? [x + gate[gear][0] * dx, y + gate[gear][1] * dy] : [x + dx, y]);
  const numeral = (s: readonly [number, -1 | 1]) => ({ x: x + s[0] * dx, y: y + s[1] * dy + (s[1] < 0 ? -kr - 1.8 : kr + 1.8 + size * 0.71) });
  const lever = useRef({ gear: '', from: [x, y] as [number, number], pos: [x, y] as [number, number], t0: 0 });
  const w = 2 * kr + 2;
  return (
    <>
      <Face>
        {([[5, g('black', 0.75)], [2.6, c('gate')]] as const).map(([sw, color]) => (
          <path
            key={sw} d={`M${x + c0 * dx},${y}H${x + c1 * dx}` + slots.map(([, [k, s]]) => `M${x + k * dx},${y}V${y + s * dy}`).join('')}
            stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none"
          />
        ))}
        {slots.map(([k, s]) => <Letter key={k} {...numeral(s)} size={size} color={c('gate-ink')} wt={700} wd={90}>{k}</Letter>)}
      </Face>
      {/* the gear engaged, lit in the pattern */}
      {slots.map(([k, s]) => (
        <Glow key={k} x={numeral(s).x - 6} y={numeral(s).y - size} w={12} h={size + 2} level={(f) => (gearName(f) === k ? 1 : 0)}>
          <Letter {...numeral(s)} size={size} color={c('live')} wt={800} wd={90}>{k}</Letter>
        </Glow>
      ))}
      <Moving
        x={x - w / 2} y={y - w / 2} w={w} h={w} view={`${-w / 2} ${-w / 2} ${w} ${w}`}
        at={(f) => {
          const l = lever.current, want = gearName(f);
          if (want !== l.gear) {
            l.from = l.gear ? l.pos : at(want);
            l.gear = want;
            l.t0 = f.now;
          }
          // out of the old slot to the neutral gate, across it, into the new slot
          const to = at(want), k = Math.min(1, (f.now - l.t0) / CHANGE);
          const a = Math.abs(l.from[1] - y), b = Math.abs(to[0] - l.from[0]), d = Math.abs(to[1] - y), way = k * (a + b + d);
          l.pos =
            l.from[0] === to[0] && l.from[1] === to[1] ? to
            : way < a ? [l.from[0], l.from[1] + Math.sign(y - l.from[1]) * way]
            : way < a + b ? [l.from[0] + Math.sign(to[0] - l.from[0]) * (way - a), y]
            : [to[0], y + Math.sign(to[1] - y) * (way - a - b)];
          return `translate(${Math.round(((l.pos[0] - x) / w) * 1000) / 10}%, ${Math.round(((l.pos[1] - y) / w) * 1000) / 10}%)`;
        }}
      >
        {knob}
      </Moving>
    </>
  );
}
/** a plain round knob */
export const roundKnob = (
  <>
    <circle r={6.2} fill={c('knob')} stroke={g('black', 0.8)} strokeWidth={0.9} />
    <circle r={5.2} fill="none" stroke={g('white', 0.16)} strokeWidth={0.7} />
    <ellipse cx={-1.6} cy={-2.4} rx={2.3} ry={1.5} fill={g('white', 0.5)} />
  </>
);

/** The gear engaged as one big figure. */
export const BigGear = ({ x, y, w, h, color = c('live'), wd = 90, wt = 700, it }: { x: number; y: number; w: number; h: number; color?: string; wd?: number; wt?: number; it?: number }) => (
  <Figure x={x} y={y} w={w} h={h} size={h / 0.72} base={0.985} anchor="middle" value={gearName} color={color} wt={wt} wd={wd} it={it} className="mt-gear" />
);

/** Whole km/h, as every cluster's readout prints it. */
export const kmh = (f: Frame) => String(Math.round(f.hud.speedKmh));

/** The parking brake is on (or the car is held on the grid). */
export const braked = (f: Frame) => f.d.handbrake || f.d.hold;

/** A recess in the console: dark, its upper edge in shadow, its lower one catching light. */
export const Well = ({ x, y, w, h, r = 6, fill = c('well') }: { x: number; y: number; w: number; h: number; r?: number; fill?: string }) => (
  <>
    <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />
    <path d={`M${x + 0.6},${y + r} Q${x + 0.6},${y + 0.6} ${x + r},${y + 0.6} H${x + w - r} Q${x + w - 0.6},${y + 0.6} ${x + w - 0.6},${y + r}`} fill="none" stroke={g('black', 0.7)} strokeWidth={1.2} />
    <path d={`M${x + 0.4},${y + h - r} Q${x + 0.4},${y + h - 0.4} ${x + r},${y + h - 0.4} H${x + w - r} Q${x + w - 0.4},${y + h - 0.4} ${x + w - 0.4},${y + h - r}`} fill="none" stroke={g('white', 0.12)} strokeWidth={0.8} />
  </>
);

/** A path of a box with corners of its own radius each (top left, top right, bottom right, bottom left). */
export function box(x: number, y: number, w: number, h: number, r: number | [number, number, number, number]): string {
  const [a, b, d, e] = typeof r === 'number' ? [r, r, r, r] : r;
  return `M${x + a},${y}H${x + w - b}Q${x + w},${y} ${x + w},${y + b}V${y + h - d}Q${x + w},${y + h} ${x + w - d},${y + h}H${x + e}Q${x},${y + h} ${x},${y + h - e}V${y + a}Q${x},${y} ${x + a},${y}Z`;
}

/** How a car's figures are printed: the colours of the display it stands for, and its small letters. */
export interface Print {
  ink: string;
  bed: string;
  ghost?: string;
  /** the gear, when it has a colour of its own */
  gear?: string;
  slant?: number;
  letters?: Partial<LetterProps>;
}

/** The figures under the dials, always at the same place: the gear and the speed (141 × 63). */
export const Readout = ({ x = 291, y = 165, print }: { x?: number; y?: number; print: Print }) => {
  const { ink, bed, ghost, gear = ink, slant = 6, letters } = print;
  return (
    <>
      <Face>
        <Well x={x} y={y} w={141} h={63} r={5} fill={bed} />
        <Letter x={x + 21} y={y + 13.5} size={7.4} color={gear} {...letters}>GEAR</Letter>
        <Letter x={x + 134} y={y + 13.5} size={7.4} anchor="end" color={ink} {...letters}>km/h</Letter>
      </Face>
      <Segments x={x + 10} y={y + 18} n={1} cw={20.5} h={39} t={4.8} slant={slant} color={gear} ghost={ghost} value={gearName} />
      <Segments x={x + 47} y={y + 18} n={3} cw={20.5} h={39} pitch={28} t={4.8} slant={slant} color={ink} ghost={ghost} value={kmh} />
    </>
  );
};

/**
 * Between a phone's controls (228 × 118): the vehicle's rev counter as it is (`of`: the part of it that shows), and the
 * figures. `beside`: what stands beside the gear in the place of the word (134…182 × 75…110).
 */
export const Compact = ({ of, panel, edge = c('hood'), print, beside, children }: { of: readonly [number, number, number, number]; panel: string; edge?: string; print: Print; beside?: ReactNode; children: ReactNode }) => {
  const { ink, bed, ghost, gear = ink, slant = 6, letters } = print;
  return (
    <Board w={228} h={118}>
      <Face>
        <path d={box(0.5, 0.5, 227, 117, 9)} fill={panel} stroke={edge} strokeWidth={2} />
        <Well x={130} y={7} w={92} h={62} r={5} fill={bed} />
        <Well x={130} y={74} w={92} h={37} r={5} fill={bed} />
        <Letter x={216} y={65} size={8} anchor="end" color={ink} {...letters}>km/h</Letter>
        {!beside && <Letter x={138} y={96} size={8.4} anchor="start" color={gear} {...letters}>GEAR</Letter>}
      </Face>
      {beside}
      <Region x={2} y={2} w={125} h={114} of={of} className="mt-clip">{children}</Region>
      <Segments x={135} y={13} n={3} cw={20.5} h={39} pitch={28} t={4.8} slant={slant} color={ink} ghost={ghost} value={kmh} />
      <Segments x={188} y={79} n={1} cw={16} h={27} t={4} slant={slant} color={gear} ghost={ghost} value={gearName} />
    </Board>
  );
};
