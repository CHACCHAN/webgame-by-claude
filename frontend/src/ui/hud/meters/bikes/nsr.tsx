import type { ReactNode } from 'react';
import { c, Band, Board, Drums, Face, Graduation, Lamp, Letter, Needle, Numerals, Pointer, Region, Still, Ticks, type Frame } from '../kit';
import { angleOf, marks } from '../scale';
import { NSR } from '../dials';
import { telltale } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { Compact, g, Readout, Shade, Spot, type Print } from '../cars/console';
import { Foot, Grip, Lean, Order, Silencer } from './controls';

/**
 * NSR250R (MC21): the racer's cluster, three separate round instruments on a plate of black foam with rubber-bushed
 * screws. The rev counter in the middle and highest, begins at six o'clock and is red from 12; the speedometer to its
 * left with two counters; a little water gauge to the right; the lamps in a box of their own underneath. Cream needles
 * on pale hubs. The figures of gear and speed are those of the red shift indicator riders fitted.
 * (Sources, and what is estimated: docs/METERS.md.)
 */
const { speed, tach } = NSR;
const N = { wd: 78, wt: 560 } as const;
const R = 100;

const Dial = ({ children, rim = 11 }: { children?: ReactNode; rim?: number }) => (
  <Face>
    <defs>
      <Shade id="ns-rim" stops={[[0, c('rim-2')], [0.3, c('rim')], [1, g('black')]]} />
      <Spot id="ns-face" at={[0.38, 0.3, 0.9]} stops={[[0, c('face-2')], [0.5, c('face')], [1, c('face')]]} />
    </defs>
    <circle r={R + rim} fill="url(#ns-rim)" />
    <circle r={R + rim - 2.5} fill="none" stroke={g('white', 0.14)} strokeWidth={1.2} />
    <circle r={R + 1} fill={g('black')} />
    <circle r={R} fill="url(#ns-face)" />
    {children}
  </Face>
);
const needle = (
  <>
    <circle r={16} fill={c('hub')} stroke={g('black', 0.35)} strokeWidth={1} />
    <path d="M-2.4,22L-2,-80Q0,-83 2,-80L2.4,22Q0,24 -2.4,22Z" fill={c('needle')} stroke={g('black', 0.3)} strokeWidth={0.5} />
  </>
);
const screws = [-33, 33].map((x) => <circle key={x} cx={x} cy={2} r={4} fill={c('screw')} stroke={g('black', 0.6)} strokeWidth={0.8} />);

export const Tach = () => (
  <>
    <Dial>
      <Graduation scale={tach} from={1} steps={[[0.5, 90, 97, 1.5], [1, 85, 97, 2.6]]} />
      <Ticks cx={0} cy={0} r0={85} r1={97} degs={[angleOf(tach, 0)]} w={2.6} />
      {[12, 12.5, 13, 13.5].map((v) => <Band key={v} cx={0} cy={0} r0={84} r1={98} a0={angleOf(tach, v) + 1.2} a1={angleOf(tach, v + 0.5) - 1.2} />)}
      <Numerals r={73} at={marks(tach, 1)} size={14.5} {...N} />
      <Letter x={44} y={34} size={11} {...N}>rpmx1000</Letter>
      {screws}
    </Dial>
    <Needle r={92} w={36} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);

