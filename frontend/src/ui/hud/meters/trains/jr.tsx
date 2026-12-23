import type { ReactNode } from 'react';
import { c, Bar, Face, Figure, Glow, Graduation, Lamp, Letter, Needle, Numerals, Region, Segments, type Frame } from '../kit';
import { angleOf, arc, marks, polar, type Notches, type Scale } from '../scale';
import { E209, E231, E233, E235 } from '../dials';
import type { ClusterProps } from '../VehicleCluster';
import { g, Shade, Spot } from '../cars/console';
import { Bezel, CabCompact, clock, Desk, Effort, Emergency, grade, km, kmh, LeftLever, lever, MAIN, notch, NotchWord, Plate, Pressure, Reverser, Screen, Screw, sliding, slipping, ThreeCars, useAir, Watch, WordLamp } from './cab';

/**
 * JR East's commuter cabs, one family: the one-handle controller under the left hand, the meters before the driver, the
 * monitor to their right. The 209 and the E231 have round white meters let into black frames, the E233 the same as
 * white lines on a dark blue screen, the E235 green-filled dials on black. (Sources, estimates: docs/METERS.md.)
 */
const K209 = lever('jr209', 5, 8), K231 = lever('e231', 5, 8), K233 = lever('e233', 5, 8), K235 = lever('e235', 5, 8);

// --------------------------------------------------------------------------------------------- 209, E231: round meters

/** The white speedometer: black figures, a fine rail of marks, a thin black needle in a ring round a bright boss. */
const WhiteSpeed = ({ id, scale, fine = 2, size = 17 }: { id: string; scale: Scale; fine?: number; size?: number }) => (
  <>
    <Face>
      <Plate id={id} />
      <path d={arc(0, 0, 94, scale[0][1], scale[1][1])} fill="none" stroke={c('dial')} strokeWidth={1.2} />
      <path d={arc(0, 0, 84, scale[0][1], scale[1][1])} fill="none" stroke={c('dial')} strokeWidth={0.9} />
      <Graduation scale={scale} color={c('dial')} steps={[[fine, 84, 94, 0.9], [10, 80, 94, 1.9], [20, 76, 94, 3]]} />
      <Numerals r={61} at={marks(scale, 20)} size={size} color={c('dial')} wd={84} wt={650} />
      <Letter x={0} y={68} size={14.5} color={c('dial')} wd={96} wt={600}>km/h</Letter>
    </Face>
    <Needle r={92} w={64} scale={scale} value={(f) => f.hud.speedKmh}>
      <path d="M-3,-26L-1.4,-84H1.4L3,-26Z" fill={c('needle')} />
      <circle r={28} fill={c('needle')} />
      <circle r={19} fill={c('boss')} />
      <path d="M-15,-6A16,16 0 0 1 8,-14" fill="none" stroke={g('white', 0.8)} strokeWidth={2.4} strokeLinecap="round" />
    </Needle>
  </>
);

/** the brake steps in a tall window at the left end: yellow figures, the one taken lit */
const StepColumn = ({ x, y, k }: { x: number; y: number; k: Notches }) => {
  const rows = ['非', ...Array.from({ length: k.brake }, (_, i) => String(k.brake - i))], h = 8.9;
  const at = (i: number) => y + 9 + i * h;
  return (
    <>
      <Face>
        <rect x={x} y={y} width={26} height={94} rx={3} fill={c('bezel')} stroke={g('black', 0.7)} strokeWidth={0.8} />
        <Screw x={x + 13} y={y + 4} r={1.6} />
        <rect x={x + 5} y={y + 8} width={16} height={h * rows.length + 2} rx={1.5} fill={g('black')} stroke={g('white', 0.16)} strokeWidth={0.7} />
        {rows.map((t, i) => <Letter key={t} x={x + 13} y={at(i) + 7.6} size={7.6} color={c(i ? 'step' : 'alarm', 0.42)} font={i ? 'display' : 'jp'} wt={650}>{t}</Letter>)}
      </Face>
      {rows.map((t, i) => (
        <Glow key={t} x={x + 5} y={at(i)} w={16} h={h} level={(f) => { const n = -notch(f, k); return i === 0 ? +(n > k.brake) : +(n <= k.brake && n >= k.brake + 1 - i); }}>
          <rect x={x + 6} y={at(i) + 0.6} width={14} height={h - 1} rx={1} fill={c(i ? 'step' : 'stop', 0.28)} />
          <Letter x={x + 13} y={at(i) + 7.6} size={7.8} color={c(i ? 'step' : 'stop')} font={i ? 'display' : 'jp'} wt={750}>{t}</Letter>
        </Glow>
      ))}
    </>
  );
};

