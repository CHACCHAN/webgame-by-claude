import { c, Board, Face, Figure, Graduation, Lamp, Letter, Moving, Needle, Numerals, Pointer, Region, type Frame } from '../kit';
import { marks, type Scale } from '../scale';
import { F15_KT, F15_NOZ, F15_RPM } from '../dials';
import type { ClusterProps } from '../parts';
import { box, g, Shade, Spot } from '../cars/console';
import { Bands, braking, Caption, Compact, deg, feet, Glass, HeadingTape, kmh, knots, Ladder, mach, n2, nozzle, Rivets, Rudders, Throttles, UpTape } from './cockpit';

/**
 * The F-15's front office: round dials on blue-grey sheet metal round the head-up display. The dials' faces, their
 * places beside each other, the black and yellow handles and the landing gear's handle are drawn after photographs of
 * an F-15A / C cockpit and of a retired F-15J's (docs/METERS.md); the panel under the glass is the older aircraft's
 * HUD control panel on the F-15J, the later up-front control's keys and lit figures on the F-15C.
 */
type Mark = 'j' | 'c';

export const Defs = () => (
  <defs>
    <Shade id="f15-wall" stops={[[0, c('panel-2')], [0.16, c('panel')], [1, c('panel-3')]]} />
    <Shade id="f15-case" stops={[[0, c('case-2')], [0.09, c('case')], [1, c('case')]]} />
    <Shade id="f15-hood" stops={[[0, c('hood-2')], [0.5, c('hood')], [1, g('black')]]} />
    <Shade id="f15-grip" flat stops={[[0, c('grip-2')], [0.28, c('grip-3')], [0.7, c('grip-2')], [1, c('grip')]]} />
    <Shade id="f15-stick" flat stops={[[0, c('stick')], [0.3, c('stick-2')], [0.75, c('stick')], [1, g('black')]]} />
    <Spot id="f15-face" stops={[[0, c('face-2')], [0.8, c('face')], [1, g('black')]]} />
    <Shade id="f15-glare" box={[-60, -100, 40, 60]} stops={[[0, g('white', 0.17)], [0.44, g('white', 0.03)], [0.45, g('white', 0)], [1, g('white', 0)]]} />
  </defs>
);

/** a round instrument's face with its bezel, radius 100 around (0, 0); `square`: let into a square case, as the big ones are */
const Bezel = ({ square }: { square?: boolean }) => (
  <>
    {square ? <rect x={-112} y={-112} width={224} height={224} rx={12} fill="url(#f15-case)" stroke={g('black', 0.9)} strokeWidth={2} /> : <circle r={109} fill={c('case')} stroke={g('black', 0.9)} strokeWidth={2} />}
    {square && <Rivets at={[[-98, -98], [98, -98], [-98, 98], [98, 98]]} r={6} />}
    <circle r={101} fill="url(#f15-face)" stroke={g('black')} strokeWidth={3} />
    <path d="M-72,-74A103,103 0 0 1 72,-74" fill="none" stroke={g('white', 0.28)} strokeWidth={2.4} />
  </>
);
const Shine = () => <Face><circle r={99} fill="url(#f15-glare)" /></Face>;

/** the airspeed in knots, the Mach number in its window */
const Airspeed = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <Region x={x - r} y={y - r} w={2 * r} h={2 * r} of={[-112, -112, 224, 224]}>
    <Face>
      <Bezel square />
      <Graduation scale={F15_KT} steps={[[10, 87, 96, 2]]} from={50} to={300} />
      <Graduation scale={F15_KT} steps={[[20, 87, 96, 2], [100, 80, 96, 4]]} from={300} />
      <Graduation scale={F15_KT} steps={[[50, 82, 96, 4]]} from={50} to={300} />
      <Numerals r={68} at={marks(F15_KT, 100, 100, 800)} text={(v) => String(v / 100)} size={21} wt={600} wd={90} />
      <Numerals r={69} at={marks(F15_KT, 100, 900)} text={(v) => String(v / 100)} size={16} wt={600} wd={76} />
      <Letter x={21} y={-66} size={14} wt={600}>.5</Letter>
      <Letter x={-4} y={-84} size={11.5} wt={650} wd={84}>KNOTS</Letter>
      <rect x={-32} y={-46} width={64} height={25} rx={2} fill={g('black')} stroke={c('ink', 0.4)} strokeWidth={1.2} />
      <Letter x={0} y={47} size={12.5} wt={600} wd={88}>MACH</Letter>
      {/* the index the pilot sets: the speed at which the nose comes up */}
      <g transform="rotate(75)"><path d="M0,-86l-7,-13h14Z" fill={c('band')} stroke={g('black')} strokeWidth={1} /></g>
    </Face>
    <Figure x={-32} y={-45} w={64} h={24} size={23} base={0.84} anchor="middle" wt={600} wd={92} gap={0.04} value={(f) => mach(f).toFixed(2)} />
    <Needle r={92} w={16} scale={F15_KT} value={knots} over={2}>
      <path d="M-4,24V-52L-6,-60L0,-90L6,-60L4,-52V24Z" fill={c('needle')} stroke={g('black', 0.7)} strokeWidth={0.8} />
    </Needle>
    <Face><circle r={8} fill={c('case-2')} stroke={g('black')} strokeWidth={1.4} /></Face>
    <Shine />
  </Region>
);

