import { useId, useMemo } from 'react';
import { c, Bar, Face, Figure, Glow, Graduation, Letter, Moving, Needle, Numerals, Region, Trace, type Frame } from '../kit';
import { angleOf, arc, marks, type Notches } from '../scale';
import { E5, L0 } from '../dials';
import { CAR_SPECS } from '../../../../game/vehicle/carSpecs';
import type { ClusterProps } from '../parts';
import { g, Shade, Spot } from '../cars/console';
import { CabCompact, clock, Desk, grade, km, kmh, lag, lever, notch, NotchWord, Reverser, Screen, sliding, slipping, useAir, WordLamp } from './cab';
import { digits } from './jr';

/**
 * The two that run fast. The E5: a Shinkansen driver has two handles, the brake under the left hand and the power under
 * the right, and the speed the digital ATC allows drawn round the speedometer. The L0 has no driver: what stands here
 * is the control room's side of it, with the picture passengers see of the speed. (Sources and estimates, most of the
 * E5's cab among them: docs/METERS.md.)
 */
export const K5 = lever('e5', 13, 7), KL = lever('l0', 10, 7);
const E5_VMAX = CAR_SPECS.e5.train!.vmax, L0_VMAX = CAR_SPECS.l0.train!.vmax, LIFT = CAR_SPECS.l0.train!.maglev!.lift;
const EB = (k: Notches) => (f: Frame) => notch(f, k) < -k.brake;

// --------------------------------------------------------------------------------------------- E5

/** one handle in its own slot: a plate with the steps on it from the top down, a short grip to the side of the hand
 * (112 × 38 + `run`, the lever's way) */
export const Handle = ({ x, y, steps, at, side, title, run = 120 }: { x: number; y: number; steps: [string, string][]; at: (f: Frame) => number; side: 'left' | 'right'; title: string; run?: number }) => {
  const id = useId(), left = side === 'left', n = steps.length, sx = left ? x + 70 : x + 38;
  const y0 = y + 26, p = run / (n - 1), row = (v: number) => y0 + v * p;
  const hand = useMemo(() => lag(at, 0.05), [at]);
  const lx = left ? sx + 21 : sx - 21, W = 64;
  return (
    <>
      <Face>
        <rect x={left ? x + 45 : x} y={y + 14} width={left ? 69 : 66} height={run + 24} rx={4} fill={c('plate')} stroke={g('white', 0.22)} strokeWidth={0.9} />
        <Letter x={left ? x + 79 : x + 33} y={y + 9.5} size={9} font="jp" wt={700} color={c('ink')}>{title}</Letter>
        <rect x={sx - 5} y={y0 - 5} width={10} height={run + 10} rx={5} fill={g('black')} stroke={g('white', 0.12)} strokeWidth={0.8} />
        {steps.map(([t, tone], i) => (
          <g key={i}>
            <path d={`M${left ? sx + 7 : sx - 7},${row(i)}h${left ? 7 : -7}`} stroke={c(tone)} strokeWidth={i === 0 || n < 10 ? 3 : 2.2} />
            <Letter x={lx} y={row(i) + 2.9} size={n < 10 ? 8.4 : 7.4} color={c(tone)} wt={700} wd={88} font={/[^\x00-\x7f]/.test(t) ? 'jp' : 'display'} anchor={left ? 'start' : 'end'}>{t}</Letter>
          </g>
        ))}
      </Face>
      {steps.map(([t], i) => (
        <Glow key={i} x={lx - 18} y={row(i) - 5.5} w={36} h={11} level={(f) => (at(f) === i ? 1 : 0)}>
          <rect x={left ? lx - 2 : lx - 17} y={row(i) - 5} width={19} height={10} rx={1.5} fill={c(t === '非常' ? 'stop' : left ? (i === n - 1 ? 'off' : 'brake') : i ? 'go' : 'off')} />
          <Letter x={lx} y={row(i) + 2.9} size={n < 10 ? 8.4 : 7.6} color={t === '非常' ? g('white') : g('black')} wt={800} wd={88} font={/[^\x00-\x7f]/.test(t) ? 'jp' : 'display'} anchor={left ? 'start' : 'end'}>{t}</Letter>
        </Glow>
      ))}
      <Moving x={left ? sx - W + 8 : sx - 8} y={y0 - 10} w={W} h={20} at={(f) => `translateY(${Math.round(((hand(f) * p) / 20) * 1000) / 10}%)`}>
        <defs>
          <Shade id={`${id}b`} stops={[[0, c('grip-2')], [0.2, g('white', 0.6)], [0.34, c('grip-2')], [0.65, c('grip')], [1, g('black')]]} />
          <Shade id={`${id}m`} stops={[[0, c('steel')], [0.5, c('steel-2')], [1, c('steel-3')]]} />
        </defs>
        <rect x={left ? sx - 20 : sx - 6} y={y0 - 4} width={26} height={8} rx={3} fill={`url(#${id}m)`} stroke={g('black', 0.6)} strokeWidth={0.6} />
        <rect x={left ? sx - W + 9 : sx + 14} y={y0 - 8} width={W - 23} height={16} rx={7} fill={`url(#${id}b)`} stroke={g('black', 0.85)} strokeWidth={0.9} />
      </Moving>
    </>
  );
};
export const BRAKE: [string, string][] = [['非常', 'mark-eb'], ...Array.from({ length: 7 }, (_, i): [string, string] => [String(7 - i), i === 0 ? 'mark-b8' : 'mark']), ['緩解', 'mark-n']];
export const POWER: [string, string][] = [['切', 'mark-n'], ...Array.from({ length: 13 }, (_, i): [string, string] => [String(i + 1), 'mark'])];
const brakeAt = (f: Frame) => { const n = notch(f, K5); return n < 0 ? 8 + n : 8; };
const powerAt = (f: Frame) => Math.max(0, notch(f, K5));

