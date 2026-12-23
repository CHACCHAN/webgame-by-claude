import { c, Bar, Board, Face, Figure, Glow, Letter, Moving, type Frame } from '../kit';
import type { ClusterProps } from '../parts';
import { box, g, Pedal, Shade, Spot } from '../cars/console';
import { BearingRing, Breech, Chips, Compact, Datum, elevation, forward, GunSide, heading, kmh, laid, loaded, Plan, range, rounds, Screws, signed, TBar, traverse, useSlew, Word } from './station';

/**
 * The M1A2 SEPv3. The driver lies back under a white T-bar with two black twist grips, the transmission's selector in a
 * slot of its housing, a strip of lamps over it (GUN/TURRET DRIVE, MASTER CAUTION … as they are written on the real
 * one); the commander has a display in a black frame with keys on its sides. What the two displays show is our own.
 * (docs/METERS.md)
 */
const ID = 'm1a2';
const SLOT = ['PVT', 'R', 'N', 'D', 'L'];

export const Defs = () => (
  <defs>
    <Shade id="m1-wall" stops={[[0, c('panel-2')], [0.12, c('panel')], [1, c('panel-3')]]} />
    <Shade id="m1-white" stops={[[0, c('housing')], [0.5, c('housing')], [1, c('housing-2')]]} />
    <Shade id="m1-black" stops={[[0, c('case-2')], [0.12, c('case')], [1, c('case')]]} />
    <Shade id="m1-lcd" stops={[[0, c('screen-2')], [1, c('screen')]]} />
    <Spot id="m1-dark" stops={[[0, c('lens')], [1, g('black')]]} />
  </defs>
);
/** a display in its black case, soft keys on both sides */
const Display = ({ x, y, w, h, keys }: { x: number; y: number; w: number; h: number; keys: number }) => (
  <g>
    <rect x={x + 1} y={y + 2.5} width={w} height={h} rx={5} fill={g('black', 0.45)} />
    <rect x={x} y={y} width={w} height={h} rx={5} fill="url(#m1-black)" stroke={g('black')} strokeWidth={1} />
    <path d={`M${x + 5},${y + 1.4}h${w - 10}`} stroke={g('white', 0.28)} strokeWidth={0.9} />
    <rect x={x + 18} y={y + 8} width={w - 36} height={h - 16} rx={2} fill="url(#m1-lcd)" stroke={g('black')} strokeWidth={1.6} />
    {Array.from({ length: keys }, (_, i) => {
      const step = (h - 16) / keys, yy = y + 8 + step * (i + 0.5) - 4.5;
      return [x + 4.5, x + w - 14.5].map((kx) => <g key={`${i}${kx}`}><rect x={kx} y={yy} width={10} height={9} rx={1.6} fill={c('key')} stroke={g('black')} strokeWidth={0.8} /><path d={`M${kx + 1.5},${yy + 1.3}h7`} stroke={g('white', 0.3)} strokeWidth={0.7} /></g>);
    })}
    <Screws at={[[x + 4, y + 4], [x + w - 4, y + 4], [x + 4, y + h - 4], [x + w - 4, y + h - 4]]} r={1.3} />
  </g>
);

