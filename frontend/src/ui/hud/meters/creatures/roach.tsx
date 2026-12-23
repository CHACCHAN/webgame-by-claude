import { Fragment, useRef } from 'react';
import { motionOn } from '../../../motion';
import { c, Board, Carriage, Face, Glow, Graduation, Letter, Moving, Needle, Numerals, Pointer, Region, Segments, type Frame } from '../kit';
import { angleOf, marks, polar } from '../scale';
import { ROACH } from '../dials';
import type { ClusterProps } from '../parts';
import { box, g, kmh, Shade, Spot } from '../cars/console';

/**
 * The cockroach has no cluster to be modelled on, so it drives with what is lying about in a kitchen: a spring scale
 * weighs its speed (with the marks that matter to it: where a slipper still reaches, the Shinkansen, an airliner,
 * the speed of sound), the gas ring's flame is its throttle, its brake a slipper coming down, and it runs on a
 * chopping board, seen from where one sees them. The figures stand on a kitchen timer. (docs/METERS.md)
 */

/** a slipper in a hand reaches this fast (km/h): below it the timer says so */
const SLIPPER = 60;
const MARKS: { v: number; t: string; r: number; tone: string }[] = [
  { v: SLIPPER, t: 'スリッパ', r: 38, tone: 'stop' },
  { v: 320, t: '新幹線', r: 40, tone: 'train' },
  { v: 900, t: '旅客機', r: 40, tone: 'plane' },
  { v: 1215, t: '音速', r: 42, tone: 'stop' },
];
export const jp = { font: 'jp' as const, wt: 700 };
const press = (f: Frame) => Math.max(f.d.brake, f.d.handbrake || f.d.hold ? 1 : 0);

export const Defs = () => (
  <defs>
    <pattern id="rc-tile" width={22} height={22} patternUnits="userSpaceOnUse"><rect width={22} height={22} fill={c('grout')} /><rect x={0.8} y={0.8} width={20.4} height={20.4} rx={1.6} fill={c('tile')} /><path d="M2,19.4V3.4Q2,2 3.4,2H19" fill="none" stroke={g('white', 0.55)} strokeWidth={0.8} /></pattern>
    <Shade id="rc-dusk" stops={[[0, g('black', 0)], [1, g('black', 0.3)]]} />
    <Shade id="rc-steel" stops={[[0, c('steel-2')], [0.2, c('steel')], [1, c('steel-3')]]} />
    <Shade id="rc-enamel" flat stops={[[0, c('enamel-3')], [0.14, c('enamel')], [0.32, c('enamel-2')], [0.6, c('enamel')], [1, c('enamel-3')]]} />
    <Spot id="rc-dial" stops={[[0, c('dial')], [0.82, c('dial')], [1, c('dial-2')]]} />
    <Shade id="rc-wood" flat stops={[[0, c('wood-2')], [0.1, c('wood')], [0.9, c('wood')], [1, c('wood-2')]]} />
    <Shade id="rc-top" stops={[[0, c('stove-2')], [0.12, c('stove')], [1, c('stove')]]} />
    <Shade id="rc-case" stops={[[0, c('plastic')], [0.75, c('plastic')], [1, c('plastic-2')]]} />
    <Shade id="rc-lcd" stops={[[0, c('lcd-2')], [0.2, c('lcd')], [1, c('lcd')]]} />
    <Shade id="rc-shell" flat stops={[[0, c('shell-3')], [0.3, c('shell-2')], [0.48, c('shell')], [0.52, c('shell-3')], [0.72, c('shell-2')], [1, c('shell-3')]]} />
    <Shade id="rc-slip" flat stops={[[0, c('slipper-2')], [0.3, c('slipper')], [0.75, c('slipper')], [1, c('slipper-2')]]} />
    <Shade id="rc-flame" stops={[[0, c('flame-2')], [0.55, c('flame')], [1, c('flame', 0.15)]]} />
  </defs>
);

