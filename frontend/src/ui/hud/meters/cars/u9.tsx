import { c, Arc, Bar, Board, Face, Figure, Glow, Letter, Moving, Needle, Region, type Frame } from '../kit';
import { marks, type Scale } from '../scale';
import { Icon, Telltale } from '../icons';
import { CAR_SPECS } from '../../../../game/vehicle/carSpecs';
import { peakPowerKw } from '../../../../game/vehicle/stats';
import type { ClusterProps } from '../VehicleCluster';
import { box, g, Shade, Spot, SteeringWheel } from './console';
import { FrontWheel, Prnd, Speed, TwoPedals } from './ev';

/**
 * Yangwang U9 Xtreme: a free-standing screen behind a flat-bottomed wheel with a round hub, violet light behind
 * everything on it; to the driver's right the tall screen of the centre console, here on the page of the four motors:
 * how much each gives, as the simulation divides the drive between the axles. (Sources, and what is estimated:
 * docs/METERS.md.)
 */
const SPEC = CAR_SPECS.u9;
const PEAK = peakPowerKw(SPEC).kw;
const T = { wd: 100, wt: 600 } as const;
/** a motor's output over what one of the four can give */
const front = (f: Frame) => ((f.d.power * SPEC.frontTorqueSplit) / 2 / PEAK) * 4;
const rear = (f: Frame) => ((f.d.power * (1 - SPEC.frontTorqueSplit)) / 2 / PEAK) * 4;
const POWER: Scale = [[0, -130], [2400, 130]];

/** the ball of the g-meter: 1.5 g to the rim */
const GBall = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <>
    <Face>
      {[1, 2 / 3, 1 / 3].map((k) => <circle key={k} cx={x} cy={y} r={r * k} fill={k === 1 ? g('black', 0.35) : 'none'} stroke={c('line')} strokeWidth={k === 1 ? 1.4 : 0.8} />)}
      <path d={`M${x - r},${y}H${x + r}M${x},${y - r}V${y + r}`} stroke={c('line', 0.6)} strokeWidth={0.8} />
      <Letter x={x + r * 0.7} y={y - r * 0.82} size={9} color={c('dim')} {...T}>1.5</Letter>
    </Face>
    <Moving
      x={x - 6} y={y - 6} w={12} h={12}
      at={(f) => {
        // the ball goes where the driver's body is thrown: forward (up) under braking, outwards in a bend
        const k = r / 1.5 / 12, d = Math.hypot(f.d.gLat, f.d.gLong), m = d > 1.5 ? 1.5 / d : 1;
        return `translate(${Math.round(-f.d.gLat * m * k * 200) / 2}%, ${Math.round(f.d.gLong * m * k * 200) / 2}%)`;
      }}
    >
      <circle cx={x} cy={y} r={6} fill={c('live', 0.35)} />
      <circle cx={x} cy={y} r={3.8} fill={c('live')} />
    </Moving>
  </>
);

/** the car from above, nose up, 34 × 72 around (0, 0), with its big wing */
const Body = () => (
  <>
    <path d="M-13,-31Q-9,-36 0,-36Q9,-36 13,-31L16,-16Q14.5,-6 15,4L17,22Q16,33 11,34H-11Q-16,33 -17,22L-15,4Q-14.5,-6 -16,-16Z" fill={c('body')} stroke={c('body-2')} strokeWidth={0.8} />
    <path d="M-9.5,-13Q0,-20 9.5,-13L8.5,8Q0,15 -8.5,8Z" fill={g('black', 0.82)} />
    <path d="M-6,13L-3,27M6,13L3,27M0,15V28" stroke={g('black', 0.45)} strokeWidth={1.3} />
    <path d="M-17,31H17V35.5H-17Z" fill={g('black', 0.85)} />
    <path d="M-11,-31L-5,-25M11,-31L5,-25" stroke={g('white', 0.5)} strokeWidth={1.4} />
  </>
);

