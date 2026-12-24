import type { ReactNode } from 'react';
import { c, Bar, Face, Figure, Glow, Graduation, Lamp, Letter, Moving, Needle, Numerals, Region, type Frame } from '../kit';
import { angleOf, arc, marks, polar, type Notches, type Scale } from '../scale';
import { KQ1000, T80000, T90000, TOBU } from '../dials';
import { CAR_SPECS } from '../../../../game/vehicle/carSpecs';
import type { ClusterProps } from '../parts';
import { g, Shade, Spot } from '../cars/console';
import { CabCompact, clock, current, Desk, Effort, Emergency, grade, km, kmh, LeftLever, lever, MAIN, notch, NotchWord, Plate, Pressure, Reverser, Screen, Screw, sliding, slipping, ThreeCars, TLever, useAir, Watch, WordLamp } from './cab';
import { digits } from './jr';

/**
 * Keikyu's and Tobu's cabs: the one-handle controller as a broad T for both hands (the 80000 has it under the left one),
 * black round meters and rows of white words at Keikyu, a white speedometer with the cab signal's lamps round it on
 * Tobu's 30000 and 50000, screens on the 80000 and 90000. (Sources, and what is estimated: docs/METERS.md.)
 */
export const KQ = lever('keikyu1000', 5, 5), K3 = lever('tobu30000', 4, 7), K5 = lever('tobu50000', 4, 7), K8 = lever('tobu80000', 4, 7), K9 = lever('tobu90000', 4, 7);
const vmax = (id: 'tobu30000' | 'tobu50000' | 'tobu80000' | 'tobu90000') => CAR_SPECS[id].train!.vmax;
const EB = (k: Notches) => (f: Frame) => notch(f, k) < -k.brake;
const braking = (k: Notches) => (f: Frame) => notch(f, k) < 0 && !EB(k)(f) && f.hud.speedKmh > 8;
const always = () => true, never = () => false;

/** A round speedometer of a railway: marks every 2, 5 and 20 km/h, the figures inside, a needle from a boss. */
const Round = ({ id, scale, size = 16.5, unitY = 66, needle, r = 62 }: { id: string; scale: Scale; size?: number; unitY?: number; needle: ReactNode; r?: number }) => (
  <>
    <Face>
      <Plate id={id} />
      <Graduation scale={scale} color={c('dial')} steps={[[2, 87, 94, 1], [10, 82, 94, 2], [20, 78, 94, 3]]} />
      <Numerals r={r} at={marks(scale, 20)} size={size} color={c('dial')} wd={86} wt={650} />
      <Letter x={0} y={unitY} size={14} color={c('dial')} wd={96} wt={600}>km/h</Letter>
    </Face>
    <Needle r={92} w={70} scale={scale} value={(f) => f.hud.speedKmh}>{needle}</Needle>
  </>
);

// --------------------------------------------------------------------------------------------- Keikyu 1000

const KQ_WORDS: [string, (f: Frame) => boolean][][] = [
  [['受給電', always], ['マスコン-N', (f) => notch(f, KQ) === 0], ['空転', slipping], ['EB回路開放', never], ['保護', never], ['回生', braking(KQ)], ['前照灯上向', (f) => f.d.lamps === 2]],
  [['緊急スイッチ', never], ['SIV無電圧', never], ['B-不緩解', never], ['滑走', sliding], ['耐雪ブレーキ', never], ['非常通報', never], ['EB', EB(KQ)]],
];
const pale = (
  <>
    <path d="M-2.8,18L-1.6,-85H1.6L2.8,18Z" fill={c('needle')} />
    <circle r={17} fill={c('boss')} />
    <path d="M-9,-3H9M-9,3H9" stroke={g('black', 0.5)} strokeWidth={1.4} />
  </>
);
function KeikyuFull() {
  return (
    <Desk edge={124}>
      {/* two columns of words, lit from behind */}
      {KQ_WORDS.map((column, i) => (
        <Region key={i} x={12 + i * 60} y={12} w={56} h={104} of={[0, 0, 56, 104]}>
          <Face><rect width={56} height={104} rx={2} fill={g('black', 0.9)} stroke={g('white', 0.12)} strokeWidth={0.8} /></Face>
          {column.map(([t, on], j) => (
            <WordLamp key={t} x={2} y={2 + j * 14.4} w={52} h={13.4} t={t} size={8.6} on={on} tone={t === 'EB' ? 'stop' : 'word-bed'} ink={t === 'EB' ? g('white') : c('lamp')} off={g('black')} offInk={c('lamp', 0.26)} />
          ))}
        </Region>
      ))}
      <Region x={138} y={9} w={110} h={110} of={[-112, -112, 224, 224]}><Face><circle r={110} fill={g('black')} stroke={g('white', 0.14)} strokeWidth={1.6} /></Face><Round id="kq-s" scale={KQ1000} needle={pale} /></Region>
      <Region x={382} y={9} w={110} h={110} of={[-112, -112, 224, 224]}><Face><circle r={110} fill={g('black')} stroke={g('white', 0.14)} strokeWidth={1.6} /></Face><Pressure id="kq-p" k={KQ} label="圧力計" hub="dot" /></Region>
      <Face><Screen x={506} y={14} w={104} h={64} /><Letter x={606} y={72} size={10} anchor="end" color={c('mon-b')} wt={600}>km/h</Letter><Letter x={511} y={72} size={8} font="jp" anchor="start" color={c('mon-b', 0.7)}>速度</Letter></Face>
      <Figure x={508} y={18} w={98} h={40} size={51} base={0.94} wd={92} wt={600} color={c('mon-b')} value={kmh} />
      <NotchWord x={504} y={86} w={108} h={30} k={KQ} />
      <Face>
        {/* the desk: two white knobs, the red emergency switch, the chrome handle, two flat screws */}
        {[[24, 148], [236, 148]].map(([x, y]) => <Screw key={x} x={x} y={y} r={4.5} />)}
        <rect x={92} y={136} width={96} height={25} rx={3} fill={g('black', 0.82)} stroke={g('white', 0.2)} strokeWidth={0.8} />
        <circle cx={140} cy={148.5} r={9} fill={g('black')} stroke={g('white', 0.2)} strokeWidth={0.8} /><circle cx={140} cy={148.5} r={6.5} fill={c('knob-g')} /><circle cx={140} cy={148.5} r={2.6} fill={g('black', 0.5)} />
        <path d="M430,164V142Q430,134 440,134T450,142V150" fill="none" stroke={c('steel-3')} strokeWidth={6} strokeLinecap="round" /><path d="M430,162V142Q430,135 440,135" fill="none" stroke={g('white', 0.7)} strokeWidth={1.6} strokeLinecap="round" />
        {[506, 526].map((x) => <g key={x}><ellipse cx={x} cy={150} rx={8} ry={6} fill={g('black', 0.45)} /><rect x={x - 6} y={136} width={12} height={12} rx={4} fill={c('lamp')} stroke={g('black', 0.4)} strokeWidth={0.7} /></g>)}
        <ellipse cx={568} cy={147.5} rx={24} ry={11} fill={g('black', 0.45)} /><ellipse cx={568} cy={143.5} rx={22} ry={10.5} fill={c('alarm')} /><ellipse cx={568} cy={140.6} rx={16} ry={5} fill={g('white', 0.24)} />
        <Letter x={568} y={167.5} size={7} font="jp" wt={700} color={c('alarm')}>緊急スイッチ</Letter>
      </Face>
      <Reverser x={390} y={108} />
      <TLever x={248} y={2} k={KQ} tones="plain" />
    </Desk>
  );
}

