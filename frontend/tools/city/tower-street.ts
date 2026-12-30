// Replay the same streets for the two towers at Naruko-sakashita.
// Run these tools against their old and new builds with the same pack.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Vector3 } from 'three';
import { buildFar, buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeTops } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import type { Buffers } from '../../src/game/city/mesh';
import { RED } from '../../src/game/city/redlamps';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { standingOf } from '../../src/game/city/people/round';
import { AT, PUT, KINDS, whenOf } from '../../src/game/city/things/kinds';
import { cityIndex, citySheet, readCity } from './plant-survey';
import { decodeFar, farHeight } from '../../src/game/city/far';
import { Walkers } from '../../src/game/city/people/Walkers';
import { Closed } from '../../src/game/city/people/closed';
import { TICKS } from '../../src/game/city/people/told';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { Schedule } from '../../src/game/city/traffic/schedule';
import { MODE, Traffic, type Ground } from '../../src/game/city/traffic/Traffic';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { surveyPeople } from './people-survey';
import { PACK } from './ride-world';
import { fleetModels, trafficWorld } from './traffic-world';

export function towerMesh(tiles: number[]) {
  const sheet = citySheet('-4_0'), levels = cityIndex.towns.map(t => lifeOf(t.name));
  const life = (i: number) => levels[i] ?? .3, far = buildFar(sheet, life);
  const roads = decodeRoads(readCity('roads')), tops = decodeTops(readCity('tops'));
  const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) };
  const total = (meshes: Buffers[]) => ({
    triangles: meshes.reduce((sum,b)=>sum+b.index.length/3,0),
    vertices: meshes.reduce((sum,b)=>sum+b.attributes.position.array.length/3,0),
    bytes: meshes.reduce((sum,b)=>sum+b.index.byteLength+
      Object.values(b.attributes).reduce((n,attr)=>n+attr.array.byteLength,0),0),
  });
  console.log('far sheet', total([far.walls,far.solids]), 'red lamps', far.reds.length/RED);
  for (const k of tiles) for (const level of ['low','medium','high','ultra']) {
    const fine = level==='ultra', rich = fine || level==='high';
    const near = buildNear(sheet,k,life,{ tops,key:[-.5,.45,.6],depths:false,finer:fine },
      boards,true,level!=='low',fine,rich ? { roads } : undefined)!;
    console.log(level,'tile',k,total([near.walls,near.solids,near.little,near.tall,near.wires]),
      'relief bytes',near.relief?.byteLength ?? 0,'fronts',near.fronts?.length ?? 0);
  }
}

type Place = { name: string; k: number; quality: string };
type Garden = { props: string; paving: string };
type Verified = Place & { before: Garden; after: Garden };
export function checkStreet(tiles: number[], oldPath: string, newPath: string, gardens: Verified[] = []) {
  type Bundle = Place & Garden & { view: string };
  const read = (file: string): Bundle[] => JSON.parse(readFileSync(file,'utf8'));
  const before = read(oldPath), after = read(newPath);
  assert.equal(before.length,128);
  assert.equal(after.length,before.length);
  const changes = [];
  for (const [i,{ view, ...old }] of before.entries()) {
    const { view: look, ...now } = after[i];
    const garden = gardens.find(q=>q.name===old.name && q.k===old.k && q.quality===old.quality);
    if (garden) {
      // Only accept the specific before/after arrays that the entrance
      // test compared point by point. Every other field stays the same.
      assert.deepEqual({props:old.props,paving:old.paving},garden.before);
      assert.deepEqual({props:now.props,paving:now.paving},garden.after);
      Object.assign(now,garden.before);
    }
    assert.deepEqual(now,old);
    if (now.name==='-4_0' && tiles.includes(now.k)) {
      assert.notEqual(view,look);
      changes.push([now.k,now.quality]);
    } else assert.equal(view,look);
  }
  assert.deepEqual(changes, ['low','medium','high','ultra'].flatMap(q => tiles.map(k=>[k,q])));
  console.log(gardens.length ? 'unchanged physics, checked entrance beds' : 'unchanged physics, props, ground',after.length,'view changed -4_0',changes);
}

