import { c, Arc, Band, Board, Face, Graduation, Letter, Needle, Numerals, Pointer, Region, Segments, Still, type Frame } from '../kit';
import { angleOf, intake, marks } from '../scale';
import { S15, S15_BOOST } from '../dials';
import { Icon, Telltale } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { box, Compact, g, GATE6L, Pedals, Readout, Shade, Shifter, Spot, SteeringWheel, type Print } from './console';

/**
 * Silvia S15 spec-R: three thin-ringed dials with silver-white faces under one arched hood, dark slanted numerals,
 * the largest (the rev counter) in the middle, and the boost gauge in its cup on the pillar by the driver's door.
 * (Sources, and what is estimated: docs/METERS.md.)
 */
const { speed, tach } = S15;
const IT = { it: 11, wd: 104, wt: 650 } as const;
const R = 100;

/** a dial of radius 100: ring, face, the shine over it */
const Disc = ({ children }: { children?: React.ReactNode }) => (
  <Face>
    <defs>
      <Spot id="s15-face" at={[0.42, 0.34, 0.8]} stops={[[0, c('face')], [0.62, c('face-2')], [1, c('face-3')]]} />
      <Shade id="s15-ring" stops={[[0, c('ring')], [0.5, c('ring-2')], [1, c('ring')]]} />
    </defs>
    <circle r={R + 4.5} fill={g('black', 0.9)} />
    <circle r={R + 1.6} fill="none" stroke="url(#s15-ring)" strokeWidth={3.4} />
    <circle r={R} fill="url(#s15-face)" />
    <circle r={R - 0.8} fill="none" stroke={g('black', 0.35)} strokeWidth={1.6} />
    {children}
  </Face>
);
const needle = (
  <>
    <path d="M-3.4,0L-2.6,24H2.6L3.4,0Z" fill={c('hub')} />
    <Pointer len={84} w0={6.4} w1={2.2} />
    <circle r={14.5} fill={c('hub')} stroke={g('black', 0.6)} strokeWidth={1} />
    <path d="M-9,-8A12,12 0 0 1 6,-10.5" fill="none" stroke={g('white', 0.4)} strokeWidth={1.8} strokeLinecap="round" />
  </>
);
const screws = <><circle cx={-29} cy={0} r={2.6} fill={c('screw')} /><circle cx={29} cy={0} r={2.6} fill={c('screw')} /></>;

