import { describe, expect, it, vi } from 'vitest';
import { CAR_SPECS, VEHICLE_ORDER, type CarId } from '../../../game/vehicle/carSpecs';
import { JET_ORDER } from '../../../game/vehicle/jets';
import { KIND_ORDER, kindOf } from '../../../game/vehicle/kinds';
import { TANK_ORDER } from '../../../game/vehicle/tanks';
import { TRAIN_ORDER } from '../../../game/vehicle/trains';
import { preloadCluster } from './parts';

// (the setting that stills the interface; its module brings the whole page with it)
vi.mock('../../motion', () => ({ motionOn: () => true }));

/** every vehicle, those a release switch leaves out of the players' lists too */
const ALL = [...new Set<CarId>([...VEHICLE_ORDER, ...TANK_ORDER, ...JET_ORDER])];

describe('every vehicle has instruments and controls of its own', () => {
  it('a cluster and the things its driver’s hands and feet are on, in its kind’s chunk', async () => {
    expect(new Set(ALL.map((id) => kindOf(CAR_SPECS[id]))).size).toBe(KIND_ORDER.length);
    const drawings = new Map<unknown, CarId>();
    for (const id of ALL) {
      const { clusters, hands } = await preloadCluster(id), own = hands[id];
      expect(clusters[id], id).toBeTypeOf('function');
      // (no two share one)
      expect(drawings.get(clusters[id]), id).toBeUndefined();
      drawings.set(clusters[id], id);
      expect(own?.steer, id).toBeTypeOf('function');
      const kind = kindOf(CAR_SPECS[id]);
      if (kind === 'train') {
        expect(own!.levers?.length, id).toBe(id === 'e5' ? 2 : 1);
        expect(own!.way && own!.horn && own!.ask, id).toBeTypeOf('function');
      } else if (kind === 'jet') {
        expect(own!.levers?.length, id).toBe(1);
        expect(own!.brake, id).toBeTypeOf('function');
      } else expect([own!.gas, own!.brake, own!.side].every((d) => typeof d === 'function'), id).toBe(true);
      if (CAR_SPECS[id].engine.electric === undefined && (kind === 'car' || kind === 'bike') && CAR_SPECS[id].gears.length > 1) expect(own!.up && own!.down, id).toBeTypeOf('function');
    }
  });

  it('a train’s lever asks for nothing at rest, for all of the power and all of the brake at its ends', async () => {
    for (const id of TRAIN_ORDER) {
      const own = (await preloadCluster(id)).hands[id]!, levers = own.levers!, rest = levers.map(() => 0);
      expect(own.ask!(rest), id).toEqual({ throttle: 0, brake: 0 });
      const asks = levers.flatMap((l, i) => Array.from({ length: 201 }, (_, k) => own.ask!(rest.map((v, j) => (j === i ? l.way.read(k / 200) : v)))));
      expect(Math.max(...asks.map((a) => a.throttle)), id).toBe(1);
      expect(Math.max(...asks.map((a) => a.brake)), id).toBe(1);
      // never both
      expect(asks.every((a) => a.throttle * a.brake === 0), id).toBe(true);
    }
  });

  it('away from the driver a train brakes, towards them it drives; on the E5 one handle puts the other back', async () => {
    const t = (await preloadCluster('keikyu1000')).hands.keikyu1000!.levers![0];
    expect(t.along).toBe('y');
    expect(t.way.read(0.05)).toBeLessThan(0);
    expect(t.way.read(0.98)).toBeGreaterThan(0);
    const e5 = (await preloadCluster('e5')).hands.e5!;
    const at = [0, 7];
    at[0] = 3;
    e5.link!(at, 0);
    expect(at).toEqual([3, 0]);
    at[1] = 5;
    e5.link!(at, 1);
    expect(at).toEqual([0, 5]);
  });
});