/** the spring scale's dial, radius 100 round (0, 0) */
const Dial = () => (
  <>
    <Face>
      <circle r={99} fill="url(#rc-dial)" stroke={g('black', 0.5)} strokeWidth={1} />
      <Graduation scale={ROACH} steps={[[20, 87, 94, 1.1], [100, 82, 94, 2.4]]} to={1240} color={c('print')} />
      <Numerals r={67} at={marks(ROACH, 200, 0, 800)} text={String} size={16.5} wt={650} wd={82} color={c('print')} />
      <Numerals r={62} at={marks(ROACH, 200, 1000)} text={String} size={16.5} wt={650} wd={72} color={c('print')} />
      <Letter x={0} y={-33} size={9} {...jp} color={c('print')}>六本脚計量器</Letter>
      <Letter x={0} y={50} size={10.5} wt={700} color={c('print')}>km/h</Letter>
      <Letter x={0} y={63} size={6.8} {...jp} wt={500} color={c('print', 0.75)}>ひょう量 1200</Letter>
      <Letter x={0} y={72} size={6.8} {...jp} wt={500} color={c('print', 0.75)}>目量 20</Letter>
      {/* the marks that matter to it */}
      {MARKS.map(({ v, t, r, tone }) => {
        const a = angleOf(ROACH, v), [x, y] = polar(0, 0, r, a);
        return (
          <g key={t}>
            <g transform={`rotate(${a})`}><path d="M0,-81l-4,7h8Z" fill={c(tone)} /></g>
            <Letter x={x + (a < 0 ? 7 : -7)} y={y + 3} size={8.4} {...jp} color={c(tone)}>{t}</Letter>
          </g>
        );
      })}
    </Face>
    <Needle r={90} w={20} scale={ROACH} value={(f) => f.hud.speedKmh} over={3}>
      <path d="M1.6,18V0L2.4,-84" fill="none" stroke={g('black', 0.2)} strokeWidth={4} />
      <Pointer len={88} tail={20} w0={6} w1={1.2} color={c('needle')} />
      <circle cy={20} r={5} fill={c('needle')} />
    </Needle>
    <Face><circle r={8} fill="url(#rc-steel)" stroke={g('black', 0.6)} strokeWidth={0.9} /><circle cx={-2} cy={-2.4} r={2} fill={g('white', 0.8)} /></Face>
  </>
);

/** the ground passing under the legs, in the picture's units: slower than the real thing as it gets faster, or the
 * grain would stand still in the eye */
function useRun() {
  const s = useRef({ at: 0, run: 0 });
  return (f: Frame) => {
    const k = s.current;
    if (k.at !== f.now) {
      const dt = Math.min(0.1, k.at ? (f.now - k.at) / 1000 : 0), v = f.hud.speedKmh / 3.6;
      k.at = f.now;
      k.run += v < 0.2 ? 0 : 74 * Math.sqrt(v) * dt;
    }
    return k.run;
  };
}

const LEG = {
  front: 'M8,-13L19,-19L22,-33L26,-39',
  middle: 'M9,-5L24,-8L34,4L40,8',
  hind: 'M8,4L22,13L29,31L34,38',
};
const Leg = ({ d, side }: { d: string; side: 1 | -1 }) => (
  <g transform={`scale(${side} 1)`} fill="none" strokeLinejoin="round" strokeLinecap="round">
    <path d={d} stroke={g('black', 0.55)} strokeWidth={4.4} /><path d={d} stroke={c('leg')} strokeWidth={2.8} />
  </g>
);

