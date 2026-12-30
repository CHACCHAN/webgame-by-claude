import { expect, it } from 'vitest';
import { citySheet } from '../../../tools/city/plant-survey';
import { KIND } from '../city/format';
import { tileOf } from '../city/ground';
import { addBuilding, type HouseOut, Walls } from '../city/houses';
import { type Buffers, Solids } from '../city/mesh';
import { isNarukoFront, NARUKO_LIGHTS, NARUKO_TOP } from '../city/narukoFrontPlan';
import { RED, redLamps } from '../city/redlamps';
import { PART, PUT, Relief } from '../city/relief/parts';

const sheet = citySheet('-4_0');
const { tile, h } = tileOf(sheet, 12);
const b = tile!.buildings[4];
const L = Math.hypot(34.64,12.69), ux = 34.64/L, uz = 12.69/L;
const local = (x: number, z: number) => [(x-84.18)*ux + (z-52.73)*uz, (z-52.73)*ux - (x-84.18)*uz];

function draw(detail: 'far' | 'near' | 'full') {
  const out: HouseOut = { corner: [-2048,384], solids: new Solids(), low: new Solids(), walls: new Walls(), names: new Map(),
    stops: [], glows: [], relief: detail === 'full' ? new Relief(-2048,384) : undefined };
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

it('matches the one surveyed building including the stair head and lower wings', () => {
  const homes = sheet.tiles.flatMap(t => t?.buildings ?? []);
  expect(homes.filter(isNarukoFront)).toEqual([b]);
  expect(isNarukoFront({ ...b, ring:b.ring.map((p,i)=>p+(i===3 ? 1:0)) })).toBe(false);
  expect(isNarukoFront({ ...b, roofs:b.roofs.slice(1) })).toBe(false);
});

it.each(['far','near','full'] as const)('keeps the two measured slab sequences and surveyed footprint in %s', detail => {
  const { solids, walls, stops, fronts } = draw(detail);
  const skin = panels(solids), rooms = panels(walls);
  const slabs = (u: number) => skin.filter(q => q.a<=u && u<=q.b && q.d===0 && q.e===0 && q.h-q.y>.32 && q.h-q.y<.4)
    .map(q=>q.h).sort((a,b)=>a-b);
  const west = slabs(5), east = slabs(28);
  expect(west).toHaveLength(19);
  expect(east).toHaveLength(16);
  expect(west[0]).toBe(30.5);
  expect(west[18]).toBe(86.38);
  expect(Math.abs(east[0]-33.59)).toBeLessThan(.02);
  expect(Math.abs(east[15]-80.06)).toBeLessThan(.05);
  expect(skin.some(q=>q.a===25.02 && q.b===36.48 && q.y===29.18 && q.h===29.35 && q.d===-.065)).toBe(true);
  expect(rooms.filter(q=>q.d===-2.1 && q.e===-2.1 && q.h>80)).toHaveLength(2);
  for (const mesh of [walls,solids]) {
    const p = mesh.attributes.position.array;
    let out = -Infinity;
    for (let k=0; k<p.length; k+=3) out = Math.max(out, local(p[k],p[k+2])[1]);
    expect(out).toBeLessThan(.00002);
  }
  expect(stops).toEqual(detail === 'far' ? [] : b.walls.flatMap((_,i) => {
    const j = (i+1)%b.walls.length;
    return [b.ring[2*i]/100,b.ring[2*i+1]/100,b.ring[2*j]/100,b.ring[2*j+1]/100,b.base/10-1.2,b.base/10+b.height/10];
  }));
  expect(fronts).toHaveLength(detail === 'far' ? 0 : 12);
});

it('carries all four steady lights on the parapet, including their sheet offsets', () => {
  const r: number[] = [], deck = panels(draw('far').solids).filter(q=>q.y===NARUKO_TOP && q.h===q.y);
  redLamps(b,r,0,384);
  expect(r).toHaveLength(4*RED);
  for (const [i,p] of NARUKO_LIGHTS.entries()) {
    expect(r.slice(i*RED,(i+1)*RED)).toEqual([p.x,p.y,p.z+384,-1]);
    const [u,d] = local(p.x,p.z);
    expect(deck.some(q=>q.a+.08<=u && q.b-.08>=u && q.d+.08<=d && q.e-.08>=d)).toBe(true);
    expect(p.y-NARUKO_TOP).toBeCloseTo(.59,4);
  }
});

it('builds the 16 east railings with the relief system and backs them at every level of detail', () => {
  for (const detail of ['full','near','far'] as const) {
    const { relief, walls } = draw(detail);
    const grilles = panels(walls).filter(q=>q.a===25.02 && q.b===36.48 && q.d===-.13);
    expect(grilles).toHaveLength(16);
    expect(grilles.every(q=>Math.abs(q.h-q.y-1.12)<.001)).toBe(true);
    if (!relief) continue;
    const p = new Float32Array(relief.buffer, relief.byteOffset, relief.length);
    const bays = new Map<number, number>();
    for (let i=0; i<relief.length; i+=PUT) if ((relief[i+3]&255) === PART.rail) {
      const [u,d] = local(p[i]+2048,p[i+2]-384);
      if (u < 25) continue;
      expect(Math.abs(d+.074)).toBeLessThan(.001);
      bays.set(p[i+1], (bays.get(p[i+1]) ?? 0)+1);
    }
    expect(bays.size).toBe(16);
    expect([...bays.values()].every(n=>n===14)).toBe(true);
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
