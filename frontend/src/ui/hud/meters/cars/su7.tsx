import { c, Bar, Board, Face, Figure, Glow, Letter, Region, Reveal, type Frame } from '../kit';
import { CAR_SPECS } from '../../../../game/vehicle/carSpecs';
import { peakPowerKw } from '../../../../game/vehicle/stats';
import type { ClusterProps } from '../VehicleCluster';
import { box, g, Shade, Spot, SteeringWheel } from './console';
import { FrontWheel, Prnd, selector, Speed, TwoPedals } from './ev';

/**
 * Xiaomi SU7 Max: the speed stands in the wide head-up display on the windscreen; under it, turned up out of the
 * dash, a low black screen whose red light comes from below, the selector between two brackets with a level in each:
 * left what the brakes take, right what the motors give. Beside it the edge of the big centre screen with the car
 * from above. A flat-bottomed wheel with its two round buttons. (Sources, and what is estimated: docs/METERS.md.)
 */
const PEAK = peakPowerKw(CAR_SPECS.su7).kw;
const share = (f: Frame) => f.d.power / PEAK;
const slowing = (f: Frame) => (f.hud.speedKmh > 1 ? f.d.brake : 0);
const T = { wd: 104, wt: 560 } as const;
/** the head-up display's line on the road */
const GROUND = 'M44,73Q220,64 396,73';

const wheel = (
  <>
    <path d="M-20,-24.5A31.5,31.5 0 0 1 20,-24.5A31,31 0 0 1 26,16Q23,26 13,26H-13Q-23,26 -26,16A31,31 0 0 1 -20,-24.5Z" fill="none" stroke={c('wheel')} strokeWidth={6} />
    <path d="M-19,-21.5A28,28 0 0 1 19,-21.5" fill="none" stroke={g('white', 0.3)} strokeWidth={1.4} />
    <path d="M-26,-5L-10,-7H10L26,-5V2L10,5H-10L-26,2Z" fill={c('wheel-2')} />
    <path d="M-4.5,8L-6.5,25H6.5L4.5,8Z" fill={c('wheel-2')} />
    <path d="M-3.6,19L-4.2,25H4.2L3.6,19Z" fill={g('white', 0.5)} />
    <path d="M-12,-3Q-12,-11 0,-11Q12,-11 12,-3V2Q11,11 0,11Q-11,11 -12,2Z" fill={c('wheel')} stroke={g('black', 0.55)} strokeWidth={0.8} />
    <circle cx={-17.5} cy={9.5} r={3} fill={g('black', 0.8)} stroke={g('white', 0.7)} strokeWidth={0.9} />
    <circle cx={17.5} cy={9.5} r={3} fill={g('black', 0.8)} stroke={c('stop')} strokeWidth={1.1} />
  </>
);

/** one of the two brackets, and the level standing in it */
const Bracket = ({ x, y, h, side, level, color, boot }: { x: number; y: number; h: number; side: -1 | 1; level: (f: Frame) => number; color: string; boot?: boolean }) => (
  <>
    <Face>
      <path d={`M${x - side * 7},${y}Q${x + side * 7},${y + h / 2} ${x - side * 7},${y + h}`} fill="none" stroke={c('ink')} strokeWidth={1.5} />
      <path d={`M${x - side * 14},${y + 6}V${y + h - 6}M${x - side * 17},${y + 6}h6M${x - side * 17},${y + h - 6}h6M${x - side * 16},${y + h / 2}h4`} stroke={c('ink', 0.4)} strokeWidth={0.8} />
    </Face>
    <Bar x={x - side * 14 - 2.5} y={y + 6} w={5} h={h - 12} dir="up" value={level} color={color} steps={60} boot={boot} />
  </>
);

