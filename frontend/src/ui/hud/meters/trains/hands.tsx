import { useId, useMemo } from 'react';
import { c, Board, Face, Glow, Letter, Moving, type Frame } from '../kit';
import { notched, steps } from '../levers';
import type { Hands, Lever } from '../parts';
import { askOf, type Notches } from '../scale';
import { box, g, Shade, Spot } from '../cars/console';
import { lag, LEFT, LeftLever, TEE, TLever } from './cab';
import { BRAKE, Handle, K5, KL, POWER } from './express';
import { K209, K231, K233, K235 } from './jr';
import { K3, K5 as K50, K8, K9, KQ, tobu } from './private';

/**
 * A train's controls on a touch screen: its own master controller under the thumb, standing in the notch it is left in
 * (away from the driver it brakes, up to 非常; towards the driver it drives), the reverser and the horn's pedal over the
 * steering pad, and over the pad itself the route that is set: what steers a train is the points.
 */

// --------------------------------------------------------------------------------------------- the route

const ROUTES: [way: -1 | 0 | 1, d: string, tip: string][] = [
  [-1, 'M64,80C64,50 44,44 24,18', 'M16.5,8L32,12.6L21.4,24.2Z'],
  [0, 'M64,80V20', 'M64,5L72,18.6H56Z'],
  [1, 'M64,80C64,50 84,44 104,18', 'M111.5,8L96,12.6L106.6,24.2Z'],
];
const set = (f: Frame, way: number) => (way ? Math.max(0, f.d.steer * way) : 1 - Math.min(1, Math.abs(f.d.steer)));
/** the track plan before the train: rails on their sleepers, the route set lit in green */
const Route = () => (
  <Board w={128} h={82}>
    <Face>
      <rect x={1} y={1} width={126} height={80} rx={6} fill={c('mon')} stroke={c('mon-b', 0.5)} strokeWidth={1.4} />
      {ROUTES.map(([way, d]) => <path key={way} d={d} fill="none" stroke={g('white', 0.16)} strokeWidth={13} strokeDasharray="1.8 3.4" />)}
      {ROUTES.map(([way, d, tip]) => (
        <g key={way}><path d={d} fill="none" stroke={c('steel-2')} strokeWidth={7.4} /><path d={d} fill="none" stroke={c('mon')} strokeWidth={5} /><path d={tip} fill={g('white', 0.24)} /></g>
      ))}
    </Face>
    {ROUTES.map(([way, d, tip]) => (
      <Glow key={way} x={4} y={2} w={120} h={78} level={(f) => set(f, way)}>
        <path d={d} fill="none" stroke={c('go', 0.28)} strokeWidth={13} /><path d={d} fill="none" stroke={c('go')} strokeWidth={6} /><path d={tip} fill={c('go')} />
      </Glow>
    ))}
    {/* the train's front */}
    <Face>
      <path d="M53.5,80V65Q54,58.4 64,58Q74,58.4 74.5,65V80Z" fill={c('steel')} stroke={g('black', 0.7)} strokeWidth={1} />
      <path d="M56.4,64.6Q57,61.6 64,61.4T71.6,64.6V70.4H56.4Z" fill={g('black', 0.85)} />
      <path d="M57,74.6h4M67,74.6h4" stroke={c('lamp')} strokeWidth={2.6} strokeLinecap="round" />
    </Face>
  </Board>
);

// --------------------------------------------------------------------------------------------- reverser, horn

