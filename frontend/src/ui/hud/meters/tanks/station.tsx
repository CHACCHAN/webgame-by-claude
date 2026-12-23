import { useId, useMemo, type ReactNode } from 'react';
import { c, Bar, Board, Carriage, Face, Figure, Glow, Lamp, Letter, Moving, Region, type Frame, type LetterProps } from '../kit';
import { arc, band, polar } from '../scale';
import { CAR_SPECS, type CarId } from '../../../../game/vehicle/carSpecs';
import { g, Shade } from '../cars/console';

/**
 * A tank's two stations side by side: the driver's (speed, engine, what the driver steers with) and the turret's
 * (where the gun points, what is in it). What the five share is here.
 */

// --------------------------------------------------------------------------------------------- what the stations read

const deg = (rad: number) => (rad * 180) / Math.PI;
/** the turret off the hull (degrees, + = right) and the gun over the turret ring (+ = up) */
export const traverse = (f: Frame) => (f.hud.gun ? -deg(f.hud.gun.bearing) : 0);
export const elevation = (f: Frame) => (f.hud.gun ? deg(f.hud.gun.elevation) : 0);
/** the next round on its way into the gun (0…1), a round in it, the gun on the line of sight with one */
export const loading = (f: Frame) => f.hud.gun?.loaded ?? 0;
export const loaded = (f: Frame) => !!f.hud.gun && f.hud.gun.ammo > 0 && f.hud.gun.loaded >= 1;
export const laid = (f: Frame) => loaded(f) && f.hud.gun!.off < 0.0018;
/** the laser's range in metres, '----' without an echo; rounds left */
export const range = (f: Frame) => (f.hud.gun?.lased ? String(Math.round(f.hud.gun.range / 10) * 10) : '----');
export const rounds = (f: Frame) => String(f.hud.gun?.ammo ?? 0);
export const kmh = (f: Frame) => String(Math.round(f.hud.speedKmh));
export const rpm = (f: Frame) => String(Math.round(f.hud.rpm / 20) * 20);
export const signed = (v: number, digits = 0) => {
  const t = Math.abs(v).toFixed(digits);
  return Number(t) === 0 ? t : (v < 0 ? '−' : '+') + t;
};
/** compass heading of the hull (0…359) */
export const heading = (f: Frame) => String((Math.round(deg(f.d.heading)) + 360) % 360).padStart(3, '0');
export const forward = (f: Frame) => (f.hud.gear === -1 ? 'R' : f.d.hold ? 'N' : 'D');

/** How fast the turret and the gun move against the hull, as a share of their full rates (−1…1; right, up). */
export function useSlew(id: CarId) {
  return useMemo(() => {
    const gun = CAR_SPECS[id].tank!.gun, one = (v: number) => Math.max(-1, Math.min(1, v));
    let t = 0, b = 0, e = 0;
    const v: [number, number] = [0, 0];
    return (f: Frame) => {
      const dt = (f.now - t) / 1000;
      if (dt <= 0) return v;
      const b1 = traverse(f), e1 = elevation(f);
      if (dt < 0.2) {
        const k = Math.min(1, dt * 14);
        v[0] += (one((((b1 - b + 540) % 360) - 180) / dt / gun.traverse) - v[0]) * k;
        v[1] += (one((e1 - e) / dt / gun.elevationRate) - v[1]) * k;
      }
      t = f.now;
      b = b1;
      e = e1;
      return v;
    };
  }, [id]);
}

// --------------------------------------------------------------------------------------------- from above

/** The turrets from above (metres from the traverse axis, the gun up), one side from the front to the rear. */
const TURRET: Partial<Record<CarId, [number, number][]>> = {
  type10: [[0.42, -1.95], [0.95, -1.86], [1.44, -0.9], [1.5, 1.5], [1.24, 2.62]],
  type16: [[0.36, -1.5], [0.8, -1.42], [1.3, -0.3], [1.32, 1.7], [1.06, 2.25]],
  leopard2a5: [[0.36, -1.75], [0.5, -2.2], [1.72, -0.5], [1.8, 0.35], [1.62, 1.7], [1.36, 2.85]],
  m1a2: [[0.5, -1.75], [0.72, -2.2], [1.66, -1.5], [1.84, 0.7], [1.66, 3.3]],
  t14: [[0.4, -1.5], [0.72, -1.72], [1.3, -0.62], [1.36, 0.8], [1.08, 2.5]],
};
const both = (half: [number, number][]) => `M${[...half, ...half.map(([x, z]) => [-x, z] as const).reverse()].map(([x, z]) => `${x},${z}`).join('L')}Z`;

