// Full-city comparison, one near tile at a time. See docs/realism/plant-footprints.md.
//   bun --smol tools/city/plant-audit.ts [--low|--high|--ultra] [--before=<old.jsonl>] >new.jsonl
// Default: medium. At low there are no shop props. Grass tufts start at high.
// Compare the same quality and pack. No shadow maps, browser or traffic clock.
// With --before add --around=x,z,r for individual roots at one bed.
// Or use --grass --ultra to check wall and post tufts against every building.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildNear, RASTER } from '../../src/game/city/build';
import { KIND, PER, PROP, TILE, TREE, decodeRoads, decodeTops } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { STREET_TREES, THING } from '../../src/game/city/planting';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { cityIndex, citySheet, PACK, plantSite, readCity } from './plant-survey';

type Plant = [park: number, x: number, z: number, width: number, y: number];
type Row = [sheet: string, k: number, physics: string, buildings: string, low: number, trees: number, plants: Plant[]];
const args = process.argv.slice(2), file = args.find(a => a.startsWith('--before='))?.slice(9);
const ultra = args.includes('--ultra'), filter = args.filter(a => /^-?\d+_-?\d+$/.test(a));
const detailed = ultra || args.includes('--high'), strewn = !args.includes('--low');
const names = filter.length ? filter : cityIndex.sheets;
const grass = args.includes('--grass');
if (grass && (!detailed || file)) throw Error('Use --grass with --high or --ultra, without --before');
// The baseline checkout predates plantFootprints. It must still be able
// to record the original plants with this same tool, without --grass.
const index = grass ? (await import('../../src/game/city/plantFootprints')).plantFootprints : undefined;
const around = args.find(a => a.startsWith('--around='))?.slice(9).split(',').map(Number);
if (around && (!file || around.length !== 3 || !around.every(Number.isFinite) || around[2] <= 0)) {
  throw Error('Use --around=x,z,radius with --before=old.jsonl');
}
if (args.filter(a => ['--low', '--high', '--ultra'].includes(a)).length > 1) throw Error('Select a single quality');
const before = new Map<string, Row>();
if (file) for (const line of readFileSync(file, 'utf8').split('\n')) if (line.startsWith('tile ')) {
  const row: Row = JSON.parse(line.slice(5));
  before.set(row[0] + '/' + row[1], row);
}
if (file && !before.size) throw Error('No previous tiles');
const digest = (...buffers: (Float32Array | Int8Array | Int16Array | Uint8Array | Uint16Array | Uint32Array)[]) => {
  const hash = createHash('sha256');
  for (const a of buffers) hash.update(a);
  return hash.digest('hex').slice(0,20);
};

// Independent check at every removed root. Use a winding number, then
// the distance to the nearest point on the perimeter. World metres.
type Box = { a: number; b: number; c: number; d: number; ring: number[]; sheet: string; tile: number };
const plots = new Map<string,Box[]>();
const at = (i: number,j: number) => {
  const key = i + '_' + j;
  if (!plots.has(key)) plots.set(key,[]);
  return plots.get(key)!;
};
if (file || grass) for (const key of cityIndex.sheets) {
  const s = citySheet(key);
  for (const [k,t] of s.tiles.entries()) if (t) {
    const x0 = (s.i * PER + k % PER) * TILE, z0 = (s.j * PER + Math.floor(k / PER)) * TILE;
    for (const { build, ring } of t.buildings) if (build !== 3) {
      const p = ring.map((v,i) => v/100 + (i%2 ? z0 : x0));
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (let i=0;i<p.length;i+=2) {
        a = Math.min(a,p[i]), c = Math.max(c,p[i]);
        b = Math.min(b,p[i+1]), d = Math.max(d,p[i+1]);
      }
      const box = { a,b,c,d,ring:p,sheet:key,tile:k };
      for (let j=Math.floor((b-1)/TILE); j<=Math.floor((d+1)/TILE); j++) {
        for (let i=Math.floor((a-1)/TILE); i<=Math.floor((c+1)/TILE); i++) at(i,j).push(box);
      }
    }
  }
}