const Speedo = () => (
  <>
    <Disc>
      <Graduation scale={speed} steps={[[5, 90, 97, 1.6], [10, 87, 97, 2.4], [20, 83, 97, 3.4]]} />
      <Numerals r={69} at={marks(speed, 20)} size={15.5} {...IT} />
      <Letter x={0} y={-23} size={10.5} {...IT}>km/h</Letter>
      {screws}
      <rect x={-48} y={46} width={96} height={20} rx={1.5} fill={c('lcd')} stroke={g('black', 0.5)} strokeWidth={1.2} />
    </Disc>
    {/* the trip meter in the dial's own window */}
    <Segments x={-20} y={49.5} n={5} cw={8.6} h={13} t={1.8} pitch={12} color={c('lcd-ink')} ghost={c('lcd-ink', 0.07)} point={1} value={(f) => (f.d.trip / 1000).toFixed(1).replace('.', '')} />
    <Needle r={86} w={34} scale={speed} over={S15.over} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

export const Tach = () => (
  <>
    <Disc>
      <Band cx={0} cy={0} r0={88} r1={98} a0={angleOf(tach, S15.red)} a1={angleOf(tach, 9)} />
      <Graduation scale={tach} to={S15.red} steps={[[0.2, 92, 98, 1.3], [1, 85, 98, 3.2]]} />
      <Graduation scale={tach} from={7.4} steps={[[0.2, 88, 98, 1.1], [1, 80, 98, 3.2]]} color={c('ink')} />
      <Numerals r={69} at={marks(tach, 1)} size={18.5} {...IT} />
      <Letter x={0} y={-27} size={10.4} {...IT}>x1000r/min</Letter>
      {screws}
      <rect x={-26} y={49} width={52} height={19} rx={1.5} fill={c('lcd')} stroke={g('black', 0.5)} strokeWidth={1.2} />
      <Letter x={58} y={52} size={6.4} {...IT}>PUSH</Letter>
      <Letter x={57} y={59} size={6.4} {...IT}>RESET</Letter>
      <path d="M0.2,56.2v1.900M-0.5,60.4v1.9" stroke={c('lcd-ink')} strokeWidth={1.7} />
      <circle cx={62} cy={69} r={5.6} fill={c('hub')} stroke={g('white', 0.35)} strokeWidth={1} />
    </Disc>
    {/* the clock in it runs the race's own time */}
    <Segments x={-21} y={52} n={4} cw={8} h={13} t={1.8} pitch={11} color={c('lcd-ink')} ghost={c('lcd-ink', 0.07)} value={clock} />
    <Needle r={86} w={34} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);
const clock = (f: Frame) => {
  const s = Math.floor(f.hud.raceTime);
  return `${String(Math.floor(s / 60)).padStart(2, ' ')}${String(s % 60).padStart(2, '0')}`;
};

/** fuel and water in the third dial: half needles that stand still, and the holes of the warning lamps */
const Levels = () => (
  <Disc>
    <Arc cx={-32} cy={-20} r={47} a0={52} a1={128} w={1.4} />
    <Graduation cx={-32} cy={-20} scale={[[0, 128], [4, 52]]} steps={[[1, 41, 47, 1.6], [2, 38, 47, 3]]} />
    <Letter x={4} y={-46} size={14} {...IT}>F</Letter>
    <Letter x={6} y={22} size={14} {...IT}>E</Letter>
    <Icon k="fuel" x={-40} y={8} s={1.7} color={c('ink')} w={1.5} />
    <Still cx={-32} cy={-20} deg={76}><Pointer len={42} w0={5} w1={2} /><circle r={9.5} fill={c('hub')} /></Still>
    <Arc cx={72} cy={26} r={46} a0={-128} a1={-52} w={1.4} />
    <Graduation cx={72} cy={26} scale={[[0, -128], [4, -52]]} steps={[[1, 40, 46, 1.6], [2, 37, 46, 3]]} />
    <Letter x={38} y={0} size={14} {...IT}>H</Letter>
    <Letter x={42} y={66} size={14} {...IT}>C</Letter>
    <Icon k="temp" x={70} y={-1} s={1.5} color={c('ink')} w={1.5} />
    <Still cx={72} cy={26} deg={-88}><Pointer len={41} w0={5} w1={2} /><circle r={9.5} fill={c('hub')} /></Still>
    {HOLES.map(([x, y]) => <circle key={x} cx={x} cy={y} r={9} fill={c('hole')} stroke={g('black', 0.5)} strokeWidth={1} />)}
  </Disc>
);
const HOLES = [[-64, 36], [-45, 60], [-18, 75], [12, 78], [46, -66], [70, -44]] as const;

const Boost = () => (
  <>
    <Disc>
      <Graduation scale={S15_BOOST} steps={[[0.1, 84, 95, 2.2], [0.5, 78, 95, 5]]} />
      <Numerals r={58} at={marks(S15_BOOST, 0.5)} text={(v) => (v % 1 ? '' : String(Math.abs(v)))} size={27} {...IT} />
      <Letter x={0} y={46} size={19} {...IT}>BOOST</Letter>
      <Letter x={0} y={64} size={13.5} {...IT}>x100kPa</Letter>
      <Letter x={-49} y={-32} size={22} {...IT}>−</Letter>
      <Letter x={47} y={-32} size={22} {...IT}>+</Letter>
    </Disc>
    <Needle r={86} w={40} scale={S15_BOOST} value={(f) => intake(f.d.throttle, f.hud.boost, 0.78)}>
      <Pointer len={82} tail={22} w0={8} w1={3} />
      <circle r={17} fill={c('hub')} />
    </Needle>
  </>
);

const spokes = (
  <>
    <path d="M-28,-3L-9,-7L9,-7L28,-3L28,3L10,8L5,28H-5L-10,8L-28,3Z" fill={c('wheel-2')} />
    <circle r={12} cy={0} fill={c('wheel')} stroke={g('black', 0.5)} strokeWidth={0.8} />
    <path d="M-7,-7.5A11,11 0 0 1 7,-7.5" fill="none" stroke={g('white', 0.3)} strokeWidth={1} />
    <path d="M-25,0H-14M14,0H25" stroke={g('white', 0.12)} strokeWidth={1} />
  </>
);
/** the aluminium knob */
const knob = (
  <>
    <circle r={6.4} fill={c('knob')} stroke={g('black', 0.8)} strokeWidth={0.9} />
    <circle r={4.2} fill={c('knob-2')} />
    <path d="M-4.5,-3A5.4,5.4 0 0 1 3,-4.5" fill="none" stroke={g('white', 0.8)} strokeWidth={1.1} strokeLinecap="round" />
  </>
);
const PRINT: Print = { ink: c('lcd-ink'), bed: c('lcd'), ghost: c('lcd-ink', 0.07), slant: 9, letters: { it: 10, wd: 105, wt: 650 } };

function Full() {
  return (
    <Board w={440} h={236}>
      <Face>
        <defs>
          <Shade id="s15-dash" stops={[[0, c('dash-2')], [0.2, c('dash')], [1, c('dash')]]} />
          <Shade id="s15-hood" stops={[[0, c('hood-2')], [0.1, c('hood')], [1, c('hood')]]} />
          <Shade id="s15-pillar" box={[352, 60, 420, 100]} stops={[[0, c('pillar-2')], [0.3, c('pillar')], [1, c('pillar-2')]]} />
        </defs>
        {/* the pillar with its cup, the dash, and the hood over the dials */}
        <path d="M436,0H440V160H346C362,120 396,52 436,0Z" fill="url(#s15-pillar)" />
        <path d="M352,54A40,40 0 0 0 392,96L424,150H372Q352,90 352,54Z" fill={c('hood')} />
        <path d={box(0, 146, 440, 90, [4, 4, 9, 9])} fill="url(#s15-dash)" />
        <path d="M0,166V120C2,52 74,2 170,2C266,2 338,52 340,120V166Z" fill="url(#s15-hood)" />
        <path d="M9,158V122C11,62 80,11 170,11C260,11 329,62 331,122V158Z" fill={g('black', 0.55)} />
        <path d="M3,112C10,50 82,4 170,4C258,4 330,50 337,112" fill="none" stroke={g('white', 0.16)} strokeWidth={1.3} />
        {[[104, 26], [92, 36], [116, 38], [236, 26], [224, 38], [248, 36]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={5.4} fill={c('hole')} stroke={g('white', 0.1)} strokeWidth={0.6} />)}
      </Face>
      <Region x={7} y={47} w={104} h={104} of={[-105, -105, 210, 210]}><Speedo /></Region>
      <Region x={229} y={47} w={104} h={104} of={[-105, -105, 210, 210]}><Levels /></Region>
      <Region x={104} y={14} w={132} h={132} of={[-105, -105, 210, 210]}><Tach /></Region>
      <Region x={352} y={14} w={80} h={80} of={[-105, -105, 210, 210]}><Boost /></Region>
      <Telltale k="brake" x={104} y={26} s={0.72} tone="lamp-red" />
      <Telltale k="belt" x={92} y={36} s={0.7} tone="lamp-red" />
      <Telltale k="lights" x={116} y={38} s={0.62} tone="lamp-green" />
      <Telltale k="beam" x={236} y={26} s={0.7} tone="lamp-blue" />
      <Telltale k="engine" x={224} y={38} s={0.66} tone="lamp-amber" />
      <Telltale k="battery" x={248} y={36} s={0.66} tone="lamp-red" />
      <SteeringWheel cx={42} cy={196} r={31} w={6}>{spokes}</SteeringWheel>
      <Pedals x={90} y={168} />
      <Shifter x={188} y={196.5} gate={GATE6L} dx={19} dy={13} size={9} knob={knob} />
      <Readout print={PRINT} />
    </Board>
  );
}

export const S15Cluster = ({ touch }: ClusterProps) =>
  touch ? <Compact of={[-105, -105, 210, 188]} panel={c('hood', 0.92)} print={PRINT}><Tach /></Compact> : <Full />;
