import { useId, type ReactNode } from 'react';
import { c, Board, Face, Glow, Letter, Moving } from '../kit';
import type { Hands } from '../parts';
import { arc } from '../scale';
import { BrakePedal, GasPedal, type Tread } from '../hands';
import { box, braked, g, Shade, SteeringWheel, useShift } from './console';
import { spokes as ae86 } from './ae86';
import { spokes as bnr34 } from './bnr34';
import { wheel as cybertruck } from './cybertruck';
import { spokes as fd3s } from './fd3s';
import { spokes as gdb } from './gdb';
import { spokes as jza80 } from './jza80';
import { spokes as s15 } from './s15';
import { wheel as su7 } from './su7';
import { wheel as u9 } from './u9';

/**
 * A car's controls as a touch screen's buttons: the steering wheel of that car, the pedals from the driver's seat, the
 * handbrake between the seats (an electric car's button), and where the player shifts two paddles, ＋ and −.
 */

const wheelOf = (art: ReactNode, r: number, w?: number, rim = true) => () => (
  <Board w={2 * r + 4} h={2 * r + 4}><SteeringWheel cx={r + 2} cy={r + 2} r={r} w={w} rim={rim}>{art}</SteeringWheel></Board>
);

/** the handbrake from the passenger's seat: it comes up on its ratchet as it is pulled */
const Handbrake = () => {
  const id = useId();
  return (
    <Board w={92} h={40}>
      <Face>
        <defs><Shade id={id} stops={[[0, c('wheel')], [0.4, c('wheel-2')], [1, g('black')]]} /></defs>
        <path d="M4,39Q5,27 15,26H29Q38,27 39,39Z" fill={c('well')} stroke={g('white', 0.2)} strokeWidth={0.8} />
        {[0, 1, 2, 3].map((i) => <path key={i} d={`M${10 + i * 6},38V${31 - (i % 2)}`} stroke={g('white', 0.12)} strokeWidth={1.6} />)}
      </Face>
      <Glow x={16} y={0} w={76} h={36} level={(f) => (braked(f) ? 1 : 0)}><path d="M24,31L84,6" stroke={c('stop', 0.4)} strokeWidth={17} strokeLinecap="round" /></Glow>
      <Moving x={14} y={14} w={76} h={22} style={{ transformOrigin: '10% 78%' }} at={(f) => `rotate(${braked(f) ? -20 : 0}deg)`}>
        <path d="M18,28.4L42,25V32L20,34.6Z" fill={c('pedal-2')} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <path d="M40,22.6Q41,20.6 44,20.4L80,18.6Q85,18.6 85,23.4Q85,29.4 80,29.8L45,33Q41,33 40,30.4Z" fill={`url(#${id})`} stroke={g('black', 0.8)} strokeWidth={0.9} />
        <path d="M45,22.6L79,20.8" stroke={g('white', 0.4)} strokeWidth={1.2} strokeLinecap="round" />
        <path d={Array.from({ length: 6 }, (_, i) => `M${49 + i * 5},${31.8 - i * 0.46}v-3.4`).join('')} stroke={g('black', 0.6)} strokeWidth={1.4} />
        <rect x={84.4} y={20.6} width={4} height={6.6} rx={1.8} fill={c('pedal')} stroke={g('black', 0.7)} strokeWidth={0.7} />
      </Moving>
    </Board>
  );
};
/** the electric parking brake: the P in its ring, red while it holds */
const ParkButton = () => {
  const mark = (color: string) => (
    <g fill="none" stroke={color} strokeWidth={2}>
      <circle cx={34} cy={20} r={10} /><path d={`${arc(34, 20, 14.6, 40, 140)}${arc(34, 20, 14.6, 220, 320)}`} strokeLinecap="round" />
      <Letter x={34} y={25} size={14} wt={750} color={color}>P</Letter>
    </g>
  );
  return (
    <Board w={68} h={40}>
      <Face>
        <path d={box(6, 1, 56, 38, 9)} fill={c('wheel-2')} stroke={g('black', 0.7)} strokeWidth={1} />
        <path d="M14,2.4H54" stroke={g('white', 0.34)} strokeWidth={1.1} strokeLinecap="round" />
        {mark(g('white', 0.66))}
      </Face>
      <Glow x={6} y={1} w={56} h={38} level={(f) => (braked(f) ? 1 : 0)}><path d={box(6, 1, 56, 38, 9)} fill={c('stop', 0.3)} />{mark(c('stop'))}</Glow>
    </Board>
  );
};

