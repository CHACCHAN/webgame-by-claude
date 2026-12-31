import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Triangle, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeSheet } from '../city/format';
import { FRONT } from '../city/fronts';
import { Walls, type HouseOut } from '../city/houses';
import { Solids, STUFF, Wires, type Buffers } from '../city/mesh';
import { GLOW, type Plane } from '../city/shops';
import { withStations } from '../city/stations';
import { addWestStore } from '../city/westStore';
import { FLAGPOLES } from '../city/westStoreGarden';
import { MAIN_DOORS, STATION_PASSAGE } from '../city/westStoreFront';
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

  it('keeps the surveyed walls behind the new fronts, their ends too, up to where they show over them', () => {
    const [solids,walls] = distant, all = tile!.walls.attributes.position.array, one = walls.geometry.attributes.position.array;
    for (const at of [one,all]) for (const f of faces) for (let i=0;i<at.length;i+=3) {
      const x = at[i]-f.bx, z = at[i+2]-f.bz, u = x*f.rx+z*f.rz, d = x*f.nx+z*f.nz, y = at[i+1]-37.5;
      // (near by the halls have their own panes in the lowest storeys)
      if (u<.1 || u>f.L-.1 || y>33.3 || (at===all && y<11.9) || d<-.03 || d>.2) continue;
      expect([+u.toFixed(2),+y.toFixed(2),+d.toFixed(3)]).toEqual('nothing');
    }
    for (const f of faces) for (const y of [2.1,8.3,20.2,33.2,33.7]) for (let u=.4;u<f.L-.3;u+=.73) {
      expect(depth([solids],f,u,y)).toBeGreaterThan(depth([walls],f,u,y) || -9);
    }
    // the lifts' housing over the south front
    for (const u of [3.4,8,13]) expect(depth([solids],south,u,41.3)).toBeGreaterThan(depth([walls],south,u,41.3)+.15);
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
    for(const [f,a,b,foot] of [[north,.73,9.28,1.39],[north,...MAIN_DOORS,2.08],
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
      const u = MAIN_DOORS[0]+(MAIN_DOORS[1]-MAIN_DOORS[0])*(j+.5)/3;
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

  it('grounds the three flagpoles on the garden slab and keeps the service wall free of stock ads', () => {
    // Use the complete tile, so an extra sign added by pieces()
    // behind the new shopfront fails this test.
    const attrs = tile!.walls.attributes, face = attrs.face.array, pos = attrs.position.array;
    let stock = 0;
    for (let j=0;j<pos.length;j+=3) {
      if (face[j/3*4]!==FRONT.board) continue;
      const x = pos[j]-west.bx, h = pos[j+1]-37.5, z = pos[j+2]-west.bz;
      const u = x*west.rx+z*west.rz, d = x*west.nx+z*west.nz;
      if (u>-14 && u<146.3 && d>-28.71 && d<-22 && h>33 && h<44.75) stock++;
    }
    expect(stock).toBe(0);
    for (const objects of [detailed,distant]) for(const x of FLAGPOLES) {
      const hit = (u: number,h: number) => new Raycaster(
        new Vector3(...fold.p(u,h,-2.58)),new Vector3(0,-1,0),0,1)
        .intersectObjects(objects,false)[0]?.point.y;
      expect(hit(x,41.2)).toBeCloseTo(37.5+40.65,2);
      expect(hit(x+.26,33.19)).toBeCloseTo(37.5+33,2);
    }
  });

  it('keeps the low side of the three main door pairs in the original paving', () => {
    // The station wall is in -2_2, but its forecourt is across the
    // 512 m sheet boundary, in the southernmost row of -2_1.
    const square = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-2_1.bin'))));
    const ground = geometry(buildNear(square,12,()=>.35)!.ground);
    ground.position.z = -128;
    ground.updateMatrixWorld();
    const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0),0,2);
    for(let i=0;i<3;i++) {
      const [a,b] = MAIN_DOORS;
      const x = a+(b-a)*(i+.5)/3;
      ray.ray.origin.set(...north.p(x,1.8,.128));
      const y = ray.intersectObject(ground,false)[0].point.y-37.5;
      expect(y).toBeGreaterThan(.485);
      expect(y).toBeLessThan(.654);
      expect(depth(detailed,north,x+.27,y+.171)).toBeCloseTo(.086,2);
    }
    ground.geometry.dispose();
  });

  it('leaves the station opening clear to its eastern return', () => {
    // A group leaving together reaches u=.036 at d=.28, with the
    // outside shoulder overlapping the entrance around the corner.
    const wall = near.out.walls.buffers().attributes;
    const k = wall.grid.array.findIndex((v,i)=>i%4===3 && v===1);
    expect(k).toBeGreaterThan(0);
    expect(wall.grid.array[k-1]).toBeCloseTo(STATION_PASSAGE,3);
    const parts = [near.out.solids,near.out.walls,near.tall].map(o=>geometry(o.buffers()));
    for(const u of [.006,.036,.159,.21,.762,1.768,2.012,3.5]) for(const y of [1.17,1.87,2.41,2.92]) {
      expect(depth(parts,north,u,y)).toBeCloseTo(.086,3);
    }
    for(const m of parts) m.geometry.dispose();
  });

  it('puts the existing trip endpoints on openings along the varying grade', () => {
    // u measured from the junction with the preceding wall, ground
    // at d=.12 m in the original survey. All 18 endpoints used by
    // the four regions lie in one of these six groups.
    const groups = [
      [north,[.762,.88,1.768,2.012],.801,.844],
      [west,[28.798,29.126,29.243,30.726],1.641,1.777],
      [west,[116.725,117.473,117.479,118.074],.319,.349],
      [west,[150.843,151.162],.197,.199],
      [west,[163.994,163.997],1.644,1.645],
      [bevel,[10.544,10.663],2.58,2.621],
    ] as const;
    const {position,face,grid} = near.out.walls.buffers().attributes;
    const pos = position.array;
    for(const [f,points,low,high] of groups) for(const u of points) {
      let covered = false;
      for(let i=0;i<pos.length/3;i+=4) {
        const width = grid.array[4*i+2];
        if(face.array[4*i]!==FRONT.pane || !width) continue;
        const dx = pos[3*i]-f.bx, dz = pos[3*i+2]-f.bz;
        const centre = dx*f.rx+dz*f.rz+grid.array[4*i+1];
        if(Math.abs(dx*f.nx+dz*f.nz-.086)>.001 || Math.abs(centre-u)+.27>width/2) continue;
        expect(pos[3*i+1]-37.5).toBeLessThanOrEqual(low);
        expect(pos[3*i+7]-37.5-high).toBeGreaterThan(1.91);
        covered = true;
      }
      expect(covered,u+' m').toBe(true);
    }
  });

  it('checks the awning, banners and flagpoles against fifteen more image marks', () => {
    const camera = new PerspectiveCamera(32.936,1280/853,.1,1000);
    camera.position.set(-1071.448,40.602,935.753);
    camera.lookAt(-1041.376,50.81,975.698);
    camera.updateMatrixWorld();
    const marks = [
      [north,12.65,9.669,.346,277,631],[north,18.84,9.669,.346,352,631],
      [north,19.79,9.669,.346,364,632],[north,25.89,9.669,.346,441,632],
      [north,26.96,9.669,.346,454,631],[north,33.12,9.669,.346,534,632],
      [north,34,9.669,.346,546,631],[north,40.66,9.669,.346,631,631],
      [fold,1.522,28.778,.708,662,377],[fold,7.7,28.778,.708,732,381],
      [fold,1.522,11.271,.708,660,607],[fold,7.7,11.271,.708,732,610],
      [fold,FLAGPOLES[0],40.52,-2.58,620,239],[fold,FLAGPOLES[1],40.52,-2.58,655,243],
      [fold,FLAGPOLES[2],40.52,-2.58,690,245],
    ] as const;
    // Project the nearest actual solid vertex, including the tops of
    // the three flagpoles. The photo coordinates stay independent.
    const pos = near.out.solids.buffers().attributes.position.array;
    const point = new Vector3(), v = new Vector3();
    for(const [f,u,h,d,x,y] of marks) {
      const guess = new Vector3(...f.p(u,h,d));
      let best = Infinity;
      for(let i=0;i<pos.length;i+=3) {
        const distance = v.fromArray(pos,i).distanceTo(guess);
        if(distance<best) { best=distance; point.copy(v); }
      }
      expect(best).toBeLessThan(.121);
      point.add(new Vector3(corner[0],0,corner[1])).project(camera);
      expect(Math.hypot(640*(1+point.x)-x,426.5*(1-point.y)-y)).toBeLessThan(7);
    }
  });
});
