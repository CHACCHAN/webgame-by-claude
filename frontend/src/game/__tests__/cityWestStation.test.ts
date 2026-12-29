import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Triangle, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeSheet } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { Solids, STUFF, Wires, type Buffers } from '../city/mesh';
import { GLOW, Plane } from '../city/shops';
import { postsOf, STATIONS, withStations } from '../city/stations';
import { LAMP } from '../city/street';
import { addWestStation, isWestStation } from '../city/westStation';
import { CRANES, WEST_LIGHTS } from '../city/westStationPlan';
import { redLamps } from '../city/redlamps';

const read = () => withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-2_1.bin'))));
const corner = [-1024,896] as const;
const s = read(), block = s.tiles[12]!.buildings[2], p = block.ring.map(v => v*.01);
const f = new Plane(p[28],p[29],p[30],p[31],37.5,Math.hypot(23.11,114.09));
const material = new MeshBasicMaterial({side:DoubleSide});
const geometry = (b: Buffers) => new Mesh(geometryOf(b,new Vector3()),material);

function onlyStation(near: boolean) {
  const faces = new Walls(), tall = new Solids(), low = new Solids();
  const out: HouseOut = {
    walls:faces,solids:new Solids(),low,glows:[],names:new Map(),stops:[],corner,
    street:near ? {tall,low,faces,wires:new Wires(),boards:{guides:[],plates:[]},lamps:[],posts:[]} : undefined,
  };
  addWestStation(out,p,37.5,near);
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

describe('新宿駅西口 during dismantling', () => {
  const near = onlyStation(true), far = onlyStation(false);
  let station: ReturnType<typeof buildNear>;
  let sheet: ReturnType<typeof buildFar>;
  let detailed: Mesh[], distant: Mesh[];

  beforeAll(() => {
    station = buildNear(s,12,()=>.35);
    detailed = [station!.walls,station!.solids,station!.little,station!.tall].map(geometry);
    sheet = buildFar({...s,tiles:s.tiles.map((t,i)=>i===12?t:null)},()=>.35);
    distant = [sheet.solids,sheet.walls].map(geometry);
    for (const mesh of distant) {
      mesh.position.z = -384;
      mesh.updateMatrixWorld();
    }
  });
  afterAll(() => {
    for (const m of [...detailed,...distant]) m.geometry.dispose();
    material.dispose();
  });

  it('attaches only to the two faces between the roof breaks in this survey', () => {
    expect(isWestStation(corner,block)).toBe(true);
    expect(isWestStation([-1024,768],block)).toBe(false);
    expect(isWestStation(corner,{...block,base:block.base+1})).toBe(false);
    expect(isWestStation(corner,{...block,roofs:[...block.roofs].reverse()})).toBe(true);
    expect(s.tiles[12]!.buildings.filter(b => isWestStation(corner,b))).toEqual([block]);
    for(let i=28;i<=33;i++) {
      const ring = [...block.ring]; ring[i]++;
      expect(isWestStation(corner,{ ...block, ring })).toBe(false);
    }
    for (const i of [10,14,18,20,26,38,41,51]) {
      const roofs = block.roofs.slice();
      roofs[i] = {...roofs[i],y:[roofs[i].y[0]+1]};
      expect(isWestStation(corner,{...block,roofs})).toBe(false);
    }
  });

  it('has no inverted or degenerate triangles, near or far, and only emits light in the near street stream', () => {
    for (const scene of [near,far]) {
      const pieces = [scene.out.solids,scene.tall,scene.low];
      for (const item of [...pieces,scene.out.walls]) expect(good(item.buffers())).toBe(true);
      expect(scene.out.stops).toEqual([]);
      const litCount = (o: Solids) => o.buffers().attributes.look.array.filter((v,i) => i%4===3 && v===STUFF.board).length;
      expect(litCount(scene.out.solids)+litCount(scene.low)).toBe(0);
      expect(litCount(scene.tall)>0).toBe(scene===near);
      expect(scene.out.glows.every(Number.isFinite)).toBe(true);
      expect(scene.out.glows.length).toBe((scene===near ? 10 : 0)*GLOW);
    }
  });

  it('keeps both crane foundations on the lower surveyed roof and their hooks above the parapet', () => {
    const roof = block.roofs[26], q = roof.ring.map(v=>v*.01);
    const contains = (x: number,z: number) => {
      let inside = false;
      for(let i=0,j=q.length-2;i<q.length;j=i,i+=2) {
        if ((q[i+1]>z)!==(q[j+1]>z) && x<q[i]+(q[j]-q[i])*(z-q[i+1])/(q[j+1]-q[i+1])) inside = !inside;
      }
      return inside;
    };
    expect(roof.y).toEqual([326]);
    for (const {u,d,spread,reach,turn,rise,hook} of CRANES) {
      const r = 1.07*spread+.55;
      for (const x of [u-r,u+r]) for(const z of [d-r,d+r]) expect(contains(f.x(x,z),f.z(x,z))).toBe(true);
      expect(turn+rise-hook-1.2).toBeGreaterThan(50);
      for (const objects of [detailed,distant]) {
        const ray = new Raycaster(new Vector3(...f.p(u-reach,turn+rise+2,d+1.58)),new Vector3(0,-1,0),0,4);
        const hit = ray.intersectObjects(objects,false)[0];
        expect(hit?.point.y).toBeCloseTo(f.zero+turn+rise+.62,1);
      }
    }
  });

  it('sets all six red lights on the matching supports, including the two roof levels', () => {
    const lights: number[] = [];
    redLamps(block,lights,0,384);
    expect(lights).toHaveLength(24);
    expect(sheet.tiles).toBe(1<<12);
    expect(sheet.high).toBeGreaterThan(119);
    for (const [i,[u,d,h,rise]] of WEST_LIGHTS.entries()) {
      const [X,Y,Z] = f.p(u,h+rise,d);
      const [x,y,z,when] = lights.slice(i*4,i*4+4);
      expect([x,y,z,when]).toEqual([expect.closeTo(X,4),expect.closeTo(Y,4),expect.closeTo(Z+384,4),-1]);
      const all = sheet.reds;
      expect(all.some((v,k) => !(k%4) && Math.hypot(v-x,all[k+1]-y,all[k+2]-z)<.0001 && all[k+3]===-1)).toBe(true);
      for (const parts of [detailed,distant]) {
        const ray = new Raycaster(new Vector3(X,y+.45,Z),new Vector3(0,-1,0),0,.7);
        expect(ray.intersectObjects(parts,false)[0]?.point.y).toBeCloseTo(y,2);
      }
      // Ray through the foot (open inside) to the roof slab below.
      if (i>=4) continue;
      const foot = new Raycaster(new Vector3(X,f.zero+h+.3,Z),new Vector3(0,-1,0),0,.46);
      expect(foot.intersectObjects(detailed,false)[0]?.point.y).toBeCloseTo(f.zero+h,0);
    }
  });

  it('places both jibs in the calibrated 1200 by 800 photograph', () => {
    // The eleven control marks for the camera are on the old building,
    // excluding the following six points used to place the cranes.
    const camera = new PerspectiveCamera(42.008,1.5,.1,1000);
    camera.position.set(-1079.4,45.015,851.082);
    camera.lookAt(-1035.297,56.183,874.639);
    camera.updateMatrixWorld();
    const points = [
      [[502,246],[380,108],[527,187]],
      [[560,308],[475,214],[576,268]],
    ];
    for (const [i,{u,d,turn,spread,reach,rise}] of CRANES.entries()) {
      const marks = [
        f.p(u,turn,d), f.p(u-reach,turn+rise,d+1.58), f.p(u+3.57*spread,turn+9.71*spread,d),
      ];
      for (const [j,mark] of marks.entries()) {
        const p = new Vector3(...mark).add(new Vector3(corner[0],0,corner[1])).project(camera);
        const [x,y] = points[i][j];
        expect(Math.hypot(600*(1+p.x)-x,400*(1-p.y)-y)).toBeLessThan(4);
      }
    }
  });

  it('leaves the operational machines, gates and door line in front of the hoarding', () => {
    const {x,z,long} = STATIONS.find(t=>t.name==='west')!;
    expect([x,z]).toEqual([expect.closeTo(f.x(62.32)+corner[0],2),expect.closeTo(f.z(62.32)+corner[1],2)]);
    const r = (u: number, y: number, d: number) =>
      new Raycaster(new Vector3(...f.p(u,y,d)),new Vector3(-f.nx,0,-f.nz),0,d+.02);
    // Three different depths in the final streamed block. Picking up a
    // replacement shop or display case before a gate fails the test.
    for (const [u,d] of [[53.1,.86],[61.4,.398],[66.24,.073]]) {
      const ray = r(u,1.85,1.05);
      const hit = ray.intersectObjects(detailed,false)[0];
      expect(1.05-hit.distance).toBeCloseTo(d,1);
    }
    const panels = [near.out.solids,near.tall,near.low].map(o=>geometry(o.buffers()));
    let gap = Infinity;
    for(let i=0;i<=48;i++) for(const y of [.59,1.46,2.34]) {
      const h = r(62.32 + long*(i/48-.5),y,3.8).intersectObjects(panels,false)[0];
      gap = Math.min(gap,h?.distance ?? 0);
    }
    expect(gap).toBeGreaterThan(3.67);
    for (const m of panels) m.geometry.dispose();
  });

  it('keeps the surveyed wall, all five canopy posts and three lamps in place', () => {
    const {stops,posts,lamps} = station!;
    let along = false;
    for(let i=0;i<stops.length;i+=6) {
      if(Math.hypot(stops[i]-f.ax,stops[i+1]-f.az,stops[i+2]-f.bx,stops[i+3]-f.bz)<.001) {
        expect(stops[i+4]).toBeCloseTo(36.3);
        expect(stops[i+5]).toBeCloseTo(79.4);
        along = true;
      }
    }
    expect(along).toBe(true);
    const feet: number[] = [];
    for(let i=0;i<posts.length;i+=4) {
      const x=posts[i]-f.bx,z=posts[i+1]-f.bz;
      if(Math.abs(x*f.nx+z*f.nz-4)<.02 && Math.abs(x*f.rx+z*f.rz-62.32)<12)
        feet.push(x*f.rx+z*f.rz);
    }
    const west = STATIONS.find(t=>t.name==='west')!;
    expect(feet).toEqual(postsOf(west).map(u => expect.closeTo(62.32+u,2)));
    const row: number[] = [];
    for(let i=0;i<lamps.length;i+=LAMP) {
      const x=lamps[i]-f.bx,z=lamps[i+2]-f.bz;
      if(Math.abs(x*f.nx+z*f.nz-2.375)<.02 && Math.abs(x*f.rx+z*f.rz-62.32)<12)
        row.push(x*f.rx+z*f.rz);
    }
    expect(row).toEqual([54.32,62.32,70.32].map(x=>expect.closeTo(x,2)));
  });

  it('fits the slatted lining between the two rows of ceiling lights', () => {
    const height = (u: number,d: number) => {
      const ray = new Raycaster(new Vector3(...f.p(u,3.01,d)),new Vector3(0,1,0),0,.67);
      return ray.intersectObjects(detailed,false)[0]?.point.y-f.zero;
    };
    for(let i=0;i<10;i++) {
      const u = 51.52+2.4*i;
      for(const d of [1.484,3.266]) expect(height(u,d)).toBeCloseTo(3.575,2);
      for(const d of [.863,2.375,3.779]) expect(height(u,d)).toBeCloseTo(3.543,2);
    }
  });

  it('continues the glass and copper round the two roof steps', () => {
    for (const objects of [detailed,distant]) {
      for(const [u,h,d,sign,want] of [[41,46,-4,1,42.22],[86,58,-3.24,1,86.461],[105.78,58,-10,-1,105.142]]) {
        const ray = new Raycaster(new Vector3(...f.p(u,h,d)),new Vector3(f.rx*sign,0,f.rz*sign),0,1.8);
        const hit = ray.intersectObjects(objects,false)[0];
        expect(u+sign*hit.distance).toBeCloseTo(want,1);
      }
    }
  });

  it('renders the setback, the elevator face and the protective fans at both distances', () => {
    for (const meshes of [detailed,distant]) {
      for (const [u,h,want] of [[13,16,.757],[37,10,.757],[65,10,.757],[89,24,.757],[91,43,.24],[75,46,.105]]) {
        const rc = new Raycaster(new Vector3(...f.p(u,h,1.25)),new Vector3(-f.nx,0,-f.nz),0,1.6);
        const hit = rc.intersectObjects(meshes,false)[0];
        expect(1.25-hit.distance).toBeCloseTo(want,1);
      }
      for (const [a,b,y] of [[1,43,11.678],[1,18,21.467],[68,105,11.678],[87,105,21.467]]) {
        for (const u of [a,(a+b)/2,b]) {
          const rc = new Raycaster(new Vector3(...f.p(u,y+2,1.95)),new Vector3(0,-1,0),0,2.5);
          const hit = rc.intersectObjects(meshes,false)[0];
          expect(hit.point.y).toBeCloseTo(f.zero+y+.38,1);
        }
      }
    }
  });
});