/** a train's direction can be changed at a standstill only: until then its plate is locked (km/h) */
const STANDING = 1.5;
/** the reverser, 前 or 後: a ball on its lever over the plate */
const Reverse = ({ at }: { at: () => number }) => {
  const id = useId();
  const hand = useMemo(() => lag(at, 0.05), [at]);
  return (
    <Board w={132} h={44}>
      <Face>
        <defs><Shade id={`${id}s`} stops={[[0, c('steel')], [1, c('steel-3')]]} /></defs>
        <rect x={1} y={3} width={130} height={38} rx={5} fill={c('plate')} stroke={g('white', 0.24)} strokeWidth={1} />
        <rect x={36} y={17} width={60} height={10} rx={5} fill={g('black')} stroke={g('white', 0.2)} strokeWidth={0.8} />
        {([['前', 18], ['後', 114]] as const).map(([t, x]) => <Letter key={t} x={x} y={29.4} size={20} font="jp" wt={700} color={c('mark', 0.5)}>{t}</Letter>)}
      </Face>
      {([['前', 18, 1, 'go'], ['後', 114, -1, 'mark-y']] as const).map(([t, x, way, tone]) => (
        <Glow key={t} x={x - 13} y={8} w={26} h={28} level={() => (at() === way ? 1 : 0)}>
          <rect x={x - 12} y={9} width={24} height={26} rx={3} fill={c(tone)} /><Letter x={x} y={29.4} size={20} font="jp" wt={700} color={g('black', 0.88)}>{t}</Letter>
        </Glow>
      ))}
      <Moving x={52} y={2} w={28} h={40} at={(f) => `translateX(${Math.round(-hand(f) * 860) / 10}%)`}>
        <defs><Spot id={id} at={[0.35, 0.3, 0.8]} stops={[[0, g('white', 0.75)], [0.25, c('grip-2')], [1, g('black')]]} /></defs>
        <circle cx={66} cy={23.6} r={12} fill={g('black', 0.5)} /><circle cx={66} cy={22} r={11.6} fill={`url(#${id})`} stroke={g('black', 0.85)} strokeWidth={0.9} />
      </Moving>
      {/* running: the reverser is locked */}
      <Glow x={0} y={2} w={132} h={40} level={(f) => (f.hud.speedKmh > STANDING ? 1 : 0)}>
        <rect x={1} y={3} width={130} height={38} rx={5} fill={g('black', 0.55)} />
        <g transform="translate(66 21)"><path d="M-5,-1V-5.6A5,5 0 0 1 5,-5.6V-1" fill="none" stroke={c('steel')} strokeWidth={2.6} /><rect x={-8.4} y={-1.6} width={16.8} height={12.4} rx={2} fill={c('steel')} /><path d="M0,2.4v4.6" stroke={g('black', 0.8)} strokeWidth={2} strokeLinecap="round" /></g>
      </Glow>
    </Board>
  );
};

/** the horn's pedal in the foot well, and what it gives */
const Horn = () => {
  const id = useId();
  return (
    <Board w={72} h={44}>
      <Face>
        <defs><Shade id={id} stops={[[0, c('steel')], [0.5, c('steel-2')], [1, c('steel-3')]]} /></defs>
        <path d="M6,42L10,34H42L46,42Z" fill={g('black', 0.6)} />
        <path d="M11,8Q11,5 14,5H38Q41,5 41,8L43.5,35Q43.6,38 40.6,38H11.4Q8.4,38 8.5,35Z" fill={`url(#${id})`} stroke={g('black', 0.65)} strokeWidth={1} />
        <path d="M13.4,11.5H38.6M13,17H39M12.6,22.5H39.4M12.2,28H39.8M11.8,33H40.2" stroke={g('black', 0.5)} strokeWidth={2.4} strokeLinecap="round" />
        <path d="M13,6.4H39" stroke={g('white', 0.7)} strokeWidth={1.1} strokeLinecap="round" />
        <path d="M50,17q3.4,4.6 0,9.4M55.6,12.6q6.4,9 0,18.2M61.2,8.4q9.6,13.2 0,26.6" fill="none" stroke={c('mark', 0.85)} strokeWidth={2.4} strokeLinecap="round" />
      </Face>
    </Board>
  );
};

// --------------------------------------------------------------------------------------------- controllers

/** both hands' T, brakes away from the driver: its grip stands a good way over the notch it is in */
const tee = (k: Notches, look: Omit<Parameters<typeof TLever>[0], 'x' | 'y' | 'k' | 'at'>): Lever => ({
  w: TEE.w, h: TEE.h, along: 'y', way: notched(steps(k), (n) => TEE.at(n, k) / TEE.h), grip: [-48 / TEE.h, -20 / TEE.h],
  draw: ({ at }) => <Board w={TEE.w} h={TEE.h}><TLever x={0} y={0} k={k} at={at} {...look} /></Board>,
});
/** the left hand's, brakes to the left; its grip leans out over the plate's right end */
const WIDE = LEFT.w + 30;
const left = (k: Notches): Lever => ({
  w: WIDE, h: LEFT.h, along: 'x', way: notched(steps(k), (n) => LEFT.at(n, k) / WIDE), grip: [-20 / WIDE, 36 / WIDE],
  draw: ({ at }) => <Board w={WIDE} h={LEFT.h}><LeftLever x={0} y={0} k={k} run={LEFT.run} size={1} at={at} /></Board>,
});

/** the E5's two handles: the lever's way in its drawing, 112 × (38 + `RUN`) */
const RUN = 170, TALL = RUN + 38;
/** `last`: the highest step; the brake's (`up`) stands at the top, the power's at the foot */
const handle = (last: number, up: boolean): Lever => ({
  w: 112, h: TALL, along: 'y', grip: [-0.055, 0.055],
  way: notched(Array.from({ length: last + 1 }, (_, i) => i), (v) => (26 + ((up ? last - v : v) * RUN) / last) / TALL),
  draw: ({ at }) => <Board w={112} h={TALL}><Handle x={0} y={0} run={RUN} side={up ? 'left' : 'right'} title={up ? '制動' : '力行'} steps={up ? BRAKE : POWER} at={() => (up ? last - at() : at())} /></Board>,
});

