import { describe, expect, it } from 'vitest';
import STATS from '../../../game/vehicle/vehicleStats.json';
import { CAR_SPECS, type CarId } from '../../../game/vehicle/carSpecs';
import * as D from './dials';
import { angleOf, valueAt, type Scale } from './scale';

const top = (id: CarId) => (STATS.vehicles as Record<string, { topSpeed: number }>)[id].topSpeed;
const REV: Partial<Record<CarId, D.Dials>> = {
  hayate: D.AE86, s15: D.S15, shiden: D.FD3S, supra: D.JZA80, raijin: D.GDB, r34: D.BNR34, nsr250r: D.NSR, hayabusa: D.HAYABUSA, leopard2a5: D.LEO2, type16: D.MCV16,
};
const TRAINS: Partial<Record<CarId, Scale>> = {
  jr209: D.E209, e231: D.E231, e233: D.E233, e235: D.E235, keikyu1000: D.KQ1000, tobu30000: D.TOBU, tobu50000: D.TOBU, tobu80000: D.T80000, tobu90000: D.T90000, e5: D.E5, l0: D.L0,
};

describe('the instruments’ scales', () => {
  it('run one way, in value and in angle, and turn less than once', () => {
    const all = Object.entries(D).flatMap(([name, d]) => (Array.isArray(d) ? [[name, d as unknown as Scale] as const] : Object.entries(d).filter(([, s]) => Array.isArray(s)).map(([k, s]) => [`${name}.${k}`, s as Scale] as const)));
    expect(all.length).toBeGreaterThan(35);
    for (const [name, s] of all) {
      for (let i = 1; i < s.length; i++) {
        expect(s[i][0], name).toBeGreaterThan(s[i - 1][0]);
        expect(s[i][1], name).toBeGreaterThan(s[i - 1][1]);
      }
      expect(s[s.length - 1][1] - s[0][1], name).toBeLessThan(360);
    }
  });

  it('every needle gets into its red zone at the vehicle’s redline, and stays on the dial', () => {
    for (const [id, d] of Object.entries(REV) as [CarId, D.Dials][]) {
      const scale = d.tach, unit = CAR_SPECS[id].tank ? 100 : 1000, redline = CAR_SPECS[id].engine.redline / unit;
      expect(redline, id).toBeLessThanOrEqual(scale[scale.length - 1][0]);
      // (real dials kept although the game limits the engine lower, docs/METERS.md: the GDB's zone begins at 8000 of a
      // 7200 limit, the NSR's at 12 000 of 11 500; their shift lamps go by the game's limit)
      if (id === 'raijin' || id === 'nsr250r') expect(d.red - redline, id).toBeLessThanOrEqual(0.8);
      else expect(redline, id).toBeGreaterThanOrEqual(d.red);
      // the zone is the last part of the scale, never most of it
      expect((d.red - scale[0][0]) / (scale[scale.length - 1][0] - scale[0][0]), id).toBeGreaterThan(0.6);
    }
    expect(CAR_SPECS.ninjah2.engine.redline / 1000).toBeGreaterThanOrEqual(D.H2.red);
  });

  it('a Japanese car’s speedometer ends at 180 with a stop behind it, the others’ take the vehicle’s top speed', () => {
    for (const id of ['hayate', 's15', 'shiden', 'supra', 'raijin', 'r34', 'nsr250r'] as CarId[]) {
      const d = REV[id]!;
      expect(d.speed[d.speed.length - 1][0], id).toBe(180);
      expect(d.over, id).toBeGreaterThan(0);
      expect(angleOf(d.speed, top(id) + 200, d.over), id).toBe(d.speed[d.speed.length - 1][1] + d.over!);
    }
    expect(top('hayabusa')).toBeLessThan(D.HAYABUSA.speed[1][0]);
    expect(top('leopard2a5')).toBeLessThan(D.LEO2.speed[1][0]);
    expect(top('type16')).toBeLessThan(D.MCV16.speed[1][0]);
    expect(top('t14')).toBeLessThan(D.T14[1][0]);
    expect(top('roach')).toBeLessThan(D.ROACH[1][0]);
    for (const [id, s] of Object.entries(TRAINS) as [CarId, Scale][]) expect(top(id), id).toBeLessThanOrEqual(s[s.length - 1][0] + 2);
    // the fighters': knots with the Mach window, 100 km/h
    expect(top('f15j') / 1.852).toBeLessThan(1000);
    expect(top('su47') / 100).toBeLessThan(16);
  });

  it('stand where they were measured on the photographs', () => {
    expect(angleOf(D.AE86.tach, 7.5)).toBeCloseTo(71.75, 1);
    expect(angleOf(D.JZA80.tach, 0)).toBe(-180);
    expect(valueAt(D.BNR34.tach, 0)).toBeCloseTo(5.97, 2);
    expect(valueAt(D.F15_KT, 180)).toBeCloseTo(287.5, 1);
  });
});
