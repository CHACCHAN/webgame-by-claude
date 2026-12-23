import { useEffect, useRef } from 'react';
import type { Game } from '../../game/Game';
import { CAR_SPECS, type CarId } from '../../game/vehicle/carSpecs';

/**
 * The instruments of the vehicle in the free mode: the ONE place they are mounted at (`RoamHud`). Drawn like the
 * race's present cluster (`hud/Hud.tsx`); where every vehicle has its own (`hud/VehicleCluster`), that goes here.
 */
const TACH = { cx: 160, cy: 646, r: 600, half: 13.7 };
const point = (deg: number, r = TACH.r) => [TACH.cx + r * Math.sin((deg * Math.PI) / 180), TACH.cy - r * Math.cos((deg * Math.PI) / 180)] as const;
const arc = (f0: number, f1: number, r = TACH.r) => {
  const [x0, y0] = point(-TACH.half + f0 * 2 * TACH.half, r), [x1, y1] = point(-TACH.half + f1 * 2 * TACH.half, r);
  return `M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}`;
};

export function RoamCluster({ game, vehicleId }: { game: Game; vehicleId: CarId }) {
  const root = useRef<HTMLDivElement>(null), speed = useRef<HTMLDivElement>(null), gear = useRef<HTMLDivElement>(null), revs = useRef<SVGPathElement>(null), boost = useRef<HTMLDivElement>(null);
  const { engine } = CAR_SPECS[vehicleId], redline = game.hud.redline || engine.redline, span = redline + 500;
  useEffect(() => {
    let raf = 0, was = { v: '', g: '', dash: -1, boost: -1, hot: false };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const h = game.hud, v = String(Math.round(h.speedKmh)), g = h.gear === -1 ? 'R' : h.gear === 0 ? 'N' : String(h.gear);
      if (v !== was.v && speed.current) (speed.current.textContent = was.v = v), speed.current.classList.toggle('wide', h.speedKmh >= 999.5);
      if (g !== was.g && gear.current) gear.current.textContent = was.g = g;
      const dash = Math.round((1 - Math.min(1, h.rpm / (h.redline + 500))) * 400) / 4, hot = h.rpm > h.redline * 0.93, b = Math.round(h.boost * 50) / 50;
      if (dash !== was.dash && revs.current) revs.current.style.strokeDashoffset = String((was.dash = dash));
      if (hot !== was.hot) root.current?.classList.toggle('hot', (was.hot = hot));
      if (b !== was.boost && boost.current) boost.current.style.transform = `scaleX(${(was.boost = b)})`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game]);
  const ticks = Array.from({ length: Math.floor(span / 1000) + 1 }, (_, i) => {
    const deg = -TACH.half + ((i * 1000) / span) * 2 * TACH.half, [x0, y0] = point(deg, TACH.r + 11), [x1, y1] = point(deg, TACH.r + 17), [tx, ty] = point(deg, TACH.r + 27);
    return (
      <g key={i} className={i * 1000 >= redline ? 'red' : undefined}>
        <line x1={x0} y1={y0} x2={x1} y2={y1} className="tick" />
        <text x={tx} y={ty + 3.5} className="tick-label">{i}</text>
      </g>
    );
  });
  const [sx, sy] = point(-TACH.half + ((redline * 0.93) / span) * 2 * TACH.half, TACH.r - 14);
  return (
    <div className="hud-br" ref={root}>
      <svg viewBox="0 0 320 76" className="tach" aria-hidden>
        <path d={arc(0, 1)} className="tach-bg" />
        <path d={arc(0, 1)} className="tach-off" />
        <path d={arc(redline / span, 1, TACH.r + 10)} className="tach-red" />
        <path ref={revs} d={arc(0, 1)} className="tach-fill" pathLength={100} />
        <path d={arc(0, 1)} className="tach-comb" pathLength={100} />
        {ticks}
        <polygon className="tach-shift" points={`${sx - 4},${sy + 5} ${sx + 4},${sy + 5} ${sx},${sy - 2}`} />
      </svg>
      <div className="speedo">
        <div className="gear-box">
          <small>GEAR</small>
          <div className="gear" ref={gear}>N</div>
        </div>
        <div className="speed-box">
          <div className="speed" ref={speed}>0</div>
          <div className="unit">km/h</div>
        </div>
        {engine.turbo && (
          <div className="boost">
            <small>BOOST</small>
            <div><div ref={boost} /></div>
          </div>
        )}
      </div>
    </div>
  );
}
