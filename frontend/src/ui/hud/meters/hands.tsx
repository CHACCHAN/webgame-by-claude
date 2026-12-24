import { useId } from 'react';
import { c, Bar, Board, Face, Glow, Moving, Region, type Frame } from './kit';
import { g, Pedal, Shade, type PedalShape } from './cars/console';

/**
 * What the touch screen's controls of several kinds share (`<kind>/hands.tsx`): a pedal before the driver's foot, and
 * the end of a handlebar or a tank's T-bar with the grip that twists and the brake lever before it.
 */

// --------------------------------------------------------------------------------------------- pedals

/** a pedal's arm and the plate it goes down to */
const Arm = ({ x, w, h }: { x: number; w: number; h: number }) => (
  <Face>
    <path d={`M${x - w / 2},0H${x + w / 2}L${x + w * 0.42},${h}H${x - w * 0.42}Z`} fill={c('pedal-2')} stroke={g('black', 0.6)} strokeWidth={0.8} />
    <path d={`M${x - w * 0.3},1V${h}`} stroke={g('white', 0.24)} strokeWidth={1.2} />
  </Face>
);
/** what is under the sole: rubber in broad ribs, aluminium with rubber studs, a plate with a few raised bars, chequered steel */
export type Tread = 'rubber' | 'studs' | 'bars' | 'steel';
const Sole = ({ s, tread }: { s: PedalShape; tread: Tread }) => {
  const rows = (pitch: number, room = 0) => Math.round((s.h - room) / pitch);
  if (tread === 'rubber') {
    const n = rows(8, 10), p = (s.h - 10) / n;
    return (
      <>
        <rect x={s.x + 3} y={s.y + 3.4} width={s.w - 6} height={s.h - 6.6} rx={2} fill={g('black', 0.86)} />
        {Array.from({ length: n }, (_, i) => <rect key={i} x={s.x + 5} y={s.y + 5.4 + i * p} width={s.w - 10} height={p * 0.58} rx={p * 0.2} fill={g('white', 0.17)} />)}
      </>
    );
  }
  if (tread === 'studs') {
    const nx = Math.round(s.w / 13), ny = rows(11);
    return Array.from({ length: nx * ny }, (_, k) => {
      const i = k % nx, j = Math.floor(k / nx), x = s.x + (s.w * (i + 0.5 + (j % 2 ? 0.22 : -0.22))) / nx, y = s.y + 7 + ((s.h - 14) * j) / Math.max(1, ny - 1);
      return <g key={k}><circle cx={x} cy={y} r={2.7} fill={g('black', 0.9)} /><path d={`M${x - 1.5},${y - 1.3}a2.2,2.2 0 0 1 3,0`} fill="none" stroke={g('white', 0.4)} strokeWidth={0.7} /></g>;
    });
  }
  if (tread === 'bars') {
    const n = rows(15);
    return Array.from({ length: n }, (_, i) => <path key={i} d={`M${s.x + s.w * 0.24},${s.y + (s.h * (i + 1)) / (n + 1)}h${s.w * 0.52}`} stroke={g('black', 0.72)} strokeWidth={3} strokeLinecap="round" />);
  }
  const nx = Math.floor((s.w - 4) / 9.5), ny = Math.floor((s.h - 4) / 8), dx = (s.w - nx * 9.5) / 2, dy = (s.h - ny * 8) / 2;
  return Array.from({ length: nx * ny }, (_, k) => {
    const i = k % nx, j = Math.floor(k / nx);
    return <path key={k} d={(i + j) % 2 ? 'M1.4,1.6l6.4,4.6' : 'M1.4,6.2l6.4,-4.6'} transform={`translate(${s.x + dx + i * 9.5} ${s.y + dy + j * 8})`} stroke={g('white', 0.7)} strokeWidth={2.1} strokeLinecap="round" />;
  });
};

const GAS: PedalShape = { x: 13, y: 9, w: 34, h: 78, travel: 9 }, STOP: PedalShape = { x: 8, y: 8, w: 52, h: 32, travel: 7 };
/** the accelerator, a tall plate (60 × 100) */
export const GasPedal = ({ tread, tone }: { tread: Tread; tone?: string }) => (
  <Board w={60} h={100}>
    <Arm x={30} w={12} h={16} />
    <Pedal s={GAS} amount={(f) => f.d.throttle} tone={tone}><Sole s={GAS} tread={tread} /></Pedal>
  </Board>
);
/** the brake, a broad one (68 × 52) */
export const BrakePedal = ({ tread }: { tread: Tread }) => (
  <Board w={68} h={52}>
    <Arm x={34} w={13} h={14} />
    <Pedal s={STOP} amount={(f) => f.d.brake} tone="stop"><Sole s={STOP} tread={tread} /></Pedal>
  </Board>
);

// --------------------------------------------------------------------------------------------- a bar's end

/** the colours of a bar: its metal in shade, light and between, the switch box, the grip's rubber, the opening's light */
export interface BarTones {
  metal: readonly [shade: string, light: string, mid: string];
  box: string;
  rubber: string;
  live: string;
}
const metal = (id: string, [shade, light, mid]: BarTones['metal']) => <Shade id={id} flat stops={[[0, c(shade)], [0.35, c(light)], [0.6, c(mid)], [1, c(shade)]]} />;

