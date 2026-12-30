import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Box3, Triangle, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildNear, RASTER, STEPS } from '../city/build';
import { decodeRoads, decodeSheet, KIND, type Sheet } from '../city/format';
import { groundMesh, tileOf, triangulate } from '../city/ground';
import { Walls, type HouseOut } from '../city/houses';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { Solids, STUFF } from '../city/mesh';
import { Ground, Streets } from '../city/people/ground';
import { Ways } from '../city/people/ways';
import { withStations } from '../city/stations';
import { AT, PUT } from '../city/things/kinds';
import { levelApron, matchesRailway, paveVerge } from '../city/tsunohazuPlan';
import { bankFittings, platformEdge } from '../city/tsunohazuWall';
import { yanagiAt } from '../city/yanagiPlan';
import { streetFace } from '../city/yanagiSigns';

const bytes=(name:string)=>gunzipSync(readFileSync('public/city/shinjuku/'+name+'.bin'));
const same=(a:ArrayLike<number>,b:ArrayLike<number>)=>{
  if (a.length!==b.length) return false;
  for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return false;
  return true;
};
const tiles=[4,8] as const;
const yard=(s:Sheet)=>s.tiles[8]!.buildings[37];

describe('the railway edge between 柳通り and 角筈ガード',()=>{
  let raw:Sheet, before:Sheet, after:Sheet;
  beforeAll(()=>{
    raw=decodeSheet(bytes('-2_1'));
    before=structuredClone(raw);
    yard(before).town++;
    withStations(before);
    yard(before).town--;
    after=withStations(structuredClone(raw));
  });

  it('anchors in three sheds and every point of the service and ballast edges',()=>{
    for (const k of tiles) {
      expect(yanagiAt(before.tiles[k]!)?.railSide).toBe(false);
      expect(yanagiAt(after.tiles[k]!)?.railSide).toBe(true);
      expect(yanagiAt({...after.tiles[k]!,borders:after.tiles[k]!.borders.slice()})?.railSide).toBe(true);
    }
    const a=structuredClone(raw.tiles[4]!), b=structuredClone(raw.tiles[8]!);
    const verify=(p:number[])=>{
      for (let i=0;i<p.length;i++) {
        p[i]--;
        expect(matchesRailway(a,b)).toBe(false);
        p[i]++;
      }
    };
    for (const id of [8,36,37]) verify(b.buildings[id].ring);
    for (const id of [17,19]) { verify(b.parts[id].pts); verify(b.parts[id].p); }
    for (const [tile,ids] of [[a,[120,121,122,123]],[b,[1,31,42,43,44,74,75,76,79,98]]] as const) {
      for (const id of ids) {
        const r=tile.borders[id];
        verify(r.pts);
        if (r.y) verify(r.y);
        r.closed=true;
        expect(matchesRailway(a,b)).toBe(false);
        r.closed=false;
      }
    }
    expect(matchesRailway(a,b)).toBe(true);
  });

  it('replaces only the grass finish of the verge, with no split across a triangle',()=>{
    for (const k of tiles) for (const flat of [false,true]) {
      const {tile,h}=tileOf(after,k), near={...tile!,borders:straightened(tile!.borders)};
      const m=flat ? triangulate(tile!,h,{fine:14,coarse:30,flat}) : triangulate(near,h,letDown(near));
      const g=groundMesh(m,h,flat), was=g.kind.slice(), y=g.position.slice();
      paveVerge(g,k===4);
      let paved=0, mixed=0;
      for (let i=0;i<was.length;i++) if (g.kind[i]!==was[i]) {
        expect([was[i],g.kind[i]]).toEqual([KIND.green,KIND.pavement]);
        paved++;
      }
      for (let i=0;i<g.index.length;i+=3) {
        const [a,b,c]=[g.index[i],g.index[i+1],g.index[i+2]];
        if (g.kind[a]!==g.kind[b] || g.kind[a]!==g.kind[c]) mixed++;
      }
      expect(paved).toBeGreaterThan(2);
      expect(mixed).toBe(0);
      expect(same(y,g.position)).toBe(true);
    }
  });

  it('gives the three aprons a continuous grade below the railway',()=>{
    const {tile,h}=tileOf(after,8), near={...tile!,borders:straightened(tile!.borders)};
    const m=triangulate(near,h,letDown(near)), old=m.raise;
    levelApron(m);
    const at=(i:number,k:number)=>m.y[i]+m.raise(i,k);
    const runs=new Set<number>();
    let oldRise=0,rise=0;
    for (let t=0;t<m.kind.length;t++) {
      const k=m.kind[t];
      for (let q=0;q<3;q++) {
        const i=m.tri[t*3+q], j=m.tri[t*3+(q+1)%3];
        if (old(i,k)===m.raise(i,k)) continue;
        expect([KIND.green,KIND.lot,KIND.tarred] as number[]).toContain(k);
        if (m.z[i]>=1520) expect(at(i,k)).toBeLessThanOrEqual(3650);
        expect(m.x[i]).toBeGreaterThanOrEqual(9470);
        expect(m.z[i]).toBeGreaterThanOrEqual(812);
        expect(m.x[i]).toBeLessThanOrEqual(10600);
        expect(m.z[i]).toBeLessThanOrEqual(5179);
        const z=m.z[i];
        if (z>=1680 && z<=2060) runs.add(1);
        if (z>=2640 && z<=3080) runs.add(2);
        if (z>=3650 && z<=4150) runs.add(3);
        oldRise=Math.max(oldRise,Math.abs(m.y[i]+old(i,k)-m.y[j]-old(j,k)));
        if (z>=1520 && m.z[j]>=1520) rise=Math.max(rise,Math.abs(at(i,k)-at(j,k)));
      }
    }
    expect(runs.size).toBe(3);
    expect(oldRise).toBeGreaterThan(130);
    expect(rise).toBeLessThan(56);
  });

  it('keeps the track and road surfaces, car barriers, gates and posts in place',()=>{
    let changes=0, bushes=0;
    for (const k of tiles) {
      const a=buildNear(before,k,()=>0.3)!, b=buildNear(after,k,()=>0.3)!;
      for (const name of ['stops','gates','kinds','posts','lamps'] as const)
        expect(same(a[name],b[name]),name).toBe(true);
      // The two planters on the apron may tilt with it. None of the
      // objects the player can move should slide sideways or disappear.
      const old=a.loose!, next=b.loose!;
      expect(old.length).toBeGreaterThan(0);
      expect(next.length).toBe(old.length);
      for (let i=0;i<old.length;i++) if (old[i]!==next[i]) {
        expect(k).toBe(8);
        expect([AT.y,AT.pitch,AT.roll]).toContain(i%PUT);
        expect(Math.abs(old[i]-next[i])).toBeLessThan(0.08);
      }
      for (let i=0;i<a.raise.length;i++) {
        if (a.raise[i]===b.raise[i]) continue;
        expect(k).toBe(8);
        expect([KIND.lot,KIND.tarred,KIND.green] as number[]).toContain(a.kinds[i]&~STEPS);
        expect(a.raise[i]).toBeGreaterThan(b.raise[i]);
        expect(i%RASTER).toBeGreaterThan(178);
        expect(Math.floor(i/RASTER)).toBeLessThan(118);
        changes++;
      }
      // Check the projected marks from tools/city/tsunohazu-fit.cjs
      // against the mesh generated with the actual tile heights.
      const p=b.little.attributes.position.array;
      const near=([x,y,z]: readonly number[],gap: number)=>{
        let best=Infinity;
        for (let i=0;i<p.length;i+=3) {
          if (Math.abs(p[i]-x)>gap) continue;
          best=Math.min(best,Math.hypot(p[i]-x,p[i+1]-y,p[i+2]-z));
        }
        expect(best,`tile ${k} mark (${x},${y},${z})`).toBeLessThan(gap);
      };
      if (k===4) {
        const f=streetFace(86.58,102.31,88.94,118.1);
        for (const u of [1.697,2.209]) near(f.p(u,35.09737,0.081),0.001);
        for (const u of [2.332,3.775]) near(f.p(u,35.13818,0.087),0.001);
      } else {
        // The fourth post is on the returning face, as seen below
        // the projecting brow in the open-passage fit.
        for (let i=1;i<=4;i++) {
          const f=i<4 ? streetFace(106.99,65.26,107.29,70.37) : streetFace(107.29,70.37,106.73,71.80);
          const u=i<4 ? .03+1.54*i : .58, h=35.03+.061*(73.6-f.z(u))+2.16-.03*i;
          near(f.p(u-0.017,h,0.085),0.001);
          near(f.p(u+0.017,h,0.085),0.001);
        }
      }
      bushes+=a.things.length-b.things.length;
    }
    expect(changes).toBeGreaterThan(15);
    expect(bushes).toBeGreaterThan(0);
  },30000);

  it('keeps every foot route and the path around the station corner',()=>{
    const streets=new Streets(decodeRoads(bytes('roads')));
    const ground=(s:Sheet)=>new Ground(-2,1,(i,j)=>i===-2 && j===1?s:null,streets);
    const a=ground(before), b=ground(after);
    for (const name of ['kinds','busy'] as const) expect(same(a[name],b[name])).toBe(true);
    const u=new Ways(a,streets), v=new Ways(b,streets);
    expect(u.n).toBeGreaterThan(100);
    expect(u.n).toBe(v.n);
    for (const name of ['x','z'] as const) expect(same(u[name],v[name])).toBe(true);
    const path=[[-942.6,728.7],[-935.8,762.2],[-925.7,811.2],[-922.6,819.2],
      [-921.37,825.1],[-919.18,834.83],[-918.6,836.7]];
    let width=Infinity;
    for (let j=1;j<path.length;j++) {
      const [x,z]=path[j-1], [X,Z]=path[j], n=Math.ceil(Math.hypot(X-x,Z-z)*20);
      for (let k=0;k<=n;k++) width=Math.min(width,b.clear(x+(X-x)*k/n-b.x0,z+(Z-z)*k/n-b.z0));
    }
    expect(width).toBeGreaterThan(0.75);
  },30000);

  it('holds the ironwork inside the retaining line and clear of the walking space',()=>{
    const s=new Solids(), out:HouseOut={solids:new Solids(),low:s,glows:[],walls:new Walls(),stops:[],names:new Map()};
    const site=yanagiAt(after.tiles[4]!)!;
    const f=streetFace(86.58,102.31,88.94,118.1);
    bankFittings(s,f,()=>33.34,2,true);
    const {array:p}=s.buffers().attributes.position;
    let extent=0;
    for (let i=0;i<p.length;i+=3) {
      const d=(p[i]-f.bx)*f.nx+(p[i+2]-f.bz)*f.nz;
      extent=Math.max(extent,d);
    }
    expect(site.bank[1]).toEqual([-937.42,742.31]);
    expect(extent).toBeLessThan(0.09);
    const first=s.index.n;
    platformEdge(out);
    const {index,attributes}=s.buffers(), xyz=attributes.position.array, c=attributes.look.array;
    expect(Array.from(c).some((v,i)=>i%4===3 && v===STUFF.net)).toBe(true);
    const tri=new Triangle();
    let hits=0;
    const walk=[[-923.4378,815.2728],[-921.3697,825.0696],[-919.1885,834.8339],[-918.5946,836.7253]];
    for (let j=1;j<walk.length;j++) {
      const [x,z]=walk[j-1],[X,Z]=walk[j],l=Math.hypot(X-x,Z-z);
      const test=new Box3(new Vector3(0,36.18,-0.4),new Vector3(l,38.18,0.4));
      const point=(q:Vector3,i:number)=>{
        const a=xyz[3*i]-1024-x,b=xyz[3*i+2]+768-z;
        q.set((a*(X-x)+b*(Z-z))/l,xyz[3*i+1],(b*(X-x)-a*(Z-z))/l);
      };
      for (let i=first;i<index.length;i+=3) {
        point(tri.a,index[i]);point(tri.b,index[i+1]);point(tri.c,index[i+2]);
        if (test.intersectsTriangle(tri)) hits++;
      }
    }
    expect(hits).toBe(0);
  });
});
