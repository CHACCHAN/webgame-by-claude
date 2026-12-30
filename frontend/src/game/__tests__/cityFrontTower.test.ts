import { expect, it } from 'vitest';
import { citySheet } from '../../../tools/city/plant-survey';
import { KIND } from '../city/format';
import { tileOf } from '../city/ground';
import { addBuilding, type HouseOut, Walls } from '../city/houses';
import { type Buffers, Solids } from '../city/mesh';
import { isFrontTower, FRONT_LIGHTS, FRONT_TOWER } from '../city/frontTowerPlan';
import { RED, redLamps } from '../city/redlamps';
import { Relief } from '../city/relief/parts';

const sheet = citySheet('-4_0');
const { tile, h } = tileOf(sheet, 13);
const b = tile!.buildings[2];
const ux = .93692224, uz = .34953787;
const local = (x: number, z: number) => [(x-21.3058)*ux + (z-76.826)*uz, (z-76.826)*ux - (x-21.3058)*uz];

function draw(detail: 'far' | 'near' | 'full') {
  const out: HouseOut = { corner: [-1920,384], solids: new Solids(), low: new Solids(), walls: new Walls(), names: new Map(),
    stops: [], glows: [], relief: detail === 'full' ? new Relief(-1920,384) : undefined };
  addBuilding(out, b, h, .45, detail === 'far' ? null :
    { y: (x,z) => h.at(x*100,z*100)/100 + .15, kind: () => KIND.pavement });
  return { stops: out.stops, solids: out.solids.buffers(), walls: out.walls.buffers(), fronts: out.walls.fronts, relief: out.relief?.finish().relief };
}

type Rect = { a: number; b: number; d: number; e: number; y: number; h: number; normal: string };

// Find the actual rectangular faces in the indexed buffers, in the
// local frame of the southern frontage. Ignore round fittings.
function panels(mesh: Buffers) {
  const p = mesh.attributes.position.array, idx = mesh.index;
  const mm = (v: number) => Math.round(v*1000)/1000;
  const vertex = (i: number) => {
    const [u,d] = local(p[3*i],p[3*i+2]);
    return [mm(u),mm(d),mm(p[3*i+1])];
  };
  const result: Rect[] = [];
  for (let i=0; i+5<idx.length; i+=3) {
    if (idx[i] !== idx[i+3] || idx[i+2] !== idx[i+4]) continue;
    const points = [idx[i],idx[i+1],idx[i+2],idx[i+5]].map(vertex);
    i+=3;
    const bounds = [0,1,2].map(k => [...new Set(points.map(v => v[k]))]);
    if (bounds.map(v => v.length).sort().join('') !== '122') continue;
    const [u,d,y] = bounds;
    const n = mesh.attributes.normal.array, o = idx[i-3] * 4;
    const normal = n.slice(o,o+3).join(',');
    result.push({ normal, a:Math.min(...u), b:Math.max(...u), d:Math.min(...d), e:Math.max(...d), y:Math.min(...y), h:Math.max(...y) });
  }
  return result;
}

it('matches one surveyed building, down to its tower and lower roof heights', () => {
  const group = sheet.tiles.flatMap(t => t?.buildings ?? []);
  expect(group.filter(isFrontTower)).toEqual([b]);
  expect(isFrontTower({ ...b, ring:b.ring.map((p,i)=>p+(i===3 ? 1:0)) })).toBe(false);
  expect(isFrontTower({ ...b, roofs:b.roofs.slice(1) })).toBe(false);
});

