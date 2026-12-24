import { c, Bar, Board, Face, Figure, Glow, Graduation, Letter, Moving, Needle, Numerals, Region, type Frame } from '../kit';
import { angleOf, arc, band, marks } from '../scale';
import { T14 } from '../dials';
import type { ClusterProps } from '../parts';
import { box, g, Pedal, Shade, Spot } from '../cars/console';
import { BearingRing, Breech, Compact, Datum, elevation, forward, Handle, heading, kmh, laid, loaded, Plan, range, rounds, Screws, signed, traverse, Word } from './station';

/**
 * The T-14: a crew in a capsule in the hull, everything on displays. The driver has a small wheel with the gear buttons
 * and a display on it, the round of 32 lies ready in the turret's autoloader. After the reports of the crew capsule;
 * the displays' pages are our own (docs/METERS.md).
 */
const ID = 't14', RACK = 32;

export const Defs = () => (
  <defs>
    <Shade id="t14-wall" stops={[[0, c('panel-2')], [0.12, c('panel')], [1, c('panel-3')]]} />
    <Shade id="t14-frame" stops={[[0, c('case-2')], [0.08, c('case')], [1, c('case')]]} />
    <Shade id="t14-lcd" stops={[[0, c('screen-2')], [0.6, c('screen')], [1, c('screen')]]} />
    <Shade id="t14-glare" box={[0, 0, 160, 120]} stops={[[0, g('white', 0.09)], [0.42, g('white', 0.02)], [0.43, g('white', 0)], [1, g('white', 0)]]} />
  </defs>
);
/** a display with a row of keys over and under it */
const Display = ({ x, y, w, h, keys }: { x: number; y: number; w: number; h: number; keys: number }) => {
  const step = (w - 12) / keys;
  return (
    <g>
      <rect x={x + 1} y={y + 2.5} width={w} height={h} rx={6} fill={g('black', 0.5)} />
      <rect x={x} y={y} width={w} height={h} rx={6} fill="url(#t14-frame)" stroke={g('black')} strokeWidth={1} />
      <path d={`M${x + 6},${y + 1.3}h${w - 12}`} stroke={g('white', 0.3)} strokeWidth={0.9} />
      <rect x={x + 6} y={y + 12} width={w - 12} height={h - 24} rx={2} fill="url(#t14-lcd)" stroke={g('black')} strokeWidth={1.4} />
      {Array.from({ length: keys }, (_, i) => [y + 3.6, y + h - 9.6].map((ky) => <rect key={`${i}${ky}`} x={x + 6 + step * i + step * 0.14} y={ky} width={step * 0.72} height={6} rx={1.5} fill={c('key')} stroke={g('black')} strokeWidth={0.6} />))}
    </g>
  );
};
const word: Record<string, string> = { D: 'П', N: 'Н', R: 'З' };
const gear = (f: Frame) => (forward(f) === 'D' ? `П${Math.max(1, f.hud.gear)}` : word[forward(f)]);