function where(plots: Box[], key: string, k: number, x: number, z: number, range: number) {
  let inside = false, nearest = Infinity, rank = 3;
  for (const {a,b,c,d,ring,sheet,tile} of plots) {
    if (x<a-range || x>c+range || z<b-range || z>d+range) continue;
    let winding = 0, dist = Infinity;
    for (let i=0,j=ring.length-2; i<ring.length; j=i,i+=2) {
      const ax = ring[j], az = ring[j+1], dx = ring[i]-ax, dz = ring[i+1]-az;
      const side = dx*(z-az)-dz*(x-ax);
      if (az<=z && z<ring[i+1] && side>0) winding++;
      if (az>z && z>=ring[i+1] && side<0) winding--;
      const ll = dx*dx+dz*dz, u = ll ? Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/ll)) : 0;
      dist = Math.min(dist, (x-ax-u*dx)**2+(z-az-u*dz)**2);
    }
    if (winding) inside = true;
    if (winding || dist<=range*range) rank = Math.min(rank, key!==sheet ? 2 : k===tile ? 0 : 1);
    nearest = Math.min(nearest,Math.sqrt(dist));
  }
  return {inside,nearest,rank};
}

function counters() {
  return { old:0, now:0, inside:0, edge:0, deep:0, local:0, otherTile:0, otherSheet:0, outside:0,
    added:0, moved:0, stillInside:0, onWalk:0, onRoad:0, walkBefore:0, walkAfter:0, roadBefore:0, roadAfter:0 };
}
const bank = counters(), park = counters(), count = [bank,park];
const id = ([p,x,z]: Plant) => p + ':' + x + ':' + z;
const changes = { physics:0, buildings:0, low:0, changedTiles:0, lowDelta:0, totalLow:0 };
const cell = TILE/RASTER;
// Check the independent wall segments too when inspecting an individual
// bed. Only the collision lines in this tile are available here.
function nearestStop(stops: Float32Array, [,x,z,,y]: Plant) {
  let best = Infinity;
  for (let q = 0; q < stops.length; q += 6) {
    if (y + .43 < stops[q+4] || y + .43 > stops[q+5]) continue;
    const ax = stops[q], az = stops[q+1], dx = stops[q+2] - ax, dz = stops[q+3] - az;
    const d = dx*dx + dz*dz;
    if (!d) continue;
    const u = Math.max(0, Math.min(1, ((x-ax)*dx + (z-az)*dz)/d));
    best = Math.min(best, Math.hypot(ax+u*dx-x, az+u*dz-z));
  }
  return Number.isFinite(best) ? best : null;
}

function checkTile(old: Row, now: Row, kinds: Uint8Array, stops: Float32Array, i: number, j: number) {
  if (old[2] !== now[2]) changes.physics++;
  if (old[3] !== now[3]) changes.buildings++;
  if (old[4] !== now[4]) changes.low++;
  changes.lowDelta += now[4]-old[4], changes.totalLow += old[4];
  const previous = new Map(old[6].map(p => [id(p),p])), current = new Set(now[6].map(id));
  const boxes = at(i,j);
  function visit([p,x,z,w]: Plant, after: boolean) {
    const c = count[p], radius = STREET_TREES[TREE.shrub].reach*w;
    const kind = (a: number,b: number) => a<0 || b<0 || a>=RASTER || b>=RASTER ? -1 : kinds[b*RASTER+a]&127;
    const a = Math.floor(x/cell), b = Math.floor(z/cell);
    if (after && kind(a,b)===KIND.road) c.onRoad++;
    if (after && kind(a,b)===KIND.pavement) c.onWalk++;
    let road = false, walk = false;
    for (let v=Math.floor((z-radius)/cell); v<=(z+radius)/cell; v++) {
      for (let u=Math.floor((x-radius)/cell); u<=(x+radius)/cell; u++) {
        if (((u+.5)*cell-x)**2+((v+.5)*cell-z)**2>radius*radius) continue;
        const k = kind(u,v);
        if (k===KIND.road) road = true;
        if (k===KIND.pavement) walk = true;
      }
    }
    if (walk) c[after?'walkAfter':'walkBefore']++;
    if (road) c[after?'roadAfter':'roadBefore']++;
    return radius;
  }
  let changed = false;
  for (const q of old[6]) {
    const c = count[q[0]], reach = visit(q,false);
    c.old++;
    const kept = current.has(id(q));
    if (around) {
      const x = i*TILE + q[1], z = j*TILE + q[2];
      if (Math.hypot(x-around[0], z-around[1]) <= around[2]) {
        const { inside, nearest } = where(boxes,old[0],old[1],x,z,Math.max(1,reach));
        console.log('site', JSON.stringify({ sheet:old[0], tile:old[1], x,z, park:!!q[0], kept,inside,
          reach, wall:nearest, stop:nearestStop(stops,q) }));
      }
    }
    if (kept) continue;
    changed = true;
    const r = (q[0] ? .672 : .42)+.00002;
    const { inside,nearest,rank } = where(boxes,old[0],old[1],i*TILE+q[1],j*TILE+q[2],r);
    if (inside) c.inside++, c.deep+=+(nearest>reach);
    else if (nearest<=r) c.edge++;
    else c.outside++;
    if (rank===0) c.local++;
    if (rank===1) c.otherTile++;
    if (rank===2) c.otherSheet++;
  }
  for (const q of now[6]) {
    const c = count[q[0]], v = previous.get(id(q));
    c.now++;
    visit(q,true);
    if (!v) c.added++, changed=true;
    else if (q[3]!==v[3] || q[4]!==v[4]) c.moved++;
    if (where(boxes,now[0],now[1],i*TILE+q[1],j*TILE+q[2],0).inside) c.stillInside++;
  }
  if (changed) changes.changedTiles++;
}

