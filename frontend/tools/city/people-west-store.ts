// Probe pedestrian heights along all five walls with a vertical cylinder.
//   bun --smol tools/city/people-west-store.ts night 1798099792 120 [--watch] [--link]
// --link checks the adjoining station's projection over the entrance, too.
// Same ground and interpolation as People. All parties, no moving cars,
// loose props or umbrellas. The 1.91 m gauge is fixed, not per costume.
import { Vector3, Triangle } from 'three';
import { buildNear, latticeAt } from '../../src/game/city/build';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { SHEET, TILE, PER } from '../../src/game/city/format';
import { FRONT } from '../../src/game/city/fronts';
import { Walls, type HouseOut } from '../../src/game/city/houses';
import { Solids, Wires, type Buffers } from '../../src/game/city/mesh';
import { SKIN } from '../../src/game/city/people/aside';
import { TICKS } from '../../src/game/city/people/told';
import { Walkers } from '../../src/game/city/people/Walkers';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { roll } from '../../src/game/city/traffic/timetable';
import { addWestStore } from '../../src/game/city/westStore';
import { STORE_SIDES, storeFace } from '../../src/game/city/westStorePlan';
import { Track } from '../../src/game/track/Track';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { surveyPeople } from './people-survey';

const [hour = 'night', start = '1798099792', duration = '120'] = process.argv.slice(2);
if (!['night','dawn','rain'].includes(hour) || !Number.isSafeInteger(+start*TICKS) ||
    !Number.isSafeInteger(+duration) || +duration<1) throw Error('Expected time of day, seconds and a positive duration');
const { sheet, cast } = surveyPeople();
const corner = [-1024,1024] as const;
const p = sheet(-2,2)!.tiles[0]!.buildings[5].ring.map(v => v*.01);
const names = ['south','bevel','west','fold','north'];
const faces = STORE_SIDES.map(i => storeFace(p,37.5,i));
const eye = {x:-1001,y:41,z:1118}, gauge = 1.91, hz = 10;
const round = (v: number) => +v.toFixed(3);
const watch = process.argv.includes('--watch');

// Bin triangle footprints by square metre. Use the whole vertical
// extent of each triangle, a conservative bound on sloping surfaces.
const code = (x: number, z: number) => Math.floor(z)*1024 + Math.floor(x);
interface Piece { low: number; high: number; link: boolean; footprint: Triangle }
function shop() {
  const faces = new Walls(), tall = new Solids(), low = new Solids();
  const out: HouseOut = {
    walls:faces,solids:new Solids(),low,glows:[],names:new Map(),stops:[],corner,
    street:{ tall,low,faces,wires:new Wires(),boards:{ guides:[],plates:[] },lamps:[],posts:[] },
  };
  addWestStore(out,p,37.5,true);
  const bins = new Map<number,Piece[]>();
  function add({attributes,index}: Buffers, link = false) {
    const v = attributes.position.array;
    for(let i=0;i<index.length;i+=3) {
      if (link) {
        // Clip the test to the projection over the station entrance.
        const verts = [index[i],index[i+1],index[i+2]];
        const outside = (axis:number, sign:number, limit:number) =>
          verts.every(k => sign*(v[3*k+axis]-limit)>0);
        if (outside(0,-1,51) || outside(0,1,56) || outside(2,-1,98) || outside(2,1,110)) continue;
      }
      const [a,b,c] = [0,1,2].map(j=>new Vector3().fromArray(v,3*index[i+j]));
      if (link) for (const q of [a,b,c]) q.z -= TILE;
      const low = Math.min(a.y,b.y,c.y), high = Math.max(a.y,b.y,c.y);
      if (low>49) continue;
      a.y = b.y = c.y = 0;
      const piece = { low,high,link,footprint:new Triangle(a,b,c) };
      for(let x=Math.floor(Math.min(a.x,b.x,c.x)-SKIN);x<=Math.max(a.x,b.x,c.x)+SKIN;x++) {
        for(let z=Math.floor(Math.min(a.z,b.z,c.z)-SKIN);z<=Math.max(a.z,b.z,c.z)+SKIN;z++) {
          const k = code(x,z);
          if (!bins.has(k)) bins.set(k,[]);
          bins.get(k)!.push(piece);
        }
      }
    }
  }
  for (const item of [out.solids,tall,low,faces]) add(item.buffers());
  // Read the lower edges of panes explicitly labelled as doors.
  // trips.ts moves somebody through the wall at those places.
  const {position,face,grid} = faces.buffers().attributes;
  const doors = STORE_SIDES.map(() => [] as {a:number;b:number;sill:number;top:number;open:boolean}[]);
  for(let i=0;i<position.array.length/3;i+=4) {
    if (face.array[4*i]!==FRONT.pane || !grid.array[4*i+2]) continue;
    for(const j of STORE_SIDES) {
      const f = storeFace(p,37.5,j);
      const x = position.array[i*3]-f.bx, z = position.array[i*3+2]-f.bz;
      if(Math.abs(x*f.nx+z*f.nz-.086)>.001) continue;
      const u = x*f.rx+z*f.rz+grid.array[4*i+1], half = grid.array[4*i+2]/2;
      doors[j].push({ a:u-half,b:u+half,sill:position.array[i*3+1],top:position.array[i*3+7],
        open:grid.array[4*i+3]===1 });
    }
  }
  return {bins,doors,add};
}
const {bins,doors,add} = shop();
const link = process.argv.includes('--link'), crossing = new Set<number>();
let below = 0, headroom = Infinity, overlaps = 0;
const point = new Vector3();
function within(t: Triangle, x: number, z: number) {
  if (t.containsPoint(point.set(x,0,z))) return true;
  // An upright triangle can project to a single line.
  for(const [a,b] of [[t.a,t.b],[t.b,t.c],[t.c,t.a]]) {
    const u = b.x-a.x, v = b.z-a.z;
    const m = Math.max(0,Math.min(1,((x-a.x)*u+(z-a.z)*v)/(u*u+v*v || 1)));
    if ((x-a.x-u*m)**2 + (z-a.z-v*m)**2 <= SKIN**2) return true;
  }
  return false;
}

