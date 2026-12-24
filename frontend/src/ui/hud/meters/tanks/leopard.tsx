import { c, Band, Bar, Board, Face, Figure, Glow, Graduation, Letter, Moving, Needle, Numerals, Region, Segments, type Frame } from '../kit';
import { angleOf, marks, polar, type Scale } from '../scale';
import { LEO2 } from '../dials';
import type { ClusterProps } from '../parts';
import { box, g, Pedal, Shade, Spot } from '../cars/console';
import { Breech, Chips, elevation, forward, GunSide, kmh, laid, loaded, range, rounds, Screws, signed, traverse, useSlew, Word } from './station';

/**
 * The Leopard 2A5, from a photograph of its driver's place: cream paint, a dark trapezoid of a steering yoke on its
 * column, black round instruments with an orange hand, a grey switch panel with red lettering, and the black box with
 * twelve strokes that tells the driver where the turret points, like the hours of a clock. (docs/METERS.md)
 */
const ID = 'leopard2a5';
/** what the turret's bustle holds ready for the loader; the other rounds lie in the hull */
const READY = 15, HULL = 27;

export const Defs = () => (
  <defs>
    <Shade id="leo-wall" stops={[[0, c('panel-2')], [0.12, c('panel')], [1, c('panel-3')]]} />
    <Shade id="leo-grey" stops={[[0, c('grey')], [1, c('grey-2')]]} />
    <Shade id="leo-black" stops={[[0, c('case-2')], [0.1, c('case')], [1, c('case')]]} />
    <Shade id="leo-col" flat stops={[[0, c('panel-3')], [0.3, c('panel-2')], [1, c('panel-3')]]} />
    <Spot id="leo-face" at={[0.45, 0.3, 0.8]} stops={[[0, c('dial-2')], [1, c('dial')]]} />
  </defs>
);

/** a black instrument in its chrome-less ring, drawn to 100 */
const Round = ({ scale, step, fine, size, unit, zone, green, value, sub }: { scale: Scale; step: number; fine: number; size: number; unit: string; zone?: number; green?: [number, number]; value: (f: Frame) => number; sub?: string }) => (
  <>
    <Face>
      <circle r={108} fill={c('case')} stroke={g('white', 0.25)} strokeWidth={2} />
      <circle r={100} fill="url(#leo-face)" />
      {green && <Band cx={0} cy={0} r0={86} r1={95} a0={angleOf(scale, green[0])} a1={angleOf(scale, green[1])} color={c('go', 0.9)} />}
      {zone !== undefined && <Band cx={0} cy={0} r0={86} r1={95} a0={angleOf(scale, zone)} a1={angleOf(scale, scale[scale.length - 1][0])} color={c('stop')} />}
      <Graduation scale={scale} steps={[[fine, 86, 95, 1.8], [step, 78, 95, 4]]} />
      <Numerals r={58} at={marks(scale, step)} size={size} wd={90} wt={600} />
      <Letter x={0} y={48} size={15} color={c('ink', 0.9)}>{unit}</Letter>
      {sub && <Letter x={0} y={66} size={13} color={c('ink', 0.8)}>{sub}</Letter>}
    </Face>
    <Needle r={92} w={40} scale={scale} over={3} value={value}>
      <path d="M-4.5,10L-2,-84H2L4.5,10Z" fill={c('needle')} />
      <circle r={15} fill={c('grip')} stroke={g('white', 0.2)} strokeWidth={1.5} />
    </Needle>
  </>
);

/** the driver's turret indicator: twelve strokes, the one the gun points along alight (two between the hours) */
const Clock = ({ x, y, r, bed }: { x: number; y: number; r: number; bed?: boolean }) => {
  const stroke = (h: number, color: string, w: number) => {
    const [x0, y0] = polar(x, y, r * 0.36, h * 30), [x1, y1] = polar(x, y, r * 0.76, h * 30);
    return <path d={`M${x0},${y0}L${x1},${y1}`} stroke={color} strokeWidth={w} strokeLinecap="round" />;
  };
  const near = (f: Frame, h: number) => Math.max(0, 1 - Math.abs(((((traverse(f) - h * 30) % 360) + 540) % 360) - 180) / 30);
  return (
    <>
      <Face>
        {bed && <circle cx={x} cy={y} r={r * 1.15} fill={c('case')} />}
        {Array.from({ length: 12 }, (_, h) => {
          const [a, b] = polar(x, y, r, h * 30);
          return <g key={h}>{stroke(h, c('stroke', 0.4), r * 0.08)}<Letter x={a} y={b + r * 0.075} size={r * 0.215} wt={600}>{h || 12}</Letter></g>;
        })}
      </Face>
      {Array.from({ length: 12 }, (_, h) => <Glow key={h} x={x - r} y={y - r} w={2 * r} h={2 * r} level={(f) => (f.check ? 1 : near(f, h))}>{stroke(h, c('go', 0.3), r * 0.22)}{stroke(h, c('live-2'), r * 0.1)}</Glow>)}
    </>
  );
};