/** the strip over the T-bar: five fields, a lamp or a knob in each */
const Strip = ({ x, y }: { x: number; y: number }) => {
  const W = 186, fields: [string, string, number, 'amber' | 'red' | 'dark' | 'knob'][] = [['G/T DRIVE ACTIVE', 'HATCH OPEN', 46, 'amber'], ['MASTER', 'CAUTION', 33, 'amber'], ['PANEL DIM', '', 35, 'knob'], ['RESET', '', 33, 'knob'], ['MASTER', 'WARNING', 39, 'red']];
  let at = x;
  const xs = fields.map(([, , w]) => ((at += w), at - w / 2));
  const lamp = (cx: number, tone: string) => <><circle cx={cx} cy={y + 14} r={10} fill={c(tone, 0.24)} /><circle cx={cx} cy={y + 14} r={4.6} fill={c(tone)} /><circle cx={cx - 1.4} cy={y + 12.6} r={1.5} fill={g('white', 0.9)} /></>;
  return (
    <>
      <Face>
        <path d={`M${x},${y}h${W}v21q0,6 -7,6h${-(W - 14)}q-7,0 -7,-6Z`} fill="url(#m1-white)" stroke={g('black', 0.55)} strokeWidth={0.9} />
        {fields.slice(0, -1).map(([, , w], i) => <path key={i} d={`M${xs[i] + w / 2},${y + 1}v25`} stroke={g('black', 0.45)} strokeWidth={0.7} />)}
        {fields.map(([a, b, , kind], i) => (
          <g key={i}>
            <Letter x={xs[i]} y={y + 7} size={4.9} color={g('black', 0.85)} wt={650} wd={82}>{a}</Letter>
            <Letter x={xs[i]} y={y + 25} size={4.9} color={g('black', 0.85)} wt={650} wd={82}>{b}</Letter>
            {kind === 'knob' ? (
              <><path d={Array.from({ length: 6 }, (_, k) => `${k ? 'L' : 'M'}${xs[i] + 7 * Math.sin((k * Math.PI) / 3)},${y + 15 - 7 * Math.cos((k * Math.PI) / 3)}`).join('') + 'Z'} fill={c('grip')} stroke={g('black')} strokeWidth={0.6} /><circle cx={xs[i]} cy={y + 15} r={4} fill={c('knob-blue')} /><circle cx={xs[i] - 1} cy={y + 14} r={1.4} fill={g('white', 0.3)} /></>
            ) : (
              <><circle cx={xs[i]} cy={y + 14} r={5.6} fill={c('steel')} stroke={g('black', 0.7)} strokeWidth={0.7} /><circle cx={xs[i]} cy={y + 14} r={4.6} fill="url(#m1-dark)" /></>
            )}
          </g>
        ))}
      </Face>
      {/* (the game has no hatch to leave open; the caution lamp: a track slipping, the parking brake) */}
      <Glow x={xs[0] - 11} y={y + 3} w={22} h={22} level={(f) => (f.check ? 1 : 0)}>{lamp(xs[0], 'lamp-amber')}</Glow>
      <Glow x={xs[1] - 11} y={y + 3} w={22} h={22} level={(f) => (f.check || f.d.spin > 0.25 || f.d.handbrake ? 1 : 0)}>{lamp(xs[1], 'lamp-yellow')}</Glow>
      <Glow x={xs[4] - 11} y={y + 3} w={22} h={22} level={(f) => (f.check ? 1 : 0)}>{lamp(xs[4], 'stop')}</Glow>
    </>
  );
};

/** the T-bar: both its grips are the throttle */
export const Handlebar = ({ x, y }: { x: number; y: number }) => (
  <TBar
    x={x} y={y} w={226} grip={62} gh={23} twist="both" turn={15}
    over={
      <Face>
        <path d="M-48,-20H48V9H-48Z" fill="url(#m1-white)" stroke={g('black', 0.55)} strokeWidth={0.9} />
        <path d="M-46,-18.5H46" stroke={g('white', 0.9)} strokeWidth={1.2} />
        <Screws at={[[-43, 3], [43, 3]]} r={2.6} />
      </Face>
    }
  />
);