/** the four motors round the car */
const Motors = ({ x, y }: { x: number; y: number }) => (
  <>
    <Face>
      <g transform={`translate(${x} ${y})`}>
        {[[-15, 22], [15, 22]].map(([a, b]) => <rect key={a} x={a - 3.4} y={b - 8} width={6.8} height={16} rx={1.6} fill={c('tyre')} stroke={g('white', 0.25)} strokeWidth={0.6} />)}
        {[[-33, -20], [33, -20], [-33, 22], [33, 22]].map(([a, b]) => <rect key={`${a}${b}`} x={a - 5} y={b - 17} width={10} height={34} rx={2} fill={g('black', 0.5)} stroke={c('line')} strokeWidth={0.8} />)}
      </g>
    </Face>
    <FrontWheel x={x - 15} y={y - 20} />
    <FrontWheel x={x + 15} y={y - 20} />
    <Face><g transform={`translate(${x} ${y})`}><Body /></g></Face>
    <Glow x={x - 16} y={y + 28} w={32} h={10} level={(f) => (f.d.brake > 0.05 || f.d.handbrake ? 1 : 0)}>
      <path d={`M${x - 14},${y + 34}H${x + 14}`} stroke={c('stop')} strokeWidth={2.6} strokeLinecap="round" />
    </Glow>
    {([[-33, -20, front], [33, -20, front], [-33, 22, rear], [33, 22, rear]] as const).map(([a, b, v]) => (
      <Bar key={`${a}${b}`} x={x + a - 4} y={y + b - 16} w={8} h={32} dir="up" value={v} color={c('live')} steps={64} />
    ))}
  </>
);

const wheel = (
  <>
    <path d="M-21,-23A31,31 0 0 1 21,-23A31,31 0 0 1 26,15Q24,25.5 14,25.5H-14Q-24,25.5 -26,15A31,31 0 0 1 -21,-23Z" fill="none" stroke={c('wheel')} strokeWidth={6} />
    <path d="M-20,-20A28,28 0 0 1 20,-20" fill="none" stroke={g('white', 0.28)} strokeWidth={1.4} />
    <path d="M-26,-4L-11,-8H11L26,-4L25,4L11,5L8,25H-8L-11,5L-25,4Z" fill={c('wheel-2')} />
    <path d="M-5,17H5L4,23H-4Z" fill={c('stop')} />
    <circle r={12.5} fill={c('wheel')} stroke={g('black', 0.6)} strokeWidth={0.8} />
    <circle r={7.5} fill={g('black', 0.55)} stroke={g('white', 0.15)} strokeWidth={0.7} />
  </>
);

/** the arc of the power, 0 to 2,400 kW, its figure in the middle */
const Power = () => (
  <>
    <Face>
      <Arc cx={0} cy={0} r={43} a0={-130} a1={130} w={7} color={g('black', 0.45)} />
      <Arc cx={0} cy={0} r={47.5} a0={-130} a1={130} w={1} color={c('line')} />
      {marks(POWER, 400).map(({ v, deg }) => <path key={v} d={`M0,${-47}V${-40}`} transform={`rotate(${deg})`} stroke={c('ink', 0.8)} strokeWidth={1.3} />)}
      {marks(POWER, 800).map(({ v, deg }) => { const a = (deg * Math.PI) / 180; return <Letter key={v} x={32 * Math.sin(a)} y={-32 * Math.cos(a) + 3} size={8.4} color={c('dim')} {...T}>{v}</Letter>; })}
      <Letter x={0} y={19} size={9} color={c('dim')} {...T}>kW</Letter>
    </Face>
    <Needle r={50} w={10} scale={POWER} over={0} value={(f) => f.d.power}>
      <path d="M-2,-36L-1.2,-49H1.2L2,-36Z" fill={c('live')} />
      <circle cy={-43} r={3.6} fill={c('live', 0.4)} />
    </Needle>
    <Figure x={-24} y={-9} w={48} h={18} size={20} anchor="middle" base={0.86} wd={92} wt={650} value={(f) => String(Math.round(f.d.power))} />
  </>
);

const Glass = ({ w, h, id }: { w: number; h: number; id: string }) => (
  <Face>
    <defs>
      <Spot id={id} box={[w / 2, h * 0.5, w * 0.6]} stops={[[0, c('ui')], [0.45, c('ui-2')], [1, c('ui-3')]]} />
    </defs>
    <path d={box(0.5, 0.5, w - 1, h - 1, 6)} fill={g('black')} stroke={g('white', 0.24)} strokeWidth={0.9} />
    <path d={box(4, 4, w - 8, h - 8, 3)} fill={`url(#${id})`} />
  </Face>
);