/** how long a paddle stays pulled after a shift that way (ms) */
const PULL = 170;
/** A paddle behind the wheel: ＋ on the right hand's, − on the left's; it gives as the gearbox takes the gear. */
const Paddle = ({ up }: { up: boolean }) => {
  const id = useId();
  const pulled = useShift(up ? 1 : -1, PULL);
  const m = up ? 1 : -1, x = (v: number) => 24 + m * v;
  return (
    <Board w={48} h={52}>
      <Face>
        <defs><Shade id={id} stops={[[0, c('pedal')], [0.5, c('pedal')], [1, c('pedal-2')]]} /></defs>
      </Face>
      <Moving x={2} y={2} w={44} h={48} at={(f) => (pulled(f) ? 'scale(0.9)' : 'none')}>
        <path d={`M${x(-17)},9Q${x(-17)},4 ${x(-12)},4L${x(8)},5Q${x(19)},8 ${x(18)},24Q${x(17)},42 ${x(6)},47L${x(-12)},45Q${x(-17)},45 ${x(-17)},40Z`} fill={`url(#${id})`} stroke={g('black', 0.7)} strokeWidth={1} />
        <path d={`M${x(-13)},6.4L${x(7)},7.2Q${x(15)},10 ${x(15.4)},21`} fill="none" stroke={g('white', 0.7)} strokeWidth={1.3} strokeLinecap="round" />
        <path d={up ? `M${x(0)},17v17M${x(-8.5)},25.5h17` : `M${24 - 8.5},25.5h17`} stroke={g('black', 0.82)} strokeWidth={4.4} strokeLinecap="round" />
      </Moving>
      <Glow x={2} y={2} w={44} h={48} level={(f) => (pulled(f) ? 1 : 0)}><path d={up ? `M${x(0)},17v17M${x(-8.5)},25.5h17` : `M${24 - 8.5},25.5h17`} stroke={c('live')} strokeWidth={3.6} strokeLinecap="round" /></Glow>
    </Board>
  );
};
const Up = () => <Paddle up />, Down = () => <Paddle up={false} />;

const pedals = (tread: Tread): Pick<Hands, 'gas' | 'brake'> => ({ gas: () => <GasPedal tread={tread} />, brake: () => <BrakePedal tread={tread} /> });
const car = (steer: Hands['steer'], tread: Tread): Hands => ({ steer, ...pedals(tread), side: Handbrake, up: Up, down: Down });
const electric = (steer: Hands['steer']): Hands => ({ steer, ...pedals('bars'), side: ParkButton });
export const hands = {
  hayate: car(wheelOf(ae86, 31), 'rubber'),
  s15: car(wheelOf(s15, 31, 6), 'rubber'),
  shiden: car(wheelOf(fd3s, 31, 5.6), 'rubber'),
  supra: car(wheelOf(jza80, 31, 6.2), 'rubber'),
  raijin: car(wheelOf(gdb, 31, 6), 'rubber'),
  r34: car(wheelOf(bnr34, 31, 6), 'studs'),
  cybertruck: electric(wheelOf(cybertruck, 62, undefined, false)),
  u9: electric(wheelOf(u9, 31, undefined, false)),
  su7: electric(wheelOf(su7, 31, undefined, false)),
} satisfies Record<string, Hands>;
