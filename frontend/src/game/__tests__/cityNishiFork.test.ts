import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { geometryOf } from '../city/CityStream';
import { floorAt, storeys } from '../city/floors';
import { decodeSheet, encodeSheet, KIND, type Sheet } from '../city/format';
import { Solids } from '../city/mesh';
import { atUpperFork, nishiFork } from '../city/nishiJctFork';
import { forkInk } from '../city/nishiJctForkInk';
import { fitNishiFork, hasNishiFork } from '../city/nishiJctForkPlan';
import { inboundWidths, towardsNorth, towardsSouth } from '../city/nishiJctInboundPlan';
import { onRamp } from '../city/nishiJctPlan';
import { rims } from '../city/rims';
import { withStations } from '../city/stations';
import type { StructureOut } from '../city/structures';

const root = 'public/city/shinjuku/';
const file = (i: number) => root+i+'_3.bin';
const raw = (i: number) => decodeSheet(gunzipSync(readFileSync(file(i))));
const upper = (s: Sheet, k: number) => s.tiles[k]!.floors.find(f => f.id === 8)!;
const survey: number[] = JSON.parse(readFileSync('tools/city/nishi-fork-sections.json', 'utf8'));
const outside: number[] = JSON.parse(readFileSync('tools/city/nishi-fork-right.json', 'utf8'));
const corner: [number,number] = [-2048,1920];

function decks(far: boolean) {
  const west = withStations(raw(-5)), east = withStations(raw(-4));
  return ([[west,11],[east,8],[east,12]] as const).map(([s,k]) => {
    const x = s.i*512+k%4*128, z = s.j*512+Math.floor(k/4)*128;
    const list = storeys(s.tiles[k]!,[x,z],0,far ? { fine: 14, coarse: 30, flat: true } : undefined);
    const f = list.find(q => q.floor.id === 8)!;
    // Take the actual edges of the cut triangles. They run from the
    // southern end through the fork, up the turn and down to the north.
    const border = f.floor.borders[k === 11 ? 1 : 0];
    const wall = rims(f.m,a => a === KIND.road,b => b === KIND.air).find(r =>
      Math.round(100*r.x.at(-1)!) === border.pts[0] && Math.round(100*r.z.at(-1)!) === border.pts[1])!;
    const points = wall.x.map((a,i) => [x+a,z+wall.z[i],wall.y[i]]).reverse();
    return { x,z,f,points };
  });
}

function distance(wall: number[][], x: number, z: number) {
  let nearest = Infinity;
  for (let i=1; i<wall.length; i++) {
    const [a,b] = wall[i-1], u = wall[i][0]-a, v = wall[i][1]-b;
    if (u === 0 && v === 0) continue;
    const t = Math.min(1,Math.max(0,((x-a)*u+(z-b)*v)/(u*u+v*v)));
    nearest = Math.min(nearest,Math.hypot(x-a-u*t,z-b-v*t));
  }
  return nearest;
}

it('cuts both strokes of a cross into one coat of paint even when a stroke is retraced', () => {
  const strokes = [[0,50,100,50,0,50],[50,0,50,100]];
  const areas = forkInk(strokes).map(f => f.reduce((sum,[x,y],i) => {
    const [u,v] = f[(i+1)%f.length];
    return sum+(y*u-x*v)/2;
  },0));
  expect(Math.min(...areas)).toBeGreaterThan(0);
  expect(areas.reduce((a,b) => a+b,0)).toBeCloseTo(2*108*8-8*8,6);
});

