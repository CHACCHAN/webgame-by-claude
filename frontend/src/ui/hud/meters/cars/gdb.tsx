import type { ReactNode } from 'react';
import { c, Band, Board, Face, Glow, Graduation, Lamp, Letter, Needle, Numerals, Pointer, Region, Segments, Still, Ticks, type Frame } from '../kit';
import { angleOf, intake, marks } from '../scale';
import { GDB, GDB_BOOST } from '../dials';
import { Icon, Telltale } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { box, Compact, g, GATE5, Pedals, Readout, Shade, Shifter, Spot, SteeringWheel, type Print } from './console';

/**
 * Impreza WRX STI GDB: three dials in broad silver rings under one arch that glows red with the lamps on; the figures
 * are red themselves, the needles pale. The rev counter stands in the middle, with the REV lamp the driver sets under
 * its top (set here to the game's own limit); left the levels with the centre differential's column between them,
 * right the speedometer over a two-line red display. Boost: the round gauge of the option set, down on the console.
 * (Sources, and what is estimated: docs/METERS.md.)
 */
const { speed, tach } = GDB;
const N = { wd: 100, wt: 600 } as const;
const R = 100;

const Dial = ({ children, wide = 9 }: { children?: ReactNode; wide?: number }) => (
  <Face>
    <defs>
      <Shade id="gd-ring" stops={[[0, c('ring')], [0.35, c('ring-2')], [0.6, c('ring-3')], [1, c('ring')]]} />
      <Spot id="gd-face" at={[0.5, 0.3, 0.8]} stops={[[0, c('face-2')], [1, c('face')]]} />
    </defs>
    <circle r={R + wide + 1.5} fill={g('black', 0.7)} />
    <circle r={R + wide / 2} fill="none" stroke="url(#gd-ring)" strokeWidth={wide} />
    <circle r={R + 0.6} fill={g('black')} />
    <circle r={R} fill="url(#gd-face)" />
    {children}
  </Face>
);
const needle = (
  <>
    <Pointer len={90} w0={4.6} w1={2} />
    <circle r={13} fill={c('hub')} />
    <circle r={12.4} fill="none" stroke={g('white', 0.12)} strokeWidth={1} />
  </>
);
const atLimit = (f: Frame) => f.hud.rpm > f.hud.redline * 0.95;

export const Tach = () => (
  <>
    <Dial wide={12}>
      <Graduation scale={tach} to={7.95} steps={[[0.1, 92, 97, 0.9], [0.5, 88, 97, 1.8], [1, 83, 97, 3]]} />
      <Band cx={0} cy={0} r0={86} r1={97} a0={angleOf(tach, GDB.red)} a1={angleOf(tach, 9)} />
      <Ticks cx={0} cy={0} r0={86} r1={97} degs={marks(tach, 0.2, 8.2, 8.8).map((m) => m.deg)} w={1} color={c('face')} />
      <Numerals r={67} at={marks(tach, 1)} size={19} {...N} />
      <Letter x={0} y={-41} size={8.6} {...N}>x1000r/min</Letter>
      <circle cx={0} cy={-29.5} r={6.4} fill={c('lamp-off')} />
      <Letter x={0} y={-15.5} size={6.6} {...N}>REV</Letter>
      <path d={box(-25, 52, 50, 14, 2)} fill={c('lamp-off', 0.55)} />
    </Dial>
    <Lamp x={-14} y={-43.5} w={28} h={28} on={atLimit}>
      <circle cx={0} cy={-29.5} r={13} fill={c('lamp-red', 0.3)} />
      <circle cx={0} cy={-29.5} r={6.8} fill={c('lamp-red')} />
    </Lamp>
    <Needle r={92} w={30} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);

