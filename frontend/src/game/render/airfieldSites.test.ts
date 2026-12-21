import { describe, expect, it } from 'vitest';
import { EDWARDS_FIELD } from '../track/courseDesign';
import { apronMasts, flightLine, hangar, operations, research, serviceAreas, workshops } from './airfieldSites';

describe('Edwards hangars and service roads', () => {
  const areas = serviceAreas;
  const paved = (a: number, b: number) => areas.some(q => a >= q.from && a <= q.to && b >= q.near && b <= q.far);

  it('connects every yard to the apron without drawing any surface twice', () => {
    const edges = areas.map(() => [] as number[]);
    for (const [i, p] of areas.entries()) {
      expect(p.from).toBeLessThan(p.to);
      expect(p.near).toBeLessThan(p.far);
      // The turnouts must meet the street across the full width of the
      // flare, with room between arcs for the straight part of the drive.
      if (p.radius) {
        const { radius: r } = p;
        expect(p.far - p.near).toBeGreaterThan(2 * r);
        for (const b of [p.near, p.far]) {
          expect(areas.some(q => q !== p && (q.far === b || q.near === b) &&
            q.from <= p.from - r && q.to >= p.to + r)).toBe(true);
        }
      }
      for (const [j, q] of areas.entries()) {
        if (j <= i) continue;
        const x = Math.min(p.to, q.to) - Math.max(p.from, q.from);
        const y = Math.min(p.far, q.far) - Math.max(p.near, q.near);
        const span = x + (p.radius ?? 0) + (q.radius ?? 0);
        expect(Math.min(span, y), `rectangles ${i} and ${j}`).toBeLessThanOrEqual(0);
        if (Math.min(x, y) === 0 && Math.max(x, y) >= 8) {
          edges[i].push(j);
          edges[j].push(i);
        }
      }
    }
    const seen = new Set<number>();
    areas.forEach((p, i) => { if (p.near === EDWARDS_FIELD.apron.b1) seen.add(i); });
    for (const i of seen) for (const j of edges[i]) seen.add(j);
    expect(seen.size).toBe(areas.length);
  });

  it('leaves the doors and both drives clear of posts and crew annexes', () => {
    expect(apronMasts).toHaveLength(10);
    const access = areas.filter(q => q.asphalt && q.near < hangar.front + 36 && q.far > hangar.front + 36 && q.from < EDWARDS_FIELD.apron.a1);
    expect(access).toHaveLength(2);
    for (const [k, { a }] of flightLine.entries()) {
      const side = k % 2 === 0 ? -1 : 1;
      const annex = a + side * (hangar.width / 2 + 5.5);
      expect(paved(annex, hangar.front + 12)).toBe(true);
      for (const q of access) {
        expect(Math.min(Math.abs(q.from - a), Math.abs(q.to - a))).toBeGreaterThan(hangar.width / 2);
        expect(q.from > annex + 6 || q.to < annex - 6).toBe(true);
        expect(q.from > operations.a + 1 || q.to < operations.a - 1).toBe(true);
      }
      for (const pole of apronMasts) {
        expect(Math.abs(pole - a)).toBeGreaterThan(hangar.width * 0.42 + 2);
        for (const q of access) expect(pole + 2 < q.from || pole - 2 > q.to).toBe(true);
      }
    }
  });

  it('runs all the way to the doorways on the common grade', () => {
    for (const { a } of flightLine) {
      for (const b of [hangar.front - 0.5, hangar.front + 9]) {
        for (const da of [-40, 0, 40]) expect(paved(a + da, b)).toBe(true);
      }
      for (const da of [-27, 0, 27]) expect(paved(a + da, hangar.front + hangar.depth + 4)).toBe(true);
    }
    for (const { a, b, w } of research) {
      for (const da of [-0.4, 0, 0.4]) expect(paved(a + da * w, b - 35)).toBe(true);
      for (const side of [-1, 1]) expect(paved(a + side * (w / 2 + 1), b - 24)).toBe(true);
    }
    for (const { a, b, d } of workshops) expect(paved(a, b - d / 2 - 1)).toBe(true);
    expect(paved(operations.a + 12, operations.b - 3)).toBe(true);
  });
});
