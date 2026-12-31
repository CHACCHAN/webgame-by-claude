import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Box3, Triangle, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { KIND, decodeRoads, decodeSheet, type Sheet } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { Solids } from '../city/mesh';
import { BODY, BUILT, CELL, Ground, SIDE, Streets } from '../city/people/ground';
import { withStations } from '../city/stations';
import { addYanagi } from '../city/yanagi';
import { openYanagi, yanagiAt } from '../city/yanagiPlan';
import { alleySigns } from '../city/yanagiSigns';

const bytes = (name:string) => gunzipSync(readFileSync('public/city/shinjuku/'+name+'.bin'));
const tiles = [4,8] as const;
const link = [[-963.5,765.3],[-957.5,765.76],[-952.4,765.07],[-950.16,765.11],[-948.7,764.34],
  [-945.9,763.78],[-944.7,762.65],[-939.55,761.54],[-935.8,762.2]];
const west = (s: Sheet) => s.tiles[4]!.buildings[11];

describe('the way across 思い出横丁 and the railway side of 柳通り', () => {
  let raw: Sheet, before: Sheet, after: Sheet;
  beforeAll(() => {
    raw = decodeSheet(bytes('-2_1'));
    before = structuredClone(raw);
    west(before).town++;
    withStations(before);
    west(before).town--;
    after = withStations(structuredClone(raw));
  });

  it('leaves the rest of the pack and any later survey alone', () => {
    const changed: string[] = [];
    for (const [k,t] of before.tiles.entries()) t?.buildings.forEach((b,i) => {
      if (JSON.stringify(b) !== JSON.stringify(after.tiles[k]!.buildings[i])) changed.push(k+'/'+i);
    });
    expect(changed).toEqual(['4/11','4/21']);
    expect(yanagiAt(after.tiles[4]!)!.above).toEqual([11,21].map(i => after.tiles[4]!.buildings[i]));
    for (const k of tiles) {
      const tile = after.tiles[k]!;
      const paved = {...tile, props:tile.props.slice(), borders:tile.borders.slice()};
      expect(yanagiAt(paved)).toBe(yanagiAt(tile));
      expect(yanagiAt({...paved, buildings:tile.buildings.slice()})).toBeUndefined();
    }
    const alter: ((s:Sheet)=>void)[] = [
      s => s.i++, s => s.j--, s => s.tiles[4]=null, s => s.tiles[8]=null,
      s => west(s).build--, s => west(s).base++, s => west(s).height--, s => west(s).town++,
      s => s.tiles[8]!.buildings[41].use++, s => s.tiles[4]!.buildings[21].storeys++,
      s => s.tiles[4]!.buildings[21].roofs.push({ring:[],y:[]}),
      ...tiles.map(k=>(s:Sheet) => s.tiles[k]!.borders.find(b => b.left === KIND.green &&
        b.right === KIND.road && b.pts[0] === (k===4 ? 8574 : 9067))!.pts[0]++),
    ];
    for (const [k,id] of [[4,1],[4,2],[4,4],[4,10],[4,11],[4,14],[4,16],[4,18],[4,20],[4,21],
      [8,0],[8,20],[8,26],[8,35],[8,41],[8,42]]) {
      for (const i of raw.tiles[k]!.buildings[id].ring.keys()) alter.push(s=>s.tiles[k]!.buildings[id].ring[i]++);
    }
    // Keep only the two tiles touched by each hypothetical change.
    const two = {...raw,tiles: raw.tiles.map((t,i)=> i===4 || i===8 ? t : null)};
    for (const change of alter) {
      const s=structuredClone(two);
      change(s);
      openYanagi(s);
      for (const k of tiles) if (s.tiles[k]) expect(yanagiAt(s.tiles[k]!)).toBeUndefined();
      if (s.tiles[4]) expect(s.tiles[4].buildings[21].build).toBe(1);
    }
  });

  it('keeps the far and near retaining walls continuous at the seam', () => {
    const a = yanagiAt(after.tiles[4]!)!, b = yanagiAt(after.tiles[8]!)!;
    expect(a.bank.at(-1)).toEqual(b.bank[0]);
    for (const site of [a,b]) for (const near of [true,false]) {
      const out: HouseOut = {solids:new Solids(),low:new Solids(),walls:new Walls(),stops:[],glows:[],names:new Map()};
      addYanagi(out,site, near ? () => 34 : null);
      expect(out.stops.length).toBe(near ? (site.bank.length-1)*6 : 0);
      const p=out.solids.buffers().attributes.position.array;
      const heights = new Set<number>();
      for (let i=0; i<p.length; i+=3) if (Math.abs(p[i]-91)<0.0001 &&
          Math.abs(p[i+2]+site.z0-768)<0.0001) heights.add(Math.round(p[i+1]*100));
      expect(heights).toContain(3764);
    }
  });

  it('keeps a walking corridor clear of the new shop fronts, lamps and pipes below head height', () => {
    const triangle = new Triangle();
    for (const k of tiles) {
      const site = yanagiAt(after.tiles[k]!)!;
      const out: HouseOut = {solids:new Solids(),low:new Solids(),walls:new Walls(),stops:[],glows:[],names:new Map()};
      addYanagi(out,site,()=>34.53);
      for (const {attributes:{position:{array:p}},index} of [out.solids,out.low,out.walls].map(m=>m.buffers())) {
        // Test the triangles, including the middle of a lintel or a
        // narrow pipe. Turn each leg of the walk onto the x axis.
        for (let i=1; i<link.length; i++) {
          const [x,z]=link[i-1], [u,v]=link[i];
          const span = Math.hypot(u-x,v-z), c = (u-x)/span, s = (v-z)/span;
          const test = new Box3(new Vector3(0,34.65,-0.264),new Vector3(span,36.59,0.264));
          const point = (t:Vector3,id:number) => {
            const a = p[3*id]-1024-x, b = p[3*id+2]+site.z0-z;
            t.set(a*c+b*s,p[3*id+1],b*c-a*s);
          };
          let hits = 0;
          for (let j=0; j<index.length; j+=3) {
            if (p[index[j]*3+1]>36.59 && p[index[j+1]*3+1]>36.59 && p[index[j+2]*3+1]>36.59) continue;
            point(triangle.a,index[j]);
            point(triangle.b,index[j+1]);
            point(triangle.c,index[j+2]);
            if (test.intersectsTriangle(triangle)) hits++;
          }
          expect(hits,'tile '+k+', leg '+i).toBe(0);
        }
      }
    }
  });

  it('keeps both directions and the place names clear of the neighbouring shop signs', () => {
    // Test each fascia and a strip in front of it against the actual
    // neighbours. Looking only for coplanar faces missed the metal end
    // of a shop sign protruding through 青梅街道 at the west entrance.
    const streets=buildNear(before,4,()=>0.3)!;
    const triangle=new Triangle();
    for (const {face:f,y,guide} of alleySigns()) {
      const lower = guide ? y-0.124-0.325*f.L : y;
      const upper = y+(guide ? 0.32 : 0.261)*f.L;
      const panel=new Box3(new Vector3(0,lower,-0.16),new Vector3(f.L,upper,0.44));
      for (const mesh of ['walls','solids','little','tall'] as const) {
        const {attributes:{position:{array:p}},index}=streets[mesh];
        const point = (t:Vector3,id:number) => {
          const x=p[3*id]-f.bx, z=p[3*id+2]-f.bz;
          t.set(x*f.rx+z*f.rz,p[3*id+1]-f.zero,x*f.nx+z*f.nz);
        };
        let hits=0;
        for (let j=0; j<index.length; j+=3) {
          point(triangle.a,index[j]);
          point(triangle.b,index[j+1]);
          point(triangle.c,index[j+2]);
          if (panel.intersectsTriangle(triangle)) hits++;
        }
        expect(hits,(guide?'west ':'east ')+mesh).toBe(0);
      }
    }
  });

  it('trades just the two outlines for the surveyed street edge', () => {
    const edges = (s:Sheet,k:number) => {
      const p=buildNear(s,k,()=>0.3)!.stops;
      return Array.from({length:p.length/6},(_,i)=>[...p.slice(6*i,6*i+6)]);
    };
    const only = (a:number[][],b:number[][]) => {
      const keys=new Set(b.map(q=>q.join()));
      return a.filter(q=>!keys.has(q.join()));
    };
    for (const k of tiles) {
      const a=edges(before,k), b=edges(after,k), added=only(b,a), gone=only(a,b);
      const site=yanagiAt(after.tiles[k]!)!;
      const expected = (site.above ?? []).flatMap(({ring})=>Array.from({length:ring.length/2},(_,i)=>
        [0,1,2,3].map(c=>Math.fround(ring[(i*2+c)%ring.length]/100))));
      expect(gone.map(q=>q.slice(0,4))).toEqual(expected);
      expect(added.length).toBe(site.bank.length-1);
      for (const [i,[ax,az,bx,bz,lo,hi]] of added.entries()) {
        expect([ax,az,bx,bz]).toEqual([...site.bank[i+1],...site.bank[i]].map((v,j)=>Math.fround(v+(j%2 ? -site.z0 : 1024))));
        expect(hi-lo).toBeGreaterThan(1.5);
      }
    }
  });

  it('recovers the width between the two doorways without moving a traffic lane', () => {
    const roads = new Streets(decodeRoads(bytes('roads')));
    const grid=(s:Sheet)=>new Ground(-2,1,(i,j)=>i===-2&&j===1?s:null,roads);
    const a=grid(before),b=grid(after),n=SIDE/CELL;
    let open=0,traffic=0;
    for (let i=0; i<a.kinds.length; i++) {
      if (a.busy[i]!==b.busy[i]) traffic++;
      if (a.kinds[i]===b.kinds[i]) continue;
      const x=i%n*CELL+CELL/2+a.x0,z=Math.floor(i/n)*CELL+CELL/2+a.z0;
      expect(a.kinds[i]).toBe(BUILT);
      expect(x >= -963.5 && x <= -953 && z >= 764.4 && z <= 766.4).toBe(true);
      open++;
    }
    expect(traffic).toBe(0);
    expect(open).toBe(17);
    const gap=(g:Ground)=>Math.min(...Array.from({length:101},(_,i)=>
      g.clear(-956.70+3.53*i/100-g.x0,765.71-0.51*i/100-g.z0)));
    expect(gap(a)).toBeLessThan(0);
    expect(gap(b)).toBeGreaterThan(0.70);
    // Follow the dogleg at the corner of 仲通り. A straight chord
    // between the two entrances crosses a shop on the south side.
    const route = (g:Ground, points:number[][]) => {
      let r = Infinity;
      for (let j=1; j<points.length; j++) {
        const [x,z] = points[j-1], [u,v] = points[j], n = Math.ceil(Math.hypot(x-u,z-v)*20);
        for (let i=0; i<=n; i++) r = Math.min(r,g.clear(x+(u-x)*i/n-g.x0,z+(v-z)*i/n-g.z0));
      }
      return r;
    };
    expect(route(a,link)).toBeLessThan(-0.42);
    expect(route(b,link)).toBeGreaterThan(0.38);
    for (const grid of [a,b]) {
      expect(route(grid,[[-950.2,765.2],[-943.3,815.2]])).toBeGreaterThan(0.74);
      expect(route(grid,[[-942.6,728.7],[-935.8,762.2],[-925.7,811.2]])).toBeGreaterThan(1.19);
    }
    for (const k of tiles) {
      const site=yanagiAt(after.tiles[k]!)!;
      for (let j=1; j<site.bank.length; j++) {
        const [ax,az]=site.bank[j-1],[bx,bz]=site.bank[j];
        for (let i=1; i<20; i++) {
          const u=ax+(bx-ax)*i/20-b.x0,v=az+(bz-az)*i/20-b.z0;
          expect(b.inUse(u,v)).toBe(false);
          expect(b.clear(u,v)).toBeLessThanOrEqual(-0.089);
          expect(b.clear(u,v,BODY.fence)).toBeGreaterThan(-0.1);
        }
      }
    }
  },30000);
});
