import { c, Bar, Board, Face, Figure, Letter, Moving, type Frame } from '../kit';
import type { ClusterProps } from '../parts';
import { box, g, Shade, Spot } from '../cars/console';
import { BearingRing, Breech, Chips, Compact, Datum, elevation, forward, Handle, heading, Keys, kmh, laid, loaded, Plan, range, rounds, rpm, Screws, signed, TBar, traverse, Word } from './station';

/**
 * The 10式. Everything is painted ivory and works through screens: the driver's monitor with five black keys down each
 * side, a T-bar like a motorcycle's under it (accelerator and brake are on the bar), the range selector on its box to
 * the left; the commander's large display with its rows of coloured keys. What the screens show is our own.
 * (docs/METERS.md)
 */
const ID = 'type10';
/** where the range selector points: forward, neutral, back */
const RANGE: Record<string, number> = { D: -52, N: 0, R: 52 };

const housing = (x: number, y: number, w: number, h: number, r = 4) => (
  <g>
    <rect x={x + 1.5} y={y + 2.5} width={w} height={h} rx={r} fill={g('black', 0.4)} />
    <rect x={x} y={y} width={w} height={h} rx={r} fill="url(#t10-housing)" stroke={g('black', 0.45)} strokeWidth={0.8} />
    <path d={`M${x + r},${y + 1.2}h${w - 2 * r}`} stroke={g('white', 0.8)} strokeWidth={1} />
  </g>
);
export const Defs = () => (
  <defs>
    <Shade id="t10-wall" stops={[[0, c('panel-2')], [0.12, c('panel')], [1, c('panel-3')]]} />
    <Shade id="t10-housing" stops={[[0, c('housing')], [1, c('housing-2')]]} />
    <Shade id="t10-screen" stops={[[0, c('screen-2')], [0.5, c('screen')], [1, c('screen')]]} />
    <Spot id="t10-knob" at={[0.4, 0.3, 0.8]} stops={[[0, c('grip-2')], [1, c('grip')]]} />
  </defs>
);
/** the engine: 0–2500 rpm, governed at 2300 */
const Revs = ({ x, y, w }: { x: number; y: number; w: number }) => (
  <>
    <Face>
      <rect x={x} y={y} width={w} height={7} fill={g('white', 0.12)} />
      <rect x={x + w * 0.92} y={y} width={w * 0.08} height={7} fill={c('stop', 0.8)} />
      {[0, 5, 10, 15, 20, 25].map((v) => <g key={v}><path d={`M${x + (w * v) / 25},${y + 7}v2.6`} stroke={c('ink')} strokeWidth={0.8} /><Letter x={x + (w * v) / 25} y={y + 16} size={6.8} color={c('ink', 0.85)}>{v}</Letter></g>)}
    </Face>
    <Bar x={x} y={y} w={w} h={7} value={(f) => f.hud.rpm / 2500} color={c('live')} steps={100} />
  </>
);

/** the T-bar: a half-round head with three knobs, the grips on both sides, accelerator and brake on the right one */
export const Handlebar = ({ x, y }: { x: number; y: number }) => (
  <TBar
    x={x} y={y} w={218} grip={58} lever
    over={
      <Face>
        <path d="M-34,-13H34Q38,-13 38,-9V4Q38,30 0,32Q-38,30 -38,4V-9Q-38,-13 -34,-13Z" fill="url(#t10-housing)" stroke={g('black', 0.5)} strokeWidth={0.9} />
        {[[-20, 12], [0, 18], [20, 12]].map(([a, b]) => <g key={a}><circle cx={a} cy={b} r={5.4} fill={c('grip')} stroke={g('black', 0.8)} strokeWidth={0.6} /><path d={`M${a},${b - 4}v5`} stroke={g('white', 0.7)} strokeWidth={1.2} /></g>)}
        <Screws at={[[-31, -8], [31, -8], [-12, -8], [12, -8]]} />
      </Face>
    }
  />
);

