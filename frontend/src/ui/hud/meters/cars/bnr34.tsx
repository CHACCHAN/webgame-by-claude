import type { ReactNode } from 'react';
import { c, Bar, Board, Face, Figure, Graduation, Letter, Needle, Numerals, Pointer, Region, Segments, Still, type Frame } from '../kit';
import { intake, marks } from '../scale';
import { BNR34 } from '../dials';
import { Icon, Telltale } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { box, Compact, g, GATE6L, Pedals, Readout, Shade, Shifter, Spot, SteeringWheel, type Print } from './console';

/**
 * Skyline GT-R BNR34: black dials let into a titanium-coloured panel, the rev counter left and squeezed together below
 * 3000 rpm (above it the scale opens out), the speedometer right, water and fuel small at the outside; and on top of
 * the centre console, to the driver's left, the multi-function display with its bars. The display shows boost and
 * throttle as they are; the temperatures read --- as on the real one before the oil is warm: the game has none.
 * (Sources, and what is estimated: docs/METERS.md.)
 */
const { speed, tach } = BNR34;
const IT = { it: 9, wd: 100, wt: 620 } as const;
const R = 100;

const Dial = ({ children }: { children?: ReactNode }) => (
  <Face>
    <defs>
      <Shade id="gt-ring" stops={[[0, g('black', 0.7)], [0.5, c('ring-2')], [1, c('ring')]]} />
      <Spot id="gt-face" at={[0.5, 0.32, 0.75]} stops={[[0, c('face-2')], [1, c('face')]]} />
    </defs>
    <circle r={R + 3} fill="none" stroke="url(#gt-ring)" strokeWidth={5} />
    <circle r={R} fill="url(#gt-face)" stroke={g('black')} strokeWidth={1.5} />
    {children}
  </Face>
);
const needle = (
  <>
    <Pointer len={88} w0={6} w1={2} />
    <circle r={16} fill={c('hub')} />
    <circle r={15.4} fill="none" stroke={g('white', 0.14)} strokeWidth={1} />
  </>
);

export const Tach = () => (
  <>
    <Dial>
      <Graduation scale={tach} to={3} steps={[[0.5, 89, 96, 1.6], [1, 84, 96, 3]]} />
      <Graduation scale={tach} from={3.1} to={7.9} steps={[[0.1, 91, 96, 1], [0.5, 88, 96, 1.8], [1, 83, 96, 3.4]]} />
      <Graduation scale={tach} from={8} steps={[[0.1, 87, 96, 1.6], [0.5, 85, 96, 2], [1, 81, 96, 3.6]]} color={c('red')} />
      <Numerals r={68} at={marks(tach, 1)} text={(v) => (v === 1 || v === 2 ? '' : String(v))} size={18} {...IT} />
      <Letter x={0} y={-30} size={10} {...IT}>x1000r/min</Letter>
      {/* the oil pressure in the dial's foot (it stands still) */}
      <path d="M-34,79A86,86 0 0 0 34,79L26,48A56,56 0 0 1 -26,48Z" fill={g('black', 0.85)} stroke={g('white', 0.12)} strokeWidth={1} />
      <Graduation cx={0} cy={110} scale={[[0, -32], [8, 32]]} steps={[[1, 46, 52, 1.4], [4, 44, 54, 2.6]]} />
      <Letter x={-20} y={79} size={8.6} {...IT}>0</Letter>
      <Letter x={7} y={77} size={8.6} {...IT}>4</Letter>
      <Letter x={21} y={79} size={8.6} {...IT}>8</Letter>
      <Still cx={0} cy={110} deg={4}><path d="M-1.2,-34L-0.8,-56H0.8L1.2,-34Z" fill={c('needle')} /></Still>
    </Dial>
    <Needle r={92} w={34} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);
const Speedo = () => (
  <>
    <Dial>
      <Graduation scale={speed} steps={[[5, 90, 96, 1.3], [10, 87, 96, 2], [20, 83, 96, 3.4]]} />
      <Numerals r={67} at={marks(speed, 20)} size={15.5} {...IT} />
      <Letter x={0} y={-30} size={11} {...IT}>km/h</Letter>
      <rect x={-36} y={42} width={72} height={34} rx={2} fill={c('lcd')} stroke={g('black')} strokeWidth={1.4} />
    </Dial>
    <Segments x={-30} y={45} n={6} cw={7.4} h={11.6} t={1.6} pitch={10.4} slant={4} color={c('lcd-ink')} ghost={c('lcd-ink', 0.08)} value={(f) => String(34_002 + Math.floor(f.d.trip / 1000))} />
    <Segments x={-19} y={60} n={5} cw={7.4} h={11.6} t={1.6} pitch={10.4} slant={4} color={c('lcd-ink')} ghost={c('lcd-ink', 0.08)} point={1} value={(f) => (f.d.trip / 1000).toFixed(1).replace('.', '')} />
    <Needle r={92} w={34} scale={speed} over={BNR34.over} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);