function Full() {
  const slew = useSlew(ID);
  const gears = ['4', '3', '2', '1', 'N', 'R'], row = (f: Frame) => (forward(f) === 'D' ? 4 - Math.max(1, Math.min(4, f.hud.gear)) : forward(f) === 'N' ? 4 : 5);
  return (
    <Board w={500} h={210}>
      <Face>
        <Defs />
        <path d={box(0.5, 0.5, 499, 209, [12, 12, 6, 6])} fill="url(#leo-wall)" stroke={g('black', 0.6)} strokeWidth={1} />
        <path d="M12,1.6H488" stroke={g('white', 0.7)} strokeWidth={1.2} />
        <Chips at={[[8, 118, 2.6], [66, 204, 2.4], [252, 120, 2.6], [494, 60, 2], [254, 202, 2.2]]} />
        {/* the grey switch panel, lettered in red */}
        <rect x={9.5} y={10.5} width={238} height={98} rx={3} fill={g('black', 0.35)} />
        <rect x={8} y={8} width={238} height={98} rx={3} fill="url(#leo-grey)" stroke={g('black', 0.55)} strokeWidth={0.9} />
        <path d="M11,10H243" stroke={g('white', 0.5)} strokeWidth={1} />
        <rect x={102} y={13} width={34} height={34} rx={2} fill="url(#leo-wall)" stroke={g('black', 0.45)} strokeWidth={0.7} />
        <Letter x={119} y={57} size={5.6} color={c('stop')} wt={700}>BATTERIE</Letter>
        <Letter x={119} y={98.5} size={5.6} color={c('stop')} wt={700}>LICHT</Letter>
        <Letter x={234} y={36} size={5.4} color={c('stop')} wt={700} wd={88}>MOTOR</Letter>
        <Letter x={233} y={95} size={5.4} color={c('stop')} wt={700} wd={88}>BREMSE</Letter>
        <Screws at={[[13, 13], [241, 13], [13, 101], [241, 101], [101, 101], [137, 101]]} r={1.7} />
        {/* the switches: a guarded one, two toggles */}
        <rect x={230} y={44} width={12} height={18} rx={1.5} fill={c('stop')} stroke={g('black', 0.6)} strokeWidth={0.7} /><rect x={233.4} y={47.5} width={5.2} height={11} rx={1} fill={g('black', 0.5)} />
        {[[112, 78], [126, 78]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r={5} fill={c('steel')} stroke={g('black', 0.6)} strokeWidth={0.7} /><path d={`M${x - 1.6},${y}L${x - 2.2},${y - 12}h4.4L${x + 1.6},${y}Z`} fill={c('steel-2')} stroke={g('black', 0.6)} strokeWidth={0.6} /><circle cx={x} cy={y - 12} r={2.2} fill={c('steel')} /></g>)}
      </Face>
      <Region x={11} y={13.5} w={88} h={88} of={[-110, -110, 220, 220]}><Round scale={LEO2.speed} step={20} fine={5} size={25} unit="km/h" value={(f) => f.hud.speedKmh} /></Region>
      {/* the voltmeter stands still */}
      <Region x={104} y={15} w={30} h={30} of={[-110, -110, 220, 220]}>
        <Face><circle r={108} fill={c('case')} /><path d="M-62,-20A65,65 0 0 1 62,-20" fill="none" stroke={c('ink')} strokeWidth={6} /><path d="M0,-65A65,65 0 0 1 62,-20" fill="none" stroke={c('go')} strokeWidth={10} /><Letter x={0} y={50} size={30}>VOLT</Letter><path d="M0,10L36,-52" stroke={c('needle')} strokeWidth={8} /></Face>
      </Region>
      <Region x={138} y={13.5} w={88} h={88} of={[-110, -110, 220, 220]}><Round scale={LEO2.tach} step={5} fine={1} size={22} unit="1/min" sub="×100" zone={LEO2.red} green={[15, 26]} value={(f) => f.hud.rpm / 100} /></Region>
      <Glow x={223} y={10} w={22} h={22} level={(f) => (f.check || f.hud.rpm < 500 ? 1 : 0.16)}><circle cx={234} cy={22} r={8.5} fill={c('stop', 0.3)} /><circle cx={234} cy={22} r={6} fill={c('stop')} /><circle cx={232.4} cy={20} r={1.8} fill={g('white', 0.8)} /></Glow>
      <Glow x={223} y={69} w={22} h={22} level={(f) => (f.check || f.d.handbrake || f.d.hold ? 1 : 0.16)}><circle cx={234} cy={80} r={8.5} fill={c('warn', 0.3)} /><circle cx={234} cy={80} r={6} fill={c('warn')} /><circle cx={232.4} cy={78} r={1.8} fill={g('white', 0.8)} /></Glow>

      {/* the gear in its plate */}
      <Face>
        <rect x={10} y={115} width={44} height={88} rx={3} fill="url(#leo-black)" stroke={g('black')} strokeWidth={0.9} />
        <rect x={39} y={120} width={6} height={78} rx={3} fill={g('black')} stroke={g('white', 0.16)} strokeWidth={0.7} />
        {gears.map((t, i) => <Letter key={t} x={23} y={129 + i * 13.6} size={11} color={c('ink', 0.55)} wt={650}>{t}</Letter>)}
      </Face>
      {gears.map((t, i) => <Glow key={t} x={12} y={118 + i * 13.6} w={22} h={14} level={(f) => (row(f) === i ? 1 : 0)}><rect x={13.5} y={118.6 + i * 13.6} width={19} height={13} rx={1.6} fill={c(t === 'R' ? 'warn' : 'live-2')} /><Letter x={23} y={129 + i * 13.6} size={11.5} color={g('black')} wt={800}>{t}</Letter></Glow>)}
      <Moving x={34} y={117} w={16} h={15} at={(f) => `translateY(${Math.round(((row(f) * 13.6) / 15) * 1000) / 10}%)`}><rect x={35.5} y={119.5} width={13} height={10.5} rx={4} fill={c('grip-2')} stroke={g('black')} strokeWidth={0.9} /><path d="M38,122h8" stroke={g('white', 0.5)} strokeWidth={1.2} strokeLinecap="round" /></Moving>

      {/* the yoke on its column; the pedals are tread plate */}
      <Face>
        <ellipse cx={121} cy={201} rx={30} ry={7} fill={c('panel-3')} stroke={g('black', 0.4)} strokeWidth={0.8} />
        <path d="M112,168L101,201Q121,207 141,201L146,168Z" fill="url(#leo-col)" stroke={g('black', 0.45)} strokeWidth={0.8} />
      </Face>
      {([['BREMSE', 194, 25, 'stop'], ['GAS', 226, 19, 'go']] as const).map(([t, x, w, tone], i) => (
        <Pedal key={t} s={{ x, y: i ? 140 : 148, w, h: i ? 50 : 36, travel: 11 }} amount={(f) => (i ? f.d.throttle : Math.max(f.d.brake, f.d.handbrake ? 1 : 0))} tone={tone}>
          {Array.from({ length: i ? 7 : 5 }, (_, r) => Array.from({ length: i ? 2 : 3 }, (_, k) => <path key={`${r}${k}`} d={(r + k) % 2 ? 'M0,0l4,3' : 'M0,3l4,-3'} transform={`translate(${x + 3.5 + k * 7} ${(i ? 145 : 153) + r * 6.2})`} stroke={g('white', 0.75)} strokeWidth={1.5} strokeLinecap="round" />))}
        </Pedal>
      ))}
      <Yoke x={126} y={164} />
      <Turret slew={slew} />
    </Board>
  );
}
const YOKE = 'M-15,-40Q-25,-40 -29,-32L-46,4Q-53,24 -36,26H36Q53,24 46,4L29,-32Q25,-40 15,-40Z';
/** the steering yoke round its boss (x, y): 120 × 104 with the room it turns in */
export const Yoke = ({ x, y }: { x: number; y: number }) => (
  <Moving x={x - 60} y={y - 56} w={120} h={104} view="-60 -56 120 104" style={{ transformOrigin: '50% 53.85%' }} at={(f) => `rotate(${Math.round(f.d.steer * 27 * 2) / 2}deg)`}>
    <path d="M-15,20L-12,4H12L15,20Z" fill={c('case')} stroke={g('black')} strokeWidth={0.8} />
    {([[10, g('black', 0.75)], [8, c('yoke')]] as const).map(([sw, color]) => <path key={sw} d={YOKE} fill="none" stroke={color} strokeWidth={sw} strokeLinejoin="round" />)}
    <path d="M-15,-41H15M-31,-30L-46,3M-34,24.5H-16M16,24.5H34" fill="none" stroke={g('white', 0.3)} strokeWidth={1.6} strokeLinecap="round" />
    <path d="M-10,24V2Q-10,-8 0,-8Q10,-8 10,2V24Z" fill={c('case-2')} stroke={g('black')} strokeWidth={0.9} />
    <circle cy={3} r={6.5} fill={c('cap')} stroke={g('black', 0.7)} strokeWidth={0.8} /><path d="M-3,1.5L3,4.5" stroke={g('black', 0.6)} strokeWidth={1.1} />
  </Moving>
);