/** a pair's small round dial: figures every 10, the exact value in a window at the top */
const Engine = ({ x, y, r, scale, step, fine, top, title, sub, value, window: win }: { x: number; y: number; r: number; scale: Scale; step: number; fine: number; top: number; title: string; sub: string; value: (f: Frame) => number; window?: boolean }) => (
  <Region x={x - r} y={y - r} w={2 * r} h={2 * r} of={[-112, -112, 224, 224]}>
    <Face>
      <Bezel />
      <Graduation scale={scale} steps={[[fine, 84, 96, 2.6], [step, 76, 96, 5.4]]} />
      <Numerals r={step === 10 ? 60 : 57} at={marks(scale, step)} text={(v) => (v === 0 && step === 10 ? '' : v > top ? '' : String(v))} size={step === 10 ? 18 : 25} wt={600} wd={78} />
      <Letter x={0} y={win ? 22 : -38} size={14} wt={600} wd={86}>{title}</Letter>
      <Letter x={0} y={win ? 38 : -23} size={14} wt={600} wd={86}>{sub}</Letter>
      {win && <rect x={-24} y={-44} width={48} height={34} rx={2} fill={g('black')} stroke={c('ink', 0.4)} strokeWidth={1.4} />}
    </Face>
    {win && <Figure x={-24} y={-43} w={48} h={32} size={31} base={0.85} anchor="middle" wt={600} wd={74} value={(f) => String(Math.round(value(f)))} />}
    <Needle r={96} w={18} scale={scale} value={value} over={3}>
      <path d="M-5,-60L-3,-88L0,-94L3,-88L5,-60Z" fill={c('needle')} />{!win && <Pointer len={62} tail={20} w0={9} w1={9} />}
    </Needle>
    {!win && <Face><circle r={9} fill={c('case-2')} stroke={g('black')} strokeWidth={1.4} /></Face>}
    <Shine />
  </Region>
);

/** the landing gear's panel: the handle with its wheel, a green lamp for each leg. The gear is down for the whole run. */
const Gear = ({ x, y }: { x: number; y: number }) => {
  const legs: [string, number, number][] = [['NOSE', 73, 12], ['LEFT', 60, 31], ['RIGHT', 86, 31]];
  return (
    <>
      <Face>
        <rect x={x} y={y} width={100} height={43} rx={3} fill="url(#f15-case)" stroke={g('black', 0.9)} strokeWidth={0.9} />
        <Rivets at={[[x + 4.5, y + 4.5], [x + 95.5, y + 38.5]]} r={1.7} />
        <Letter x={x + 27} y={y + 9} size={6} wt={600} wd={88}>LDG GEAR</Letter>
        <rect x={x + 9} y={y + 13} width={8} height={26} rx={4} fill={g('black')} />
        <Letter x={x + 45} y={y + 20} size={5.4} color={c('ink', 0.6)}>UP</Letter><Letter x={x + 46} y={y + 38.5} size={5.4}>DN</Letter>
        {/* the handle: an arm and a little wheel at its end */}
        <path d={`M${x + 13},${y + 34}H${x + 26}`} stroke={c('steel')} strokeWidth={4} strokeLinecap="round" />
        <rect x={x + 23} y={y + 25.5} width={13} height={15} rx={4.4} fill={c('grip-3')} stroke={g('black')} strokeWidth={0.8} />
        <circle cx={x + 29.5} cy={y + 33} r={4.4} fill={c('grip')} stroke={g('white', 0.35)} strokeWidth={0.8} />
        {legs.map(([t, lx, ly]) => <g key={t}><circle cx={x + lx} cy={y + ly} r={5.2} fill={c('cap')} stroke={c('steel')} strokeWidth={1.1} /></g>)}
      </Face>
      <Lamp x={x + 50} y={y + 2} w={48} h={40} on={() => true}>
        {legs.map(([t, lx, ly]) => <g key={t}><circle cx={x + lx} cy={y + ly} r={8} fill={c('go', 0.2)} /><circle cx={x + lx} cy={y + ly} r={4.6} fill={c('go')} /><ellipse cx={x + lx - 1.2} cy={y + ly - 1.6} rx={1.8} ry={1.1} fill={g('white', 0.7)} /></g>)}
      </Lamp>
    </>
  );
};

