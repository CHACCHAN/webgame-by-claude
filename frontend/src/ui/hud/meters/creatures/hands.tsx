import { c, Board, Face, Glow, Letter, Moving, Region } from '../kit';
import type { Hands } from '../parts';
import { box, g } from '../cars/console';
import { Bug, Defs, Ground, jp, Slipper, Stove } from './roach';

/**
 * The cockroach's controls on a touch screen, out of the same kitchen as its instruments: the gas ring makes it run, a
 * slipper stops it, spilt oil takes the grip from under its feet, and over the steering pad it runs itself, seen from
 * where a slipper sees it.
 */

const Chased = () => (
  <Board w={176} h={124}>
    <Face>
      <Defs />
      <path d={box(0.5, 0.5, 175, 123, 10)} fill="url(#rc-wood)" stroke={c('wood-3')} strokeWidth={1.4} />
      <path d="M12,2H164" stroke={g('white', 0.6)} strokeWidth={1} strokeLinecap="round" />
    </Face>
    <Region x={5} y={5} w={166} h={114} of={[0, 0, 108, 74.2]} className="mt-cut"><Ground /></Region>
    <Region x={5} y={5} w={166} h={114} of={[-83, -74, 166, 114]} className="mt-cut">
      <Face><ellipse cx={3} cy={8} rx={20} ry={30} fill={g('black', 0.16)} /></Face>
      <Bug />
    </Region>
  </Board>
);
const Gas = () => <Board w={106} h={130}><Face><Defs /></Face><Stove x={0.5} y={0.5} /></Board>;
const Stop = () => (
  <Board w={108} h={88}>
    <Face><Defs /><path d={box(0.5, 0.5, 107, 87, 8)} fill="url(#rc-wood)" stroke={c('wood-3')} strokeWidth={1.4} /></Face>
    <Region x={3} y={3} w={102} h={82} of={[3, -20, 102, 82]} className="mt-cut"><Slipper rest={46} /></Region>
  </Board>
);
/** the salad oil: it tips over, and a pool runs out of it */
const Oil = () => (
  <Board w={128} h={40}>
    <Face><Defs /></Face>
    <Region x={40} y={0} w={92} h={40} of={[0, 0, 92, 40]}>
      <Glow x={26} y={24} w={64} h={16} level={(f) => (f.d.handbrake ? 1 : 0)}>
        <path d="M34,36Q30,29 44,29Q52,25 64,28Q82,26 86,32Q88,38 74,38H42Q35,39 34,36Z" fill={c('gold')} stroke={g('black', 0.5)} strokeWidth={0.8} /><path d="M46,32Q56,29 66,31" fill="none" stroke={g('white', 0.8)} strokeWidth={1.6} strokeLinecap="round" />
      </Glow>
      <Moving x={10} y={1} w={28} h={38} style={{ transformOrigin: '50% 88%' }} at={(f) => `rotate(${f.d.handbrake ? 74 : 0}deg)`}>
        <path d="M20.5,3H27.5V9Q34,13 34,19V34Q34,37 31,37H17Q14,37 14,34V19Q14,13 20.5,9Z" fill={c('gold')} stroke={g('black', 0.65)} strokeWidth={1} />
        <rect x={19.6} y={1.4} width={8.8} height={5} rx={1.4} fill={c('stop')} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <rect x={15} y={19} width={18} height={13} fill={c('dial')} /><Letter x={24} y={29.6} size={11} {...jp} color={c('stop')}>油</Letter>
        <path d="M17,17V21" stroke={g('white', 0.85)} strokeWidth={1.6} strokeLinecap="round" />
      </Moving>
    </Region>
  </Board>
);

export const hands = { roach: { steer: Chased, gas: Gas, brake: Stop, side: Oil } } satisfies Record<string, Hands>;