function Turret({ slew }: { slew: (f: Frame) => [number, number] }) {
  return (
    <>
      <Face>
        {/* the turret indicator's box */}
        <rect x={260.5} y={10.5} width={98} height={100} rx={3} fill={g('black', 0.35)} />
        <rect x={259} y={8} width={98} height={100} rx={3} fill="url(#leo-black)" stroke={g('black')} strokeWidth={0.9} />
        <Screws at={[[265, 14], [351, 14], [265, 102], [351, 102]]} r={2} />
        {/* the gunner's panel */}
        <rect x={367.5} y={10.5} width={126} height={100} rx={3} fill={g('black', 0.35)} />
        <rect x={366} y={8} width={126} height={100} rx={3} fill="url(#leo-black)" stroke={g('black')} strokeWidth={0.9} />
        <rect x={373} y={22} width={112} height={36} rx={2} fill={c('led-bed')} stroke={g('white', 0.14)} strokeWidth={0.8} />
        <Letter x={374} y={18} size={6.6} anchor="start" color={c('ink', 0.85)}>ENTFERNUNG</Letter><Letter x={484} y={18} size={6.6} anchor="end" color={c('ink', 0.85)}>m</Letter>
        <Letter x={374} y={68} size={6.6} anchor="start" color={c('ink', 0.85)}>TURM</Letter><Letter x={431} y={68} size={6.6} anchor="start" color={c('ink', 0.85)}>ROHR</Letter>
        <path d="M427,62V86" stroke={g('white', 0.2)} strokeWidth={0.8} />
        {/* the ready rack: the bases of the rounds */}
        <rect x={259} y={114} width={98} height={90} rx={3} fill={c('rack')} stroke={g('black', 0.6)} strokeWidth={0.9} />
        <Letter x={264} y={123.5} size={6.6} anchor="start" color={g('black', 0.8)}>MUNITION</Letter>
        {Array.from({ length: READY }, (_, i) => <circle key={i} {...hole(i)} r={8} fill={g('black', 0.82)} stroke={c('panel-2', 0.7)} strokeWidth={0.9} />)}
        <Screws at={[[363, 119], [488, 119]]} r={1.5} />
      </Face>
      <Clock x={308} y={58} r={41} />
      <Segments x={381} y={27} n={4} cw={17} h={26} pitch={25} t={3.6} slant={8} color={c('live')} ghost={c('live', 0.09)} value={(f) => (f.hud.gun?.lased ? range(f) : '----')} />
      <Figure x={374} y={70} w={48} h={16} size={16} base={0.86} anchor="start" color={c('ink')} value={(f) => `${Math.abs(Math.round(traverse(f)))}°${Math.round(traverse(f)) ? (traverse(f) < 0 ? 'L' : 'R') : ''}`} />
      <Figure x={431} y={70} w={54} h={16} size={16} base={0.86} anchor="start" color={c('ink')} value={(f) => `${signed(elevation(f), 1)}°`} />
      <Word x={373} y={90} w={20} h={12} t="KE" on={() => true} still tone="warn" size={7.6} />
      <Word x={396} y={90} w={43} h={12} t="GELADEN" on={loaded} size={7.6} wd={92} />
      <Word x={442} y={90} w={43} h={12} t="BEREIT" on={laid} size={7.6} wd={92} />
      {Array.from({ length: READY }, (_, i) => {
        const { cx, cy } = hole(i);
        return (
          <Glow key={i} x={cx - 8} y={cy - 8} w={16} h={16} level={(f) => (Number(rounds(f)) - HULL > i ? 1 : 0)}>
            <circle cx={cx} cy={cy} r={7.2} fill={c('round')} stroke={g('black', 0.6)} strokeWidth={0.7} /><circle cx={cx} cy={cy} r={5.4} fill="none" stroke={g('black', 0.35)} strokeWidth={0.8} /><circle cx={cx} cy={cy} r={2} fill={c('steel')} stroke={g('black', 0.5)} strokeWidth={0.5} /><path d={`M${cx - 5},${cy - 3.5}A6,6 0 0 1 ${cx},${cy - 6}`} stroke={g('white', 0.7)} strokeWidth={1} fill="none" />
          </Glow>
        );
      })}
      <Figure x={318} y={115} w={34} h={11} size={11} base={0.86} color={g('black', 0.86)} wt={700} value={rounds} />
      <Breech x={370} y={118} w={118} />
      <GunSide id={ID} x={378} y={180} r={33} k={1.3} size={6.4} ink={g('black', 0.85)} color={c('steel-2')} />
      {/* the gunner's handles */}
      <Face><path d="M446,206L450,186H474L478,206Z" fill="url(#leo-black)" stroke={g('black')} strokeWidth={0.8} /></Face>
      <Moving x={430} y={148} w={64} h={48} view="-32 -26 64 48" at={(f) => { const [a, b] = slew(f); return `translateY(${Math.round(-b * 6)}%) rotate(${Math.round(a * 26)}deg)`; }}>
        <rect x={-13} y={-6} width={26} height={20} rx={3} fill={c('case-2')} stroke={g('black')} strokeWidth={0.8} />
        {[-1, 1].map((k) => (
          <g key={k}>
            <path d={`M${k * 11},0H${k * 20}`} stroke={c('steel-3')} strokeWidth={6} />
            <rect x={k * 23 - 6} y={-20} width={12} height={34} rx={5} fill={c('yoke')} stroke={g('black')} strokeWidth={0.9} /><path d={`M${k * 23 - 2.6},-15V8`} stroke={g('white', 0.28)} strokeWidth={1.5} strokeLinecap="round" />
            <circle cx={k * 23} cy={-22} r={2.6} fill={c('stop')} stroke={g('black', 0.6)} strokeWidth={0.5} />
          </g>
        ))}
      </Moving>
    </>
  );
}
const hole = (i: number) => ({ cx: 272 + (i % 5) * 18, cy: 139 + Math.floor(i / 5) * 21 });