/** the head-up display's symbols: airspeed on the left, height on the right, heading above, the horizon and where the aircraft goes */
const Symbols = ({ x, y }: { x: number; y: number }) => {
  const cx = x + 98, cy = y + 70;
  return (
    <>
      <HeadingTape x={cx - 51} y={y + 7} w={102} h={14} k={3} size={8.6} />
      <Face>
        <path d={`M${cx},${y + 22.6}l-3.2,5h6.4Z`} fill={c('hud')} />
        {/* the gun's boresight cross */}
        <path d={`M${cx - 4.5},${y + 38}h9M${cx},${y + 33.5}v9`} stroke={c('hud')} strokeWidth={1.2} />
        <path d={`M${x + 46},${cy}l5.5,-3v6ZM${x + 150},${cy}l-5.5,-3v6Z`} fill={c('hud')} />
      </Face>
      <UpTape x={x + 8} y={y + 32} w={36} h={76} from={0} to={900} tick={10} every={5} k={8.4} side="left" size={9.4} value={knots} text={String} />
      <UpTape x={x + 152} y={y + 32} w={36} h={76} from={1500} to={4000} tick={100} every={5} k={13} side="right" size={9.4} value={feet} text={(v) => `${Math.floor(v / 1000)},${(v % 1000) / 100}`} />
      <Ladder cx={cx} cy={cy} r={34} k={6} />
      {/* where the aircraft is going against where its nose points */}
      <Path cx={cx} cy={cy} />
      <Figure x={x + 10} y={y + 110} w={44} h={11} size={9.4} base={0.8} anchor="start" color={c('hud')} wt={600} value={(f) => `M ${mach(f).toFixed(2)}`} />
      <Figure x={x + 140} y={y + 110} w={48} h={11} size={9.4} base={0.8} color={c('hud')} wt={600} value={(f) => `${Math.round(feet(f)).toLocaleString('en-US')}`} />
      <Figure x={cx - 34} y={y + 110} w={68} h={11} size={9.4} base={0.8} anchor="middle" color={c('hud')} wt={600} value={(f) => `${Math.round(knots(f))} KT`} />
    </>
  );
};
const Path = ({ cx, cy }: { cx: number; cy: number }) => (
  <Region x={cx - 40} y={cy - 12} w={80} h={24} of={[-40, -12, 80, 24]}>
    <Drift />
  </Region>
);
const Drift = () => (
  <Moving x={-14} y={-11} w={28} h={18} at={(f) => `translateX(${Math.round((Math.max(-24, Math.min(24, -deg(f.d.slide) * 3 * Math.min(1, f.hud.speedKmh / 60))) / 28) * 100)}%)`}>
    <circle r={3.6} fill="none" stroke={c('hud')} strokeWidth={1.4} /><path d="M-12,0H-3.6M3.6,0H12M0,-3.6V-9" stroke={c('hud')} strokeWidth={1.4} />
  </Moving>
);