// --------------------------------------------------------------------------------------------- Tobu 30000, 50000: the signal's ring

/** The speedometer inside the cab signal's black ring: a lamp at every 5 km/h, the green one where the train's own limit
 * is (the game's train is held at its top speed as a signal would). Radius 100 = the dial, 150 = the ring. */
const Ring = ({ id, scale, limit, needle }: { id: string; scale: Scale; limit: number; needle: ReactNode }) => {
  const [lx, ly] = polar(0, 0, 128, angleOf(scale, limit));
  return (
    <>
      <Face>
        <circle r={150} fill={c('ring')} stroke={g('black', 0.7)} strokeWidth={2} />
        <circle r={148} fill="none" stroke={g('white', 0.14)} strokeWidth={1.6} />
        <circle r={104} fill={g('black')} />
        {marks(scale, 10).map(({ v, deg }) => { const [x, y] = polar(0, 0, 128, deg); return <circle key={v} cx={x} cy={y} r={6} fill={g('black', 0.75)} stroke={g('white', 0.12)} strokeWidth={1} />; })}
      </Face>
      <Round id={id} scale={scale} needle={needle} />
      <Lamp x={lx - 14} y={ly - 14} w={28} h={28} on={(f) => !f.d.hold}><circle cx={lx} cy={ly} r={12} fill={c('go', 0.3)} /><circle cx={lx} cy={ly} r={7} fill={c('go')} /></Lamp>
    </>
  );
};
const dark = (
  <>
    <path d="M-3.4,-20L-1.8,-82H1.8L3.4,-20Z" fill={c('needle')} />
    <circle r={33} fill={c('needle')} />
    <circle r={9} fill={g('white', 0.12)} />
    <path d="M-24,-10A26,26 0 0 1 10,-24" fill="none" stroke={g('white', 0.16)} strokeWidth={3} strokeLinecap="round" />
  </>
);
/** a little white gauge that stands still (the battery's voltage) */
const Volts = () => {
  const s: Scale = [[0, -120], [150, 120]];
  return (
    <Face>
      <circle r={112} fill={g('black')} stroke={g('white', 0.14)} strokeWidth={2} /><Plate id="tb-v" />
      <Graduation scale={s} color={c('dial')} steps={[[10, 82, 92, 2], [50, 74, 92, 4]]} />
      <Numerals r={54} at={marks(s, 50)} size={24} color={c('dial')} wd={84} wt={650} />
      <Letter x={0} y={76} size={24} color={c('dial')} wt={600}>V</Letter>
      <g transform={`rotate(${angleOf(s, 100)})`}><path d="M-4,18L-2.5,-80H2.5L4,18Z" fill={c('needle')} /><circle r={14} fill={c('needle')} /></g>
    </Face>
  );
};
/** the notch indicator: a column of lights, the brake's steps upwards from green, red at the top */
const Column = ({ x, y, h, k }: { x: number; y: number; h: number; k: Notches }) => {
  const n = k.brake + 1, p = (h - 22) / n;
  const tone = (i: number) => (i === 0 ? 'stop' : i < 3 ? 'mark-b8' : 'mark-y');
  return (
    <>
      <Face>
        <rect x={x} y={y} width={22} height={h} rx={2} fill={c('strip')} stroke={g('white', 0.2)} strokeWidth={0.8} />
        {Array.from({ length: n }, (_, i) => <rect key={i} x={x + 5} y={y + 4 + i * p} width={12} height={p - 2.4} rx={0.8} fill={c(tone(i), 0.16)} />)}
        <path d={`M${x + 5},${y + h - 5}h12l-6,-9Z`} fill={c('go', 0.16)} />
      </Face>
      {Array.from({ length: n }, (_, i) => (
        <Glow key={i} x={x + 4} y={y + 3 + i * p} w={14} h={p} level={(f) => (-notch(f, k) >= n - i ? 1 : 0)}><rect x={x + 5} y={y + 4 + i * p} width={12} height={p - 2.4} rx={0.8} fill={c(tone(i))} /></Glow>
      ))}
      <Glow x={x + 4} y={y + h - 15} w={14} h={11} level={(f) => (notch(f, k) >= 0 ? 0.4 + 0.6 * f.d.effort : 0)}><path d={`M${x + 5},${y + h - 5}h12l-6,-9Z`} fill={c('go')} /></Glow>
    </>
  );
};
/** a tall strip with framed words, some of them lamps */
const Strip = ({ x, y, w, h, words }: { x: number; y: number; w: number; h: number; words: [string, string, (f: Frame) => boolean][] }) => {
  const p = h / words.length;
  return (
    <>
      <Face>
        <rect x={x} y={y} width={w} height={h} rx={2} fill={c('strip')} stroke={g('white', 0.2)} strokeWidth={0.8} />
        {words.map(([t], i) => <g key={t}><rect x={x + 3} y={y + 4 + i * p} width={w - 6} height={p - 6} rx={1.5} fill="none" stroke={g('white', 0.5)} strokeWidth={0.7} /><Letter x={x + w / 2} y={y + i * p + p / 2 + 2} size={7.2} font="jp" wt={700} color={g('white', 0.3)}>{t}</Letter></g>)}
      </Face>
      {words.map(([t, tone, on], i) => <Lamp key={t} x={x + 3} y={y + 4 + i * p} w={w - 6} h={p - 6} on={on}><rect x={x + 3} y={y + 4 + i * p} width={w - 6} height={p - 6} rx={1.5} fill={c(tone, 0.22)} /><Letter x={x + w / 2} y={y + i * p + p / 2 + 2} size={7.2} font="jp" wt={700} color={c(tone)}>{t}</Letter></Lamp>)}
    </>
  );
};
/** Hitachi's ATI on the 50000: the set as a green outline with yellow cells, blue keys below; the 30000's in one colour */
const Ati = ({ x, y, k, mono }: { x: number; y: number; k: Notches; mono?: boolean }) => (
  <>
    <Face>
      <Screen x={x} y={y} w={176} h={108} />
      <rect x={x + 4} y={y + 4} width={30} height={12} fill="none" stroke={c('mon-ink')} strokeWidth={0.8} />
      <Letter x={x + 19} y={y + 13} size={8} font="jp" wt={700} color={c('mon-ink')}>運転</Letter>
      <Letter x={x + 171} y={y + 13} size={7.6} anchor="end" color={c('mon-b')}>km</Letter>
      <Letter x={x + 100} y={y + 53} size={11} anchor="start" color={c('mon-ink')} wt={600}>km/h</Letter>
      <path d={`M${x + 92},${y + 74}q0,-8 8,-8h60q8,0 8,8t-8,8h-60q-8,0 -8,-8Z`} fill="none" stroke={c('mon-ink', 0.8)} strokeWidth={0.8} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Letter x={x + 109 + i * 20.5} y={y + 63} size={7} color={c('mon-b')}>{i + 1}</Letter>
          <rect x={x + 100 + i * 20.5} y={y + 68} width={18.5} height={12} fill={c(mono ? 'mon' : 'mon-a', mono ? 1 : 0.3)} stroke={c('mon-a')} strokeWidth={0.9} />
          <Letter x={x + 109 + i * 20.5} y={y + 77} size={7.4} font="jp" wt={700} color={c('mon-ink')}>閉</Letter>
        </g>
      ))}
      <path d={`M${x + 4},${y + 86}h168`} stroke={c('mon-ink', 0.4)} strokeWidth={0.7} />
      <Letter x={x + 6} y={y + 99.5} size={7.4} font="jp" anchor="start" color={c('mon-ink')}>制動</Letter>
      <Letter x={x + 94} y={y + 99.5} size={7.4} font="jp" anchor="start" color={c('mon-ink')}>力行</Letter>
      {['勾配', '制御'].map((t, i) => (i === 0 ? <g key={t}><rect x={x + 118} y={y + 90} width={54} height={14} rx={1} fill={c('mon-key')} stroke={c('mon-ink', 0.5)} strokeWidth={0.7} /><Letter x={x + 122} y={y + 99.8} size={7.2} font="jp" anchor="start" color={c('mon-ink')}>{t}</Letter><Letter x={x + 169} y={y + 99.8} size={7} anchor="end" color={c('mon-ink')}>‰</Letter></g> : null))}
    </Face>
    <Figure x={x + 40} y={y + 5} w={40} h={11} size={9.6} base={0.82} color={c('mon-b')} anchor="start" value={clock} />
    <Figure x={x + 120} y={y + 5} w={38} h={11} size={9.6} base={0.82} color={c('mon-b')} value={km} />
    <Figure x={x + 6} y={y + 24} w={90} h={36} size={47} base={0.92} color={c('mon-b')} wd={90} wt={600} value={kmh} />
    <Effort x={x + 25} y={y + 92} w={66} h={10} k={k} go={c('mon-go')} stop={c('brake')} />
    <Figure x={x + 138} y={y + 91} w={22} h={11} size={9} base={0.8} color={c('mon-ink')} value={(f) => String(grade(f))} />
  </>
);
/** what lies on Tobu's desk right of the lever: two round keys, a switch, the reverser */
const Keys = ({ x }: { x: number }) => (
  <Face>
    {[['lamp', 0], ['knob-g', 26]].map(([t, dx]) => <g key={t}><circle cx={x + +dx} cy={150} r={9.5} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.8} /><circle cx={x + +dx} cy={149} r={7} fill={c(String(t))} /></g>)}
    <rect x={x + 44} y={139} width={62} height={22} rx={2.5} fill={g('black', 0.4)} stroke={g('white', 0.16)} strokeWidth={0.8} />
    {[0, 1, 2, 3].map((i) => <rect key={i} x={x + 49 + i * 14} y={143} width={9} height={14} rx={1.5} fill={c('steel-2')} stroke={g('black', 0.5)} strokeWidth={0.6} />)}
  </Face>
);