const tops = decodeTops(readCity('tops')), roads = detailed ? decodeRoads(readCity('roads')) : null;
const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
const stats = { tiles:0, trees:0, shrubs:0, banks:0, parks:0, others:0, peak:0, ms:0 };
const tufts = { candidates:0, kept:0, blocked:0, changedTiles:0, misses:0 };
const start = performance.now();
for (const key of names) {
  const s = citySheet(key), t0 = performance.now();
  for (const [k,t] of s.tiles.entries()) if (t) {
    const i = s.i*PER+k%PER, j = s.j*PER+Math.floor(k/PER);
    const boxes = grass ? at(i,j) : [], blocked = tufts.blocked;
    const occupied = index?.(t.buildings,s,k);
    // The survey sees each eligible tuft before consulting outside sheets.
    // Apply the same test as the worker, then compare to a winding number
    // on all full-size outlines, even those omitted from the sparse list.
    const n = buildNear(s,k,q => life[q] ?? .3,{tops,key:[-.5,.45,.6],depths:false,finer:ultra},
      boards,true,strewn,ultra,detailed ? {roads} : undefined, occupied && ((kind,x,z) => {
        if (kind !== 'grass') return;
        const skip = occupied(x,z);
        const { inside } = where(boxes,key,k,i*TILE+x,j*TILE+z,0);
        tufts.candidates++;
        if (skip) tufts.blocked++;
        else tufts.kept++;
        if (skip !== inside && ++tufts.misses <= 10) console.error('tuft',key,k,x,z,{ skip,inside });
      }))!;
    stats.tiles++;
    if (grass) {
      if (tufts.blocked !== blocked) tufts.changedTiles++;
      continue;
    }
    const points: Plant[] = [], others: number[] = [];
    for (let q=0;q<n.things.length;q+=THING) {
      const a = n.things, p = plantSite(a,q,i*TILE,j*TILE);
      if (a[q]===PROP.tree) stats.trees++;
      if (a[q]===PROP.tree && a[q+5]>>3===TREE.shrub) {
        stats.shrubs++;
        if (p?.park) stats.parks++;
        else if (p) stats.banks++;
        else stats.others++;
      }
      if (p) points.push([+p.park,p.x,p.z,a[q+6]*a[q+7],a[q+2]]);
      else for (let b=q;b<q+THING;b++) others.push(a[b]);
    }
    const row: Row = [key,k,
      digest(n.ground.attributes.position.array,n.ground.index,n.kinds,n.raise,n.stops,n.posts,n.feet,n.gates),
      digest(n.walls.attributes.position.array,n.solids.attributes.position.array,n.tall.attributes.position.array,
        n.walls.index,n.solids.index,n.tall.index,n.lamps,n.loose ?? new Uint32Array(),Float32Array.from(others)),
      n.little.index.length/3,n.things.length/THING,points];
    if (file) {
      const pair = before.get(key+'/'+k);
      if (!pair) throw Error('Missing previous tile '+key+'/'+k);
      checkTile(pair,row,n.kinds,n.stops,i,j);
    }
    console.log('tile',JSON.stringify(row));
  }
  stats.ms = Math.round(performance.now()-start);
  stats.peak = Math.max(stats.peak,Math.round(process.memoryUsage.rss()/1048576));
  const report = grass ? { ...tufts, tiles:stats.tiles, ms:stats.ms, peak:stats.peak } : stats;
  console.log('sheet',key,Math.round(performance.now()-t0),JSON.stringify(report));
}
if (grass && tufts.misses) process.exitCode=1;
if (file) {
  console.log('comparison',JSON.stringify({changes,bank,park}));
  if (changes.physics || changes.buildings || count.some(c=>c.moved || c.outside || c.stillInside)) process.exitCode=1;
}
