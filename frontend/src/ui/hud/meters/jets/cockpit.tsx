import { useId, type ReactNode } from 'react';
import { EDWARDS_AIR } from '../../../../game/vehicle/jets';
import { c, Bar, Board, Carriage, Face, Figure, Glow, Letter, Moving, Region, Tape, type Frame } from '../kit';
import { box, g, Shade } from '../cars/console';

/**
 * What the fighters' cockpits share: the readings, the head-up display's moving scales, the throttles, the rudder
 * pedals. Two engines, one state in the simulation: both sides' needles stand alike.
 */

export const mach = (f: Frame) => f.hud.speedKmh / 3.6 / EDWARDS_AIR.sound;
export const knots = (f: Frame) => f.hud.speedKmh / 1.852;
/** the course's heights are the real ones above the sea (Edwards: 704 m at the runway's head, 694 m on the lake) */
export const metres = (f: Frame) => f.d.height;
export const feet = (f: Frame) => f.d.height / 0.3048;
export const kmh = (f: Frame) => String(Math.round(f.hud.speedKmh));
/** the engines' speed (%), 65 at idle, 100 at military power */
export const n2 = (f: Frame) => f.hud.rpm / 100;
/** compass heading (degrees, 0…360) */
export const course = (f: Frame) => ((f.d.heading * 180) / Math.PI + 360) % 360;
export const deg = (rad: number) => (rad * 180) / Math.PI;
/** wheel brakes on (or the aircraft held on the line) */
export const braking = (f: Frame) => f.d.brake > 0.04 || f.d.hold || f.d.handbrake;

/** the throttle's way in the simulation: up to 0.85 dry power, beyond it the afterburner */
export const MIL = 0.85;
/** where the dry power's stop stands on the quadrant, as a share of its way from idle */
export const STOP = 0.66;
/** how far open the nozzles stand (%): wide at idle with the gear down, all but shut at military power, open again as
 * the afterburner builds up (the F100's schedule, from the simulation's spool and afterburner) */
export const nozzle = (f: Frame) => (f.hud.afterburner > 0.01 ? 12 + 78 * f.hud.afterburner : 82 - 76 * Math.min(1, f.d.spool * 1.08));

// ------------------------------------------------------------------------------------------------ head-up display

/** The heading scale: two figures every ten degrees, a mark at every fifth. `k`: units per degree. */
export function HeadingTape({ x, y, w, h = 13, k = 3, size = 8, color = c('hud'), text = (d: number) => String(d / 10).padStart(2, '0') }: { x: number; y: number; w: number; h?: number; k?: number; size?: number; color?: string; text?: (deg: number) => string }) {
  const over = 30, len = (360 + 2 * over) * k;
  return (
    <Tape x={x} y={y} w={w} h={h} dir="x" len={len} at={(f) => (course(f) + over) * k}>
      <path d={Array.from({ length: (360 + 2 * over) / 5 + 1 }, (_, i) => `M${i * 5 * k},${h}v${i % 2 ? -2.6 : -4.4}`).join('')} stroke={color} strokeWidth={1} />
      {Array.from({ length: (360 + 2 * over) / 10 + 1 }, (_, i) => {
        const d = (i * 10 - over + 360) % 360;
        return <Letter key={i} x={i * 10 * k} y={size * 0.78} size={size} color={color} wd={90}>{text(d)}</Letter>;
      })}
    </Tape>
  );
}

/** An upright scale, higher values above: `k` units per step of `tick`, a figure at every `every`-th one. */
export function UpTape({ x, y, w, h, from, to, tick, every, k, side, value, text, size = 8, color = c('hud') }: { x: number; y: number; w: number; h: number; from: number; to: number; tick: number; every: number; k: number; side: 'left' | 'right'; value: (f: Frame) => number; text: (v: number) => string; size?: number; color?: string }) {
  const n = Math.round((to - from) / tick), pad = h / 2, len = n * k + 2 * pad;
  const at = (v: number) => len - pad - ((v - from) / tick) * k;
  // the marks stand on the side of the picture's middle, the figures outside
  const edge = side === 'left' ? w : 0, dir = side === 'left' ? -1 : 1;
  return (
    <Tape x={x} y={y} w={w} h={h} dir="y" len={len} at={(f) => at(Math.max(from, Math.min(to, value(f))))}>
      <path d={Array.from({ length: n + 1 }, (_, i) => `M${edge},${len - pad - i * k}h${dir * (i % every ? 4 : 7)}`).join('')} stroke={color} strokeWidth={1} />
      {Array.from({ length: Math.floor(n / every) + 1 }, (_, i) => (
        <Letter key={i} x={edge + dir * 9} y={len - pad - i * every * k + size * 0.36} size={size} color={color} wd={90} anchor={side === 'left' ? 'end' : 'start'}>{text(from + i * every * tick)}</Letter>
      ))}
    </Tape>
  );
}

