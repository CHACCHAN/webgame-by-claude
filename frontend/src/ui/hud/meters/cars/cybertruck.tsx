import { useRef } from 'react';
import { c, Bar, Board, Face, Figure, Glow, Letter, Moving, Region, Trace, type Frame } from '../kit';
import { CAR_SPECS } from '../../../../game/vehicle/carSpecs';
import { peakPowerKw } from '../../../../game/vehicle/stats';
import type { ClusterProps } from '../VehicleCluster';
import { box, g, Shade, SteeringWheel } from './console';
import { Prnd, selector, Speed, TwoPedals } from './ev';

/**
 * Cybertruck: there is no cluster. The driver has a squared-off wheel over a bare slab, and everything there is to
 * read is on the one big screen beside it: speed and selector at the driver's side, the line that fills with power
 * and with braking, the truck on its road from behind, and an energy card. Light by day, dark at night.
 * (Sources, and what is estimated: docs/METERS.md.)
 */
const PEAK = peakPowerKw(CAR_SPECS.cybertruck).kw;
const share = (f: Frame) => f.d.power / PEAK;
const T = { wd: 96, wt: 600 } as const;

/** the truck from behind, its light bar across the tailgate, on a road that bends as the wheels do */
const Road = ({ x, y }: { x: number; y: number }) => (
  <>
    <Moving
      x={x - 58} y={y - 62} w={116} h={76} style={{ transformOrigin: '50% 80%' }}
      at={(f) => `skewX(${Math.round(-f.d.wheel * 60)}deg)`}
    >
      <path d={`M${x - 14},${y - 60}H${x + 14}L${x + 46},${y + 14}H${x - 46}Z`} fill={c('road')} />
      <path d={`M${x - 14},${y - 60}L${x - 46},${y + 14}M${x + 14},${y - 60}L${x + 46},${y + 14}`} stroke={c('lane')} strokeWidth={2} />
    </Moving>
    <Face>
      <ellipse cx={x} cy={y + 3} rx={36} ry={5} fill={g('black', 0.35)} />
      <path d={`M${x - 29},${y - 8}h9v11h-9ZM${x + 20},${y - 8}h9v11h-9Z`} fill={c('tyre')} />
      <path d={`M${x - 32},${y - 17}L${x - 27},${y - 27}H${x + 27}L${x + 32},${y - 17}V${y - 6}H${x + 21}L${x + 18},${y - 2}H${x - 18}L${x - 21},${y - 6}H${x - 32}Z`} fill={c('steel')} />
      <path d={`M${x - 27},${y - 27}L${x - 10},${y - 42}H${x + 10}L${x + 27},${y - 27}Z`} fill={c('steel-2')} />
      <path d={`M${x - 21},${y - 28}L${x - 8},${y - 39.5}H${x + 8}L${x + 21},${y - 28}Z`} fill={c('glass')} />
      <path d={`M${x - 32},${y - 17}H${x + 32}V${y - 14.6}H${x - 32}Z`} fill={c('bar-off')} />
    </Face>
    <Glow x={x - 34} y={y - 20} w={68} h={8} level={(f) => (f.d.brake > 0.05 || f.d.handbrake ? 1 : f.d.lamps ? 0.45 : 0)}>
      <path d={`M${x - 32},${y - 17}H${x + 32}V${y - 14.6}H${x - 32}Z`} fill={c('stop')} stroke={c('stop', 0.5)} strokeWidth={2.4} />
    </Glow>
  </>
);

/** the line beside the speed: up with power, down with the brakes */
const PowerLine = ({ x, y, h }: { x: number; y: number; h: number }) => {
  const zero = y + h * 0.72;
  return (
    <>
      <Face>
        <rect x={x} y={y} width={5} height={h} rx={2.5} fill={c('dim', 0.35)} />
        <path d={`M${x - 3},${zero}h11`} stroke={c('ink')} strokeWidth={1.2} />
      </Face>
      <Bar x={x} y={y} w={5} h={h * 0.72} dir="up" color={c('ink')} value={share} />
      <Bar x={x} y={zero} w={5} h={h * 0.28} dir="down" color={c('regen')} value={(f) => (f.hud.speedKmh > 1 ? f.d.brake : 0)} boot={false} />
    </>
  );
};