const Small = ({ hi, lo, icon, at }: { hi: string; lo: string; icon: 'temp' | 'fuel'; at: number }) => (
  <Dial>
    <Graduation scale={[[0, -58], [8, 58]]} steps={[[1, 78, 92, 4], [4, 70, 92, 8]]} />
    <Letter x={-46} y={-2} size={36} {...IT}>{lo}</Letter>
    <Letter x={46} y={-2} size={36} {...IT}>{hi}</Letter>
    <Icon k={icon} x={0} y={58} s={4.2} color={c('ink')} w={1.4} />
    <Still cx={0} cy={12} deg={at}><Pointer len={86} w0={12} w1={5} /></Still>
    <circle cy={12} r={20} fill={c('hub')} />
  </Dial>
);

// ------------------------------------------------------------------------------- the display on the centre console
const ROWS: { name: string; unit: string; value: (f: Frame) => string; fill?: (f: Frame) => number }[] = [
  { name: 'BOOST', unit: 'kg/cm²', value: (f) => press(f).toFixed(2), fill: (f) => (press(f) + 1) / 3 },
  { name: 'THROTTLE', unit: '%', value: (f) => String(Math.round(f.d.throttle * 100)), fill: (f) => f.d.throttle },
  { name: 'OIL-TEMP', unit: '℃', value: () => '---' },
  { name: 'W-TEMP', unit: '℃', value: () => '---' },
  { name: 'INT-TEMP', unit: '℃', value: () => '---' },
];
const press = (f: Frame) => intake(f.d.throttle, f.hud.boost, 1.0);
const Mfd = () => (
  <>
    <Face>
      <path d={box(0, 0, 134, 116, [10, 6, 6, 6])} fill={c('mfd-case')} stroke={g('black', 0.8)} strokeWidth={1.4} />
      <path d="M8,1.500H126" stroke={g('white', 0.22)} strokeWidth={1.2} />
      <rect x={6} y={8} width={122} height={90} rx={2} fill={c('mfd')} stroke={g('black')} strokeWidth={1.6} />
      <rect x={7} y={9} width={120} height={11} fill={c('mfd-head')} />
      <Letter x={11} y={17.4} size={7.6} anchor="start" color={c('mfd-ink')} wd={110}>MULTI FUNCTION DISPLAY</Letter>
      {ROWS.map((r, i) => (
        <g key={r.name}>
          <Letter x={10} y={31.5 + i * 15.4} size={8} anchor="start" color={c('mfd-ink')} wd={86}>{r.name}</Letter>
          <rect x={48} y={24.6 + i * 15.4} width={34} height={8} fill={c('mfd-bed')} stroke={c('mfd-ink', 0.45)} strokeWidth={0.6} />
          <Letter x={109.5} y={31.5 + i * 15.4} size={6} anchor="start" color={c('mfd-ink', 0.8)} wd={78}>{r.unit}</Letter>
          <path d={`M9,${35.4 + i * 15.4}H125`} stroke={c('mfd-ink', 0.14)} strokeWidth={0.6} />
        </g>
      ))}
      {['DISP', 'RETURN', 'MENU', 'MODE'].map((t, i) => (
        <g key={t}>
          <path d={box(9 + i * 25, 102, 21, 9, 2.4)} fill={c('mfd-key')} stroke={g('black', 0.6)} strokeWidth={0.7} />
          <Letter x={19.5 + i * 25} y={108.400} size={5} color={c('mfd-ink', 0.9)} wd={92}>{t}</Letter>
        </g>
      ))}
      <circle cx={119} cy={106.5} r={5.6} fill={c('mfd-key')} stroke={g('white', 0.2)} strokeWidth={0.8} />
    </Face>
    {ROWS.map((r, i) => (
      <Figure key={r.name} x={84} y={24 + i * 15.4} w={24} h={9.5} base={0.79} size={9.4} color={c('mfd-ink')} wd={88} wt={650} value={r.value} />
    ))}
    {ROWS.map((r, i) => r.fill && <Bar key={r.name} x={48.4} y={25 + i * 15.4} w={33.2} h={7.2} color={c('mfd-bar')} value={r.fill} steps={66} />)}
  </>
);

