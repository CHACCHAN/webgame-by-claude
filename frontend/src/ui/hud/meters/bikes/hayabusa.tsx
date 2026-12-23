import type { ReactNode } from 'react';
import { c, Band, Board, Face, Graduation, Lamp, Letter, Needle, Numerals, Region, Segments, Still, type Frame } from '../kit';
import { angleOf, marks } from '../scale';
import { HAYABUSA } from '../dials';
import { Icon, telltale, type IconName } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { Compact, g, Readout, Shade, Spot, type Print } from '../cars/console';
import { Foot, Grip, Lean, Order, Silencer } from './controls';

/**
 * GSX1300R (1999): four black dials let into a grey plate with a carbon pattern: fuel, a rev counter with a broad light
 * red band from 11, the speedometer whose last figure is 340 (the first year's), water. Between them the clock, two
 * black knobs and the odometer; round lamp holes about them. White by day; at night the figures and the LCDs are
 * yellow. Red-orange needles. (Sources, and what is estimated: docs/METERS.md.)
 */
const { speed, tach, red } = HAYABUSA;
const N = { wd: 80, wt: 620 } as const;

const Dial = ({ children }: { children?: ReactNode }) => (
  <Face>
    <defs>
      <Shade id="hb-rim" stops={[[0, g('black')], [0.5, c('rim')], [1, c('rim-2')]]} />
      <Spot id="hb-face" at={[0.4, 0.2, 0.9]} stops={[[0, c('face-2')], [0.55, c('face')], [1, c('face')]]} />
    </defs>
    <circle r={107} fill="url(#hb-rim)" />
    <circle r={101} fill={g('black')} />
    <circle r={100} fill="url(#hb-face)" />
    {children}
  </Face>
);
const needle = (
  <>
    <path d="M-2.6,8L-1.9,-84Q0,-87 1.9,-84L2.6,8Z" fill={c('needle')} />
    <circle r={13} fill={c('hub')} stroke={g('white', 0.12)} strokeWidth={1} />
  </>
);
const screws = <><circle cx={-38} cy={-3} r={2.8} fill={c('rim-2')} /><circle cx={38} cy={-3} r={2.8} fill={c('rim-2')} /></>;

export const Tach = () => (
  <>
    <Dial>
      <Band cx={0} cy={0} r0={82} r1={98} a0={angleOf(tach, red)} a1={angleOf(tach, 13)} color={c('band')} />
      <Graduation scale={tach} to={red} steps={[[0.5, 87, 97, 1.8], [1, 80, 97, 3.2]]} />
      <Graduation scale={tach} from={11.5} steps={[[0.5, 84, 98, 1.6]]} color={g('black', 0.6)} />
      <Numerals r={67} at={marks(tach, 1)} size={14.5} {...N} />
      <Letter x={0} y={-28} size={11.5} {...N}>x1000r/min</Letter>
      {screws}
    </Dial>
    <Needle r={92} w={32} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);
const Speedo = () => (
  <>
    <Dial>
      <Graduation scale={speed} steps={[[10, 88, 97, 1.6], [20, 80, 97, 3]]} />
      <Numerals r={66} at={marks(speed, 20, 0, 340)} size={12.6} {...N} />
      <Letter x={0} y={-28} size={11.5} {...N}>km/h</Letter>
      {screws}
    </Dial>
    <Needle r={92} w={32} scale={speed} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

/** the two small gauges at the ends (they stand still): needle from one side, the scale's bow on the other */
const Small = ({ ends, flip, icon, deg }: { ends: [string, string]; flip?: boolean; icon: IconName; deg: number }) => {
  const m = flip ? -1 : 1;
  return (
    <Dial>
      <path d={`M${m * 8},-62Q${m * 52},0 ${m * 8},62`} fill="none" stroke={c('ink')} strokeWidth={5} />
      <path d={`M${m * 8},-62L${m * -10},-52M${m * 8},62L${m * -10},52M${m * 30},0H${m * 14}`} stroke={c('ink')} strokeWidth={5} />
      <path d={flip ? 'M-2,-68L-22,-54L-30,-40L-10,-52Z' : 'M-4,56L16,46L26,36L4,72Z'} fill={c('red')} />
      <Letter x={m * 28} y={-56} size={30} {...N}>{ends[0]}</Letter>
      <Letter x={m * 28} y={78} size={30} {...N}>{ends[1]}</Letter>
      <Icon k={icon} x={m * 56} y={20} s={2.6} color={c('ink', 0.8)} />
      <Still cx={m * -42} cy={4} deg={deg}><path d="M-4,10L-2.6,-74H2.6L4,10Z" fill={c('needle')} /></Still>
      <circle cx={m * -42} cy={4} r={14} fill={c('hub')} />
    </Dial>
  );
};

/** the round lamp holes in the plate */
const HOLES: [number, number, IconName | 'N' | 'FI', string][] = [[70, 48, 'left', 'lamp-green'], [186, 21, 'oil', 'lamp-red'], [258, 21, 'FI', 'lamp-red'], [370, 48, 'right', 'lamp-green'], [60, 152, 'N', 'lamp-green'], [384, 152, 'beam', 'lamp-blue']];
const mark = (k: IconName | 'N' | 'FI', x: number, y: number, color: string) =>
  k === 'N' || k === 'FI' ? <Letter x={x} y={y + 3.4} size={9.4} color={color} wd={80} wt={700}>{k}</Letter> : <Icon k={k} x={x} y={y} s={0.86} color={color} />;

const PRINT: Print = { ink: c('lcd-ink'), bed: c('lcd'), ghost: c('lcd-ink', 0.07), slant: 6, letters: { wd: 88, wt: 700 } };
const time = (f: Frame) => {
  const t = Math.floor(f.d.time);
  return `${Math.floor(t / 60) % 100}${String(t % 60).padStart(2, '0')}`;
};
const Lcd = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <>
    <rect x={x - 3.5} y={y - 3.5} width={w + 7} height={h + 7} rx={4} fill={g('black')} stroke={g('white', 0.16)} strokeWidth={0.8} />
    <rect x={x} y={y} width={w} height={h} rx={1.6} fill={c('lcd')} />
  </>
);
const knob = (x: number, y: number) => (
  <g key={y}>
    <circle cx={x} cy={y} r={11} fill={g('black')} stroke={g('white', 0.14)} strokeWidth={0.8} />
    <circle cx={x} cy={y} r={7.6} fill={c('rim')} /><circle cx={x} cy={y} r={5} fill={c('face-2')} stroke={g('black', 0.7)} strokeWidth={0.8} />
  </g>
);
/** one silencer on each side */
const EXHAUST = <><Silencer x={11.4} y={-19} r={4} ry={4.6} /><Silencer x={-11.4} y={-19} r={4} ry={4.6} /></>;
const PLATE = 'M2,94Q32,56 74,32Q130,4 186,4H254Q310,4 366,32Q408,56 438,94V160Q438,166 430,166H10Q2,166 2,160Z';

