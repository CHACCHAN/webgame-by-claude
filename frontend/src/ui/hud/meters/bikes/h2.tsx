import { c, Board, Face, Glow, Lamp, Letter, Needle, Region, Reveal, Segments, type Frame } from '../kit';
import { angleOf, band, marks, polar } from '../scale';
import { H2 } from '../dials';
import { Icon, telltale, type IconName } from '../icons';
import type { ClusterProps } from '../VehicleCluster';
import { box, g, gearName, kmh, Shade, Spot } from '../cars/console';
import { Foot, Grip, Lean, Order, Silencer } from './controls';

/**
 * Ninja H2: one black rev counter that begins low on the right and runs round to one o'clock, its red numerals coming
 * alight as the needle passes them, a ring of cream diamonds inside; an arc of lamps round it; let into its right side
 * a blue reverse LCD with the supercharger's pressure, the trip, the gear and the speed. Below, the top yoke with the
 * key and the two ends of the handlebar. (Sources, and what is estimated: docs/METERS.md.)
 */
const { tach, red } = H2;
const N = { wd: 86, wt: 620 } as const;
/** What the compressor gives (0…1): the game has no pressure for it; a compressor driven by the crankshaft gives about
 * the square of the engine's speed, as far as the throttle is open. */
export const pressure = (f: Frame) => f.d.throttle * Math.min(1, (f.hud.rpm / f.hud.redline) ** 2);

