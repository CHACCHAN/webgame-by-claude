import type { ReactNode } from 'react';
import { c, Band, Bar, Board, Drums, Face, Figure, Graduation, Lamp, Letter, Moving, Needle, Numerals, Region, Segments, type Frame } from '../kit';
import { angleOf, marks, polar, type Scale } from '../scale';
import { MCV16 } from '../dials';
import { Icon } from '../icons';
import type { ClusterProps } from '../parts';
import { box, g, Pedal, Shade, Spot, SteeringWheel } from '../cars/console';
import { Breech, Chips, elevation, forward, GunSide, kmh, laid, loaded, Plan, range, rounds, Screws, signed, useSlew, Word } from './station';

/**
 * The 16式, eight wheels: its driver sits at the front right and has an ordinary steering wheel, so this is a lorry's
 * place — two round instruments under a hood, a big thin wheel, two pedals — next to a gun with a loader by hand. No
 * photograph of its instruments was found: the faces are estimates (docs/METERS.md).
 */
const ID = 'type16';

const Defs = () => (
  <defs>
    <Shade id="t16-wall" stops={[[0, c('panel-2')], [0.12, c('panel')], [1, c('panel-3')]]} />
    <Shade id="t16-hood" stops={[[0, c('case-2')], [0.14, c('case')], [1, c('case')]]} />
    <Shade id="t16-ivory" stops={[[0, c('housing')], [1, c('housing-2')]]} />
    <Spot id="t16-face" at={[0.45, 0.3, 0.8]} stops={[[0, c('dial-2')], [1, c('dial')]]} />
  </defs>
);

const Round = ({ scale, step, half, fine, size, unit, zone, eco, value, children }: { scale: Scale; step: number; half: number; fine: number; size: number; unit: string; zone?: number; eco?: [number, number]; value: (f: Frame) => number; children?: ReactNode }) => (
  <>
    <Face>
      <circle r={107} fill={c('ring')} /><circle r={102} fill={g('black')} /><circle r={100} fill="url(#t16-face)" />
      {eco && <Band cx={0} cy={0} r0={91} r1={97} a0={angleOf(scale, eco[0])} a1={angleOf(scale, eco[1])} color={c('go')} />}
      {zone !== undefined && <Band cx={0} cy={0} r0={82} r1={97} a0={angleOf(scale, zone)} a1={angleOf(scale, scale[scale.length - 1][0])} color={c('stop')} />}
      <Graduation scale={scale} steps={[[fine, 89, 97, 1.5], [half, 84, 97, 2.6], [step, 79, 97, 4.2]]} />
      <Numerals r={62} at={marks(scale, step)} size={size} wd={84} wt={600} />
      <Letter x={0} y={-22} size={13} color={c('ink', 0.85)} font={/[^\x00-\x7f]/.test(unit) ? 'jp' : 'display'}>{unit}</Letter>
      {children}
    </Face>
    <Needle r={94} w={44} scale={scale} over={3} value={value}>
      <path d="M-4,13L-1.8,-88H1.8L4,13Z" fill={c('needle')} /><circle r={18} fill={c('grip')} stroke={g('white', 0.16)} strokeWidth={1.5} /><circle r={7} fill={c('grip-2')} />
    </Needle>
  </>
);

/** the wheel's spokes and boss, drawn to r = 78 */
export const wheel = (
  <>
    <path d="M-72,-3Q-40,-10 -18,-14L-16,14Q-40,6 -72,7ZM72,-3Q40,-10 18,-14L16,14Q40,6 72,7ZM-7,14L-6,72H6L7,14Z" fill={c('wheel-2')} stroke={g('black', 0.6)} strokeWidth={0.8} />
    <circle r={24} fill={c('wheel')} stroke={g('black', 0.6)} strokeWidth={1} /><circle r={17} fill="none" stroke={g('white', 0.14)} strokeWidth={1.2} /><path d="M-14,-13A19,19 0 0 1 14,-13" fill="none" stroke={g('white', 0.3)} strokeWidth={1.5} />
    <path d="M-8,2A8,8 0 0 1 8,2M-3.5,2A3.5,3.5 0 0 1 3.5,2" fill="none" stroke={g('white', 0.3)} strokeWidth={1.4} strokeLinecap="round" />
  </>
);

