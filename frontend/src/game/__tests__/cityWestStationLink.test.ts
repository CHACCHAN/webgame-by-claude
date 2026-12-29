import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeSheet, PROP, TREE } from '../city/format';
import { tileOf } from '../city/ground';
import { Walls } from '../city/houses';
import { FINE, GLOW_STEP, MARGIN, WIDE, tileLight } from '../city/light';
import { Solids, type Buffers } from '../city/mesh';
import { STREET_TREES, THING } from '../city/planting';
import { withStations } from '../city/stations';
import { GLOW } from '../city/shops';
import { addWestLink, LINK_SOFFIT, westLink } from '../city/westStationLink';
import { westStoreDoors } from '../city/westStoreApproach';
import { storeFace } from '../city/westStorePlan';

const read = (n: number) =>
  withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-2_'+n+'.bin'))));
const main = read(1), store = read(2);
const corner = [-1024,896] as const, block = main.tiles[12]!.buildings[2];
const p = store.tiles[0]!.buildings[5].ring.map(v=>v/100);
const f = storeFace(p,37.5,4);
const near: Mesh[] = [], far: Mesh[] = [];
const material = new MeshBasicMaterial({side:DoubleSide});
const rows: Float32Array[] = [], covers: number[][] = [];
function mesh(b: Buffers,z: number) {
  const m = new Mesh(geometryOf(b,new Vector3()),material);
  m.position.set(-1024,0,z);
  m.updateMatrixWorld();
  return m;
}
function sight(objects: Mesh[], a: Vector3,b: Vector3) {
  const delta = b.clone().sub(a), len = delta.length();
  return new Raycaster(a,delta.normalize(),0,len).intersectObjects(objects,false);
}