/** the lamps above the meters */
const LAMPS: [string, (f: Frame, k: Notches) => boolean][] = [
  ['戸閉', () => true],
  ['空転', slipping],
  ['滑走', sliding],
  ['回生', (f, k) => notch(f, k) < 0 && notch(f, k) >= -k.brake && f.hud.speedKmh > 8],
  ['非常', (f, k) => notch(f, k) < -k.brake],
  ['抑速', () => false],
  ['定速', () => false],
];
const LampRow = ({ x, y, n, k, w = 19 }: { x: number; y: number; n: number; k: Notches; w?: number }) => (
  <>
    {LAMPS.slice(0, n).map(([t, on], i) => <WordLamp key={t} x={x + i * (w + 3)} y={y} w={w} h={25} t={t} up size={9.4} on={(f) => on(f, k)} />)}
    <Face>
      <circle cx={x + n * (w + 3) + 8} cy={y + 9} r={4.4} fill={c('watch')} stroke={g('black', 0.6)} strokeWidth={0.7} />
      <Letter x={x + n * (w + 3) + 8} y={y + 22} size={5.6} font="jp" color={c('ink', 0.7)}>減光</Letter>
    </Face>
  </>
);

/** the monitor in the middle of the desk: letters and lines in one or two colours on black (126 × 108) */
const Tims = ({ x, y, k, title }: { x: number; y: number; k: Notches; title: string }) => (
  <>
    <Face>
      <Screen x={x} y={y} w={126} h={108} />
      <rect x={x + 3} y={y + 3} width={26} height={11} fill={c('mon-a')} />
      <Letter x={x + 16} y={y + 11.6} size={8} font="jp" wt={700} color={c('mon')}>{title}</Letter>
      <Letter x={x + 122} y={y + 11.6} size={7} font="jp" color={c('mon-ink', 0.8)} anchor="end">km</Letter>
      <path d={`M${x + 3},${y + 17}h120M${x + 3},${y + 59}h120M${x + 3},${y + 92}h120`} stroke={c('mon-a', 0.55)} strokeWidth={0.8} />
      <Letter x={x + 122} y={y + 54} size={10} wd={92} color={c('mon-ink')} anchor="end">km/h</Letter>
      <ThreeCars x={x + 8} y={y + 67.5} w={78} h={11} body={c('mon')} glass={c('mon-a', 0.6)} line={c('mon-ink')} />
      {[0, 1, 2].map((i) => <g key={i}><rect x={x + 93 + i * 10.4} y={y + 66.5} width={9} height={11} fill="none" stroke={c('mon-ink')} strokeWidth={0.8} /><Letter x={x + 97.5 + i * 10.4} y={y + 75} size={7.2} font="jp" wt={700} color={c('mon-ink')}>閉</Letter></g>)}
      <Letter x={x + 122} y={y + 89} size={7} color={c('mon-ink', 0.8)} anchor="end">‰</Letter>
      <Letter x={x + 8} y={y + 89} size={7} font="jp" color={c('mon-ink', 0.8)} anchor="start">勾配</Letter>
      <Letter x={x + 5} y={y + 102.6} size={7} font="jp" color={c('mon-ink', 0.8)} anchor="start">制動</Letter>
      <Letter x={x + 121} y={y + 102.6} size={7} font="jp" color={c('mon-ink', 0.8)} anchor="end">力行</Letter>
    </Face>
    <Figure x={x + 34} y={y + 4} w={30} h={10} size={8.6} base={0.8} color={c('mon-ink')} wt={500} value={clock} />
    <Figure x={x + 80} y={y + 4} w={30} h={10} size={8.6} base={0.8} color={c('mon-ink')} wt={500} value={km} />
    <Figure x={x + 6} y={y + 20} w={90} h={36} size={46} base={0.95} color={c('mon-b')} wd={88} wt={600} value={kmh} />
    <Figure x={x + 84} y={y + 81} w={28} h={9} size={8.6} base={0.9} color={c('mon-ink')} wt={500} value={(f) => String(grade(f))} />
    <Effort x={x + 25} y={y + 96} w={76} h={8} k={k} go={c('mon-a')} stop={c('mon-c')} bed={c('mon-ink', 0.14)} />
  </>
);