// Distance from a centre to the surveyed outline. For traffic subtract
// half the diagonal to get a conservative clearance for the whole car.
function edgeDistance(points: number[], x: number, z: number) {
  let sq = Infinity, inside = false;
  for (let i=0, k=points.length-2; i<points.length; k=i, i+=2) {
    const u = points[k], v = points[k+1], dx = points[i]-u, dz = points[i+1]-v;
    if ((v>z)!==(points[i+1]>z) && x<u+dx*(z-v)/dz) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz)));
    sq = Math.min(sq,(x-u-t*dx)**2+(z-v-t*dz)**2);
  }
  return (inside ? -1 : 1)*Math.sqrt(sq);
}

interface Block {
  eye: [number, number, number];
  x: number[];
  z: number[];
  /** One footprint per tile, specified by [tile, building] on -4_0. */
  houses: [number, number][];
  /** Away from doors compare the radius; at doorways inspect the actual opening. */
  clearance: number | ((id: number, x: number, y: number, z: number, gap: number) => void);
}

export async function towerStreet(block: Block) {
  const { roads, web, crossings, marks, world } = await trafficWorld();
  const { cast } = surveyPeople(), eye = new Vector3(...block.eye);
  for (const x of block.x) for (const z of block.z) assert(world.round(x,z));
  const far = decodeFar(gunzipSync(readFileSync(PACK + '/far.bin'))), physics = world.physics;
  const ground: Ground = {
    surface: (x, z, from) => physics.surface(x, z, from) ?? farHeight(far, x, z),
    heightAt: (x, z) => physics.heightAt(x, z) ?? farHeight(far, x, z),
    kindAt: (x, z) => physics.kindAt(x, z), indoors: (x, z, y) => physics.indoors(x, z, y),
  };
  const models = fleetModels(), builds = FLEET.map(k => buildFrom(models.find(m => m.id === k.id)!, k));
  const gates = () => crossings.length ? new LevelCrossings(crossings) : null;

  const hz = 10, dt = 1/hz;
  const closed = new Closed((x, z) => physics.tileAt(x, z), (x, z) => physics.heightAt(x, z));
  function walk() {
    return new Walkers({
      surface: (x, z, h) => physics.surface(x, z, h) ?? farHeight(far, x, z), closed: closed.at,
      land: (x, z) => physics.heightAt(x, z), kindAt: (x, z) => physics.kindAt(x, z),
    });
  }

  function clearRoad(w: Walkers, client: Traffic) {
    const { aside } = w;
    aside.begin(eye.x, eye.z);
    // Same vehicle envelopes and range as People.meet, no player car.
    for (const c of client.shown) {
      if (c.mode === MODE.parked || Math.abs(c.x - eye.x) >= 190 || Math.abs(c.z - eye.z) >= 190) continue;
      aside.add(c, c.x, c.y, c.z, c.heading, c.v, c.kind.length / 2, c.kind.width / 2, c.mode !== MODE.loose, dt);
    }
    for (const h of client.horns) w.horn(h.x, h.z);
    aside.end();
  }

  // Hold the loose things in their initial positions on each of
  // the selected tiles. Standing handles their bearings and sizes.
  const sheet = citySheet('-4_0');
  const bodies = block.houses.map(([k,i]) => {
    const b = sheet.tiles[k]!.buildings[i];
    const x = sheet.i*512 + k%4*128, z = sheet.j*512 + (k>>2)*128;
    const tile = buildNear(sheet,k,() => .3,undefined,undefined,true,true,true,{ roads })!;
    return { x, z, loose: tile.loose!, points: b.ring.map((v,q) => v/100 + (q%2 ? z : x)) };
  });
  function standingProps(hour: string) {
    const objects: { a: Float32Array; i: number; x: number; z: number }[] = [];
    for (const { x,z,loose:a } of bodies) for (let i=0; i<a.length; i+=PUT) {
      if ((a[i+AT.when]&whenOf(hour)) && !KINDS[a[i+AT.kind]].flat)
        objects.push({ a,i, x:x+a[i+AT.x], z:z+a[i+AT.z] });
    }
    const x = Float32Array.from(objects,p=>p.x), z = Float32Array.from(objects,p=>p.z);
    return standingOf({
      x, z, off: new Uint8Array(x.length), kind: Uint8Array.from(objects,p=>p.a[p.i+AT.kind]),
      at: (s,k) => objects[s].a[objects[s].i + k],
      near(x0, z0, x1, z1, out) {
        for (let i = 0; i < x.length; i++)
          if (x[i] >= x0 && x[i] <= x1 && z[i] >= z0 && z[i] <= z1) out.push(i);
      },
    });
  }

  function clearance(x: number, z: number) {
    let gap = Infinity;
    for (const { points } of bodies) gap = Math.min(gap,edgeDistance(points,x,z));
    return gap;
  }

  function observe(hour: 'dawn' | 'night', clock: number) {
    const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true, gates());
    const traffic = new Traffic(ground, FLEET, builds, roads.controllers), live = walk();
    live.round.standing = standingProps(hour);
    const people = new Set<number>(), cars = new Set<number>(), digest = createHash('sha256');
    let next = (clock - 10)*TICKS - 1, passing = 0, walking = 0;
    let bumper = Infinity, space = Infinity, person = -1, vehicle = -1;
    for (let k=-10*hz; k<20*hz; k++) {
      const now = clock + k/hz;
      if (k%hz===0) for (const tick of schedule.advance(now,eye.x,eye.z,1e9,{ again:k===-10*hz })) traffic.feed(tick);
      traffic.update(now,dt,eye,[]);
      while (next<=now*TICKS+3) live.feed(cast.at(next++,eye.x,eye.z,hour));
      clearRoad(live,traffic);
      live.update(now,dt,eye);
      for (const w of live.shown) {
        w.drawnAt = k+10*hz+1;
        if (w.there<=.01 || Math.hypot(w.x-eye.x,w.z-eye.z)>90) continue;
        const gap = clearance(w.x,w.z);
        if (gap>18) continue;
        if (typeof block.clearance === 'function') block.clearance(w.id, w.x, w.y, w.z, gap);
        people.add(w.id);
        walking++;
        if (gap<space) { space=gap; person=w.id; }
        digest.update(JSON.stringify([k,w.id,w.x,w.y,w.z,w.there,w.speed]));
        if (process.env.PLACES && !(k%(2*hz))) console.error('walker',hour,now,w.id,w.x,w.y,w.z,w.there);
      }
      for (const c of traffic.shown) {
        if (Math.hypot(c.x-eye.x,c.z-eye.z)>90) continue;
        const gap = clearance(c.x,c.z)-Math.hypot(c.kind.length,c.kind.width)/2;
        if (gap>24) continue;
        cars.add(c.id);
        passing++;
        if (gap<bumper) { bumper=gap; vehicle=c.id; }
        digest.update(JSON.stringify([k,c.id,c.kind.id,c.x,c.y,c.z,c.heading,c.v,c.mode]));
        if (process.env.PLACES && !(k%(2*hz))) console.error('car',hour,now,c.id,c.x,c.y,c.z,c.v);
      }
    }
    assert(walking > 0 && passing > 0, `${hour} ${clock} has no traffic or walkers`);
    assert((typeof block.clearance === 'function' || space > block.clearance) && bumper > 0, `${hour} ${clock}: walker ${person} at ${space} m and vehicle ${vehicle} at ${bumper} m`);
    return { hour,clock,people:people.size,walking,person,space,cars:cars.size,passing,vehicle,bumper,digest:digest.digest('hex') };
  }
  const visits = (['dawn','night'] as const).flatMap(hour =>
    [hour === 'dawn' ? 1798101376 : 1798101018, 1798103304, 1798106184].map(clock => observe(hour,clock)));
  return { visits, physics, cast };
}