function T30000Full() {
  return (
    <Desk edge={128}>
      <Region x={10} y={8} w={66} h={66} of={[-112, -112, 224, 224]}><Face><circle r={112} fill={g('black')} stroke={g('white', 0.14)} strokeWidth={2} /></Face><Pressure id="t3-p" k={K3} label="" size={19} /></Region>
      <Region x={16} y={76} w={52} h={52} of={[-112, -112, 224, 224]}><Volts /></Region>
      <Column x={84} y={12} h={108} k={K3} />
      <Region x={112} y={7} w={120} h={118} of={[-166, -163, 332, 326]}>
        <Face><rect x={-164} y={-161} width={328} height={322} rx={12} fill={c('bezel')} stroke={g('white', 0.12)} strokeWidth={2} /></Face>
        <Ring id="t3-s" scale={TOBU} limit={vmax('tobu30000')} needle={dark} />
      </Region>
      <WordLamp x={240} y={11} w={32} h={14} t="戸閉" size={9} on={always} tone="lamp" />
      <WordLamp x={240} y={28} w={32} h={14} t="回生" size={9} on={braking(K3)} tone="mark-y" />
      <WordLamp x={240} y={45} w={32} h={14} t="空転" size={9} on={slipping} tone="mark-b8" />
      <WordLamp x={240} y={62} w={32} h={14} t="滑走" size={9} on={sliding} tone="mark-b8" />
      <WordLamp x={240} y={79} w={32} h={14} t="非常" size={9} on={EB(K3)} tone="stop" ink={g('white')} />
      <Ati x={434} y={11} k={K3} mono />
      <NotchWord x={96} y={136} w={104} h={28} k={K3} />
      <Reverser x={236} y={107} />
      <TLever x={286} y={2} k={K3} tones="fade" names={tobu} />
      <Keys x={452} />
      <Face><rect x={12} y={136} width={70} height={26} rx={3} fill={c('watch')} stroke={g('black', 0.5)} strokeWidth={0.8} /><path d="M18,143h58M18,149h58M18,155h34" stroke={g('black', 0.4)} strokeWidth={1} /></Face>
    </Desk>
  );
}
/** the steps as Tobu writes them: 非常, 7…1, 切, 1…4 */
export const tobu = (n: number) => (n < -7 ? '非常' : n === 0 ? '切' : String(Math.abs(n)));

