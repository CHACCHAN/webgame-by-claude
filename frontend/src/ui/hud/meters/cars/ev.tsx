import { c, Face, Figure, Glow, Letter, Moving, type Frame, type LetterProps } from '../kit';
import { g, kmh, Pedal } from './console';

/** What the three electric cars' screens share: the selector's letters, the pedals, the car seen from above. */

/** the selector: P held on the grid or parked, R, N, D */
export const selector = (f: Frame) =>
  f.hud.gear === -1 ? 'R' : f.d.hold || (f.d.handbrake && f.hud.speedKmh < 1) ? 'P' : f.hud.gear === 0 ? 'N' : 'D';

/** P R N D in a row (`dx`) or a column (`dy`): all four stand there dim, the one engaged is lit. */
export function Prnd({ x, y, dx = 0, dy = 0, size, dim = c('dim'), lit = c('ink'), ...s }: { x: number; y: number; dx?: number; dy?: number; dim?: string; lit?: string } & Omit<LetterProps, 'x' | 'y' | 'children' | 'color'>) {
  return (
    <>
      <Face>{[...'PRND'].map((t, i) => <Letter key={t} x={x + i * dx} y={y + i * dy} size={size} color={dim} {...s}>{t}</Letter>)}</Face>
      {[...'PRND'].map((t, i) => (
        <Glow key={t} x={x + i * dx - size * 0.5} y={y + i * dy - size} w={size} h={size * 1.2} level={(f) => (selector(f) === t ? 1 : 0)}>
          <Letter x={x + i * dx} y={y + i * dy} size={size} color={lit} {...s} wt={800}>{t}</Letter>
        </Glow>
      ))}
    </>
  );
}

/** Two flat pedals in a box of about 58 × 56. */
export const TwoPedals = ({ x, y }: { x: number; y: number }) => (
  <>
    <Pedal s={{ x, y: y + 12, w: 30, h: 21, travel: 13 }} amount={(f) => f.d.brake} tone="stop" />
    <Pedal s={{ x: x + 40, y: y + 2, w: 15, h: 40, travel: 10 }} amount={(f) => f.d.throttle} />
  </>
);

/** The speed as one big figure of type. */
export const Speed = ({ x, y, w, h, ...s }: { x: number; y: number; w: number; h: number } & Omit<LetterProps, 'x' | 'y' | 'children' | 'size'>) => (
  <Figure x={x} y={y} w={w} h={h} size={h / 0.72} base={0.985} value={kmh} {...s} />
);

/** A front wheel seen from above: it turns as the car's do. */
export const FrontWheel = ({ x, y, w = 6, l = 16 }: { x: number; y: number; w?: number; l?: number }) => (
  <Moving x={x - l / 2} y={y - l / 2} w={l} h={l} view={`${-l / 2} ${-l / 2} ${l} ${l}`} at={(f) => `rotate(${Math.round((f.d.wheel * 180) / Math.PI)}deg)`}>
    <rect x={-w / 2} y={-l / 2} width={w} height={l} rx={1.6} fill={c('tyre')} stroke={g('white', 0.25)} strokeWidth={0.6} />
  </Moving>
);
