import { describe, expect, it } from 'vitest';
import { CAR_ORDER, CAR_SPECS, VEHICLE_ORDER } from './carSpecs';
import { kindOf } from './kinds';
import { COLORS, offeredPaint, PAINT_FINISH, PAINT_NAME, paintFinishOf, trafficPaints } from './paints';
import { paintFor } from '../net/RemoteRacers';
import { COURSES } from '../track/courses';

const HEX = /^#[0-9a-f]{6}$/;

describe('paints', () => {
  it('every vehicle offers at least one paint, each as the server keeps it (#rrggbb, lower case)', () => {
    for (const id of VEHICLE_ORDER) {
      expect(COLORS[id]?.length, id).toBeGreaterThan(0);
      // (the server lowers a paint's case: a swatch written otherwise would never be found again)
      for (const c of COLORS[id]) expect(c, id).toMatch(HEX);
    }
  });

  it("takes only a paint the vehicle offers", () => {
    expect(offeredPaint('supra', '#F2C514')).toBe('#f2c514');
    expect(offeredPaint('supra', '#00b2e5')).toBeUndefined();
    expect(offeredPaint('supra', null)).toBeUndefined();
    expect(offeredPaint('supra', 'red')).toBeUndefined();
  });

  it("online: the member's paint, else the vehicle's default (a real colour, never the seat's mark)", () => {
    expect(paintFor('supra', '#f2c514')).toBe('#f2c514');
    expect(paintFor('supra', null)).toBe(COLORS.supra[0]);
    expect(paintFor('supra', '#00b2e5')).toBe(COLORS.supra[0]);
    expect(paintFor('type10', null)).toBe(CAR_SPECS.type10.colors.body);
    expect(paintFor('e231', undefined)).toBe(COLORS.e231[0]);
  });

  it("a car's or motorcycle's default is its first swatch, and every car swatch has its maker's name", () => {
    for (const id of VEHICLE_ORDER) {
      const spec = CAR_SPECS[id];
      const kind = kindOf(spec);
      if (kind !== 'car' && kind !== 'bike') continue;
      expect(spec.colors.body, id).toBe(COLORS[id][0]);
      if (kind === 'bike') continue;
      const names = PAINT_NAME[id] ?? {};
      for (const c of COLORS[id]) expect(names[c], `${id} ${c}`).toBeTruthy();
      for (const c of Object.keys(names)) expect(COLORS[id], `${id} ${c}`).toContain(c);
    }
  });

  it("every rival drives a colour its vehicle offers; a car not in its default where it offers another", () => {
    for (const course of Object.values(COURSES))
      for (const r of Object.values(course.rivals)) {
        expect(offeredPaint(r.car, r.color), `${r.name} ${r.car}`).toBe(r.color);
        // (a fighter's other scheme is another airframe, the two-seater: its default stays)
        if (kindOf(CAR_SPECS[r.car]) === 'car' && COLORS[r.car].length > 1) expect(r.color, `${r.name} ${r.car}`).not.toBe(COLORS[r.car][0]);
      }
  });

  it("the autobahn's traffic paints a car only in its own colours, and only in those its copy can show", () => {
    for (const id of CAR_ORDER) {
      const spec = CAR_SPECS[id];
      const list = trafficPaints(spec);
      expect(list[0], id).toBe(spec.colors.body);
      for (const c of list) {
        expect(COLORS[id], `${id} ${c}`).toContain(c);
        const f = paintFinishOf(spec, c);
        expect(f.parts ?? f.base, `${id} ${c}`).toBeUndefined();
      }
    }
    // (the AE86's 2X1 colours its lower body: not in the traffic; its white two-tone, a grey, comes twice)
    expect(trafficPaints(CAR_SPECS.hayate)).toEqual(['#e8e6e1', '#e8e6e1', '#b3121c']);
  });

  it("a scheme's body and parts are colours as the server keeps them", () => {
    for (const [id, table] of Object.entries(PAINT_FINISH)) {
      for (const [swatch, f] of Object.entries(table ?? {})) {
        if (typeof f === 'string') continue;
        if (f.base) expect(f.base, `${id} ${swatch}`).toMatch(HEX);
        for (const [part, p] of Object.entries(f.parts ?? {})) {
          expect(typeof p === 'string' ? p : p.color, `${id} ${swatch} ${part}`).toMatch(HEX);
          // (the body's own material is the swatch's: never a part)
          expect(part, `${id} ${swatch}`).not.toBe('paint');
        }
      }
    }
  });

  it('names the finish of every car and motorcycle paint: one it offers, not its bare metal', () => {
    for (const id of VEHICLE_ORDER) {
      const spec = CAR_SPECS[id];
      const table = PAINT_FINISH[id] ?? {};
      for (const [swatch, f] of Object.entries(table)) {
        expect(COLORS[id], `${id} ${swatch}`).toContain(swatch);
        expect(spec.bareMetal?.colors ?? [], `${id} ${swatch}`).not.toContain(swatch);
        if (typeof f !== 'string' && f.finish === 'pearl') expect(f.pearl, `${id} ${swatch}`).toMatch(HEX);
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