/**
 * The vehicle from above with its own proportions (`tank.dims`), hull up, turret and gun turned as they are. (x, y) =
 * the traverse axis, `s` units a metre.
 */
export function Plan({ id, x, y, s, hull = 'hull', turret = 'turret', line = c('ink'), track = g('black', 0.7) }: { id: CarId; x: number; y: number; s: number; hull?: string; turret?: string; line?: string; track?: string }) {
  const t = CAR_SPECS[id].tank!, d = t.dims, [L, W] = d.hull, z = d.turretZ, muzzle = d.trunnionZ + d.barrel, lw = 0.9 / s;
  const r = (muzzle + 0.4) * s;
  return (
    <>
      <Face>
        <g transform={`translate(${x} ${y + z * s}) scale(${s})`}>
          {t.running === 'tracks' ? (
            [-1, 1].map((m) => (
              <g key={m}>
                <rect x={m * (W / 2 - 0.32) - 0.32} y={-L / 2 + 0.25} width={0.64} height={L - 0.5} rx={0.16} fill={track} stroke={line} strokeWidth={lw} />
                <path d={Array.from({ length: 13 }, (_, i) => `M${m * (W / 2 - 0.32) - 0.26},${-L / 2 + 0.7 + i * ((L - 1.4) / 12)}h0.52`).join('')} stroke={line} strokeWidth={lw * 0.7} opacity={0.5} />
              </g>
            ))
          ) : (
            [-1, 1].map((m) => [-2.35, -1.05, 1.0, 2.3].map((v) => <rect key={`${m}${v}`} x={m * (W / 2 - 0.2) - 0.24} y={v - 0.56} width={0.48} height={1.12} rx={0.16} fill={track} stroke={line} strokeWidth={lw} />))
          )}
          <path d={`M${-W / 2 + 0.62},${-L / 2 + 0.5}L${-W / 2 + 0.9},${-L / 2}H${W / 2 - 0.9}L${W / 2 - 0.62},${-L / 2 + 0.5}V${L / 2}H${-W / 2 + 0.62}Z`} fill={c(hull)} stroke={line} strokeWidth={lw} strokeLinejoin="round" />
          {/* the glacis' edge, the engine deck's louvres */}
          <path d={`M${-W / 2 + 0.62},${-L / 2 + 1.5}H${W / 2 - 0.62}` + [0.6, 0.9, 1.2, 1.5].map((q) => `M${-W / 2 + 1},${L / 2 - q}H${W / 2 - 1}`).join('')} stroke={line} strokeWidth={lw * 0.7} opacity={0.55} fill="none" />
        </g>
      </Face>
      <Moving x={x - r} y={y - r} w={2 * r} h={2 * r} view={`${-r} ${-r} ${2 * r} ${2 * r}`} at={(f) => `rotate(${Math.round(traverse(f) * 4) / 4}deg)`}>
        <g transform={`scale(${s})`} stroke={line} strokeWidth={lw} strokeLinejoin="round">
          <rect x={-0.13} y={-muzzle} width={0.26} height={muzzle - 1} fill={c(turret)} />
          <rect x={-0.19} y={-muzzle * 0.62} width={0.38} height={0.8} fill={c(turret)} />
          <path d={both(TURRET[id]!)} fill={c(turret)} />
          <circle cx={-0.62} cy={0.35} r={0.34} fill="none" strokeWidth={lw * 0.8} />
          <path d={`M-1,1.7H1`} fill="none" strokeWidth={lw * 0.7} opacity={0.6} />
        </g>
      </Moving>
    </>
  );
}

