import { c, Board, Face, Figure, Graduation, Lamp, Letter, Moving, Needle, Numerals, Region, Still } from '../kit';
import { angleOf, arc, marks } from '../scale';
import { SU_EGT, SU_KMH, SU_RPM } from '../dials';
import type { ClusterProps } from '../parts';
import { box, g, Shade, Spot } from '../cars/console';
import { braking, Caption, Compact, deg, Glass, HeadingTape, kmh, mach, metres, n2, Rivets, Rudders, Throttles } from './cockpit';

/**
 * The Su-47 "01": no picture of its panel was to be found, so it is the family's, the Su-27's: turquoise paint with the
 * white stripe down the middle, round black dials in metric units and Russian, the grey head of the stick over its black
 * grip, the seat's two red loops. The first of the type had its stick in the middle, as here (docs/METERS.md).
 */
export const Defs = () => (
  <defs>
    <Shade id="su-wall" stops={[[0, c('panel-2')], [0.16, c('panel')], [1, c('panel-3')]]} />
    <Shade id="su-case" stops={[[0, c('case-2')], [0.09, c('case')], [1, c('case')]]} />
    <Shade id="su-hood" stops={[[0, c('hood-2')], [0.5, c('hood')], [1, g('black')]]} />
    <Shade id="su-head" box={[-16, -76, 12, -46]} stops={[[0, c('head-2')], [0.5, c('head')], [1, c('head-3')]]} />
    <Shade id="su-lever" flat stops={[[0, c('head-3')], [0.3, c('head')], [0.75, c('head')], [1, c('head-3')]]} />
    <Shade id="su-grip" flat stops={[[0, c('grip')], [0.35, c('grip-2')], [0.8, c('grip')], [1, g('black')]]} />
    <Spot id="su-face" stops={[[0, c('face-2')], [0.8, c('face')], [1, g('black')]]} />
    <Spot id="su-lens" stops={[[0, c('lens-2')], [0.5, c('lens')], [1, c('lens', 0.1)]]} />
    <Shade id="su-glare" box={[-60, -100, 40, 60]} stops={[[0, g('white', 0.17)], [0.44, g('white', 0.03)], [0.45, g('white', 0)], [1, g('white', 0)]]} />
    <pattern id="su-knurl" width={3} height={3} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0,0H3M0,0V3" stroke={g('white', 0.16)} strokeWidth={0.7} /></pattern>
  </defs>
);
const ru = { font: 'jp' as const, wt: 700 };

/** a round instrument, radius 100 round (0, 0), its thick ring screwed to the panel */
const Bezel = ({ screws = true }: { screws?: boolean }) => (
  <>
    {screws && <Rivets at={[[-86, -86], [86, -86], [-86, 86], [86, 86]]} r={8.5} />}
    <circle r={110} fill={c('case')} stroke={g('black', 0.9)} strokeWidth={2} />
    <circle r={106} fill="none" stroke={g('white', 0.16)} strokeWidth={2} />
    <circle r={99} fill="url(#su-face)" stroke={g('black')} strokeWidth={3} />
  </>
);
const Shine = () => <Face><circle r={97} fill="url(#su-glare)" /></Face>;
/** the family's needle: a broad white bar with a slit in it */
const Arrow = ({ len, tail = 26 }: { len: number; tail?: number }) => (
  <g>
    <path d={`M-6,${tail}V-${len - 26}L-7,-${len - 24}L0,-${len}L7,-${len - 24}L6,-${len - 26}V${tail}Z`} fill={c('needle')} stroke={g('black', 0.75)} strokeWidth={0.8} />
    <path d={`M0,-14V-${len - 34}`} stroke={g('black', 0.85)} strokeWidth={2} />
  </g>
);

