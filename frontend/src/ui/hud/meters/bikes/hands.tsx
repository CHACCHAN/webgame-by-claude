import { useId, type ReactNode } from 'react';
import { c, Board, Face, Glow, Moving, type Frame } from '../kit';
import { HandLever, TwistGrip, type BarTones } from '../hands';
import type { Hands } from '../parts';
import { g, Shade, useShift } from '../cars/console';
import { Lean } from './controls';
import { EXHAUST as H2 } from './h2';
import { EXHAUST as HAYABUSA } from './hayabusa';
import { CHAMBERS } from './nsr';

/**
 * A motorcycle's controls as a touch screen's buttons: rider and machine over the steering pad, leaning as they lean;
 * the right end of the handlebar stood upright (the bar's end up, the road ahead to the left): the grip that twists
 * and the brake lever that comes to it; the rear brake's pedal; the gear pedal where the player shifts.
 */

const steer = (machine: ReactNode) => () => <Board w={128} h={82}><Lean x={64} y={67} machine={machine} /></Board>;

const T: BarTones = { metal: ['metal-3', 'metal', 'metal-2'], box: 'box', rubber: 'rubber', live: 'live' };
const metal = (id: string) => <Shade id={id} stops={[[0, c('metal-3')], [0.35, c('metal')], [0.6, c('metal-2')], [1, c('metal-3')]]} />;

/** the rear brake under the right boot */
const press = (f: Frame) => Math.round(Math.max(f.d.brake, f.d.handbrake ? 1 : 0) * 20) / 20;
const RearPedal = () => {
  const id = useId();
  return (
    <Board w={88} h={36}>
      <Face>
        <defs>{metal(id)}</defs>
        <rect x={6} y={5} width={17} height={10} rx={4} fill={c('rubber')} stroke={g('white', 0.3)} strokeWidth={0.9} /><path d="M9.5,6.6v6.8M13,6.6v6.8M16.5,6.6v6.8M20,6.6v6.8" stroke={g('white', 0.2)} strokeWidth={1.2} />
        <path d="M10,15L8,27H19L20,15Z" fill={c('metal-3')} stroke={g('black', 0.6)} strokeWidth={0.8} />
      </Face>
      <Glow x={54} y={12} w={32} h={22} level={press}><rect x={56} y={17} width={27} height={14} rx={4} fill={c('stop', 0.5)} /></Glow>
      <Moving x={8} y={4} w={78} h={30} style={{ transformOrigin: '8% 66%' }} at={(f) => `rotate(${press(f) * 7}deg)`}>
        <path d="M14,24Q32,27 44,20T70,18" fill="none" stroke={g('black', 0.65)} strokeWidth={8} strokeLinecap="round" />
        <path d="M14,24Q32,27 44,20T70,18" fill="none" stroke={`url(#${id})`} strokeWidth={6} strokeLinecap="round" />
        <circle cx={14} cy={24} r={4.4} fill={c('metal-2')} stroke={g('black', 0.7)} strokeWidth={0.9} />
        <rect x={57} y={13} width={25} height={9} rx={2} fill={c('metal-3')} stroke={g('black', 0.7)} strokeWidth={0.9} /><path d="M61,13.6v7.6M65,13.6v7.6M69,13.6v7.6M73,13.6v7.6M77,13.6v7.6" stroke={g('white', 0.45)} strokeWidth={1.4} />
      </Moving>
    </Board>
  );
};

/** how long a shift holds the pedal (ms) */
const TOE = 180;
/** the gear pedal before the left boot's toe: lifted for the next gear, pressed down for the one before */
const Toe = ({ up }: { up: boolean }) => {
  const id = useId(), m = up ? -1 : 1, shifting = useShift(up ? 1 : -1, TOE);
  const arrow = `M24,${26 + m * 21}l-8.5,${-m * 9}h17Z`;
  return (
    <Board w={48} h={52}>
      <Face>
        <defs>{metal(id)}</defs>
        <path d={arrow} fill={c('ink', 0.85)} />
      </Face>
      <Glow x={12} y={up ? 2 : 34} w={24} h={16} level={(f) => (shifting(f) ? 1 : 0)}><path d={arrow} fill={c('live')} /></Glow>
      <Moving x={2} y={12} w={44} h={28} at={(f) => (shifting(f) ? `translateY(${m * 13}%)` : 'none')}>
        <path d="M44,33L24,26" stroke={g('black', 0.65)} strokeWidth={8} strokeLinecap="round" /><path d="M44,33L24,26" stroke={`url(#${id})`} strokeWidth={6} strokeLinecap="round" />
        <rect x={6} y={19} width={25} height={13} rx={6} fill={c('rubber')} stroke={g('white', 0.34)} strokeWidth={1} />
        <path d="M11.5,21v9M15.5,21v9M19.5,21v9M23.5,21v9M27,21.6v7.8" stroke={g('white', 0.24)} strokeWidth={1.4} />
      </Moving>
    </Board>
  );
};
const Up = () => <Toe up />, Down = () => <Toe up={false} />;

const bike = (machine: ReactNode): Hands => ({ steer: steer(machine), gas: () => <TwistGrip t={T} />, brake: () => <HandLever t={T} />, side: RearPedal, up: Up, down: Down });
export const hands = { nsr250r: bike(CHAMBERS), ninjah2: bike(H2), hayabusa: bike(HAYABUSA) } satisfies Record<string, Hands>;