/** the ladder's figures, in strokes as the glass writes them (with the typeface's it could not go on a canvas: stage.ts) */
const STROKES: Record<string, string> = { 0: 'M.5,-2.5h1.6l.5,.5v4l-.5,.5h-1.6l-.5,-.5v-4Z', 1: 'M.5,-1.6L1.6,-2.5V2.5', 5: 'M2.5,-2.5H.3V-.4H1.9l.7,.7V1.8l-.7,.7H.6L0,1.9' };
/** The pitch ladder round the aircraft's axis: it rolls with the horizon and rises as the nose sinks. */
export function Ladder({ cx, cy, r, k = 6, color = c('hud') }: { cx: number; cy: number; r: number; k?: number; color?: string }) {
  const bar = (p: number) => {
    const y = -p * k, s = p < 0 ? '3 2' : undefined, t = [...String(Math.abs(p))];
    return (
      <g key={p}>
        <path d={`M-30,${y}H-11M11,${y}H30`} stroke={color} strokeWidth={1.1} strokeDasharray={s} />
        <path d={`M-30,${y}v${p > 0 ? 4 : -4}M30,${y}v${p > 0 ? 4 : -4}`} stroke={color} strokeWidth={1.1} />
        {[-32 - t.length * 3.8, 33].map((x) => <g key={x} fill="none" stroke={color} strokeWidth={0.85} strokeLinejoin="round" strokeLinecap="round">{t.map((d, i) => <path key={i} d={STROKES[d]} transform={`translate(${x + i * 3.8} ${y})`} />)}</g>)}
      </g>
    );
  };
  return (
    <Region x={cx - r * 1.35} y={cy - r} w={r * 2.7} h={r * 2} of={[-r * 1.35, -r, r * 2.7, r * 2]} className="mt-cut">
      <Moving
        x={-60} y={-100} w={120} h={200}
        at={(f) => {
          const a = Math.round(deg(f.d.roll) * 4) / 4, up = Math.max(-14, Math.min(14, deg(f.d.pitch))) * k;
          return `rotate(${-a}deg) translateY(${Math.round((up / 200) * 1000) / 10}%)`;
        }}
      >
        <path d="M-52,0H-9M9,0H52" stroke={color} strokeWidth={1.2} />
        {[-15, -10, -5, 5, 10, 15].map(bar)}
      </Moving>
    </Region>
  );
}

/** the glass: dark enough for the figures by day, its edge catching the light */
export const Glass = ({ x, y, w, h, r = 8, id }: { x: number; y: number; w: number; h: number; r?: number; id: string }) => (
  <g>
    <defs>
      <Shade id={id} stops={[[0, g('void', 0.6)], [0.6, g('void', 0.68)], [1, g('void', 0.8)]]} />
      <Shade id={`${id}-l`} box={[x, y, x + w, y + h * 0.9]} stops={[[0, c('hud', 0.13)], [0.38, c('hud', 0.03)], [0.39, c('hud', 0)], [1, c('hud', 0.04)]]} />
    </defs>
    <path d={box(x, y, w, h, [r, r, 2, 2])} fill={`url(#${id})`} />
    <path d={box(x, y, w, h, [r, r, 2, 2])} fill={`url(#${id}-l)`} />
  </g>
);

// ------------------------------------------------------------------------------------------------ hands and feet

/**
 * The throttle quadrant: two levers in their slots, idle at the back (below), the dry power's stop, the afterburner's
 * range beyond it. (x, y): the quadrant's corner; the slots run from `y0` (full afterburner) to `y1` (idle).
 */