/** the speed (×100 km/h), the Mach number in the window of the inner disc */
const Speed = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <Region x={x - r} y={y - r} w={2 * r} h={2 * r} of={[-112, -112, 224, 224]}>
    <Face>
      <Bezel />
      <Graduation scale={SU_KMH} steps={[[0.1, 85, 95, 2.2], [0.5, 82, 95, 3.4], [1, 78, 95, 5]]} from={1} to={5} />
      <Graduation scale={SU_KMH} steps={[[0.2, 85, 95, 2.2], [1, 78, 95, 5]]} from={5} to={16} />
      <Numerals r={64} at={marks(SU_KMH, 1).filter(({ v }) => v > 0 && (v <= 6 || v % 2 === 0))} text={String} size={21} wt={600} wd={84} />
      <g transform={`rotate(${angleOf(SU_KMH, 7.3)})`}><path d="M-5,-96h10l-5,16Z" fill={c('stop')} /></g>
      <circle r={48} fill={c('case')} stroke={g('black')} strokeWidth={2} />
      <circle r={46} fill="none" stroke={g('white', 0.12)} strokeWidth={1.2} />
      <Letter x={0} y={-22} size={12} {...ru}>М</Letter>
    </Face>
    <Needle r={92} w={18} scale={SU_KMH} value={(f) => f.hud.speedKmh / 100} over={6}><Arrow len={90} tail={0} /></Needle>
    <Face>
      <circle r={30} fill={c('case')} stroke={g('white', 0.14)} strokeWidth={1.2} />
      <rect x={-27} y={-13} width={54} height={26} rx={3} fill={g('black')} stroke={c('ink', 0.45)} strokeWidth={1.2} />
    </Face>
    <Figure x={-27} y={-12} w={54} h={24} size={23} base={0.85} anchor="middle" wt={600} wd={84} value={(f) => mach(f).toFixed(2).replace('.', ',')} />
    <Shine />
  </Region>
);

/** the rev counter for both engines (×10 %) */
const Revs = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <Region x={x - r} y={y - r} w={2 * r} h={2 * r} of={[-112, -112, 224, 224]}>
    <Face>
      <Bezel />
      <Graduation scale={SU_RPM} steps={[[0.1, 86, 95, 1.8], [0.5, 83, 95, 3], [1, 76, 95, 5]]} />
      <path d={arc(0, 0, 90, angleOf(SU_RPM, 10.1), angleOf(SU_RPM, 11))} fill="none" stroke={c('stop')} strokeWidth={8} />
      <Numerals r={60} at={marks(SU_RPM, 2, 2)} text={String} size={25} wt={600} wd={86} />
      <Letter x={0} y={-22} size={13} {...ru} wt={500}>n</Letter>
      <Letter x={0} y={34} size={11} {...ru} wt={500}>×10 %</Letter>
    </Face>
    <Needle r={92} w={18} scale={SU_RPM} value={(f) => n2(f) / 10} over={3}><Arrow len={90} tail={26} /></Needle>
    <Face><circle r={10} fill={c('case-2')} stroke={g('black')} strokeWidth={1.4} /></Face>
    <Shine />
  </Region>
);

/** the gas temperature of one engine (×100 °C): the simulation has none, the needle stands */
const Gas = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <Region x={x - r} y={y - r} w={2 * r} h={2 * r} of={[-112, -112, 224, 224]}>
    <Face>
      <Bezel screws={false} />
      <Graduation scale={SU_EGT} steps={[[0.5, 74, 86, 3], [1, 68, 86, 6]]} />
      <path d={arc(0, 0, 95, 45, 134)} fill="none" stroke={c('stop')} strokeWidth={8} />
      <path d={arc(0, 0, 95, -20, -14)} fill="none" stroke={c('band')} strokeWidth={8} />
      <Numerals r={48} at={marks(SU_EGT, 2, 2)} text={String} size={23} wt={600} wd={80} />
      <circle cx={0} cy={58} r={24} fill="none" stroke={c('ink', 0.8)} strokeWidth={2.4} />
      {Array.from({ length: 10 }, (_, i) => <path key={i} d="M0,-22V-15" transform={`translate(0 58) rotate(${i * 36})`} stroke={c('ink', 0.8)} strokeWidth={2.4} />)}
      <path d="M0,58L8,46" stroke={c('needle')} strokeWidth={3} />
      <Still cx={0} cy={0} deg={angleOf(SU_EGT, 5.6)}><path d="M-6,16V-40L0,-82L6,-40V16Z" fill={c('needle')} stroke={g('black', 0.7)} strokeWidth={0.8} /></Still>
      <circle r={9} fill={c('case-2')} stroke={g('black')} strokeWidth={1.4} />
    </Face>
    <Shine />
  </Region>
);