function Full() {
  return (
    <Board w={500} h={210}>
      <Face>
        <Defs />
        <path d={box(0.5, 0.5, 499, 209, [12, 12, 6, 6])} fill="url(#t10-wall)" stroke={g('black', 0.6)} strokeWidth={1} />
        <path d="M12,1.6H488" stroke={g('white', 0.7)} strokeWidth={1.2} />
        <path d="M0.5,128H254V209.5" fill="none" stroke={g('black', 0.16)} strokeWidth={1.4} />
        <Chips at={[[7, 133, 3.2], [34, 203, 2.8], [250, 141, 2.4], [66, 104, 1.8], [226, 203, 3], [5, 58, 2], [255, 206, 2.6]]} />
        {/* the range selector's box */}
        {housing(10, 12, 52, 84)}
        <Screws at={[[15, 17], [57, 17], [15, 91], [57, 91]]} />
        {([['前', -52], ['N', 0], ['後', 52]] as const).map(([t, a]) => <Letter key={t} x={36 + 23 * Math.sin((a * Math.PI) / 180)} y={56 - 23 * Math.cos((a * Math.PI) / 180) + 3} size={9} font={t === 'N' ? 'display' : 'jp'} wt={700} color={g('black', 0.8)}>{t}</Letter>)}
        <circle cx={36} cy={57} r={15} fill={g('black', 0.35)} /><circle cx={36} cy={56} r={14} fill={c('grip-2')} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <Letter x={36} y={88} size={6.6} font="jp" wt={500} color={g('black', 0.7)}>変速</Letter>
        {/* the driver's monitor */}
        {housing(70, 7, 178, 116, 5)}
        <Screws at={[[75, 12], [159, 12], [243, 12], [75, 118], [243, 118]]} />
        {[0, 1, 2, 3, 4].map((i) => [82, 223].map((x) => <g key={`${i}${x}`}><rect x={x} y={23 + i * 17} width={13} height={11} rx={2} fill={g('black')} /><rect x={x + 1.2} y={24.2 + i * 17} width={10.6} height={8.6} rx={1.4} fill={c('grip-2')} /></g>))}
        <rect x={100} y={16} width={118} height={98} rx={2.5} fill={g('black')} /><rect x={103} y={19} width={112} height={92} rx={1.5} fill="url(#t10-screen)" />
        <Letter x={211} y={71} size={10} anchor="end" color={c('ink', 0.85)}>km/h</Letter>
        <Letter x={107} y={83} size={7.6} font="jp" anchor="start" color={c('ink', 0.75)}>機関</Letter><Letter x={211} y={83} size={7.4} anchor="end" color={c('ink', 0.75)}>rpm</Letter>
        <path d="M103,33H215M103,75H215" stroke={c('ink', 0.22)} strokeWidth={0.7} />
        <Letter x={107} y={29} size={8} font="jp" anchor="start" color={c('ink', 0.75)}>方位</Letter>
      </Face>
      <Figure x={126} y={20} w={28} h={12} size={10} base={0.76} anchor="start" color={c('ink')} value={(f) => `${heading(f)}°`} />
      <Word x={170} y={21} w={20} h={10} t="前進" on={(f) => forward(f) === 'D'} size={7.6} font="jp" off="transparent" offInk={c('ink', 0.28)} />
      <Word x={192} y={21} w={20} h={10} t="後進" on={(f) => forward(f) === 'R'} tone="warn" size={7.6} font="jp" off="transparent" offInk={c('ink', 0.28)} />
      <Figure x={104} y={34} w={84} h={40} size={50} base={0.93} wd={94} wt={650} color={c('live')} value={kmh} />
      <Figure x={140} y={75.5} w={52} h={10} size={9.4} base={0.8} color={c('ink')} value={rpm} />
      <Revs x={108} y={89} w={102} />
      {/* the selector's knob */}
      <Moving x={18} y={38} w={36} h={36} view="-18 -18 36 36" at={(f) => `rotate(${RANGE[forward(f)]}deg)`}>
        <rect x={-5} y={-14.5} width={10} height={29} rx={4} fill="url(#t10-knob)" stroke={g('black', 0.8)} strokeWidth={0.8} /><path d="M0,-13V-5" stroke={g('white')} strokeWidth={1.8} />
      </Moving>
      <Handlebar x={150} y={169} />
      <Face>
        <rect x={10} y={102} width={52} height={20} rx={3} fill={g('black', 0.7)} />
        {(['加速', '制動'] as const).map((t, i) => <Letter key={t} x={14} y={110.2 + i * 8.4} size={6.6} font="jp" anchor="start" color={c('ink', 0.85)}>{t}</Letter>)}
        <rect x={30} y={105.4} width={28} height={5} fill={g('white', 0.14)} /><rect x={30} y={113.8} width={28} height={5} fill={g('white', 0.14)} />
      </Face>
      <Bar x={30} y={105.4} w={28} h={5} value={(f) => f.d.throttle} color={c('go')} steps={28} boot={false} />
      <Bar x={30} y={113.8} w={28} h={5} value={(f) => Math.max(f.d.brake, f.d.handbrake ? 1 : 0)} color={c('stop')} steps={28} boot={false} />
      <Commander />
    </Board>
  );
}