/** The ring of bearings round a plan: ticks every 10°, a cursor where the gun points, a sector for how far it is off. */
export const BearingRing = ({ x, y, r, color = c('live'), ink = c('ink'), labels = ['0', '90', '180', '90'], size = 7.5, inset = 7 }: { x: number; y: number; r: number; color?: string; ink?: string; labels?: string[]; size?: number; inset?: number }) => {
  const tick = (a: number, r0: number) => {
    const [x0, y0] = polar(x, y, r0, a), [x1, y1] = polar(x, y, r, a);
    return `M${x0.toFixed(2)},${y0.toFixed(2)}L${x1.toFixed(2)},${y1.toFixed(2)}`;
  };
  return (
    <>
      <Face>
        <path d={Array.from({ length: 36 }, (_, i) => (i % 3 ? tick(i * 10, r - 2.4) : '')).join('')} stroke={ink} strokeWidth={0.7} opacity={0.7} />
        <path d={Array.from({ length: 12 }, (_, i) => tick(i * 30, r - 5)).join('')} stroke={ink} strokeWidth={1.1} />
        {labels.map((t, i) => {
          const [a, b] = polar(x, y, r + inset, i * 90);
          return <Letter key={i} x={a} y={b + size * 0.36} size={size} color={ink} wt={600}>{t}</Letter>;
        })}
      </Face>
      <Moving x={x - r - 2} y={y - r - 2} w={2 * r + 4} h={2 * r + 4} at={(f) => `rotate(${Math.round(traverse(f) * 4) / 4}deg)`}>
        <path d={`M${x},${y - r + 7}l-4.4,-8.5h8.8Z`} fill={color} stroke={g('black', 0.6)} strokeWidth={0.6} />
      </Moving>
    </>
  );
};

// --------------------------------------------------------------------------------------------- the gun

/** The gun from the side on its scale of elevation: it rises and sinks as it does; its limits are the red ends. */
export function GunSide({ id, x, y, r, k = 1.6, ink = c('ink'), color = c('live'), size = 7 }: { id: CarId; x: number; y: number; r: number; k?: number; ink?: string; color?: string; size?: number }) {
  const [lo, hi] = CAR_SPECS[id].tank!.gun.elevation;
  // (drawn `k` times as steep as it is: a degree must be seen)
  const a = (e: number) => 90 - e * k;
  return (
    <>
      <Face>
        <path d={arc(x, y, r + 3, a(hi), a(lo))} stroke={ink} strokeWidth={0.9} fill="none" />
        {[-10, -5, 0, 5, 10, 15, 20].filter((e) => e >= lo && e <= hi).map((e) => {
          const [x0, y0] = polar(x, y, r + 3, a(e)), [x1, y1] = polar(x, y, r + (e % 10 ? 6 : 8.5), a(e)), [tx, ty] = polar(x, y, r + 15, a(e));
          return (
            <g key={e}>
              <path d={`M${x0},${y0}L${x1},${y1}`} stroke={ink} strokeWidth={e === 0 ? 1.6 : 0.9} />
              {e % 10 === 0 && <Letter x={tx} y={ty + size * 0.36} size={size} color={ink}>{e < 0 ? `−${-e}` : e}</Letter>}
            </g>
          );
        })}
        {[lo, hi].map((e, i) => <path key={e} d={band(x, y, r + 1.5, r + 5.5, a(e) - (i ? 0 : 3), a(e) + (i ? 3 : 0))} fill={c('stop')} />)}
      </Face>
      <Moving x={x - 16} y={y - 7} w={r + 18} h={14} view={`-16 -7 ${r + 18} 14`} style={{ transformOrigin: `${(16 / (r + 18)) * 100}% 50%` }} at={(f) => `rotate(${Math.round(-elevation(f) * k * 4) / 4}deg)`}>
        <rect x={-15} y={-4.5} width={13} height={9} rx={1.5} fill={c('steel-2')} stroke={g('black', 0.6)} strokeWidth={0.6} />
        <path d={`M-3,-3.5H9V-2.2H${r * 0.42}V-3H${r * 0.58}V-1.8H${r}V1.8H${r * 0.58}V3H${r * 0.42}V2.2H9V3.5H-3Z`} fill={color} stroke={g('black', 0.6)} strokeWidth={0.5} />
        <circle r={2.6} fill={c('steel')} stroke={g('black', 0.6)} strokeWidth={0.6} />
      </Moving>
    </>
  );
}