it.each(['far','near','full'] as const)('keeps ground, openings and storey spacing at %s', detail => {
  const { stops, solids, walls, fronts, relief } = draw(detail);
  expect(stops).toEqual(detail==='far' ? [] : b.walls.flatMap((_,i)=>{
    const j=(i+1)%b.walls.length;
    return [b.ring[2*i]/100,b.ring[2*i+1]/100,b.ring[2*j]/100,b.ring[2*j+1]/100,b.base/10-1.2,b.base/10+b.height/10];
  }));
  expect(fronts.length).toBe(detail==='far' ? 0 : 48);
  expect(relief?.length ?? 0).toBe(0);
  const columns = panels(solids).filter(q => q.y===FRONT_TOWER.podium && (q.h===176.8 || q.h===188.59));
  for (const [east,total] of [[false,13],[true,15]] as const) {
    const strips = columns.filter(q=>east ? q.a===45.255 && q.b===45.255 : q.d===.055 && q.e===.055);
    expect(strips.length).toBe(total);
    strips.forEach((q,i)=>{
      const a=east ? -q.e : q.a, b=east ? -q.d : q.b;
      expect(a).toBeCloseTo(i===0 ? .5 : .4+3.6*i,3);
      expect(b).toBeCloseTo((i===total-1 ? 1.5 : 1.6)+3.6*i,3);
      expect(q.h).toBe(i%2 ? 176.8 : 188.59);
    });
  }
  const glazing = panels(walls).filter(q => q.d===-.075 && q.e===-.075 && q.a===.5 && q.b===44.7);
  const levels = [45.75,50.21,97.48,144.75,149.25,176.8,181.14];
  expect(glazing.map(q=>[q.y,q.h])).toEqual(levels.slice(1).map((h,i)=>[levels[i],h]));
});

it('keeps the original beacon phase and count, mounted on opposite corners and the upper rim', () => {
  const result: number[] = [];
  redLamps(b,result,128,384);
  expect(result).toHaveLength(10*RED);
  FRONT_LIGHTS.forEach((p,i)=>{
    expect(result.slice(i*RED,i*RED+3)).toEqual([p.x+128,p.y,p.z+384]);
    expect(result[i*RED+3]).toBeCloseTo(p.top ? .5925222172 : -1,9);
  });
});

it('keeps one room grid over every storey and five rows of glass in the atrium', () => {
  const { walls, solids } = draw('full');
  const { position, wall, face, grid } = walls.attributes;
  const levels = [45.75,50.21,97.48,144.75,149.25,176.8,181.14];
  const floors = [0,1,12,23,24,30,31], seeds = new Set<number>();
  let checked = 0;
  for (let i=0; i<position.array.length/3; i++) {
    const [s,d] = local(position.array[3*i],position.array[3*i+2]);
    if (s<.49 || s>44.71 || Math.abs(d+.075)>.001) continue;
    const j = levels.findIndex(y=>Math.abs(position.array[3*i+1]-y)<.001);
    expect(j).toBeGreaterThanOrEqual(0);
    const pitch = grid.array[i*4+1];
    expect(wall.array[i*4+1]/pitch).toBeCloseTo(floors[j],4);
    expect(wall.array[i*4+3]/pitch).toBeCloseTo(31,4);
    expect(face.array[i*4+3] & 127).toBe(31);
    seeds.add(face.array[i*4+1]);
    checked++;
  }
  expect(checked).toBe(24);
  expect(seeds.size).toBe(1);
  const hall = (q: Rect) => q.y>=31.6 && q.h<=44.78 && q.d===-2.18 && q.e===-2.18 && q.b-q.a>7;
  expect(panels(walls).filter(hall)).toHaveLength(0);
  expect(panels(solids).filter(hall)).toHaveLength(30);
});

it('sets all four door rails on the paving measured across the sloping lot', () => {
  const wall = panels(draw('full').walls);
  // The real tile's surface 2 cm outside the glass, at either jamb.
  // See tools/city/front-tower.ts for the independent physics check.
  for (const [a,left,right] of [[15.4,27.51,27.56],[29.8,27.79,27.85]]) {
    const q = wall.find(p=>p.d===-2.18 && p.e===-2.18 && p.a===a && p.h===31.6)!;
    expect(Math.max(Math.abs(left-q.y),Math.abs(right-q.y))).toBeLessThan(.035);
  }
  for (const [e,left,right] of [[-17.1,27.85,27.82],[-35.2,27.53,27.48]]) {
    const q = wall.find(p=>p.a===44.22 && p.b===44.22 && p.e===e && p.h===31.41)!;
    expect(Math.max(Math.abs(left-q.y),Math.abs(right-q.y))).toBeLessThan(.035);
  }
});