function T50000Full() {
  return (
    <Desk edge={128}>
      <Region x={9} y={9} w={60} h={60} of={[-112, -112, 224, 224]}><Face><circle r={112} fill={g('black')} stroke={g('white', 0.14)} strokeWidth={2} /></Face><Pressure id="t5-p" k={K5} label="" size={19} /></Region>
      <Region x={15} y={74} w={48} h={48} of={[-112, -112, 224, 224]}><Volts /></Region>
      <Column x={78} y={11} h={110} k={K5} />
      <Strip x={104} y={11} w={32} h={110} words={[['ATC', 'stop', never], ['ホーム', 'stop', never], ['戸閉', 'go', always]]} />
      <Region x={142} y={6} w={120} h={120} of={[-166, -166, 332, 332]}>
        <Face><rect x={-164} y={-164} width={328} height={328} rx={10} fill={c('bezel')} stroke={g('white', 0.18)} strokeWidth={2} />{[-1, 1].map((sx) => [-1, 1].map((sy) => <Screw key={`${sx}${sy}`} x={sx * 146} y={sy * 146} r={7} />))}</Face>
        <Ring id="t5-s" scale={TOBU} limit={vmax('tobu50000')} needle={dark} />
      </Region>
      <Strip x={268} y={11} w={28} h={90} words={[['回生', 'mark-y', braking(K5)], ['空転', 'mark-b8', slipping], ['滑走', 'mark-b8', sliding], ['非常', 'stop', EB(K5)]]} />
      <Ati x={435} y={11} k={K5} />
      <NotchWord x={148} y={136} w={108} h={28} k={K5} />
      <Reverser x={262} y={107} />
      <TLever x={300} y={2} k={K5} tones="fade" names={tobu} />
      <Keys x={452} />
      <Face>
        <Emergency x={34} y={148} r={9} />
        <circle cx={78} cy={150} r={9} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.8} /><circle cx={78} cy={149} r={6.5} fill={c('mark-b8')} />
      </Face>
    </Desk>
  );
}