/** the landing gear's indicator: the aircraft from ahead, a green lamp for each leg (down for the whole run) */
const Legs = ({ x, y }: { x: number; y: number }) => {
  const at = [-15, 0, 15];
  return (
    <>
      <Face>
        <path d={`M${x + 8},${y}H${x + 88}L${x + 96},${y + 8}V${y + 38}L${x + 88},${y + 46}H${x + 8}L${x},${y + 38}V${y + 8}Z`} fill="url(#su-case)" stroke={g('black')} strokeWidth={1} />
        <Letter x={x + 48} y={y + 9.5} size={6} {...ru}>ШАССИ</Letter>
        <g transform={`translate(${x + 48} ${y + 24})`} fill="none" stroke={c('ink')} strokeWidth={1.5} strokeLinejoin="round">
          <path d="M-42,1.5L-13,-1.5Q-7,-2.5 -4.5,-7.5Q0,-13 4.5,-7.5Q7,-2.5 13,-1.5L42,1.5M-42,1.5L-21,4.5V8H-9V4.5H-5V8H5V4.5H9V8H21V4.5L42,1.5" />
          <path d="M-11,-3L-14,-13M11,-3L14,-13" />
        </g>
        {at.map((k) => <rect key={k} x={x + 48 + k - 4.5} y={y + 34.5} width={9} height={7} rx={1} fill={c('cap')} stroke={g('black')} strokeWidth={0.7} />)}
      </Face>
      <Lamp x={x + 24} y={y + 30} w={48} h={16} on={() => true}>
        {at.map((k) => <g key={k}><rect x={x + 48 + k - 6.5} y={y + 32.5} width={13} height={11} rx={2.6} fill={c('go', 0.24)} /><rect x={x + 48 + k - 4.5} y={y + 34.5} width={9} height={7} rx={1} fill={c('go')} /></g>)}
      </Lamp>
    </>
  );
};

/** the sight's symbols: speed on the left and height on the right as figures on their lines, the heading above, the
 * aircraft banking against the marks that stand still */
const Symbols = ({ x, y }: { x: number; y: number }) => {
  const cx = x + 98, cy = y + 76, ink = c('hud');
  return (
    <>
      <HeadingTape x={cx - 51} y={y + 7} w={102} h={14} k={3} size={8.6} />
      <Face>
        <path d={`M${cx - 54},${y + 21.5}H${cx + 54}`} stroke={ink} strokeWidth={1.1} />
        <path d={`M${cx},${y + 23}l-3.4,5.4h6.8Z`} fill={ink} />
        <path d={`M${x + 10},${y + 58}h53M${x + 133},${y + 58}h53`} stroke={ink} strokeWidth={1.3} />
        {/* the bank marks */}
        {[-90, -60, -30, 30, 60, 90].map((a) => <path key={a} d="M0,30V35" transform={`translate(${cx} ${cy}) rotate(${-a})`} stroke={ink} strokeWidth={1.2} />)}
        <path d={`M${cx - 44},${cy}h7M${cx + 37},${cy}h7`} stroke={ink} strokeWidth={1.4} />
        <circle cx={cx} cy={cy} r={1.5} fill={ink} />
        <Letter x={x + 12} y={y + 119} size={8.6} anchor="start" color={ink} {...ru}>НАВ</Letter>
      </Face>
      <Figure x={x + 10} y={y + 33} w={53} h={24} size={24.5} base={0.88} color={ink} wt={600} wd={78} value={kmh} />
      <Figure x={x + 133} y={y + 33} w={53} h={24} size={24.5} base={0.88} color={ink} wt={600} wd={78} value={(f) => String(Math.round(metres(f)))} />
      {/* under the speed: which way it is changing */}
      <Moving x={x + 31} y={y + 60} w={10} h={8} at={(f) => `translateX(${Math.round(Math.max(-22, Math.min(22, f.d.gLong * 22)) * 10)}%)`}><path d={`M${x + 36},${y + 60.5}l-4,6.5h8Z`} fill={ink} /></Moving>
      <Moving
        x={cx - 34} y={cy - 34} w={68} h={68}
        at={(f) => `translateY(${Math.round((-Math.max(-8, Math.min(8, deg(f.d.pitch) * 2)) / 68) * 1000) / 10}%) rotate(${Math.round(deg(f.d.roll) * 4) / 4}deg)`}
      >
        <path d={`M${cx - 30},${cy}H${cx - 9}L${cx - 5},${cy + 6}L${cx},${cy}L${cx + 5},${cy + 6}L${cx + 9},${cy}H${cx + 30}M${cx},${cy - 3}V${cy - 11}`} fill="none" stroke={ink} strokeWidth={1.7} strokeLinejoin="round" />
      </Moving>
      <Figure x={x + 134} y={y + 110} w={52} h={11} size={9.6} base={0.82} color={ink} wt={600} font="jp" value={(f) => `М ${mach(f).toFixed(2).replace('.', ',')}`} />
      <Figure x={cx - 34} y={y + 110} w={68} h={11} size={8.6} base={0.82} anchor="middle" color={ink} wt={700} font="jp" value={(f) => (f.hud.afterburner > 0.02 ? 'ФОРСАЖ' : f.d.spool > 0.97 ? 'МАКСИМАЛ' : '')} />
    </>
  );
};

