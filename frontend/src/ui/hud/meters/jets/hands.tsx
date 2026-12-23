import type { ReactNode } from 'react';
import { c, Board, Carriage, Face, Glow, Letter, Moving, type Frame } from '../kit';
import { quadrant } from '../levers';
import type { Hands, Lever } from '../parts';
import { box, g } from '../cars/console';
import { MIL, Rivets, Rudders, STOP, Throttles } from './cockpit';
import { Defs as F15Defs, Grip as F15Grip, pad as f15Pad } from './f15';
import { Defs as SuDefs, Lever as SuGrip, pad as suPad, Stick } from './su47';

/**
 * A fighter's controls on a touch screen: the throttle quadrant under the right thumb, both levers as one, standing
 * where they are left, with the stop at military power and the afterburner beyond it; the rudder pedals over the
 * steering pad with the nose wheel they turn between them; the wheel brakes as the type has them: the pedals' upper
 * edges on the F-15, a lever on the stick's grip on the Su-47.
 */

const braked = (f: Frame) => Math.round(Math.max(f.d.brake, f.d.hold || f.d.handbrake ? 1 : 0) * 20) / 20;

/** the rudder pedals (`w` × `h` each) and the nose wheel from above */
const feet = (pad: ReactNode, w: number, h: number): Hands['steer'] => () => (
  <Board w={112} h={54}>
    <Rudders x={34 - w} y={(54 - h) / 2 - 1} w={w} h={h} gap={44} travel={8} pad={pad} />
    <Face><path d="M56,3V17M47,17H65M47,17V21M65,17V21" stroke={c('steel-3')} strokeWidth={3.4} strokeLinecap="round" fill="none" /></Face>
    <Moving x={44} y={14} w={24} h={32} at={(f) => `rotate(${Math.round((f.d.wheel * 180) / Math.PI)}deg)`}>
      <rect x={50} y={17} width={12} height={26} rx={4.4} fill={g('black', 0.92)} stroke={c('steel')} strokeWidth={1.2} />
      <path d="M53,20.4V39.6M56,18.8V41.2M59,20.4V39.6" stroke={g('white', 0.3)} strokeWidth={1} />
    </Moving>
  </Board>
);

// --------------------------------------------------------------------------------------------- throttle

const Q = { w: 88, h: 156, slots: [24, 50] as [number, number], y0: 40, y1: 128 };
const LEN = Q.y1 - Q.y0, MIL_Y = Q.y1 - LEN * STOP;
/** `words`: over the dry power's stop, at it, at the back */
const throttle = (Defs: () => ReactNode, grip: ReactNode, words: { wet: string; stop: string; idle: string }, line: string, jp?: boolean): Lever => {
  const say = (y: number, t: string, color?: string) => <Letter x={86} y={y + 2.8} size={jp ? 6.4 : 7.6} anchor="end" wt={700} wd={84} font={jp ? 'jp' : 'display'} color={color}>{t}</Letter>;
  return {
    w: Q.w, h: Q.h, along: 'y', grip: [-22 / Q.h, 22 / Q.h],
    way: quadrant(Q.y1 / Q.h, MIL_Y / Q.h, Q.y0 / Q.h, MIL),
    draw: ({ at }) => (
      <Board w={Q.w} h={Q.h}>
        <Face>
          <Defs />
          <path d={box(0.5, 0.5, Q.w - 1, Q.h - 1, 6)} fill={c('case')} stroke={g('white', 0.2)} strokeWidth={1} />
          <Rivets at={[[6, 6], [82, 6], [6, 150], [82, 150]]} r={2} />
          <path d={`M59,${MIL_Y}h7`} stroke={c('ink')} strokeWidth={1.6} />
          {say(Q.y0 + 4, words.wet, c(line))}{say(MIL_Y, words.stop)}{say(Q.y1, words.idle)}
          <path d={`M64,${Q.y0 + 12}V${MIL_Y - 6}`} stroke={c(line)} strokeWidth={1.8} strokeDasharray="4 2.4" /><path d={`M64,${MIL_Y + 7}V${Q.y1 - 6}`} stroke={c('ink', 0.5)} strokeWidth={1.1} />
        </Face>
        <Throttles slots={Q.slots} y0={Q.y0} y1={Q.y1} grip={grip} gw={50} gh={46} at={at} />
      </Board>
    ),
  };
};

// --------------------------------------------------------------------------------------------- wheel brakes

/** the F-15's: both pedals' upper edges tip forward under the toes */
const Toes = () => (
  <Board w={72} h={52}>
    {[0, 1].map((k) => (
      <Carriage key={k} x={8 + k * 32} y={8} w={24} h={36} of={[0, 0, 24, 30]} style={{ transformOrigin: '50% 100%' }} at={(f) => `scaleY(${1 - 0.3 * braked(f)})`}>
        <Face>{f15Pad}</Face>
        <Glow x={-3} y={-3} w={30} h={36} level={braked}><rect x={-1} y={-1} width={26} height={32} rx={3.4} fill={c('stop', 0.34)} stroke={c('stop')} strokeWidth={1.8} /></Glow>
      </Carriage>
    ))}
  </Board>
);
/** the Su-47's, as on the family's stick: a lever along the grip, squeezed to it by the fingers */
const Squeeze = () => (
  <Board w={72} h={86}>
    <Face><SuDefs /></Face>
    <Glow x={4} y={26} w={34} h={48} level={braked}><path d="M27,34C20,44 19,54 22,68" fill="none" stroke={c('stop', 0.6)} strokeWidth={12} strokeLinecap="round" /></Glow>
    <Moving x={4} y={26} w={34} h={48} style={{ transformOrigin: '68% 10%' }} at={(f) => `rotate(${Math.round(16 - 16 * braked(f))}deg)`}>
      <path d="M27,32C20,44 20,54 23,68" fill="none" stroke={g('black', 0.7)} strokeWidth={7} strokeLinecap="round" /><path d="M27,32C20,44 20,54 23,68" fill="none" stroke={c('steel')} strokeWidth={4.8} strokeLinecap="round" />
    </Moving>
    <Face><Stick x={38} y={82} /></Face>
  </Board>
);

// ------------------------------------------------------------------------------------------------------------------

const ask: Hands['ask'] = ([t]) => ({ throttle: t, brake: 0 });
const eagle: Hands = {
  steer: feet(f15Pad, 24, 30), brake: Toes, ask,
  levers: [throttle(F15Defs, <><F15Grip k={-1} /><F15Grip k={1} /></>, { wet: 'A/B', stop: 'MIL', idle: 'IDLE' }, 'warn')],
};
export const hands = {
  f15j: eagle,
  f15c: eagle,
  su47: {
    steer: feet(suPad, 30, 36), brake: Squeeze, ask,
    levers: [throttle(SuDefs, <><SuGrip k={-1} /><SuGrip k={1} /></>, { wet: 'ФОРС', stop: 'МАКС', idle: 'МГ' }, 'band', true)],
  },
} satisfies Record<string, Hands>;
