import { useId, useMemo, type ReactNode } from 'react';
import { c, Band, Bar, Board, Face, Figure, Glow, Graduation, Lamp, Letter, Moving, Needle, Numerals, Region, type Frame, type LetterProps } from '../kit';
import { angleOf, marks, notchName, notchOf, type Notches, type Scale } from '../scale';
import { steps } from '../levers';
import { CAR_SPECS, type CarId } from '../../../../game/vehicle/carSpecs';
import { box, g, Shade, Spot } from '../cars/console';

/**
 * A train's cab, as a low wide strip of the driver's desk: the meters, the controller with its notch plate, the
 * monitor. What every cab shares is here; each train's file has its own faces and puts them where its desk has them.
 */

// --------------------------------------------------------------------------------------------- what the desk reads

/** A type's lever: its power and brake steps, and how much of the emergency rate its last service step gives. */
export function lever(id: CarId, power: number, brake: number): Notches {
  const [service, emergency] = CAR_SPECS[id].train!.brake;
  return { power, brake, service: service / emergency };
}
/** the notch taken: + power, 0 off, − brake, −(brake + 1) emergency (held on the grid, or the wheels locked by hand) */
export const notch = (f: Frame, k: Notches) => notchOf(f.d.throttle, f.d.brake, f.d.hold || f.d.handbrake, k);