/** where the turret points, in the army's mils: 6400 to the circle, the vehicle in the middle */
const Mils = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <Region x={x - r} y={y - r} w={2 * r} h={2 * r} of={[-110, -110, 220, 220]}>
    <Face>
      <circle r={107} fill={c('ring')} /><circle r={102} fill={g('black')} /><circle r={100} fill="url(#t16-face)" />
      <path d={Array.from({ length: 64 }, (_, i) => { const a = (i * 360) / 64, [x0, y0] = polar(0, 0, i % 8 ? (i % 4 ? 92 : 88) : 84, a), [x1, y1] = polar(0, 0, 98, a); return `M${x0},${y0}L${x1},${y1}`; }).join('')} stroke={c('ink')} strokeWidth={1.7} />
      {Array.from({ length: 8 }, (_, i) => { const [a, b] = polar(0, 0, 71, i * 45); return <Letter key={i} x={a} y={b + 6} size={17} wd={84} wt={600}>{i * 8}</Letter>; })}
    </Face>
    <Plan id={ID} x={0} y={0} s={10.5} />
    <Moving x={-104} y={-104} w={208} h={208} at={(f) => `rotate(${Math.round(-((f.hud.gun?.bearing ?? 0) * 180) / Math.PI * 4) / 4}deg)`}><path d="M0,-80L-8,-100H8Z" fill={c('needle')} stroke={g('black', 0.6)} strokeWidth={1} /></Moving>
  </Region>
);
const mil = (f: Frame) => String(((Math.round((-(f.hud.gun?.bearing ?? 0) * 3200) / Math.PI) + 6400) % 6400)).padStart(4, '0');
const gear = (f: Frame) => (forward(f) === 'D' ? `D${Math.max(1, f.hud.gear)}` : forward(f));

function Full() {
  const slew = useSlew(ID);
  return (
    <Board w={500} h={210}>
      <Face>
        <Defs />
        <path d={box(0.5, 0.5, 499, 209, [12, 12, 6, 6])} fill="url(#t16-wall)" stroke={g('black', 0.6)} strokeWidth={1} />
        <path d="M12,1.6H488" stroke={g('white', 0.35)} strokeWidth={1.2} />
        <Chips at={[[7, 128, 2.4], [250, 20, 2], [255, 200, 2.6], [494, 118, 2.4]]} />
        {/* the instruments' hood */}
        <path d="M8,120V30Q8,7 32,7H222Q246,7 246,30V120Z" fill={g('black', 0.4)} transform="translate(1.5 2.5)" />
        <path d="M8,120V30Q8,7 32,7H222Q246,7 246,30V120Z" fill="url(#t16-hood)" stroke={g('black')} strokeWidth={1} />
        <path d="M14,24Q18,10 34,9.5H220Q236,10 240,24" fill="none" stroke={g('white', 0.26)} strokeWidth={1.2} />
        <rect x={108} y={52} width={38} height={62} rx={3} fill={c('lcd-bed')} stroke={g('white', 0.16)} strokeWidth={0.8} />
        <Letter x={127} y={60.5} size={6.4} font="jp" wt={500} color={c('ink', 0.75)}>変速</Letter><path d="M110,89H144" stroke={c('ink', 0.2)} strokeWidth={0.7} />
        <Letter x={143} y={111} size={6.6} anchor="end" color={c('ink', 0.8)}>km</Letter>
        {(['oil', 'temp', 'battery', 'brake', 'beam', 'dipped'] as const).map((k, i) => <Icon key={k} k={k} x={114.5 + (i % 3) * 12.5} y={24 + Math.floor(i / 3) * 14} s={0.62} color={c('ink', 0.15)} />)}
      </Face>
      <Lamp x={106} y={16} w={44} h={16} on={() => false}>{(['oil', 'temp', 'battery'] as const).map((k, i) => <Icon key={k} k={k} x={114.5 + i * 12.5} y={24} s={0.62} color={c('stop')} />)}</Lamp>
      <Lamp x={106} y={31} w={16} h={14} on={(f) => f.d.handbrake || f.d.hold}><Icon k="brake" x={114.5} y={38} s={0.62} color={c('stop')} /></Lamp>
      <Lamp x={119} y={31} w={16} h={14} on={(f) => f.d.lamps === 2}><Icon k="beam" x={127} y={38} s={0.62} color={c('lamp-blue')} /></Lamp>
      <Lamp x={132} y={31} w={16} h={14} on={(f) => f.d.lamps > 0}><Icon k="dipped" x={139.5} y={38} s={0.62} color={c('go')} /></Lamp>
      <Region x={11} y={14} w={94} h={94} of={[-110, -110, 220, 220]}><Round scale={MCV16.speed} step={20} half={10} fine={5} size={20} unit="km/h" value={(f) => f.hud.speedKmh} /></Region>
      <Region x={149} y={14} w={94} h={94} of={[-110, -110, 220, 220]}><Round scale={MCV16.tach} step={5} half={5} fine={1} size={21} unit="×100 rpm" zone={MCV16.red} eco={[10, 16]} value={(f) => f.hud.rpm / 100} /></Region>
      <Figure x={109} y={62} w={36} h={25} size={24} base={0.9} anchor="middle" color={c('live')} wt={700} wd={92} value={gear} />
      <Figure x={109} y={98} w={24} h={14} size={12.5} base={0.92} color={c('ink')} value={(f) => (f.d.trip / 1000).toFixed(1)} />
      {/* the wheel, only its upper part above the panel's edge */}
      <Region x={8} y={121} w={238} h={88} of={[8, 121, 238, 88]} className="mt-window">
        <SteeringWheel cx={118} cy={203} r={78} w={7.5}>{wheel}</SteeringWheel>
      </Region>
      <Pedal s={{ x: 204, y: 143, w: 20, h: 28, travel: 12 }} amount={(f) => Math.max(f.d.brake, f.d.handbrake ? 1 : 0)} tone="stop" />
      <Pedal s={{ x: 229, y: 133, w: 13, h: 46, travel: 11 }} amount={(f) => f.d.throttle} tone="go" />
      <Turret slew={slew} />
    </Board>
  );
}