export function Throttles({ slots, y0, y1, stop = STOP, w = 8, grip, gw, gh, dry = 'live', wet = 'warn', at = (f) => f.d.throttle }: { slots: [number, number]; y0: number; y1: number; stop?: number; w?: number; grip: ReactNode; gw: number; gh: number; dry?: string; wet?: string; at?: (f: Frame) => number }) {
  const len = y1 - y0, mid = y1 - len * stop, cx = (slots[0] + slots[1]) / 2;
  const way = (f: Frame) => { const t = at(f); return t <= MIL ? (t / MIL) * stop : stop + ((t - MIL) / (1 - MIL)) * (1 - stop); };
  return (
    <>
      <Face>
        {slots.map((x) => (
          <g key={x}>
            <rect x={x - w / 2 - 1.5} y={y0 - 6} width={w + 3} height={len + 12} rx={w / 2 + 1.5} fill={g('black', 0.85)} />
            <path d={`M${x - w / 2 - 1},${y0 + 4}V${y1 + 3}`} stroke={g('white', 0.12)} strokeWidth={0.8} />
          </g>
        ))}
      </Face>
      {slots.map((x) => (
        <Region key={x} x={x - w / 2} y={y0 - 4} w={w} h={len + 8} of={[0, 0, 1, 1]}>
          <Bar x={0} y={(1 - stop) * (len / (len + 8)) + 4 / (len + 8)} w={1} h={1 - (1 - stop) * (len / (len + 8)) - 4 / (len + 8)} dir="up" value={(f) => way(f) / stop} color={c(dry, 0.75)} steps={50} boot={false} />
          <Bar x={0} y={0} w={1} h={(mid - y0 + 4) / (len + 8)} dir="up" value={(f) => (way(f) - stop) / (1 - stop)} color={c(wet, 0.9)} steps={30} boot={false} />
        </Region>
      ))}
      <Moving x={cx - gw / 2} y={y1 - gh / 2} w={gw} h={gh} view={`${-gw / 2} ${-gh / 2} ${gw} ${gh}`} at={(f) => `translateY(${Math.round(((-way(f) * len) / gh) * 1000) / 10}%)`}>{grip}</Moving>
    </>
  );
}

/**
 * The rudder pedals: they steer the nose wheel (one goes away from the pilot as the other comes back) and their upper
 * edges are the wheel brakes. `pad` draws one, w × h, at (0, 0).
 */
export function Rudders({ x, y, w, h, gap, travel = 9, pad }: { x: number; y: number; w: number; h: number; gap: number; travel?: number; pad: ReactNode }) {
  return (
    <>
      <Face>{[0, 1].map((k) => <path key={k} d={`M${x + k * (w + gap) + w / 2},${y - 2}V${y + h + travel}`} stroke={g('black', 0.75)} strokeWidth={5} />)}</Face>
      {([0, 1] as const).map((k) => {
        const px = x + k * (w + gap);
        const at = (f: Frame) => {
          // steering right: the right pedal is pushed away (up the picture), the left one comes back
          const s = Math.max(-1, Math.min(1, f.d.steer)) * (k ? -1 : 1), b = Math.max(f.d.brake, f.d.hold || f.d.handbrake ? 1 : 0);
          return `translateY(${Math.round(((s * travel) / h) * 1000) / 10}%) scaleY(${Math.round((1 - 0.2 * b) * 50) / 50})`;
        };
        return (
          <Carriage key={k} x={px} y={y} w={w} h={h} of={[0, 0, w, h]} at={at}>
            <Face>{pad}</Face>
            <Glow x={-3} y={-3} w={w + 6} h={h + 6} level={(f) => (braking(f) ? 0.3 + 0.7 * Math.max(f.d.brake, f.d.hold || f.d.handbrake ? 1 : 0) : 0)}><rect x={-1.2} y={-1.2} width={w + 2.4} height={h + 2.4} rx={3.4} fill={c('stop', 0.3)} stroke={c('stop')} strokeWidth={1.6} /></Glow>
          </Carriage>
        );
      })}
    </>
  );
}

/** A caption lamp: dark legend on a dark cap, lit in its colour. */
export const Caption = ({ x, y, w, h = 12, t, tone = 'warn', on, size = 6.4, jp }: { x: number; y: number; w: number; h?: number; t: string; tone?: string; on: (f: Frame) => boolean; size?: number; jp?: boolean }) => {
  const word = (color: string) => <Letter x={x + w / 2} y={y + h / 2 + size * 0.36} size={size} wt={jp ? 700 : 750} wd={84} color={color} font={jp ? 'jp' : 'display'}>{t}</Letter>;
  return (
    <>
      <Face><rect x={x} y={y} width={w} height={h} rx={1.6} fill={c('cap')} stroke={g('black', 0.85)} strokeWidth={0.8} />{word(c('ink', 0.3))}</Face>
      <Glow x={x - 2} y={y - 2} w={w + 4} h={h + 4} level={(f) => (f.check || on(f) ? 1 : 0)}>
        <rect x={x - 1.4} y={y - 1.4} width={w + 2.8} height={h + 2.8} rx={2.6} fill={c(tone, 0.3)} />
        <rect x={x} y={y} width={w} height={h} rx={1.6} fill={c(tone)} />
        {word(g('black', 0.92))}
      </Glow>
    </>
  );
};

/** a panel's screws, their slots each at its own angle */
export const Rivets = ({ at, r = 1.8, tone = 'steel' }: { at: [number, number][]; r?: number; tone?: string }) => (
  <g>
    {at.map(([x, y], i) => (
      <g key={i} transform={`translate(${x} ${y}) rotate(${(i * 53) % 180})`}>
        <circle r={r} fill={c(tone)} stroke={g('black', 0.55)} strokeWidth={0.6} /><path d={`M${-r * 0.62},0h${r * 1.24}`} stroke={g('black', 0.75)} strokeWidth={0.6} />
      </g>
    ))}
  </g>
);

