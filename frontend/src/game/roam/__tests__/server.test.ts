import { game } from '../../../../../backend/config/game';
import { cityVehicles } from '../../../../../backend/src/catalog';
import { describe, expect, it } from 'vitest';
import { AREA } from '../../../../tools/city/area';
import { CAR_SPECS, roamVehicles, VEHICLE_ORDER, type CarId } from '../../vehicle/carSpecs';
import stats from '../../vehicle/vehicleStats.json';
import { ROUTE_LIMITS } from '../route';

const { roam } = game;

describe('the free mode on both sides', () => {
  it('has the same vehicles in the city: everything but the fighters', () => {
    expect(cityVehicles.length).toBeGreaterThan(20);
    expect(cityVehicles).toEqual(roamVehicles());
    expect(roamVehicles().some((id) => CAR_SPECS[id].jet)).toBe(false);
    expect(VEHICLE_ORDER.filter((id) => !roamVehicles().includes(id)).every((id) => !!CAR_SPECS[id].jet)).toBe(true);
  });

  it('judges a time by what the vehicle really does flat out (after a change: tools/vehicle-stats.ts, then `roam.top_kmh`)', () => {
    const top: Record<string, number> = roam.top_kmh;
    const measured = stats.vehicles as Record<string, { topSpeed: number }>;
    // (one for every vehicle that can be there, open or not: without it a time would have no floor)
    for (const id of Object.keys(CAR_SPECS) as CarId[]) {
      if (CAR_SPECS[id].jet) expect(top[id], id).toBeUndefined();
      else expect(top[id], id).toBe(Math.ceil(measured[id].topSpeed));
    }
  });

  it('means the same city and the same routes', () => {
    const { half_x, half_z } = roam.cities.shinjuku;
    expect([AREA.x0, AREA.x1, AREA.z0, AREA.z1]).toEqual([-half_x, half_x, -half_z, half_z]);
    expect(ROUTE_LIMITS).toEqual(roam.route);
  });
});