/** the driver itself from above: it turns with the steering, its legs run with the ground, its feelers feel ahead */
export const Bug = () => {
  const run = useRun();
  const gait = (f: Frame, k: 1 | -1) => `translateY(${Math.round(k * Math.sin(run(f) * 0.13) * 4 * 10) / 10}%)`;
  const feel = (f: Frame, side: 1 | -1) => {
    const idle = motionOn() ? Math.sin(f.now / 210 + side) * 3 + Math.sin(f.now / 83 + side * 2) * 1.4 : 0;
    // laid back by the wind of its own running
    return `rotate(${Math.round((f.d.steer * 16 + idle + side * Math.min(24, f.hud.speedKmh / 24)) * 2) / 2}deg)`;
  };
  return (
    <Carriage x={-46} y={-70} w={92} h={120} of={[-46, -70, 92, 120]} at={(f) => `rotate(${Math.round(f.d.steer * 20)}deg)`} style={{ transformOrigin: '50% 58%' }}>
      {([1, -1] as const).map((k) => (
        <Moving key={k} x={-46} y={-46} w={92} h={92} at={(f) => gait(f, k)}>
          <Leg d={LEG.front} side={k} /><Leg d={LEG.middle} side={k === 1 ? -1 : 1} /><Leg d={LEG.hind} side={k} />
        </Moving>
      ))}
      {([1, -1] as const).map((k) => (
        <Moving key={k} x={k > 0 ? 2 : -46} y={-70} w={44} h={44} style={{ transformOrigin: k > 0 ? '2% 98%' : '98% 98%' }} at={(f) => feel(f, k)}>
          <path d={`M${k * 3},-27C${k * 7},-44 ${k * 17},-54 ${k * 34},-64`} fill="none" stroke={c('leg')} strokeWidth={1.5} strokeLinecap="round" />
        </Moving>
      ))}
      {/* the hind wings, out in flight */}
      <Glow x={-46} y={-30} w={92} h={76} level={(f) => f.d.wings}>
        {[1, -1].map((k) => <g key={k} transform={`scale(${k} 1)`}><path d="M6,-9C24,-24 44,-18 45,-6C46,14 34,33 16,35C10,24 8,8 6,-9Z" fill={c('wing', 0.72)} stroke={c('shell-3')} strokeWidth={0.8} /><path d="M7,-8L43,-14M8,-6L45,2M9,-3L42,16M10,2L32,28M10,8L19,34" stroke={c('shell-3', 0.7)} strokeWidth={0.7} /></g>)}
      </Glow>
      <Face>
        {/* tail feelers, abdomen */}
        <path d="M-4,33Q-7,40 -11,43M4,33Q7,40 11,43" fill="none" stroke={c('leg')} strokeWidth={2.2} strokeLinecap="round" />
        <path d="M0,-12C11,-12 14,0 13,14C12,27 7,36 0,37C-7,36 -12,27 -13,14C-14,0 -11,-12 0,-12Z" fill={c('shell-3')} stroke={g('black', 0.6)} strokeWidth={0.8} />
        {[4, 11, 18, 25, 31].map((y) => <path key={y} d={`M${-12 + y * 0.12},${y}Q0,${y + 4} ${12 - y * 0.12},${y}`} fill="none" stroke={g('black', 0.45)} strokeWidth={0.8} />)}
      </Face>
      {/* the wing cases: shut over the back, swung out in flight */}
      {([1, -1] as const).map((k) => (
        <Moving key={k} x={k > 0 ? -2 : -15} y={-14} w={17} h={54} style={{ transformOrigin: k > 0 ? '26% 6%' : '74% 6%' }} at={(f) => `rotate(${Math.round(-k * 78 * f.d.wings)}deg)`}>
          <path d={k > 0 ? 'M0,-12C11,-12 14.5,0 14,14C13,28 7,37 1,38.5L-1,30Z' : 'M0,-12C-11,-12 -14.5,0 -14,14C-13,28 -7,37 -1,38.5L1,30Z'} fill="url(#rc-shell)" stroke={g('black', 0.6)} strokeWidth={0.8} />
          <path d={`M${k * 5},-8C${k * 8},4 ${k * 8},18 ${k * 5},31M${k * 2.4},-6C${k * 3.6},8 ${k * 3.6},20 ${k * 2.4},33`} fill="none" stroke={g('black', 0.28)} strokeWidth={0.8} />
          <path d={`M${k * 9.4},-5C${k * 11.4},2 ${k * 11.6},10 ${k * 10.6},17`} fill="none" stroke={g('white', 0.5)} strokeWidth={1.4} strokeLinecap="round" />
        </Moving>
      ))}
      <Face>
        {/* head, eyes, the shield behind them with its pale rim */}
        <ellipse cx={0} cy={-26} rx={7} ry={5} fill={c('shell-3')} stroke={g('black', 0.7)} strokeWidth={0.7} />
        <ellipse cx={-5.4} cy={-26} rx={2} ry={3} fill={g('black')} /><ellipse cx={5.4} cy={-26} rx={2} ry={3} fill={g('black')} />
        <circle cx={-5.9} cy={-27.2} r={0.8} fill={g('white', 0.85)} /><circle cx={4.9} cy={-27.2} r={0.8} fill={g('white', 0.85)} />
        <path d="M0,-25.5C9,-25.5 14.5,-19 13.5,-13C12.6,-8 6,-6.6 0,-6.6C-6,-6.6 -12.6,-8 -13.5,-13C-14.5,-19 -9,-25.5 0,-25.5Z" fill={c('rim')} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <path d="M0,-23.6C6,-23.4 10,-18.6 9.4,-14C8.8,-10 4,-9 0,-9C-4,-9 -8.8,-10 -9.4,-14C-10,-18.6 -6,-23.4 0,-23.6Z" fill={c('shell-2')} />
        <path d="M-6,-20.6Q-2.6,-23 1,-22.6" fill="none" stroke={g('white', 0.7)} strokeWidth={1.4} strokeLinecap="round" />
      </Face>
    </Carriage>
  );
};

