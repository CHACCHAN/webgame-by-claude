import { c, Board, Drums, Face, Lamp, Letter, Needle, Numerals, Pointer, Region, Segments, Ticks, type Frame } from '../kit';
import { marks } from '../scale';
import { AE86 } from '../dials';
import type { ClusterProps } from '../VehicleCluster';
import { BigGear, box, braked, g, GATE5, kmh, Pedals, roundKnob, Shade, Shifter, SteeringWheel, Well } from './console';

/**
 * Sprinter Trueno AE86, the analogue panel: one flat matt sheet with a joint down its middle, two dials without any
 * ring, orange needles with a block behind the hub, the scale turning yellow at 100 km/h; fuel, oil and water as
 * little level gauges at the foot. The figures under it are the fluorescent ones of the digital panel it could be
 * had with. (Sources, and what is estimated: docs/METERS.md.)
 */
const { speed, tach } = AE86;
const WIDE = { wd: 125, wt: 500 } as const;

const needle = (
  <>
    <Pointer len={69} w0={4.6} w1={3} />
    <rect x={-3.2} y={15} width={6.4} height={10} rx={0.8} fill={c('needle')} />
    <circle r={12} fill={c('hub')} />
    <circle r={11.6} fill="none" stroke={g('white', 0.1)} strokeWidth={0.8} />
  </>
);

/** the counter shows the way driven after the figure our car's drums stand at (invented) */
const odo = (f: Frame) => 86_053 + f.d.trip / 1000;
const trip = (f: Frame) => f.d.trip / 100;