/** right of the meters: the emergency button, the watch */
const Column = ({ x }: { x: number }) => (
  <Face>
    <Emergency x={x + 20} y={24} r={12} />
    <path d={`M${x + 10},60Q${x + 10},50 ${x + 20},50Q${x + 30},50 ${x + 30},60V66H${x + 10}Z`} fill={g('black', 0.8)} />
    <circle cx={x + 20} cy={62} r={5} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.7} />
    <Watch x={x + 20} y={100} r={15} />
  </Face>
);
/** what lies on the desk to the right: the ATS confirmation button and the brass-edged lids */
const Top = ({ children }: { children?: ReactNode }) => (
  <Face>
    <g>
      <circle cx={458} cy={150} r={11} fill={c('steel-2')} stroke={g('black', 0.5)} strokeWidth={0.9} />
      <circle cx={458} cy={149} r={9} fill={c('lamp')} />
      <Letter x={458} y={152} size={7.4} it={12} color={g('black', 0.8)} wt={700}>ATS</Letter>
    </g>
    {children}
  </Face>
);

export const digits = (color = c('mon-b'), ghost = c('mon-b', 0.1)) => <Segments x={137} y={15} n={3} cw={19.5} h={38} pitch={26.5} t={4.5} color={color} ghost={ghost} value={kmh} />;

function Full209() {
  return (
    <Desk edge={128}>
      <StepColumn x={9} y={10} k={K209} />
      <LampRow x={46} y={11} n={5} k={K209} w={21} />
      <NotchWord x={70} y={45} w={104} h={27} k={K209} />
      <Region x={216} y={22} w={94} h={94} of={[-124, -124, 248, 248]}><Face><Bezel /></Face><Pressure id="p209" k={K209} /></Region>
      <Region x={316} y={5} w={120} h={120} of={[-164, -164, 328, 328]}><Face><Bezel r={162} hole={134} /></Face><WhiteSpeed id="s209" scale={E209} /></Region>
      <Column x={440} />
      <Tims x={487} y={11} k={K209} title="運転" />
      <Top>
        <circle cx={510} cy={151} r={9} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.8} /><circle cx={510} cy={150} r={6.6} fill={c('knob-g')} />
        <rect x={544} y={138} width={54} height={24} rx={3} fill={c('watch')} stroke={g('black', 0.5)} strokeWidth={0.8} /><path d="M549,145h44M549,150h44M549,155h30" stroke={g('black', 0.4)} strokeWidth={1} />
      </Top>
      <Reverser x={7} y={108} />
      <LeftLever x={42} y={44} k={K209} />
    </Desk>
  );
}
function Full231() {
  return (
    <Desk edge={128}>
      <StepColumn x={9} y={10} k={K231} />
      <LampRow x={42} y={11} n={7} k={K231} w={17.5} />
      <NotchWord x={70} y={45} w={104} h={27} k={K231} />
      <Region x={214} y={10} w={108} h={108} of={[-124, -124, 248, 248]}><Face><Bezel /></Face><Pressure id="p231" k={K231} /></Region>
      <Region x={326} y={10} w={108} h={108} of={[-124, -124, 248, 248]}><Face><Bezel /></Face><WhiteSpeed id="s231" scale={E231} size={15} /></Region>
      <Column x={440} />
      <Tims x={487} y={11} k={K231} title="運転" />
      <Top>
        {[[506, 'watch'], [532, 'lamp']].map(([x, t]) => <g key={x}><rect x={+x - 9} y={142} width={18} height={14} rx={2} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.8} /><rect x={+x - 6.5} y={144} width={13} height={9} rx={1.5} fill={c(String(t))} /></g>)}
        <path d="M556,160V142Q556,137 562,137H596Q602,137 602,142V160" fill="none" stroke={c('grip')} strokeWidth={8} strokeLinecap="round" /><path d="M562,135H596" stroke={g('white', 0.35)} strokeWidth={1.4} />
      </Top>
      <Reverser x={7} y={108} />
      <LeftLever x={42} y={44} k={K231} />
    </Desk>
  );
}

// --------------------------------------------------------------------------------------------- E233: the same on a screen

