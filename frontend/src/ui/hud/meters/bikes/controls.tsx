import { useId, useRef, type ReactNode } from 'react';
import { c, Bar, Face, Figure, Glow, Layer, Letter, Moving, Region, type Frame } from '../kit';
import { g, Shade } from '../cars/console';
import { arc, band, polar } from '../scale';

/** What a motorcycle's rider works with: the two ends of the handlebar, the lean, the gear pedal's order. */

const deg = (rad: number) => (rad * 180) / Math.PI;

/**
 * One end of the handlebar from the rider's seat, 104 × 66: the grip, its lever (it comes to the grip as it is
 * pulled), the switch box. The right grip twists with the throttle and has the front brake; the left lever is the
 * clutch, pulled while the gearbox changes.
 */
export function Grip({ x, y, side }: { x: number; y: number; side: 'left' | 'right' }) {
  const id = useId(), right = side === 'right';
  const at = (bx: number, by: number, w: number, h: number) => ({ x: right ? x + bx : x + 104 - bx - w, y: y + by, w, h });
  const G = ({ children }: { children: ReactNode }) => <g transform={right ? `translate(${x} ${y})` : `translate(${x + 104} ${y}) scale(-1 1)`}>{children}</g>;
  const pull = (f: Frame) => Math.round((right ? f.d.brake : f.d.shifting ? 1 : 0) * 25) / 25;
  return (
    <>
      <Face>
        <defs>
          <Shade id={`${id}t`} stops={[[0, c('metal')], [0.45, c('metal-2')], [1, c('metal-3')]]} />
          <Shade id={`${id}r`} stops={[[0, g('black', 0.75)], [0.32, g('black', 0)], [0.62, g('black', 0.1)], [1, g('black', 0.8)]]} />
        </defs>
        <G>
          {/* the clip-on and the bar's end */}
          <path d="M0,40H38V47H0Z" fill={`url(#${id}t)`} />
          <rect x={93} y={35} width={9} height={17} rx={2.5} fill={`url(#${id}t)`} stroke={g('black', 0.5)} strokeWidth={0.7} />
          {right && <ellipse cx={13} cy={14} rx={9} ry={8} fill={c('cup')} stroke={g('black', 0.6)} strokeWidth={0.9} />}
          {right && <ellipse cx={13} cy={12.6} rx={6} ry={4.6} fill={g('white', 0.14)} />}
          <path d="M8,22H28V30H8Z" fill={c('metal-3')} />
          <rect x={13} y={30} width={22} height={27} rx={4} fill={c('box')} stroke={g('black', 0.6)} strokeWidth={0.9} />
          <rect x={18} y={35} width={12} height={6} rx={1.6} fill={right ? c('stop') : c('metal-3')} />
          <circle cx={24} cy={49} r={3.6} fill={g('black', 0.55)} stroke={g('white', 0.2)} strokeWidth={0.6} />
        </G>
      </Face>
      {right ? <Rubber {...at(36, 33, 58, 21)} /> : <Layer {...at(36, 33, 58, 21)}><rect {...rect(at(36, 33, 58, 21))} rx={4} fill={c('rubber')} /><Ribs {...at(36, 33, 58, 21)} /></Layer>}
      <Face><G><rect x={36} y={33} width={58} height={21} rx={4} fill={`url(#${id}r)`} /><rect x={36} y={32} width={4} height={23} rx={1.6} fill={c('rubber')} stroke={g('white', 0.12)} strokeWidth={0.5} /></G></Face>
      <Glow {...at(14, 2, 90, 34)} level={pull}>
        <G><path d={LEVER} fill="none" stroke={right ? c('stop') : c('live-2')} strokeWidth={9} strokeLinecap="round" opacity={0.35} transform="rotate(8 22 24)" /></G>
      </Glow>
      <Moving {...at(14, 2, 90, 34)} style={{ transformOrigin: right ? '8.9% 64%' : '91.1% 64%' }} at={(f) => `rotate(${Math.round(pull(f) * (right ? 8 : -8) * 10) / 10}deg)`}>
        <G>
          <path d={LEVER} fill="none" stroke={g('black', 0.6)} strokeWidth={6.4} strokeLinecap="round" />
          <path d={LEVER} fill="none" stroke={c('metal')} strokeWidth={5} strokeLinecap="round" />
          <path d="M30,19.6Q60,15.4 92,13.8" fill="none" stroke={g('white', 0.55)} strokeWidth={1.1} strokeLinecap="round" />
          <circle cx={22} cy={24} r={3.6} fill={c('metal-3')} stroke={g('black', 0.6)} strokeWidth={0.7} />
        </G>
      </Moving>
      {right && (
        <>
          <Face><G><rect x={36} y={58.5} width={58} height={5} rx={1.4} fill={g('black', 0.6)} /></G></Face>
          <Bar {...at(36.6, 59.1, 56.8, 3.8)} value={(f) => f.d.throttle} color={c('live')} steps={58} boot={false} />
        </>
      )}
    </>
  );
}
const LEVER = 'M22,24Q52,16 96,15';
const rect = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x, y: b.y, width: b.w, height: b.h });
const Ribs = ({ x, y, w, h, up = 0 }: { x: number; y: number; w: number; h: number; up?: number }) => (
  <g>
    {Array.from({ length: Math.ceil((h + up) / 4) }, (_, r) =>
      Array.from({ length: 9 }, (_, k) => <rect key={`${r}-${k}`} x={x + 6 + k * (w / 9) + (r % 2) * 3} y={y - up + 1 + r * 4} width={3.6} height={2.2} rx={0.8} fill={g('white', 0.13)} />),
    )}
  </g>
);
/** the throttle's rubber: its pattern rolls towards the rider with the twist */
const Rubber = (b: { x: number; y: number; w: number; h: number }) => (
  <Region {...b} of={[b.x, b.y, b.w, b.h]} className="mt-window">
    <Face><rect {...rect(b)} rx={4} fill={c('rubber')} /></Face>
    <Moving {...b} y={b.y - ROLL} h={b.h + ROLL} at={(f) => `translateY(${Math.round(((f.d.throttle * ROLL) / (b.h + ROLL)) * 200) / 2}%)`}><Ribs {...b} up={ROLL} /></Moving>
  </Region>
);
/** how far the pattern goes round at full throttle (units) */
const ROLL = 24;