/** the half dial of the speed on the driver's display */
const Speed = () => (
  <>
    <Face>
      <path d={arc(0, 0, 92, -105, 105)} fill="none" stroke={c('ink', 0.35)} strokeWidth={1.5} />
      <path d={arc(0, 0, 92, angleOf(T14, 80), 105)} fill="none" stroke={c('stop')} strokeWidth={6} />
      <Graduation scale={T14} steps={[[5, 84, 92, 1.6], [10, 78, 92, 3]]} />
      <Numerals r={64} at={marks(T14, 10)} text={(v) => (v % 20 ? '' : String(v))} size={18} wt={600} wd={90} />
      <Letter x={0} y={31} size={14} font="jp" color={c('ink', 0.8)}>км/ч</Letter>
    </Face>
    <Needle r={94} w={24} scale={T14} value={(f) => f.hud.speedKmh}><path d="M-5,-50L-2.5,-86L0,-92L2.5,-86L5,-50Z" fill={c('needle')} /></Needle>
    <Figure x={-50} y={-30} w={100} h={48} size={54} base={0.93} anchor="middle" wd={90} wt={650} color={c('live')} value={kmh} />
  </>
);
/** the autoloader round the turret: a cell for each of its 32 places, lit while a round lies in it */
const Carousel = ({ x, y, r0, r1 }: { x: number; y: number; r0: number; r1: number }) => {
  const cell = (i: number) => band(x, y, r0, r1, (i * 360) / RACK + 1.4, ((i + 1) * 360) / RACK - 1.4);
  const every = 4;
  return (
    <>
      <Face>{Array.from({ length: RACK }, (_, i) => <path key={i} d={cell(i)} fill={g('white', 0.09)} stroke={c('ink', 0.3)} strokeWidth={0.5} />)}</Face>
      {/* (drawn in fours: one layer each, the last one cell by cell) */}
      {Array.from({ length: RACK / every }, (_, k) => (
        <Glow key={k} x={x - r1} y={y - r1} w={2 * r1} h={2 * r1} level={(f) => (Number(rounds(f)) >= (k + 1) * every ? 1 : 0)}>
          {Array.from({ length: every }, (_, i) => <path key={i} d={cell(k * every + i)} fill={c('round')} />)}
        </Glow>
      ))}
      {Array.from({ length: RACK }, (_, i) => (i % every === every - 1 ? null : (
        <Glow key={`s${i}`} x={x - r1} y={y - r1} w={2 * r1} h={2 * r1} level={(f) => { const n = Number(rounds(f)); return n > i && n < (Math.floor(i / every) + 1) * every ? 1 : 0; }}><path d={cell(i)} fill={c('round')} /></Glow>
      )))}
    </>
  );
};

