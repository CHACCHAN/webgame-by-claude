import type { ReactNode } from 'react';
import { c, Band, Board, Drums, Face, Graduation, Letter, Needle, Numerals, Pointer, Region, Still, Ticks } from '../kit';
import { angleOf, intake, marks } from '../scale';
import { JZA80, JZA80_BOOST } from '../dials';
import { Telltale } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { box, Compact, g, GATE6L, Pedals, Readout, Shade, Shifter, Spot, SteeringWheel, type Print } from './console';

/**
 * Supra JZA80 RZ: the cockpit wraps round the driver, two big dials and three small ones let into it, each in a deep
 * ring: the speedometer left, the rev counter in the middle and higher, beginning at six o'clock, boost over water and
 * fuel to the right. White figures, orange-red needles, counters with drums. (Sources, and what is estimated:
 * docs/METERS.md.)
 */
const { speed, tach } = JZA80;
const N = { wd: 100, wt: 560 } as const;
const R = 100;

const Dial = ({ children, small }: { children?: ReactNode; small?: boolean }) => (
  <Face>
    <defs>
      <Shade id="jz-ring" stops={[[0, c('ring')], [0.45, c('ring-2')], [0.7, c('ring-2')], [1, c('ring')]]} />
      <Spot id="jz-face" at={[0.5, 0.36, 0.72]} stops={[[0, c('face-2')], [1, c('face')]]} />
    </defs>
    <circle r={R + (small ? 13 : 9)} fill={g('black', 0.9)} />
    <circle r={R + (small ? 9 : 6)} fill="none" stroke="url(#jz-ring)" strokeWidth={small ? 6 : 3.8} />
    <circle r={R + 1} fill={g('black')} />
    <circle r={R} fill="url(#jz-face)" />
    {children}
  </Face>
);
const needle = (
  <>
    <Pointer len={88} tail={18} w0={6} w1={2.4} />
    <circle r={12} fill={c('hub')} />
    <circle r={11.4} fill="none" stroke={g('white', 0.14)} strokeWidth={1} />
  </>
);