describe('the walk between the two Shinjuku west station buildings', () => {
  beforeAll(() => {
    for (const [sheet,k,z] of [[main,12,896],[store,0,1024],[store,4,1152]] as const) {
      const t = buildNear(sheet,k,()=>.35,undefined,undefined,true)!;
      if(sheet===store) rows.push(t.things);
      if(k===4) continue;
      for(let i=0;i<t.roofs.length;i+=9) {
        covers.push(t.roofs.slice(i,i+9).map((v,j)=>v+(j===8?0:j%2?z:-1024)));
      }
      near.push(...[t.solids,t.walls,t.little,t.tall].map(b=>mesh(b,z)));
      const d = buildFar({...sheet,tiles:sheet.tiles.map((v,j)=>j===k?v:null)},()=>.35);
      far.push(...[d.solids,d.walls].map(b=>mesh(b,sheet.j*512)));
    }
  });
  afterAll(() => {
    for(const m of [...near,...far]) m.geometry.dispose();
    material.dispose();
  });

  it('requires both matching roofs and the wall they meet regardless of roof order', () => {
    const pair = westLink(corner,block);
    expect(pair?.lower).toBe(block.roofs[16]);
    expect(pair?.upper).toBe(block.roofs[25]);
    expect(westLink(corner,{...block,roofs:[...block.roofs].reverse()})).toEqual(pair);
    expect(westLink([-1024,1024],block)).toBeNull();
    const ring = [...block.ring]; ring[27]++;
    expect(westLink(corner,{...block,ring})).toBeNull();
    for(const index of [16,25]) {
      const roofs = [...block.roofs], r = roofs[index];
      roofs[index] = { ...r, y:[r.y[0]+1] };
      expect(westLink(corner,{...block,roofs})).toBeNull();
      roofs[index] = { ...r, ring:[...r.ring] };
      roofs[index].ring[0]++;
      expect(westLink(corner,{...block,roofs})).toBeNull();
    }
  });

  it('shows the first person out at the east jamb across the full width of the approach', () => {
    // Chest of 2554295028, 1798099949 s. Old pair of walls intercepted
    // all 24 lines of sight about two metres short of this point.
    const person = new Vector3(-970.763,39.53,1002.682);
    for(const objects of [near,far]) {
      for(const u of [2.2,3.5,5.5,7.45]) for(const d of [.38,.87,1.2,1.72,2.3,2.9]) {
        const at = new Vector3(-1024+f.x(u,d),39.962,1024+f.z(u,d));
        expect(sight(objects,at,person)).toHaveLength(0);
      }
      expect(sight(objects,new Vector3(-968.528,40.039,997.665),person)).toHaveLength(0);
    }
  });

  it('keeps the covered return open in both directions at the ground floor only', () => {
    for (const objects of [near,far]) for(const z of [995.34,997.51,999.25,1001.91]) {
      const w = new Vector3(-973.82,39.64,z), e = new Vector3(-967.5,39.64,z);
      expect(sight(objects,w,e)).toHaveLength(0);
      expect(sight(objects,e,w)).toHaveLength(0);
      w.y = e.y = 45.43;
      // The lower of the two roof pieces must not double the outer faces.
      expect(sight(objects,w,e)).toHaveLength(2);
      const a = new Vector3(-970.264,40.2,z);
      const hits = sight(objects,a,new Vector3(a.x,46,z));
      expect(hits.at(-1)?.point.y).toBeCloseTo(37.5+LINK_SOFFIT,3);
      expect(hits.at(-1)?.face?.normal.y).toBeLessThan(-.999);
    }
  });

  it('continues the boarded corner without a freestanding partition in the walking lane', () => {
    for(const objects of [near,far]) for(const x of [-972.23,-970.813,-968.03]) {
      const p = new Vector3(x,39.653,997.83);
      const hits = sight(objects,p,new Vector3(x,39.653,993.1));
      const line = 994.01+(x+972.64)*.8/4.84;
      expect(hits[0]?.point.z).toBeGreaterThan(line);
      expect(hits[0]?.point.z).toBeLessThan(line+.14);
    }
  });

  it('keeps both signs clear above the station doorway, including the first letter', () => {
    const eye = new Vector3(-991.724,40.648,992.385);
    for(const [left,right,y,d] of [[1.55,8.729,8.223,1.24],[2.29,7.62,4.611,.548]]) {
      for(const t of [.05,.21,.5,.7,.94]) {
        const u = left+t*(right-left);
        const letter = new Vector3(-1024+f.x(u,d),37.5+y,1024+f.z(u,d));
        // Only the adjacent main building, never the sign itself.
        for (const objects of [near.slice(0,4),far.slice(0,2)]) {
          expect(sight(objects,eye,letter)).toHaveLength(0);
        }
      }
    }
  });

  it('lights the return sign between the corner and the downpipe, clear from both approaches', () => {
    const wall = storeFace(block.ring.map(v=>v/100),37.5,13);
    const point = (u: number,y: number,d: number) =>
      new Vector3(-1024+wall.x(u,d),37.5+y,896+wall.z(u,d));
    for(const u of [.32,1.21,2.098]) for(const h of [2.07,2.43,2.738]) {
      const front = point(u,h,.14);
      // The light box belongs to the local street stream (tall).
      expect(sight([near[3]],front,point(u,h,.073))).toHaveLength(1);
      for(const eye of [new Vector3(-973.435,40.01,1003.137),new Vector3(-968.931,39.93,1001.54)]) {
        expect(sight(near,eye,front)).toHaveLength(0);
      }
    }
  });

  it('carries a little light to the foot of the hoarding and the eastern jamb', () => {
    for(const close of [false,true]) {
      const glows: number[] = [];
      addWestLink({solids:new Solids(),low:new Solids(),walls:new Walls(),glows,stops:[],names:new Map(),corner},
        block.ring.map(v=>v/100),37.5,close);
      expect(glows).toHaveLength(close ? 3*GLOW : 0);
      if (!close) continue;
      const { glow } = tileLight(main,12,tileOf(main,12).h,glows,null,[0,1,0]);
      const at = (x: number,z: number) =>
        glow[3*((MARGIN+Math.floor(z/FINE))*WIDE+MARGIN+Math.floor(x/FINE))]*GLOW_STEP;
      expect(at(51,99)).toBeGreaterThan(.01);
      expect(at(53,107)).toBeGreaterThan(0);
      expect(at(85,93)).toBe(0);
    }
  });

  it('stops rain under the soffit and the station awning without shading the open paving', () => {
    // As in Rain: convex quads of either winding, tested in world space.
    const wet = (x: number,z: number) => !covers.some(q => {
      const side = [0,2,4,6].map(i=>{
        const j = (i+2)%8;
        return (q[j]-q[i])*(z-q[i+1])-(q[j+1]-q[i+1])*(x-q[i]);
      });
      return Math.min(...side)>=0 || Math.max(...side)<=0;
    });
    expect(covers.filter(q=>Math.abs(q[8]-43.04)<.001)).toHaveLength(2);
    expect(covers.filter(q=>Math.abs(q[8]-43.001)<.001)).toHaveLength(1);
    for (const [x,z] of [[-971.7,1001],[-969.41,999.03],[-971.51,1002.34],[-970.37,1002.41]]) {
      expect(wet(x,z)).toBe(false);
    }
    for(const u of [1,2.64,7.01]) {
      expect(wet(-1024+f.x(u,.68),1024+f.z(u,.68))).toBe(false);
      expect(wet(-1024+f.x(u,2.43),1024+f.z(u,2.43))).toBe(true);
    }
  });

  it('keeps low branches off the three doors across the tile boundary', () => {
    const north = westStoreDoors([-1024,1024])!, south = westStoreDoors([-1024,1152])!;
    expect(westStoreDoors([-896,1024])).toBeUndefined();
    expect(westStoreDoors([-1024,896])).toBeUndefined();
    expect(north(15.398,33.463)).toBe(true);
    expect(south(30.431,40.506)).toBe(true);
    expect(south(41.761,76.419)).toBe(true);
    expect(south(14.92,3.77)).toBe(false);
    let kept = 0;
    for (const [i,things] of rows.entries()) for(let j=0;j<things.length;j+=THING) {
      if(things[j]!==PROP.tree || things[j+5]>>3!==TREE.shrub) continue;
      kept++;
      const reach = STREET_TREES[TREE.shrub].reach*things[j+6]*things[j+7];
      for (const [side,a,b] of [[2,26.35,33.06],[2,160.88,168.11],[1,.98,11.12]]) {
        const face = storeFace(p,37.5,side);
        const x = things[j+1]-face.bx, z = things[j+3]+128*i-face.bz;
        const u = x*face.rx+z*face.rz, d = x*face.nx+z*face.nz;
        if(u+reach<a || u-reach>b) continue;
        expect(d+reach<0 || d-reach>1.3).toBe(true);
      }
    }
    expect(kept).toBeGreaterThan(10);
  });
});