function Full() {
  const slew = useSlew(ID);
  const slot = (f: Frame) => SLOT.indexOf(forward(f) === 'D' ? 'D' : forward(f));
  return (
    <Board w={500} h={210}>
      <Face>
        <Defs />
        <path d={box(0.5, 0.5, 499, 209, [12, 12, 6, 6])} fill="url(#m1-wall)" stroke={g('black', 0.6)} strokeWidth={1} />
        <path d="M12,1.6H488" stroke={g('white', 0.75)} strokeWidth={1.2} />
        <path d="M250,2V209" stroke={g('black', 0.18)} strokeWidth={1.4} />
        <Chips at={[[8, 40, 3], [243, 100, 2.6], [252, 204, 3], [494, 120, 2.4], [6, 118, 2], [240, 8, 2]]} />
        <Display x={24} y={7} w={204} h={80} keys={4} />
      </Face>
      {/* the driver's display */}
      <Figure x={40} y={17} w={82} h={42} size={50} base={0.93} wd={92} wt={650} color={c('live')} value={kmh} />
      <Face>
        <Letter x={125} y={55.5} size={10.5} anchor="start" color={c('ink', 0.85)}>km/h</Letter>
        <path d="M160,17V77M44,62H160" stroke={c('ink', 0.25)} strokeWidth={0.8} />
        <Letter x={46} y={76} size={7.4} anchor="start" color={c('ink', 0.75)} wt={650}>ENG RPM</Letter>
        <Letter x={166} y={25} size={7} anchor="start" color={c('ink', 0.75)} wt={650}>XMSN</Letter>
        <Letter x={166} y={60} size={7} anchor="start" color={c('ink', 0.75)} wt={650}>HDG</Letter>
        <rect x={82} y={67} width={74} height={6} fill={g('white', 0.12)} /><rect x={82 + 74 * 0.94} y={67} width={74 * 0.06} height={6} fill={c('stop')} />
        {[0, 10, 20, 30].map((v) => <path key={v} d={`M${82 + (74 * v) / 32},${73.5}v2.5`} stroke={c('ink')} strokeWidth={0.8} />)}
      </Face>
      <Bar x={82} y={67} w={74} h={6} value={(f) => f.hud.rpm / 3200} color={c('live')} steps={74} />
      <Figure x={125} y={18} w={34} h={24} size={9} base={0.42} anchor="start" color={c('ink')} value={(f) => `${Math.round(f.hud.speedKmh / 1.609)} mph`} />
      <Figure x={164} y={26} w={43} h={24} size={25} base={0.88} color={c('live-2')} wt={700} value={(f) => (forward(f) === 'D' ? `D${Math.max(1, f.hud.gear)}` : forward(f))} />
      <Figure x={164} y={61} w={43} h={16} size={15} base={0.86} color={c('ink')} value={(f) => `${heading(f)}°`} />
      <Strip x={33} y={92} />
      {/* the T-bar with the selector's slot in its housing */}
      <Handlebar x={126} y={150} />
      <Face>
        {/* the column's fixed part: slot, letters, bolts */}
        <path d="M80,160H172V178Q172,196 150,204H102Q80,196 80,178Z" fill="url(#m1-white)" stroke={g('black', 0.55)} strokeWidth={0.9} />
        <path d="M80,163.5H172" stroke={g('black', 0.3)} strokeWidth={0.8} />
        <rect x={90} y={167} width={72} height={9} rx={2} fill={g('black', 0.9)} />
        {SLOT.map((t, i) => <g key={t}><path d={`M${98 + i * 14},${167}v-2.5`} stroke={g('black', 0.8)} strokeWidth={2.4} /><Letter x={98 + i * 14} y={188} size={7.4} color={g('black', 0.8)} wt={700} wd={84}>{t}</Letter></g>)}
        <Screws at={[[86, 171], [166, 171], [106, 199], [126, 201], [146, 199]]} r={2.2} />
      </Face>
      {SLOT.map((t, i) => <Glow key={t} x={90 + i * 14} y={179} w={16} h={12} level={(f) => (slot(f) === i ? 1 : 0)}><rect x={91 + i * 14} y={180} width={14} height={10.5} rx={1.6} fill={c(t === 'R' ? 'warn' : 'go')} /><Letter x={98 + i * 14} y={188} size={7.6} color={g('black')} wt={800} wd={84}>{t}</Letter></Glow>)}
      <Moving x={91} y={163} w={14} h={18} at={(f) => `translateX(${slot(f) * 100}%)`}>
        <rect x={93} y={165} width={10} height={14} rx={2.4} fill={c('knob')} stroke={g('black', 0.8)} strokeWidth={0.8} /><path d="M94.5,167.5h7M94.5,170h7" stroke={g('white', 0.35)} strokeWidth={0.8} />
      </Moving>
      {/* the service brake */}
      <Face><path d="M213,196l3,-26h14l3,26" fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.7} /><Letter x={223} y={206} size={5.6} color={g('black', 0.75)} wt={650}>BRAKE</Letter></Face>
      <Pedal s={{ x: 206, y: 176, w: 34, h: 16, travel: 5 }} amount={(f) => Math.max(f.d.brake, f.d.handbrake ? 1 : 0)} tone="stop" />
      <Face><Letter x={28} y={206} size={5.6} color={g('black', 0.75)} wt={650}>THROTTLE</Letter><rect x={12} y={194} width={58} height={5} rx={1} fill={g('black', 0.55)} /></Face>
      <Bar x={12} y={194} w={58} h={5} value={(f) => f.d.throttle} color={c('go')} steps={58} boot={false} />

      {/* ---- the commander's display */}
      <Face>
        <Display x={260} y={7} w={230} h={150} keys={6} />
        <Letter x={284} y={27} size={8} anchor="start" color={c('ink', 0.75)} wt={650}>HULL / TURRET</Letter>
        <path d="M388,16V122M278,122H472M388,48H472M388,78H472" stroke={c('ink', 0.22)} strokeWidth={0.8} />
      </Face>
      <BearingRing x={333} y={75} r={36} size={6.6} inset={6} labels={['0', '90', '180', '90']} />
      <Plan id={ID} x={333} y={75} s={5.3} />
      <Datum x={393} y={20} w={74} t="RANGE" unit="M" value={range} size={21} base={44} />
      <Datum x={393} y={52} w={74} t="TURRET" unit={undefined} value={(f) => `${traverse(f) < 0 ? 'L' : 'R'} ${Math.abs(Math.round(traverse(f)))}°`} size={17} base={74} color={c('live')} />
      <Datum x={393} y={82} w={41} t="GUN" value={(f) => `${signed(elevation(f), 1)}°`} size={13} base={114} />
      <Datum x={438} y={82} w={30} t="RDS" value={rounds} size={22} base={116} />
      <Breech x={283} y={126} w={100} />
      <Word x={391} y={128} w={38} h={15} t="LOADED" on={loaded} size={8.4} wd={88} />
      <Word x={432} y={128} w={36} h={15} t="ON TGT" on={laid} size={8.4} wd={88} />
      {/* the gunner's handles: they turn with the traverse and tip with the gun */}
      <Face>
        <rect x={262} y={164} width={92} height={39} rx={4} fill={c('case')} stroke={g('black')} strokeWidth={0.9} />
        <path d="M266,165.5h84" stroke={g('white', 0.25)} strokeWidth={0.9} />
      </Face>
      <GunSide id={ID} x={278} y={188} r={46} k={1.1} size={6} />
      <Face>
        <path d="M392,206L398,186H446L452,206Z" fill="url(#m1-white)" stroke={g('black', 0.55)} strokeWidth={0.9} />
        <Letter x={476} y={204} size={5.6} color={g('black', 0.75)} wt={650}>GUNNER</Letter>
        <Letter x={373} y={204} size={5.6} color={g('black', 0.75)} wt={650}>STAB</Letter><circle cx={373} cy={190} r={5} fill={c('steel')} stroke={g('black', 0.7)} strokeWidth={0.7} /><circle cx={373} cy={190} r={3.8} fill={c('go')} />
      </Face>
      <Moving x={382} y={158} w={80} h={42} view="-40 -21 80 42" at={(f) => { const [a, b] = slew(f); return `translateY(${Math.round(-b * 6)}%) rotate(${Math.round(a * 26)}deg)`; }}>
        <rect x={-14} y={-7} width={28} height={19} rx={4} fill="url(#m1-black)" stroke={g('black')} strokeWidth={0.8} />
        {[-1, 1].map((k) => (
          <g key={k}>
            <path d={`M${k * 12},-4L${k * 23},-7`} stroke={c('steel-3')} strokeWidth={6} />
            <path d={`M${k * 21},-17Q${k * 33},-18 ${k * 33},-10L${k * 29},16Q${k * 24},19 ${k * 20},14Z`} fill={c('grip')} stroke={g('black')} strokeWidth={0.9} />
            <path d={`M${k * 24},-13L${k * 23},10`} stroke={g('white', 0.26)} strokeWidth={1.6} strokeLinecap="round" />
            <rect x={k * 20 - 2.5} y={-12} width={5} height={8} rx={1.5} fill={c('stop')} stroke={g('black', 0.6)} strokeWidth={0.5} />
          </g>
        ))}
      </Moving>
    </Board>
  );
}

export const M1a2 = ({ touch }: ClusterProps) =>
  touch ? (
    <Compact
      id={ID} s={5.4} words={{ m: 'M', left: 'RDS' }} gear={(f: Frame) => (forward(f) === 'D' ? `D${Math.max(1, f.hud.gear)}` : forward(f))}
      frame={<><Defs /><path d={box(0.5, 0.5, 227, 117, 8)} fill="url(#m1-black)" stroke={c('housing')} strokeWidth={2} /><Screws at={[[4.5, 4.5], [223.5, 4.5], [4.5, 113.5], [223.5, 113.5]]} /></>}
    />
  ) : <Full />;
