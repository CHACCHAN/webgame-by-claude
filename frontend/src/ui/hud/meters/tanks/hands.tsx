import { useId, type ReactNode } from 'react';
import { c, Board, Face, Glow, Letter, Moving, Reveal, type Frame } from '../kit';
import { BrakePedal, GasPedal, HandLever, TwistGrip, type BarTones, type Tread } from '../hands';
import type { Hands } from '../parts';
import { arc } from '../scale';
import { g, Shade, SteeringWheel } from '../cars/console';
import { Defs as Leo, Yoke } from './leopard';
import { Defs as M1, Handlebar as M1Bar } from './m1a2';
import { laid, loading } from './station';
import { Defs as T14, Wheel } from './t14';
import { Defs as T10, Handlebar as T10Bar } from './type10';
import { wheel as t16 } from './type16';

/**
 * A tank driver's controls as a touch screen's buttons: what that tank is steered with (a T-bar, a yoke, a wheel), its
 * accelerator and brake where they are (on the bar's right grip, or under the feet), the parking brake's pull handle.
 */

const on = (f: Frame) => (f.d.handbrake || f.d.hold ? 1 : 0);
/** the parking brake: a handle pulled out of the panel while it holds */
const Parking = () => {
  const id = useId();
  const mark = (color: string) => (
    <g fill="none" stroke={color} strokeWidth={2}>
      <circle cx={21} cy={20} r={8.6} /><path d={`${arc(21, 20, 12.8, 42, 138)}${arc(21, 20, 12.8, 222, 318)}`} strokeLinecap="round" />
      <Letter x={21} y={24.4} size={12.4} wt={750} color={color}>P</Letter>
    </g>
  );
  return (
    <Board w={92} h={40}>
      <Face>
        <defs><Shade id={id} stops={[[0, c('steel')], [0.4, c('steel-2')], [1, c('steel-3')]]} /></defs>
        <rect x={1} y={1} width={90} height={38} rx={5} fill={g('black', 0.62)} stroke={g('white', 0.22)} strokeWidth={0.9} />
        {mark(g('white', 0.62))}
        <circle cx={64} cy={20} r={13} fill={g('black', 0.7)} stroke={g('white', 0.2)} strokeWidth={1} /><circle cx={64} cy={20} r={5.4} fill={`url(#${id})`} />
      </Face>
      <Glow x={2} y={2} w={88} h={36} level={on}>{mark(c('stop'))}<circle cx={64} cy={20} r={15} fill={c('stop', 0.4)} /></Glow>
      {/* (it comes towards the eye: larger, and off its shadow) */}
      <Moving x={40} y={6} w={48} h={28} at={(f) => (on(f) ? 'translateY(7%) scale(1.16)' : 'none')}>
        <rect x={43} y={16.4} width={42} height={12} rx={6} fill={g('black', 0.5)} />
        <rect x={43} y={13.6} width={42} height={12} rx={6} fill={c('stop')} stroke={g('black', 0.75)} strokeWidth={1} />
        <path d="M48.5,16H79.5" stroke={g('white', 0.55)} strokeWidth={1.5} strokeLinecap="round" />
      </Moving>
    </Board>
  );
};

const reticle = (color: string) => (
  <g fill="none" stroke={color} strokeWidth={2} strokeLinecap="round">
    <circle cx={22} cy={22} r={13.6} /><path d="M22,3.5V15M22,29V40.5M3.5,22H15M29,22H40.5" /><circle cx={22} cy={22} r={1.4} fill={color} stroke="none" />
  </g>
);
/** the gunner's sight: its mark is green while the gun lies on the line of sight with a round in it */
const Sight = () => (
  <Board w={44} h={44}>
    <Face>{reticle(g('white', 0.8))}</Face>
    <Glow x={0} y={0} w={44} h={44} level={(f) => (laid(f) ? 1 : 0)}><circle cx={22} cy={22} r={13.6} fill={c('go', 0.16)} />{reticle(c('go'))}</Glow>
  </Board>
);
/** a long-rod round, nose to the right: steel base, case, sabot, rod */
const ROUND = [
  ['M4,12.4H13V31.6H4Z', 'steel'], ['M13,13H54L58,15.4V28.6L54,31H13Z', 'round'], ['M58,16.6L65,18.6L70,15.6H73.6V28.4H70L65,25.4L58,27.4Z', 'steel-2'], ['M73.6,20.2H84L90.5,22L84,23.8H73.6Z', 'steel'],
] as const;
/** the trigger: the round that is in the gun, or as much of it as has been loaded */
const Fire = () => (
  <Board w={94} h={44}>
    <Face>{ROUND.map(([d]) => <path key={d} d={d} fill={g('black', 0.45)} stroke={g('white', 0.4)} strokeWidth={1} strokeLinejoin="round" />)}</Face>
    <Reveal x={2} y={10} w={90} h={24} value={loading} steps={60} boot={false}>
      {ROUND.map(([d, tone]) => <path key={d} d={d} fill={c(tone)} stroke={g('black', 0.7)} strokeWidth={0.9} strokeLinejoin="round" />)}
      <path d="M6,15H52M60,19L64,20" stroke={g('white', 0.6)} strokeWidth={1.6} strokeLinecap="round" />
    </Reveal>
  </Board>
);
const GUN = { side: Parking, sight: Sight, fire: Fire };

const steered = (w: number, h: number, Defs: (() => ReactNode) | null, what: ReactNode): Hands['steer'] => () => (
  <Board w={w} h={h}>{Defs && <Face><Defs /></Face>}{what}</Board>
);
const T: BarTones = { metal: ['steel-3', 'steel', 'steel-2'], box: 'grip-2', rubber: 'grip', live: 'go' };
const Grip = () => <TwistGrip t={T} />;
const pedal = (tread: Tread) => () => <GasPedal tread={tread} tone="go" />;
const brake = (tread: Tread) => () => <BrakePedal tread={tread} />;

export const hands = {
  type10: { steer: steered(222, 92, T10, <T10Bar x={111} y={44} />), gas: Grip, brake: () => <HandLever t={T} />, ...GUN },
  type16: { steer: steered(160, 160, null, <SteeringWheel cx={80} cy={80} r={78} w={7.5}>{t16}</SteeringWheel>), gas: pedal('rubber'), brake: brake('rubber'), ...GUN },
  leopard2a5: { steer: steered(112, 96, Leo, <Yoke x={56} y={51} />), gas: pedal('steel'), brake: brake('steel'), ...GUN },
  m1a2: { steer: steered(230, 92, M1, <M1Bar x={115} y={46} />), gas: Grip, brake: brake('rubber'), ...GUN },
  t14: { steer: steered(120, 84, T14, <Wheel x={60} y={44} />), gas: pedal('bars'), brake: brake('bars'), ...GUN },
} satisfies Record<string, Hands>;