/** a small dial drawn in lines on the screen (it stands still: line voltage, control voltage) */
const Small = ({ cx, cy, r, max, step, v, unit }: { cx: number; cy: number; r: number; max: number; step: number; v: number; unit: string }) => {
  const s: Scale = [[0, -118], [max, 118]], [nx, ny] = polar(cx, cy, r * 0.82, angleOf(s, v));
  return (
    <g>
      <path d={arc(cx, cy, r, -118, 118)} fill="none" stroke={c('ink')} strokeWidth={1} />
      <Graduation cx={cx} cy={cy} scale={s} steps={[[step / 5, r - 2.4, r, 0.7], [step, r - 4, r, 1.2]]} />
      <Numerals cx={cx} cy={cy} r={r + 6} at={marks(s, step)} size={6.4} wt={500} />
      <path d={`M${cx},${cy}L${nx},${ny}`} stroke={c('ink')} strokeWidth={2} strokeLinecap="round" />
      <Letter x={cx} y={cy + r * 0.86} size={7} wt={500}>{unit}</Letter>
    </g>
  );
};
/** a tall scale with its bar (BC, MR) */
const Column233 = ({ x, y, h, from, to, step, fine, t }: { x: number; y: number; h: number; from: number; to: number; step: number; fine: number; t: string }) => {
  const at = (v: number) => y + h - ((v - from) / (to - from)) * h, n = Math.round((to - from) / fine);
  return (
    <Face>
      <Letter x={x + 5} y={y - 6} size={8} wt={600}>{t}</Letter>
      <Letter x={x + 26} y={y - 6} size={6} wt={500}>kPa</Letter>
      <rect x={x} y={y} width={11} height={h} fill={c('bar-bed')} />
      <path d={`M${x + 14},${y}V${y + h}` + Array.from({ length: n + 1 }, (_, i) => `M${x + 14},${at(from + i * fine).toFixed(1)}h${i % Math.round(step / fine) ? 3 : 6}`).join('')} stroke={c('ink')} strokeWidth={0.9} fill="none" />
      {marks([[from, 0], [to, 1]], step).map(({ v }) => <Letter key={v} x={x + 21.5} y={at(v) + 2.4} size={6.6} wt={500} anchor="start">{v}</Letter>)}
    </Face>
  );
};
/** the E233's speedometer: white marks on an arc, a white needle, the figure under it (radius 100 around (0, 0)) */
const Lines = ({ scale, size = 19 }: { scale: Scale; size?: number }) => (
  <>
    <Face>
      <defs><Spot id="s233" box={[0, 0, 96]} stops={[[0, c('dial-bed')], [0.8, c('dial-bed', 0.5)], [1, c('dial-bed', 0)]]} /></defs>
      <circle r={96} fill="url(#s233)" />
      <path d={arc(0, 0, 92, -118, 118)} fill="none" stroke={c('ink')} strokeWidth={2.4} />
      <Graduation scale={scale} steps={[[2, 84, 92, 1.2], [10, 78, 92, 2.6]]} />
      <Numerals r={111} at={marks(scale, 20)} size={size} wt={500} wd={96} />
    </Face>
    <Needle r={92} w={20} scale={scale} value={(f) => f.hud.speedKmh}><path d="M-4.5,8L-3.2,-76L0,-84L3.2,-76L4.5,8Z" fill={c('ink')} /></Needle>
  </>
);
const Screen233 = ({ k }: { k: Notches }) => {
  const bc = useAir(k);
  return (
    <>
      <Face>
        <Small cx={27} cy={26} r={15} max={150} step={50} v={100} unit="V" />
        <Small cx={80} cy={26} r={15} max={2} step={0.5} v={1.5} unit="kV" />
        <rect x={110} y={5} width={92} height={14} fill={c('strip')} />
        {['空転', '滑走'].map((t, i) => <Letter key={t} x={161 + i * 26} y={14.8} size={7.6} font="jp" color={c('ink', 0.32)} wt={700}>{t}</Letter>)}
        <rect x={208} y={6} width={16} height={46} rx={1.5} fill="none" stroke={c('ink', 0.3)} strokeWidth={0.8} />
        {[...'非常制動'].map((t, i) => <Letter key={i} x={216} y={16.5 + i * 10.5} size={8.6} font="jp" wt={700} color={c('ink', 0.24)}>{t}</Letter>)}
      </Face>
      {([['空転', slipping], ['滑走', sliding]] as const).map(([t, on], i) => (
        <Lamp key={t} x={148 + i * 26} y={6} w={26} h={12} on={on}><rect x={149 + i * 26} y={7} width={24} height={10} rx={1} fill={c('brake')} /><Letter x={161 + i * 26} y={14.8} size={7.6} font="jp" wt={700} color={g('black')}>{t}</Letter></Lamp>
      ))}
      <Lamp x={112} y={6} w={34} h={12} on={() => true} still><rect x={113} y={7} width={32} height={10} rx={1} fill={c('go')} /><Letter x={129} y={14.8} size={7.6} font="jp" wt={700} color={g('black')}>戸閉</Letter></Lamp>
      <Lamp x={207} y={5} w={18} h={48} on={(f) => notch(f, k) < -k.brake}>
        <rect x={208} y={6} width={16} height={46} rx={1.5} fill={c('stop')} />
        {[...'非常制動'].map((t, i) => <Letter key={i} x={216} y={16.5 + i * 10.5} size={8.6} font="jp" wt={700} color={g('white')}>{t}</Letter>)}
      </Lamp>
      <Column233 x={10} y={62} h={48} from={0} to={800} step={200} fine={40} t="BC" />
      <Column233 x={58} y={62} h={48} from={700} to={1000} step={100} fine={20} t="MR" />
      <Bar x={11} y={62} w={9} h={48} dir="up" value={(f) => bc(f) / 800} color={c('ink')} steps={96} />
      <Face><rect x={59} y={62 + 48 * (1 - (MAIN - 700) / 300) - 4} width={9} height={12} fill={c('red')} /></Face>
      <Region x={100} y={22} w={104} h={94} of={[-125, -125, 250, 226]}><Lines scale={E233} /></Region>
      <Figure x={128} y={86} w={48} h={26} size={31} base={0.92} it={8} wd={96} wt={650} color={c('ink')} value={kmh} />
      <Face><Letter x={180} y={110} size={9} anchor="start" it={8} wt={500}>km/h</Letter></Face>
    </>
  );
};
/** E233's TIMS: blue fields and white figures, one row per item, a column per car (102 × 110) */
const Tims233 = ({ x, y, k }: { x: number; y: number; k: Notches }) => (
  <>
    <Face>
      <Screen x={x} y={y} w={102} h={110} />
      <rect x={x} y={y + 13} width={102} height={36} fill={c('mon-a')} />
      <rect x={x + 2} y={y + 2} width={22} height={9} fill="none" stroke={c('go')} strokeWidth={0.8} />
      <Letter x={x + 13} y={y + 9.2} size={6.8} font="jp" wt={700} color={c('go')}>運転</Letter>
      <Letter x={x + 99} y={y + 9.4} size={6.6} anchor="end" color={c('mon-ink')}>km</Letter>
      <Letter x={x + 4} y={y + 22} size={7} font="jp" wt={700} anchor="start" color={c('go')}>車両情報</Letter>
      <ThreeCars x={x + 26} y={y + 32} w={70} h={10} body={c('mon-car')} glass={c('mon')} />
      {(['ドア', '力行', '制動'] as const).map((t, i) => <Letter key={t} x={x + 4} y={y + 59.5 + i * 11} size={7} font="jp" anchor="start" color={c('mon-ink')}>{t}</Letter>)}
      {[0, 1, 2].map((r) => [0, 1, 2].map((i) => <rect key={`${r}${i}`} x={x + 27 + i * 23.3} y={y + 52 + r * 11} width={22} height={9.6} fill={r ? c('mon-cell') : c('go', 0.85)} />))}
      {[0, 1, 2].map((i) => <Letter key={i} x={x + 38 + i * 23.3} y={y + 59.6} size={7} font="jp" wt={700} color={g('black')}>閉</Letter>)}
      <Letter x={x + 4} y={y + 93} size={7} font="jp" anchor="start" color={c('mon-ink')}>勾配</Letter>
      <Letter x={x + 96} y={y + 93} size={7} anchor="end" color={c('mon-ink')}>‰</Letter>
      {[0, 1, 2].map((i) => <rect key={i} x={x + 3 + i * 25} y={y + 98} width={22} height={9.5} rx={1} fill={c('mon-a')} stroke={c('mon-ink', 0.6)} strokeWidth={0.6} />)}
      <path d={`M${x + 88},${y + 99.5}l-5,3.2l5,3.2Z`} fill={c('mon-ink', 0.7)} />
    </Face>
    {[0, 1, 2].map((i) => (
      <Glow key={i} x={x + 27 + i * 23.3} y={y + 63} w={22} h={9.6} level={(f) => (i === 2 ? 0 : f.d.effort)}><rect x={x + 27 + i * 23.3} y={y + 63} width={22} height={9.6} fill={c('mon-b')} /></Glow>
    ))}
    {[0, 1, 2].map((i) => (
      <Glow key={i} x={x + 27 + i * 23.3} y={y + 74} w={22} h={9.6} level={(f) => (notch(f, k) < 0 ? 0.3 + 0.7 * f.d.brake : 0)}><rect x={x + 27 + i * 23.3} y={y + 74} width={22} height={9.6} fill={c('brake')} /></Glow>
    ))}
    <Figure x={x + 28} y={y + 2} w={30} h={9} size={8} base={0.84} color={c('mon-ink')} wt={500} value={clock} />
    <Figure x={x + 60} y={y + 2} w={28} h={9} size={8} base={0.84} color={c('mon-ink')} wt={500} value={km} />
    <Figure x={x + 54} y={y + 86} w={34} h={9} size={8.6} base={0.8} color={c('mon-ink')} wt={600} value={(f) => String(grade(f))} />
  </>
);
function Full233() {
  return (
    <Desk edge={128}>
      <NotchWord x={70} y={30} w={108} h={31} k={K233} />
      <Face><Screen x={212} y={9} w={228} h={114} fill="url(#lcd233)" /><defs><Shade id="lcd233" stops={[[0, c('lcd-2')], [0.55, c('lcd')], [1, c('lcd')]]} /></defs></Face>
      <Region x={212} y={9} w={228} h={114} of={[0, 0, 228, 114]}><Screen233 k={K233} /></Region>
      <Face>
        <Emergency x={470} y={24} r={12} />
        <circle cx={470} cy={60} r={10} fill={g('black', 0.8)} /><circle cx={470} cy={62} r={5} fill={c('steel-3')} />
        <Watch x={470} y={100} r={14.5} />
      </Face>
      <Tims233 x={508} y={11} k={K233} />
      <Top>
        <ellipse cx={530} cy={149} rx={13} ry={7} fill={c('watch')} stroke={g('black', 0.5)} strokeWidth={0.8} />
        <ellipse cx={576} cy={149} rx={16} ry={9} fill={g('black', 0.3)} stroke={g('white', 0.4)} strokeWidth={0.9} />
      </Top>
      <Reverser x={7} y={108} />
      <LeftLever x={42} y={44} k={K233} />
    </Desk>
  );
}