/** the chopping board's grain runs back under the legs; at speed it draws out into lines */
const GRAIN = 64;
export const Ground = () => {
  const run = useRun(), h = 128 + GRAIN;
  return (
    <Carriage x={0} y={-GRAIN} w={108} h={h} of={[0, -GRAIN, 108, h]} at={(f) => `translateY(${Math.round((((run(f) % GRAIN) / h) * 100) * 10) / 10}%)`}>
      <Face>
        {Array.from({ length: h / GRAIN }, (_, i) => (
          <g key={i} transform={`translate(0 ${(i - 1) * GRAIN})`} fill="none" stroke={c('grain')} strokeLinecap="round">
            <path d="M8,4v22M17,30v26M29,8v14M41,38v20M56,2v18M69,26v24M83,6v20M94,36v22M101,10v14" strokeWidth={1.3} />
            <path d="M62,40q4,5 0,10q-4,-5 0,-10Z" strokeWidth={1} />
            <path d="M22,2l5,3M76,54l7,-3M47,26l6,2" stroke={g('black', 0.22)} strokeWidth={0.9} />
          </g>
        ))}
      </Face>
      <Glow x={0} y={-GRAIN} w={108} h={h} level={(f) => (f.hud.speedKmh - 160) / 700}>
        <path d={[7, 16, 25, 84, 93, 101].map((x, i) => `M${x},${-GRAIN - (i % 3) * 21}V128`).join('')} stroke={g('white', 0.55)} strokeWidth={2.2} strokeDasharray="44 20" />
      </Glow>
    </Carriage>
  );
};
/** the slipper in somebody's hand: it comes down as the brake goes on. `rest`: how far off it waits (% of its length) */
export const Slipper = ({ rest = 100 }: { rest?: number }) => (
  <Moving x={24} y={-40} w={60} h={104} view="24 -62 60 104" at={(f) => `translateY(${Math.round((1 - press(f)) ** 1.5 * -rest)}%)`}>
    <path d="M58,-58C74,-58 80,-46 79,-28C78,-8 82,6 80,22C78,38 68,44 58,44C48,44 38,38 36,22C34,6 38,-8 37,-28C36,-46 42,-58 58,-58Z" transform="translate(3 4)" fill={g('black', 0.28)} />
    <path d="M54,-60C70,-60 76,-48 75,-30C74,-10 78,4 76,20C74,36 64,41 54,41C44,41 34,36 32,20C30,4 34,-10 33,-30C32,-48 38,-60 54,-60Z" fill={c('sole')} stroke={g('black', 0.6)} strokeWidth={0.9} />
    <path d="M32.2,-1C38,-8 70,-8 75.8,-1C77,8 77,14 76,20C74,36 64,41 54,41C44,41 34,36 32,20C31,14 31,8 32.2,-1Z" fill="url(#rc-slip)" stroke={g('black', 0.65)} strokeWidth={1} />
    <path d="M34.4,3C41,-3.4 67,-3.4 73.6,3" fill="none" stroke={g('white', 0.4)} strokeWidth={1.2} strokeLinecap="round" />
    <Letter x={54} y={20} size={11} font="name" wt={800} color={c('gold')}>来客用</Letter>
  </Moving>
);
const Chopping = ({ x, y }: { x: number; y: number }) => (
  <>
    <Face>
      <path d={box(x + 2, y + 3, 118, 138, 12)} fill={g('black', 0.3)} />
      <path d={box(x, y, 118, 138, 12)} fill="url(#rc-wood)" stroke={c('wood-3')} strokeWidth={1.2} />
      <path d={`M${x + 8},${y + 1.6}H${x + 110}`} stroke={g('white', 0.6)} strokeWidth={1} strokeLinecap="round" />
    </Face>
    <Region x={x + 5} y={y + 5} w={108} h={128} of={[0, 0, 108, 128]} className="mt-cut">
      <Ground />
      <Region x={0} y={0} w={108} h={128} of={[-54, -80, 108, 128]}>
        <Face><ellipse cx={3} cy={12} rx={20} ry={30} fill={g('black', 0.16)} /></Face>
        <Bug />
      </Region>
      <Slipper />
    </Region>
    <Face><circle cx={x + 107} cy={y + 11} r={4.4} fill={g('black', 0.6)} stroke={c('wood-3')} strokeWidth={1.2} /></Face>
  </>
);

