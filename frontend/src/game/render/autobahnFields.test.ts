import { describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { AUTOBAHN } from '../track/courseDesign';
import { PLATEAU } from '../track/landforms';
import { SHOULDER } from '../track/roadGeometry';
import { buildTerrain } from '../track/terrain';
import { gridGeometry } from './TrackScenery';
import { autobahnFields } from './autobahnFields';
import { turbineClearings } from './vegetationPlanting';

describe('Autobahn farmland', () => {
  const track = new Track(AUTOBAHN);
  const terrain = buildTerrain(track, PLATEAU);
  const edge = track.width[0] / 2 + SHOULDER, outer = -(3 * edge + 2.6);
  const pad = track.pointAt(2850, 80);
  const sites = [...turbineClearings(terrain), { x: pad.x, z: pad.z, r: 22 }];
  const fields = autobahnFields(track, terrain, edge, outer, sites);
  const g = terrain.near;
  const before = g.heights.slice();
  const geo = fields.dress(gridGeometry(g, terrain, true, true), g);
  const { position, field, surf } = geo.attributes;
  const strength = (i: number) => field.getZ(i) * 2 - 1;

  it('uses the existing vertex budget and measures the verge from both asphalt edges', () => {
    expect(field.normalized).toBe(true);
    expect(field.array.byteLength).toBe(8 * position.count);
    expect(geo.hasAttribute('uv1')).toBe(false);
    expect(before.every((y, i) => g.heights[i] === y && position.getY(i) === y)).toBe(true);
    for (const side of [-1, 1]) {
      let grass = 0, rows = 0;
      for (let s = track.startS; s < track.finishS; s += 8) {
        const p = track.pointAt(s, side > 0 ? edge + 9 : outer - 9);
        const i = Math.round((p.x - g.x0) / g.cell) + g.nx * Math.round((p.z - g.z0) / g.cell);
        if (surf.getX(i) * 34 - 2 > 3) grass++;
        if (Math.abs(strength(i)) > 0.33) rows++;
      }
      expect(grass).toBeGreaterThan(900);
      expect(rows).toBe(0);
    }
  });

  it('keeps the planted stands and farmsteads out of cultivated ground', () => {
    let arable = 0, hay = 0, timber = 0, collisions = 0;
    for (let i = 0; i < position.count; i++) {
      if (!(g.roadDist![i] < 260)) continue;
      const x = position.getX(i), z = position.getZ(i);
      const planted = fields.keep(x, z);
      if (planted) timber++;
      if (Math.abs(strength(i)) <= 0.33) continue;
      if (strength(i) > 0) arable++;
      else hay++;
      if (planted || Math.hypot(x - pad.x, z - pad.z) < 22 || geo.attributes.normal.getY(i) < 0.966) collisions++;
    }
    expect(arable).toBeGreaterThan(18000);
    expect(hay).toBeGreaterThan(8000);
    expect(timber).toBeGreaterThan(10000);
    expect(collisions).toBe(0);
    for (const site of sites) expect(fields.keep(site.x, site.z)).toBe(false);
  });

  it('keeps the last pass straight up to the headland on both halves of every grid cell', () => {
    let warped = 0, fading = 0;
    const hay = new Set<number>();
    for (let i = 0; i < position.count - g.nx; i++) {
      if ((i + 1) % g.nx === 0) continue;
      for (const step of [1, -1]) {
        const a = step === 1 ? i : i + g.nx + 1, b = a + step, c = a + step * g.nx;
        const lo = Math.min(strength(a), strength(b), strength(c));
        const hi = Math.max(strength(a), strength(b), strength(c));
        if (lo >= -0.34 && hi <= 0.34) continue;
        if (Math.abs(lo) < 0.34 || Math.abs(hi) < 0.34) fading++;
        const dx = field.getW(b) - field.getW(a), dz = field.getW(c) - field.getW(a);
        const width = g.cell / (16 * Math.hypot(dx, dz));
        if (lo < -0.34) hay.add(Math.round(width));
        if (Math.min(Math.abs(width - 18), Math.abs(width - 21), Math.abs(width - 24)) > 0.03) warped++;
      }
    }
    expect(fading).toBeGreaterThan(10000);
    expect(hay).toEqual(new Set([18, 24]));
    expect(warped).toBe(0);
  });

  it('holds straight rows in each parcel, with more than one direction and working width', () => {
    const widths = [new Set<number>(), new Set<number>()];
    let interior = 0, warped = 0;
    for (let i = 0; i < position.count - g.nx; i++) {
      if ((i + 1) % g.nx === 0 || !(g.roadDist![i] < 300)) continue;
      if (Math.min(strength(i), strength(i + 1), strength(i + g.nx)) < 0.45) continue;
      const dx = field.getW(i + 1) - field.getW(i), dz = field.getW(i + g.nx) - field.getW(i);
      const width = g.cell / (16 * Math.hypot(dx, dz));
      widths[Number(Math.abs(dx) < Math.abs(dz))].add(Math.round(width));
      interior++;
      if (Math.abs(width - Math.round(width)) > 0.03) warped++;
    }
    expect(interior).toBeGreaterThan(15000);
    expect(warped).toBe(0);
    for (const axis of widths) expect(axis).toEqual(new Set([18, 21, 24]));
  });
});