const Speedo = () => (
  <>
    <Face>
      {([[0, 95, 'ink'], [100, 180, 'yellow']] as const).map(([v0, v1, color]) => (
        <g key={color}>
          <Ticks cx={0} cy={0} r0={64} r1={71} degs={marks(speed, 5, v0, v1).filter(({ v }) => v % 10).map((m) => m.deg)} w={1.3} color={c(color)} />
          <Ticks cx={0} cy={0} r0={63} r1={72} degs={marks(speed, 10, v0, v1).filter(({ v }) => v % 20).map((m) => m.deg)} w={2.8} color={c(color)} />
          <Ticks cx={0} cy={0} r0={62} r1={72} degs={marks(speed, 20, v0, v1).map((m) => m.deg)} w={4.2} color={c(color)} />
        </g>
      ))}
      <Numerals cx={0} cy={0} r={48.5} at={marks(speed, 20)} size={12} {...WIDE} />
      <Letter x={41} y={40} size={7.6} {...WIDE}>km/h</Letter>
      <rect x={-24} y={-31} width={48} height={11.4} fill={c('drum-bed')} />
      <rect x={-20} y={20} width={40} height={11.4} fill={c('drum-bed')} />
    </Face>
    <Drums x={-23.4} y={-31} n={6} cw={7.8} h={11.4} value={odo} size={9.2} wd={112} wt={500} />
    <Drums x={-19} y={20} n={4} cw={9.5} h={11.4} value={trip} tenth size={9.2} wd={112} wt={500} />
    <Needle cx={0} cy={0} r={70} w={26} scale={speed} over={AE86.over} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

const Tach = () => (
  <>
    <Face>
      <Ticks cx={0} cy={0} r0={66} r1={71} degs={marks(tach, 0.1, 0, 6.9).filter(({ v }) => Math.abs(v * 2 - Math.round(v * 2)) > 0.01).map((m) => m.deg)} w={1} />
      <Ticks cx={0} cy={0} r0={64.5} r1={72} degs={marks(tach, 0.5, 0, 6.9).filter(({ v }) => v % 1).map((m) => m.deg)} w={1.8} />
      <Ticks cx={0} cy={0} r0={62} r1={72} degs={marks(tach, 1, 0, 7).map((m) => m.deg)} w={3.4} />
      <Ticks cx={0} cy={0} r0={64.5} r1={72} degs={marks(tach, 0.1, 7.1, AE86.red - 0.05).map((m) => m.deg)} w={1.8} color={c('yellow')} />
      <Ticks cx={0} cy={0} r0={62} r1={72} degs={marks(tach, 0.1, AE86.red).map((m) => m.deg)} w={2.5} color={c('red')} />
      <Numerals cx={0} cy={0} r={50.5} at={marks(tach, 1)} size={13} {...WIDE} />
      <Letter x={2} y={29} size={7.4} {...WIDE}>x1000r/min</Letter>
    </Face>
    <Needle cx={0} cy={0} r={70} w={26} scale={tach} value={(f) => f.hud.rpm / 1000}>{needle}</Needle>
  </>
);

/** one of the three little level gauges: its scale, its letters, and its hanging needle (they stand still) */
const Level = ({ x, y, w, lo, hi, name, at }: { x: number; y: number; w: number; lo: string; hi: string; name: string; at: number }) => (
  <>
    <path d={`M${x},${y}h${w * 0.3}M${x + w * 0.34},${y}h${w * 0.32}M${x + w * 0.7},${y}h${w * 0.3}`} stroke={c('ink')} strokeWidth={1.7} />
    <Letter x={x + 2} y={y + 11} size={7} {...WIDE}>{lo}</Letter>
    <Letter x={x + w / 2} y={y + 11} size={7} {...WIDE}>{name}</Letter>
    <Letter x={x + w - 2} y={y + 11} size={7} {...WIDE}>{hi}</Letter>
    <path d={`M${x + 4 + at * (w - 8)},${y - 2}l${(0.5 - at) * 12},17`} stroke={c('needle')} strokeWidth={2.2} />
  </>
);

/** the words of the warning columns, printed dark; lit ones lie over them */
const WORDS = [[15, 'BRAKE', 'lamp-red'], [15, 'DOOR', 'lamp-red'], [15, 'REAR', 'lamp-amber'], [386, 'LIGHTS', 'lamp-green'], [386, 'CHECK', 'lamp-amber'], [386, 'CHARGE', 'lamp-red']] as const;
const lineOf = (i: number) => 60 + (i % 3) * 15;
const Word = ({ i, lit }: { i: number; lit?: boolean }) => <Letter x={WORDS[i][0]} y={lineOf(i)} size={7.4} anchor="start" color={c(lit ? WORDS[i][2] : 'lamp-off')} {...WIDE}>{WORDS[i][1]}</Letter>;

const spokes = (
  <>
    <path d="M-27,0H27M0,2V27" stroke={c('wheel-2')} strokeWidth={8.5} />
    <path d="M-27,-4H27" stroke={g('white', 0.2)} strokeWidth={0.8} />
    <path d={box(-12.5, -8.5, 25, 18, 4)} fill={c('wheel')} stroke={g('black', 0.5)} strokeWidth={0.8} />
    <path d="M-8.5,-6.6H8.5" stroke={g('white', 0.28)} strokeWidth={0.8} />
  </>
);

function Full() {
  return (
    <Board w={440} h={236}>
      <Face>
        <defs>
          <Shade id="ae86-hood" stops={[[0, c('hood-2')], [0.03, c('hood')], [1, c('hood')]]} />
          <Shade id="ae86-panel" stops={[[0, c('panel-2')], [0.3, c('panel')], [1, c('panel')]]} />
          <Shade id="ae86-glass" box={[60, 0, 190, 150]} stops={[[0, g('white', 0.1)], [0.62, g('white', 0.02)], [0.63, g('white', 0)]]} />
        </defs>
        <path d={box(0, 0, 440, 236, [16, 16, 9, 9])} fill="url(#ae86-hood)" />
        <path d={box(7, 9, 426, 145, 5)} fill="url(#ae86-panel)" stroke={g('black', 0.8)} strokeWidth={1.4} />
        <path d="M219,10V153" stroke={g('black', 0.6)} strokeWidth={1.3} />
        <path d="M220.3,10V153" stroke={g('white', 0.08)} strokeWidth={1} />
        <Level x={13} y={122} w={46} lo="E" hi="F" name="FUEL" at={0.62} />
        <Level x={347} y={124} w={38} lo="L" hi="H" name="OIL" at={0.5} />
        <Level x={391} y={124} w={38} lo="C" hi="H" name="TEMP" at={0.45} />
        <path d="M210,20h-5v-3.4l-6.6,6 6.6,6V25.200h5Z M229,20h5v-3.400l6.6,6 -6.6,6V25.200h-5Z" fill={c('lamp-off')} />
        {WORDS.map((_, i) => <Word key={i} i={i} />)}
        <Well x={291} y={165} w={141} h={63} r={5} fill={c('vfd-bed')} />
        <Letter x={426} y={179} size={7.4} anchor="end" color={c('live', 0.85)} {...WIDE}>km/h</Letter>
        <Letter x={312} y={179} size={7.4} color={c('live', 0.85)} {...WIDE}>GEAR</Letter>
      </Face>
      <Region x={60} y={22} w={160} h={130} of={[-80, -80, 160, 130]}><Speedo /></Region>
      <Region x={222} y={22} w={160} h={130} of={[-80, -80, 160, 130]}><Tach /></Region>
      {WORDS.map((_, i) => (
        <Lamp key={i} x={WORDS[i][0] - 1} y={lineOf(i) - 8} w={46} h={11} on={(f) => (i === 0 ? braked(f) : i === 3 ? f.d.lamps > 0 : false)}><Word i={i} lit /></Lamp>
      ))}
      <Lamp x={209} y={36} w={20} h={13} on={(f) => f.d.lamps === 2} still>
        <path d="M218.5,37.5a5.5,4.8 0 0 1 0,9.600h-2.600v-9.600Z" fill={c('lamp-blue')} />
        <path d="M213.8,38.400h-4.400M213.8,41h-4.400M213.8,43.600h-4.400M213.8,46.200h-4.4" stroke={c('lamp-blue')} strokeWidth={1.1} />
      </Lamp>
      <Face><path d={box(7, 9, 426, 145, 5)} fill="url(#ae86-glass)" /></Face>
      <SteeringWheel cx={42} cy={196} r={31}>{spokes}</SteeringWheel>
      <Pedals x={90} y={168} />
      <Shifter x={176} y={196.5} gate={GATE5} dx={19} dy={13} size={9} knob={roundKnob} />
      <BigGear x={296} y={186} w={32} h={34} />
      <Segments x={338} y={183} n={3} cw={20.5} h={39} pitch={28} t={4.8} value={kmh} />
    </Board>
  );
}

/** Between a phone's controls: the rev counter as it is, and the figures. */
const Compact = () => (
  <Board w={228} h={118}>
    <Face>
      <path d={box(0, 0, 228, 118, 9)} fill={c('panel', 0.9)} stroke={c('hood')} strokeWidth={2} />
      <Well x={131} y={8} w={90} h={52} r={5} fill={c('vfd-bed')} />
      <Well x={131} y={65} w={90} h={45} r={5} fill={c('vfd-bed')} />
      <Letter x={215} y={105} size={8} anchor="end" color={c('live', 0.85)} {...WIDE}>km/h</Letter>
    </Face>
    <Region x={2} y={6} w={130} h={106} of={[-78, -78, 156, 127.2]}><Tach /></Region>
    <Segments x={135} y={14} n={3} cw={21} h={40} pitch={28.5} t={4.8} value={kmh} />
    <BigGear x={138} y={71} w={34} h={34} />
  </Board>
);

export const Ae86 = ({ touch }: ClusterProps) => (touch ? <Compact /> : <Full />);