/** the panel under the glass (196 × 48): the speed in km/h, large */
const Under = ({ x, y, mk }: { x: number; y: number; mk: Mark }) =>
  mk === 'j' ? (
    <>
      <Face>
        <rect x={x} y={y} width={196} height={50} rx={4} fill="url(#f15-case)" stroke={g('black')} strokeWidth={1} />
        <Rivets at={[[x + 5, y + 5], [x + 191, y + 5], [x + 5, y + 45], [x + 191, y + 45]]} r={1.8} />
        <rect x={x + 12} y={y + 6} width={104} height={38} rx={2} fill={g('black')} stroke={c('ink', 0.4)} strokeWidth={0.9} />
        {[1, 2, 3].map((k) => <path key={k} d={`M${x + 12 + k * 26},${y + 6.5}v37`} stroke={c('ink', 0.16)} strokeWidth={0.8} />)}
        <Letter x={x + 120} y={y + 43} size={8.4} anchor="start" wt={600} wd={90}>KM/H</Letter>
        <Letter x={x + 168} y={y + 11.5} size={5.6} wt={600} wd={88}>HUD BRT</Letter>
        <path d={`M${x + 157},${y + 40.5}A15,15 0 1 1 ${x + 179},${y + 40.5}`} fill="none" stroke={c('ink', 0.8)} strokeWidth={0.9} />
        <Letter x={x + 149.5} y={y + 22} size={5} wt={600} wd={80}>OFF</Letter><Letter x={x + 187} y={y + 22} size={5} wt={600} wd={80}>MAX</Letter>
        <g transform={`translate(${x + 168} ${y + 30.5}) rotate(48) scale(0.92)`}><circle r={11} fill={c('grip')} stroke={g('black')} strokeWidth={0.9} /><circle r={8.6} fill={c('grip-3')} /><rect x={-2.4} y={-11} width={4.8} height={22} rx={2} fill={c('grip-2')} stroke={g('black', 0.6)} strokeWidth={0.5} /><path d="M0,-10.4v6" stroke={g('white')} strokeWidth={1.3} /></g>
      </Face>
      {[3, 2, 1, 0].map((p, i) => (
        <Figure key={p} x={x + 12 + i * 26} y={y + 6} w={26} h={38} size={39} base={0.86} anchor="middle" wt={600} wd={88} value={(f) => { const v = Math.round(f.hud.speedKmh); return p && v < 10 ** p ? '' : String(Math.floor(v / 10 ** p) % 10); }} />
      ))}
    </>
  ) : (
    <>
      <Face>
        <rect x={x} y={y} width={196} height={50} rx={4} fill="url(#f15-case)" stroke={g('black')} strokeWidth={1} />
        <Rivets at={[[x + 5, y + 5], [x + 191, y + 5], [x + 5, y + 45], [x + 191, y + 45]]} r={1.8} />
        <rect x={x + 12} y={y + 6} width={116} height={38} rx={2} fill={c('led-bed')} stroke={g('black')} strokeWidth={1.2} />
        <Letter x={x + 125} y={y + 40.5} size={8} anchor="end" color={c('led', 0.9)}>KM/H</Letter>
        {Array.from({ length: 12 }, (_, i) => {
          const kx = x + 135 + (i % 4) * 13, ky = y + 6 + Math.floor(i / 4) * 13;
          return <g key={i}><rect x={kx} y={ky} width={11} height={11.4} rx={1.8} fill={c('key')} stroke={g('black')} strokeWidth={0.7} /><Letter x={kx + 5.5} y={ky + 8.4} size={7.4} wt={650} wd={84}>{['1', '2', '3', 'A', '4', '5', '6', 'N', '7', '8', '9', '0'][i]}</Letter></g>;
        })}
      </Face>
      <Figure x={x + 14} y={y + 6} w={84} h={38} size={39} base={0.87} wt={650} wd={82} color={c('led')} value={kmh} />
    </>
  );

/** a throttle lever's grip from above: 22 × 34 round (0, 0), the finger lift before it, the thumb's switches on it */
export const Grip = ({ k }: { k: -1 | 1 }) => (
  <g transform={`translate(${k * 13} 0)`}>
    <rect x={-7} y={-22} width={14} height={8} rx={2} fill={c('steel-3')} stroke={g('black', 0.8)} strokeWidth={0.8} />
    <path d="M-10,-13Q-10,-18 -5,-18H5Q10,-18 10,-13V11Q10,18 3,18H-3Q-10,18 -10,11Z" fill="url(#f15-grip)" stroke={g('black', 0.9)} strokeWidth={1} />
    <path d="M-7.6,-13.5Q-7.6,-16 -4,-16H4" fill="none" stroke={g('white', 0.4)} strokeWidth={1.1} strokeLinecap="round" />
    {k < 0 ? (
      <><circle cx={0} cy={-7} r={4.4} fill={c('grip')} stroke={g('black', 0.8)} strokeWidth={0.7} /><circle cx={-0.8} cy={-7.8} r={1.6} fill={g('white', 0.35)} /><rect x={-3.6} y={2} width={7.2} height={9} rx={1.4} fill={c('grip')} />{[4, 6, 8].map((y) => <path key={y} d={`M-2.8,${y}h5.6`} stroke={g('white', 0.3)} strokeWidth={0.7} />)}</>
    ) : (
      <><rect x={-4.4} y={-12} width={8.8} height={5.4} rx={1.2} fill={c('grip')} /><rect x={-4.4} y={-4.6} width={8.8} height={5.4} rx={1.2} fill={c('grip')} /><circle cx={0} cy={8} r={3.6} fill={c('stop', 0.85)} stroke={g('black', 0.8)} strokeWidth={0.7} /></>
    )}
  </g>
);