/**
 * The lean: rider and machine from behind, tilted as they are over the point where the tyre stands, before a fan of
 * degrees, the figure under the ground (`bare`: without it). In a box of about 88 × 74 at `s` = 1, (x, y) = the tyre's foot.
 */
export function Lean({ x, y, s = 1, machine, bare }: { x: number; y: number; s?: number; machine?: ReactNode; bare?: boolean }) {
  const R = 60 * s, E = 47;
  const tick = (a: number, r0: number, r1: number) => {
    const [x0, y0] = polar(x, y, r0, a), [x1, y1] = polar(x, y, r1, a);
    return `M${x0.toFixed(1)},${y0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}`;
  };
  const fan = band(x, y, 0.1, R + 3 * s, -E - 2, E + 2);
  return (
    <>
      <Face>
        <path d={fan} fill={g('black', bare ? 0.8 : 0.42)} />
        <path d={arc(x, y, R + 1.5 * s, -E, E)} stroke={c('ink', 0.35)} strokeWidth={0.8} fill="none" />
        <path d={[-45, -30, -15, 15, 30, 45].map((a) => tick(a, R - 5.5 * s, R + 1.5 * s)).join('')} stroke={c('ink', 0.85)} strokeWidth={1.3 * s} fill="none" />
        <path d={[-40, -35, -25, -20, -10, -5, 5, 10, 20, 25, 35, 40].map((a) => tick(a, R - 2 * s, R + 1.5 * s)).join('')} stroke={c('ink', 0.5)} strokeWidth={0.8 * s} fill="none" />
        <path d={tick(0, R - 6.5 * s, R + 1.5 * s)} stroke={c('live')} strokeWidth={1.8 * s} />
        <path d={`M${x - 34 * s},${y}H${x + 34 * s}`} stroke={c('ink', 0.6)} strokeWidth={1.1} />
      </Face>
      <Moving
        x={x - 20 * s} y={y - 60 * s} w={40 * s} h={60 * s} view="-20 -60 40 60" style={{ transformOrigin: '50% 100%' }}
        at={(f) => `rotate(${Math.round(-Math.max(-60, Math.min(60, deg(f.d.lean))) * 2) / 2}deg)`}
      >
        <Rider machine={machine} />
      </Moving>
      {!bare && <Figure x={x - 16 * s} y={y + 1.4 * s} w={35 * s} h={11 * s} size={11.5 * s} base={0.9} anchor="middle" color={c('ink')} wd={92} wt={650} value={(f) => `${Math.min(65, Math.round(Math.abs(deg(f.d.lean))))}°`} />}
    </>
  );
}
/** From behind, on the tank: (0, 0) = the tyre's foot, 58 units tall. `machine`: silencers and what else tells it. */
const Rider = ({ machine }: { machine?: ReactNode }) => (
  <>
    <rect x={-4.2} y={-23} width={8.4} height={23} rx={4} fill={c('tyre')} />
    <path d="M-2.6,-20V-3M2.6,-20V-3" stroke={g('white', 0.18)} strokeWidth={0.7} />
    {machine}
    {/* shins and boots, thighs with the knees out */}
    <path d="M-12.6,-30.5L-8.4,-17.5M12.6,-30.5L8.4,-17.5" stroke={c('suit-2')} strokeWidth={4.6} strokeLinecap="round" />
    <path d="M-8.6,-17L-6.4,-15.4M8.6,-17L6.4,-15.4" stroke={g('black')} strokeWidth={4} strokeLinecap="round" />
    <path d="M-4.5,-29.5L-12.4,-31.4M4.5,-29.5L12.4,-31.4" stroke={c('suit')} strokeWidth={5.6} strokeLinecap="round" />
    <circle cx={-13.4} cy={-31} r={1.9} fill={g('black', 0.75)} /><circle cx={13.4} cy={-31} r={1.9} fill={g('black', 0.75)} />
    {/* the seat cowl with the tail lamp */}
    <path d="M-6.4,-31H6.4L8.4,-26.4Q8,-21 4.6,-20H-4.6Q-8,-21 -8.4,-26.4Z" fill={c('body')} stroke={g('black', 0.55)} strokeWidth={0.6} />
    <path d="M-5.6,-29.8H5.6" stroke={g('white', 0.4)} strokeWidth={0.8} />
    <rect x={-5} y={-25.6} width={10} height={3} rx={1.4} fill={c('stop')} />
    {/* arms, back, helmet */}
    <path d="M-8.6,-44L-14,-38.4L-10.6,-34.6M8.6,-44L14,-38.4L10.6,-34.6" fill="none" stroke={c('suit-2')} strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" />
    <path d="M-7.2,-29.6Q-6.4,-35 -10.2,-41.6Q-9.6,-46.6 -4,-48.2H4Q9.6,-46.6 10.2,-41.6Q6.4,-35 7.2,-29.6Q0,-27.8 -7.2,-29.6Z" fill={c('suit')} stroke={g('black', 0.5)} strokeWidth={0.6} />
    <path d="M-9.9,-42.4Q-5,-40 0,-40Q5,-40 9.9,-42.4L9,-45.4Q5,-43.6 0,-43.6Q-5,-43.6 -9,-45.4Z" fill={c('body')} />
    <path d="M-2,-47.6Q0,-45.4 2,-47.6L1.7,-40H-1.7Z" fill={g('black', 0.55)} />
    <ellipse cy={-52} rx={5.7} ry={6.1} fill={c('helmet')} stroke={g('black', 0.6)} strokeWidth={0.6} />
    <path d="M-1.5,-57.8Q0,-58.3 1.5,-57.8L1.3,-46.2H-1.3Z" fill={c('body')} />
    <path d="M-4.4,-54.6Q-3,-57 -1,-57.2" fill="none" stroke={g('white', 0.8)} strokeWidth={0.9} strokeLinecap="round" />
  </>
);
/** A silencer seen from behind (its end and the bore). */
export const Silencer = ({ x, y, r = 3, ry = r }: { x: number; y: number; r?: number; ry?: number }) => (
  <g>
    <ellipse cx={x} cy={y} rx={r} ry={ry} fill={c('metal-2')} stroke={g('black', 0.6)} strokeWidth={0.6} />
    <ellipse cx={x} cy={y} rx={r * 0.5} ry={ry * 0.5} fill={g('black', 0.9)} />
  </g>
);