/** A value that follows what is wanted as a needle or a hand does (`tau` seconds). */
export function lag(want: (f: Frame) => number, tau: number) {
  let v = NaN, t = 0;
  return (f: Frame) => {
    const w = want(f), dt = Math.min(0.1, (f.now - t) / 1000);
    t = f.now;
    if (Number.isNaN(v)) v = w;
    v += (w - v) * (1 - Math.exp(-dt / tau));
    if (Math.abs(w - v) < 0.003 * Math.max(1, Math.abs(w))) v = w;
    return v;
  };
}
/** Pressure in the brake cylinders (kPa): what the lever asks, 400 at full service, built up as air does. */
export const useAir = (k: Notches) => useMemo(() => lag((f) => (400 * Math.max(f.d.brake, f.d.handbrake ? 1 : 0)) / k.service, 0.2), [k]);
/** the main reservoir stands between the compressor's two switching points: the game has no air consumption */
export const MAIN = 830;
/** the motors' share of full effort: + driving, − braking (below 8 km/h the air brake takes over) */
export const current = (f: Frame, k: Notches) => (f.d.brake > 0.02 && !f.d.hold ? -Math.min(1, f.d.brake / k.service) * Math.min(1, f.hud.speedKmh / 8) : f.d.effort);
export const kmh = (f: Frame) => String(Math.round(f.hud.speedKmh));
export const km = (f: Frame) => (f.d.trip / 1000).toFixed(1);
/** the slope under the train, in ‰ (+ = up) */
export const grade = (f: Frame) => Math.round(Math.tan(f.d.pitch) * 100) * 10;
export const clock = (f: Frame) => {
  const t = Math.floor(f.d.time);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
export const slipping = (f: Frame) => f.d.spin > 0.25;
export const sliding = (f: Frame) => f.d.handbrake && f.hud.speedKmh > 3;

// --------------------------------------------------------------------------------------------- desk and plates

/** The desk's strip, 620 × 172: the panel the meters stand in above, the desk's top below `edge`. */
export const Desk = ({ edge = 118, children, w = 620, h = 172 }: { edge?: number; children: ReactNode; w?: number; h?: number }) => (
  <Board w={w} h={h}>
    <Face>
      <defs>
        <Shade id="cab-panel" stops={[[0, c('panel-2')], [0.1, c('panel')], [1, c('panel')]]} />
        <Shade id="cab-desk" stops={[[0, c('desk-2')], [0.14, c('desk')], [1, c('desk-3')]]} />
      </defs>
      <path d={box(0.5, 0.5, w - 1, h - 1, [12, 12, 7, 7])} fill="url(#cab-panel)" stroke={g('black', 0.7)} strokeWidth={1} />
      <path d={`M0.5,${edge}H${w - 0.5}V${h - 7}Q${w - 0.5},${h - 0.5} ${w - 7},${h - 0.5}H7Q0.5,${h - 0.5} 0.5,${h - 7}Z`} fill="url(#cab-desk)" />
      <path d={`M1,${edge}H${w - 1}`} stroke={g('white', 0.28)} strokeWidth={1.2} />
      <path d={`M10,1.4H${w - 10}`} stroke={g('white', 0.3)} strokeWidth={1.2} />
    </Face>
    {children}
  </Board>
);
export const Screw = ({ x, y, r = 2.4 }: { x: number; y: number; r?: number }) => (
  <g><circle cx={x} cy={y} r={r} fill={c('steel')} stroke={g('black', 0.6)} strokeWidth={0.6} /><path d={`M${x - r * 0.6},${y - r * 0.6}L${x + r * 0.6},${y + r * 0.6}`} stroke={g('black', 0.7)} strokeWidth={0.7} /></g>
);
/** a display let into the panel */
export const Screen = ({ x, y, w, h, fill = c('mon'), rim = 3, r = 2.5 }: { x: number; y: number; w: number; h: number; fill?: string; rim?: number; r?: number }) => (
  <>
    <rect x={x - rim} y={y - rim} width={w + 2 * rim} height={h + 2 * rim} rx={r + 2} fill={g('black', 0.85)} stroke={g('white', 0.12)} strokeWidth={0.8} />
    <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />
  </>
);
/** the red emergency button, a mushroom in its recess */
export const Emergency = ({ x, y, r = 11, label = '緊急' }: { x: number; y: number; r?: number; label?: string }) => (
  <g>
    <rect x={x - r - 5} y={y - r - 4} width={2 * r + 10} height={2 * r + 8} rx={3} fill={g('black', 0.6)} stroke={g('white', 0.1)} strokeWidth={0.8} />
    <circle cx={x} cy={y + 1.4} r={r} fill={g('black', 0.6)} />
    <circle cx={x} cy={y} r={r} fill={c('alarm')} />
    <ellipse cx={x} cy={y - r * 0.42} rx={r * 0.72} ry={r * 0.42} fill={g('white', 0.24)} />
    <Letter x={x} y={y + 3} size={r * 0.72} font="jp" wt={700} color={g('white')} gap={0.1}>{label}</Letter>
  </g>
);
/** where the driver lays the watch */
export const Watch = ({ x, y, r = 14, tone = 'watch' }: { x: number; y: number; r?: number; tone?: string }) => (
  <g>
    <path d={`M${x - r * 0.42},${y - r * 1.36}h${r * 0.84}v${r * 0.5}h${-r * 0.84}Z`} fill={c(tone)} stroke={g('black', 0.5)} strokeWidth={0.7} />
    <circle cx={x} cy={y} r={r} fill={c(tone)} stroke={g('black', 0.5)} strokeWidth={0.8} />
    <path d={`M${x - r * 0.8},${y - r * 0.5}A${r * 0.95},${r * 0.95} 0 0 1 ${x + r * 0.8},${y - r * 0.5}`} fill="none" stroke={g('black', 0.35)} strokeWidth={1.6} />
  </g>
);

// --------------------------------------------------------------------------------------------- lamps with words

/** A lamp with a word on it: dark until `on`. `up`: written from top to bottom. */
export const WordLamp = ({ x, y, w, h, t, on, tone = 'lamp', ink = g('black', 0.86), off = c('lamp-off'), offInk = c('lamp-ink'), size, up, ...s }: { x: number; y: number; w: number; h: number; t: string; on: (f: Frame) => boolean; tone?: string; ink?: string; off?: string; offInk?: string; size: number; up?: boolean } & Partial<LetterProps>) => {
  const word = (color: string) =>
    up ? (
      <>{[...t].map((ch, i) => <Letter key={i} x={x + w / 2} y={y + h / 2 + (i - (t.length - 1) / 2) * size * 1.06 + size * 0.36} size={size} color={color} font="jp" wt={700} {...s}>{ch}</Letter>)}</>
    ) : (
      <Letter x={x + w / 2} y={y + h / 2 + size * 0.36} size={size} color={color} font="jp" wt={700} {...s}>{t}</Letter>
    );
  return (
    <>
      <Face><rect x={x} y={y} width={w} height={h} rx={1.4} fill={off} stroke={g('black', 0.6)} strokeWidth={0.7} />{word(offInk)}</Face>
      <Lamp x={x - 1} y={y - 1} w={w + 2} h={h + 2} on={on}><rect x={x} y={y} width={w} height={h} rx={1.4} fill={c(tone)} />{word(ink)}</Lamp>
    </>
  );
};

/** What the lever says, as a word and its step: 力行 4 / 制動 3 / 切 / 非常 (72 × 20). */
export const NotchWord = ({ x, y, k, w = 72, h = 20, bed = g('black', 0.85) }: { x: number; y: number; k: Notches; w?: number; h?: number; bed?: string }) => {
  // (a lever with ten steps and more needs room for two figures)
  const wide = k.power > 9, s = wide ? Math.min(h * 0.72, w / 3.8) : h * 0.72, base = y + h / 2 + s * 0.36;
  const kinds: [string, string, (n: number) => boolean][] = [['力行', 'go', (n) => n > 0], ['制動', 'brake', (n) => n < 0 && n >= -k.brake], ['切', 'off', (n) => n === 0], ['非常', 'stop', (n) => n < -k.brake]];
  const mid = x + w / 2;
  return (
    <>
      <Face><rect x={x} y={y} width={w} height={h} rx={3} fill={bed} stroke={g('white', 0.14)} strokeWidth={0.8} /></Face>
      {kinds.map(([t, tone, is], i) => (
        <Glow key={t} x={x} y={y} w={w} h={h} level={(f) => (is(notch(f, k)) ? 1 : 0)}>
          <rect x={x + 2} y={y + 2} width={w - 4} height={h - 4} rx={2} fill={c(tone, i === 3 ? 1 : 0.2)} />
          <Letter x={i < 2 ? mid - s * (wide ? 0.78 : 0.62) : mid} y={base} size={s} font="jp" wt={700} color={i === 3 ? g('white') : c(tone)} gap={i < 2 ? 0 : 0.2}>{t}</Letter>
        </Glow>
      ))}
      <Figure x={mid + s * (wide ? 0.4 : 0.5)} y={y} w={s * (wide ? 1.36 : 1)} h={h} size={s * 1.12} anchor="middle" base={0.5 + (s * 0.39) / h} color={c('word')} wt={700} wd={90} value={(f) => { const n = notch(f, k); return n === 0 || n < -k.brake ? '' : String(Math.abs(n)); }} />
    </>
  );
};

// --------------------------------------------------------------------------------------------- the controller

/** What moves a drawn lever: the train's own notch, or a finger's lever (`at`: the notch it is held at). */
const handOf = (k: Notches, at?: () => number) => at ?? ((f: Frame) => notch(f, k));
/** colour of each mark on the plate: JR's (EB red, the last service step orange, the rest white, N green), or the
 * brake steps running from red over orange and yellow to white */
type Tones = 'jr' | 'fade' | 'plain';
const tone = (n: number, k: Notches, tones: Tones) =>
  n < -k.brake ? c('mark-eb')
  : n === 0 ? c('mark-n')
  : n > 0 || tones === 'plain' ? c('mark')
  : tones === 'jr' ? c(n === -k.brake ? 'mark-b8' : 'mark')
  : c(-n >= k.brake - 1 ? 'mark-eb' : -n >= k.brake - 3 ? 'mark-b8' : -n >= k.brake - 5 ? 'mark-y' : 'mark');

/** the left hand's controller: its box, and how far along it each notch stands on a plate with `run` between its ends */
export const LEFT = { w: 170, h: 128, run: 140, at: (v: number, k: Notches, run = 140) => 18 + ((v + k.brake + 1) * run) / (k.brake + 1 + k.power) };
/**
 * The one-handle controller for the left hand: a pistol grip on a bright stalk that moves along its plate, brakes away
 * from the driver (left), power towards them. In a box of 170 × 128 whose top left is (x, y). On the desk it is a size
 * smaller than under a finger: at full power the grip leans over the plate's right end, where the meters begin.
 */
export function LeftLever({ x, y, k, tones = 'jr', run = 113, size = 0.88, at: held }: { x: number; y: number; k: Notches; tones?: Tones; run?: number; size?: number; at?: () => number }) {
  const id = useId(), n = steps(k), py = y + 86;
  const now = useMemo(() => handOf(k, held), [k, held]);
  const hand = useMemo(() => lag(now, 0.05), [now]);
  const at = (v: number) => x + LEFT.at(v, k, run);
  const W = 64, H = 78, cx = x + 15 + run / 2, lean = `translate(${cx} ${py + 20}) skewX(-10) translate(${-cx} ${-py - 20})`;
  return (
    <>
      <Face>
        <g transform={lean}>
          <rect x={x + 3} y={py - 10} width={run + 24} height={44} rx={3} fill={c('plate')} stroke={g('white', 0.18)} strokeWidth={0.8} />
          <rect x={x + 7} y={py - 7} width={run + 16} height={26} rx={1.5} fill="none" stroke={c('mark', 0.85)} strokeWidth={0.9} />
          <rect x={x + 9} y={py + 21.5} width={run + 12} height={9} rx={4} fill={g('black')} />
          {n.map((v) => {
            const wide = v === 0 || v < -k.brake;
            return <rect key={v} x={at(v) - (wide ? 2.9 : 1.6)} y={py + 4} width={wide ? 5.8 : 3.2} height={13} fill={tone(v, k, tones)} />;
          })}
          {n.map((v) => <Letter key={v} x={at(v)} y={py + 1.5} size={6.4} color={c('mark')} wd={84} wt={700}>{v < -k.brake ? 'EB' : v === 0 ? 'N' : Math.abs(v)}</Letter>)}
        </g>
      </Face>
      {n.map((v) => (
        <Glow key={v} x={at(v) - 6} y={py - 7} w={14} h={27} level={(f) => (now(f) === v ? 1 : 0)}>
          <g transform={lean}>
            <rect x={at(v) - 4.2} y={py - 5.5} width={8.4} height={23} rx={1.5} fill={c(v < -k.brake ? 'stop' : v < 0 ? 'brake' : v === 0 ? 'off' : 'go')} />
            <Letter x={at(v)} y={py + 1.5} size={7} color={g('black')} wd={84} wt={800}>{v < -k.brake ? 'E' : v === 0 ? 'N' : Math.abs(v)}</Letter>
          </g>
        </Glow>
      ))}
      <Moving
        x={x - 4} y={py + 28 - H} w={W} h={H} view={`-22 ${-H + 2} ${W} ${H}`} style={{ transformOrigin: '34% 97%' }}
        at={(f) => { const v = hand(f); return `translateX(${Math.round(((LEFT.at(v, k, run) - 18) / W) * 400) / 4}%) rotate(${Math.round((v + k.brake / 2 - k.power / 2) * 5) / 10}deg)`; }}
      >
        <defs>
          <Shade id={`${id}s`} flat stops={[[0, c('steel-3')], [0.35, c('steel')], [0.6, c('steel-2')], [1, c('steel-3')]]} />
          <Shade id={`${id}g`} stops={[[0, c('grip-2')], [0.4, c('grip')], [1, g('black')]]} />
        </defs>
        <g transform={`scale(${size})`}>
          <path d="M-6,0L4,-33H16L6,0Z" fill={`url(#${id}s)`} stroke={g('black', 0.5)} strokeWidth={0.6} />
          <path d="M-13,-62Q-13,-69 -5,-69H22Q31,-69 32,-61L31,-47Q30,-40 23,-40L19,-30H3L-1,-40Q-11,-44 -12,-52Z" fill={`url(#${id}g)`} stroke={g('black', 0.8)} strokeWidth={0.9} />
          <path d="M-9,-66H22Q28,-66 29,-61" fill="none" stroke={g('white', 0.4)} strokeWidth={1.2} strokeLinecap="round" />
          <path d="M-2,-40Q8,-46 22,-41" fill="none" stroke={g('white', 0.14)} strokeWidth={1} />
          <ellipse cx={33} cy={-55} rx={5} ry={7.5} fill={c('steel-2')} stroke={g('black', 0.6)} strokeWidth={0.7} />
          <ellipse cx={34.5} cy={-56} rx={3} ry={5} fill={c('steel')} />
        </g>
      </Moving>
    </>
  );
}

/** both hands' controller: its box, and how far down it each notch stands (the far steps stand closer together) */
export const TEE = {
  w: 132, h: 168,
  at: (v: number, k: Notches) => { const i = v + k.brake + 1, last = k.brake + 1 + k.power, q = 0.17; return 36 + i * ((124 - q * last * last) / last) + q * i * i; },
};
/**
 * The one-handle controller for both hands: a broad black T whose stem moves along a plate with the steps written on
 * both sides, brakes away from the driver (up), power towards them. In a box of 132 × 168.
 */
export function TLever({ x, y, k, tones = 'fade', names, plate = 'black', at }: { x: number; y: number; k: Notches; tones?: Tones; names?: (n: number) => string; plate?: 'black' | 'steel'; at?: () => number }) {
  const id = useId(), n = steps(k), cx = x + 66;
  const row = (v: number) => y + TEE.at(v, k);
  const grow = (v: number) => 0.78 + (0.3 * (v + k.brake + 1)) / (n.length - 1);
  const now = useMemo(() => handOf(k, at), [k, at]);
  const hand = useMemo(() => lag(now, 0.05), [now]);
  const name = names ?? ((v: number) => (v === 0 ? 'N' : notchName(v, k)));
  const lit = (v: number) => c(v < -k.brake ? 'stop' : v < 0 ? 'brake' : v === 0 ? 'off' : 'go');
  const H = 48;
  return (
    <>
      <Face>
        <defs><Shade id={`${id}p`} stops={plate === 'black' ? [[0, c('plate')], [1, c('plate-2')]] : [[0, c('plate')], [0.52, c('plate')], [0.6, c('plate-2')], [1, c('plate-3')]]} /></defs>
        <path d={`M${cx - 35},${y + 27}H${cx + 35}L${cx + 46},${y + 167}H${cx - 46}Z`} fill={`url(#${id}p)`} stroke={g('white', 0.2)} strokeWidth={0.8} />
        <path d={`M${cx - 6},${y + 29}H${cx + 6}L${cx + 9},${y + 167}H${cx - 9}Z`} fill={g('black')} />
        {n.map((v) => {
          const s = grow(v), yy = row(v), w = 12 * s, dark = plate === 'steel' && v >= 0;
          return [-1, 1].map((m) => (
            <g key={`${v}${m}`}>
              <rect x={m < 0 ? cx - 9 * s - w : cx + 9 * s} y={yy - 1.7 * s} width={w} height={(v === 0 || v < -k.brake ? 4.2 : 3.2) * s} fill={tone(v, k, tones)} />
              <Letter x={cx + m * 31 * s} y={yy + 3 * s} size={8 * s} wd={88} wt={700} color={dark ? g('black', 0.85) : v < -k.brake ? c('mark-eb') : c('mark')} font={/[^\x00-\x7f]/.test(name(v)) ? 'jp' : 'display'}>{name(v)}</Letter>
            </g>
          ));
        })}
      </Face>
      {n.map((v) => {
        const s = grow(v), yy = row(v);
        return (
          <Glow key={v} x={cx - 46} y={yy - 6} w={92} h={12} level={(f) => (now(f) === v ? 1 : 0)}>
            {[-1, 1].map((m) => (
              <g key={m}>
                <rect x={cx + m * 31 * s - 10 * s} y={yy - 5 * s} width={20 * s} height={9.6 * s} rx={1.5} fill={lit(v)} />
                <Letter x={cx + m * 31 * s} y={yy + 3 * s} size={8.4 * s} wd={88} wt={800} color={v < -k.brake ? g('white') : g('black')} font={/[^\x00-\x7f]/.test(name(v)) ? 'jp' : 'display'}>{name(v)}</Letter>
              </g>
            ))}
          </Glow>
        );
      })}
      <Moving
        x={x} y={y + 38 - H} w={132} h={H} view={`-66 ${-H + 2} 132 ${H}`} className="mt-lever"
        at={(f) => `translateY(${Math.round(((row(hand(f)) - y - 36) / H) * 1000) / 10}%)`}
      >
        <defs>
          <Shade id={`${id}b`} stops={[[0, c('grip-2')], [0.18, g('white', 0.7)], [0.3, c('grip-2')], [0.62, c('grip')], [1, g('black')]]} />
          <Shade id={`${id}m`} stops={[[0, c('grip-2')], [0.5, c('grip')], [1, g('black')]]} />
        </defs>
        <path d="M-7,1L-8.5,-26H8.5L7,1Z" fill={`url(#${id}m)`} stroke={g('white', 0.16)} strokeWidth={0.7} />
        <rect x={-60} y={-42} width={120} height={14} rx={4.5} fill={`url(#${id}b)`} stroke={g('black', 0.9)} strokeWidth={0.9} />
        <path d="M-13,-44H13L12,-25H-12Z" fill={`url(#${id}m)`} stroke={g('white', 0.22)} strokeWidth={0.8} />
        <path d="M-12,-43H12" stroke={g('white', 0.5)} strokeWidth={1} />
      </Moving>
    </>
  );
}

/** The reverser: a ball on a short lever, 前 切 後 (34 × 62). It stands off while the train is held at the start. */
export function Reverser({ x, y }: { x: number; y: number }) {
  const id = useId();
  const stand = useMemo(() => lag((f) => (f.hud.gear === -1 ? 1 : f.d.hold ? 0 : -1), 0.07), []);
  return (
    <>
      <Face>
        <rect x={x} y={y + 24} width={34} height={36} rx={2.5} fill={c('plate')} stroke={g('white', 0.2)} strokeWidth={0.8} />
        <rect x={x + 5} y={y + 28} width={7} height={28} rx={3.5} fill={g('black')} />
        {(['前', '切', '後'] as const).map((t, i) => <Letter key={t} x={x + 25} y={y + 35 + i * 10.5} size={8} font="jp" wt={700} color={i === 1 ? c('mark-n') : c('mark')}>{t}</Letter>)}
      </Face>
      <Moving x={x - 3} y={y + 5} w={23} h={42} view="-11.5 -37 23 42" at={(f) => `translateY(${Math.round(stand(f) * 240) / 10}%)`}>
        <defs><Spot id={id} at={[0.35, 0.3, 0.8]} stops={[[0, g('white', 0.75)], [0.25, c('grip-2')], [1, g('black')]]} /></defs>
        <path d="M-2.2,1L-3,-24H3L2.2,1Z" fill={c('steel-2')} stroke={g('black', 0.5)} strokeWidth={0.5} />
        <circle cy={-28} r={7.5} fill={`url(#${id})`} stroke={g('black', 0.8)} strokeWidth={0.7} />
      </Moving>
    </>
  );
}

// --------------------------------------------------------------------------------------------- round meters

/** the square black frame a round meter is let into, with its four screws (r = the frame's half side) */
export const Bezel = ({ r = 124, hole = 104 }: { r?: number; hole?: number }) => (
  <g>
    <rect x={-r} y={-r} width={2 * r} height={2 * r} rx={r * 0.13} fill={c('bezel')} stroke={g('black', 0.8)} strokeWidth={2} />
    <path d={`M${-r + 8},${-r + 2}H${r - 8}`} stroke={g('white', 0.24)} strokeWidth={2} />
    <circle r={hole + 5} fill={g('black')} />
    <circle r={hole + 5} fill="none" stroke={g('white', 0.12)} strokeWidth={1.5} />
    {[-1, 1].map((sx) => [-1, 1].map((sy) => <Screw key={`${sx}${sy}`} x={sx * r * 0.8} y={sy * r * 0.8} r={6.5} />))}
  </g>
);
/** a dial's plate, lighter from above */
export const Plate = ({ id, r = 100 }: { id: string; r?: number }) => (
  <>
    <defs><Spot id={id} at={[0.45, 0.28, 0.85]} stops={[[0, c('face-2')], [0.6, c('face')], [1, c('face-3')]]} /></defs>
    <circle r={r} fill={`url(#${id})`} />
  </>
);

/** The pressure gauge every cab of these has: 0–1000 kPa, the brake cylinders' needle and the main reservoir's red one. */
export const PRESSURE: Scale = [[0, -130], [1000, 130]];
export const Pressure = ({ id, k, zone = [780, 890], size = 15, label = '圧力計', hub = 'bow' }: { id: string; k: Notches; zone?: [number, number]; size?: number; label?: string; hub?: 'bow' | 'dot' }) => {
  const bc = useAir(k), a = (v: number) => angleOf(PRESSURE, v);
  return (
    <>
      <Face>
        <Plate id={id} />
        <Band cx={0} cy={0} r0={80} r1={94} a0={a(zone[0])} a1={a(zone[1])} />
        <Graduation scale={PRESSURE} color={c('dial')} steps={[[20, 88, 94, 1], [100, 83, 94, 1.8], [200, 79, 94, 2.8]]} />
        <Numerals r={64} at={marks(PRESSURE, 200)} size={size} color={c('dial')} wd={82} wt={650} />
        <Letter x={0} y={-30} size={11} font="jp" wt={500} color={c('dial', 0.8)}>{label}</Letter>
        <Letter x={58} y={91} size={10.5} color={c('dial')} wd={90}>kPa</Letter>
        {/* the main reservoir's needle stands still */}
        <g transform={`rotate(${a(MAIN)})`}>
          <path d="M-3,0L-1.4,-88H1.4L3,0Z" fill={c('red')} />
          {hub === 'bow' && <path d="M-9,34L9,34L4,-6H-4Z" fill={c('red')} />}
        </g>
      </Face>
      <Needle r={92} w={40} scale={PRESSURE} over={2} value={bc}>
        <path d="M-2.8,30L-1.3,-86H1.3L2.8,30Z" fill={c('needle')} />
        <circle r={17} fill={c('needle')} />
        <circle r={7} fill={c('steel')} />
      </Needle>
    </>
  );
};

// --------------------------------------------------------------------------------------------- monitors

/** The game's three cars from the side, running to the left (`w` wide, `h` high): lamps on the leading one. */
export const ThreeCars = ({ x, y, w, h, body, glass, line = g('white', 0.7) }: { x: number; y: number; w: number; h: number; body: string; glass: string; line?: string }) => {
  const l = w / 3;
  return (
    <g>
      {[0, 1, 2].map((i) => {
        const a = x + i * l + 0.8, b = l - 1.6, nose = h * 0.24;
        return (
          <g key={i}>
            <path d={i === 0 ? `M${a + nose},${y}H${a + b}V${y + h}H${a}V${y + nose * 1.4}Z` : i === 2 ? `M${a},${y}H${a + b - nose}L${a + b},${y + nose * 1.4}V${y + h}H${a}Z` : `M${a},${y}h${b}v${h}h${-b}Z`} fill={body} stroke={line} strokeWidth={0.7} />
            {[0, 1, 2, 3].map((j) => <rect key={j} x={a + b * (0.12 + j * 0.2)} y={y + h * 0.24} width={b * 0.12} height={h * 0.34} fill={glass} />)}
            {[0.2, 0.8].map((j) => <path key={j} d={`M${a + b * j - 3.4},${y + h + 1.4}h6.8`} stroke={line} strokeWidth={1.8} strokeDasharray="2.6 1.6" />)}
          </g>
        );
      })}
      <path d={`M${x + l * 1.36},${y - 0.5}l3.4,-3.6l3.4,3.6M${x + l * 1.36},${y - 4.2}h6.8`} fill="none" stroke={line} strokeWidth={0.8} />
    </g>
  );
};
/** A pair of bars from the middle: braking to the left, driving to the right. */
export const Effort = ({ x, y, w, h, k, go = c('go'), stop = c('brake'), bed = g('white', 0.1) }: { x: number; y: number; w: number; h: number; k: Notches; go?: string; stop?: string; bed?: string }) => (
  <>
    <Face>
      <rect x={x} y={y} width={w} height={h} fill={bed} />
    </Face>
    <Bar x={x} y={y} w={w / 2} h={h} dir="left" value={(f) => Math.max(0, -current(f, k))} color={stop} steps={40} boot={false} />
    <Bar x={x + w / 2} y={y} w={w / 2} h={h} value={(f) => Math.max(0, current(f, k))} color={go} steps={40} boot={false} />
    <Face><path d={`M${x + w / 2},${y - 1.5}v${h + 3}`} stroke={g('white', 0.8)} strokeWidth={0.9} />{[0.125, 0.25, 0.375, 0.625, 0.75, 0.875].map((q) => <path key={q} d={`M${x + w * q},${y}v${h}`} stroke={g('black', 0.55)} strokeWidth={0.8} />)}</Face>
  </>
);

/** Between a phone's controls (228 × 118): the meter as it is, the speed, and the notch in words. */
export const CabCompact = ({ of, k, panel = c('panel'), edge = c('panel-2'), children, digits }: { of: readonly [number, number, number, number]; k: Notches; panel?: string; edge?: string; children: ReactNode; digits: ReactNode }) => (
  <Board w={228} h={118}>
    <Face>
      <path d={box(0.5, 0.5, 227, 117, 9)} fill={panel} stroke={edge} strokeWidth={2} />
      <Screen x={132} y={9} w={88} h={58} rim={2} />
    </Face>
    <Region x={2} y={2} w={125} h={114} of={of} className="mt-clip">{children}</Region>
    {digits}
    <NotchWord x={130} y={75} w={92} h={35} k={k} />
  </Board>
);
