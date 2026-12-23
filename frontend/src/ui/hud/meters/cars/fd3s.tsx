import type { ReactNode } from 'react';
import { c, Band, Board, Face, Graduation, Letter, Needle, Numerals, Region, Segments, Still, Ticks } from '../kit';
import { angleOf, marks } from '../scale';
import { FD3S } from '../dials';
import { Icon, Telltale } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { box, Compact, g, GATE5, Pedals, Readout, Shade, Shifter, Spot, SteeringWheel, type Print } from './console';

/**
 * RX-7 FD3S: round black pods round the driver, the rev counter in the middle and by far the largest, with its ticks
 * on a raised outer ring and the figures inside it; three small gauges in a triangle to the left (fuel, oil pressure,
 * water), the speedometer to the right with a two-line red liquid crystal in its foot. Red needles that run on
 * behind the hub. (Sources, and what is estimated: docs/METERS.md.)
 */
const { speed, tach } = FD3S;
const N = { wd: 96, wt: 600 } as const;
const R = 100;

const Pod = ({ children, ring }: { children?: ReactNode; ring?: boolean }) => (
  <Face>
    <defs>
      <Shade id="fd-rim" stops={[[0, c('pod-2')], [0.4, c('pod')], [1, g('black')]]} />
      <Spot id="fd-face" at={[0.5, 0.32, 0.75]} stops={[[0, c('face-2')], [1, c('face')]]} />
    </defs>
    <circle r={R + 9} fill="url(#fd-rim)" />
    <circle r={R + 1.5} fill={g('black')} />
    <circle r={R} fill="url(#fd-face)" />
    {ring && (
      <>
        <circle r={71} fill={c('face')} />
        <circle r={71} fill="none" stroke={g('black', 0.85)} strokeWidth={2} />
        <path d="M-50,52A72.5,72.5 0 0 0 50,52" fill="none" stroke={g('white', 0.16)} strokeWidth={1} />
      </>
    )}
    {children}
  </Face>
);
/** the long red bar of a needle: it goes on behind the hub, which lies under it */
const needle = (
  <>
    <circle r={15} fill={c('hub')} />
    <path d="M-3.6,34L-4.2,0L-1.8,-88H1.8L4.2,0L3.6,34Z" fill={c('needle')} />
    <path d="M-1.4,34L-1.6,0L-0.8,-88" fill="none" stroke={g('white', 0.28)} strokeWidth={0.8} />
  </>
);

export const Tach = () => (
  <>
    <Pod ring>
      <Band cx={0} cy={0} r0={73} r1={97} a0={angleOf(tach, FD3S.red)} a1={angleOf(tach, 9)} />
      <Graduation scale={tach} to={7.4} steps={[[0.5, 76, 95, 2.6], [1, 73, 97, 5]]} />
      <Ticks cx={0} cy={0} r0={80} r1={96} degs={[angleOf(tach, 7.5)]} w={3} color={c('red')} />
      <Numerals r={56} at={marks(tach, 1)} size={20} {...N} />
      <Letter x={0} y={-24} size={11.5} {...N}>x1000r/min</Letter>
    </Pod>
    <Needle r={92} w={34} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);