function Full() {
  return (
    <Board w={440} h={238}>
      <Face>
        <defs>
          <Shade id="hb-plate" stops={[[0, c('plate-2')], [0.35, c('plate')], [1, c('plate-3')]]} />
          <pattern id="hb-weave" width={8} height={6} patternUnits="userSpaceOnUse">
            <rect x={0} y={0} width={3.4} height={2.2} fill={g('black', 0.34)} /><rect x={4} y={3} width={3.4} height={2.2} fill={g('black', 0.34)} />
            <rect x={4} y={0.4} width={3.4} height={1.6} fill={g('white', 0.07)} /><rect x={0} y={3.4} width={3.4} height={1.6} fill={g('white', 0.07)} />
          </pattern>
        </defs>
        <path d={PLATE} fill="url(#hb-plate)" />
        <path d={PLATE} fill="url(#hb-weave)" />
        <path d="M2,94Q32,56 74,32Q130,4 186,4H254Q310,4 366,32Q408,56 438,94" fill="none" stroke={g('white', 0.5)} strokeWidth={1.4} />
        <Lcd x={204} y={27} w={36} h={19} />
        {knob(222, 70)}{knob(222, 100)}
        <Lcd x={202} y={125} w={40} h={19} />
        {HOLES.map(([x, y, k]) => (
          <g key={k}><circle cx={x} cy={y} r={9.4} fill={g('black')} stroke={g('white', 0.18)} strokeWidth={0.8} /><circle cx={x} cy={y} r={7.6} fill={c('hole')} />{mark(k, x, y, c('ink', 0.6))}</g>
        ))}
      </Face>
      {HOLES.map(([x, y, k, tone]) => (
        <Lamp key={k} x={x - 10} y={y - 10} w={20} h={20} on={k === 'N' ? (f) => f.hud.gear === 0 || f.d.hold : k === 'FI' ? () => false : (telltale[k] ?? (() => false))}>
          <circle cx={x} cy={y} r={9.4} fill={c(tone, 0.35)} /><circle cx={x} cy={y} r={7.6} fill={c(tone)} />{mark(k, x, y, g('black', 0.75))}
        </Lamp>
      ))}
      {/* the clock counts the time on the road; the odometer has a figure of its own to begin with */}
      <Segments x={205.5} y={30.5} n={4} cw={5.6} h={12} pitch={8} t={1.3} slant={6} color={c('lcd-ink')} ghost={c('lcd-ink', 0.07)} value={time} />
      <Segments x={203.5} y={128.5} n={5} cw={5} h={12} pitch={7.3} t={1.2} slant={6} color={c('lcd-ink')} ghost={c('lcd-ink', 0.07)} value={(f) => String(Math.floor(1740 + f.d.trip / 1000))} />
      <Region x={1} y={83} w={68} h={68} of={[-107, -107, 214, 214]}><Small ends={['F', 'E']} icon="fuel" deg={58} /></Region>
      <Region x={371} y={83} w={68} h={68} of={[-107, -107, 214, 214]}><Small ends={['H', 'C']} flip icon="temp" deg={-94} /></Region>
      <Region x={70} y={25} w={134} h={134} of={[-107, -107, 214, 214]}><Tach /></Region>
      <Region x={240} y={25} w={134} h={134} of={[-107, -107, 214, 214]}><Speedo /></Region>
      <Lean x={407} y={44} s={0.7} machine={EXHAUST} />
      <Grip x={0} y={172} side="left" />
      <Foot x={107} y={178} side="left" />
      <Order x={142} y={173} />
      <Readout x={154} y={172} print={PRINT} />
      <Foot x={302} y={178} side="right" />
      <Grip x={336} y={172} side="right" />
    </Board>
  );
}

export const Hayabusa = ({ touch }: ClusterProps) =>
  touch ? (
    <Compact of={[-106, -106, 212, 194]} panel={c('plate', 0.96)} edge={c('plate-2')} print={PRINT} beside={<Lean x={158} y={106.5} s={0.51} machine={EXHAUST} bare />}><Tach /></Compact>
  ) : <Full />;
