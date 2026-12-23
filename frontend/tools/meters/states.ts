import { CAR_SPECS, torqueAt, type CarId } from '../../src/game/vehicle/carSpecs';
import { emptyDrive } from '../../src/game/race/driveHud';
import type { HudState } from '../../src/game/Game';

/** Where a vehicle stands on the bench: at a standstill, in the middle of its range, near the red line / full notch. */
export type Stage = 'idle' | 'mid' | 'top' | 'brake';

const TOP: Partial<Record<CarId, number>> = {
  hayate: 172, s15: 205, shiden: 230, supra: 223, raijin: 222, r34: 225, cybertruck: 210, u9: 503, su7: 265, nsr250r: 186, ninjah2: 329, hayabusa: 313,
  type10: 71, type16: 100, leopard2a5: 70, m1a2: 68, t14: 80, f15j: 1255, f15c: 1263, su47: 1439, e5: 320, l0: 500, roach: 1226,
};

/** A plausible moment of the vehicle's drive, as `game.hud` would have it. */
export function benchHud(id: CarId, stage: Stage, lit: boolean): HudState {
  const spec = CAR_SPECS[id], e = spec.engine;
  const top = TOP[id] ?? spec.train?.vmax ?? 120;
  const k = stage === 'idle' ? 0 : stage === 'top' ? 0.985 : 0.46;
  const gears = spec.gears.length;
  const drive = emptyDrive();
  const hud: HudState = {
    speedKmh: top * k,
    rpm: stage === 'idle' ? e.idleRpm : e.electric || spec.train ? e.redline * k : e.redline * (stage === 'top' ? 0.985 : 0.66),
    redline: e.redline,
    gear: stage === 'idle' ? 1 : stage === 'top' ? gears : Math.max(1, Math.ceil(gears * 0.5)),
    raceTime: 40, countdown: 0, splits: [], lastSplitDelta: null, lastSplitIndex: -1, progress: 0.4, rivalProgress: null, rivalLine: null, ghostProgress: null,
    position: 1, gapMeters: 0, wrongWay: false, driftCombo: 0, driftScore: 0,
    boost: e.turbo && stage !== 'idle' && stage !== 'brake' ? 0.92 : 0, turbo: e.turbo, jet: !!spec.jet, afterburner: spec.jet && stage === 'top' ? 1 : 0,
    sectorFlashT: 0, corner: null, online: null, gun: null, drive,
  };
  drive.throttle = stage === 'idle' || stage === 'brake' ? 0 : stage === 'mid' ? 0.7 : 1;
  drive.brake = stage === 'brake' ? 0.55 : 0;
  drive.steer = stage === 'mid' ? 0.6 : stage === 'brake' ? -0.8 : 0;
  drive.wheel = stage === 'mid' ? 0.13 : stage === 'brake' ? -0.3 : 0;
  drive.handbrake = stage === 'idle';
  drive.lean = spec.bike ? (stage === 'mid' ? -0.6 : stage === 'brake' ? 0.35 : 0) : 0;
  drive.effort = spec.train && stage !== 'idle' && stage !== 'brake' ? drive.throttle : 0;
  drive.power = (torqueAt(spec, hud.rpm) * drive.throttle * hud.rpm * Math.PI) / 30_000;
  drive.spool = stage === 'idle' ? 0 : 1;
  if (spec.jet) {
    hud.rpm = stage === 'idle' ? 6500 : stage === 'mid' ? 9100 : 10300;
    drive.thrust = stage === 'top' ? spec.jet.engines.ab * 2 : spec.jet.engines.dry * 2 * k;
    drive.lift = stage === 'top' ? 0.97 : 0.3 * k;
  }
  drive.gLat = stage === 'mid' ? 0.62 : 0;
  drive.gLong = stage === 'brake' ? -0.6 : stage === 'mid' ? 0.2 : 0;
  drive.pitch = -0.03;
  drive.roll = 0.02;
  drive.heading = 0.9;
  drive.height = spec.jet ? 702 : 512;
  drive.trip = stage === 'idle' ? 0 : 3864;
  drive.lamps = lit ? 2 : 0;
  if (spec.tank)
    hud.gun = {
      loaded: stage === 'mid' ? 0.6 : 1, reload: stage === 'mid' ? 1.8 : 0, ammo: spec.tank.gun.ammo - 4, scope: false, zoom: 1, range: 1240, lased: true, off: 0.002,
      bearing: stage === 'mid' ? 0.7 : stage === 'brake' ? -1.9 : 0, elevation: stage === 'mid' ? 0.08 : 0, sight: { x: 0.5, y: 0.5, on: true }, mark: { x: 0.5, y: 0.5, on: true },
    };
  return hud;
}