const Speedo = () => (
  <>
    <Dial>
      <Graduation scale={speed} from={10} steps={[[5, 91, 97, 1.2], [10, 87, 97, 1.8], [20, 82, 97, 2.8]]} />
      <Ticks cx={0} cy={0} r0={82} r1={97} degs={[angleOf(speed, 0)]} w={2.8} />
      <Numerals r={69} at={marks(speed, 20)} size={15} {...N} />
      <Letter x={58} y={8} size={11} {...N}>km/h.</Letter>
      {screws}
      <rect x={-37} y={-45} width={74} height={17} fill={g('black', 0.9)} />
      <rect x={-29} y={25} width={58} height={17} fill={g('black', 0.9)} />
    </Dial>
    <Drums x={-36} y={-44.5} n={6} cw={12} h={16} value={(f) => 225_041 + f.d.trip / 100} tenth size={14} wd={88} wt={500} />
    <Drums x={-28} y={25.5} n={4} cw={14} h={16} value={(f) => f.d.trip / 100} tenth size={14} wd={88} wt={500} />
    <Needle r={92} w={36} scale={speed} over={NSR.over} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

/** the water's temperature: it stands still */
const Temp = () => (
  <Dial rim={26}>
    <Graduation cx={0} cy={26} scale={[[45, -78], [130, 78]]} steps={[[8.5, 66, 78, 3], [42.5, 58, 78, 5]]} />
    <Band cx={0} cy={26} r0={62} r1={80} a0={50} a1={78} />
    <Letter x={-58} y={48} size={22} {...N}>45</Letter>
    <Letter x={0} y={62} size={24} {...N}>TEMP</Letter>
    <Letter x={0} y={-12} size={20} {...N}>°C</Letter>
    <Still cx={0} cy={26} deg={-22}><Pointer len={70} tail={14} w0={7} w1={5} /></Still>
    <circle cy={26} r={17} fill={c('hub')} />
  </Dial>
);

/** the box of lamps: five caps with their words over them */
const LAMPS: [string, string, (f: Frame) => boolean][] = [
  ['OIL', 'lamp-red', () => false],
  ['TURN', 'lamp-amber', () => false],
  ['NEUTRAL', 'lamp-green', (f) => f.hud.gear === 0 || f.d.hold],
  ['HIGH BEAM', 'lamp-blue', telltale.beam!],
  ['SIDE STAND', 'lamp-amber', () => false],
];
const LampBox = ({ x, y }: { x: number; y: number }) => (
  <>
    <Face>
      <rect x={x} y={y} width={156} height={24} rx={4} fill={c('box')} stroke={g('black', 0.7)} strokeWidth={1} />
      {LAMPS.map(([t], i) => (
        <g key={t}>
          <Letter x={x + 16 + i * 31} y={y + 8.5} size={5.6} color={c('ink')} wd={84} wt={650}>{t}</Letter>
          <rect x={x + 8 + i * 31} y={y + 11.5} width={16} height={8} rx={2} fill={c('lamp-off')} />
        </g>
      ))}
    </Face>
    {LAMPS.map(([t, tone, on], i) => (
      <Lamp key={t} x={x + 6 + i * 31} y={y + 9} w={20} h={13} on={on}>
        <rect x={x + 6 + i * 31} y={y + 9.5} width={20} height={12} rx={3.5} fill={c(tone, 0.3)} />
        <rect x={x + 8 + i * 31} y={y + 11.5} width={16} height={8} rx={2} fill={c(tone)} />
      </Lamp>
    ))}
  </>
);

const PRINT: Print = { ink: c('live'), bed: c('led'), ghost: c('live', 0.08), slant: 7, letters: { wd: 96, wt: 600 } };

function Full() {
  return (
    <Board w={440} h={238}>
      <Face>
        <defs>
          {/* the foam: grain over black */}
          <filter id="ns-grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={4} result="n" /><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.9 0.9 0 0 -0.78" /><feComposite in2="SourceGraphic" operator="in" /></filter>
          <Shade id="ns-yoke" stops={[[0, c('metal')], [0.5, c('metal-2')], [1, c('metal-3')]]} />
        </defs>
        {/* the fairing's bracket behind, the plate of foam, the screws in their rubber */}
        <path d={PLATE} fill={c('foam')} stroke={g('black', 0.8)} strokeWidth={1.5} />
        <path d={PLATE} fill={g('white')} filter="url(#ns-grain)" opacity={0.3} />
        <path d="M150,20Q176,4 214,2Q258,2 278,26L300,58Q356,66 362,104" fill="none" stroke={g('white', 0.16)} strokeWidth={1.3} />
        {[[146, 40], [292, 62], [298, 142]].map(([x, y]) => (
          <g key={x}><circle cx={x} cy={y} r={8} fill={g('black')} /><circle cx={x} cy={y} r={8} fill="none" stroke={g('white', 0.14)} strokeWidth={1} /><circle cx={x} cy={y} r={4} fill={c('screw')} /></g>
        ))}
      </Face>
      <Region x={2} y={20} w={142} h={142} of={[-112, -112, 224, 224]}><Speedo /></Region>
      <Region x={148} y={2} w={134} h={134} of={[-112, -112, 224, 224]}><Tach /></Region>
      <Region x={294} y={76} w={66} h={66} of={[-128, -128, 256, 256]}><Temp /></Region>
      <LampBox x={136} y={140} />
      <Lean x={372} y={64} machine={CHAMBERS} />
      <Grip x={0} y={172} side="left" />
      <Foot x={107} y={178} side="left" />
      <Order x={142} y={173} />
      <Readout x={154} y={172} print={PRINT} />
      <Foot x={302} y={178} side="right" />
      <Grip x={336} y={172} side="right" />
    </Board>
  );
}
/** both of the MC21's chambers end on its right */
const CHAMBERS = <><Silencer x={9.5} y={-18.5} r={2.6} /><Silencer x={11.5} y={-24} r={2.6} /></>;
const PLATE = 'M150,20Q176,2 214,2Q258,2 280,28L298,56Q352,62 364,100Q368,150 312,156H300L268,166H142Q120,166 124,130L134,60Q134,30 150,20Z';

export const Nsr = ({ touch }: ClusterProps) =>
  touch ? <Compact of={[-111, -111, 222, 203]} panel={c('foam', 0.94)} edge={c('rim-2')} print={PRINT} beside={<Lean x={158} y={106.5} s={0.51} machine={CHAMBERS} bare />}><Tach /></Compact> : <Full />;