function Full() {
  return (
    <Board w={440} h={222}>
      <Face>
        <defs>
          <Shade id="u9-dash" stops={[[0, c('dash-2')], [0.25, c('dash')], [1, c('dash')]]} />
          <pattern id="u9-weave" width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(64)"><path d="M0,1.2H5" stroke={g('white', 0.13)} strokeWidth={1.2} /></pattern>
        </defs>
        <path d="M0,222V166Q4,132 60,126H316Q334,126 336,146V222Z" fill="url(#u9-dash)" />
        <path d="M0,166Q4,134 60,128L104,148Q84,176 84,222H0Z" fill="url(#u9-weave)" />
        <path d="M104,148Q84,176 84,222" fill="none" stroke={c('ambient')} strokeWidth={1.8} />
      </Face>
      <Region x={0} y={0} w={326} h={148} of={[0, 0, 326, 148]}>
        <Glass w={326} h={148} id="u9-glow" />
        <GBall x={52} y={72} r={38} />
        <Speed x={96} y={38} w={122} h={50} anchor="middle" color={c('ink')} wd={92} wt={650} />
        <Region x={222} y={22} w={100} h={100} of={[-50, -50, 100, 100]}><Power /></Region>
        <Face>
          <Letter x={52} y={22} size={9} color={c('dim')} {...T}>G</Letter>
          <Letter x={157} y={26} size={10} color={c('dim')} {...T}>km/h</Letter>
          <Letter x={272} y={18} size={9} color={c('dim')} {...T}>e-POWER</Letter>
          <path d="M100,100H214" stroke={c('line')} strokeWidth={0.8} />
          <Icon k="slip" x={272} y={128} s={1.1} color={c('line', 0.4)} />
          <Letter x={78} y={134} size={9} anchor="end" color={c('dim')} {...T}>km</Letter>
        </Face>
        <Prnd x={121} y={127} dx={24} size={18} {...T} />
        <Telltale k="slip" x={272} y={128} s={1.1} tone="lamp-amber" />
        <Figure x={14} y={124} w={46} h={12} size={13} base={0.84} anchor="end" {...T} value={(f) => (f.d.trip / 1000).toFixed(1)} />
      </Region>
      <SteeringWheel cx={160} cy={188} r={31} rim={false}>{wheel}</SteeringWheel>
      <TwoPedals x={226} y={162} />
      <Region x={332} y={4} w={108} h={218} of={[0, 0, 108, 218]}>
        <Glass w={108} h={218} id="u9-glow2" />
        <Face>
          <Letter x={54} y={20} size={9.5} color={c('dim')} {...T}>4 MOTORS</Letter>
          <path d="M12,28H96M12,168H96" stroke={c('line')} strokeWidth={0.8} />
          <Letter x={21} y={46} size={8.4} color={c('dim')} {...T}>FL</Letter>
          <Letter x={87} y={46} size={8.4} color={c('dim')} {...T}>FR</Letter>
          <Letter x={21} y={158} size={8.4} color={c('dim')} {...T}>RL</Letter>
          <Letter x={87} y={158} size={8.4} color={c('dim')} {...T}>RR</Letter>
          <Letter x={14} y={184} size={8.4} anchor="start" color={c('dim')} {...T}>FRONT</Letter>
          <Letter x={14} y={202} size={8.4} anchor="start" color={c('dim')} {...T}>REAR</Letter>
          <Letter x={96} y={184} size={7.5} anchor="end" color={c('dim')} {...T}>kW</Letter>
          <Letter x={96} y={202} size={7.5} anchor="end" color={c('dim')} {...T}>kW</Letter>
        </Face>
        <Motors x={54} y={101} />
        <Figure x={42} y={174} w={42} h={12} size={12.5} base={0.86} {...T} value={(f) => String(Math.round(f.d.power * SPEC.frontTorqueSplit))} />
        <Figure x={42} y={192} w={42} h={12} size={12.5} base={0.86} {...T} value={(f) => String(Math.round(f.d.power * (1 - SPEC.frontTorqueSplit)))} />
      </Region>
    </Board>
  );
}

const Compact = () => (
  <Board w={228} h={118}>
    <Glass w={228} h={118} id="u9-glow3" />
    <Speed x={10} y={20} w={108} h={44} color={c('ink')} wd={92} wt={650} />
    <Face><Letter x={117} y={82} size={10} anchor="end" color={c('dim')} {...T}>km/h</Letter></Face>
    <Prnd x={28} y={106} dx={26} size={18} {...T} />
    <Region x={124} y={8} w={100} h={100} of={[-50, -50, 100, 100]}><Power /></Region>
  </Board>
);

export const U9 = ({ touch }: ClusterProps) => (touch ? <Compact /> : <Full />);