/** how long a shift holds the pedal (ms) */
const TOE = 170;
/**
 * What the feet work, each about 27 × 46: the gear pedal under the left boot's toe (it goes up for the next gear and
 * down for the one before) and the rear brake under the right one's.
 */
export function Foot({ x, y, side }: { x: number; y: number; side: 'left' | 'right' }) {
  const id = useId(), right = side === 'right';
  const last = useRef({ gear: -9, dir: 0, t0: 0 });
  const G = ({ children }: { children: ReactNode }) => <g transform={right ? `translate(${x} ${y})` : `translate(${x + 27} ${y}) scale(-1 1)`}>{children}</g>;
  const press = (f: Frame) => Math.round(Math.max(f.d.brake, f.d.handbrake ? 1 : 0) * 20) / 20;
  return (
    <>
      <Face>
        <defs><Shade id={id} stops={[[0, c('metal')], [1, c('metal-3')]]} /></defs>
        {/* the footrest */}
        <G>
          <path d="M1,8L6,4L9,20L5,24Z" fill={c('metal-3')} stroke={g('black', 0.5)} strokeWidth={0.6} />
          <rect x={2} y={19} width={9} height={7} rx={3} fill={c('rubber')} stroke={g('white', 0.25)} strokeWidth={0.6} />
        </G>
      </Face>
      <Moving
        x={x} y={y} w={27} h={46} style={{ transformOrigin: right ? '22% 60%' : '78% 60%' }}
        at={(f) => {
          if (right) return `rotate(${press(f) * 14}deg)`;
          const l = last.current;
          if (f.hud.gear !== l.gear) {
            if (l.gear !== -9) (l.dir = Math.sign(f.hud.gear - l.gear)), (l.t0 = f.now);
            l.gear = f.hud.gear;
          }
          const k = l.dir && f.now - l.t0 < TOE ? Math.round(Math.sin(((f.now - l.t0) / TOE) * Math.PI) * 5) / 5 : 0;
          return `rotate(${l.dir * k * 13}deg)`;
        }}
      >
        <G>
          <path d="M6,28L22,33" stroke={g('black', 0.6)} strokeWidth={5} strokeLinecap="round" />
          <path d="M6,28L22,33" stroke={`url(#${id})`} strokeWidth={3.6} strokeLinecap="round" />
          <circle cx={6} cy={28} r={3} fill={c('metal-2')} stroke={g('black', 0.6)} strokeWidth={0.7} />
          <rect x={17} y={29.5} width={9.5} height={6.4} rx={right ? 1.4 : 3.2} fill={c('rubber')} stroke={g('white', 0.35)} strokeWidth={0.7} transform="rotate(14 22 33)" />
        </G>
      </Moving>
      {right && <Glow x={x + 12} y={y + 38} w={15} h={5} level={press}><rect x={x + 13} y={y + 39} width={13} height={2.6} rx={1.3} fill={c('stop')} /></Glow>}
    </>
  );
}

/** The gear pedal's order, 1 N 2 3 4 5 6 from the bottom up, the gear engaged lit. */
export const Order = ({ x, y, h = 62 }: { x: number; y: number; h?: number }) => {
  const names = ['6', '5', '4', '3', '2', 'N', '1'], step = h / names.length;
  return (
    <>
      <Face>
        <rect x={x - 6.5} y={y} width={13} height={h} rx={3} fill={g('black', 0.45)} />
        {names.map((t, i) => <Letter key={t} x={x} y={y + step * (i + 0.5) + 2.9} size={8} color={c('ink', 0.45)} wt={650}>{t}</Letter>)}
      </Face>
      {names.map((t, i) => (
        <Glow key={t} x={x - 6.5} y={y + step * i} w={13} h={step} level={(f) => ((f.hud.gear === 0 ? 'N' : String(f.hud.gear)) === t ? 1 : 0)}>
          <rect x={x - 6.5} y={y + step * i} width={13} height={step} rx={2} fill={c(t === 'N' ? 'lamp-green' : 'live')} />
          <Letter x={x} y={y + step * (i + 0.5) + 2.9} size={8} color={g('black')} wt={800}>{t}</Letter>
        </Glow>
      ))}
    </>
  );
};