const NUMERALS = [0, 1, 2, 3, 4, 6, 8, 10, 12, 14, 16];
const place = (v: number): [number, number] => {
  const [x, y] = polar(0, 0, 77, angleOf(tach, v));
  return [x, y + (v < 5 ? 4 : 5)];
};
const numeral = (v: number, color: string) => {
  const [x, y] = place(v);
  return <Letter key={v} x={x} y={y} size={v < 5 ? 11 : 14} color={color} {...N}>{v}</Letter>;
};
/** a mark of the inner ring: a diamond pointing at the hub */
const diamond = (v: number, big: boolean) => {
  const a = angleOf(tach, v), [x, y] = polar(0, 0, 61, a), l = big ? 4.6 : 1.7, w = big ? 1.7 : 1;
  return <path key={v} d={`M0,${-l}L${w},${-l * 0.3}L0,${l}L${-w},${-l * 0.3}Z`} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${a.toFixed(1)})`} fill={c(v >= red ? 'red' : 'cream')} />;
};
export const Tach = () => (
  <>
    <Face>
      <defs>
        <Spot id="h2-face" at={[0.42, 0.3, 0.85]} stops={[[0, c('face-2')], [0.6, c('face')], [1, c('face')]]} />
        <Shade id="h2-ring" stops={[[0, c('rim-2')], [0.4, c('rim')], [1, g('black')]]} />
      </defs>
      <circle r={101} fill="url(#h2-ring)" />
      <circle r={95} fill="url(#h2-face)" />
      <path d={band(0, 0, 90, 95, angleOf(tach, red), angleOf(tach, 16))} fill={c('red', 0.85)} />
      {marks(tach, 0.5, 0, 4).filter((m) => m.v % 1).map((m) => diamond(m.v, false))}
      {marks(tach, 0.5, 4, 16).filter((m) => m.v % 2).map((m) => diamond(m.v, false))}
      {NUMERALS.map((v) => diamond(v, true))}
      {NUMERALS.map((v) => numeral(v, c('numeral', 0.5)))}
      <Letter x={-52} y={8} size={8.4} anchor="start" color={c('cream')} {...N}>x1000</Letter>
      <Letter x={-46} y={17} size={8.4} anchor="start" color={c('cream')} {...N}>r/min</Letter>
      <circle r={15} fill={c('hub')} stroke={g('white', 0.1)} strokeWidth={1} />
    </Face>
    {NUMERALS.map((v) => {
      const [x, y] = place(v);
      return <Glow key={v} x={x - 11} y={y - 13} w={22} h={16} level={(f) => (f.hud.rpm / 1000 >= v - 0.15 || f.check ? 1 : 0)}>{numeral(v, c('numeral'))}</Glow>;
    })}
    <Needle r={92} w={34} scale={tach} over={4} value={(f) => f.hud.rpm / 1000}>
      <path d="M-3.4,-8L-1.7,-86Q0,-88 1.7,-86L3.4,-8Z" fill={c('needle')} />
      <path d="M-0.6,-10L-0.4,-84" stroke={g('white', 0.35)} strokeWidth={0.7} />
      <circle r={11} fill={c('hub')} stroke={g('white', 0.14)} strokeWidth={0.8} />
      <path d="M-9,-6A11,11 0 0 1 9,-6" fill="none" stroke={g('white', 0.2)} strokeWidth={1.2} />
    </Needle>
  </>
);

/** the arc of lamps, by the angle they stand at */
const ICONS: [number, IconName, string][] = [[-55, 'left', 'lamp-green'], [-42, 'fuel', 'lamp-amber'], [-30.5, 'engine', 'lamp-amber'], [17, 'beam', 'lamp-blue'], [41, 'right', 'lamp-green'], [135, 'oil', 'lamp-red'], [152, 'temp', 'lamp-red'], [168, 'battery', 'lamp-red']];
const R1 = 117;
const Lamps = () => (
  <>
    <Face>
      {ICONS.map(([a, k]) => { const [x, y] = polar(0, 0, R1, a); return <Icon key={k} k={k} x={x} y={y} s={1.45} color={c('lamp-off')} fill={k === 'left' || k === 'right'} />; })}
      {/* what the real arc lights at the key: ABS, the steering damper */}
      <g transform={`translate(${polar(0, 0, R1, -67.5).join(' ')})`} fill="none" stroke={c('lamp-off')} strokeWidth={1.2}><circle r={5.6} /><path d="M-7,-5A8.6,8.6 0 0 0 -7,5M7,-5A8.6,8.6 0 0 1 7,5" /></g>
      {([[-79.5, 'KIBS'], [-91.5, 'ESD']] as const).map(([a, t]) => { const [x, y] = polar(0, 0, R1, a); return <g key={t}><rect x={x - 9} y={y - 4.6} width={18} height={9.2} rx={2} fill={c('lamp-off')} /><Letter x={x} y={y + 2.4} size={6.6} color={g('black', 0.85)} wd={90} wt={700}>{t}</Letter></g>; })}
      <Letter x={polar(0, 0, R1, 4)[0]} y={polar(0, 0, R1, 4)[1] + 3.6} size={10} color={c('lamp-off')} wd={82} wt={600}>KTRC</Letter>
      <Letter x={polar(0, 0, R1, 29)[0]} y={polar(0, 0, R1, 29)[1] + 4.6} size={13} color={c('lamp-off')} wd={100} wt={500}>N</Letter>
    </Face>
    <Lamp x={polar(0, 0, R1, 4)[0] - 12} y={polar(0, 0, R1, 4)[1] - 8} w={24} h={15} on={telltale.slip!}>
      <Letter x={polar(0, 0, R1, 4)[0]} y={polar(0, 0, R1, 4)[1] + 3.6} size={10} color={c('lamp-amber')} wd={82} wt={600}>KTRC</Letter>
    </Lamp>
    <Lamp x={polar(0, 0, R1, 29)[0] - 9} y={polar(0, 0, R1, 29)[1] - 9} w={18} h={18} on={(f) => f.hud.gear === 0 || f.d.hold}>
      <Letter x={polar(0, 0, R1, 29)[0]} y={polar(0, 0, R1, 29)[1] + 4.6} size={13} color={c('lamp-green')} wd={100} wt={500}>N</Letter>
    </Lamp>
    {ICONS.map(([a, k, tone]) => {
      const [x, y] = polar(0, 0, R1, a);
      return <Lamp key={k} x={x - 12} y={y - 10} w={24} h={20} on={telltale[k] ?? (() => false)}><Icon k={k} x={x} y={y} s={1.45} color={c(tone)} fill={k === 'left' || k === 'right'} /></Lamp>;
    })}
  </>
);

/** the LCD's contents in a box of 292 × 76 */
const Lcd = () => (
  <>
    <Face>
      <defs>
        <Shade id="h2-lcd" box={[0, 0, 60, 90]} stops={[[0, c('lcd-2')], [1, c('lcd')]]} />
      </defs>
      <rect width={292} height={76} fill="url(#h2-lcd)" />
      <Letter x={6} y={12} size={9} anchor="start" color={c('white')} {...N}>KTRC</Letter>
      <rect x={35} y={3.6} width={14} height={11} rx={2} fill={c('white')} />
      <Letter x={42} y={12.4} size={9} color={c('lcd')} wd={90} wt={750}>1</Letter>
      <Letter x={6} y={27} size={9} anchor="start" color={c('white')} {...N}>GEAR</Letter>
      <Letter x={64} y={12} size={9} anchor="start" color={c('white')} {...N}>BOOST</Letter>
      <path d="M64,15.5H188" stroke={c('white')} strokeWidth={0.9} />
      {BLOCKS.map((x, i) => <rect key={i} x={x} y={26.5 - i * 0.55} width={6} height={3 + i * 0.55} fill={c('ghost')} />)}
      <Letter x={200} y={12} size={9} anchor="start" color={c('white')} {...N}>TRIP A</Letter>
      <Letter x={287} y={12} size={8} anchor="end" color={c('white')} {...N}>km</Letter>
      <Letter x={287} y={71} size={12.5} anchor="end" color={c('white')} wd={94} wt={650}>km/h</Letter>
    </Face>
    <Reveal x={64} y={18} w={124} h={14} value={pressure} steps={16}>
      {BLOCKS.map((x, i) => <rect key={i} x={x} y={26.5 - i * 0.55} width={6} height={3 + i * 0.55} fill={c('white')} />)}
    </Reveal>
    <Segments x={234} y={3} n={4} cw={7} h={11} t={1.5} pitch={9} slant={0} point={1} color={c('white')} ghost={c('ghost')} value={(f) => (f.d.trip / 100).toFixed(0).padStart(2, '0')} />
    <Segments x={8} y={32} n={1} cw={23} h={40} t={5} slant={0} color={c('white')} ghost={c('ghost')} value={gearName} />
    <Segments x={146} y={32} n={3} cw={26} h={40} pitch={35} t={5.2} slant={0} color={c('white')} ghost={c('ghost')} value={kmh} />
    {/* the quick shifter's badge lights while a gear goes in */}
    <Badge x={42} y={36} t="KQS" on={(f) => f.d.shifting} />
    <Badge x={42} y={56} t="KEBC" on={(f) => f.d.throttle < 0.02 && f.hud.speedKmh > 5 && f.hud.gear > 0} />
  </>
);
const BLOCKS = Array.from({ length: 16 }, (_, i) => 64 + i * 7.8);
const Badge = ({ x, y, t, on }: { x: number; y: number; t: string; on: (f: Frame) => boolean }) => (
  <>
    <Face><rect x={x} y={y} width={32} height={13} rx={2.5} fill={c('ghost')} /><Letter x={x + 16} y={y + 9.8} size={9} color={c('lcd')} {...N}>{t}</Letter></Face>
    <Lamp x={x} y={y} w={32} h={13} on={on}><rect x={x} y={y} width={32} height={13} rx={2.5} fill={c('white')} /><Letter x={x + 16} y={y + 9.8} size={9} color={c('lcd')} wd={86} wt={750}>{t}</Letter></Lamp>
  </>
);

/** the H2's one big silencer, on its right */
const EXHAUST = <Silencer x={11} y={-19.5} r={4} ry={5} />;
const bolt = (x: number, y: number) => <g key={x}><circle cx={x} cy={y} r={7} fill={c('rim')} stroke={g('white', 0.12)} strokeWidth={0.8} /><circle cx={x} cy={y} r={4.6} fill={c('dash')} stroke={g('black', 0.7)} strokeWidth={0.8} /></g>;

function Full() {
  return (
    <Board w={440} h={236}>
      <Face>
        <defs>
          <Shade id="h2-dash" stops={[[0, c('dash-2')], [0.5, c('dash')], [1, c('dash')]]} />
          <Shade id="h2-house" stops={[[0, c('rim-2')], [0.12, c('rim')], [1, c('dash')]]} />
          <Shade id="h2-yoke" stops={[[0, c('yoke-2')], [0.3, c('yoke')], [1, c('yoke-3')]]} />
          <Shade id="h2-lip" stops={[[0, g('white', 0.1)], [1, g('white', 0.75)]]} />
        </defs>
        {/* the cowl's inside, with its rubber-headed bolts */}
        <path d="M2,56Q26,3 97,1Q160,0 192,20H424Q438,22 439,42V170H1V74Q0,64 2,56Z" fill="url(#h2-dash)" />
        <path d="M2,56Q26,3 97,1Q160,0 192,20H424Q437,22 438,40" fill="none" stroke={g('white', 0.22)} strokeWidth={1.2} />
        {bolt(10, 34)}{bolt(184, 14)}{bolt(12, 156)}
        <circle cx={97} cy={90} r={88} fill={g('black')} stroke={c('rim')} strokeWidth={3.5} />
        <circle cx={97} cy={90} r={89.6} fill="none" stroke={g('white', 0.16)} strokeWidth={0.8} />
      </Face>
      <Region x={9} y={2} w={176} h={176} of={[-133.3, -133.3, 266.6, 266.6]}><Tach /><Lamps /></Region>
      <Face>
        <path d={box(128, 37, 306, 101, 9)} fill="url(#h2-house)" stroke={g('black', 0.8)} strokeWidth={1.2} />
        <path d={box(133, 42, 296, 89, 5)} fill={g('black')} />
        <path d="M135,131.5H428" stroke="url(#h2-lip)" strokeWidth={2.4} strokeLinecap="round" opacity={0.55} />
      </Face>
      <Region x={136} y={47} w={290} h={77} of={[0, 0, 292, 76]}><Lcd /></Region>
      {/* the top yoke: fork tops, the key */}
      <Face>
        <path d="M0,172Q30,158 80,164H360Q410,158 440,172V236H0Z" fill="url(#h2-yoke)" />
        <path d="M0,172Q30,158 80,164H360Q410,158 440,172" fill="none" stroke={g('white', 0.3)} strokeWidth={1.2} />
        <circle cx={176} cy={200} r={19} fill={c('dash')} stroke={g('white', 0.16)} strokeWidth={0.9} />
        <circle cx={176} cy={200} r={14.5} fill={c('metal-2')} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <circle cx={176} cy={200} r={8.5} fill={c('dash')} />
        <rect x={174} y={183} width={4} height={26} rx={1.6} fill={g('black')} stroke={g('white', 0.25)} strokeWidth={0.6} />
      </Face>
      <Grip x={0} y={171} side="left" />
      <Foot x={107} y={178} side="left" />
      <Order x={143} y={171} />
      <Lean x={248} y={221} s={0.84} machine={EXHAUST} />
      <Foot x={304} y={178} side="right" />
      <Grip x={336} y={171} side="right" />
    </Board>
  );
}

const Compact = () => (
  <Board w={228} h={118}>
    <Face>
      <defs><Shade id="h2-lcd2" box={[0, 0, 60, 120]} stops={[[0, c('lcd-2')], [1, c('lcd')]]} /></defs>
      <path d={box(0.5, 0.5, 227, 117, 9)} fill={g('black')} stroke={c('rim-2')} strokeWidth={2} />
    </Face>
    <Region x={2} y={2} w={118} h={114} of={[-101, -101, 201, 194]} className="mt-clip"><Tach /></Region>
    <Face>
      <path d={box(96, 7, 126, 104, 5)} fill={c('rim')} stroke={g('black')} strokeWidth={1} />
      <path d={box(100, 11, 118, 96, 2)} fill="url(#h2-lcd2)" />
      <Letter x={213} y={64.5} size={9} anchor="end" color={c('white')} {...N}>km/h</Letter>
      <Letter x={105} y={64.5} size={8} anchor="start" color={c('white')} {...N}>BOOST</Letter>
    </Face>
    <Segments x={112} y={16} n={3} cw={24} h={38} pitch={33.5} t={5} slant={0} color={c('white')} ghost={c('ghost')} value={kmh} />
    <Reveal x={105} y={67} w={108} h={6} value={pressure} steps={16}>
      {Array.from({ length: 16 }, (_, i) => <rect key={i} x={105 + i * 6.8} y={67.5} width={5.2} height={5} fill={c('white')} />)}
    </Reveal>
    <Lean x={134} y={104} s={0.43} machine={EXHAUST} bare />
    <Segments x={188} y={77} n={1} cw={17} h={26} t={4} slant={0} color={c('white')} ghost={c('ghost')} value={gearName} />
  </Board>
);

export const NinjaH2 = ({ touch }: ClusterProps) => (touch ? <Compact /> : <Full />);
