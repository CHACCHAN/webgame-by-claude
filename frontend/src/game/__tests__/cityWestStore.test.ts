import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Triangle, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeSheet } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { Solids, STUFF, Wires, type Buffers } from '../city/mesh';
import { GLOW, type Plane } from '../city/shops';
import { withStations } from '../city/stations';
import { addWestStore } from '../city/westStore';
import { isWestStore, STORE_SIDES, storeFace } from '../city/westStorePlan';

const corner = [-1024,1024] as const;
const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-2_2.bin'))));
const block = sheet.tiles[0]!.buildings[5], p = block.ring.map(v=>v*.01);
const faces = STORE_SIDES.map(i=>storeFace(p,37.5,i));
const [south,bevel,west,fold,north] = faces;
const material = new MeshBasicMaterial({side:DoubleSide});
const geometry = (b: Buffers) => new Mesh(geometryOf(b,new Vector3()),material);

function onlyStore(near: boolean) {
  const faces = new Walls(), tall = new Solids(), low = new Solids();
  const out: HouseOut = {
    walls:faces,solids:new Solids(),low,glows:[],names:new Map(),stops:[],corner,
    street:near ? {tall,low,faces,wires:new Wires(),boards:{guides:[],plates:[]},lamps:[],posts:[]} : undefined,
  };
  addWestStore(out,p,37.5,near);
  return { out, tall, low };
}

function good({attributes: a,index}: Buffers) {
  const v = a.position.array, n = a.normal.array, paint = a.look?.array;
  if (!v.every(Number.isFinite) || !index.every(k => k*3<v.length)) return false;
  const t = new Triangle(), normal = new Vector3(), face = new Vector3();
  for (let j=0;j<index.length;j+=3) {
    const i = index[j], k = index[j+1], m = index[j+2];
    t.a.fromArray(v,3*i); t.b.fromArray(v,3*k); t.c.fromArray(v,3*m);
    if (t.getArea()<1e-7) return false;
    normal.fromArray(n,4*i);
    if (normal.length()<125 || normal.dot(t.getNormal(face))<62) return false;
    if (paint && (paint[4*i+3]!==paint[4*k+3] || paint[4*i+3]!==paint[4*m+3])) return false;
  }
  return true;
}

function depth(objects: Mesh[], f: Plane, x: number, y: number, d = 2) {
  const ray = new Raycaster(new Vector3(...f.p(x,y,d)),new Vector3(-f.nx,0,-f.nz),0,d+.114);
  return d-ray.intersectObjects(objects,false)[0]?.distance;
}

