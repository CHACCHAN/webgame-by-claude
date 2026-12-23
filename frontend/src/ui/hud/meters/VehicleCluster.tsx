import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import type { CarId } from '../../../game/vehicle/carSpecs';
import { CAR_SPECS } from '../../../game/vehicle/carSpecs';
import { kindOf, type VehicleKind } from '../../../game/vehicle/kinds';
import { motionOn } from '../../motion';
import { Loop, type Frame, type Update, type VehicleHud } from './kit';

/** What a cluster's drawing is given: `touch` = the compact one between a phone's controls. */
export interface ClusterProps {
  touch: boolean;
}
export type Clusters = Partial<Record<CarId, ComponentType<ClusterProps>>>;

/** Each kind's clusters are a chunk of their own, fetched when a vehicle of that kind is first driven. */
const CHUNKS: Record<VehicleKind, () => Promise<{ clusters: Clusters }>> = {
  car: () => import('./cars'),
  bike: () => import('./bikes'),
  train: () => import('./trains'),
  tank: () => import('./tanks'),
  jet: () => import('./jets'),
  creature: () => import('./creatures'),
};
const loaded = new Map<VehicleKind, Clusters>();

/** Fetches the instruments of a vehicle's kind ahead of the race (nothing happens when they are there). */
export async function preloadCluster(id: CarId) {
  const kind = kindOf(CAR_SPECS[id]);
  if (!loaded.has(kind)) loaded.set(kind, (await CHUNKS[kind]()).clusters);
  return loaded.get(kind)!;
}

/** how the instruments come alive: the lamps' check, and the needles' sweep to the end and back (ms) */
const BOOT = { check: 1300, from: 260, sweep: 1150 };

/**
 * The instruments and the operation panel of one vehicle, modelled on the real one's (docs/METERS.md). It reads the
 * vehicle's part of `game.hud` (`VehicleHud`) and nothing else of the game, so it stands in any mode, with or without
 * a course, a clock or a start grid: give it a vehicle and it runs. The instruments power on when they appear and
 * whenever the vehicle is held on a grid (`drive.hold`). It fills the corner `.hud-br` gives it (theme/hud.css).
 */
export function VehicleCluster({ game, vehicleId, touch }: { game: { hud: VehicleHud }; vehicleId: CarId; touch: boolean }) {
  const spec = CAR_SPECS[vehicleId], kind = kindOf(spec);
  const [set, setSet] = useState<Clusters | undefined>(() => loaded.get(kind));
  const root = useRef<HTMLDivElement>(null);
  const updates = useMemo(() => new Set<Update>(), []);
  useEffect(() => {
    let gone = false, again = 0;
    // (the race goes on without its instruments when they do not come: asked for again until they do)
    const ask = () => void preloadCluster(vehicleId).then((c) => gone || setSet(c), () => gone || (again = window.setTimeout(ask, 1500)));
    ask();
    return () => {
      gone = true;
      clearTimeout(again);
    };
  }, [vehicleId]);

  useEffect(() => {
    if (!set) return;
    let raf = 0, boot = performance.now(), held = game.hud.drive.hold, lit: boolean | null = null, hot: boolean | null = null;
    const f: Frame = { hud: game.hud, d: game.hud.drive, now: 0, sweep: -1, check: false };
    const tick = () => {
      const hud = game.hud;
      f.hud = hud;
      f.d = hud.drive;
      f.now = performance.now();
      if (f.d.hold && !held) boot = f.now;
      held = f.d.hold;
      const t = f.now - boot;
      f.check = t < BOOT.check;
      const k = (t - BOOT.from) / BOOT.sweep;
      f.sweep = k >= 0 && k <= 1 && motionOn() ? 0.5 - 0.5 * Math.cos(k * 2 * Math.PI) : -1;
      // the instruments' lighting comes on with the lamps
      if (hud.drive.lamps > 0 !== lit) root.current?.classList.toggle('lit', (lit = hud.drive.lamps > 0));
      // the shift point
      const h = !hud.jet && hud.rpm > hud.redline * 0.93;
      if (h !== hot) root.current?.classList.toggle('hot', (hot = h));
      for (const u of updates) u(f);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game, set, updates]);

  const Cluster = set?.[vehicleId];
  return (
    <div className={`hud-br vc vc-${kind} m-${vehicleId}`} data-vehicle={vehicleId} ref={root}>
      {Cluster && (
        <Loop.Provider value={updates}>
          <Cluster touch={touch} />
        </Loop.Provider>
      )}
    </div>
  );
}