// --------------------------------------------------------------------------------------------- Tobu 80000

/** The 80000's speedometer: a white dial with a flat foot, an orange needle and the figure in a ring in the middle. */
const Speed80 = ({ size = 19 }: { size?: number }) => {
  const [ex, ey] = polar(0, 0, 100, 117);
  const bow = `M${-ex},${ey}A100,100 0 1 1 ${ex},${ey}Z`;
  return (
    <>
      <Face>
        <defs><Spot id="t8-face" at={[0.5, 0.4, 0.7]} stops={[[0, c('face-2')], [1, c('face')]]} /></defs>
        <path d={bow} fill="url(#t8-face)" />
        <Graduation scale={T80000} color={c('dial')} steps={[[1, 92, 98, 0.8], [5, 88, 98, 1.4], [10, 85, 98, 2.2]]} />
        <Numerals r={70} at={marks(T80000, 20)} size={size} color={c('dial')} wt={600} wd={94} />
      </Face>
      <Needle r={92} w={22} scale={T80000} value={(f) => f.hud.speedKmh}><path d="M-3.6,-38L-2.2,-90H2.2L3.6,-38Z" fill={c('needle')} stroke={g('black', 0.45)} strokeWidth={0.9} /></Needle>
      <Face><circle r={42} fill={c('dial-ring')} /><circle r={38} fill={c('dial-hub')} /><Letter x={0} y={24} size={12} color={c('dial')} wt={600}>km/h</Letter></Face>
      <Figure x={-36} y={-26} w={72} h={36} size={44} base={0.93} anchor="middle" wd={84} wt={700} color={c('dial')} value={kmh} />
    </>
  );
};
/** a white column with an orange bar across it, its figure below */
const Column80 = ({ x, y, h, t, unit, from, to, step, value, read }: { x: number; y: number; h: number; t: string; unit: string; from: number; to: number; step: number; value: (f: Frame) => number; read: (f: Frame) => string }) => {
  const n = Math.round((to - from) / step);
  return (
    <>
      <Face>
        <Letter x={x + 5} y={y - 4} size={8.6} color={c('ink')} wt={500}>{t}</Letter>
        <rect x={x} y={y} width={9} height={h} fill={c('face')} />
        <path d={`M${x + 12},${y}V${y + h}` + Array.from({ length: n * 2 + 1 }, (_, i) => `M${x + 12},${(y + (i * h) / (2 * n)).toFixed(1)}h${i % 2 ? 2.5 : 4.5}`).join('')} stroke={c('ink', 0.9)} strokeWidth={0.8} fill="none" />
        {Array.from({ length: n + 1 }, (_, i) => <Letter key={i} x={x + 18.5} y={y + (i * h) / n + 2.4} size={6.4} anchor="start" color={c('ink')} wt={500}>{to - i * step}</Letter>)}
        <Letter x={x + 22} y={y + h + 10} size={7} anchor="start" color={c('ink')}>{unit}</Letter>
      </Face>
      <Moving x={x - 1.5} y={y - 1.2} w={12} h={h} at={(f) => `translateY(${Math.round((1 - Math.max(0, Math.min(1, (value(f) - from) / (to - from)))) * 200) / 2}%)`}>
        <rect x={x - 1.5} y={y - 1.2} width={12} height={2.4} fill={c('needle')} />
      </Moving>
      <Figure x={x - 6} y={y + h + 2} w={26} h={10} size={7.6} base={0.8} color={c('ink')} value={read} />
    </>
  );
};
const Lcd80 = () => {
  const bc = useAir(K8), a = (f: Frame) => Math.round(current(f, K8) * 60) * 20;
  return (
    <>
      <Column80 x={10} y={13} h={33} t="BC" unit="kPa" from={0} to={500} step={100} value={bc} read={(f) => String(Math.round(bc(f) / 5) * 5)} />
      <Column80 x={10} y={72} h={28} t="MR" unit="kPa" from={0} to={1000} step={200} value={() => MAIN} read={() => String(MAIN)} />
      <Column80 x={53} y={72} h={28} t="A" unit="A" from={-1500} to={1500} step={750} value={a} read={(f) => String(a(f))} />
      <WordLamp x={50} y={12} w={34} h={11} t="戸閉" size={7.6} on={always} tone="mode" ink={g('white')} off={c('mode-off')} offInk={c('ink', 0.35)} />
      <WordLamp x={50} y={25} w={34} h={11} t="回生" size={7.6} on={braking(K8)} tone="mode" ink={g('white')} off={c('mode-off')} offInk={c('ink', 0.35)} />
      <WordLamp x={50} y={38} w={34} h={11} t="空転" size={7.6} on={slipping} tone="brake" off={c('mode-off')} offInk={c('ink', 0.35)} />
      <Region x={90} y={8} w={108} h={80} of={[-103, -103, 206, 152]}><Speed80 /></Region>
      <Face>
        <Letter x={144} y={101} size={8.6} font="jp" wt={500} color={c('ink', 0.4)}>戸閉</Letter>
        {[0, 1, 2].map((i) => <rect key={i} x={186 + i * 13.5} y={98} width={11.5} height={11.5} rx={2} fill={c('mode')} stroke={g('white', 0.7)} strokeWidth={0.6} />)}
        <circle cx={191.8} cy={103.8} r={3} fill="none" stroke={g('white')} strokeWidth={1} /><path d="M205.2,100.5v6.6M201.9,103.8h6.6M203,101.5l4.5,4.6M207.5,101.5l-4.5,4.6" stroke={g('white')} strokeWidth={0.8} /><path d="M215.5,102.3h2l2.4,-1.8v6.6l-2.4,-1.8h-2ZM221.5,102q1.4,1.8 0,3.6" fill="none" stroke={g('white')} strokeWidth={0.9} />
      </Face>
      {(['ATS', '定速', 'EB'] as const).map((t, i) => <WordLamp key={t} x={201} y={12 + i * 15} w={27} h={12} t={t} size={7.6} on={t === 'EB' ? EB(K8) : t === 'ATS' ? always : never} tone={t === 'EB' ? 'stop' : 'mode'} ink={g('white')} off={c('mode-off')} offInk={c('ink', 0.35)} />)}
    </>
  );
};
/** Toshiba's display on the right: a dark blue table with pale keys */
const Table80 = ({ x, y, k }: { x: number; y: number; k: Notches }) => (
  <>
    <Face>
      <Screen x={x} y={y} w={128} h={110} />
      <rect x={x} y={y} width={128} height={17} fill={c('mon-bar')} />
      <Letter x={x + 5} y={y + 12} size={8.6} font="jp" wt={700} anchor="start" color={c('mon-ink')}>急行</Letter>
      <Letter x={x + 72} y={y + 12} size={7} font="jp" anchor="end" color={c('mon-ink', 0.8)}>キロ程</Letter>
      <Letter x={x + 124} y={y + 12} size={7} anchor="end" color={c('mon-ink')}>km</Letter>
      {(['走行時分', '勾配', '力行', '制動'] as const).map((t, i) => (
        <g key={t}><rect x={x + 4} y={y + 21 + i * 15.5} width={40} height={13.5} fill={c('mon-a')} stroke={c('mon-line')} strokeWidth={0.7} /><Letter x={x + 24} y={y + 30.8 + i * 15.5} size={7.6} font="jp" color={c('mon-ink')}>{t}</Letter><rect x={x + 44} y={y + 21 + i * 15.5} width={80} height={13.5} fill={c('mon-cell')} stroke={c('mon-line')} strokeWidth={0.7} /></g>
      ))}
      <Letter x={x + 106} y={y + 46.3} size={7.6} anchor="end" color={c('mon-ink')}>‰</Letter>
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={x + 4 + i * 15.5} y={y + 93} width={13.5} height={13} rx={1.5} fill={c(i === 3 ? 'mon-line' : 'mon-a')} stroke={c('mon-ink', 0.6)} strokeWidth={0.6} />)}
      <path d={`M${x + 7.5},${y + 101.5}l3.3,-4l3.3,4M${x + 26.2},${y + 96}v7M${x + 22.7},${y + 99.5}h7M${x + 38},${y + 98.3}h2l2.4,-2v6.6l-2.4,-2h-2Z`} fill="none" stroke={g('white')} strokeWidth={1} />
      <ThreeCars x={x + 98} y={y + 97} w={26} h={6.5} body={c('mon-a')} glass={c('mon-ink')} line={c('mon-ink', 0.7)} />
    </Face>
    <Figure x={x + 76} y={y + 3} w={34} h={12} size={11.5} base={0.82} color={c('mon-ink')} wt={650} value={km} />
    <Figure x={x + 48} y={y + 22.5} w={58} h={11} size={9.6} base={0.82} color={c('mon-ink')} value={clock} />
    <Figure x={x + 48} y={y + 38} w={46} h={11} size={9.6} base={0.82} color={c('mon-ink')} value={(f) => String(grade(f))} />
    <Bar x={x + 46} y={y + 54.5} w={76} h={9.5} value={(f) => f.d.effort} color={c('go')} steps={40} boot={false} />
    <Bar x={x + 46} y={y + 70} w={76} h={9.5} value={(f) => (notch(f, k) < 0 ? f.d.brake : 0)} color={c('brake')} steps={40} boot={false} />
  </>
);
function T80000Full() {
  return (
    <Desk edge={128}>
      <NotchWord x={70} y={30} w={108} h={31} k={K8} />
      <Face><Screen x={212} y={9} w={232} h={114} fill="url(#t8-lcd)" /><defs><Shade id="t8-lcd" stops={[[0, c('lcd-2')], [1, c('lcd')]]} /></defs></Face>
      <Region x={212} y={9} w={232} h={114} of={[0, 0, 232, 114]}><Lcd80 /></Region>
      <Face>
        {Array.from({ length: 25 }, (_, i) => <circle key={i} cx={454 + (i % 5) * 4} cy={16 + Math.floor(i / 5) * 4} r={1} fill={g('black', 0.8)} />)}
        <Emergency x={462} y={104} r={10} />
        <Watch x={462} y={66} r={11} tone="watch" />
      </Face>
      <Table80 x={484} y={11} k={K8} />
      <Reverser x={7} y={108} />
      <LeftLever x={42} y={44} k={K8} />
      <Face>
        {[[470, 'lamp'], [496, 'knob-g']].map(([x, t]) => <g key={x}><circle cx={+x} cy={150} r={9.5} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.8} /><circle cx={+x} cy={149} r={7} fill={c(String(t))} /></g>)}
        <rect x={536} y={138} width={66} height={24} rx={4} fill={g('black', 0.35)} stroke={g('white', 0.16)} strokeWidth={0.8} />
      </Face>
    </Desk>
  );
}