/** how far the pattern goes round at full throttle (units) */
const ROLL = 26;
const RUBBER = { x: 16, y: 9, w: 26, h: 62 };
/** The right end of the bar stood upright: the grip rolls as the throttle opens, its opening in the window beside it (60 × 100). */
export const TwistGrip = ({ t }: { t: BarTones }) => {
  const id = useId(), r = RUBBER;
  return (
    <Board w={60} h={100}>
      <Face>
        <defs>{metal(`${id}m`, t.metal)}<Shade id={`${id}r`} flat stops={[[0, g('black', 0.75)], [0.3, g('white', 0.12)], [0.5, g('black', 0)], [1, g('black', 0.8)]]} /></defs>
        {/* the bar and the switch box under the grip */}
        <rect x={24.5} y={72} width={9} height={27.5} fill={`url(#${id}m)`} />
        <rect x={13} y={78} width={32} height={20} rx={4} fill={c(t.box)} stroke={g('black', 0.7)} strokeWidth={1} />
        <path d="M17,79.6H41" stroke={g('white', 0.24)} strokeWidth={1} />
        <rect x={17} y={83.5} width={9} height={10} rx={1.8} fill={c('stop')} stroke={g('black', 0.6)} strokeWidth={0.7} /><circle cx={35} cy={88.5} r={4.6} fill={g('black', 0.6)} stroke={g('white', 0.25)} strokeWidth={0.8} />
        {/* the bar's end */}
        <rect x={19} y={1} width={20} height={8} rx={3} fill={`url(#${id}m)`} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <rect x={52} y={r.y} width={5} height={r.h} rx={2} fill={g('black', 0.6)} stroke={g('white', 0.16)} strokeWidth={0.6} />
      </Face>
      <Region {...r} of={[r.x, r.y, r.w, r.h]} className="mt-window">
        <Face><rect x={r.x} y={r.y} width={r.w} height={r.h} rx={5} fill={c(t.rubber)} /></Face>
        <Moving x={r.x - ROLL} y={r.y} w={r.w + ROLL} h={r.h} at={(f) => `translateX(${Math.round(((f.d.throttle * ROLL) / (r.w + ROLL)) * 200) / 2}%)`}>
          {Array.from({ length: 11 }, (_, i) => Array.from({ length: 13 }, (_, j) => <rect key={`${i}${j}`} x={r.x - ROLL + 1 + i * 5.2} y={r.y + 2 + j * 4.8 + (i % 2) * 2.4} width={2.8} height={3.2} rx={1} fill={g('white', 0.17)} />))}
        </Moving>
        <Face><rect x={r.x} y={r.y} width={r.w} height={r.h} rx={5} fill={`url(#${id}r)`} /></Face>
      </Region>
      <Face><rect x={12.5} y={r.y + r.h - 1.5} width={33} height={5.4} rx={2.4} fill={c(t.rubber)} stroke={g('white', 0.24)} strokeWidth={0.8} /></Face>
      <Bar x={52.6} y={r.y + 0.6} w={3.8} h={r.h - 1.2} dir="up" value={(f) => f.d.throttle} color={c(t.live)} steps={62} boot={false} />
    </Board>
  );
};

const BLADE = 'M47,42Q36,31 33,6';
const pull = (f: Frame) => Math.round(f.d.brake * 25) / 25;
/** The brake lever on its perch, pulled to the grip on the right of it (68 × 52). */
export const HandLever = ({ t }: { t: BarTones }) => {
  const id = useId(), [shade, light] = t.metal;
  return (
    <Board w={68} h={52}>
      <Face>
        <defs>{metal(id, t.metal)}</defs>
        <ellipse cx={22} cy={38} rx={10} ry={9} fill={c(t.box)} stroke={g('black', 0.7)} strokeWidth={1} /><ellipse cx={22} cy={35.6} rx={6.6} ry={5} fill={g('white', 0.16)} />
        <path d="M28,36H58V48H34Z" fill={`url(#${id})`} stroke={g('black', 0.6)} strokeWidth={0.9} />
      </Face>
      <Glow x={18} y={0} w={44} h={50} level={pull}><path d={BLADE} fill="none" stroke={c('stop', 0.45)} strokeWidth={14} strokeLinecap="round" transform="rotate(8 47 42)" /></Glow>
      <Moving x={20} y={0} w={40} h={50} style={{ transformOrigin: '67.5% 84%' }} at={(f) => `rotate(${Math.round(pull(f) * 130) / 10}deg)`}>
        <path d={BLADE} fill="none" stroke={g('black', 0.65)} strokeWidth={9} strokeLinecap="round" />
        <path d={BLADE} fill="none" stroke={c(light)} strokeWidth={7} strokeLinecap="round" />
        <path d="M42.6,36.6Q33.4,26 31.2,6" fill="none" stroke={g('white', 0.7)} strokeWidth={1.5} strokeLinecap="round" />
        <circle cx={33} cy={6} r={4.6} fill={c(light)} stroke={g('black', 0.6)} strokeWidth={0.9} />
        <circle cx={47} cy={42} r={5} fill={c(shade)} stroke={g('black', 0.7)} strokeWidth={0.9} /><path d="M44.6,42h4.8M47,39.6v4.8" stroke={g('black', 0.6)} strokeWidth={1.2} />
      </Moving>
    </Board>
  );
};