/** The next round on its way into the breech: it slides in as it is loaded and stands lit when it is home. */
export function Breech({ x, y, w = 108, round = 'round', lit = 'go' }: { x: number; y: number; w?: number; round?: string; lit?: string }) {
  const id = useId(), h = 20, run = w * 0.56;
  const shell = (fill: string) => (
    <>
      <path d={`M${x + 2},${y + 4.5}h26l7,2.5v6l-7,2.5h-26Z`} fill={fill} stroke={g('black', 0.6)} strokeWidth={0.6} />
      <path d={`M${x + 34},${y + 10}h15`} stroke={fill} strokeWidth={2.4} /><path d={`M${x + 49},${y + 10}l5,0`} stroke={fill} strokeWidth={1.2} />
      <path d={`M${x + 4.5},${y + 4.5}v11`} stroke={g('black', 0.5)} strokeWidth={1.2} />
    </>
  );
  return (
    <>
      <Face>
        <defs><Shade id={id} stops={[[0, c('steel')], [0.4, c('steel-2')], [1, c('steel-3')]]} /></defs>
        <rect x={x} y={y + 2.5} width={run + 4} height={15} rx={2} fill={g('black', 0.42)} />
      </Face>
      <Region x={x} y={y} w={run + 40} h={h} of={[x, y, run + 40, h]} className="mt-window">
        <Moving x={x} y={y} w={56} h={h} at={(f) => `translateX(${Math.round(((loading(f) * (run - 2)) / 56) * 200) / 2}%)`}>{shell(c(round))}</Moving>
        <Lamp x={x + run - 2} y={y} w={56} h={h} on={loaded}><g transform={`translate(${run - 2} 0)`}>{shell(c(lit))}</g></Lamp>
      </Region>
      {/* the breech ring and the barrel over it */}
      <Face>
        <path d={`M${x + run + 2},${y}h14v5h${w - run - 16}v10h${-(w - run - 16)}v5h-14Z`} fill={`url(#${id})`} fillOpacity={0.72} stroke={g('black', 0.6)} strokeWidth={0.8} />
        <path d={`M${x + run + 2},${y + 3.5}h12M${x + run + 2},${y + 16.5}h12`} stroke={g('black', 0.4)} strokeWidth={0.8} />
      </Face>
    </>
  );
}

/** A lamp with a word on it (the turret's: 装填 / READY …), dark until `on`. */
export const Word = ({ x, y, w, h, t, on, tone = 'go', ink = g('black', 0.88), off = g('black', 0.3), offInk = c('ink', 0.4), size = h * 0.66, r = 2, still, ...s }: { x: number; y: number; w: number; h: number; t: string; on: (f: Frame) => boolean; tone?: string; ink?: string; off?: string; offInk?: string; size?: number; r?: number; still?: boolean } & Partial<LetterProps>) => (
  <>
    <Face><rect x={x} y={y} width={w} height={h} rx={r} fill={off} stroke={g('black', 0.45)} strokeWidth={0.7} /><Letter x={x + w / 2} y={y + h / 2 + size * 0.36} size={size} color={offInk} wt={700} {...s}>{t}</Letter></Face>
    <Lamp x={x} y={y} w={w} h={h} on={on} still={still}><rect x={x} y={y} width={w} height={h} rx={r} fill={c(tone)} /><Letter x={x + w / 2} y={y + h / 2 + size * 0.36} size={size} color={ink} wt={700} {...s}>{t}</Letter></Lamp>
  </>
);

// --------------------------------------------------------------------------------------------- what the hands work

