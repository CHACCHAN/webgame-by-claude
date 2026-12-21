import { describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { EDWARDS, EDWARDS_FIELD, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { MOJAVE } from '../track/landforms';
import { buildTerrain, type HeightGrid } from '../track/terrain';
import { addSlab, addStrip, LIFT_SLAB, LIFT_STRIP, PAVE_APRON, PAVE_TAXI, pavementBed, pavementGeometry, taxiwayStrips } from './airbasePavement';

const field = edwardsFrame(), track = new Track(EDWARDS);
const plane = (x: number, z: number) => edwardsHeight(field.of(x, z)[0]);

// Same diagonal and triangles as PlaneGeometry in gridGeometry. Bilinear interpolation
// can give a different answer beside the bends where the road is nearly level.
function triangle(g: HeightGrid, x: number, z: number) {
  const i = (x - g.x0) / g.cell, j = (z - g.z0) / g.cell;
  const k = Math.floor(i) + Math.floor(j) * g.nx;
  const u = i % 1, v = j % 1, h = g.heights;
  return u + v < 1
    ? (1 - u - v) * h[k] + u * h[k + 1] + v * h[k + g.nx]
    : (u + v - 1) * h[k + g.nx + 1] + (1 - u) * h[k + g.nx] + (1 - v) * h[k + 1];
}

describe('Edwards field', () => {
  it('keeps the surrounding ridges off the apron, course and dry lake run-out', () => {
    let error = 0;
    for (let i = 0; i < track.count; i++) {
      for (const lateral of [0, -track.width[i] / 2, track.width[i] / 2]) {
        const { x, z } = track.pointAt(i, lateral);
        error = Math.max(error, Math.abs(MOJAVE.base(x, z) - plane(x, z)));
      }
    }
    expect(error).toBe(0);
    expect(MOJAVE.base(...field.at(-3500, -3000))).toBeGreaterThan(800);
  });

  it('clears both concrete slabs and every turn without sinking the tyres or changing the survey', () => {
    const { near } = buildTerrain(track, MOJAVE), old = near.heights.slice();
    const bed = pavementBed(near);
    let min = Infinity, max = -Infinity;
    const sample = (x: number, y: number, z: number) => {
      const gap = y - triangle(bed, x, z);
      min = Math.min(min, gap);
      max = Math.max(max, gap);
    };
    for (const slab of EDWARDS.slabs!) {
      const fx = Math.sin(slab.heading), fz = Math.cos(slab.heading);
      for (let i = 0; i <= slab.length; i++)
        for (let j = -slab.width / 2; j <= slab.width / 2; j += 1) {
          const x = slab.x + fx * i - fz * j, z = slab.z + fz * i + fx * j;
          sample(x, plane(x, z) + LIFT_SLAB, z);
        }
    }
    for (let i = 0; i < track.count; i++) if (track.zone[i] === 'taxiway') {
      for (let j = -12; j <= 12; j++) {
        const p = track.pointAt(i, j * 11.5 / 12);
        sample(p.x, p.y + LIFT_STRIP, p.z);
      }
    }
    expect(min).toBeGreaterThan(0.01);
    expect(max).toBeLessThan(0.13);
    expect(Math.max(LIFT_SLAB, LIFT_STRIP)).toBeLessThan(0.01);
    expect(near.heights.every((h, i) => old[i] === h)).toBe(true);
  }, 30000);

  it('joins both outer edges to concrete on the diagonal turn onto 04R', () => {
    const strips = taxiwayStrips(track);
    expect(strips).toHaveLength(1);
    const [start, end] = strips[0];
    const out = { pos: [] as number[], pv: [] as number[], idx: [] as number[] };
    addStrip(out, track, start, end, PAVE_TAXI, LIFT_STRIP);
    const lastRow = Math.ceil((end - start) / 2) * 5 * 3;
    for (const i of [0, 12, lastRow, lastRow + 12]) {
      const [x, y, z] = out.pos.slice(i, i + 3);
      const [a, b] = field.of(x, z);
      if (i < 15) expect(b).toBeGreaterThan(EDWARDS_FIELD.apron.b0);
      else {
        expect(a).toBeGreaterThan(0);
        expect(Math.abs(b)).toBeLessThan(EDWARDS_FIELD.runway.width / 2);
      }
      expect(y).toBeCloseTo(edwardsHeight(a), 5);
    }
  });

  it('closes the paving edges with outward faces in the same mesh', () => {
    const out = { pos: [] as number[], pv: [] as number[], idx: [] as number[] };
    addSlab(out, EDWARDS.slabs![1], PAVE_APRON, plane, LIFT_SLAB);
    addStrip(out, track, 600, 1350, PAVE_TAXI, LIFT_STRIP);
    expect(out.pv.length / 4).toBe(out.pos.length / 3);
    expect(out.pos.every(Number.isFinite)).toBe(true);
    let least = Infinity;
    for (let i = 0; i < out.idx.length; i += 3) {
      const a = out.idx[i] * 3, b = out.idx[i + 1] * 3, c = out.idx[i + 2] * 3;
      const p = out.pos;
      const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
      least = Math.min(least, up);
    }
    expect(least).toBeGreaterThan(0);
    const g = pavementGeometry(out);
    const normals = g.getAttribute('normal');
    const unmatched = new Set<string>();
    for (let i = 0; i < out.idx.length; i++) {
      const a = out.idx[i], b = out.idx[i % 3 === 2 ? i - 2 : i + 1];
      if (!unmatched.delete(b + '/' + a)) unmatched.add(a + '/' + b);
    }
    // Only the bottom of a lip is open. Every corner meets the lip next to
    // it without a slit running up to the driving surface.
    expect(unmatched.size).toBeGreaterThan(0);
    for (const pair of unmatched) {
      for (const k of pair.split('/').map(Number)) {
        expect(normals.getY(k)).toBeLessThan(0.75);
      }
    }
    expect(normals.getY(7)).toBeGreaterThan(0.9999);
    g.dispose();
  });
});