await initRapier();
const stream = {
  land: (name: string) => { const [i,j] = name.split('_').map(Number); return sheet(i,j)?.y ?? null; },
  heightAt(x: number,z: number) {
    const i = Math.floor(x/SHEET), j = Math.floor(z/SHEET), s = sheet(i,j);
    return s ? latticeAt(s.y,x-i*SHEET,z-j*SHEET) : null;
  },
};
const physics = new CityPhysics(new Track(SHINJUKU),stream as unknown as CityStream);
for(const [i,j,k] of [[-2,1,12],[-2,2,0],[-2,2,4],[-3,1,15],[-3,2,3],[-3,2,7]]) {
  const x = i*SHEET+(k%PER)*TILE, z = j*SHEET+Math.floor(k/PER)*TILE;
  const data = buildNear(sheet(i,j)!,k,()=>.35)!;
  if (link && i===-2 && j===1 && k===12) {
    for(const geometry of [data.walls,data.solids,data.tall,data.little]) add(geometry,true);
  }
  physics.add({ x,z,k,sheet:i+'_'+j,data } as Near);
}
const walkers = new Walkers({
  surface:(x,z,from) => physics.surface(x,z,from) ?? 0,
  land:(x,z) => physics.heightAt(x,z), kindAt:(x,z) => physics.kindAt(x,z),
});
walkers.unseen = true;
const visits = faces.map(()=>({ids:new Set<number>(),under:new Set<number>(),samples:0,underSamples:0,
  least:Infinity,depth:Infinity,blocked:0,threshold:new Set<number>(),overDoor:Infinity}));