/** A grip that twists: its ribs roll towards the driver as the throttle opens. */
const Twist = ({ x, y, w, h, amount }: { x: number; y: number; w: number; h: number; amount?: (f: Frame) => number }) => {
  const id = useId(), roll = 20;
  const ribs = <path d={Array.from({ length: Math.ceil((h + roll) / 4) }, (_, i) => `M${x + 2},${y - roll + 1.6 + i * 4}h${w - 4}`).join('')} stroke={g('white', 0.2)} strokeWidth={1.5} />;
  return (
    <Region x={x} y={y} w={w} h={h} of={[x, y, w, h]} className="mt-window">
      <Face><rect x={x} y={y} width={w} height={h} rx={h * 0.24} fill={c('grip')} />{!amount && ribs}</Face>
      {amount && <Moving x={x} y={y - roll} w={w} h={h + roll} at={(f) => `translateY(${Math.round(((amount(f) * roll) / (h + roll)) * 200) / 2}%)`}>{ribs}</Moving>}
      <Face>
        <defs><Shade id={id} stops={[[0, g('black', 0.7)], [0.28, g('white', 0.16)], [0.55, g('black', 0)], [1, g('black', 0.75)]]} /></defs>
        <rect x={x} y={y} width={w} height={h} rx={h * 0.24} fill={`url(#${id})`} stroke={g('black', 0.8)} strokeWidth={1} />
      </Face>
    </Region>
  );
};

/**
 * The T-bar: it turns with the steering, its grips twist with the accelerator (`twist`: which of them), `lever`: a
 * brake lever at the right one, as on a motorcycle. `w` wide around (x, y); `children`: the head in its middle.
 */
export function TBar({ x, y, w, grip = 56, gh = 21, twist = 'right', lever, turn = 17, children, over }: { x: number; y: number; w: number; grip?: number; gh?: number; twist?: 'right' | 'both'; lever?: boolean; turn?: number; children?: ReactNode; over?: ReactNode }) {
  const id = useId(), H = 84, m = w / 2;
  const pull = (f: Frame) => Math.round(f.d.brake * 20) / 20;
  return (
    <Carriage x={x - m} y={y - H / 2} w={w} h={H} of={[-m, -H / 2, w, H]} at={(f) => `rotate(${Math.round(f.d.steer * turn * 2) / 2}deg)`}>
      <Face>
        <defs><Shade id={id} stops={[[0, c('steel')], [0.4, c('steel-2')], [1, c('steel-3')]]} /></defs>
        <rect x={-m + 6} y={-5.5} width={w - 12} height={11} rx={3} fill={`url(#${id})`} stroke={g('black', 0.5)} strokeWidth={0.7} />
        {[-1, 1].map((k) => <rect key={k} x={k * (m - grip - 3) - 3.5} y={-gh / 2 - 3} width={7} height={gh + 6} rx={2} fill={c('grip')} stroke={g('white', 0.2)} strokeWidth={0.6} />)}
        {children}
      </Face>
      <Twist x={-m} y={-gh / 2} w={grip} h={gh} amount={twist === 'both' ? (f) => f.d.throttle : undefined} />
      <Twist x={m - grip} y={-gh / 2} w={grip} h={gh} amount={(f) => f.d.throttle} />
      {lever && (
        <Moving x={m - grip - 18} y={-gh / 2 - 16} w={grip + 18} h={18} style={{ transformOrigin: '8% 86%' }} at={(f) => `rotate(${pull(f) * 9}deg)`}>
          {([[7, g('black', 0.6)], [5, c('steel')]] as const).map(([sw, color]) => <path key={sw} d={`M${m - grip - 12},${-gh / 2 - 1}Q${m - grip * 0.5},${-gh / 2 - 8} ${m - 4},${-gh / 2 - 9.5}`} stroke={color} strokeWidth={sw} strokeLinecap="round" fill="none" />)}
          <path d={`M${m - grip},${-gh / 2 - 6.4}Q${m - grip * 0.5},${-gh / 2 - 9.5} ${m - 6},${-gh / 2 - 10.8}`} stroke={g('white', 0.6)} strokeWidth={1.1} strokeLinecap="round" fill="none" />
        </Moving>
      )}
      {over}
    </Carriage>
  );
}

