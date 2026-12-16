import { describe, expect, it } from 'vitest';
import { CAR_SPECS, VEHICLE_ORDER } from './carSpecs';
import { kindOf } from './kinds';
import { COLORS, offeredPaint, PAINT_FINISH, paintFinishOf } from './paints';
import { paintFor, SLOT_COLORS } from '../net/RemoteRacers';

describe('paints', () => {
  it('every vehicle offers at least one paint, each as the server keeps it (#rrggbb, lower case)', () => {
    for (const id of VEHICLE_ORDER) {
      expect(COLORS[id]?.length, id).toBeGreaterThan(0);
      // (the server lowers a paint's case: a swatch written otherwise would never be found again)
      for (const c of COLORS[id]) expect(c, id).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("takes only a paint the vehicle offers", () => {
    expect(offeredPaint('supra', '#D8481C')).toBe('#d8481c');
    expect(offeredPaint('supra', '#00b2e5')).toBeUndefined();
    expect(offeredPaint('supra', null)).toBeUndefined();
    expect(offeredPaint('supra', 'red')).toBeUndefined();
  });

  it("online: the member's paint, else the seat's colour", () => {
    expect(paintFor('supra', '#d8481c', 3)).toBe('#d8481c');
    expect(paintFor('supra', null, 3)).toBe(SLOT_COLORS[3]);
    expect(paintFor('supra', '#00b2e5', 6)).toBe(SLOT_COLORS[1]);
  });

  it('names the finish of every car and motorcycle paint: one it offers, not its bare metal', () => {
    for (const id of VEHICLE_ORDER) {
      const spec = CAR_SPECS[id];
      const table = PAINT_FINISH[id] ?? {};
      for (const [swatch, f] of Object.entries(table)) {
        expect(COLORS[id], `${id} ${swatch}`).toContain(swatch);
        expect(spec.bareMetal?.colors ?? [], `${id} ${swatch}`).not.toContain(swatch);
        if (typeof f !== 'string') expect(f.pearl, `${id} ${swatch}`).toMatch(/^#[0-9a-f]{6}$/);
      }
      const kind = kindOf(spec);
      if (kind !== 'car' && kind !== 'bike') continue;
      for (const c of COLORS[id]) expect(table[c] ?? (spec.bareMetal?.colors.includes(c) ? 'bare' : undefined), `${id} ${c}`).toBeDefined();
    }
  });

  it("a swatch's finish, else its vehicle kind's", () => {
    expect(paintFinishOf(CAR_SPECS.r34, '#2F4FA6')).toEqual({ finish: 'metallic' });
    expect(paintFinishOf(CAR_SPECS.r34, '#e9e9ea')).toEqual({ finish: 'solid' });
    expect(paintFinishOf(CAR_SPECS.r34, '#121214').finish).toBe('pearl');
    expect(paintFinishOf(CAR_SPECS.type10, COLORS.type10[0])).toEqual({ finish: 'matte' });
    expect(paintFinishOf(CAR_SPECS.f15j, COLORS.f15j[0])).toEqual({ finish: 'satin' });
    expect(paintFinishOf(CAR_SPECS.e231, COLORS.e231[0])).toEqual({ finish: 'solid' });
  });
});