/** The L0 has no driver: the speed ordered from the control room, on a screen. */
const ORDER = { w: 170, h: 128, at: (n: number) => 16 + ((n + KL.brake + 1) * 138) / (KL.brake + 1 + KL.power) };
const Order = ({ at }: { at: () => number }) => {
  const all = steps(KL), id = useId();
  const hand = useMemo(() => lag(at, 0.05), [at]);
  const tone = (n: number) => (n < -KL.brake ? 'stop' : n < 0 ? 'brake' : n ? 'go' : 'off');
  const top = (n: number) => 78 - (n < 0 ? -n * 5.2 : n * 4.4);
  return (
    <Board w={ORDER.w} h={ORDER.h}>
      <Face>
        <defs><Shade id={id} stops={[[0, c('steel')], [0.5, c('steel-2')], [1, c('steel-3')]]} /></defs>
        <rect x={1} y={1} width={168} height={126} rx={6} fill={c('mon')} stroke={c('mon-b', 0.55)} strokeWidth={1.4} />
        <path d={box(1, 1, 168, 17, [6, 6, 0, 0])} fill={c('mon-a')} />
        <Letter x={8} y={13.4} size={10.4} font="jp" wt={700} anchor="start" color={c('mon-ink')}>速度指令</Letter>
        <Letter x={34} y={122} size={10} font="jp" color={c('mon-ink', 0.8)}>減速</Letter><Letter x={130} y={122} size={10} font="jp" color={c('mon-ink', 0.8)}>加速</Letter>
        {all.map((n) => <rect key={n} x={ORDER.at(n) - 2.9} y={n ? top(n) : 74} width={5.8} height={n ? 80 - top(n) : 6} rx={1} fill={c(tone(n), 0.24)} />)}
        <rect x={9} y={91} width={152} height={8} rx={4} fill={g('white', 0.12)} />
      </Face>
      {all.map((n) => (
        <Glow key={n} x={ORDER.at(n) - 4} y={20} w={8} h={62} level={() => { const v = at(); return n === v || (n < 0 && n > v) || (n > 0 && n < v) ? 1 : 0; }}>
          <rect x={ORDER.at(n) - 2.9} y={n ? top(n) : 74} width={5.8} height={n ? 80 - top(n) : 6} rx={1} fill={c(tone(n))} />
        </Glow>
      ))}
      {([['非常', -KL.brake - 1], ['保持', 0]] as const).map(([t, n]) => <Glow key={t} x={62} y={4} w={104} h={13} level={() => (at() === n ? 1 : 0)}><Letter x={162} y={13.4} size={10.4} font="jp" wt={700} anchor="end" color={c(tone(n))}>{t}</Letter></Glow>)}
      <Moving x={ORDER.at(-KL.brake - 1) - 11} y={83} w={22} h={25} at={(f) => `translateX(${Math.round(((ORDER.at(hand(f)) - ORDER.at(-KL.brake - 1)) / 22) * 1000) / 10}%)`}>
        <rect x={ORDER.at(-KL.brake - 1) - 9} y={84} width={18} height={22} rx={4} fill={`url(#${id})`} stroke={g('black', 0.7)} strokeWidth={1} />
        <path d={`M${ORDER.at(-KL.brake - 1) - 3.4},89v12m3.4,-12v12m3.4,-12v12`} stroke={g('black', 0.55)} strokeWidth={1.4} strokeLinecap="round" />
      </Moving>
    </Board>
  );
};

// ------------------------------------------------------------------------------------------------------------------

const cab = (lever: Lever, k: Notches): Hands => ({ steer: Route, way: Reverse, horn: Horn, levers: [lever], ask: ([n]) => askOf(n, k) });
const tobuTee = (k: Notches, plate?: 'steel') => cab(tee(k, { tones: 'fade', names: tobu, plate }), k);

export const hands = {
  jr209: cab(left(K209), K209),
  e231: cab(left(K231), K231),
  e233: cab(left(K233), K233),
  e235: cab(left(K235), K235),
  keikyu1000: cab(tee(KQ, { tones: 'plain' }), KQ),
  tobu30000: tobuTee(K3),
  tobu50000: tobuTee(K50),
  tobu80000: cab(left(K8), K8),
  tobu90000: tobuTee(K9, 'steel'),
  e5: {
    steer: Route, way: Reverse, horn: Horn,
    levers: [handle(K5.brake + 1, true), handle(K5.power, false)],
    ask: ([b, p]) => askOf(b > 0 ? -b : p, K5),
    // (the brake cuts the power off; power is taken with the brake released)
    link: (at, moved) => void (at[moved] > 0 && (at[1 - moved] = 0)),
  },
  l0: cab({ w: ORDER.w, h: ORDER.h, along: 'x', way: notched(steps(KL), (n) => ORDER.at(n) / ORDER.w), grip: [-0.09, 0.09], draw: Order }, KL),
} satisfies Record<string, Hands>;