function Turret({ slew }: { slew: (f: Frame) => [number, number] }) {
  return (
    <>
      <Face>
        <rect x={257.5} y={10.5} width={236} height={122} rx={4} fill={g('black', 0.35)} />
        <rect x={256} y={8} width={236} height={122} rx={4} fill="url(#t16-ivory)" stroke={g('black', 0.5)} strokeWidth={0.9} />
        <path d="M260,10H488" stroke={g('white', 0.85)} strokeWidth={1} />
        <Screws at={[[261, 13], [487, 13], [261, 125], [487, 125], [374, 13], [374, 125]]} r={1.7} />
        <Letter x={381} y={25} size={8} font="jp" wt={700} anchor="start" color={g('black', 0.8)}>距離</Letter><Letter x={485} y={25} size={8} anchor="end" color={g('black', 0.75)}>m</Letter>
        <rect x={381} y={29} width={104} height={32} rx={2} fill={c('led-bed')} stroke={g('black')} strokeWidth={1} />
        <Letter x={381} y={73.5} size={8} font="jp" wt={700} anchor="start" color={g('black', 0.8)}>方位</Letter><Letter x={437} y={73.5} size={8} font="jp" wt={700} anchor="start" color={g('black', 0.8)}>残弾</Letter>
        <rect x={381} y={77} width={48} height={18} rx={2} fill={c('lcd-bed')} stroke={g('black')} strokeWidth={0.9} />
        <rect x={436} y={76} width={31} height={20} rx={2} fill={g('black')} />
      </Face>
      <Mils x={315} y={69} r={56} />
      <Segments x={391} y={33} n={4} cw={14.5} h={24} pitch={22.5} t={3.2} slant={8} color={c('live')} ghost={c('live', 0.09)} value={(f) => (f.hud.gun?.lased ? range(f) : '----')} />
      <Figure x={383} y={78} w={44} h={16} size={15} base={0.86} anchor="middle" color={c('ink')} value={mil} />
      <Drums x={438} y={77.5} n={2} cw={13.5} h={17} wd={92} value={(f) => Number(rounds(f))} />
      <Word x={381} y={101} w={32} h={21} t="装填" on={loaded} size={11} font="jp" off={c('housing-2')} offInk={g('black', 0.34)} />
      <Word x={417} y={101} w={32} h={21} t="照準" on={laid} size={11} font="jp" off={c('housing-2')} offInk={g('black', 0.34)} />
      <Word x={453} y={101} w={32} h={21} t="安全" on={(f) => !loaded(f)} tone="warn" size={11} font="jp" off={c('housing-2')} offInk={g('black', 0.34)} />
      {/* the breech, the gun from the side, the gunner's grips */}
      <Breech x={258} y={138} w={118} />
      <GunSide id={ID} x={272} y={185} r={42} k={1.3} size={6.6} ink={c('ink', 0.9)} color={c('steel')} />
      <Figure x={328} y={177} w={48} h={16} size={14} base={0.84} color={c('ink')} value={(f) => `${signed(elevation(f), 1)}°`} />
      <Face><path d="M398,206L402,166H466L470,206Z" fill="url(#t16-ivory)" stroke={g('black', 0.5)} strokeWidth={0.9} /><rect x={420} y={174} width={28} height={15} rx={2} fill={c('lcd-bed')} /><Screws at={[[406, 171], [462, 171], [404, 200], [464, 200]]} r={1.7} /><Letter x={434} y={185} size={8} font="jp" color={c('live-2')}>砲手</Letter></Face>
      {[-1, 1].map((m) => (
        <Moving
          key={m} x={434 + m * 43 - 13} y={138} w={26} h={62} view="-13 -46 26 62" style={{ transformOrigin: '50% 74%' }}
          at={(f) => { const [a, b] = slew(f); return `rotate(${Math.round(a * 22)}deg) scaleY(${1 - Math.round(b * 6) / 50})`; }}
        >
          <path d="M-7,-30Q-9,-44 0,-45Q9,-44 8,-32L6,6Q0,11 -6,6Z" fill={c('grip')} stroke={g('black')} strokeWidth={0.9} /><path d="M-4,-26Q-5,-38 -1,-41" fill="none" stroke={g('white', 0.3)} strokeWidth={1.5} strokeLinecap="round" />
          <circle cx={0} cy={-37} r={3} fill={c(m > 0 ? 'stop' : 'grip-2')} stroke={g('black', 0.7)} strokeWidth={0.6} />
        </Moving>
      ))}
    </>
  );
}