export const Leopard2 = ({ touch }: ClusterProps) =>
  touch ? (
    <Board w={228} h={118}>
      <Face>
        <Defs /><path d={box(0.5, 0.5, 227, 117, 8)} fill="url(#leo-wall)" stroke={g('black', 0.6)} strokeWidth={1.2} />
        <rect x={7} y={7} width={104} height={104} rx={4} fill="url(#leo-black)" stroke={g('black')} strokeWidth={1} /><Screws at={[[12, 12], [106, 12], [12, 106], [106, 106]]} r={2} />
        <rect x={117} y={7} width={104} height={104} rx={4} fill="url(#leo-black)" stroke={g('black')} strokeWidth={1} />
        <Letter x={215} y={66} size={10.5} anchor="end" color={c('ink', 0.85)}>km/h</Letter>
        <rect x={122} y={73} width={94} height={6} fill={g('white', 0.14)} /><rect x={122 + 94 * 0.92} y={73} width={94 * 0.08} height={6} fill={c('stop')} />
        <Letter x={123} y={105} size={8} anchor="start" color={c('ink', 0.7)}>MUN</Letter>
      </Face>
      <Clock x={59} y={59} r={44} />
      <Figure x={119} y={10} w={96} h={42} size={50} base={0.93} wd={92} wt={650} color={c('ink')} value={kmh} />
      <Figure x={122} y={52} w={40} h={16} size={15} base={0.86} anchor="start" color={c('live-2')} wt={700} value={(f) => (forward(f) === 'D' ? `G${Math.max(1, f.hud.gear)}` : forward(f))} />
      <Bar x={122} y={73} w={94} h={6} value={(f) => f.hud.rpm / 2800} color={c('live-2')} steps={94} />
      <Figure x={145} y={95} w={20} h={12} size={12} base={0.84} anchor="start" value={rounds} />
      <Word x={166} y={84} w={50} h={11} t="GELADEN" on={loaded} size={7.6} wd={92} />
      <Word x={166} y={97} w={50} h={11} t="BEREIT" on={laid} size={7.6} wd={92} />
      <Figure x={122} y={83} w={40} h={12} size={11} base={0.84} anchor="start" value={(f) => `${range(f)} m`} />
    </Board>
  ) : <Full />;