/** the low screen (`w` × `h`): black, red light rising from its lower edge */
const Low = ({ w, h, id }: { w: number; h: number; id: string }) => (
  <Face>
    <defs>
      <Spot id={id} box={[w / 2, h * 1.15, w * 0.42]} stops={[[0, c('glow')], [0.5, c('glow', 0.42)], [1, c('glow', 0)]]} />
    </defs>
    <path d={box(0.5, 0.5, w - 1, h - 1, [5, 5, 12, 12])} fill={g('black')} stroke={g('white', 0.2)} strokeWidth={0.9} />
    <path d={box(3, 3, w - 6, h - 6, [3, 3, 9, 9])} fill={`url(#${id})`} />
  </Face>
);

/** the car from above, nose up, 40 × 88 around (0, 0) */
const Car = ({ x, y }: { x: number; y: number }) => (
  <>
    <Face>
      {[[-17, 27], [17, 27]].map(([a, b]) => <rect key={a} x={x + a - 3.5} y={y + b - 9} width={7} height={18} rx={1.8} fill={c('tyre')} />)}
    </Face>
    <FrontWheel x={x - 17} y={y - 26} w={7} l={18} />
    <FrontWheel x={x + 17} y={y - 26} w={7} l={18} />
    <Face>
      <g transform={`translate(${x} ${y})`}>
        <defs><Shade id="su7-paint" flat stops={[[0, c('body-2')], [0.3, c('body')], [0.7, c('body')], [1, c('body-2')]]} /></defs>
        <path d="M-17,-33Q-15,-44 0,-44.5Q15,-44 17,-33L18,-12L17.5,28Q17,43 9,44H-9Q-17,43 -17.5,28L-18,-12Z" fill="url(#su7-paint)" />
        <path d="M-13.5,-19Q0,-28 13.5,-19L12.5,24Q0,31 -12.5,24Z" fill={g('black', 0.86)} />
        <path d="M-12.5,-12Q0,-19 12.5,-12M-12,16Q0,21 12,16" fill="none" stroke={g('white', 0.14)} strokeWidth={0.9} />
        <path d="M-14.5,-38.5L-9,-41.5M14.5,-38.5L9,-41.5" stroke={g('white', 0.9)} strokeWidth={1.8} strokeLinecap="round" />
        <path d="M-15,41H15" stroke={c('lamp-off')} strokeWidth={1.8} strokeLinecap="round" />
      </g>
    </Face>
    <Glow x={x - 18} y={y + 36} w={36} h={12} level={(f) => (f.d.brake > 0.05 || f.d.handbrake ? 1 : f.d.lamps ? 0.4 : 0)}>
      <path d={`M${x - 15},${y + 41}H${x + 15}`} stroke={c('stop')} strokeWidth={2.6} strokeLinecap="round" />
      <path d={`M${x - 15},${y + 43}H${x + 15}`} stroke={c('stop', 0.35)} strokeWidth={6} strokeLinecap="round" />
    </Glow>
  </>
);