/** the stick between the knees: black, the red release on its left shoulder, the trim's hat on top. It stands still:
 * on the ground the aircraft is steered with the feet. */
const Stick = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <ellipse cx={0} cy={1} rx={19} ry={5} fill={g('black', 0.55)} />
    <path d="M-7,0L-6,-22H7L8,0Z" fill={c('steel-3')} stroke={g('black', 0.8)} strokeWidth={0.8} /><path d="M-7.4,-4H8" stroke={c('steel')} strokeWidth={2} />
    <path d="M-8,-20C-11,-32 -8,-42 -10,-52H11C12,-42 13,-32 9,-20Z" fill="url(#f15-stick)" stroke={g('black')} strokeWidth={0.9} />
    <path d="M-6.6,-50C-5,-40 -7,-32 -4.6,-23" fill="none" stroke={g('white', 0.24)} strokeWidth={1.8} strokeLinecap="round" />
    <path d="M11,-41l7,2.5q1.6,4 -0.5,8.4l-6.4,1Z" fill={c('grip')} stroke={g('black')} strokeWidth={0.8} />
    <path d="M-15,-57Q-16,-70 -8,-72L9,-74Q17,-73 16,-60L14,-52Q0,-47 -12,-51Z" fill="url(#f15-stick)" stroke={g('black')} strokeWidth={0.9} />
    <path d="M-12.6,-60Q-13,-68.6 -7,-69.8L4,-71" fill="none" stroke={g('white', 0.34)} strokeWidth={1.2} strokeLinecap="round" />
    <circle cx={-7.6} cy={-61} r={4.6} fill={c('stop')} stroke={g('black', 0.85)} strokeWidth={0.9} /><circle cx={-8.8} cy={-62.4} r={1.4} fill={g('white', 0.75)} />
    <circle cx={5.4} cy={-63} r={5.8} fill={c('grip-3')} stroke={g('black', 0.9)} strokeWidth={0.9} /><circle cx={5.4} cy={-63} r={3.2} fill={c('grip-2')} /><circle cx={4.4} cy={-64} r={1.2} fill={g('white', 0.6)} />
    <rect x={-3} y={-55.4} width={7} height={3.6} rx={1.4} fill={c('grip')} stroke={g('black')} strokeWidth={0.5} />
  </g>
);

/** one rudder pedal, 24 × 30: a plain ribbed plate */
export const pad = (
  <>
    <rect x={0.5} y={0.5} width={23} height={29} rx={2.4} fill={c('pedal')} stroke={g('black', 0.8)} strokeWidth={0.8} />
    <path d="M2,2.2h20" stroke={g('white', 0.5)} strokeWidth={1} />{[8, 13, 18, 23].map((y) => <path key={y} d={`M3.5,${y}h17`} stroke={g('black', 0.55)} strokeWidth={1.8} />)}
  </>
);