/** the gas ring: the flame is as high as the throttle is open, and the tap under it stands accordingly */
const FLAMES = 12;
export const Stove = ({ x, y }: { x: number; y: number }) => {
  const cx = x + 52, cy = y + 47;
  const flame = <path d="M0,-17C4.6,-22 4.2,-28 0,-37C-4.2,-28 -4.6,-22 0,-17Z" fill="url(#rc-flame)" />;
  return (
    <>
      <Face>
        <path d={box(x + 1, y + 3, 104, 126, 7)} fill={g('black', 0.3)} />
        <path d={box(x, y, 104, 126, 7)} fill="url(#rc-top)" stroke={g('black', 0.8)} strokeWidth={1} />
        <path d={`M${x + 6},${y + 1.4}h92`} stroke={g('white', 0.4)} strokeWidth={1} />
        <circle cx={cx} cy={cy} r={40} fill={c('stove-3')} stroke={g('black', 0.7)} strokeWidth={1} />
        <circle cx={cx} cy={cy} r={40} fill="none" stroke={g('white', 0.14)} strokeWidth={1} />
      </Face>
      <Glow x={cx - 42} y={cy - 42} w={84} h={84} level={(f) => (f.d.throttle > 0.02 ? 0.55 + 0.45 * f.d.throttle : 0)}>
        <circle cx={cx} cy={cy} r={33} fill={c('flame', 0.3)} />
      </Glow>
      <Region x={cx - 42} y={cy - 42} w={84} h={84} of={[-42, -42, 84, 84]}>
        <Carriage x={-42} y={-42} w={84} h={84} of={[-42, -42, 84, 84]} at={(f) => `scale(${f.d.throttle > 0.02 ? Math.round((0.62 + 0.46 * f.d.throttle) * 50) / 50 : 0})`}>
          <Face>{Array.from({ length: FLAMES }, (_, i) => <g key={i} transform={`rotate(${(i * 360) / FLAMES})`}>{flame}</g>)}</Face>
        </Carriage>
        <Face>
          <circle r={17} fill={c('stove')} stroke={g('white', 0.28)} strokeWidth={1.4} />
          {Array.from({ length: FLAMES * 2 }, (_, i) => <path key={i} d="M0,-13V-16" transform={`rotate(${(i * 180) / FLAMES})`} stroke={g('white', 0.3)} strokeWidth={1} />)}
          <circle r={8} fill="url(#rc-steel)" stroke={g('black', 0.7)} strokeWidth={0.8} />
          {/* the pot's rest */}
          {[45, 135, 225, 315].map((a) => <g key={a} transform={`rotate(${a})`}><path d="M0,-20V-40" stroke={g('black')} strokeWidth={5.4} strokeLinecap="round" /><path d="M-1,-21V-39.4" stroke={g('white', 0.3)} strokeWidth={1.2} strokeLinecap="round" /></g>)}
        </Face>
      </Region>
      <Face>
        <Letter x={cx - 26} y={y + 118} size={7.6} {...jp} color={c('ink')}>止</Letter>
        <Letter x={cx - 24} y={y + 99} size={7} {...jp} color={c('ink', 0.75)}>弱</Letter>
        <Letter x={cx + 25} y={y + 99} size={8.6} {...jp} color={c('stop')}>強</Letter>
        <circle cx={cx} cy={y + 109} r={15} fill={g('black', 0.55)} />
      </Face>
      <Moving x={cx - 14} y={y + 95} w={28} h={28} view="-14 -14 28 28" at={(f) => `rotate(${Math.round(-104 + 172 * f.d.throttle)}deg)`}>
        <circle r={13} fill="url(#rc-steel)" stroke={g('black', 0.8)} strokeWidth={0.9} /><circle r={10} fill="none" stroke={g('black', 0.25)} strokeWidth={0.8} />
        <rect x={-3.4} y={-13.4} width={6.8} height={26} rx={3} fill={c('steel')} stroke={g('black', 0.6)} strokeWidth={0.8} /><path d="M0,-12.4V-4" stroke={c('stop')} strokeWidth={2.4} strokeLinecap="round" />
      </Moving>
    </>
  );
};