const Speedo = () => (
  <>
    <Dial>
      <Graduation scale={speed} steps={[[2, 92, 97, 0.9], [10, 88, 97, 1.8], [20, 83, 97, 3]]} />
      <Numerals r={68} at={marks(speed, 20)} size={16} {...N} />
      <Letter x={0} y={-34} size={10.5} {...N}>km/h</Letter>
      <rect x={-34} y={42} width={68} height={37} rx={2} fill={c('lcd')} stroke={g('black')} strokeWidth={1.2} />
    </Dial>
    <Segments x={-19} y={45.500} n={4} cw={8.4} h={13} t={1.7} pitch={11.6} slant={4} color={c('lcd-ink')} ghost={c('lcd-ink', 0.1)} point={1} value={(f) => (f.d.trip / 1000).toFixed(1).replace('.', '')} />
    <Segments x={-31} y={62} n={6} cw={7.6} h={12} t={1.6} pitch={10.4} slant={4} color={c('lcd-ink')} ghost={c('lcd-ink', 0.1)} value={(f) => `0${48_065 + Math.floor(f.d.trip / 1000)}`} />
    <Needle r={92} w={30} scale={speed} over={GDB.over} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

/** fuel, the differential's six steps, water: they stand still */
const Levels = () => (
  <Dial>
    <Letter x={0} y={-60} size={11.5} {...N}>DCCD</Letter>
    {Array.from({ length: 6 }, (_, i) => <rect key={i} x={-7.5} y={-48 + i * 17.5} width={15} height={12.5} rx={2} fill={i === 2 ? c('ink') : 'none'} stroke={c('ink')} strokeWidth={1.5} />)}
    {([[-1, 'F', 'E', 'fuel', 0.62], [1, 'H', 'C', 'temp', 0.48]] as const).map(([s, hi, lo, icon, at]) => (
      <g key={hi}>
        <Graduation cx={s * 34} cy={0} scale={[[0, s * 128], [8, s * 52]]} steps={[[1, 46, 54, 1.6], [4, 43, 56, 3.4]]} />
        <Letter x={s * 60} y={-42} size={17} {...N}>{hi}</Letter>
        <Letter x={s * 60} y={56} size={17} {...N}>{lo}</Letter>
        <Icon k={icon} x={s * 34} y={32} s={1.8} color={c('ink')} w={1.5} />
        <Still cx={s * 34} cy={0} deg={s * (128 - at * 76)}><Pointer len={48} w0={4} w1={2} /></Still>
        <circle cx={s * 34} cy={0} r={8} fill={c('hub')} />
      </g>
    ))}
  </Dial>
);

const Boost = () => (
  <>
    <Dial wide={10}>
      <Graduation scale={GDB_BOOST} steps={[[0.1, 86, 95, 1.8], [0.5, 78, 95, 5]]} />
      <Numerals r={56} at={marks(GDB_BOOST, 1)} size={30} {...N} />
      <Letter x={0} y={-22} size={17} {...N}>BOOST</Letter>
      <Letter x={0} y={72} size={14} {...N}>x100kPa</Letter>
    </Dial>
    <Needle r={92} w={40} scale={GDB_BOOST} value={(f) => intake(f.d.throttle, f.hud.boost, 1.2, -0.75)}>
      <Pointer len={86} tail={18} w0={8} w1={4} />
      <circle r={17} fill={c('hub')} />
    </Needle>
  </>
);

const spokes = (
  <>
    <path d="M-28,-5L-10,-6H10L28,-5V1L11,5L4.5,28H-4.5L-11,5L-28,1Z" fill={c('wheel-2')} />
    <path d="M-28,-4H-12M12,-4H28" stroke={c('stitch')} strokeWidth={0.8} strokeDasharray="1.6 1.2" />
    <circle r={11.8} fill={c('wheel')} stroke={g('black', 0.6)} strokeWidth={0.8} />
    <path d="M-7.500,-7.200A11,11 0 0 1 7.500,-7.2" fill="none" stroke={g('white', 0.32)} strokeWidth={1} />
  </>
);
const knob = (
  <>
    <circle r={6.6} fill={c('knob')} stroke={g('black', 0.8)} strokeWidth={0.9} />
    <circle r={4.8} fill="none" stroke={c('stitch')} strokeWidth={0.8} strokeDasharray="1.6 1.2" />
    <ellipse cx={-1.600} cy={-2.600} rx={2.2} ry={1.3} fill={g('white', 0.4)} />
  </>
);
const PRINT: Print = { ink: c('lcd-ink'), bed: c('lcd'), ghost: c('lcd-ink', 0.09), slant: 5, letters: N };

function Full() {
  return (
    <Board w={440} h={236}>
      <Face>
        <defs>
          <Shade id="gd-dash" stops={[[0, c('dash-2')], [0.2, c('dash')], [1, c('dash')]]} />
          <Spot id="gd-hood" box={[215, 128, 250]} stops={[[0, c('hood-2')], [0.55, c('hood-2')], [0.86, c('hood')], [1, c('hood')]]} />
        </defs>
        <path d={box(0, 146, 440, 90, [4, 4, 9, 9])} fill="url(#gd-dash)" />
        <path d="M0,164V118C0,48 92,0 218,0C346,0 440,48 440,118V164Z" fill="url(#gd-hood)" />
        <path d="M2,118C2,50 92,2 218,2C346,2 438,50 438,118" fill="none" stroke={g('white', 0.16)} strokeWidth={1.4} />
        <path d="M14,158V122C14,64 100,14 218,14C338,14 426,64 426,122V158Q220,170 14,158Z" fill={c('well')} />
        {/* the silver panel that joins the rings */}
        <path d="M60,154Q130,122 206,150Q280,122 350,154Q220,168 60,154Z" fill={c('ring-3')} />
      </Face>
      <Region x={13} y={48} w={114} h={114} of={[-112, -112, 224, 224]}><Levels /></Region>
      <Region x={278} y={34} w={128} h={128} of={[-112, -112, 224, 224]}><Speedo /></Region>
      <Region x={125} y={8} w={154} h={154} of={[-114, -114, 228, 228]}><Tach /></Region>
      <Telltale k="brake" x={118} y={36} s={0.9} tone="lamp-red" />
      <Telltale k="oil" x={104} y={48} s={0.8} tone="lamp-red" />
      <Telltale k="belt" x={287} y={26} s={0.85} tone="lamp-red" />
      <Telltale k="lights" x={304} y={32} s={0.75} tone="lamp-green" />
      <Telltale k="beam" x={270} y={18} s={0.85} tone="lamp-blue" />
      <SteeringWheel cx={42} cy={197} r={31} w={6}>{spokes}</SteeringWheel>
      <Pedals x={90} y={168} />
      <Shifter x={172} y={196.5} gate={GATE5} dx={18} dy={13} size={9} knob={knob} />
      <Region x={226} y={167} w={60} h={60} of={[-113, -113, 226, 226]}><Boost /></Region>
      <Readout print={PRINT} />
      {/* the arch over the dials takes the red of the shift lamp */}
      <Glow x={0} y={0} w={440} h={60} level={(f) => (atLimit(f) ? 1 : 0)}>
        <path d="M34,62C66,24 134,7 218,7C304,7 374,24 406,62" fill="none" stroke={c('lamp-red', 0.6)} strokeWidth={2.6} strokeLinecap="round" />
      </Glow>
    </Board>
  );
}

export const Gdb = ({ touch }: ClusterProps) =>
  touch ? <Compact of={[-113, -113, 226, 202]} panel={c('hood', 0.92)} print={PRINT}><Tach /></Compact> : <Full />;