it('keeps the entire pedestrian-height envelope inside the surveyed collision ring', () => {
  const { solids, walls } = draw('full');
  const ring = b.ring, outside: number[][] = [];
  for (const mesh of [solids,walls]) {
    const pos = mesh.attributes.position.array, idx = mesh.index;
    for (let k=0; k<idx.length; k++) {
      const a = idx[k]*3, b = idx[k%3===2 ? k-2 : k+1]*3;
      if (Math.min(pos[a+1],pos[b+1]) > 30.8) continue;
      const n = Math.max(1,Math.ceil(Math.hypot(pos[a]-pos[b],pos[a+2]-pos[b+2])/.15));
      for (let j=0; j<=n; j++) {
        const t = j/n, q = 1-t;
        if (q*pos[a+1]+t*pos[b+1] > 30.8) continue;
        const x = 100*(q*pos[a]+t*pos[b]), z = 100*(q*pos[a+2]+t*pos[b+2]);
        let inside = false;
        for (let i=0, h=ring.length-2; i<ring.length; h=i,i+=2) {
          const za=ring[i+1], zb=ring[h+1];
          if ((za>z)!==(zb>z) && x<ring[i]+(ring[h]-ring[i])*(z-za)/(zb-za)) inside=!inside;
        }
        if (!inside && outside.length<5) outside.push(local(x/100,z/100));
      }
    }
  }
  expect(outside).toEqual([]);
});

// Intersect horizontal cuts with the front-facing triangles in each
// elevation. A reversed reveal or an open junction leaves a gap.
it.each(['far','full'] as const)('closes both wings and the office envelope at %s', detail => {
  const { solids, walls } = draw(detail);
  const heights = [26.8,27.76,28.9,29.97,31.22,31.56,32.73,34.46,36.7,39.91,41.5,
    44.13,44.62,44.89,45.69,46.51,78.01,133.25,176.63,178.33,186.1,188.81];
  for (const east of [false,true]) for (const sign of [-1,1]) {
    const cuts = heights.map(()=>[] as [number,number][]);
    for (const mesh of [solids,walls]) {
      const p = mesh.attributes.position.array, idx = mesh.index;
      const project = (i: number) => {
        const [s,d] = local(p[i*3],p[i*3+2]);
        return [east ? -d : s,p[i*3+1]];
      };
      for (let k=0; k<idx.length; k+=3) {
        const a = project(idx[k]), b = project(idx[k+1]), c = project(idx[k+2]);
        if (sign*((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])) < 1e-6) continue;
        const q = [a,b,c];
        for (const [i,y] of heights.entries()) {
          if (y<Math.min(a[1],b[1],c[1]) || y>=Math.max(a[1],b[1],c[1])) continue;
          const cross = [];
          for (let m=0; m<3; m++) {
            const [l,bottom] = q[m], [r,top] = q[(m+1)%3];
            if ((bottom<=y) !== (top<=y)) cross.push(l+(r-l)*(y-bottom)/(top-bottom));
          }
          cuts[i].push([Math.min(...cross),Math.max(...cross)]);
        }
      }
    }
    for (const [i,y] of heights.entries()) {
      const end = east ? (y<44.38 ? 76.17 : 51.9) : 44.2;
      let covered = east ? (y<44.78 ? 2.18 : .5) : 1;
      for (const [left,right] of cuts[i].sort((a,b)=>a[0]-b[0])) {
        if (left>covered+.001 || covered>=end) break;
        covered=Math.max(covered,right);
      }
      expect(covered,JSON.stringify({east,sign,y})).toBeGreaterThanOrEqual(end-.001);
    }
  }
});

it('keeps coplanar rectangles edge-to-edge at slab returns and stepped parapets', () => {
  const { solids, walls } = draw('full');
  const groups = new Map<string, Rect[]>(), overlaps = [];
  for (const q of [...panels(solids), ...panels(walls)]) {
    const key = q.normal + '/' + (q.a===q.b ? q.a : q.d===q.e ? q.d : q.y);
    const match = groups.get(key) ?? [];
    for (const p of match) {
      const area = [Math.min(p.b,q.b)-Math.max(p.a,q.a), Math.min(p.e,q.e)-Math.max(p.d,q.d),
        Math.min(p.h,q.h)-Math.max(p.y,q.y)];
      if (area.filter(d=>d>.001).length===2 && area.every(d=>d>=0)) overlaps.push([p,q]);
    }
    match.push(q);
    groups.set(key,match);
  }
  expect(overlaps.slice(0,3)).toEqual([]);
});
