import { expect, it } from 'vitest';
import { Ray, Vector3 } from 'three';
import { citySheet } from '../../../tools/city/plant-survey';
import { doorBeds } from '../city/doorBeds';
import { entered } from '../city/mounds';
import { KIND } from '../city/format';
import { tileOf } from '../city/ground';
import { addBuilding, type HouseOut, Walls } from '../city/houses';
import { type Buffers, Solids, STUFF } from '../city/mesh';
import { GRAND_LIGHTS, GRAND_MASTS, grandLot, isGrandTower } from '../city/grandTowerPlan';
import { RED, mastsOf, redLamps } from '../city/redlamps';
import { Relief } from '../city/relief/parts';

const sheet = citySheet('-4_0');
const tower = sheet.tiles[14]!.buildings[6], drive = sheet.tiles[13]!.buildings[5];
const origin = (k: number): [number,number] => [-2048+k%4*128,(k>>2)*128];
const u = .927225191, v = .374504266;
function plan(x: number,z: number,k=14) {
  const a = x+7.35-(k===13 ? 128 : 0), b = z-112.13;
  return [a*u+b*v,a*v-b*u];
}

function draw(k: 13|14,detail: 'far'|'near'|'full') {
  const { h } = tileOf(sheet,k);
  const b = k===13 ? drive : tower;
  const corner = origin(k);
  const out: HouseOut = { corner,solids:new Solids(),low:new Solids(),walls:new Walls(),names:new Map(),
    stops:[],glows:[],relief:detail==='full' ? new Relief(...corner) : undefined };
  addBuilding(out,b,h,.45,detail==='far' ? null : { y:(x,z)=>h.at(x*100,z*100)/100+.15,kind:()=>KIND.pavement });
  return { stops:out.stops, solids:out.solids.buffers(), walls:out.walls.buffers(), trim:out.low!.buffers(),
    fronts:out.walls.fronts, relief:out.relief?.finish().relief };
}

it('leaves the visitor paths, east pavement and its turn to the plaza open on this lot only',()=>{
  const corner = origin(14), other = doorBeds(corner,undefined,[drive]);
  expect(doorBeds(origin(13),undefined,[tower])).toBeUndefined();
  expect(other?.kept).toHaveLength(1); // phone shop across the sheet boundary
  const spots = doorBeds(corner,undefined,[tower])!;
  const L = Math.hypot(38.42,-93.61), rx = 38.42/L, rz = -93.61/L;
  const east = (u: number,d: number): [number,number] => [15.77+u*rx-d*rz,121.63+u*rz+d*rx];
  const clear = entered(spots,false,7,.55), paving = entered(spots);
  // Pairs along the same opening can have different visitor targets.
  for (const [u,sine] of [[1.198,.027],[2.725,.027],[11.748,.023],[13.251,.023],[19.843,.011],
    [24.338,.011],[26.844,.011],[32.351,.011],[35.844,.011],[44.532,-.013],[49.112,-.173],
    [58.807,-.377],[63.624,-.377]]) {
    for (const t of [0,2.5,5.5]) {
      const p = east(u+t*sine,t*Math.sqrt(1-sine*sine));
      expect(clear(...p)).toBe(true);
      expect(paving(...p)).toBe(true);
    }
  }
  for (const p of [east(7,3),east(16,3),east(21,3),east(36,4),east(47,5),east(56,7),east(62,9)]) {
    expect(clear(...p)).toBe(true);
    expect(entered(other,false,7,.55)(...p)).toBe(false);
  }
  // Keep the strips of planting against the spandrels and across the road.
  for (const p of [east(7,.55),east(29,.55),east(42,.55),east(40,9),east(61,12)]) expect(clear(...p)).toBe(false);
});

it('recognises only the tower and the two-stage canopy, with their mapped corners and roof levels',()=>{
  const all = sheet.tiles.flatMap((t,k)=>t?.buildings.map(b=>grandLot(origin(k),b)) ?? []);
  expect(all.filter(Boolean)).toEqual(['drive','tower']);
  expect(sheet.tiles.flatMap(t=>t?.buildings ?? []).filter(isGrandTower)).toEqual([tower]);
  for (const [k,b] of [[13,drive],[14,tower]] as const) {
    expect(grandLot(origin(k),{...b,ring:b.ring.map((x,j)=>j===2 ? x+1 : x)})).toBeUndefined();
    expect(grandLot(origin(k),{...b,roofs:b.roofs.slice(1)})).toBeUndefined();
    expect(grandLot(origin(k+1),b)).toBeUndefined();
  }
});