/** the commander's display and its keys */
function Commander() {
  return (
    <>
      <Face>
        {housing(262, 7, 230, 196, 5)}
        <Screws at={[[267, 12], [350, 12], [447, 12], [487, 12], [267, 198], [447, 198], [487, 198], [267, 105]]} />
        <path d="M449,9V201" stroke={g('black', 0.22)} strokeWidth={0.9} />
        <rect x={272} y={17} width={172} height={138} rx={2.5} fill={g('black')} /><rect x={275} y={20} width={166} height={132} rx={1.5} fill="url(#t10-screen)" />
        <Keys x={274} y={161} w={18.4} h={12} tones={['key', 'key-o', 'key', 'key-o', 'key-o', 'key', 'key-b', 'key-y']} />
        <Keys x={274} y={178} w={18.4} h={12} tones={['key', 'key', 'key', 'key', 'key', 'key', 'key', 'key-y']} />
        {[['key', 'key-g'], ['key-r', 'key-g'], ['key-o', 'key-g'], ['key', 'key'], ['key-o', 'key-r'], ['key-r', 'key-r'], ['key-o', 'key'], ['key', 'key-b']].map((t, i) => <Keys key={i} x={455} y={19 + i * 12.6} w={14} h={9.4} tones={t} />)}
        <circle cx={457} cy={134} r={6} fill={c('grip')} stroke={g('black', 0.8)} strokeWidth={0.6} /><path d="M457,129.5v4" stroke={g('white', 0.8)} strokeWidth={1.3} />
        <Letter x={280} y={30.5} size={8} font="jp" anchor="start" color={c('ink', 0.75)}>砲塔</Letter>
        <path d="M385,24V122M385,55H441M385,86H441M275,123.5H441" stroke={c('ink', 0.2)} strokeWidth={0.7} />
      </Face>
      <BearingRing x={330} y={74} r={40} size={7} inset={6.5} labels={['0', '90', '180', '90']} />
      <Plan id={ID} x={330} y={74} s={5.6} />
      <Figure x={352} y={22} w={28} h={11} size={9.4} base={0.8} color={c('live')} value={(f) => `${traverse(f) < 0 ? '左' : '右'}${Math.abs(Math.round(traverse(f)))}`} font="jp" />
      <Datum x={389} y={25} w={49} t="距離" unit="m" value={range} size={17} base={50} />
      <Datum x={389} y={58} w={49} t="仰角" value={(f) => `${signed(elevation(f), 1)}°`} size={15} base={81} />
      <Datum x={389} y={89} w={49} t="残弾" value={rounds} size={22} base={117} />
      <Breech x={281} y={128} w={92} />
      <Word x={385} y={129} w={26} h={16} t="装填" on={loaded} size={9.4} font="jp" />
      <Word x={413} y={129} w={25} h={16} t="照準" on={laid} size={9.4} font="jp" />
      {/* the stick beside it: it leans as the turret turns */}
      <Face><path d="M456,201L460,187H484L488,201Z" fill={c('grip')} stroke={g('black', 0.7)} strokeWidth={0.8} /><path d="M462,189.5H482" stroke={g('white', 0.25)} strokeWidth={1} /></Face>
      <Handle id={ID} x={472} y={190} w={34} h={50}>
        <path d="M-4,0L-3,-16H4L5,0Z" fill={c('grip-2')} stroke={g('black', 0.8)} strokeWidth={0.7} />
        <path d="M-5,-14Q-8,-30 -5,-42Q-3,-47 3,-46Q8,-45 7,-37L6,-14Z" fill={c('grip')} stroke={g('black')} strokeWidth={0.8} />
        <path d="M-4,-20Q-6,-32 -3,-41" fill="none" stroke={g('white', 0.3)} strokeWidth={1.4} strokeLinecap="round" />
        <circle cx={1} cy={-41} r={2.5} fill={c('stop')} stroke={g('black', 0.6)} strokeWidth={0.5} />
      </Handle>
    </>
  );
}

export const Type10 = ({ touch }: ClusterProps) => {
  if (!touch) return <Full />;
  const word: Record<string, string> = { D: '前進', N: 'N', R: '後進' };
  return (
    <Compact
      id={ID} s={5.7} jp words={{ m: 'm', left: '残' }} gear={(f: Frame) => word[forward(f)]}
      frame={<><Defs /><path d={box(0.5, 0.5, 227, 117, 8)} fill="url(#t10-housing)" stroke={g('black', 0.6)} strokeWidth={1.2} /><Screws at={[[4.5, 4.5], [223.5, 4.5], [4.5, 113.5], [223.5, 113.5], [113, 4.5], [113, 113.5]]} /></>}
    />
  );
};