export const Type16 = ({ touch }: ClusterProps) =>
  touch ? (
    <Board w={228} h={118}>
      <Face>
        <Defs /><path d={box(0.5, 0.5, 227, 117, 8)} fill="url(#t16-wall)" stroke={g('black', 0.6)} strokeWidth={1.2} />
        <rect x={117} y={7} width={104} height={104} rx={4} fill="url(#t16-hood)" stroke={g('black')} strokeWidth={1} />
        <Letter x={215} y={66} size={10.5} anchor="end" color={c('ink', 0.85)}>km/h</Letter>
        <rect x={122} y={73} width={94} height={6} fill={g('white', 0.14)} /><rect x={122 + 94 * 0.92} y={73} width={94 * 0.08} height={6} fill={c('stop')} />
        <Letter x={123} y={106} size={8.4} font="jp" anchor="start" color={c('ink', 0.75)}>残弾</Letter>
      </Face>
      <Mils x={59} y={59} r={55} />
      <Figure x={119} y={10} w={96} h={42} size={50} base={0.93} wd={92} wt={650} color={c('ink')} value={kmh} />
      <Figure x={122} y={52} w={40} h={16} size={15} base={0.86} anchor="start" color={c('live')} wt={700} value={gear} />
      <Bar x={122} y={73} w={94} h={6} value={(f) => f.hud.rpm / 2280} color={c('needle')} steps={94} />
      <Figure x={142} y={95} w={20} h={12} size={12} base={0.84} anchor="start" value={rounds} />
      <Word x={166} y={84} w={50} h={11} t="装填" on={loaded} size={8.6} font="jp" />
      <Word x={166} y={97} w={50} h={11} t="照準" on={laid} size={8.6} font="jp" />
      <Figure x={122} y={83} w={40} h={12} size={11} base={0.84} anchor="start" value={(f) => `${range(f)} m`} />
    </Board>
  ) : <Full />;