const spokes = (
  <>
    <path d="M-28,-4L-11,-6H11L28,-4V3L11,6L5,28H-5L-11,6L-28,3Z" fill={c('wheel-2')} />
    <circle r={12.4} fill={c('wheel')} stroke={g('black', 0.6)} strokeWidth={0.8} />
    <circle r={9.4} fill="none" stroke={c('ring-2', 0.7)} strokeWidth={0.8} />
    <path d="M-7.500,-7.500A11.5,11.5 0 0 1 7.500,-7.5" fill="none" stroke={g('white', 0.3)} strokeWidth={1} />
  </>
);
/** leather with a titanium cap */
const knob = (
  <>
    <circle r={6.6} fill={c('knob')} stroke={g('black', 0.8)} strokeWidth={0.9} />
    <circle r={4.4} fill={c('ring')} stroke={g('black', 0.5)} strokeWidth={0.6} />
    <path d="M-2.800,-2.600A4,4 0 0 1 2.400,-3" fill="none" stroke={g('white', 0.8)} strokeWidth={0.9} strokeLinecap="round" />
  </>
);
const PRINT: Print = { ink: c('mfd-ink'), bed: c('mfd'), ghost: c('mfd-ink', 0.07), gear: c('mfd-bar'), slant: 9, letters: { it: 9, wd: 104, wt: 620 } };

function Full() {
  return (
    <Board w={440} h={236}>
      <Face>
        <defs>
          <Shade id="gt-dash" stops={[[0, c('dash-2')], [0.18, c('dash')], [1, c('dash')]]} />
          <Shade id="gt-panel" box={[150, 10, 400, 160]} stops={[[0, c('ring')], [0.3, c('panel')], [0.55, c('panel-2')], [1, c('panel')]]} />
          <pattern id="gt-brush" width={440} height={3} patternUnits="userSpaceOnUse"><path d="M0,0.5H440" stroke={g('white', 0.07)} strokeWidth={0.6} /><path d="M0,2H440" stroke={g('black', 0.1)} strokeWidth={0.6} /></pattern>
        </defs>
        <path d={box(0, 110, 440, 126, [4, 4, 9, 9])} fill="url(#gt-dash)" />
        <path d="M140,160V34C140,14 156,2 184,2H396C424,2 440,14 440,34V160Z" fill={c('hood')} />
        <path d="M141.500,36C141.500,15 157,3.500 184,3.500H396C423,3.500 438.500,15 438.500,36" fill="none" stroke={g('white', 0.2)} strokeWidth={1.3} />
        <path d="M147,154V46C147,24 164,13 190,13H390C416,13 433,24 433,46V154Z" fill="url(#gt-panel)" stroke={g('black', 0.8)} strokeWidth={1.4} />
        <path d="M147,154V46C147,24 164,13 190,13H390C416,13 433,24 433,46V154Z" fill="url(#gt-brush)" />
        <path d={box(279, 128, 22, 20, 3)} fill={g('black', 0.75)} />
      </Face>
      <Region x={0} y={2} w={134} h={116} of={[0, 0, 134, 116]}><Mfd /></Region>
      <Region x={165} y={20} w={122} h={122} of={[-106, -106, 212, 212]}><Tach /></Region>
      <Region x={293} y={20} w={122} h={122} of={[-106, -106, 212, 212]}><Speedo /></Region>
      <Region x={149} y={108} w={42} h={42} of={[-108, -108, 216, 216]}><Small lo="C" hi="H" icon="temp" at={-8} /></Region>
      <Region x={389} y={108} w={42} h={42} of={[-108, -108, 216, 216]}><Small lo="E" hi="F" icon="fuel" at={26} /></Region>
      <Telltale k="brake" x={290} y={133} s={0.62} tone="lamp-red" />
      <Telltale k="lights" x={284.500} y={142.500} s={0.5} tone="lamp-green" />
      <Telltale k="beam" x={296} y={142.500} s={0.55} tone="lamp-blue" />
      <SteeringWheel cx={40} cy={198} r={31} w={6}>{spokes}</SteeringWheel>
      <Pedals x={86} y={168} />
      <Shifter x={184} y={196.5} gate={GATE6L} dx={20} dy={13} size={9} knob={knob} />
      <Readout print={PRINT} />
    </Board>
  );
}

export const Bnr34 = ({ touch }: ClusterProps) =>
  touch ? <Compact of={[-106, -106, 212, 190]} panel={c('hood', 0.92)} print={PRINT}><Tach /></Compact> : <Full />;