it.each(['far','near','full'] as const)('leaves both surveyed rings in place at %s',detail=>{
  for (const [k,b,n] of [[13,drive,4],[14,tower,13]] as const) {
    const { stops,fronts,relief } = draw(k,detail);
    expect(stops).toEqual(detail==='far' ? [] : b.walls.flatMap((_,i)=>{
      const j = (i+1)%b.walls.length;
      return [b.ring[2*i]/100,b.ring[2*i+1]/100,b.ring[2*j]/100,b.ring[2*j+1]/100,b.base/10-1.2,b.base/10+b.height/10];
    }));
    expect(fronts.length).toBe(detail==='far' ? 0 : n*12);
    expect(relief?.length ?? 0).toBe(0);
  }
});

function vertices(b: Buffers,k: number) {
  const p = b.attributes.position.array;
  return Array.from({ length:p.length/3 },(_,j)=>{
    const [m,n] = plan(p[3*j],p[3*j+2],k);
    return new Vector3(m,p[3*j+1],n);
  });
}

it.each(['far','full'] as const)('sets the fourteen east columns, storey bands and skylobby at %s',detail=>{
  const { solids,walls } = draw(14,detail);
  const tips = vertices(solids,14).filter(p=>Math.abs(p.y-217.86)<.002 && Math.abs(p.x-25.297)<.002);
  const positions = [...new Set(tips.map(p=>+p.z.toFixed(3)))].sort((a,b)=>a-b);
  expect(positions).toHaveLength(28);
  for (let i=0; i<14; i++)
    expect((positions[2*i]+positions[2*i+1])/2).toBeCloseTo(4.647+7.2*i,3);

  const { wall, face, grid } = walls.attributes;
  const levels = [47.88,71.87,163.836,170.03,206.825,211.62], floors = [0,5,25,26,34,35];
  const counts = [0,0,0];
  const vtx = vertices(walls,14);
  for (const [j,p] of vtx.entries()) {
    if (p.y<47) continue;
    const side = Math.abs(p.x-25.297)<.002 ? 1 : Math.abs(p.z-101.724)<.002 ? 0 : 2;
    if (side===2) expect(p.z).toBeCloseTo(-.626,3);
    const band = levels.findIndex(y=>Math.abs(y-p.y)<.002);
    expect(band).toBeGreaterThanOrEqual(0);
    expect(face.array[4*j+3] & 127).toBe(35);
    const pitch = grid.array[4*j+1];
    expect(wall.array[4*j+1]/pitch).toBeCloseTo(floors[band],4);
    expect(wall.array[4*j+3]/pitch).toBeCloseTo(35,4);
    counts[side]++;
  }
  expect(counts).toEqual([20,20,20]);
});

it('keeps 12 steady beacons on the corners and both flashing ones at the mast tips',()=>{
  const list: number[] = [];
  redLamps(tower,list,256,384);
  redLamps(drive,list,128,384);
  expect(list.length).toBe(14*RED);
  expect(mastsOf(tower)).toEqual(GRAND_MASTS);
  const tips = GRAND_MASTS.map(({x,y1,z})=>({x,y:y1,z}));
  for (const [j,{x,y,z}] of [...GRAND_LIGHTS,...tips].entries()) {
    expect(list.slice(j*RED,j*RED+3)).toEqual([x+256,y,z+384]);
    if (j<12) expect(list[j*RED+3]).toBe(-1);
    else expect(list[j*RED+3]).toBeGreaterThanOrEqual(0);
  }
  expect(list[13*RED+3]).toBe(list[12*RED+3]);
});

function roofHeight(b: Buffers,k: number,m: number,n: number) {
  const ray = new Ray(new Vector3(m,240,n),new Vector3(0,-1,0));
  const vtx = vertices(b,k), idx = b.index, hit = new Vector3();
  let h = -Infinity;
  for (let j=0; j<idx.length; j+=3) {
    if (ray.intersectTriangle(vtx[idx[j]],vtx[idx[j+1]],vtx[idx[j+2]],false,hit))
      h = Math.max(h,hit.y);
  }
  return h;
}

it.each(['far','full'] as const)('keeps both canopy levels and the stepped roof at %s',detail=>{
  const a = draw(13,detail).solids, b = draw(14,detail).solids;
  for (const [m,n,y] of [[-18,72,31.639],[-18,12,32.916],[-18,31,32.916]])
    expect(roofHeight(a,13,m,n)).toBeCloseTo(y,3);
  for (const [m,n,y] of [[-12.66,59.7,224.52],[-5,82,220.089],[-7.2,29,222.025],[5,73,218.43],
    [12,64,216.13],[15,47,213.95],[14,39,211.62],[11,101.5,215.81]])
    expect(roofHeight(b,14,m,n),[m,n].join(',')).toBeCloseTo(y,3);
});