/** a throttle's handle: grey-blue, ribbed for the fingers, 22 × 36 round (0, 0) */
export const Lever = ({ k }: { k: -1 | 1 }) => (
  <g transform={`translate(${k * 13} 0)`}>
    <path d="M-10,-12Q-10,-19 -3,-19H3Q10,-19 10,-12V10Q11,18 4,19H-4Q-11,18 -10,10Z" fill="url(#su-lever)" stroke={g('black', 0.85)} strokeWidth={1} />
    <path d="M-7.6,-12Q-7.6,-16.6 -3,-16.6H3" fill="none" stroke={g('white', 0.75)} strokeWidth={1.1} strokeLinecap="round" />
    <rect x={-6.4} y={-1} width={12.8} height={15} rx={2} fill={c('grip')} />
    {[2, 5, 8, 11].map((y) => <path key={y} d={`M-5,${y}h10`} stroke={g('white', 0.24)} strokeWidth={0.9} />)}
    {k < 0 ? <><circle cx={0} cy={-8.5} r={4} fill={c('grip')} stroke={g('black')} strokeWidth={0.7} /><circle cx={-1} cy={-9.5} r={1.3} fill={g('white', 0.5)} /></> : <rect x={-4} y={-12} width={8} height={7} rx={1.6} fill={c('stop')} stroke={g('black', 0.8)} strokeWidth={0.7} />}
  </g>
);

/** the stick: the big grey-blue head with the red button and the trim's cone, the black scaled grip, the rubber boot */
export const Stick = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    {[17, 13.5, 10].map((r, i) => <ellipse key={r} cx={0} cy={-1 - i * 3.2} rx={r} ry={4.4} fill={c('grip')} stroke={g('white', 0.12)} strokeWidth={0.8} />)}
    <path d="M-4.6,-8L-5,-22H6L5.4,-8Z" fill="url(#su-lever)" stroke={g('black', 0.8)} strokeWidth={0.8} />
    <path d="M-7,-19C-10,-30 -9,-40 -7,-49H10C12,-40 11,-30 8,-19Z" fill="url(#su-grip)" stroke={g('black')} strokeWidth={0.9} /><path d="M-7,-19C-10,-30 -9,-40 -7,-49H10C12,-40 11,-30 8,-19Z" fill="url(#su-knurl)" />
    <path d="M9,-46l5.4,3v9l-5,2Z" fill={c('head-3')} stroke={g('black', 0.8)} strokeWidth={0.7} />
    <path d="M-23,-58Q-24,-68 -15,-70L4,-74Q15,-75 16,-64L13,-51Q3,-45 -8,-48L-19,-50Q-23,-52 -23,-58Z" fill="url(#su-head)" stroke={g('black', 0.85)} strokeWidth={1} />
    <path d="M-20.6,-60Q-20.6,-66.6 -14,-68L2,-71.4" fill="none" stroke={g('white', 0.8)} strokeWidth={1.2} strokeLinecap="round" />
    <circle cx={-5.5} cy={-65} r={4.6} fill={c('stop')} stroke={g('black', 0.8)} strokeWidth={0.8} /><circle cx={-6.8} cy={-66.4} r={1.5} fill={g('white', 0.75)} />
    <circle cx={7} cy={-66} r={5} fill={c('steel')} stroke={g('black', 0.7)} strokeWidth={0.8} /><circle cx={7} cy={-66} r={2.7} fill={c('head-3')} /><circle cx={6} cy={-67} r={1} fill={g('white', 0.9)} />
    <circle cx={-1} cy={-54.5} r={4} fill={c('grip')} stroke={g('black')} strokeWidth={0.7} /><circle cx={-1} cy={-54.5} r={2} fill={c('grip-2')} />
  </g>
);

