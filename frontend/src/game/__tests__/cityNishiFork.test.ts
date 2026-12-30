import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { floorAt, storeys } from '../city/floors';
import { decodeSheet, encodeSheet, KIND, type Sheet } from '../city/format';
import { fitNishiFork, hasNishiFork } from '../city/nishiJctForkPlan';
import { inboundWidths, towardsNorth, towardsSouth } from '../city/nishiJctInboundPlan';
import { onRamp } from '../city/nishiJctPlan';
import { rims } from '../city/rims';
import { withStations } from '../city/stations';

const root = 'public/city/shinjuku/';
const file = (i: number) => root+i+'_3.bin';
const raw = (i: number) => decodeSheet(gunzipSync(readFileSync(file(i))));
const upper = (s: Sheet, k: number) => s.tiles[k]!.floors.find(f => f.id === 8)!;
const survey: number[] = JSON.parse(readFileSync('tools/city/nishi-fork-sections.json', 'utf8'));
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

describe.runIf(existsSync(file(-4)) && existsSync(file(-5)))('西新宿JCT upper fork', () => {
  it('only refits the surveyed viaduct and leaves its height grid and the lower ramps alone', () => {
    for (const i of [-5,-4]) {
      const s = raw(i), before = Buffer.from(encodeSheet(s));
      const edges = i === -5 ? [upper(s,11).borders[1]] : [upper(s,8).borders[0],upper(s,12).borders[0]];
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