/** the strip on the screen's edge: the truck is swiped up to drive, down to reverse */
const Strip = ({ x, y, h }: { x: number; y: number; h: number }) => (
  <>
    <Face>
      <rect x={x} y={y} width={17} height={h} rx={8.5} fill={c('card')} stroke={c('dim', 0.4)} strokeWidth={0.8} />
      <path d={`M${x + 5},${y + 9}l3.5,-4 3.5,4M${x + 5},${y + h - 9}l3.5,4 3.5,-4`} fill="none" stroke={c('dim')} strokeWidth={1.4} strokeLinecap="round" />
    </Face>
    <Moving x={x + 2} y={y + h / 2 - 12} w={13} h={24} at={(f) => { const s = selector(f); return `translateY(${s === 'D' ? (-(h / 2 - 25) / 24) * 100 : s === 'R' ? ((h / 2 - 25) / 24) * 100 : 0}%)`; }}>
      <path d={`M${x + 4},${y + h / 2 - 8}L${x + 6},${y + h / 2 - 11.5}H${x + 11}L${x + 13},${y + h / 2 - 8}V${y + h / 2 + 11}H${x + 4}Z`} fill={c('ink')} />
      <path d={`M${x + 5.4},${y + h / 2 - 5}L${x + 7},${y + h / 2 - 8}H${x + 10}L${x + 11.6},${y + h / 2 - 5}ZM${x + 5.4},${y + h / 2 + 1}H${x + 11.6}V${y + h / 2 + 9}H${x + 5.4}Z`} fill={c('card')} />
    </Moving>
  </>
);

const wheel = (
  <>
    <path d={box(-46, -31, 92, 62, [19, 19, 17, 17])} fill="none" stroke={c('wheel')} strokeWidth={10} />
    <path d={box(-50, -35, 100, 70, [22, 22, 20, 20])} fill="none" stroke={g('black', 0.5)} strokeWidth={0.9} />
    <path d="M-34,-34.5H34" stroke={g('white', 0.4)} strokeWidth={1.1} />
    <path d="M-44,-7L-16,-11H16L44,-7V5L15,9H-15L-44,5Z" fill={c('wheel-2')} stroke={g('black', 0.4)} strokeWidth={0.8} />
    <path d={box(-17, -13, 34, 25, 6)} fill={c('wheel')} stroke={g('black', 0.5)} strokeWidth={0.8} />
    <circle cx={-29} r={4.6} fill={c('knob')} stroke={g('black', 0.5)} strokeWidth={0.8} />
    <circle cx={29} r={4.6} fill={c('knob')} stroke={g('black', 0.5)} strokeWidth={0.8} />
    <path d="M0,9V27" stroke={c('wheel-2')} strokeWidth={13} />
  </>
);

const Screen = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <Face>
    <defs><Shade id="ct-ui" stops={[[0, c('ui')], [1, c('ui-2')]]} /></defs>
    <path d={box(x, y, w, h, 5)} fill={g('black', 0.96)} stroke={g('white', 0.2)} strokeWidth={0.8} />
    <path d={box(x + 5, y + 5, w - 10, h - 10, 2)} fill="url(#ct-ui)" />
  </Face>
);