let next = +start*TICKS-1, blocked = 0;
for(let frame=0;frame<hz*(+duration);frame++) {
  const now = +start+frame/hz;
  while(next<=now*TICKS+3) walkers.feed(cast.at(next++,eye.x,eye.z,hour));
  walkers.update(now,1/hz,eye);
  for (const w of walkers.shown) {
    w.drawnAt = frame;
    if (w.there<=.5) continue;
    const x = w.x-corner[0], z = w.z-corner[1];
    for(const i of STORE_SIDES) {
      const f = faces[i], dx = x-f.bx, dz = z-f.bz;
      const u = dx*f.rx+dz*f.rz, d = dx*f.nx+dz*f.nz;
      if (u < -SKIN || u > f.L+SKIN || d < -SKIN || d > 6.5) continue;
      const v = visits[i];
      v.ids.add(w.id);
      v.samples++;
      v.depth = Math.min(v.depth,d);
      const where = [names[i],w.id,now,...[u,d,w.x,w.y,w.z].map(round)];
      // For the open station passage, the edge of a shoulder can
      // cross the opening even if the centre is around the corner.
      const door = doors[i].find(a=>a.open ? u+SKIN>=a.a && u-SKIN<=a.b : u>=a.a && u<=a.b);
      // Candidate IDs for a fixed-time city-look capture. Match the
      // medium setting's choice of which parties to draw.
      if(watch && roll(w.id-w.id%4,0x5a,0x71)<.5) {
        const speed = w.vx*f.nx+w.vz*f.nz;
        if (!frame || (door && d>.85 && d<1.08 && Math.abs(speed)>.72)) {
          console.log('medium',JSON.stringify([...where,round(speed)]));
        }
      }
      const entry = d<.18+SKIN && door;
      if (entry) {
        v.threshold.add(w.id);
        v.overDoor = Math.min(v.overDoor,entry.top-w.y-gauge);
      }
      let gap = Infinity, linkGap = Infinity;
      for(const t of bins.get(code(x,z)) ?? []) {
        if(t.high<=w.y || !within(t.footprint,x,z)) continue;
        // The backing wall, the glass and handles are in the door
        // plane. Still check every awning and projecting sign over it.
        const depth = (q: Vector3) => (q.x-f.bx)*f.nx+(q.z-f.bz)*f.nz;
        const {a,b,c} = t.footprint;
        // With an open entrance only the image plane and its backing
        // are excluded. A jamb or pull in the opening is an obstruction.
        if(t.link) linkGap = Math.min(linkGap,t.low-w.y-gauge);
        else if(entry && Math.max(depth(a),depth(b),depth(c))<(entry.open ? .087 : .18)) continue;
        gap = Math.min(gap,t.low-w.y-gauge);
      }
      if (Number.isFinite(linkGap)) {
        below++;
        if (linkGap<0) overlaps++;
        headroom = Math.min(headroom,linkGap);
        crossing.add(w.id);
      }
      if (!Number.isFinite(gap)) continue;
      v.under.add(w.id);
      v.underSamples++;
      v.least = Math.min(v.least,gap);
      if(gap<0) {
        v.blocked++;
        if (blocked++ < 5) console.log('check',round(gap),JSON.stringify(where));
      }
    }
  }
}
// Trips are chosen independently either side of a sheet boundary.
// Count their actual endpoints even when no party used one in this run.
let endpoints = 0, off = 0;
for(const [i,j] of [[-2,1],[-2,2],[-3,1],[-3,2]]) {
  const region = cast.region(i,j)!;
  for(const a of region.doors) for(const k of STORE_SIDES) {
    const f = faces[k];
    const x = a.x+region.ground.x0-corner[0]-f.bx, z = a.z+region.ground.z0-corner[1]-f.bz;
    const u = x*f.rx+z*f.rz;
    if(u<0 || u>f.L || Math.abs(x*f.nx+z*f.nz)>.01) continue;
    endpoints++;
    const door = doors[k].find(o=>u-SKIN>=o.a && u+SKIN<=o.b);
    const [px,,pz] = f.p(u,0,.12);
    const y = physics.surface(px+corner[0],pz+corner[1],49);
    if(!door || !y || door.sill>y+.08 || door.top<y+gauge) {
      console.log('endpoint',i,j,names[k],round(u),y,door);
      off++;
    }
  }
}
console.log(JSON.stringify({hour,seconds:+duration,hz,gauge,radius:SKIN,endpoints,off}));
physics.dispose();
visits.forEach(({ids,under,least,depth,threshold,overDoor,...stats},i) => {
  console.log(JSON.stringify({hour,wall:names[i],people:ids.size,under:under.size,
    minGap:round(least),minDepth:round(depth),atDoors:threshold.size,overDoor:round(overDoor),...stats}));
});
if (link) console.log(JSON.stringify({hour,link:true,people:crossing.size,below,overlaps,headroom:round(headroom)}));
if (blocked || !endpoints || off) process.exitCode = 1;
