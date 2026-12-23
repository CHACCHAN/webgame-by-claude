import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AREA } from '../../../../tools/city/area';
import { RELEASED } from '../../release';
import { CAR_SPECS, roamVehicles, VEHICLE_ORDER, type CarId } from '../../vehicle/carSpecs';
import stats from '../../vehicle/vehicleStats.json';
import { ROUTE_LIMITS } from '../route';

// The free mode's figures that are written on both sides (the server judges by its own): config/game.php here.
const php = readFileSync(new URL('../../../../../backend/config/game.php', import.meta.url), 'utf8');
const roam = /\n {4}'roam' => \[\n([\s\S]*?)\n {4}\],\n/.exec(php)![1];
const number = (name: string) => Number(new RegExp(`'${name}' => ([\\d_]+)`).exec(roam)![1].replaceAll('_', ''));

/** App\Support\Vehicles::inCity: the open entries of `$cars` without courses of their own, in the server's order */
const inCity = [...php.matchAll(/^ {4}'([a-z0-9]+)' => \[('name' => .*)\],\s*$/gm)]
  .filter(([, , rest]) => !rest.includes("'courses' =>"))
  .filter(([, , rest]) => {
    const release = /'release' => '([a-z]+)'/.exec(rest)?.[1];
    return !release || RELEASED[release as keyof typeof RELEASED];
  })
  .map(([, id]) => id);

describe('the free mode on both sides', () => {
  it('has the same vehicles in the city: everything but the fighters', () => {
    expect(inCity.length).toBeGreaterThan(20);
    expect(inCity).toEqual(roamVehicles());
    expect(roamVehicles().some((id) => CAR_SPECS[id].jet)).toBe(false);
    expect(VEHICLE_ORDER.filter((id) => !roamVehicles().includes(id)).every((id) => !!CAR_SPECS[id].jet)).toBe(true);
  });

  it('judges a time by what the vehicle really does flat out (after a change: tools/vehicle-stats.ts, then `roam.top_kmh`)', () => {
    const block = /'top_kmh' => \[([\s\S]*?)\]/.exec(roam)![1];
    const top = Object.fromEntries([...block.matchAll(/'([a-z0-9]+)' => (\d+)/g)].map(([, id, kmh]) => [id, Number(kmh)]));
    const measured = stats.vehicles as Record<string, { topSpeed: number }>;
    // (one for every vehicle that can be there, open or not: without it a time would have no floor)
    for (const id of Object.keys(CAR_SPECS) as CarId[]) {
      if (CAR_SPECS[id].jet) expect(top[id], id).toBeUndefined();
      else expect(top[id], id).toBe(Math.ceil(measured[id].topSpeed));
    }
  });

  it('means the same city and the same routes', () => {
    expect([AREA.x0, AREA.x1, AREA.z0, AREA.z1]).toEqual([-number('half_x'), number('half_x'), -number('half_z'), number('half_z')]);
    expect(ROUTE_LIMITS).toEqual({ min_m: number('min_m'), max_m: number('max_m'), max_points: number('max_points'), max_checkpoints: number('max_checkpoints') });
  });
});