function Full() {
  return (
    <Board w={440} h={230}>
      <Face>
        <defs>
          <Shade id="su7-dash" stops={[[0, c('dash-2')], [0.3, c('dash')], [1, c('dash')]]} />
          <Shade id="su7-air" stops={[[0, c('air', 0.42)], [1, c('air', 0.72)]]} />
        </defs>
        {/* the windscreen's foot, dark behind the head-up figures */}
        <path d="M14,0H426Q440,0 440,12V104H0V12Q0,0 14,0Z" fill="url(#su7-air)" />
        <path d="M0,100Q60,82 160,80Q300,80 440,96V221Q440,230 431,230H9Q0,230 0,221Z" fill="url(#su7-dash)" />
        <path d="M0,101Q60,83 160,81Q300,81 440,97" fill="none" stroke={g('white', 0.4)} strokeWidth={1.3} />
        <path d="M0,166Q150,152 306,158" fill="none" stroke={g('black', 0.4)} strokeWidth={1.4} />
        <path d="M0,168.5Q150,154.5 306,160.5" fill="none" stroke={c('ambient', 0.9)} strokeWidth={1.3} />
        {/* the head-up display's ground line */}
        <path d={GROUND} fill="none" stroke={c('live', 0.3)} strokeWidth={2.2} strokeLinecap="round" />
        <Letter x={300} y={56} size={13} anchor="start" color={c('hud')} {...T}>km/h</Letter>
      </Face>
      {/* (it fills with the power) */}
      <Reveal x={40} y={62} w={360} h={14} value={share}><path d={GROUND} fill="none" stroke={c('live')} strokeWidth={2.6} strokeLinecap="round" /></Reveal>
      <Speed x={160} y={12} w={132} h={48} color={c('hud')} wd={98} wt={600} />
      <Figure x={84} y={22} w={34} h={34} size={40} anchor="middle" base={0.92} color={c('live')} {...T} value={selector} />
      <Region x={16} y={89} w={284} h={66} of={[0, 0, 284, 66]}>
        <Low w={284} h={66} id="su7-red" />
        <Bracket x={104} y={9} h={48} side={-1} level={slowing} color={c('regen')} />
        <Bracket x={180} y={9} h={48} side={1} level={share} color={c('ink')} />
        <Face>
          <Letter x={20} y={27} size={8.5} anchor="start" color={c('ink', 0.6)} {...T}>TRIP</Letter>
          <Letter x={264} y={27} size={8.5} anchor="end" color={c('ink', 0.6)} {...T}>POWER</Letter>
          <Letter x={62} y={44} size={8.5} anchor="start" color={c('ink', 0.6)} {...T}>km</Letter>
          <Letter x={264} y={44} size={8.5} anchor="end" color={c('ink', 0.6)} {...T}>kW</Letter>
        </Face>
        <Figure x={18} y={33} w={40} h={14} size={15} base={0.8} {...T} value={(f) => (f.d.trip / 1000).toFixed(1)} />
        <Figure x={204} y={33} w={42} h={14} size={15} base={0.8} {...T} value={(f) => String(Math.round(f.d.power))} />
        <Figure x={127} y={16} w={30} h={34} size={38} anchor="middle" base={0.9} {...T} value={selector} />
      </Region>
      <SteeringWheel cx={130} cy={196} r={31} rim={false}>{wheel}</SteeringWheel>
      <TwoPedals x={196} y={172} />
      {/* the edge of the centre screen */}
      <Region x={312} y={88} w={124} h={138} of={[0, 0, 124, 138]}>
        <Face>
          <path d={box(0.5, 0.5, 123, 137, 5)} fill={g('black', 0.95)} stroke={g('white', 0.3)} strokeWidth={0.9} />
          <path d={box(5, 5, 114, 128, 2)} fill={c('ui')} />
          <path d={box(9, 9, 70, 106, 5)} fill={c('card')} />
          <path d={box(84, 9, 31, 106, 5)} fill={c('card')} />
          <path d={`M12,124h22M90,124h22`} stroke={c('dim', 0.5)} strokeWidth={2} strokeLinecap="round" />
        </Face>
        <Car x={44} y={62} />
        <Prnd x={99.5} y={33} dy={24} size={15} {...T} dim={c('dim', 0.8)} lit={c('ui-ink')} />
      </Region>
    </Board>
  );
}

const Compact = () => (
  <Board w={228} h={118}>
    <Low w={228} h={118} id="su7-red2" />
    <Bracket x={26} y={14} h={80} side={-1} level={slowing} color={c('regen')} />
    <Bracket x={202} y={14} h={80} side={1} level={share} color={c('ink')} />
    <Speed x={52} y={24} w={118} h={48} anchor="middle" wd={96} wt={600} />
    <Face>
      <Letter x={150} y={96} size={11} color={c('ink', 0.6)} {...T}>km/h</Letter>
    </Face>
    <Figure x={74} y={78} w={34} h={24} size={26} anchor="middle" base={0.86} color={c('live')} {...T} value={selector} />
  </Board>
);

export const Su7 = ({ touch }: ClusterProps) => (touch ? <Compact /> : <Full />);