it('keeps the two beds on the ground inside the arrival bay, clear of its double doors',()=>{
  const { position,look } = draw(13,'full').trim.attributes;
  const { h } = tileOf(sheet,13);
  const p = position.array, L = Math.hypot(-8.85,21.55), xDoor = L-2.64-3.16;
  const sides = new Set<number>();
  let foundations = 0, signs = 0, leaves = 0;
  for (let i=0; i<p.length; i+=3) {
    const x = p[i], y = p[i+1], z = p[i+2], material = look.array[4*i/3+3];
    const u = ((x-113.83)*(-8.85)+(z-72.29)*21.55)/L;
    const depth = ((x-113.83)*21.55+(z-72.29)*8.85)/L;
    if (material===STUFF.board) {
      expect(y>29.39 && y<29.92 && depth>1.27 && depth<1.33).toBe(true);
      signs++;
    }
    if (material===STUFF.leaf) {
      expect(depth>.2 && depth<1.13 && Math.abs(u-xDoor)>1.5 && y>28.2 && y<29).toBe(true);
      sides.add(Math.sign(u-xDoor));
      leaves++;
    }
    if (Math.abs(y-27.78)<.001 && material===STUFF.stone) {
      const ground = h.at(100*x,100*z)/100;
      expect(ground>y && ground<28).toBe(true);
      foundations++;
    }
  }
  expect(sides.size).toBe(2);
  expect(signs>0 && leaves>0 && foundations>0).toBe(true);
});

// Horizontal slices through the actual triangles. Project each outward
// segment to azimuth as seen from inside the envelope. Missing junctions,
// backwards returns and open reveals leave angular gaps in this union.
function envelope(buffers: Buffers[],k: number,heights: number[],m: number,n: number) {
  const turns = heights.map(()=>[] as [number,number][]), full = 2*Math.PI;
  for (const mesh of buffers) {
    const vtx = vertices(mesh,k), idx = mesh.index;
    for (let j=0; j<idx.length; j+=3) {
      const a = vtx[idx[j]], b = vtx[idx[j+1]], c = vtx[idx[j+2]];
      const lo = Math.min(a.y,b.y,c.y), hi = Math.max(a.y,b.y,c.y);
      for (const [i,y] of heights.entries()) {
        if (y<lo || y>=hi) continue;
        let left = 0, right = 0;
        const q = [a,b,c];
        for (let v=0; v<3; v++) {
          const p = q[v], t = q[(v+1)%3];
          if ((p.y<=y)===(t.y<=y)) continue;
          const s = (y-p.y)/(t.y-p.y);
          const angle = Math.atan2(p.z+s*(t.z-p.z)-n,p.x+s*(t.x-p.x)-m);
          if (p.y>t.y) left = angle;
          else right = angle;
        }
        if (right<left) right+=full;
        if (right-left>=Math.PI) continue;
        turns[i].push([left,right]);
        if (right>Math.PI) turns[i].push([-Math.PI,right-full]);
      }
    }
  }
  const seams: string[] = [];
  for (const [j,row] of turns.entries()) {
    let a = -Math.PI;
    for (const [start,end] of row.sort((p,q)=>p[0]-q[0])) {
      if (start>a+.00003) seams.push([heights[j],a.toFixed(4),start.toFixed(4)].join('/'));
      a = Math.max(a,end);
    }
    if (a<Math.PI-.00003) seams.push(heights[j]+'/end');
  }
  return seams;
}

it.each(['far','full'] as const)('closes the glass and stone on all sides at %s',detail=>{
  const main = draw(14,detail), west = draw(13,detail);
  const low = [26.21,27.73,28.34,29.33,30.42,30.8];
  const high = [31.64,32.33,33.6,33.97,34.78,38,44.28,46.78,51.1,162.3,168.7,203.3,211.5];
  const cuts = (m: number,n: number,levels: number[])=>envelope([main.solids,main.walls],14,levels,m,n);
  expect(cuts(14,49,[...low,...high])).toEqual([]);
  expect(cuts(17,6,low)).toEqual([]);
  expect(cuts(-6,66,[...low,...high,214.07,215.97])).toEqual([]);
  expect(envelope([west.solids,west.walls],13,low,-18.2,22)).toEqual([]);
  expect(envelope([west.solids,west.walls],13,low,-17.6,46)).toEqual([]);
});