const Speedo = () => (
  <>
    <Pod>
      <Graduation scale={speed} steps={[[5, 87, 96, 2], [10, 83, 96, 4]]} />
      <Numerals r={68} at={marks(speed, 20)} size={15.5} {...N} />
      <Letter x={0} y={-27} size={11.5} {...N}>km/h</Letter>
      <rect x={-42} y={40} width={84} height={33} rx={2} fill={c('lcd')} stroke={g('black')} strokeWidth={1.4} />
      <Letter x={38} y={70} size={8} anchor="end" color={c('lcd-ink')} {...N}>km</Letter>
    </Pod>
    <Segments x={-23} y={43} n={6} cw={7.6} h={11.5} t={1.6} pitch={10.6} slant={4} color={c('lcd-ink')} ghost={c('lcd-ink', 0.1)} value={(f) => String(67_079 + Math.floor(f.d.trip / 1000))} />
    <Segments x={-34} y={58} n={5} cw={7.6} h={11.5} t={1.6} pitch={10.6} slant={4} color={c('lcd-ink')} ghost={c('lcd-ink', 0.1)} point={1} value={(f) => (f.d.trip / 1000).toFixed(1).replace('.', '')} />
    <Needle r={92} w={34} scale={speed} over={FD3S.over} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

/** one of the three small gauges: its marks run up the left side, the needle hangs in from the right (it stands still) */
const Small = ({ marks: m, at, children }: { marks: [number, string][]; at: number; children?: ReactNode }) => (
  <Pod>
    <Ticks cx={48} cy={0} r0={104} r1={122} degs={m.map(([a]) => a)} w={8} />
    {m.map(([a, t]) => <Letter key={a} x={48 + 82 * Math.sin((a * Math.PI) / 180)} y={-82 * Math.cos((a * Math.PI) / 180) + 11} size={32} {...N}>{t}</Letter>)}
    {children}
    <circle cx={52} cy={0} r={19} fill={c('hub')} />
    <Still cx={52} cy={0} deg={at}><path d="M-5,22L-7,0L-3,-104H3L7,0L5,22Z" fill={c('needle')} /></Still>
  </Pod>
);

const spokes = (
  <>
    <path d="M-28,-4L-10,-5H10L28,-4V2L11,6L4.5,28H-4.5L-11,6L-28,2Z" fill={c('wheel-2')} />
    {[-20, 20].map((x) => <circle key={x} cx={x} cy={-1} r={1.5} fill={g('black', 0.7)} />)}
    <circle r={11.5} fill={c('wheel')} stroke={g('black', 0.6)} strokeWidth={0.8} />
    <circle r={8.4} fill="none" stroke={g('white', 0.16)} strokeWidth={0.7} />
    <path d="M-7.5,-7A11,11 0 0 1 7.500,-7" fill="none" stroke={g('white', 0.35)} strokeWidth={1} />
  </>
);
const knob = (
  <>
    <circle r={6.6} fill={c('knob')} stroke={g('black', 0.8)} strokeWidth={0.9} />
    <circle r={3.6} fill="none" stroke={c('red')} strokeWidth={0.9} />
    <ellipse cx={-1.6} cy={-3.4} rx={2.4} ry={1.3} fill={g('white', 0.42)} />
  </>
);
const PRINT: Print = { ink: c('lcd-ink'), bed: c('lcd'), ghost: c('lcd-ink', 0.09), slant: 4, letters: N };

function Full() {
  return (
    <Board w={440} h={236}>
      <Face>
        <defs>
          <Shade id="fd-dash" stops={[[0, c('dash-2')], [0.16, c('dash')], [1, c('dash')]]} />
          <Shade id="fd-hood" stops={[[0, c('hood-2')], [0.12, c('hood')], [1, c('hood')]]} />
        </defs>
        <path d={box(0, 140, 440, 96, [4, 4, 9, 9])} fill="url(#fd-dash)" />
        {/* the hood follows the pods: low over the small gauges, high over the rev counter, down to the speedometer */}
        <path d="M0,162V92C0,58 22,44 56,34C98,22 130,0 206,0C278,0 292,12 336,20C396,30 440,48 440,98V162Z" fill="url(#fd-hood)" />
        <path d="M2,96C2,60 26,47 58,37C100,25 132,2.500 206,2.500C276,2.500 292,14.500 334,22.500C392,33 438,52 438,98" fill="none" stroke={g('white', 0.15)} strokeWidth={1.3} />
        <path d="M0,162Q220,150 440,162" fill="none" stroke={g('black', 0.6)} strokeWidth={1.5} />
        <path d={box(6, 138, 27, 17, 4)} fill={c('lamp-off')} />
        <Letter x={19.5} y={150} size={8.4} color={c('hood')} wt={800} wd={95}>HEAT</Letter>
      </Face>
      <Region x={4} y={66} w={70} h={70} of={[-110, -110, 220, 220]}>
        <Small marks={[[-62, 'F'], [-90, '½'], [-118, 'E']]} at={-82}><Icon k="fuel" x={8} y={56} s={4} color={c('ink')} w={1.3} /></Small>
      </Region>
      <Region x={64} y={33} w={70} h={70} of={[-110, -110, 220, 220]}>
        <Small marks={[[-55, '8'], [-90, '4'], [-125, '0']]} at={-96}>
          <Letter x={22} y={-44} size={21} {...N}>kg/cm²</Letter>
          <Icon k="oil" x={14} y={56} s={3.8} color={c('ink')} w={1.3} />
        </Small>
      </Region>
      <Region x={74} y={98} w={64} h={64} of={[-110, -110, 220, 220]}>
        <Small marks={[[-62, 'H'], [-118, 'C']]} at={-92}><Icon k="temp" x={2} y={-52} s={4} color={c('ink')} w={1.3} /></Small>
      </Region>
      <Region x={130} y={7} w={154} h={154} of={[-110, -110, 220, 220]}><Tach /></Region>
      <Region x={291} y={25} w={136} h={136} of={[-110, -110, 220, 220]}><Speedo /></Region>
      <Telltale k="brake" x={274} y={24} s={0.85} tone="lamp-red" />
      <Telltale k="lights" x={290} y={34} s={0.7} tone="lamp-green" />
      <Telltale k="beam" x={140} y={20} s={0.85} tone="lamp-blue" />
      <SteeringWheel cx={42} cy={196} r={31} w={5.6}>{spokes}</SteeringWheel>
      <Pedals x={90} y={168} />
      <Shifter x={184} y={196.5} gate={GATE5} dx={24} dy={13} size={9} knob={knob} />
      <Readout print={PRINT} />
    </Board>
  );
}

export const Fd3s = ({ touch }: ClusterProps) =>
  touch ? <Compact of={[-109, -109, 218, 195]} panel={c('hood', 0.92)} print={PRINT}><Tach /></Compact> : <Full />;
