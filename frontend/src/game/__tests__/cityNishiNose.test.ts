import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { floorAt, storeys } from '../city/floors';
import { decodeSheet, encodeSheet, KIND, type Sheet } from '../city/format';
import { Solids } from '../city/mesh';
import { fitNishiGrade, hasNishiNose } from '../city/nishiJctGrade';
import { atNose } from '../city/nishiJctMerge';
import { nishiNose } from '../city/nishiJctNose';
import { rims } from '../city/rims';
import { withStations } from '../city/stations';
import type { StructureOut } from '../city/structures';

const file = 'public/city/shinjuku/-4_3.bin';
const raw = () => decodeSheet(gunzipSync(readFileSync(file)));
const ramp = (s: Sheet) => s.tiles[12]!.floors.find(f => f.id === 7)!;
const corner: [number, number] = [-2048,1920];
function sample(far = false) {
  const sheet = withStations(raw());
  const floors = storeys(sheet.tiles[12]!, corner, 0, far ? { fine: 14, coarse: 30, flat: true } : undefined);
  const floor = floors.find(q => q.floor.id === 7)!;
  const out: StructureOut = { corner, solids: new Solids(), low: new Solids(), stops: [] };
  for (const s of floors) nishiNose(out, s, far);
  return { sheet, floor, out, floors };
}

describe.runIf(existsSync(file))('西新宿JCT between the two ramps', () => {
  it('adjusts just one side of deck 7 and ignores changed surveys', () => {
    const s = raw(), edge = ramp(s).borders[0], points = edge.pts.slice();
    const before = Buffer.from(encodeSheet(s));
    fitNishiGrade(s);
    const changed = Buffer.from(encodeSheet(s));
    expect(hasNishiNose(corner, ramp(s))).toBe(true);
    expect(hasNishiNose([-1920,1920], ramp(s))).toBe(false);
    expect(changed.equals(before)).toBe(false);
    fitNishiGrade(s);
    expect(changed.equals(encodeSheet(s))).toBe(true);
    edge.pts = points;
    expect(before.equals(encodeSheet(s))).toBe(true);
    edge.pts[27]++;
    const other = Buffer.from(encodeSheet(s));
    fitNishiGrade(s);
    expect(other.equals(encodeSheet(s))).toBe(true);
    expect(hasNishiNose(corner, ramp(s))).toBe(false);
  });

  it('runs up to a straight edge across the deck, without opening a gap under the platform', () => {
    const { floor } = sample();
    const edges = rims(floor.m, k => k === KIND.road, k => k === KIND.air);
    for (let d = -3.1; d <= 5.2; d += .1) {
      const [a,b] = atNose(22.98,d);
      let gap = Infinity;
      for (const r of edges) for (let i = 1; i < r.x.length; i++) {
        const x = r.x[i-1], z = r.z[i-1], u = r.x[i]-x, v = r.z[i]-z;
        const t = ((a-x)*u + (b-z)*v) / (u*u+v*v);
        if (t >= 0 && t <= 1) gap = Math.min(gap, Math.hypot(a-x-t*u,b-z-t*v));
      }
      expect(gap).toBeLessThan(.015);
      // The wheel grid deliberately pads the surface by one 50 cm
      // cell, up to 1.06 m including the diagonal and half a cell.
      const y = (s: number) => {
        const [x,z] = atNose(s,d);
        return floorAt(floor.cells,x,z);
      };
      expect(y(22.47)).toBeCloseTo(57.36, 0);
      expect(y(24.12)).toBeNull();
    }
  });

  it.each([false,true])('faces the roadway and stands 35 cm over it, distant = %s', far => {
    const { floor, out } = sample(far);
    const { stops } = far ? sample().out : out;
    const body = new Mesh(geometryOf(out.solids.buffers(), new Vector3()), new MeshBasicMaterial());
    try {
      for (let s = 15.15; s < 22.42; s += .1) {
        const [x,z] = atNose(s,.6), y = floor.h.at(x*100,z*100)/100;
        const ray = new Raycaster(new Vector3(x,y+2,z), new Vector3(0,-1,0), 0, 2);
        const rise = ray.intersectObject(body)[0]?.point.y - y;
        expect(rise).toBeGreaterThan(.318);
        expect(rise).toBeLessThan(.389);
      }
      for (let i = 0; i < stops.length; i += 6) {
        const [x,z,u,v] = stops.slice(i,i+4), mid = new Vector3((x+u)/2, 0, (z+v)/2);
        const dir = new Vector3(v-z,0,x-u).normalize();
        mid.y = floor.h.at(mid.x*100,mid.z*100) / 100;
        for (const rise of [.19,.75]) {
          const eye = mid.clone().addScaledVector(dir,-.35);
          eye.y += rise;
          const ray = new Raycaster(eye,dir,0,.85);
          const d = ray.intersectObject(body)[0]?.distance;
          if (rise < .3) expect(d).toBeCloseTo(.35, 3);
          else {
            expect(d).toBeGreaterThan(.36);
            expect(d).toBeLessThan(.75);
          }
        }
      }
      // Medians of the upper band (Tokyo 2024), reduced to the middle
      // of each 90 cm interval. The outer fold of the rail sits a
      // little outside its centre. Look in from both carriageways.
      const at = [
        [-.119,1.173],[-.531,1.672],[-.897,2.173],[-1.277,2.640],
        [-1.775,3.332],[-2.307,3.998],[-2.793,4.664],[-3.310,5.358],
      ];
      for (const [k,pair] of at.entries()) for (const [side,d] of pair.entries()) {
        const sign = side ? 1 : -1;
        const [x,z] = atNose(15+k,d);
        const axis = new Vector3(.635847,0,.771815).multiplyScalar(-sign);
        const start = new Vector3(x,floor.h.at(x*100,z*100)/100+.915,z).addScaledVector(axis,-.6);
        const hit = new Raycaster(start,axis,0,.96).intersectObject(body)[0];
        expect(Math.abs(hit?.distance-.6), k+'/'+d).toBeLessThan(.183);
      }
    } finally {
      body.geometry.dispose();
      body.material.dispose();
    }
  });

  it('keeps both collision faces on the correct floor in the assembled tile', () => {
    const { sheet, floor, out: { stops } } = sample();
    const tile = buildNear(sheet,12,()=>.4)!;
    expect(stops.length/6).toBeGreaterThanOrEqual(15);
    for (let i = 0; i < stops.length; i += 6) {
      const [x,z,u,v,lo,hi] = stops.slice(i,i+6);
      const y = floor.h.at((x+u)*50,(z+v)*50)/100;
      expect(lo).toBeLessThan(y);
      expect(hi).toBeGreaterThan(y+1);
      if (i) expect([x,z]).toEqual(stops.slice(i-4,i-2));
      const face = stops.slice(i,i+6);
      let found = false;
      for (let j = 0; j < tile.stops.length; j += 6)
        if (face.every((v,k) => Math.abs(v-tile.stops[j+k]) < .00001)) found = true;
      expect(found).toBe(true);
    }
  });
});