/** The speedometer on its screen: white marks, the allowed speed as a green band outside them, the figure in the middle. */
const SpeedE5 = () => (
  <>
    <Face>
      <defs><Spot id="e5-bed" box={[0, 0, 96]} stops={[[0, c('dial-bed')], [0.85, c('dial-bed', 0.6)], [1, c('dial-bed', 0.2)]]} /></defs>
      <circle r={96} fill="url(#e5-bed)" />
      <path d={arc(0, 0, 100, angleOf(E5, 0), angleOf(E5, E5_VMAX))} fill="none" stroke={c('go')} strokeWidth={5} />
      <path d={arc(0, 0, 100, angleOf(E5, E5_VMAX), angleOf(E5, 360))} fill="none" stroke={c('stop', 0.8)} strokeWidth={5} />
      <g transform={`rotate(${angleOf(E5, E5_VMAX)})`}><path d="M0,-94L-6,-108H6Z" fill={c('go')} stroke={g('black', 0.6)} strokeWidth={1} /></g>
      <Graduation scale={E5} steps={[[5, 87, 93, 0.9], [10, 84, 93, 1.4], [40, 78, 93, 2.8]]} />
      <Numerals r={66} at={marks(E5, 40)} size={14} wt={500} wd={90} />
      <Letter x={0} y={62} size={12.5} wt={500}>km/h</Letter>
    </Face>
    <Needle r={98} w={20} scale={E5} value={(f) => f.hud.speedKmh}><path d="M-4.4,-57L-2.8,-85L0,-93L2.8,-85L4.4,-57Z" fill={c('needle')} /></Needle>
    <Figure x={-46} y={-24} w={92} h={50} size={56} base={0.92} anchor="middle" wd={86} wt={650} color={c('ink')} value={kmh} />
  </>
);
/** an E5's three cars from the side: both ends with the long nose */
const Hayabusa = ({ x, y, w }: { x: number; y: number; w: number }) => {
  const l = w / 3;
  return (
    <g stroke={g('white', 0.75)} strokeWidth={0.7}>
      <path d={`M${x},${y + 12}Q${x + l * 0.3},${y + 3} ${x + l * 0.6},${y}H${x + l - 1}V${y + 12}Z`} fill={c('body')} />
      <path d={`M${x + l + 1},${y}H${x + 2 * l - 1}V${y + 12}H${x + l + 1}Z`} fill={c('body')} />
      <path d={`M${x + w},${y + 12}Q${x + w - l * 0.3},${y + 3} ${x + w - l * 0.6},${y}H${x + 2 * l + 1}V${y + 12}Z`} fill={c('body')} />
      <path d={`M${x + 3},${y + 9.6}H${x + w - 3}`} stroke={c('band')} strokeWidth={1.6} />
      <path d={`M${x + 1},${y + 12}H${x + w - 1}`} stroke={g('white', 0.9)} strokeWidth={1.4} />
      <path d={`M${x + l * 1.4},${y - 1}l5,-4l5,4`} fill="none" />
    </g>
  );
};
function E5Full() {
  const bc = useAir(K5);
  return (
    <Desk edge={134}>
      <Face>
        <Screen x={134} y={10} w={186} h={116} fill="url(#e5-lcd)" />
        <Screen x={334} y={10} w={152} h={116} />
        <defs><Shade id="e5-lcd" stops={[[0, c('lcd-2')], [0.6, c('lcd')], [1, c('lcd')]]} /></defs>
        <Letter x={141} y={23} size={8} color={c('ink', 0.85)} wt={650} anchor="start">DS-ATC</Letter>
        <Letter x={297} y={57} size={8} color={c('ink', 0.85)} font="jp">許容</Letter><Letter x={297} y={78} size={19} color={c('go')} wt={650} wd={86}>{E5_VMAX}</Letter>
        <Letter x={150} y={56} size={8} wt={600}>BC</Letter><Letter x={150} y={120} size={6.4}>kPa</Letter>
        <rect x={144} y={60} width={9} height={50} fill={g('white', 0.12)} />
        <path d={`M156,60V110` + Array.from({ length: 6 }, (_, i) => `M156,${60 + i * 10}h${i % 5 ? 3 : 5}`).join('')} stroke={c('ink', 0.8)} strokeWidth={0.8} fill="none" />
      </Face>
      <Bar x={144} y={60} w={9} h={50} dir="up" value={(f) => bc(f) / 600} color={c('needle')} steps={50} />
      <Region x={168} y={14} w={112} h={110} of={[-110, -110, 220, 216]}><SpeedE5 /></Region>
      <WordLamp x={284} y={15} w={30} h={12} t="ATC" size={8} on={() => true} tone="go" off={g('white', 0.1)} offInk={c('ink', 0.3)} />
      <WordLamp x={284} y={30} w={30} h={12} t="戸閉" size={8} on={() => true} tone="go" off={g('white', 0.1)} offInk={c('ink', 0.3)} />
      <WordLamp x={284} y={90} w={30} h={12} t="空転" size={8} on={slipping} tone="brake" off={g('white', 0.1)} offInk={c('ink', 0.3)} />
      <WordLamp x={284} y={105} w={30} h={12} t="滑走" size={8} on={sliding} tone="brake" off={g('white', 0.1)} offInk={c('ink', 0.3)} />
      {/* the train's information display */}
      <Face>
        <rect x={334} y={10} width={152} height={15} fill={c('mon-a')} /><path d="M334,25.8H486" stroke={c('band')} strokeWidth={1.6} />
        <Letter x={339} y={21} size={8.4} font="jp" wt={700} anchor="start" color={c('mon-ink')}>運転</Letter>
        <Letter x={481} y={21} size={7.4} anchor="end" color={c('mon-ink')}>km</Letter>
        <Hayabusa x={346} y={38} w={128} />
        {(['力行', '制動', '勾配', 'ノッチ'] as const).map((t, i) => <g key={t}><rect x={339} y={57 + i * 16.6} width={30} height={14.6} fill={c('mon-a')} /><Letter x={354} y={67.6 + i * 16.6} size={t.length > 2 ? 7.4 : 8} font="jp" color={c('mon-ink')}>{t}</Letter><rect x={371} y={57 + i * 16.6} width={110} height={14.6} fill={c('mon-cell')} /></g>)}
        <Letter x={477} y={101} size={8} anchor="end" color={c('mon-ink')}>‰</Letter>
      </Face>
      <Figure x={372} y={12} w={36} h={11} size={9.6} base={0.82} color={c('mon-ink')} value={clock} anchor="start" />
      <Figure x={424} y={12} w={42} h={11} size={9.6} base={0.82} color={c('mon-ink')} value={km} />
      <Bar x={373} y={59.5} w={106} h={9.6} value={(f) => f.d.effort} color={c('go')} steps={53} boot={false} />
      <Bar x={373} y={76} w={106} h={9.6} value={(f) => (notch(f, K5) < 0 ? f.d.brake : 0)} color={c('brake')} steps={53} boot={false} />
      <Figure x={400} y={92} w={66} h={12} size={11} base={0.8} color={c('mon-ink')} value={(f) => String(grade(f))} />
      <Figure x={400} y={108.6} w={66} h={12} size={11} base={0.8} color={c('mon-ink')} value={(f) => `P${powerAt(f)} / B${EB(K5)(f) ? 'E' : 8 - brakeAt(f)}`} />
      <NotchWord x={176} y={139} w={104} h={26} k={K5} />
      <Face>
        {[['lamp', 367], ['go', 391], ['mark-b8', 415]].map(([t, x]) => <g key={x}><circle cx={+x} cy={153} r={9.5} fill={c('steel-2')} stroke={g('black', 0.6)} strokeWidth={0.8} /><circle cx={+x} cy={152} r={7} fill={c(String(t), 0.85)} /></g>)}
        <rect x={430} y={141} width={52} height={23} rx={3} fill={g('black', 0.4)} stroke={g('white', 0.2)} strokeWidth={0.8} />{[0, 1, 2].map((i) => <rect key={i} x={436 + i * 15} y={145} width={10} height={15} rx={1.5} fill={c('steel-2')} stroke={g('black', 0.5)} strokeWidth={0.6} />)}
      </Face>
      <Reverser x={318} y={108} />
      <Handle x={8} y={8} side="left" title="制動" steps={BRAKE} at={brakeAt} />
      <Handle x={500} y={8} side="right" title="力行" steps={POWER} at={powerAt} />
    </Desk>
  );
}