/** The black and yellow bands of an emergency handle. */
export const Bands = ({ id, x, y, w, h, r = 2 }: { id: string; x: number; y: number; w: number; h: number; r?: number }) => (
  <g>
    <clipPath id={id}><rect x={x} y={y} width={w} height={h} rx={r} /></clipPath>
    <g clipPath={`url(#${id})`}>
      <rect x={x} y={y} width={w} height={h} fill={c('band')} />
      <path d={Array.from({ length: Math.ceil((w + h) / 9) + 1 }, (_, i) => `M${x - h + i * 9},${y + h}l${h},${-h}h4.5l${-h},${h}Z`).join('')} fill={g('black', 0.9)} />
    </g>
    <rect x={x} y={y} width={w} height={h} rx={r} fill="none" stroke={g('black', 0.7)} strokeWidth={0.7} />
  </g>
);

// --------------------------------------------------------------------------------------------- between a phone's controls

/**
 * The compact panel (228 × 118): the head-up display alone, with the speed large in it, the Mach number and the
 * engines' speed over the bar of the throttle's two ranges.
 */
export function Compact({ frame, unit, word, comma, jp, dry, wet }: { frame: ReactNode; unit: string; word: { mach: string; rpm: string; ab: string; brake: string }; comma?: boolean; jp?: boolean; dry: string; wet: string }) {
  const id = useId(), font = jp ? 'jp' : 'display';
  const point = (s: string) => (comma ? s.replace('.', ',') : s);
  return (
    <Board w={228} h={118}>
      <Face>
        {frame}
        <Glass id={id} x={8} y={6} w={212} h={106} r={7} />
        <Letter x={128} y={83} size={11} anchor="end" color={c('hud')} font={font}>{unit}</Letter>
        <path d="M136,30V84" stroke={c('hud', 0.35)} strokeWidth={0.9} />
        <Letter x={144} y={42} size={8.6} anchor="start" color={c('hud', 0.85)} font={font}>{word.mach}</Letter>
        <Letter x={144} y={70} size={8.6} anchor="start" color={c('hud', 0.85)} font={font}>{word.rpm}</Letter>
        {/* the throttle's two ranges */}
        <rect x={16} y={92} width={134} height={7} fill={g('white', 0.1)} />
        <rect x={153} y={92} width={59} height={7} fill={c('warn', 0.2)} />
        <path d="M151.5,89v13" stroke={c('hud')} strokeWidth={1.4} />
        <Letter x={16} y={108} size={6.6} anchor="start" color={c('hud', 0.8)} font={font}>{dry}</Letter>
        <Letter x={212} y={108} size={6.6} anchor="end" color={c('warn')} font={font}>{wet}</Letter>
      </Face>
      <HeadingTape x={66} y={11} w={96} h={13} k={3} />
      <Face><path d="M114,25.5l-3,4.5h6Z" fill={c('hud')} /></Face>
      <Figure x={10} y={32} w={118} h={42} size={46} base={0.88} wt={650} wd={88} color={c('hud')} value={kmh} />
      <Figure x={168} y={32} w={44} h={16} size={17} base={0.8} color={c('hud')} wt={600} value={(f) => point(mach(f).toFixed(2))} />
      <Figure x={168} y={59} w={44} h={16} size={17} base={0.82} color={c('hud')} wt={600} value={(f) => String(Math.round(n2(f)))} />
      <Bar x={16} y={92} w={134} h={7} value={(f) => f.d.spool} color={c('hud')} steps={67} />
      <Bar x={153} y={92} w={59} h={7} value={(f) => f.hud.afterburner} color={c('warn')} steps={30} />
      <Glow x={138} y={74} w={38} h={12} level={(f) => (f.check || f.hud.afterburner > 0.02 ? 1 : 0)}><rect x={144} y={75.5} width={30} height={10} rx={1.5} fill={c('warn')} /><Letter x={159} y={83.4} size={7.4} wt={750} wd={84} color={g('black')} font={font}>{word.ab}</Letter></Glow>
      <Glow x={176} y={74} w={40} h={12} level={(f) => (f.check || braking(f) ? 1 : 0)}><rect x={178} y={75.5} width={34} height={10} rx={1.5} fill={c('stop')} /><Letter x={195} y={83.4} size={7.4} wt={750} wd={84} color={g('black')} font={font}>{word.brake}</Letter></Glow>
    </Board>
  );
}