function Full() {
  const X = 150;
  return (
    <Board w={440} h={196}>
      <Face>
        <defs><Shade id="ct-slab" stops={[[0, c('slab')], [1, c('slab-2')]]} /></defs>
        {/* the slab of the dash, folded flat, and the light strip along its edge */}
        <path d="M0,34L22,10H158V196H9Q0,196 0,187Z" fill="url(#ct-slab)" />
        <path d="M0,34L22,10H158" fill="none" stroke={g('white', 0.55)} strokeWidth={1.4} />
        <path d="M0,42L25,16H158" fill="none" stroke={c('strip')} strokeWidth={1.8} />
        <path d="M0,130H158V196H9Q0,196 0,187Z" fill={c('floor')} />
        <path d="M0,130H158" stroke={g('black', 0.6)} strokeWidth={1.6} />
      </Face>
      <SteeringWheel cx={74} cy={76} r={62} rim={false}>{wheel}</SteeringWheel>
      <TwoPedals x={46} y={138} />
      <Screen x={X - 2} y={0} w={292} h={196} />
      <Strip x={X + 8} y={15} h={146} />
      <Prnd x={X + 38} y={26} dx={15} size={12.5} {...T} />
      <PowerLine x={X + 34} y={36} h={124} />
      <Speed x={X + 46} y={38} w={108} h={46} anchor="start" color={c('ink')} wd={92} wt={600} />
      <Road x={X + 98} y={148} />
      <Face>
        <Letter x={X + 98} y={26} size={11} anchor="start" color={c('dim')} {...T}>km/h</Letter>
        <path d={box(X + 164, 12, 116, 92, 6)} fill={c('card')} />
        <Letter x={X + 172} y={26} size={9.5} anchor="start" color={c('dim')} {...T}>POWER</Letter>
        <Letter x={X + 273} y={46} size={9.5} anchor="end" color={c('dim')} {...T}>kW</Letter>
        <path d={`M${X + 172},56.5H${X + 273}M${X + 172},76.5H${X + 273}M${X + 172},96.5H${X + 273}`} stroke={c('dim', 0.35)} strokeWidth={0.7} />
        <path d={box(X + 164, 110, 56, 52, 6)} fill={c('card')} />
        <path d={box(X + 224, 110, 56, 52, 6)} fill={c('card')} />
        <Letter x={X + 192} y={124} size={9} color={c('dim')} {...T}>TRIP km</Letter>
        <Letter x={X + 252} y={124} size={9} color={c('dim')} {...T}>MAX G</Letter>
        {/* the dock */}
        <path d={`M${X + 3},167H${X + 285}V191H${X + 3}Z`} fill={g('black', 0.88)} />
        <path d={`M${X + 120},182.5v-3l3,-4h9l3,4v3zM${X + 122},184.5h2.5M${X + 131},184.5h2.5`} fill="none" stroke={g('white', 0.75)} strokeWidth={1.3} />
        <path d={`M${X + 176},184v-9l7,-1.5v8`} fill="none" stroke={g('white', 0.6)} strokeWidth={1.3} />
        <circle cx={X + 174.2} cy={184} r={1.9} fill={g('white', 0.6)} />
        <circle cx={X + 181.2} cy={181.6} r={1.9} fill={g('white', 0.6)} />
        <path d={`M${X + 222},175h11M${X + 222},179h11M${X + 222},183h11`} stroke={g('white', 0.6)} strokeWidth={1.3} strokeLinecap="round" />
        <Letter x={X + 60} y={183} size={11} color={g('white', 0.85)} {...T}>‹ 21.0 ›</Letter>
      </Face>
      <Figure x={X + 200} y={30} w={56} h={18} size={24} base={0.9} color={c('ink')} wd={92} wt={600} value={(f) => String(Math.round(f.d.power))} />
      <Trace x={X + 172} y={57} w={101} h={39} value={share} color={c('amber')} fill={c('amber', 0.28)} line={1.6} />
      <Figure x={X + 168} y={132} w={48} h={20} size={21} anchor="middle" color={c('ink')} wd={92} wt={600} value={(f) => (f.d.trip / 1000).toFixed(1)} />
      <MaxG x={X + 228} y={132} />
    </Board>
  );
}

/** the most the truck has pulled on this run: in the screen's own words */
function MaxG({ x, y }: { x: number; y: number }) {
  const most = useRef(0);
  return (
    <Figure
      x={x} y={y} w={48} h={20} size={21} anchor="middle" color={c('ink')} wd={92} wt={600}
      value={(f) => {
        most.current = f.hud.countdown > 0 ? 0 : Math.max(most.current, Math.hypot(f.d.gLat, f.d.gLong));
        return most.current.toFixed(2);
      }}
    />
  );
}

const Compact = () => (
  <Board w={228} h={118}>
    <Screen x={0} y={0} w={228} h={118} />
    <Strip x={9} y={11} h={96} />
    <PowerLine x={34} y={14} h={90} />
    <Prnd x={56} y={26} dx={15} size={13} {...T} />
    <Speed x={48} y={40} w={106} h={43} anchor="start" color={c('ink')} wd={92} wt={600} />
    <Face><Letter x={50} y={102} size={11} anchor="start" color={c('dim')} {...T}>km/h</Letter></Face>
    <Region x={157} y={46} w={64} h={52} of={[-48, -62, 96, 78]}><Road x={0} y={0} /></Region>
  </Board>
);

export const Cybertruck = ({ touch }: ClusterProps) => (touch ? <Compact /> : <Full />);