/** one rudder pedal, 30 × 36: narrower at the heel */
export const pad = (
  <>
    <path d="M3,0.5H27Q29.5,0.5 29.5,3L27.5,33Q27.4,35.5 25,35.5H5Q2.6,35.5 2.5,33L0.5,3Q0.5,0.5 3,0.5Z" fill={c('pedal')} stroke={g('black', 0.8)} strokeWidth={0.8} />
    <path d="M3,2.4h24" stroke={g('white', 0.5)} strokeWidth={1} /><path d="M6,8h18M6.6,13h16.8M7,18h16M7.4,23h15.2M7.8,28h14.4" stroke={g('black', 0.6)} strokeWidth={2.2} strokeLinecap="round" />
  </>
);

const Full = () => (
  <Board w={620} h={184}>
    <Face>
      <Defs />
      <path d={box(0.5, 20, 619, 163.5, [16, 16, 7, 7])} fill="url(#su-wall)" stroke={g('black', 0.7)} strokeWidth={1} />
      {/* the stripe: the stick held against it brings the aircraft out of a spin */}
      <path d="M457,26V183" stroke={c('stripe')} strokeWidth={5} />
      <path d="M0.5,37Q0.5,20 16,20H604Q619.5,20 619.5,37V32Q619,28 606,28H14Q1,28 0.5,37Z" fill="url(#su-hood)" />
      <path d="M15,20.8H605" stroke={g('white', 0.3)} strokeWidth={0.9} />
      <Rivets at={[[405, 34], [508, 34], [405, 177], [508, 177], [199, 34], [199, 177]]} />
      {/* the throttles */}
      <rect x={6} y={33} width={88} height={146} rx={5} fill={g('black', 0.35)} stroke={g('black', 0.7)} strokeWidth={1} />
      <rect x={7} y={34} width={86} height={144} rx={4.4} fill="none" stroke={g('white', 0.16)} strokeWidth={0.8} />
      <Rivets at={[[11.5, 38.5], [88.5, 38.5], [11.5, 173.5], [88.5, 173.5]]} />
      <Letter x={50} y={42.5} size={6.6} {...ru}>РУД</Letter>
      <path d="M65,99.5h6" stroke={c('ink')} strokeWidth={1.4} />
      <Letter x={72.5} y={101.8} size={6} anchor="start" {...ru}>МАКС</Letter>
      <Letter x={72.5} y={74} size={6} anchor="start" {...ru} color={c('band')}>ФОРС</Letter>
      <Letter x={72.5} y={156.5} size={6} anchor="start" {...ru}>МГ</Letter>
      <path d="M68.5,66V96" stroke={c('band')} strokeWidth={1.8} /><path d="M68.5,103V157" stroke={c('ink', 0.5)} strokeWidth={1} />
    </Face>
    <Throttles slots={[24, 50]} y0={72} y1={153} grip={<><Lever k={-1} /><Lever k={1} /></>} gw={50} gh={46} />
    <Speed x={148} y={81} r={49} />
    <Legs x={100} y={134} />
    {/* the sight: a glass in a black frame, the gold of its lens at the foot */}
    <Face>
      <Glass id="su-glass" x={211} y={7} w={182} h={124} r={9} />
      <path d="M204,132L207,14Q208,2 220,2H384Q396,2 397,14L400,132ZM212,131H392L389,15Q388.4,8 382,8H222Q215.6,8 215,15Z" fillRule="evenodd" fill={c('hood')} />
      <path d="M207.6,13Q208.6,3.4 219,3.2H385Q395.4,3.4 396.4,13" fill="none" stroke={g('white', 0.26)} strokeWidth={0.9} />
      <ellipse cx={302} cy={131} rx={58} ry={15} fill="url(#su-lens)" />
    </Face>
    <Region x={204} y={4} w={196} h={126} of={[0, 0, 196, 126]} className="mt-cut"><Symbols x={0} y={0} /></Region>
    <Face>
      <rect x={204} y={131} width={196} height={50} rx={4} fill="url(#su-case)" stroke={g('black')} strokeWidth={1} />
      <Rivets at={[[209, 136], [395, 136], [209, 176], [395, 176]]} r={1.8} />
      <rect x={216} y={137} width={116} height={38} rx={2} fill={c('screen')} stroke={g('black')} strokeWidth={1.2} />
      <Letter x={329} y={171} size={8.4} anchor="end" color={c('hud', 0.9)} {...ru}>км/ч</Letter>
      <Letter x={364} y={142.5} size={5.6} {...ru}>ЯРКОСТЬ</Letter>
      <path d="M353.4,168A15,15 0 1 1 374.6,168" fill="none" stroke={c('ink', 0.8)} strokeWidth={0.9} />
      <g transform="translate(364 159) rotate(40)"><circle r={10} fill={c('grip')} stroke={g('black')} strokeWidth={0.9} /><circle r={7.8} fill={c('grip-3')} /><rect x={-2.2} y={-10} width={4.4} height={20} rx={2} fill={c('grip-2')} stroke={g('black', 0.6)} strokeWidth={0.5} /><path d="M0,-9.4v5.6" stroke={g('white')} strokeWidth={1.3} /></g>
      <Letter x={345} y={172.5} size={5} {...ru}>ДЕНЬ</Letter><Letter x={384.4} y={172.5} size={5} {...ru}>НОЧЬ</Letter>
    </Face>
    <Figure x={218} y={137} w={88} h={38} size={41} base={0.88} wt={650} wd={84} color={c('hud')} value={kmh} />
    <Revs x={457} y={74} r={42} />
    <Gas x={432} y={150} r={25} /><Gas x={482} y={150} r={25} />
    {/* captions, pedals, stick */}
    <Caption x={514} y={33} w={49} t="ФОРСАЖ" on={(f) => f.hud.afterburner > 0.02} size={6.4} jp />
    <Caption x={566} y={33} w={49} t="ТОРМОЗ" on={braking} tone="stop" size={6.4} jp />
    <Face>
      <path d={box(514, 49, 101, 130, 5)} fill={g('black', 0.66)} stroke={g('black')} strokeWidth={0.8} />
    </Face>
    <Rudders x={522} y={72} w={30} h={36} gap={25} pad={pad} />
    <Face>
      <Stick x={564} y={162} />
      {/* the ejection seat's handles */}
      {[-1, 1].map((k) => <g key={k} transform={`translate(${564 + k * 15} 168) rotate(${k * 24})`}><ellipse rx={13} ry={7} fill="none" stroke={g('black', 0.8)} strokeWidth={6.4} /><ellipse rx={13} ry={7} fill="none" stroke={c('stop')} strokeWidth={4.8} /><path d="M-10,-6.4Q0,-10 9,-6.6" fill="none" stroke={g('white', 0.6)} strokeWidth={1} strokeLinecap="round" /></g>)}
    </Face>
  </Board>
);

const frame = (
  <>
    <Defs />
    <path d={box(0.5, 0.5, 227, 117, 9)} fill="url(#su-wall)" stroke={c('hood')} strokeWidth={2} />
    <path d={box(5, 3.4, 218, 111, 8)} fill={c('hood')} />
    <Rivets at={[[3.6, 59], [224.4, 59]]} r={1.4} />
  </>
);

export const Su47 = ({ touch }: ClusterProps) =>
  touch ? <Compact frame={frame} unit="км/ч" jp comma dry="МАКС" wet="ФОРСАЖ" word={{ mach: 'М', rpm: 'ОБ. %', ab: 'ФОРС', brake: 'ТОРМ' }} /> : <Full />;
