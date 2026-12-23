import { useEffect, useMemo, useState, type ComponentType, type RefObject } from 'react';
import type { CarId } from '../../../game/vehicle/carSpecs';
import { CAR_SPECS } from '../../../game/vehicle/carSpecs';
import { kindOf, type VehicleKind } from '../../../game/vehicle/kinds';
import { motionOn } from '../../motion';
import { readingBeat } from '../beat';
import { newUpdates, type Frame, type VehicleHud } from './kit';
import type { Way } from './levers';

/**
 * What is drawn for each vehicle, and the frame that moves it: the instruments (`clusters`, mounted by
 * `VehicleCluster`) and, on a touch screen, the controls in the player's hands (`hands`, mounted by
 * `hud/TouchControls`). Both read the vehicle's part of `game.hud` and nothing else of the game.
 */

/** What a cluster's drawing is given: `touch` = the compact one between a phone's controls. */
export interface ClusterProps {
  touch: boolean;
}
export type Clusters = Partial<Record<CarId, ComponentType<ClusterProps>>>;

/** A lever a finger moves: its drawing, `w` × `h` units, and what each place on its way stands for. */
export interface Lever {
  w: number;
  h: number;
  /** the way along the drawing's height (0 = its upper edge … 1 = its foot) or its width (0 = left) */
  along: 'x' | 'y';
  way: Way;
  /** where the grip is drawn, from … to beside the lever's place on its way (shares of the drawing) */
  grip?: readonly [number, number];
  /** `at`: the value the lever stands at */
  draw: ComponentType<{ at: () => number }>;
}

/** A vehicle's own controls, one drawing for each button of the touch screen (a button without one has its word). */
export interface Hands {
  /** over the steering pad: what turns as the vehicle is steered */
  steer: ComponentType;
  gas?: ComponentType;
  brake?: ComponentType;
  side?: ComponentType;
  /** the next gear and the one before, where the player shifts */
  up?: ComponentType;
  down?: ComponentType;
  /** levers in the pedals' place, from left to right (a train's; a fighter's throttle beside its brake) */
  levers?: Lever[];
  /** where they stand at rest (0 each, unless given), what their places ask of the vehicle, and how the others follow
   * the one just moved (a brake put on takes the power off) */
  rest?: number[];
  ask?: (at: readonly number[]) => { throttle: number; brake: number };
  link?: (at: number[], moved: number) => void;
  /** a train's direction and its horn, over the steering pad (`at`: 1 forward, −1 back) */
  way?: ComponentType<{ at: () => number }>;
  horn?: ComponentType;
  /** a tank's sight and its trigger, there too */
  sight?: ComponentType;
  fire?: ComponentType;
}

export interface KindParts {
  clusters: Clusters;
  hands: Partial<Record<CarId, Hands>>;
}
/** Each kind's drawings are a chunk of their own, fetched when a vehicle of that kind is first driven. */
const CHUNKS: Record<VehicleKind, () => Promise<KindParts>> = {
  car: () => import('./cars'),
  bike: () => import('./bikes'),
  train: () => import('./trains'),
  tank: () => import('./tanks'),
  jet: () => import('./jets'),
  creature: () => import('./creatures'),
};
const loaded = new Map<VehicleKind, KindParts>();

/** Fetches a vehicle's instruments and controls ahead of the race (nothing happens when they are there). */
export async function preloadCluster(id: CarId) {
  const kind = kindOf(CAR_SPECS[id]);
  if (!loaded.has(kind)) loaded.set(kind, await CHUNKS[kind]());
  return loaded.get(kind)!;
}

/**
 * The drawings for a vehicle, once they are there. The race goes on without them when they do not come: they are
 * asked for again until they do.
 */
export function useParts(id: CarId): KindParts | undefined {
  const kind = kindOf(CAR_SPECS[id]);
  const [set, setSet] = useState(() => loaded.get(kind));
  useEffect(() => {
    let gone = false, again = 0;
    const ask = () => void preloadCluster(id).then((p) => gone || setSet(p), () => gone || (again = window.setTimeout(ask, 1500)));
    ask();
    return () => {
      gone = true;
      clearTimeout(again);
    };
  }, [id]);
  return set;
}

/** how the instruments come alive: the lamps' check, and the needles' sweep to the end and back (ms) */
const BOOT = { check: 1300, from: 260, sweep: 1150 };
/** The least time between two updates of what moves (ms): a screen of 120 Hz and more moves the needles in every second
 * or third of its frames. (What is read has `readingBeat`.) */
const EVERY = 10.5;

/**
 * One animation frame for all the moving parts under `root`: what it returns goes into `Loop.Provider`, each part
 * adds its updater. `boots`: the instruments power on when they appear and whenever the vehicle is held on a grid.
 */
export function useLoop(game: { hud: VehicleHud }, ready: boolean, root: RefObject<HTMLElement | null>, boots: boolean) {
  const updates = useMemo(newUpdates, []);
  useEffect(() => {
    if (!ready) return;
    let raf = 0, boot = boots ? performance.now() : -1e9, held = game.hud.drive.hold, lit: boolean | null = null;
    const f: Frame = { hud: game.hud, d: game.hud.drive, now: 0, sweep: -1, check: false };
    let movedAt = -1e9, beat = -1;
    // (`at`: the screen's own time of the frame, which is regular)
    const tick = (at: number) => {
      raf = requestAnimationFrame(tick);
      if (at - movedAt < EVERY) return;
      movedAt = at;
      const hud = game.hud;
      f.hud = hud;
      f.d = hud.drive;
      f.now = performance.now();
      if (boots && f.d.hold && !held) boot = f.now;
      held = f.d.hold;
      const t = f.now - boot;
      f.check = t < BOOT.check;
      const k = (t - BOOT.from) / BOOT.sweep;
      f.sweep = k >= 0 && k <= 1 && motionOn() ? 0.5 - 0.5 * Math.cos(k * 2 * Math.PI) : -1;
      // the instruments' lighting comes on with the lamps
      if (hud.drive.lamps > 0 !== lit) {
        root.current?.classList.toggle('lit', (lit = hud.drive.lamps > 0));
        for (const s of updates.stages) s.relight();
      }
      for (const u of updates.moving) u(f);
      if (readingBeat(at) !== beat) {
        beat = readingBeat(at);
        for (const u of updates.read) u(f);
      }
      for (const s of updates.stages) s.draw();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game, ready, updates, root, boots]);
  return updates;
}