/** the words on the timer's display, there when they hold */
const WORDS: [string, number, (f: Frame) => boolean][] = [
  ['スリッパ圏内', 45, (f) => f.hud.speedKmh < SLIPPER],
  ['飛行中', 26, (f) => f.d.wings > 0.05],
  ['油ですべる', 38, (f) => f.d.skid > 0.35 || f.d.spin > 0.35],
  ['電気がついた', 44, (f) => f.d.lamps > 0],
];
const Words = ({ x, y, size = 6.8, only = WORDS }: { x: number; y: number; size?: number; only?: typeof WORDS }) => {
  let at = x;
  return (
    <>
      {only.map(([t, w, on]) => {
        const x0 = at, wd = (w * size) / 6.8;
        at += wd + 1.4;
        const word = (color: string) => <Letter x={x0 + wd / 2} y={y + size * 0.86} size={size} {...jp} color={color}>{t}</Letter>;
        return (
          <Fragment key={t}>
            <Face>{word(c('seg', 0.1))}</Face>
            <Glow x={x0} y={y} w={wd} h={size * 1.2} level={(f) => (f.check || on(f) ? 1 : 0)}>{word(c('seg'))}</Glow>
          </Fragment>
        );
      })}
    </>
  );
};

/** the kitchen timer: the speed where the minutes belong */
const Timer = ({ x, y }: { x: number; y: number }) => (
  <>
    <Face>
      <path d={box(x + 1, y + 3, 228, 78, 13)} fill={g('black', 0.32)} />
      <path d={box(x, y, 228, 78, 13)} fill="url(#rc-case)" stroke={g('black', 0.5)} strokeWidth={1} />
      <path d={`M${x + 12},${y + 2}h204`} stroke={g('white', 0.9)} strokeWidth={1.4} strokeLinecap="round" />
      <path d={box(x + 8, y + 7, 164, 64, 6)} fill="url(#rc-lcd)" stroke={g('black', 0.6)} strokeWidth={1.6} />
      <Letter x={x + 165} y={y + 65} size={9.4} wt={700} anchor="end" color={c('seg')}>km/h</Letter>
      {[['分', 188], ['秒', 211]].map(([t, bx]) => <g key={t}><circle cx={x + Number(bx)} cy={y + 21} r={9.4} fill={c('button')} stroke={g('black', 0.45)} strokeWidth={0.8} /><path d={`M${x + Number(bx) - 5},${y + 15}q5,-3.4 10,0`} fill="none" stroke={g('white', 0.7)} strokeWidth={1} /><Letter x={x + Number(bx)} y={y + 24} size={7.6} {...jp} color={g('white')}>{t}</Letter></g>)}
      <rect x={x + 179} y={y + 38} width={41} height={30} rx={8} fill={c('stop')} stroke={g('black', 0.45)} strokeWidth={0.8} />
      <path d={`M${x + 185},${y + 40.6}h29`} stroke={g('white', 0.6)} strokeWidth={1.2} strokeLinecap="round" />
      <Letter x={x + 199.5} y={y + 51.5} size={6.6} {...jp} color={g('white')}>スタート</Letter><Letter x={x + 199.5} y={y + 61} size={6.6} {...jp} color={g('white')}>逃げる</Letter>
    </Face>
    <Words x={x + 11} y={y + 10.5} size={6.4} />
    <Segments x={x + 15} y={y + 22} n={4} cw={25} h={43} pitch={31} t={5.4} slant={5} color={c('seg')} ghost={c('seg', 0.07)} value={kmh} />
  </>
);

