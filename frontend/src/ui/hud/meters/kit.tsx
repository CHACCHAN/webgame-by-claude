import { createContext, useContext, useEffect, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { HudState } from '../../../game/Game';
import type { DriveHud } from '../../../game/race/driveHud';
import { angleOf, arc, band, first, last, marks, segments, spokes, type Scale } from './scale';
import { shine, Stage, turn } from './stage';

/**
 * The parts every cluster is built from. A cluster is a `Board` in its own units (one unit = one CSS pixel at 1080p,
 * scaled with the box it gets): still parts are drawn once, as SVG (`Face`); whatever moves is a small `Layer` of its
 * own over it and is moved by a transform alone, so a turning needle never repaints the dial under it (what turns is
 * soon put on a canvas: stage.ts). The parts are
 * rendered by React once; from then on each one's updater runs in the cluster's single animation frame
 * (`useLoop` in parts.ts) and writes only what has changed: what moves in every frame, what is read (figures, lamps,
 * counters) 30 times a second, which is still quicker than a real display.
 * Colours: the vehicle's token set (`--m-…`, theme/instruments.css), through `c('ink')`.
 */

/**
 * What the instruments may read: what a vehicle being driven has in every mode. Nothing of a race (its clock, its
 * course, its grid) and nothing of a place: a cluster runs wherever there is a vehicle.
 */
export type VehicleHud = Pick<HudState, 'speedKmh' | 'rpm' | 'redline' | 'gear' | 'boost' | 'afterburner' | 'gun' | 'drive'>;

/** One frame as the instruments see it. */
export interface Frame {
  hud: VehicleHud;
  d: DriveHud;
  now: number;
  /** the needles' sweep as the instruments power on: 0…1 and back; −1: they show what is */
  sweep: number;
  /** the lamps' check as the instruments power on */
  check: boolean;
}
export type Update = (f: Frame) => void;
/** The updaters of one loop: what moves, and what is read; and the boards' stages, drawn after them. */
export interface Updates {
  moving: Set<Update>;
  read: Set<Update>;
  stages: Set<Stage>;
}
export const newUpdates = (): Updates => ({ moving: new Set(), read: new Set(), stages: new Set() });
export const Loop = createContext(newUpdates());

/** Runs `fn` in the cluster's animation frame as long as the part is there (`rate` 'read': 30 times a second). */
export function useFrame(fn: Update, rate: 'moving' | 'read' = 'moving') {
  const set = useContext(Loop)[rate];
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const run: Update = (f) => latest.current(f);
    set.add(run);
    return () => void set.delete(run);
  }, [set]);
}

/** A colour of the vehicle's token set, at an opacity. */
export const c = (name: string, alpha?: number) => (alpha === undefined ? `rgb(var(--m-${name}))` : `rgb(var(--m-${name}) / ${alpha})`);

// ------------------------------------------------------------------------------------------------ board and layers

/** the surface being drawn on, in its own units: left, top, width, height */
type View = readonly [number, number, number, number];
const Size = createContext<View>([0, 0, 1, 1]);