const Speedo = () => (
  <>
    <Dial>
      <Graduation scale={speed} steps={[[2, 92, 97, 1], [10, 86, 97, 2.2], [20, 82, 97, 3.4]]} />
      <Numerals r={66} at={marks(speed, 20)} size={16.5} {...N} />
      <Letter x={52} y={62} size={11} {...N}>km/h</Letter>
      <rect x={-34} y={-42} width={68} height={16} fill={g('black')} />
      <rect x={-27} y={28} width={54} height={16} fill={g('black')} />
    </Dial>
    <Drums x={-33} y={-41.500} n={6} cw={11} h={15} value={(f) => 91_724 + f.d.trip / 1000} size={12.5} wd={92} wt={500} />
    <Drums x={-26} y={28.500} n={4} cw={13} h={15} value={(f) => f.d.trip / 100} tenth size={12.5} wd={92} wt={500} />
    <Needle r={92} w={30} scale={speed} over={JZA80.over} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

export const Tach = () => (
  <>
    <Dial>
      <Band cx={0} cy={0} r0={90} r1={97} a0={angleOf(tach, JZA80.red)} a1={angleOf(tach, 9)} />
      <Graduation scale={tach} to={JZA80.red - 0.1} steps={[[0.1, 92, 97, 0.9], [0.5, 88, 97, 1.8], [1, 82, 97, 3.4]]} />
      <Graduation scale={tach} from={JZA80.red} steps={[[0.2, 88, 97, 1.6], [1, 80, 97, 3.6]]} color={c('red')} />
      <Numerals r={67} at={marks(tach, 1)} size={18.5} {...N} />
      <Letter x={0} y={-26} size={10.5} {...N}>x1000r/min</Letter>
    </Dial>
    <Needle r={92} w={30} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);

/** the pressure in the intake, live: VAC in mmHg below zero, kg/cm² above */
const BOOST_NUMERALS: [number, string][] = [[-0.55, '400'], [-0.27, '200'], [0, '0'], [0.5, '0.5'], [1, '1.0']];
const Boost = () => (
  <>
    <Dial small>
      <Graduation scale={JZA80_BOOST} steps={[[0.1, 80, 94, 3.4]]} />
      <Ticks cx={0} cy={0} r0={74} r1={94} degs={BOOST_NUMERALS.map(([v]) => angleOf(JZA80_BOOST, v))} w={6} />
      {BOOST_NUMERALS.map(([v, t]) => {
        const a = (angleOf(JZA80_BOOST, v) * Math.PI) / 180;
        return <Letter key={t} x={(t.length > 1 ? 47 : 54) * Math.sin(a)} y={-54 * Math.cos(a) + 8} size={t.length > 2 ? 19 : 25} wd={82} wt={620}>{t}</Letter>;
      })}
      <Letter x={42} y={44} size={24} {...N}>BOOST</Letter>
      <Letter x={42} y={63} size={14} {...N}>kg/cm²</Letter>
    </Dial>
    <Needle r={92} w={36} scale={JZA80_BOOST} value={(f) => intake(f.d.throttle, f.hud.boost, 0.8)}>
      <Pointer len={84} tail={20} w0={9} w1={4} />
      <circle r={17} fill={c('hub')} />
    </Needle>
  </>
);
/** water and fuel: the same small dial, the needle standing still */
const Rest = ({ name, lo, hi, at }: { name: string; lo: string; hi: string; at: number }) => (
  <Dial small>
    <Graduation scale={[[0, -128], [8, -8]]} steps={[[1, 80, 94, 4], [4, 74, 94, 7]]} />
    <Letter x={-42} y={48} size={25} {...N}>{lo}</Letter>
    <Letter x={2} y={-48} size={25} {...N}>{hi}</Letter>
    <Letter x={40} y={44} size={24} {...N}>{name}</Letter>
    <Still cx={0} cy={0} deg={at}><Pointer len={84} tail={20} w0={9} w1={4} /></Still>
    <circle r={17} fill={c('hub')} />
  </Dial>
);

const spokes = (
  <>
    <path d="M-28,-2L-12,-6H12L28,-2L27,5L12,7L8,27H-8L-12,7L-27,5Z" fill={c('wheel-2')} />
    <path d={box(-12.5, -8, 25, 17, [5, 5, 7, 7])} fill={c('wheel')} stroke={g('black', 0.6)} strokeWidth={0.8} />
    <path d="M-9,-6.200H9" stroke={g('white', 0.3)} strokeWidth={0.9} />
    <path d="M-4,12L-2.500,26M4,12L2.500,26" stroke={g('black', 0.5)} strokeWidth={1.2} />
  </>
);
const knob = (
  <>
    <circle r={6.6} fill={c('knob')} stroke={g('black', 0.8)} strokeWidth={0.9} />
    <circle r={4} fill={c('knob-2')} stroke={g('black', 0.4)} strokeWidth={0.5} />
    <path d="M-3,-4.600A5.4,5.4 0 0 1 3,-4.6" fill="none" stroke={g('white', 0.5)} strokeWidth={1} strokeLinecap="round" />
  </>
);
const PRINT: Print = { ink: c('live'), bed: c('lcd'), ghost: c('live', 0.08), slant: 7, letters: { wd: 108, wt: 600 } };

function Full() {
  return (
    <Board w={440} h={236}>
      <Face>
        <defs>
          <Shade id="jz-dash" box={[0, 0, 60, 236]} stops={[[0, c('dash-2')], [0.4, c('dash')], [1, c('dash')]]} />
          <Shade id="jz-pan" stops={[[0, c('pan-2')], [0.5, c('pan')], [1, c('pan')]]} />
        </defs>
        {/* the cockpit: high over the driver, sweeping down and round to the centre console at the left */}
        <path d="M0,236V120C0,64 40,4 214,4C330,4 440,20 440,86V236Z" fill="url(#jz-dash)" />
        <path d="M1.500,122C2,66 42,5.500 214,5.500C328,5.500 438,22 438.500,86" fill="none" stroke={g('white', 0.2)} strokeWidth={1.4} />
        <path d="M8,154V124C8,72 44,13 214,13C324,13 432,30 432,88V154Q220,166 8,154Z" fill="url(#jz-pan)" stroke={g('black', 0.8)} strokeWidth={1.4} />
      </Face>
      <Region x={11} y={28} w={128} h={128} of={[-110, -110, 220, 220]}><Speedo /></Region>
      <Region x={137} y={9} w={150} h={150} of={[-110, -110, 220, 220]}><Tach /></Region>
      <Region x={293} y={18} w={70} h={70} of={[-115, -115, 230, 230]}><Boost /></Region>
      <Region x={290} y={86} w={68} h={68} of={[-115, -115, 230, 230]}><Rest name="WATER" lo="C" hi="H" at={-70} /></Region>
      <Region x={360} y={80} w={68} h={68} of={[-115, -115, 230, 230]}><Rest name="FUEL" lo="E" hi="F" at={-48} /></Region>
      <Telltale k="brake" x={376} y={48} s={0.95} tone="lamp-red" />
      <Telltale k="lights" x={396} y={56} s={0.8} tone="lamp-green" />
      <Telltale k="beam" x={123} y={26} s={0.9} tone="lamp-blue" />
      <SteeringWheel cx={42} cy={197} r={31} w={6.2}>{spokes}</SteeringWheel>
      <Pedals x={90} y={168} />
      <Shifter x={192} y={196.5} gate={GATE6L} dx={20} dy={13} size={9} knob={knob} />
      <Readout print={PRINT} />
    </Board>
  );
}

export const Jza80 = ({ touch }: ClusterProps) =>
  touch ? <Compact of={[-109, -109, 218, 195]} panel={c('dash', 0.92)} print={PRINT}><Tach /></Compact> : <Full />;