const Full = () => (
  <Board w={440} h={236}>
    <Face>
      <Defs />
      {/* the wall's tiles and the worktop */}
      <path d={box(0.5, 24, 439, 211.5, 10)} fill="url(#rc-tile)" /><path d={box(0.5, 24, 439, 211.5, 10)} fill="url(#rc-dusk)" stroke={g('black', 0.6)} strokeWidth={1} />
      <path d="M0.5,212H439.5V226Q439.5,235.5 430,235.5H10Q0.5,235.5 0.5,226Z" fill="url(#rc-steel)" stroke={g('black', 0.6)} strokeWidth={1} /><path d="M1,213.4H439" stroke={g('white', 0.8)} strokeWidth={1} />
      {/* the spring scale: its pan, its enamel body */}
      <ellipse cx={104} cy={229} rx={98} ry={5} fill={g('black', 0.4)} />
      <path d="M92,18H116V34H92Z" fill="url(#rc-steel)" stroke={g('black', 0.6)} strokeWidth={0.8} />
      <path d="M16,8H192Q190,20 170,20H38Q18,20 16,8Z" fill="url(#rc-steel)" stroke={g('black', 0.65)} strokeWidth={1} /><path d="M20,9.6H188" stroke={g('white', 0.9)} strokeWidth={1.2} />
      <path d="M36,32H172Q180,32 182,40L196,218Q196.6,228 187,228H21Q11.4,228 12,218L26,40Q28,32 36,32Z" fill="url(#rc-enamel)" stroke={g('black', 0.6)} strokeWidth={1} />
      <path d="M36,34.4H172" stroke={g('white', 0.85)} strokeWidth={1.4} strokeLinecap="round" />
      <circle cx={104} cy={132} r={87} fill="url(#rc-steel)" stroke={g('black', 0.6)} strokeWidth={1} />
      <circle cx={104} cy={132} r={82.6} fill={g('black', 0.6)} />
    </Face>
    <Region x={22} y={50} w={164} h={164} of={[-100, -100, 200, 200]}><Dial /></Region>
    <Chopping x={205} y={6} />
    <Stove x={329} y={18} />
    <Timer x={204} y={151} />
  </Board>
);

/** between a phone's controls: the scale's dial and the timer */
const Small = () => (
  <Board w={228} h={118}>
    <Face>
      <Defs />
      <path d={box(0.5, 0.5, 227, 117, 9)} fill="url(#rc-tile)" /><path d={box(0.5, 0.5, 227, 117, 9)} fill="url(#rc-dusk)" stroke={g('black', 0.6)} strokeWidth={1.4} />
      <circle cx={57} cy={59} r={55} fill="url(#rc-steel)" stroke={g('black', 0.6)} strokeWidth={1} />
      <path d={box(116, 6, 107, 78, 9)} fill="url(#rc-case)" stroke={g('black', 0.5)} strokeWidth={1} />
      <path d={box(120, 10, 99, 70, 5)} fill="url(#rc-lcd)" stroke={g('black', 0.6)} strokeWidth={1.4} />
      <Letter x={215} y={76} size={9.4} wt={700} anchor="end" color={c('seg')}>km/h</Letter>
      <rect x={116} y={89} width={107} height={23} rx={5} fill="url(#rc-top)" stroke={g('black', 0.7)} strokeWidth={1} />
      <Letter x={126} y={104} size={8} {...jp} color={c('ink')}>火</Letter>
    </Face>
    <Region x={5} y={7} w={104} h={104} of={[-100, -100, 200, 200]}><Dial /></Region>
    <Segments x={124} y={25} n={4} cw={17.6} h={36} pitch={22.4} t={4.2} slant={5} color={c('seg')} ghost={c('seg', 0.07)} value={kmh} />
    <Words x={124} y={13} size={8} only={[WORDS[0], WORDS[1]]} />
    {/* the flame in a row: its height is the throttle */}
    <Region x={136} y={91} w={82} h={20} of={[0, 0, 82, 20]} className="mt-cut">
      <Carriage x={0} y={0} w={82} h={20} of={[0, 0, 82, 20]} style={{ transformOrigin: '50% 100%' }} at={(f) => `scaleY(${f.d.throttle > 0.02 ? Math.round((0.3 + 0.7 * f.d.throttle) * 40) / 40 : 0})`}>
        <Face>{Array.from({ length: 9 }, (_, i) => <path key={i} transform={`translate(${5 + i * 9} 36.5)`} d="M0,-17C4.6,-22 4.2,-28 0,-35C-4.2,-28 -4.6,-22 0,-17Z" fill="url(#rc-flame)" />)}</Face>
      </Carriage>
    </Region>
    <Glow x={136} y={91} w={82} h={20} level={(f) => press(f)}><rect x={137} y={92} width={80} height={17} rx={3} fill="url(#rc-slip)" /><Letter x={177} y={104} size={8.6} font="name" wt={800} color={c('gold')}>スリッパ</Letter></Glow>
  </Board>
);

export const Roach = ({ touch }: ClusterProps) => (touch ? <Small /> : <Full />);