const F15 = ({ mk }: { mk: Mark }) => (
  <Board w={620} h={184}>
    <Face>
      <Defs />
      <path d={box(0.5, 20, 619, 163.5, [16, 16, 7, 7])} fill="url(#f15-wall)" stroke={g('black', 0.7)} strokeWidth={1} />
      <path d="M0.5,37Q0.5,20 16,20H604Q619.5,20 619.5,37V32Q619,28 606,28H14Q1,28 0.5,37Z" fill="url(#f15-hood)" />
      <path d="M15,20.8H605" stroke={g('white', 0.3)} strokeWidth={0.9} />
      <Rivets at={[[402.5, 34], [543, 34], [402.5, 176], [543, 176], [200, 34]]} />
      {/* the throttle quadrant */}
      <rect x={6} y={33} width={88} height={146} rx={5} fill="url(#f15-case)" stroke={g('black')} strokeWidth={1} />
      <Rivets at={[[11, 38], [89, 38], [11, 174], [89, 174]]} />
      <Letter x={50} y={42} size={6.6} wt={650}>THROTTLES</Letter>
      <path d="M71,99.5h7" stroke={c('ink')} strokeWidth={1.4} />
      <Letter x={80} y={102} size={6.8} anchor="start" wt={650} wd={84}>MIL</Letter>
      <Letter x={80} y={74} size={6.8} anchor="start" wt={650} wd={84} color={c('warn')}>A/B</Letter>
      <Letter x={80} y={157} size={6.8} anchor="start" wt={650} wd={80}>IDLE</Letter>
      <path d="M75.5,66V96" stroke={c('warn')} strokeWidth={1.6} strokeDasharray="4 2.4" /><path d="M75.5,103V157" stroke={c('ink', 0.5)} strokeWidth={1} />
    </Face>
    <Throttles slots={[30, 56]} y0={72} y1={153} grip={<><Grip k={-1} /><Grip k={1} /></>} gw={50} gh={46} />
    <Airspeed x={148} y={81} r={49} />
    <Gear x={98} y={136} />
    {/* the head-up display */}
    <Face>
      <path d="M205,132L209,10Q210,3 217,3H387Q394,3 395,10L399,132Z" fill="none" stroke={c('hood')} strokeWidth={5} />
      <path d="M207.5,130L211.4,11Q212,5.4 218,5.4H386Q392,5.4 392.6,11L396.5,130" fill="none" stroke={g('white', 0.22)} strokeWidth={0.9} />
      <Glass id="f15-glass" x={209} y={5.4} w={186} h={125} />
    </Face>
    <Symbols x={204} y={4} />
    <Under x={204} y={131} mk={mk} />
    {/* the engines: speed above, the nozzles' opening below, the left one's and the right one's */}
    {[440, 507].map((x) => <Engine key={x} x={x} y={71} r={34} scale={F15_RPM} step={10} fine={5} top={110} title="PERCENT" sub="RPM" value={n2} window />)}
    {[440, 507].map((x) => <Engine key={x} x={x} y={144} r={29} scale={F15_NOZ} step={20} fine={5} top={100} title="NOZ POS" sub="% OPEN" value={nozzle} />)}
    {/* captions, pedals, stick */}
    <Caption x={547} y={33} w={33} t="BURNER" on={(f) => f.hud.afterburner > 0.02} size={6.2} />
    <Caption x={583} y={33} w={32} t="SPD BK" on={(f) => f.d.brake > 0.04 && !f.d.hold} tone="warn" size={6.2} />
    <Caption x={547} y={48} w={33} t="BRAKE" on={braking} tone="stop" size={6.2} />
    <Caption x={583} y={48} w={32} t="SKID" on={(f) => f.d.skid > 0.35} tone="warn" size={6.2} />
    <Face>
      <path d={box(546, 65, 70, 114, 5)} fill={g('black', 0.72)} stroke={g('black')} strokeWidth={0.8} />
      <Bands id="f15-band" x={549} y={169} w={64} h={7} />
    </Face>
    <Rudders x={552} y={84} w={24} h={30} gap={10} pad={pad} />
    <Face><Stick x={581} y={166} /></Face>
  </Board>
);

const frame = (
  <>
    <Defs />
    <path d={box(0.5, 0.5, 227, 117, 9)} fill="url(#f15-wall)" stroke={c('hood')} strokeWidth={2} />
    <path d={box(5, 3.4, 218, 111, 8)} fill={c('hood')} />
    <Rivets at={[[3.6, 59], [224.4, 59]]} r={1.4} />
  </>
);
const compact = <Compact frame={frame} unit="km/h" dry="MIL" wet="MAX" word={{ mach: 'MACH', rpm: 'RPM %', ab: 'A/B', brake: 'BRAKE' }} />;

export const F15J = ({ touch }: ClusterProps) => (touch ? compact : <F15 mk="j" />);
export const F15C = ({ touch }: ClusterProps) => (touch ? compact : <F15 mk="c" />);