// --------------------------------------------------------------------------------------------- Tobu 90000

/** The 90000's black screen: a fine white rail, white figures and needle, the speed under the hub. */
const Speed90 = () => (
  <>
    <Face>
      <defs><Spot id="t9-bed" box={[0, 10, 96]} stops={[[0, c('dial-bed')], [1, c('dial-bed', 0)]]} /></defs>
      <circle r={96} fill="url(#t9-bed)" />
      <path d={arc(0, 0, 95, -125, 125)} fill="none" stroke={c('ink')} strokeWidth={2} />
      <path d={arc(0, 0, 99, angleOf(T90000, 0), angleOf(T90000, vmax('tobu90000')))} fill="none" stroke={c('go')} strokeWidth={3} />
      <Graduation scale={T90000} steps={[[2, 88, 94, 1], [10, 82, 94, 2.2]]} />
      <Numerals r={68} at={marks(T90000, 20)} size={16} wt={500} wd={94} />
      <Letter x={0} y={76} size={13} wt={500}>km/h</Letter>
    </Face>
    <Needle r={92} w={18} scale={T90000} value={(f) => f.hud.speedKmh}><path d="M-3.6,-26L-2.4,-84L0,-90L2.4,-84L3.6,-26Z" fill={c('ink')} /></Needle>
    <Figure x={-46} y={14} w={92} h={46} size={52} base={0.94} anchor="middle" wd={90} wt={650} color={c('ink')} value={kmh} />
  </>
);
const Lcd90 = () => {
  const bc = useAir(K9);
  return (
    <>
      <Region x={62} y={4} w={112} h={106} of={[-104, -104, 208, 197]}><Speed90 /></Region>
      <Face>
        <Letter x={14} y={13} size={8} color={c('ink')} wt={600}>BC</Letter><Letter x={44} y={13} size={8} color={c('ink')} wt={600}>MR</Letter>
        {[8, 38].map((x) => <g key={x}><rect x={x} y={18} width={10} height={76} fill={g('white', 0.1)} /><path d={`M${x + 13},18V94` + Array.from({ length: 11 }, (_, i) => `M${x + 13},${18 + i * 7.6}h${i % 5 ? 2.5 : 5}`).join('')} stroke={c('ink', 0.85)} strokeWidth={0.8} fill="none" /></g>)}
        <rect x={38} y={18 + 76 * (1 - MAIN / 1000)} width={10} height={76 * (MAIN / 1000)} fill={c('red')} />
        <Letter x={27} y={106} size={6.6} color={c('ink', 0.8)}>kPa</Letter>
      </Face>
      <Bar x={8} y={18} w={10} h={76} dir="up" value={(f) => bc(f) / 1000} color={c('ink')} steps={76} />
    </>
  );
};
/** the right screen: rows of blue and white cells, a red and a green field on top (black ground) */
const Table90 = ({ x, y, k }: { x: number; y: number; k: Notches }) => (
  <>
    <Face>
      <Screen x={x} y={y} w={150} h={110} />
      <rect x={x + 3} y={y + 3} width={26} height={13} fill={c('alarm')} /><Letter x={x + 16} y={y + 12.8} size={8.4} font="jp" wt={700} color={g('white')}>急行</Letter>
      <rect x={x + 118} y={y + 3} width={29} height={13} fill={c('go')} /><Letter x={x + 132.5} y={y + 12.8} size={8.4} font="jp" wt={700} color={g('black')}>戸閉</Letter>
      <Letter x={x + 113} y={y + 12.8} size={7} anchor="end" color={c('mon-ink')}>km</Letter>
      <path d={`M${x + 32},${y + 26}h112`} stroke={c('mon-ink')} strokeWidth={1.2} />{[0, 1, 2].map((i) => <g key={i}><circle cx={x + 46 + i * 38} cy={y + 26} r={4.4} fill={c('mon')} stroke={c('mon-ink')} strokeWidth={1} /><Letter x={x + 46 + i * 38} y={y + 28.7} size={7} color={c('mon-ink')} wt={700}>{i + 1}</Letter></g>)}
      {(['力行', '制動', 'ドア'] as const).map((t, r) => (
        <g key={t}><Letter x={x + 4} y={y + 43 + r * 14} size={7.6} font="jp" anchor="start" color={c('go')}>{t}</Letter>{[0, 1, 2].map((i) => <rect key={i} x={x + 28 + i * 38} y={y + 34.5 + r * 14} width={36} height={11.5} fill={c(r === 2 ? 'mon-door' : 'mon-cell')} />)}</g>
      ))}
      {[0, 1, 2].map((i) => <Letter key={i} x={x + 46 + i * 38} y={y + 71} size={7.6} font="jp" wt={700} color={g('black', 0.85)}>閉</Letter>)}
      <Letter x={x + 4} y={y + 87} size={7.6} font="jp" anchor="start" color={c('mon-ink')}>勾配</Letter><Letter x={x + 72} y={y + 87} size={7.4} anchor="end" color={c('mon-ink')}>‰</Letter>
      {[['mon-ink', 0], ['alarm', 1], ['mon-a', 2], ['go', 3], ['mark-y', 4]].map(([t, i]) => <rect key={i} x={x + 4 + +i * 29} y={y + 94} width={26} height={12} rx={1.5} fill={c(String(t), 0.8)} />)}
    </Face>
    {[0, 1].map((i) => <Glow key={i} x={x + 28 + i * 38} y={y + 34.5} w={36} h={11.5} level={(f) => f.d.effort}><rect x={x + 28 + i * 38} y={y + 34.5} width={36} height={11.5} fill={c('mon-a')} /></Glow>)}
    {[0, 1, 2].map((i) => <Glow key={i} x={x + 28 + i * 38} y={y + 48.5} w={36} h={11.5} level={(f) => (notch(f, k) < 0 ? 0.3 + 0.7 * f.d.brake : 0)}><rect x={x + 28 + i * 38} y={y + 48.5} width={36} height={11.5} fill={c('brake')} /></Glow>)}
    <Figure x={x + 34} y={y + 4} w={34} h={11} size={9.6} base={0.82} color={c('mon-ink')} value={clock} />
    <Figure x={x + 68} y={y + 4} w={32} h={11} size={9.6} base={0.82} color={c('mon-ink')} value={km} />
    <Figure x={x + 28} y={y + 79} w={34} h={11} size={9.6} base={0.78} color={c('mon-ink')} value={(f) => String(grade(f))} />
  </>
);
function T90000Full() {
  return (
    <Desk edge={128}>
      <Face><Screen x={12} y={10} w={178} h={112} /></Face>
      <Region x={12} y={10} w={178} h={112} of={[0, 0, 178, 112]}><Lcd90 /></Region>
      <NotchWord x={137} y={137} w={74} h={27} k={K9} />
      <Face>
        {/* the speed the train is held to */}
        <rect x={205} y={24} width={46} height={25} rx={3} fill={g('black', 0.85)} stroke={g('white', 0.14)} strokeWidth={0.8} />
        <Letter x={228} y={42.5} size={17} color={c('mark-b8')} wd={90} wt={600} gap={0.08}>{vmax('tobu90000')}</Letter>
        <Letter x={228} y={60} size={7.4} font="jp" color={c('ink', 0.75)}>制限</Letter>
        {[['go', 24], ['lamp', 52], ['lamp', 80]].map(([t, x], i) => <g key={i}><circle cx={+x} cy={150} r={10} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.8} /><circle cx={+x} cy={149} r={7.5} fill={c(String(t), i ? 1 : 0.75)} /></g>)}
        <rect x={104} y={136} width={28} height={28} rx={3} fill={c('steel')} stroke={g('black', 0.5)} strokeWidth={0.8} /><circle cx={118} cy={151} r={8.5} fill={c('lamp')} stroke={c('alarm')} strokeWidth={1.4} /><path d="M118,147.5v7" stroke={g('black')} strokeWidth={2.6} strokeLinecap="round" />
        <Watch x={572} y={96} r={17} tone="knob-g" />
        <Emergency x={572} y={36} r={13} />
      </Face>
      <Table90 x={390} y={11} k={K9} />
      <Reverser x={214} y={106} />
      <TLever x={252} y={2} k={K9} tones="fade" names={tobu} plate="steel" />
      <Face>
        {[['lamp', 416], ['lamp', 444], ['grip', 478], ['knob-g', 506]].map(([t, x]) => <g key={x}><circle cx={+x} cy={150} r={10} fill={c('steel-2')} stroke={g('black', 0.6)} strokeWidth={0.8} /><circle cx={+x} cy={149} r={7.5} fill={c(String(t))} /></g>)}
        <Letter x={430} y={138} size={6.6} font="jp" wt={700} color={c('ink', 0.85)}>ATO出発</Letter><Letter x={492} y={138} size={6.6} font="jp" wt={700} color={c('ink', 0.85)}>ドア閉</Letter>
      </Face>
    </Desk>
  );
}

const OF = [-103, -103, 206, 188] as const;
export const Keikyu = ({ touch }: ClusterProps) => (touch ? <CabCompact k={KQ} of={OF} digits={digits()}><Round id="kq-c" scale={KQ1000} needle={pale} /></CabCompact> : <KeikyuFull />);
export const T30000 = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K3} of={OF} digits={digits()}><Round id="t3-c" scale={TOBU} needle={dark} /></CabCompact> : <T30000Full />);
export const T50000 = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K5} of={OF} digits={digits()}><Round id="t5-c" scale={TOBU} needle={dark} /></CabCompact> : <T50000Full />);
export const T80000Cab = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K8} panel={c('lcd')} of={[-104, -110, 208, 190]} digits={digits(c('ink'), c('ink', 0.1))}><Speed80 /></CabCompact> : <T80000Full />);
export const T90000Cab = ({ touch }: ClusterProps) => (touch ? <CabCompact k={K9} panel={c('mon')} of={[-108, -106, 216, 198]} digits={digits(c('ink'), c('ink', 0.1))}><Speed90 /></CabCompact> : <T90000Full />);