// --------------------------------------------------------------------------------------------- E235: green dials

/** a dial filled with green, black figures and needle */
const Green = ({ r = 100, children, id }: { r?: number; children?: ReactNode; id: string }) => (
  <>
    <defs><Spot id={id} at={[0.5, 0.4, 0.7]} stops={[[0, c('face-2')], [1, c('face')]]} /></defs>
    <circle r={r} fill={`url(#${id})`} />
    <circle r={r - 1.5} fill="none" stroke={c('face-2')} strokeWidth={1.5} />
    {children}
  </>
);
const Still235 = ({ x, y, max, step, v, unit }: { x: number; y: number; max: number; step: number; v: number; unit: string }) => {
  const s: Scale = [[0, -120], [max, 120]];
  return (
    <g transform={`translate(${x} ${y}) scale(0.19)`}>
      <Green id={`g235${unit}`}>
        <Graduation scale={s} color={c('dial')} steps={[[step / 2, 82, 92, 3], [step, 74, 92, 6]]} />
        <Letter x={0} y={70} size={30} color={c('dial')} wt={650}>{unit}</Letter>
        <g transform={`rotate(${angleOf(s, v)})`}><path d="M-5,20L-3,-78H3L5,20Z" fill={c('dial')} /><circle r={12} fill={c('dial')} /></g>
      </Green>
    </g>
  );
};
const Speed235 = () => (
  <>
    <Face>
      <Green id="g235s">
        <Graduation scale={E235} color={c('dial')} steps={[[2, 86, 94, 1], [10, 80, 94, 2.2], [20, 76, 94, 3.6]]} />
        <Numerals r={62} at={marks(E235, 20)} size={19} color={c('dial')} wt={650} wd={92} />
      </Green>
    </Face>
    <Needle r={92} w={30} scale={E235} value={(f) => f.hud.speedKmh}><path d="M-3.6,18L-2,-86H2L3.6,18Z" fill={c('dial')} /><circle r={9} fill={c('dial')} /></Needle>
  </>
);
const Pressure235 = () => {
  const bc = useAir(K235), s: Scale = [[0, -130], [1000, 130]];
  return (
    <>
      <Face>
        <Green id="g235p">
          <path d={arc(0, 0, 87, angleOf(s, 780), angleOf(s, 890))} stroke={c('red')} strokeWidth={12} fill="none" />
          <Graduation scale={s} color={c('dial')} steps={[[50, 86, 94, 1.4], [200, 76, 94, 3.6]]} />
          <Numerals r={60} at={marks(s, 200)} size={18} color={c('dial')} wt={650} wd={84} />
          <Letter x={0} y={84} size={14} color={c('dial')} wt={600}>kPa</Letter>
          <g transform={`rotate(${angleOf(s, MAIN)})`}><path d="M-2.8,22L-1.6,-84H1.6L2.8,22Z" fill={c('red')} /></g>
        </Green>
      </Face>
      <Needle r={92} w={30} scale={s} value={bc}><path d="M-3.2,22L-1.8,-82H1.8L3.2,22Z" fill={c('dial')} /><circle r={11} fill={c('dial')} /></Needle>
    </>
  );
};
/** INTEROS: a black screen with one coloured table, a column per car (126 × 108) */
const Interos = ({ x, y, k }: { x: number; y: number; k: Notches }) => (
  <>
    <Face>
      <Screen x={x} y={y} w={126} h={108} />
      <rect x={x + 26} y={y + 3} width={24} height={13} rx={1} fill="none" stroke={c('go')} strokeWidth={0.8} />
      <Letter x={x + 38} y={y + 12.4} size={7.6} font="jp" wt={700} color={c('go')}>運転</Letter>
      <Letter x={x + 4} y={y + 12} size={7.4} font="jp" wt={700} color={c('go')} anchor="start">編成</Letter>
      <Letter x={x + 122} y={y + 12} size={7} anchor="end" color={c('mon-ink')}>km</Letter>
      <rect x={x + 26} y={y + 20} width={96} height={7} fill={c('mon-a')} />
      {[0, 1, 2].map((i) => <Letter key={i} x={x + 42 + i * 32} y={y + 25.8} size={6} color={c('mon-ink')} wt={700}>{i + 1}</Letter>)}
      {([['戸閉', 'mon-door'], ['力行', 'mon-cell'], ['制動', 'mon-cell'], ['空調', 'mon-cyan']] as const).map(([t, tone], r) => (
        <g key={t}>
          <Letter x={x + 4} y={y + 38 + r * 11.5} size={7.4} font="jp" anchor="start" color={c('mon-ink')}>{t}</Letter>
          {[0, 1, 2].map((i) => <rect key={i} x={x + 26 + i * 32.2} y={y + 30 + r * 11.5} width={31} height={10.4} fill={c(tone)} />)}
        </g>
      ))}
      {[0, 1, 2].map((i) => <Letter key={i} x={x + 41.5 + i * 32.2} y={y + 72.7} size={7.2} color={g('black')} wt={650}>{(22.6 + i * 0.4).toFixed(1)}</Letter>)}
      <Letter x={x + 4} y={y + 87} size={7.4} font="jp" anchor="start" color={c('mon-ink')}>勾配</Letter>
      <Letter x={x + 76} y={y + 87} size={7.4} anchor="end" color={c('mon-ink')}>‰</Letter>
      {['次画面', '戻る'].map((t, i) => <g key={t}><rect x={x + 84 + i * 0} y={y + 78 + i * 14} width={38} height={11.5} rx={1.5} fill={c('mon-cell')} stroke={c('mon-ink', 0.35)} strokeWidth={0.7} /><Letter x={x + 103} y={y + 86.5 + i * 14} size={7} font="jp" color={c('mon-ink')}>{t}</Letter></g>)}
      <path d={`M${x + 4},${y + 94}h74`} stroke={c('go', 0.5)} strokeWidth={0.8} />
      <Letter x={x + 4} y={y + 103} size={7} font="jp" anchor="start" color={c('go')}>側扉 閉</Letter>
    </Face>
    {[0, 1].map((i) => <Glow key={i} x={x + 26 + i * 32.2} y={y + 41.5} w={31} h={10.4} level={(f) => f.d.effort}><rect x={x + 26 + i * 32.2} y={y + 41.5} width={31} height={10.4} fill={c('mon-b')} /></Glow>)}
    {[0, 1, 2].map((i) => <Glow key={i} x={x + 26 + i * 32.2} y={y + 53} w={31} h={10.4} level={(f) => (notch(f, k) < 0 ? 0.3 + 0.7 * f.d.brake : 0)}><rect x={x + 26 + i * 32.2} y={y + 53} width={31} height={10.4} fill={c('brake')} /></Glow>)}
    <Figure x={x + 54} y={y + 4} w={28} h={10} size={8.6} base={0.8} color={c('mon-ink')} wt={500} value={clock} />
    <Figure x={x + 82} y={y + 4} w={28} h={10} size={8.6} base={0.8} color={c('mon-ink')} wt={500} value={km} />
    <Figure x={x + 28} y={y + 79} w={38} h={10} size={9} base={0.82} color={c('mon-ink')} wt={600} value={(f) => String(grade(f))} />
  </>
);
function Full235() {
  return (
    <Desk edge={128}>
      <NotchWord x={70} y={30} w={108} h={31} k={K235} />
      <Face>
        <Screen x={212} y={9} w={222} h={114} />
        <Still235 x={234} y={31} max={150} step={50} v={100} unit="V" />
        <Still235 x={276} y={31} max={2} step={0.5} v={1.5} unit="kV" />
      </Face>
      <WordLamp x={302} y={16} w={26} h={13} t="戸閉" size={8.6} on={() => true} tone="go" off={c('mon-cell')} offInk={c('mon-ink', 0.3)} />
      <WordLamp x={302} y={32} w={26} h={13} t="非常" size={8.6} on={(f) => notch(f, K235) < -K235.brake} tone="stop" ink={g('white')} off={c('mon-cell')} offInk={c('mon-ink', 0.3)} />
      <Region x={222} y={54} w={68} h={68} of={[-100, -100, 200, 200]}><Pressure235 /></Region>
      <Region x={334} y={14} w={96} h={96} of={[-100, -100, 200, 200]}><Speed235 /></Region>
      {/* the figure the head-up reading needs, in the free corner of the screen */}
      <Figure x={288} y={80} w={46} h={26} size={29} base={0.92} anchor="end" wd={74} wt={650} color={c('face-2')} value={kmh} />
      <Face><Letter x={333} y={117} size={8.6} anchor="end" color={c('face-2')} wt={500}>km/h</Letter></Face>
      <Face>
        <circle cx={460} cy={26} r={11} fill={g('black', 0.8)} /><circle cx={460} cy={28} r={5.5} fill={c('steel-3')} />
        <Watch x={460} y={66} r={14.5} tone="lamp" />
        <Emergency x={460} y={106} r={11} />
      </Face>
      <Interos x={487} y={11} k={K235} />
      <Top><ellipse cx={530} cy={149} rx={13} ry={7} fill={c('lamp')} stroke={g('black', 0.5)} strokeWidth={0.8} /><ellipse cx={576} cy={149} rx={16} ry={9} fill={g('black', 0.3)} stroke={g('white', 0.4)} strokeWidth={0.9} /></Top>
      <Reverser x={7} y={108} />
      <LeftLever x={42} y={44} k={K235} />
    </Desk>
  );
}

export const Jr209 = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K209} of={[-103, -103, 206, 188]} digits={digits()}><WhiteSpeed id="c209" scale={E209} /></CabCompact> : <Full209 />);
export const E231Cab = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K231} of={[-103, -103, 206, 188]} digits={digits()}><WhiteSpeed id="c231" scale={E231} size={15} /></CabCompact> : <Full231 />);
export const E233Cab = ({ touch }: ClusterProps) =>
  touch ? <CabCompact k={K233} panel={c('lcd')} of={[-128, -128, 256, 234]} digits={digits(c('ink'), c('ink', 0.1))}><Lines scale={E233} /></CabCompact> : <Full233 />;
export const E235Cab = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K235} panel={c('mon')} of={[-104, -104, 208, 190]} digits={digits(c('face-2'), c('face-2', 0.1))}><Speed235 /></CabCompact> : <Full235 />);