describe('west forecourt to Koshu-kaido', () => {
  const near = onlyStore(true), far = onlyStore(false);
  let tile: ReturnType<typeof buildNear>;
  let detailed: Mesh[], distant: Mesh[];

  beforeAll(() => {
    tile = buildNear(sheet,0,()=>.35);
    detailed = [tile!.walls,tile!.solids,tile!.little,tile!.tall].map(geometry);
    const block = buildFar({...sheet,tiles:sheet.tiles.map((t,i)=>i===0?t:null)},()=>.35);
    distant = [block.solids,block.walls].map(geometry);
  });
  afterAll(() => {
    for (const m of [...detailed,...distant]) m.geometry.dispose();
    material.dispose();
  });

  it('follows only the five faces of this measured block including both bevels', () => {
    expect(isWestStore(corner,block)).toBe(true);
    expect(isWestStore([-1024,896],block)).toBe(false);
    expect(isWestStore(corner,{...block,base:block.base+1})).toBe(false);
    expect(isWestStore(corner,{...block,roofs:[...block.roofs].reverse()})).toBe(true);
    expect(sheet.tiles[0]!.buildings.filter(b => isWestStore(corner,b))).toEqual([block]);
    for(let i=0;i<16;i++) {
      const ring = [...block.ring]; ring[i]++;
      expect(isWestStore(corner,{ ...block, ring })).toBe(false);
    }
    for(const i of [0,1,3,9,13,15,25,31]) {
      const roofs = block.roofs.slice();
      roofs[i] = {...roofs[i],y:[roofs[i].y[0]+1]};
      expect(isWestStore(corner,{...block,roofs})).toBe(false);
    }
    expect(faces.map(f=>+f.L.toFixed(3))).toEqual([42.052,11.346,195.681,9.529,40.969]);
  });

  it('generates well oriented non-degenerate triangles and only lights the nearby street stream', () => {
    for (const scene of [near,far]) {
      const pieces = [scene.out.solids,scene.tall,scene.low];
      for (const item of [...pieces,scene.out.walls]) expect(good(item.buffers())).toBe(true);
      expect(scene.out.stops).toEqual([]);
      const litCount = (o: Solids) => o.buffers().attributes.look.array.filter((v,i) => i%4===3 && v===STUFF.board).length;
      expect(litCount(scene.out.solids)+litCount(scene.low)).toBe(0);
      expect(litCount(scene.tall)>0).toBe(scene===near);
      expect(scene.out.glows.every(Number.isFinite)).toBe(true);
      expect(scene.out.glows.length%GLOW).toBe(0);
      expect(scene.out.glows.length>0).toBe(scene===near);
    }
  });

  it('leaves every collision plane in place, including the two short sides', () => {
    const {stops,posts} = tile!;
    expect(posts.length/4).toBe(57);
    for(const f of faces) {
      let matches = 0;
      for(let j=0;j<stops.length;j+=6) {
        if (Math.hypot(stops[j]-f.ax,stops[j+1]-f.az,stops[j+2]-f.bx,stops[j+3]-f.bz)>.001) continue;
        expect(stops[j+4]).toBeCloseTo(36.3);
        expect(stops[j+5]).toBeCloseTo(74.1);
        matches++;
      }
      expect(matches).toBe(1);
    }
  });

  it('keeps a clear head above even the high side of each pavement under a shop canopy', () => {
    const parts = [near.out.solids,near.out.walls,near.tall].map(o=>geometry(o.buffers()));
    for(const [f,a,b,foot] of [[north,.73,9.28,1.39],[north,16.73,23.36,2.08],
      [west,58.95,68.55,2.69],[west,91.1,100.48,2.75],[bevel,1.07,10.27,2.34]] as const) {
      let furthest = 0;
      for(let i=0;i<=31;i++) for(const h of [.18,1,1.91]) {
        const d = depth(parts,f,a+(b-a)*i/31,foot+h,1.91);
        furthest = Math.max(d,furthest);
      }
      expect(furthest).toBeGreaterThan(.08);
      expect(furthest).toBeLessThan(.172);
    }
    for(const m of parts) m.geometry.dispose();
    // Three pairs of doors in the final street tile. Check both the
    // glass and each tall handle. These cannot hide behind shop signs.
    for (let j=0;j<3;j++) {
      const u = 16.721+(23.481-16.721)*(j+.5)/3;
      expect(depth(detailed,north,u+.467,2.4)).toBeCloseTo(.086,2);
      for (const dx of [-.088,.088]) expect(depth(detailed,north,u+dx,2.4)).toBeCloseTo(.163,2);
    }
  });

  it('retains the angled awnings, three vertical banners and arched opening at both distances', () => {
    for (const models of [detailed,distant]) {
      for (const a of [13.56,21,28.1,35.39]) {
        expect(depth(models,north,a,6.086)).toBeCloseTo(1.36,1);
        expect(depth(models,north,a,9.264)).toBeCloseTo(.46,1);
      }
      for(const u of [2.74,4.76,6.81]) expect(depth(models,fold,u,19.46)).toBeGreaterThan(.699);
      expect(depth(models,bevel,bevel.L/2+.16,10.623)).toBeGreaterThan(.13);
      expect(depth(models,bevel,1.741,10.623)).toBeLessThan(.113);
      expect(depth(models,south,4.209,21.1)).toBeCloseTo(.247,2);
      expect(depth(models,west,14.301,19.03)).toBeGreaterThan(.145);
    }
  });

  it('matches awning and banner edges independently of the ten camera anchors', () => {
    const camera = new PerspectiveCamera(32.936,1280/853,.1,1000);
    camera.position.set(-1071.448,40.602,935.753);
    camera.lookAt(-1041.376,50.81,975.698);
    camera.updateMatrixWorld();
    const marks = [
      [north,12.65,9.669,.346,277,631],[north,18.84,9.669,.346,352,631],
      [north,19.79,9.669,.346,364,632],[north,25.89,9.669,.346,441,632],
      [north,26.96,9.669,.346,454,631],[north,33.12,9.669,.346,534,632],
      [north,34,9.669,.346,546,631],[north,40.66,9.669,.346,631,631],
      [fold,1.8,28.56,.72,662,377],[fold,7.73,28.56,.72,732,381],
      [fold,1.8,10.52,.72,660,607],[fold,7.73,10.52,.72,732,610],
    ] as const;
    for(const [f,u,h,d,x,y] of marks) {
      const point = new Vector3(...f.p(u,h,d)).add(new Vector3(corner[0],0,corner[1])).project(camera);
      expect(Math.hypot(640*(1+point.x)-x,426.5*(1-point.y)-y)).toBeLessThan(13);
    }
  });
});