/** the driver's small wheel round (x, y), the gear on its display: 128 × 84 with the room it turns in */
export const Wheel = ({ x, y }: { x: number; y: number }) => (
  <>
    <Moving x={x - 64} y={y - 44} w={128} h={84} view="-64 -44 128 84" style={{ transformOrigin: '50% 52.4%' }} at={(f) => `rotate(${Math.round(f.d.steer * 36 * 2) / 2}deg)`}>
      {([[11, g('black', 0.8)], [8.8, c('grip-2')]] as const).map(([sw, color]) => <path key={sw} d="M-34,-24Q-50,-20 -51,-2Q-51,16 -36,22M34,-24Q50,-20 51,-2Q51,16 36,22" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" />)}
      <path d="M-37,-24Q-52,-18 -53,-2M37,-24Q46,-21 49,-10" fill="none" stroke={g('white', 0.28)} strokeWidth={1.5} strokeLinecap="round" />
      <path d="M-36,-22H36L30,22H-30Z" fill="url(#t14-frame)" stroke={g('black')} strokeWidth={1} /><path d="M-34,-20.5H34" stroke={g('white', 0.3)} strokeWidth={0.9} />
      <rect x={-19} y={-15} width={38} height={24} rx={2} fill={c('screen')} stroke={g('black')} strokeWidth={1} />
      {[-26, 26].map((a) => [-9, 3].map((b) => <circle key={`${a}${b}`} cx={a} cy={b} r={3.6} fill={c(b < 0 ? 'go' : 'key')} stroke={g('black')} strokeWidth={0.6} />))}
      {[-10, 0, 10].map((a) => <rect key={a} x={a - 3.5} y={12.5} width={7} height={5} rx={1.2} fill={c('key')} stroke={g('black')} strokeWidth={0.6} />)}
    </Moving>
    <Region x={x - 64} y={y - 44} w={128} h={84} of={[-64, -44, 128, 84]}><Figure x={-19} y={-15} w={38} h={24} size={20} base={0.8} anchor="middle" font="jp" color={c('live-2')} wt={700} value={gear} /></Region>
  </>
);

function Full() {
  return (
    <Board w={500} h={210}>
      <Face>
        <Defs /><defs><Spot id="t14-ball" at={[0.38, 0.3, 0.8]} stops={[[0, g('white', 0.7)], [0.3, c('grip-2')], [1, g('black')]]} /></defs>
        <path d={box(0.5, 0.5, 499, 209, [12, 12, 6, 6])} fill="url(#t14-wall)" stroke={g('black', 0.7)} strokeWidth={1} />
        <path d="M12,1.6H488" stroke={g('white', 0.4)} strokeWidth={1.2} />
        <path d="M0.5,138H499.5" stroke={g('black', 0.35)} strokeWidth={1.4} /><path d="M0.5,139.4H499.5" stroke={g('white', 0.14)} strokeWidth={0.8} />
        <Display x={8} y={7} w={164} h={126} keys={6} /><Display x={178} y={7} w={148} h={126} keys={6} /><Display x={332} y={7} w={160} h={126} keys={6} />
        {/* the driver's page: engine, course, gear */}
        <path d="M118,21V119M118,57H164M118,88H164" stroke={c('ink', 0.22)} strokeWidth={0.8} />
        <Letter x={122} y={30} size={7.4} font="jp" anchor="start" color={c('ink', 0.75)}>Передача</Letter>
        <Letter x={122} y={66} size={7.4} font="jp" anchor="start" color={c('ink', 0.75)}>Курс</Letter>
        <Letter x={122} y={97} size={7.4} font="jp" anchor="start" color={c('ink', 0.75)}>Двигат.</Letter>
        <Letter x={18} y={106} size={7} font="jp" anchor="start" color={c('ink', 0.75)}>об/мин</Letter>
        <rect x={18} y={109} width={94} height={7} fill={g('white', 0.12)} /><rect x={18 + 94 * 0.91} y={109} width={94 * 0.09} height={7} fill={c('stop')} />
        {/* the turret's page */}
        <Letter x={188} y={29} size={7.4} font="jp" anchor="start" color={c('ink', 0.75)}>Башня</Letter>
        <Letter x={188} y={115} size={7.4} font="jp" anchor="start" color={c('ink', 0.75)}>АЗ</Letter>
        {/* the gun's page */}
        <path d="M338,52H486M412,52V80M338,80H486" stroke={c('ink', 0.22)} strokeWidth={0.8} />
      </Face>
      <Region x={15} y={21} w={100} h={76} of={[-104, -102, 208, 158]}><Speed /></Region>
      <Bar x={18} y={109} w={94} h={7} value={(f) => f.hud.rpm / 2200} color={c('live')} steps={94} />
      <Figure x={60} y={98} w={52} h={10} size={9.6} base={0.84} value={(f) => String(Math.round(f.hud.rpm / 20) * 20)} />
      <Figure x={119} y={31} w={44} h={24} size={24} base={0.9} font="jp" color={c('live-2')} wt={700} value={gear} />
      <Figure x={119} y={68} w={44} h={17} size={16} base={0.86} value={(f) => `${heading(f)}°`} />
      <Figure x={119} y={99} w={44} h={15} size={13} base={0.86} color={c('go')} value={(f) => `${Math.round((f.d.throttle || 0) * 100)}%`} />
      <Carousel x={252} y={69} r0={41} r1={47.5} />
      <BearingRing x={252} y={69} r={38} labels={['', '', '', '']} />
      <Plan id={ID} x={252} y={69} s={5} />
      <Figure x={282} y={21} w={36} h={12} size={10.5} base={0.8} color={c('live')} font="jp" value={(f) => `${Math.round(traverse(f)) ? (traverse(f) < 0 ? 'Л ' : 'П ') : ''}${Math.abs(Math.round(traverse(f)))}`} />
      <Figure x={288} y={106} w={30} h={13} size={13} base={0.84} color={c('round')} value={rounds} />
      <Datum x={343} y={22} w={138} t="Дальность" unit="м" value={range} size={29} name={7.8} base={48} color={c('live')} />
      <Datum x={343} y={55} w={63} t="Угол" value={(f) => `${signed(elevation(f), 1)}°`} size={15} base={76} />
      <Datum x={417} y={55} w={64} t="Снаряд" value={() => 'БПС'} size={13} base={76} />
      <Breech x={343} y={84} w={138} />
      <Word x={343} y={106} w={66} h={13} t="ЗАРЯЖЕНО" on={loaded} size={8.4} font="jp" />
      <Word x={413} y={106} w={68} h={13} t="ГОТОВ" on={laid} size={8.4} font="jp" />

      {/* the wheel: its display shows the gear */}
      <Face><path d="M108,210L112,186H140L144,210Z" fill="url(#t14-frame)" stroke={g('black')} strokeWidth={0.8} /></Face>
      <Wheel x={126} y={174} />
      <Pedal s={{ x: 20, y: 156, w: 27, h: 26, travel: 11 }} amount={(f) => Math.max(f.d.brake, f.d.handbrake ? 1 : 0)} tone="stop" />
      <Pedal s={{ x: 204, y: 148, w: 17, h: 42, travel: 11 }} amount={(f) => f.d.throttle} tone="go" />
      <Face>
        {/* the operator's desk: round keys in rows, a ball, the stick */}
        <rect x={240} y={147} width={168} height={56} rx={4} fill="url(#t14-frame)" stroke={g('black')} strokeWidth={0.9} />
        {[0, 1, 2].map((r) => Array.from({ length: 7 }, (_, i) => <g key={`${r}${i}`}><circle cx={253 + i * 14.5} cy={158 + r * 17} r={5} fill={c(r === 0 && i > 4 ? 'stop' : r === 2 && i < 2 ? 'go' : 'key')} stroke={g('black')} strokeWidth={0.7} /><path d={`M${250 + i * 14.5},${156 + r * 17}a4.5,4.5 0 0 1 6,0`} stroke={g('white', 0.35)} strokeWidth={0.8} fill="none" /></g>))}
        <circle cx={378} cy={175} r={19} fill={g('black', 0.7)} stroke={g('white', 0.14)} strokeWidth={0.8} /><circle cx={378} cy={175} r={15} fill="url(#t14-ball)" />
        <path d="M426,205L431,188H471L476,205Z" fill="url(#t14-frame)" stroke={g('black')} strokeWidth={0.9} />
        <Screws at={[[245, 199], [403, 199], [403, 151], [434, 200], [468, 200]]} r={1.5} />
      </Face>
      <Handle id={ID} x={451} y={191} w={44} h={52}>
        <path d="M-6,0L-5,-15H6L7,0Z" fill={c('grip-2')} stroke={g('black')} strokeWidth={0.7} />
        <path d="M-8,-12Q-12,-22 -8,-34Q-9,-47 0,-49Q10,-49 11,-38L8,-12Z" fill={c('grip')} stroke={g('black')} strokeWidth={0.9} />
        <path d="M-5,-18Q-8,-30 -4,-42" fill="none" stroke={g('white', 0.3)} strokeWidth={1.5} strokeLinecap="round" />
        <circle cx={2} cy={-41} r={3.2} fill={c('stop')} stroke={g('black', 0.7)} strokeWidth={0.6} /><rect x={-9.5} y={-30} width={4} height={9} rx={1.5} fill={c('key')} stroke={g('black')} strokeWidth={0.5} />
      </Handle>
    </Board>
  );
}

export const T14Capsule = ({ touch }: ClusterProps) =>
  touch ? (
    <Compact
      id={ID} s={5.2} jp unit="км/ч" words={{ m: 'м', left: 'БК' }} gear={gear}
      frame={<><Defs /><path d={box(0.5, 0.5, 227, 117, 8)} fill="url(#t14-frame)" stroke={c('panel-2')} strokeWidth={1.6} /><Screws at={[[4.5, 4.5], [223.5, 4.5], [4.5, 113.5], [223.5, 113.5]]} /></>}
    />
  ) : <Full />;