describe.runIf(existsSync(file(-4)) && existsSync(file(-5)))('西新宿JCT upper fork', () => {
  it('only refits the surveyed viaduct and leaves its height grid and the lower ramps alone', () => {
    for (const i of [-5,-4]) {
      const s = raw(i), before = Buffer.from(encodeSheet(s));
      const edges = i === -5 ? [upper(s,11).borders[1],upper(s,15).borders[1]] :
        [upper(s,8).borders[0],upper(s,12).borders[0],upper(s,12).borders[2]];
      const original = edges.map(b => b.pts);
      fitNishiFork(s);
      const after = Buffer.from(encodeSheet(s));
      expect(after.equals(before)).toBe(false);
      if (i === -4) {
        expect(hasNishiFork(corner,upper(s,12))).toBe(true);
        expect(hasNishiFork([-1920,1920],upper(s,12))).toBe(false);
        expect(hasNishiFork(corner,upper(s,8))).toBe(false);
      }
      fitNishiFork(s);
      expect(after.equals(encodeSheet(s))).toBe(true);
      edges.forEach((b,j) => b.pts = original[j]);
      expect(before.equals(encodeSheet(s))).toBe(true);
      for (const b of edges) {
        b.pts[7]++;
        const changed = Buffer.from(encodeSheet(s));
        fitNishiFork(s);
        expect(changed.equals(encodeSheet(s))).toBe(true);
        b.pts[7]--;
      }
    }
  });

  it.each([false,true])('joins both tile boundaries and follows all 422 wall sections, distant = %s', far => {
    const tiles = decks(far);
    for (let k=1;k<tiles.length;k++) {
      const [x,z,h] = tiles[k-1].points.at(-1)!, [a,b,y] = tiles[k].points[0];
      expect([x,z]).toEqual([a,b]);
      expect(Math.abs(h-y)).toBeLessThan(.011);
    }
    const wall = tiles.flatMap(t => t.points);
    const dx = .8221020879655908, dz = -.5693401065818356;
    expect(survey).toHaveLength(422);
    const misses = survey.map((s,i) => {
      const d = -180 + .5*i;
      return distance(wall,-2021.855+dx*s-dz*d,1971.18+dz*s+dx*d);
    });
    expect(Math.max(...misses)).toBeLessThan(.37);
    expect(misses.reduce((sum,v) => sum+v,0) / misses.length).toBeLessThan(.17);
  });

  it.each([false,true])('joins the outer shoulder at the west tile and follows 251 sections, distant = %s', far => {
    const tiles = [-5,-4].map(i => {
      const x = i === -5 ? -2176 : -2048;
      const t = withStations(raw(i)).tiles[i === -5 ? 15 : 12]!;
      const list = storeys(t,[x,1920],0,far ? { fine:14, coarse:30, flat:true } : undefined);
      const f = list.find(q => q.floor.id === 8)!;
      const r = rims(f.m,a => a === KIND.road,b => b === KIND.air).find(w =>
        w.x.some((a,j) => x+a === -2048 && w.z[j] === 75.95))!;
      const points = r.x.map((a,j) => [x+a,1920+r.z[j],r.y[j]]);
      if (points[0][0]>points.at(-1)![0]) points.reverse();
      return { x,f,points };
    });
    const [x,z,y] = tiles[0].points.at(-1)!, [X,Z,Y] = tiles[1].points[0];
    expect([x,z]).toEqual([X,Z]);
    expect(Math.abs(y-Y)).toBeLessThan(.011);
    const wall = tiles.flatMap(q => q.points);
    expect(outside).toHaveLength(251);
    const errors = outside.map((d,i) => {
      const [a,b] = atUpperFork(i/2-85,d);
      return distance(wall,corner[0]+a,corner[1]+b);
    });
    expect(Math.max(...errors)).toBeLessThan(1.13);
    expect(errors.reduce((a,b) => a+b,0)/errors.length).toBeLessThan(.65);

    let shoulder = Infinity, gap = Infinity, missing = 0;
    for (let n=-670;n<=640;n++) {
      const s = n/10, line = onRamp(towardsSouth,s,inboundWidths(towardsSouth,s)[0]);
      shoulder = Math.min(shoulder,distance(wall,line.x,line.z));
      for (const d of [-1.25,0,1.25]) {
        const p = onRamp(towardsSouth,s,d);
        gap = Math.min(gap,distance(wall,p.x,p.z));
        if (!tiles.some(t => floorAt(t.f.cells,p.x-t.x,p.z-1920) !== null)) missing++;
      }
    }
    expect(shoulder).toBeGreaterThan(.50);
    expect(gap).toBeGreaterThan(1.06);
    expect(missing).toBe(0);
  });

  it.each([false,true])('faces the inbound lanes at the measured heights, distant = %s', far => {
    const f = decks(far)[2].f;
    const o: StructureOut = { corner, solids:new Solids(), low:new Solids(), stops:[] };
    nishiFork(o,f,far);
    const [a,b] = atUpperFork(31,-.8), base = f.h.at(a*100,b*100)/100;
    const body = new Mesh(geometryOf(o.solids.buffers(),new Vector3()),new MeshBasicMaterial());
    const front = (d: number, h: number) => {
      const [x,z] = atUpperFork(23,d);
      const ray = new Raycaster(new Vector3(x,base+h,z),new Vector3(.8221020879655908,0,-.5693401065818356),0,15);
      return 23+ray.intersectObject(body)[0]?.distance;
    };
    expect(front(-.60,.35)).toBeCloseTo(26.43,3);
    expect(front(-1.32,.53)).toBeCloseTo(29.80,3);
    expect(front(-.73,1.638)).toBeCloseTo(far ? 30.996 : 31.028,3);
    for (const d of [-1.37,-.26]) expect(front(d,2.78)).toBeCloseTo(32.388,3);
    expect(front(-.816,2.78)).toBeGreaterThan(32.50);
    expect(o.low.count === 0).toBe(far);
    body.geometry.dispose();
    body.material.dispose();

    if (far) return expect(o.stops).toHaveLength(0);
    // Inspect only the segments at bumper height. Check that they
    // close the nose on all four sides and surround each drum.
    const walls: number[][][] = [];
    for (let i=0;i<o.stops.length;i+=6) {
      const [x,z,X,Z,lo,hi] = o.stops.slice(i,i+6);
      if (lo < base+.32 && hi > base+.32) walls.push([[x,z],[X,Z]]);
    }
    const clearance = (s: number,d: number) =>
      Math.min(...walls.map(w => distance(w,...atUpperFork(s,d))));
    for (const [s,d] of [[26.43,-.6],[27.72,-.6],[27,-.945],[27,-.255]]) {
      expect(clearance(s,d)).toBeLessThan(.001);
    }
    for (const [s,d] of [[36.61,-5.54],[37.39,-5.94],[36.61,3.16],[37.39,3.455]]) {
      expect(clearance(s,d)).toBeCloseTo(.368,3);
    }
  });

  it('keeps wheel cells and a shoulder beyond the new paint on both approaches', () => {
    const tiles = decks(false), wall = tiles.flatMap(t => t.points);
    let shoulder = Infinity, gap = Infinity, missing = 0;
    for (const ramp of [towardsNorth,towardsSouth]) {
      const north = ramp === towardsNorth;
      for (let i=0;i<=(north ? 1910 : 510);i++) {
        const s = 38+.1*i;
        const { x,z } = onRamp(ramp,s,(north ? 1 : -1)*inboundWidths(ramp,s)[1]);
        shoulder = Math.min(shoulder,distance(wall,x,z));
        for (const off of [-1.25,0,1.25]) {
          const p = onRamp(ramp,s,off);
          gap = Math.min(gap,distance(wall,p.x,p.z));
          if (!tiles.some(t => floorAt(t.f.cells,p.x-t.x,p.z-t.z) !== null)) missing++;
        }
      }
    }
    expect(missing).toBe(0);
    expect(shoulder).toBeGreaterThan(.85);
    expect(gap).toBeGreaterThan(1.3);
  });
});