// --------------------------------------------------------------------------------------------- L0

/** floating (0 on the tyres … 1 up): the game lifts the train at its landing speed */
const useFloat = () => useMemo(() => lag((f) => (f.hud.speedKmh > LIFT ? 1 : 0), 0.5), []);
/** the guideway ahead: its frames come towards the camera with the distance driven */
const FRAMES = 5;
const Guideway = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
  const id = useId();
  return (
    <Region x={x} y={y} w={w} h={h} of={[-92, -34, 184, 68]} className="mt-window">
      <Face>
        <defs>
          <Spot id={id} box={[0, -2, 90]} stops={[[0, c('sky')], [0.16, c('wall-2')], [1, c('wall')]]} />
          <Shade id={`${id}b`} stops={[[0, c('track', 0.2)], [1, c('track')]]} />
        </defs>
        <rect x={-92} y={-34} width={184} height={68} fill={`url(#${id})`} />
        <path d="M-5,2L-64,34H64L5,2Z" fill={`url(#${id}b)`} />
        <path d="M-5,2L-64,34M5,2L64,34M-7,-1L-92,16M7,-1L92,16M-7,-1L-92,2M7,-1L92,2" stroke={c('line', 0.65)} strokeWidth={0.9} />
      </Face>
      {Array.from({ length: FRAMES }, (_, i) => (
        <Moving
          key={i} x={-92} y={-34} w={184} h={68} style={{ transformOrigin: '50% 50%' }}
          at={(f) => {
            // (a frame every 25 m; each step nearer it stands 2.6 times as large)
            const k = (i + ((f.d.trip / 25) % 1)) / FRAMES;
            return `scale(${Math.round(0.03 * 2.6 ** (k * FRAMES) * 1000) / 1000})`;
          }}
        >
          <path d="M-86,34V-10Q-80,-32 -40,-33H40Q80,-32 86,-10V34" fill="none" stroke={c('line', 0.8)} strokeWidth={2.4} />
          <path d="M-30,-32H-12M12,-32H30" stroke={c('sky')} strokeWidth={3.4} />
        </Moving>
      ))}
    </Region>
  );
};
/** the train from the front on its guideway: floating it stands higher, the tyres drawn in */
const Section = ({ x, y }: { x: number; y: number }) => {
  const up = useFloat();
  return (
    <>
      <Face>
        <path d={`M${x - 40},${y - 34}V${y}H${x + 40}V${y - 34}H${x + 33}V${y - 6}H${x - 33}V${y - 34}Z`} fill={c('guide')} stroke={g('white', 0.5)} strokeWidth={0.8} />
        {[-1, 1].map((m) => <rect key={m} x={x + m * 31.5 - 2} y={y - 30} width={4} height={20} rx={1} fill={c('coil')} />)}
      </Face>
      {/* the bearing wheels go up into the bogie as the train lifts */}
      <Moving x={x - 24} y={y - 16} w={48} h={11} at={(f) => `translateY(${Math.round(-up(f) * 55)}%)`}>
        {[-1, 1].map((m) => <rect key={m} x={x + m * 15 - 4} y={y - 15} width={8} height={9.5} rx={2} fill={c('tyre')} stroke={g('white', 0.6)} strokeWidth={0.8} />)}
      </Moving>
      <Moving x={x - 27} y={y - 58} w={54} h={48} at={(f) => `translateY(${Math.round(-up(f) * 9)}%)`}>
        <path d={`M${x - 25},${y - 11}V${y - 36}Q${x - 24},${y - 55} ${x},${y - 56}Q${x + 24},${y - 55} ${x + 25},${y - 36}V${y - 11}Z`} fill={c('body')} stroke={g('black', 0.5)} strokeWidth={0.8} />
        <path d={`M${x - 12},${y - 47}Q${x},${y - 51} ${x + 12},${y - 47}L${x + 9},${y - 40}H${x - 9}Z`} fill={g('black', 0.85)} />
        <path d={`M${x - 24.5},${y - 28}H${x - 14}M${x + 24.5},${y - 28}H${x + 14}`} stroke={c('live')} strokeWidth={2.4} />
        <path d={`M${x - 18},${y - 22}h7M${x + 18},${y - 22}h-7`} stroke={g('white')} strokeWidth={2.4} strokeLinecap="round" />
      </Moving>
    </>
  );
};
const share = (f: Frame) => f.hud.speedKmh / 550;
function L0Full() {
  const up = useFloat();
  return (
    <Desk edge={150}>
      {/* the picture from the nose, position and speed over it */}
      <Face>
        <Screen x={12} y={10} w={196} h={132} fill={g('black')} />
        <rect x={16} y={14} width={188} height={48} fill="none" stroke={c('mon-ink')} strokeWidth={1.4} />
        <Letter x={82} y={54} size={15} anchor="end" color={c('mon-ink')} wt={500}>km</Letter>
        <Letter x={200} y={54} size={15} anchor="end" color={c('mon-ink')} wt={500}>km/h</Letter>
      </Face>
      <Figure x={18} y={18} w={42} h={39} size={20} base={0.93} color={c('live')} wd={84} wt={500} value={(f) => (f.d.trip / 1000).toFixed(2)} />
      <Figure x={84} y={18} w={80} h={39} size={49} base={0.93} color={c('live')} wd={84} wt={550} value={kmh} />
      <Guideway x={16} y={66} w={188} h={72} />
      {/* the control room: the run's curve, the speed ordered against the speed run */}
      <Face>
        <Screen x={222} y={10} w={196} h={132} />
        <rect x={222} y={10} width={196} height={15} fill={c('mon-a')} />
        <Letter x={228} y={21} size={8.6} font="jp" wt={700} anchor="start" color={c('mon-ink')}>走行曲線</Letter>
        <Letter x={412} y={21} size={8.6} font="jp" anchor="end" color={c('mon-ink')}>無人運転</Letter>
        {[0, 100, 200, 300, 400, 500].map((v) => { const yy = 134 - (v / 550) * 100; return <g key={v}><path d={`M250,${yy}H412`} stroke={c('mon-ink', v === LIFT ? 0.5 : 0.16)} strokeWidth={0.8} /><Letter x={246} y={yy + 2.6} size={7.4} anchor="end" color={c('mon-ink', 0.85)}>{v}</Letter></g>; })}
        <path d={`M250,${134 - (LIFT / 550) * 100}H412`} stroke={c('band')} strokeWidth={0.9} strokeDasharray="4 3" />
        <Letter x={411} y={130.5 - (LIFT / 550) * 100} size={7.4} font="jp" anchor="end" color={c('band')}>浮上 {LIFT}</Letter>
        <path d={`M250,${134 - (L0_VMAX / 550) * 100}H412`} stroke={c('go')} strokeWidth={0.9} strokeDasharray="4 3" />
      </Face>
      <Trace x={250} y={34} w={162} h={100} value={share} seconds={60} color={c('live')} fill={c('live', 0.24)} line={1.8} />
      {/* its state */}
      <Face>
        <Screen x={432} y={10} w={176} h={132} />
        <rect x={432} y={10} width={176} height={15} fill={c('mon-a')} />
        <Letter x={438} y={21} size={8.6} font="jp" wt={700} anchor="start" color={c('mon-ink')}>列車状態</Letter>
        <Letter x={531} y={98} size={8} font="jp" anchor="start" color={c('mon-ink')}>推進</Letter><Letter x={531} y={114} size={8} font="jp" anchor="start" color={c('mon-ink')}>制動</Letter><Letter x={531} y={131} size={8} font="jp" anchor="start" color={c('mon-ink')}>勾配</Letter>
        <rect x={551} y={90.5} width={52} height={10} fill={g('white', 0.12)} /><rect x={551} y={106.5} width={52} height={10} fill={g('white', 0.12)} />
        <Letter x={603} y={131} size={8} anchor="end" color={c('mon-ink')}>‰</Letter>
      </Face>
      <Section x={482} y={136} />
      <WordLamp x={530} y={31} w={72} h={15} t="車輪走行" size={10} on={(f) => up(f) < 0.5} tone="band" off={g('white', 0.07)} offInk={c('mon-ink', 0.3)} />
      <WordLamp x={530} y={49} w={72} h={15} t="浮上走行" size={10} on={(f) => up(f) >= 0.5} tone="live" off={g('white', 0.07)} offInk={c('mon-ink', 0.3)} />
      <WordLamp x={530} y={67} w={22} h={14} t="戸閉" size={8.6} on={() => true} tone="go" off={g('white', 0.07)} offInk={c('mon-ink', 0.3)} />
      <WordLamp x={555} y={67} w={22} h={14} t="後進" size={8.6} on={(f) => f.hud.gear === -1} tone="band" off={g('white', 0.07)} offInk={c('mon-ink', 0.3)} />
      <WordLamp x={580} y={67} w={22} h={14} t="非常" size={8.6} on={EB(KL)} tone="stop" ink={g('white')} off={g('white', 0.07)} offInk={c('mon-ink', 0.3)} />
      <Bar x={551} y={90.5} w={52} h={10} value={(f) => f.d.effort} color={c('go')} steps={52} boot={false} />
      <Bar x={551} y={106.5} w={52} h={10} value={(f) => (f.d.hold ? 1 : f.d.brake)} color={c('brake')} steps={52} boot={false} />
      <Figure x={556} y={122} w={36} h={12} size={10.5} base={0.8} color={c('mon-ink')} value={(f) => String(grade(f))} />
      <NotchWord x={266} y={150} w={108} h={19} k={KL} />
      <Face>{[24, 46, 68].map((x, i) => <circle key={x} cx={x} cy={160} r={4.5} fill={c(i ? 'lamp-off' : 'go')} stroke={g('black', 0.5)} strokeWidth={0.7} />)}<Letter x={590} y={163} size={8.4} font="jp" anchor="end" color={c('ink', 0.8)}>指令所</Letter></Face>
    </Desk>
  );
}
/** the maglev's phone face: the band of its speed, wheels below the mark */
const SpeedL0 = () => (
  <>
    <Face>
      <path d={arc(0, 0, 90, -120, 120)} fill="none" stroke={g('white', 0.14)} strokeWidth={13} />
      <path d={arc(0, 0, 90, -120, angleOf(L0, LIFT))} fill="none" stroke={c('band', 0.75)} strokeWidth={4} />
      <path d={arc(0, 0, 90, angleOf(L0, LIFT), angleOf(L0, L0_VMAX))} fill="none" stroke={c('live', 0.8)} strokeWidth={4} />
      <Graduation scale={L0} steps={[[50, 78, 84, 1.6], [100, 74, 84, 3]]} />
      <Numerals r={60} at={marks(L0, 100)} size={15} wt={500} wd={88} />
      <Letter x={0} y={34} size={13} font="jp" wt={700} color={c('mon-ink', 0.9)}>超電導</Letter>
    </Face>
    <Needle r={98} w={20} scale={L0} value={(f) => f.hud.speedKmh}><path d="M-4.5,10L-2.4,-90L0,-96L2.4,-90L4.5,10Z" fill={c('live')} /><circle r={9} fill={c('live')} /><circle r={4} fill={g('black')} /></Needle>
  </>
);

export const E5Cab = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K5} panel={c('lcd')} of={[-110, -110, 220, 200]} digits={digits(c('ink'), c('ink', 0.1))}><SpeedE5 /></CabCompact> : <E5Full />);
export const L0Room = ({ touch }: ClusterProps) => (touch ? <CabCompact k={KL} panel={c('mon')} of={[-103, -103, 206, 188]} digits={digits(c('live'), c('live', 0.1))}><SpeedL0 /></CabCompact> : <L0Full />);