/** How far the accelerator and the brake are taken: two bars with their names. */
export const Effort = ({ x, y, w, h = 5, go = 'live', names = ['ACC', 'BRK'], ink = c('ink', 0.8), size = 6.5, gap = 4, name = 22 }: { x: number; y: number; w: number; h?: number; go?: string; names?: [string, string]; ink?: string; size?: number; gap?: number; name?: number }) => (
  <>
    <Face>
      {names.map((t, i) => (
        <g key={t}>
          <Letter x={x} y={y + i * (h + gap) + h / 2 + size * 0.36} size={size} anchor="start" color={ink} font={/[^\x00-\x7f]/.test(t) ? 'jp' : 'display'} wt={600}>{t}</Letter>
          <rect x={x + name} y={y + i * (h + gap)} width={w - name} height={h} rx={1} fill={g('black', 0.5)} />
        </g>
      ))}
    </Face>
    <Bar x={x + name} y={y} w={w - name} h={h} value={(f) => f.d.throttle} color={c(go)} steps={60} boot={false} />
    <Bar x={x + name} y={y + h + gap} w={w - name} h={h} value={(f) => Math.max(f.d.brake, f.d.handbrake ? 1 : 0)} color={c('stop')} steps={60} boot={false} />
  </>
);

/**
 * The gunner's control: a stick or a pair of handles that leans the way the turret turns and tips as the gun rises or
 * sinks. The picture is drawn around (0, 0), its foot.
 */
export function Handle({ id, x, y, w, h, turn = 24, tip = 0.12, children }: { id: CarId; x: number; y: number; w: number; h: number; turn?: number; tip?: number; children: ReactNode }) {
  const slew = useSlew(id);
  return (
    <Moving
      x={x - w / 2} y={y - h} w={w} h={h * 1.2} view={`${-w / 2} ${-h} ${w} ${h * 1.2}`} style={{ transformOrigin: '50% 83.3%' }}
      at={(f) => { const [a, b] = slew(f); return `rotate(${Math.round(a * turn)}deg) scaleY(${Math.round((1 - b * tip) * 50) / 50})`; }}
    >
      {children}
    </Moving>
  );
}

/** Buttons in a row: [colour, how many] … as they come. */
export const Keys = ({ x, y, w, h, gap = 2.5, tones, ink = g('black', 0.6), r = 1.2 }: { x: number; y: number; w: number; h: number; gap?: number; tones: string[]; ink?: string; r?: number }) => (
  <g>
    {tones.map((t, i) => (
      <g key={i}>
        <rect x={x + i * (w + gap)} y={y} width={w} height={h} rx={r} fill={c(t)} stroke={ink} strokeWidth={0.7} />
        <path d={`M${x + i * (w + gap) + w * 0.22},${y + h * 0.42}h${w * 0.56}M${x + i * (w + gap) + w * 0.3},${y + h * 0.68}h${w * 0.4}`} stroke={ink} strokeWidth={0.8} />
      </g>
    ))}
  </g>
);

/** A figure with its name over it (`w` wide, the figure's foot at `base`) and its unit behind. */
export const Datum = ({ x, y, w, t, unit, value, size = 15, name = 7.2, base = y + name + size * 0.92, ink = c('ink', 0.72), color = c('ink'), wd = 94 }: { x: number; y: number; w: number; t: string; unit?: string; value: (f: Frame) => string; size?: number; name?: number; base?: number; ink?: string; color?: string; wd?: number }) => {
  const uw = unit ? unit.length * name * 0.64 + 1.6 : 0;
  return (
    <>
      <Face>
        <Letter x={x} y={y + name * 0.8} size={name} anchor="start" color={ink} font={/[^\x00-\x7f]/.test(t) ? 'jp' : 'display'} wt={600}>{t}</Letter>
        {unit && <Letter x={x + w} y={base} size={name * 1.05} anchor="end" color={ink}>{unit}</Letter>}
      </Face>
      <Figure x={x} y={base - size * 0.88} w={w - uw} h={size} size={size} base={0.88} color={color} wt={650} wd={wd} value={value} />
    </>
  );
};

