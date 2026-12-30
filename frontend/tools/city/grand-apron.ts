// Independent check of the east walk. See grand-tower.ts --beds.
// Even on this tile check every byte outside the planting strips, and
// every loose item, lamp, surface and collider both inside and out.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeTops, PROP, TREE } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { THING } from '../../src/game/city/planting';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { cityIndex, citySheet, PACK, readCity } from './plant-survey';

function samples() {
  const roads = decodeRoads(readCity('roads')), tops = decodeTops(readCity('tops'));
  const boards = { ...boardsOf(cityIndex), marks:landmarksOf(PACK) }, life = cityIndex.towns.map(t=>lifeOf(t.name));
  const s = citySheet('-4_0');
  return ['low','medium','high','ultra'].map(quality=>{
    const fine = quality==='ultra', use = fine || quality==='high';
    const tile = buildNear(s,14,i=>life[i] ?? .3,{tops,key:[-.5,.45,.6],depths:false,finer:fine},boards,
      true,quality!=='low',fine,use ? {roads} : undefined)!;
    return {quality,tile};
  });
}

interface Baseline { quality: string; plants: number[]; soil: number[] }
export function oldBeds(): Baseline[] {
  return samples().map(({quality,tile})=>({
    quality,plants:[...tile.things],soil:Array.from({length:tile.points},(_,i)=>tile.ground.attributes.area.array[i*4+2]),
  }));
}

// Same byte representation as door-apron.ts. Reconstruct the previous
// values from just the old plants and the soil byte of each ground point.
function digest(...arrays:(ArrayBufferView | undefined)[]) {
  const h = createHash('sha256');
  for (const a of arrays) {
    h.update(String(a && 'length' in a ? a.length : undefined));
    if (a) h.update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
  }
  return h.digest('hex');
}

type Point = { x: number; z: number };
type Entry = Point & { ux: number; uz: number; m: number };
type Walk = Point & { id: number };

// Only the eastern doors. Project onto each of the actual visitor
// directions, including the diagonal approaches from the north.
function projection(A: Entry,x: number,z: number) {
  const dx = x-A.x, dz = z-A.z;
  return { u:dx*A.uz-dz*A.ux,d:dx*A.ux+dz*A.uz };
}

function east(x: number,z: number) {
  const L = Math.hypot(38.42,-93.61), rx = 38.42/L, rz = -93.61/L;
  return {u:(x-15.77)*rx+(z-121.63)*rz,d:(z-121.63)*rx-(x-15.77)*rz};
}

function inWalk(doors: Entry[],x: number,z: number) {
  const {u,d} = east(x,z);
  if (u>2.88 && u<51.71 && d>.41 && d<7.31) return true;
  if (u>54.33 && u<61.86 && d>5.76 && d<9.73) return true;
  if (u>55.68 && u<63.21 && d>3.92 && d<8) return true;
  if (u>58.09 && u<65.62 && d>7.04 && d<10.9) return true;
  return doors.some(p=>{
    const {u,d} = projection(p,x-1792,z+384);
    return Math.abs(u)<1.62 && d>-.52 && d<7.08;
  });
}

function counts(a: Float32Array,doors: Entry[],walks: Walk[]) {
  const ids = new Set<number>(), seen = new Set<Walk>();
  let blocked = 0, free = Infinity;
  for (let i=0; i<a.length; i+=THING) {
    if (a[i]!==PROP.tree || a[i+5]>>3!==TREE.shrub) continue;
    const x = a[i+1]-1792, z = a[i+3]+384, r = .58*a[i+6]*a[i+7];
    // A shrub's slope shears its vertical coordinate only (plantNodes).
    let gap = Infinity;
    for (const door of doors) {
      const {u,d} = projection(door,x,z);
      if (d<-.5 || d>7) continue;
      gap = Math.min(gap,Math.abs(u)-r);
    }
    free = Math.min(free,gap);
    if (gap<.24) blocked++;
    const f = east(x+1792,z-384);
    if (f.u<0 || f.u>66 || f.d<-.5 || f.d>11) continue;
    for (const w of walks) {
      if (Math.hypot(w.x-x,w.z-z)<r+.24) {
        ids.add(w.id);
        seen.add(w);
      }
    }
  }
  return {blocked,free,points:seen.size,people:ids.size};
}

export function bedChanges(file: string,entries: Entry[],walks: Walk[]) {
  const baseline: Baseline[] = JSON.parse(readFileSync(file,'utf8'));
  const doors = entries.filter(p=>p.m>24.9);
  assert.equal(doors.length,13);
  const results = samples();
  assert.equal(baseline.length,results.length);
  return results.map(({quality,tile},index)=>{
    const {quality:oldQuality,plants,soil} = baseline[index];
    assert.equal(quality,oldQuality);
    const old = Float32Array.from(plants), a = tile.things, area = tile.ground.attributes.area.array;
    const original = area.slice();
    assert.equal(soil.length,tile.points);
    const {position,normal,at} = tile.ground.attributes;
    let restored = 0;
    for (let i=0; i<tile.points; i++) {
      const j = 4*i+2;
      if (soil[i]===area[j]) continue;
      assert(inWalk(doors,position.array[3*i],position.array[3*i+2]));
      assert.equal(area[j],0);
      original[j] = soil[i];
      restored++;
    }
    let next = 0;
    for (let i=0; i<old.length; i+=THING) {
      if (old[i]===a[next] && old[i+1]===a[next+1] && old[i+3]===a[next+3]) {
        assert.deepEqual(old.subarray(i,i+THING),a.subarray(next,next+THING));
        next+=THING;
      } else {
        assert.equal(old[i],PROP.tree);
        assert.equal(old[i+5]>>3,TREE.shrub);
        assert(inWalk(doors,old[i+1],old[i+3]));
      }
    }
    assert.equal(next,a.length);
    const before = counts(old,doors,walks), after = counts(a,doors,walks);
    console.error(quality,'removed',(old.length-a.length)/THING,'soil',restored,before,after);
    assert(before.blocked>0 && before.points>0 && !after.blocked && !after.points);
    const record = (plants:Float32Array, dirt:typeof area)=>({
      props:digest(plants,tile.loose,tile.lamps),
      paving:digest(position.array,normal.array,dirt,at.array,tile.ground.index),
    });
    return {name:'-4_0',k:14,quality,before:record(old,original),after:record(a,area)};
  });
}