/** The cluster's own drawing surface, `w` × `h` units. */
export function Board({ w, h, className = '', children }: { w: number; h: number; className?: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const { stages } = useContext(Loop);
  useEffect(() => {
    const stage = new Stage(el.current!);
    stages.add(stage);
    return () => {
      stages.delete(stage);
      stage.dispose();
    };
  }, [stages]);
  return (
    <Size.Provider value={[0, 0, w, h]}>
      <div className={`mt-board ${className}`} style={{ aspectRatio: `${w} / ${h}`, '--wh': w / h } as CSSProperties} ref={el}>{children}</div>
    </Size.Provider>
  );
}

/**
 * A part of the board with units of its own: an instrument is drawn once, around its own (0, 0), and stands at
 * whatever size a layout gives it.
 */
export function Region({ of, children, className = '', ...b }: BoxProps & { of: View; children: ReactNode; className?: string }) {
  const size = useContext(Size);
  return (
    <div className={`mt-region ${className}`} style={place(b, size)}>
      <Size.Provider value={of}>{children}</Size.Provider>
    </div>
  );
}

/** What stands still: one SVG over the whole board (or region). */
export function Face({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <svg className={`mt-face ${className}`} viewBox={useContext(Size).join(' ')}>{children}</svg>;
}

interface BoxProps {
  x: number;
  y: number;
  w: number;
  h: number;
}
const place = (b: BoxProps, [x, y, w, h]: View): CSSProperties => ({
  left: `${((b.x - x) / w) * 100}%`, top: `${((b.y - y) / h) * 100}%`, width: `${(b.w / w) * 100}%`, height: `${(b.h / h) * 100}%`,
});

/** A part with a box of its own on the board, drawn in the board's units (`view`: in its own). */
export function Layer({ className = '', children, style, view, ref, ...b }: BoxProps & { className?: string; children?: ReactNode; style?: CSSProperties; view?: string; ref?: Ref<HTMLDivElement> }) {
  const size = useContext(Size);
  return (
    <div className={`mt-layer ${className}`} style={{ ...place(b, size), ...style }} ref={ref}>
      <svg viewBox={view ?? `${b.x} ${b.y} ${b.w} ${b.h}`}>{children}</svg>
    </div>
  );
}

/**
 * A layer moved by `at`: it returns the whole CSS transform (translations in percent of the layer's own box, so they
 * scale with the board) and must round its numbers: an unchanged string writes nothing.
 */
export function Moving({ at, className = '', ...rest }: Parameters<typeof Layer>[0] & { at: (f: Frame) => string }) {
  const el = useRef<HTMLDivElement>(null);
  const was = useRef('');
  useFrame((f) => {
    const t = at(f);
    if (t !== was.current && el.current) turn(el.current, (was.current = t));
  });
  return <Layer {...rest} className={`mt-moving ${className}`} ref={el} />;
}

/** A region moved as one by `at`: an assembly with moving parts of its own (a T-bar and the grips that twist on it). */
export function Carriage({ of, at, children, className = '', style, ...b }: BoxProps & { of: View; at: (f: Frame) => string; children: ReactNode; className?: string; style?: CSSProperties }) {
  const size = useContext(Size);
  const el = useRef<HTMLDivElement>(null);
  const was = useRef('');
  useFrame((f) => {
    const t = at(f);
    if (t !== was.current && el.current) el.current.style.transform = was.current = t;
  });
  return (
    <div className={`mt-region mt-moving ${className}`} style={{ ...place(b, size), ...style }} ref={el}>
      <Size.Provider value={of}>{children}</Size.Provider>
    </div>
  );
}

/** A layer shown as far as `level` says (0…1, in steps of 1/20). */
export function Glow({ level, className = '', ...rest }: Parameters<typeof Layer>[0] & { level: (f: Frame) => number }) {
  const el = useRef<HTMLDivElement>(null);
  const was = useRef(-1);
  useFrame((f) => {
    const v = Math.round(Math.max(0, Math.min(1, level(f))) * 20) / 20;
    if (v !== was.current && el.current) shine(el.current, (was.current = v));
  }, 'read');
  return <Layer {...rest} className={`mt-glow ${className}`} style={{ opacity: 0, ...rest.style }} ref={el} />;
}

/** A lamp: its lit picture over the unlit one of the face. On while `on`, and at the instruments' lamp check. */
export function Lamp({ on, still, className = '', ...rest }: Parameters<typeof Layer>[0] & { on: (f: Frame) => boolean; still?: boolean }) {
  return <Glow {...rest} className={`mt-lamp ${className}`} level={(f) => ((f.check && !still) || on(f) ? 1 : 0)} />;
}

// ------------------------------------------------------------------------------------------------ dials

/** Ticks at the angles `degs`, from radius r0 to r1. */
export const Ticks = ({ cx, cy, r0, r1, degs, w, color = c('ink'), cap }: { cx: number; cy: number; r0: number; r1: number; degs: readonly number[]; w: number; color?: string; cap?: 'round' | 'butt' }) => (
  <path d={spokes(cx, cy, r0, r1, degs)} fill="none" stroke={color} strokeWidth={w} strokeLinecap={cap} />
);

const on = (v: number, step: number) => Math.abs(v / step - Math.round(v / step)) < 1e-4;
/**
 * A dial's graduation: `steps` from the finest to the coarsest, each [every, r0, r1, width]; a mark that two steps
 * share is the coarser one's.
 */
export const Graduation = ({ cx = 0, cy = 0, scale, steps, from, to, color, cap }: { cx?: number; cy?: number; scale: Scale; steps: readonly (readonly [number, number, number, number])[]; from?: number; to?: number; color?: string; cap?: 'round' | 'butt' }) => (
  <>
    {steps.map(([step, r0, r1, w], i) => (
      <Ticks
        key={i} cx={cx} cy={cy} r0={r0} r1={r1} w={w} color={color} cap={cap}
        degs={marks(scale, step, from, to).filter(({ v }) => !steps.slice(i + 1).some(([s]) => on(v, s))).map((m) => m.deg)}
      />
    ))}
  </>
);

export const Arc = ({ cx, cy, r, a0, a1, w, color = c('ink'), cap }: { cx: number; cy: number; r: number; a0: number; a1: number; w: number; color?: string; cap?: 'round' | 'butt' }) => (
  <path d={arc(cx, cy, r, a0, a1)} fill="none" stroke={color} strokeWidth={w} strokeLinecap={cap} />
);

export const Band = ({ cx, cy, r0, r1, a0, a1, color = c('red') }: { cx: number; cy: number; r0: number; r1: number; a0: number; a1: number; color?: string }) => (
  <path d={band(cx, cy, r0, r1, a0, a1)} fill={color} />
);

/** Lettering on a face. `wd`: the typeface's width (62.5…125 %), `it`: slanted (deg). */
export interface LetterProps {
  x: number;
  y: number;
  size: number;
  children: ReactNode;
  color?: string;
  wt?: number;
  wd?: number;
  it?: number;
  anchor?: 'start' | 'middle' | 'end';
  font?: 'display' | 'jp' | 'name';
  gap?: number;
  className?: string;
}
export const letterStyle = ({ size, color, wt = 600, wd = 100, anchor = 'middle', font = 'display', gap }: Pick<LetterProps, 'size' | 'color' | 'wt' | 'wd' | 'anchor' | 'font' | 'gap'>): CSSProperties => ({
  fontFamily: `var(--font-${font})`, fontStretch: `${wd}%`, fontWeight: wt, fontSize: `${size}px`, fill: color ?? c('ink'), textAnchor: anchor, letterSpacing: gap ? `${gap}em` : undefined,
});
export const Letter = ({ x, y, it, children, className, ...s }: LetterProps) => (
  <text x={it ? 0 : x} y={it ? 0 : y} transform={it ? `translate(${x} ${y}) skewX(${-it})` : undefined} style={letterStyle(s)} className={className}>{children}</text>
);

/** The numerals of a dial, upright around it (`text` turns a value into what is printed; '' = none). */
export function Numerals({ cx = 0, cy = 0, r, at, text = (v) => String(v), size, ry = r, ...s }: { cx?: number; cy?: number; r: number; ry?: number; at: { v: number; deg: number }[]; text?: (v: number) => string } & Omit<LetterProps, 'x' | 'y' | 'children'>) {
  return (
    <g>
      {at.map(({ v, deg }) => {
        const a = (deg * Math.PI) / 180, t = text(v);
        return t === '' ? null : <Letter key={v} x={cx + r * Math.sin(a)} y={cy - ry * Math.cos(a) + size * 0.355} size={size} {...s}>{t}</Letter>;
      })}
    </g>
  );
}

/**
 * A needle on the hub (cx, cy), its picture drawn pointing up from (0, 0), `r` long and `w` wide with everything on
 * it. `value` reads the frame; while the instruments power on it sweeps the whole scale.
 */
export function Needle({ cx = 0, cy = 0, r, w, scale, over = 4, value, children, className }: { cx?: number; cy?: number; r: number; w: number; scale: Scale; over?: number; value: (f: Frame) => number; children: ReactNode; className?: string }) {
  return (
    <Moving
      x={cx - w / 2} y={cy - r} w={w} h={2 * r} view={`${-w / 2} ${-r} ${w} ${2 * r}`} className={className}
      at={(f) => {
        const v = f.sweep >= 0 ? first(scale)[0] + f.sweep * (last(scale)[0] - first(scale)[0]) : value(f);
        return `rotate(${Math.round(angleOf(scale, v, over) * 4) / 4}deg)`;
      }}
    >
      {children}
    </Moving>
  );
}

/** A needle that never moves: a gauge of the real cluster for which the game has no value (listed in docs/METERS.md). */
export const Still = ({ cx, cy, deg, children }: { cx: number; cy: number; deg: number; children: ReactNode }) => <g transform={`translate(${cx} ${cy}) rotate(${deg})`}>{children}</g>;

/** The plain tapering needle: `len` to the tip, `tail` behind the hub, `w0` wide at the hub, `w1` at the tip. */
export const Pointer = ({ len, tail = 0, w0, w1 = w0, color = c('needle') }: { len: number; tail?: number; w0: number; w1?: number; color?: string }) => (
  <path d={`M${-w0 / 2},${tail} L${-w0 / 2},0 L${-w1 / 2},${-len} L${w1 / 2},${-len} L${w0 / 2},0 L${w0 / 2},${tail}Z`} fill={color} />
);

// ------------------------------------------------------------------------------------------------ bars

/**
 * A bar that fills with `value` (0…1) in `steps`: a lit block pushed into its window. `dir`: the way it grows.
 * The window clips it, so one transform is all that changes.
 */
export function Bar({ value, dir = 'right', steps = 100, color = c('live'), className = '', boot = true, ...b }: BoxProps & { value: (f: Frame) => number; dir?: 'right' | 'left' | 'up' | 'down'; steps?: number; color?: string; className?: string; boot?: boolean }) {
  const size = useContext(Size);
  const el = useRef<HTMLElement>(null);
  const was = useRef(-1);
  useFrame((f) => {
    const v = Math.round(Math.max(0, Math.min(1, boot && f.sweep >= 0 ? f.sweep : value(f))) * steps) / steps;
    if (v === was.current || !el.current) return;
    was.current = v;
    // (empty: a little further than the window's edge, or a hair of it shows)
    const off = (v ? (1 - v) * 100 : 104) * (dir === 'right' || dir === 'down' ? -1 : 1);
    el.current.style.transform = dir === 'right' || dir === 'left' ? `translateX(${off}%)` : `translateY(${off}%)`;
  });
  const hidden = `translate${dir === 'right' || dir === 'left' ? 'X' : 'Y'}(${dir === 'right' || dir === 'down' ? -104 : 104}%)`;
  return (
    <div className={`mt-layer mt-window ${className}`} style={place(b, size)}>
      <i ref={el} style={{ background: color, transform: hidden }} />
    </div>
  );
}

/**
 * A picture that is uncovered as far as `value` says (0…1): the window's edge and the picture move against each other,
 * so the picture itself stands still.
 */
export function Reveal({ value, dir = 'right', steps = 100, className = '', boot = true, children, ...b }: BoxProps & { value: (f: Frame) => number; dir?: 'right' | 'left' | 'up' | 'down'; steps?: number; className?: string; boot?: boolean; children: ReactNode }) {
  const size = useContext(Size);
  const edge = useRef<HTMLDivElement>(null), still = useRef<HTMLDivElement>(null);
  const was = useRef(-1);
  const at = (k: number) => (dir === 'right' || dir === 'left' ? `translateX(${k}%)` : `translateY(${k}%)`);
  const sign = dir === 'right' || dir === 'down' ? -1 : 1;
  useFrame((f) => {
    const v = Math.round(Math.max(0, Math.min(1, boot && f.sweep >= 0 ? f.sweep : value(f))) * steps) / steps;
    if (v === was.current || !edge.current || !still.current) return;
    was.current = v;
    edge.current.style.transform = at(sign * (1 - v) * 100);
    still.current.style.transform = at(-sign * (1 - v) * 100);
  });
  return (
    <div className={`mt-layer mt-window ${className}`} style={place(b, size)}>
      <div className="mt-edge" ref={edge} style={{ transform: at(sign * 100) }}>
        <div className="mt-edge" ref={still} style={{ transform: at(-sign * 100) }}>
          <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`}>{children}</svg>
        </div>
      </div>
    </div>
  );
}

/**
 * A scale that runs behind its window (a head-up display's speed, height and heading): `children` draw the whole strip
 * from 0 on, `len` units along `dir`; `at` gives the place on it that stands in the window's middle.
 */
export function Tape({ dir, len, at, children, className = '', ...b }: BoxProps & { dir: 'x' | 'y'; len: number; at: (f: Frame) => number; children: ReactNode; className?: string }) {
  const size = useContext(Size);
  const el = useRef<HTMLDivElement>(null);
  const was = useRef(NaN);
  const x = dir === 'x', win = x ? b.w : b.h;
  useFrame((f) => {
    const v = Math.round(at(f) * 4) / 4;
    if (v === was.current || !el.current) return;
    was.current = v;
    el.current.style.transform = `translate${x ? 'X' : 'Y'}(${Math.round(((win / 2 - v) / len) * 1e5) / 1e3}%)`;
  });
  const along = `${(len / win) * 100}%`;
  return (
    <div className={`mt-layer mt-window mt-tape ${dir} ${className}`} style={place(b, size)}>
      <div ref={el} style={x ? { width: along, height: '100%' } : { width: '100%', height: along }}>
        <svg viewBox={x ? `0 0 ${len} ${b.h}` : `0 0 ${b.w} ${len}`}>{children}</svg>
      </div>
    </div>
  );
}

/**
 * A value over the last `seconds`, as a line that runs in from the right (`fill`: with the ground under it filled).
 * Its path is written four times a second, not once a frame.
 */
export function Trace({ value, seconds = 20, color = c('live'), fill, line: lw = 1.4, ...b }: BoxProps & { value: (f: Frame) => number; seconds?: number; color?: string; fill?: string; line?: number }) {
  const curve = useRef<SVGPathElement>(null), ground = useRef<SVGPathElement>(null);
  const run = useRef({ at: 0, v: [] as number[] });
  const n = seconds * 4;
  useFrame((f) => {
    const r = run.current;
    if (f.now - r.at < 250) return;
    r.at = f.now;
    r.v.push(Math.max(0, Math.min(1, value(f))));
    if (r.v.length > n) r.v.shift();
    const x0 = b.x + b.w - (r.v.length - 1) * (b.w / (n - 1));
    const d = r.v.map((v, i) => `${i ? 'L' : 'M'}${(x0 + (i * b.w) / (n - 1)).toFixed(1)},${(b.y + (1 - v) * b.h).toFixed(1)}`).join('');
    curve.current?.setAttribute('d', d);
    ground.current?.setAttribute('d', `${d}V${b.y + b.h}H${x0.toFixed(1)}Z`);
  }, 'read');
  return (
    <Layer {...b} className="mt-live">
      {fill && <path ref={ground} fill={fill} />}
      <path ref={curve} fill="none" stroke={color} strokeWidth={lw} strokeLinejoin="round" />
    </Layer>
  );
}

// ------------------------------------------------------------------------------------------------ figures

/** Lettering that changes: `value` is printed whenever it differs. The box isolates its layout. */
export function Figure({ value, size, anchor = 'end', it, color, wt, wd, font, gap, className = '', base = 0.86, ...b }: BoxProps & { value: (f: Frame) => string; base?: number; className?: string } & Omit<LetterProps, 'x' | 'y' | 'children'>) {
  const el = useRef<SVGTextElement>(null);
  const was = useRef('');
  useFrame((f) => {
    const t = value(f), text = el.current;
    if (t === was.current || !text) return;
    was.current = t;
    // (into the text that is there: a new one would be built and laid out from nothing)
    if (text.firstChild) (text.firstChild as Text).data = t;
    else text.append(t);
  }, 'read');
  const x = anchor === 'end' ? b.x + b.w : anchor === 'middle' ? b.x + b.w / 2 : b.x;
  const y = b.y + b.h * base;
  return (
    <Layer {...b} className={`mt-figure ${className}`}>
      <text ref={el} x={it ? 0 : x} y={it ? 0 : y} transform={it ? `translate(${x} ${y}) skewX(${-it})` : undefined} style={letterStyle({ size, color, wt, wd, anchor, font, gap })} />
    </Layer>
  );
}

/**
 * Seven-segment figures (LCD, LED, fluorescent): `value` gives the characters, right-aligned in `n` places of
 * `cw` × `h`, `pitch` apart. The unlit segments stay faintly visible (`ghost`). `point`: so many places follow a point.
 */
export function Segments({ x, y, n, cw, h, pitch = cw * 1.22, t = cw * 0.2, slant = 6, value, color = c('live'), ghost = c('live', 0.1), point, className = '', boot = true }: { x: number; y: number; n: number; point?: number; cw: number; h: number; pitch?: number; t?: number; slant?: number; value: (f: Frame) => string; color?: string; ghost?: string; className?: string; boot?: boolean }) {
  const els = useRef<(SVGPathElement | null)[]>([]);
  const was = useRef<string>(' '.repeat(n));
  useFrame((f) => {
    const s = f.check && boot ? '8'.repeat(n) : value(f).slice(-n).padStart(n, ' ');
    if (s === was.current) return;
    for (let i = 0; i < n; i++) if (s[i] !== was.current[i]) els.current[i]?.setAttribute('d', segments(s[i], cw, h, t));
    was.current = s;
  }, 'read');
  const lean = Math.tan((slant * Math.PI) / 180) * h;
  const all = segments('8', cw, h, t);
  return (
    <Layer x={x - 1} y={y - 1} w={(n - 1) * pitch + cw + lean + 2} h={h + 2} className={`mt-live ${className}`}>
      <g transform={`translate(${x + lean} ${y}) skewX(${-slant})`}>
        {Array.from({ length: n }, (_, i) => (
          <g key={i} transform={`translate(${i * pitch} 0)`}>
            <path d={all} fill={ghost} />
            <path ref={(e) => void (els.current[i] = e)} fill={color} />
            {point === n - 1 - i && <rect x={(cw + pitch) / 2 - t * 0.6} y={h - t * 1.2} width={t * 1.2} height={t * 1.2} fill={color} />}
          </g>
        ))}
      </g>
    </Layer>
  );
}

/**
 * A counter of drums (a mechanical odometer or trip meter): every place a strip of figures rolled to its digit; the
 * last one turns with the distance, the others step over with it. `value` in units of the last drum.
 */
export function Drums({ x, y, n, cw, h, value, tenth: special, size = h * 0.86, wt = 600, wd = 100, step = 20 }: { x: number; y: number; n: number; cw: number; h: number; value: (f: Frame) => number; tenth?: boolean; size?: number; wt?: number; wd?: number; step?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const p = n - 1 - i;
        return <Drum key={i} x={x + i * cw} y={y} w={cw} h={h} size={size} wt={wt} wd={wd} light={!!special && p === 0} at={(f) => drum(value(f), p, step)} />;
      })}
    </>
  );
}
/** where a drum stands: the last turns steadily, the others with the last tenth of the one before */
function drum(v: number, place: number, step: number) {
  const p = 10 ** place, whole = Math.floor(v / p), rest = v / p - whole;
  const carry = place === 0 ? rest : Math.max(0, (rest - (1 - 1 / p)) * p);
  return Math.round(((whole % 10) + carry) * step) / step;
}
function Drum({ x, y, w, h, size, wt, wd, light, at }: BoxProps & { size: number; wt: number; wd: number; light: boolean; at: (f: Frame) => number }) {
  const board = useContext(Size);
  const el = useRef<HTMLDivElement>(null);
  const was = useRef(-1);
  useFrame((f) => {
    const v = at(f);
    if (v !== was.current && el.current) el.current.style.transform = `translateY(${(-(was.current = v) * 100) / 11}%)`;
  }, 'read');
  return (
    <div className={`mt-layer mt-window mt-drum${light ? ' light' : ''}`} style={place({ x, y, w, h }, board)}>
      <div ref={el}>
        <svg viewBox={`0 0 ${w} ${h * 11}`}>
          {Array.from({ length: 11 }, (_, k) => (
            <Letter key={k} x={w / 2} y={h * k + h / 2 + size * 0.355} size={size} wt={wt} wd={wd} color={light ? c('drum') : c('drum-ink')}>{k % 10}</Letter>
          ))}
        </svg>
      </div>
    </div>
  );
}