/** worn paint: the steel under it, a few flakes at a place */
export const Chips = ({ at, color = c('chip', 0.55) }: { at: [number, number, number][]; color?: string }) => (
  <g fill={color}>
    {at.map(([x, y, s], i) => (
      <g key={i} transform={`translate(${x} ${y}) rotate(${(i * 67) % 360}) scale(${s})`}>
        <path d="M-1.2,-0.3Q-0.6,-0.8 0.2,-0.6L0.9,-0.8Q1.5,-0.2 1,0.3L0.3,0.4L-0.1,0.9Q-0.9,0.8 -1,0.3Z" />
        <circle cx={1.9} cy={0.6} r={0.24} /><circle cx={-1.7} cy={0.9} r={0.18} /><path d="M1.2,1.2l0.7,0.1l-0.2,0.4l-0.6,-0.1Z" />
      </g>
    ))}
  </g>
);

/** what is let into a panel: its screws */
export const Screws = ({ at, r = 1.5 }: { at: [number, number][]; r?: number }) => (
  <g>{at.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r={r} fill={c('steel-3')} stroke={g('black', 0.6)} strokeWidth={0.5} /><path d={`M${x - r * 0.6},${y}h${r * 1.2}`} stroke={g('black', 0.8)} strokeWidth={0.5} /></g>)}</g>
);

export { Glow };

// --------------------------------------------------------------------------------------------- between a phone's controls

/**
 * The compact panel (228 × 118): where the gun points and what is in it on the left, the speed, the engine and the
 * gear on the right, in the tank's own frame and colours.
 */
export const Compact = ({ id, s, frame, screen = c('screen'), words, value = kmh, unit = 'km/h', gear, figures, size = 50, wd = 92, jp }: { id: CarId; s: number; frame: ReactNode; screen?: string; words: { m: string; left: string }; value?: (f: Frame) => string; unit?: string; gear: (f: Frame) => string; figures?: ReactNode; size?: number; wd?: number; jp?: boolean }) => {
  const line = CAR_SPECS[id].engine.redline;
  return (
    <Board w={228} h={118}>
      <Face>
        {frame}
        <rect x={9} y={9} width={100} height={100} rx={3} fill={screen} stroke={g('black', 0.7)} strokeWidth={1.4} />
        <rect x={117} y={9} width={102} height={66} rx={3} fill={screen} stroke={g('black', 0.7)} strokeWidth={1.4} />
        <rect x={117} y={81} width={102} height={28} rx={3} fill={screen} stroke={g('black', 0.7)} strokeWidth={1.4} />
        <Letter x={214} y={69} size={10.5} anchor="end" color={c('ink', 0.85)} wt={600}>{unit}</Letter>
        <rect x={13.5} y={14} width={5} height={90} rx={1} fill={g('white', 0.12)} />
      </Face>
      <Bar x={13.5} y={14} w={5} h={90} dir="up" value={loading} color={c('warn')} steps={60} boot={false} />
      <Lamp x={13} y={13.5} w={6} h={91} on={loaded}><rect x={13.5} y={14} width={5} height={90} rx={1} fill={c('go')} /></Lamp>
      <BearingRing x={62} y={59} r={43} labels={['', '', '', '']} />
      <Plan id={id} x={62} y={59} s={s} />
      {figures ?? <Figure x={119} y={12} w={95} h={44} size={size} base={0.95} color={c('live')} wd={wd} wt={650} value={value} />}
      <Figure x={121} y={57} w={30} h={15} size={15} base={0.82} anchor="start" color={c('live-2')} wt={700} font={jp ? 'jp' : 'display'} value={gear} />
      <Face><rect x={121} y={85} width={94} height={6} rx={1} fill={g('white', 0.13)} /><rect x={121 + 94 * 0.92} y={85} width={94 * 0.08} height={6} fill={c('stop', 0.75)} /></Face>
      <Bar x={121} y={85} w={94} h={6} value={(f) => f.hud.rpm / line} color={c('live')} steps={94} />
      <Figure x={121} y={94} w={46} h={13} size={12} base={0.82} anchor="start" color={c('ink')} wt={600} value={(f) => `${range(f)} m`} />
      <Figure x={176} y={94} w={39} h={13} size={12} base={0.82} color={c('ink')} wt={600} font={jp ? 'jp' : 'display'} value={(f) => `${words.left} ${rounds(f)}`} />
    </Board>
  );
};
