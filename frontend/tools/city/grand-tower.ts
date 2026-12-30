// Naruko-sakashita. Use these tools with both versions of the same city pack.
//   bun --smol tools/city/grand-tower.ts --mesh
//   bun --smol tools/city/grand-tower.ts --doors
//   bun --smol tools/city/grand-tower.ts --beds > beds.json
//   bun --smol tools/city/grand-tower.ts > old.json
//   bun --smol tools/city/grand-tower.ts old.json tiles-before.json tiles-after.json beds.json
// The two tile lists are the outputs of door-apron.ts.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Box3, Triangle, Vector3 } from 'three';
import { KIND } from '../../src/game/city/format';
import { tileOf } from '../../src/game/city/ground';
import { addBuilding, type HouseOut, Walls } from '../../src/game/city/houses';
import { Solids } from '../../src/game/city/mesh';
import { surveyPeople } from './people-survey';
import { bedChanges, oldBeds } from './grand-apron';
import { citySheet } from './plant-survey';
import { checkStreet, towerMesh, towerStreet } from './tower-street';

const sheet = citySheet('-4_0');
const tower = sheet.tiles[14]!.buildings[6], drive = sheet.tiles[13]!.buildings[5];
assert(tower.storeys === 40 && tower.height === 1876 && tower.ring[6] === -735 && tower.town === 84);
assert(drive.storeys === 0 && drive.height === 51 && drive.ring[0] === 10960);
const u = .927225191, v = .374504266;
const local = (x: number, z: number) =>
  [(x+1799.35)*u + (z-496.13)*v, (x+1799.35)*v - (z-496.13)*u];

function doorsOf(cast: ReturnType<typeof surveyPeople>['cast']) {
  const gates = [];
  for (const i of [-5,-4,-3]) for (const j of [0,1]) {
    const { doors, ground } = cast.region(i,j)!;
    for (const p of doors) {
      const { ux,uz } = p;
      const x = p.x + ground.x0, z = p.z + ground.z0;
      const [m,n] = local(x,z);
      if (m<-24 || m>27 || n<-4 || n>111) continue;
      gates.push({ i,j,x,z,ux,uz,m,n });
    }
  }
  assert.equal(gates.length,23);
  return gates;
}

if (process.argv[2] === '--beds') {
  console.log(JSON.stringify(oldBeds()));
  process.exit(0);
}
if (process.argv[2] === '--mesh') {
  towerMesh([13,14]);
  process.exit(0);
}
if (process.argv[2] === '--doors') {
  for (const { i,j,m,n,ux,uz } of doorsOf(surveyPeople().cast))
    console.log(i,j,...[m,n,u*ux+v*uz,v*ux-u*uz].map(a=>a.toFixed(3)));
  process.exit(0);
}

// Build only these two buildings and test the indexed openings, including
// the ceiling, jambs and doors. No other street fittings or ground.
function visitorCheck() {
  const triangles: { shape: Triangle; box: Box3 }[] = [];
  for (const [k,b] of [[13,drive],[14,tower]] as const) {
    const { h } = tileOf(sheet,k), x = -2048+k%4*128, z = 384;
    const out: HouseOut = { corner:[x,z], walls:new Walls(), solids:new Solids(), low:new Solids(),
      names:new Map(), stops:[], glows:[] };
    addBuilding(out,b,h,.45,{ y:(x,z)=>h.at(x*100,z*100)/100+.15,kind:()=>KIND.pavement });
    for (const mesh of [out.walls.buffers(),out.solids.buffers(),out.low!.buffers()]) {
      const idx = mesh.index, p = mesh.attributes.position.array;
      const at = (j: number) => new Vector3(p[3*j]+x,p[3*j+1],p[3*j+2]+z);
      for (let j=0; j<idx.length; j+=3) {
        const a = idx[j], b = idx[j+1], c = idx[j+2];
        if (Math.min(p[3*a+1],p[3*b+1],p[3*c+1])>33) continue;
        const shape = new Triangle(at(a),at(b),at(c));
        triangles.push({ shape,box:new Box3().setFromPoints([shape.a,shape.b,shape.c]) });
      }
    }
  }
  const body = new Box3();
  return (x: number,y: number,z: number) => {
    body.min.set(x-.24,y+.01,z-.24);
    body.max.set(x+.24,y+2,z+.24);
    return triangles.some(t=>body.intersectsBox(t.box) && body.intersectsTriangle(t.shape));
  };
}

const obstructed = visitorCheck(), people = new Set<number>();
let stopped = 0, walking = 0, closed = 0, tested = 0;
function test(x: number, y: number, z: number, label: string) {
  if (!obstructed(x,y,z)) return false;
  if (process.argv[2]) assert.fail(`${label} hits a wall at ${local(x,z)}, y=${y}`);
  return true;
}
const walks: {id:number;x:number;z:number}[] = [];
const { visits, physics, cast } = await towerStreet({
  eye: [-1781,30,460], x: [-1812,-1778,-1740], z: [393,433,482],
  houses: [[13,5],[14,6]],
  clearance(id,x,y,z,gap) {
    if (gap<10) {
      const [m,n] = local(x,z);
      if (m>24 && m<35 && n>-2 && n<66) {
        walks.push({ id,x,z });
        if (process.env.WALKS) console.error('walk',id,...[m,n,y,gap].map(v=>v.toFixed(4)));
      }
    }
    if (gap > .62) return;
    people.add(id);
    walking++;
    if (test(x,y,z,'visitor '+id)) stopped++;
  },
});
for (const p of doorsOf(cast)) for (const d of [-.4,-.2,0,.2,.4]) {
  const x = p.x + d*p.ux, z = p.z + d*p.uz;
  const y = physics.surface(x,z,31.1) ?? physics.heightAt(x,z);
  assert(y !== null && y > 23 && y < 31);
  tested++;
  if (test(x,y,z,'door '+p.m+','+p.n)) closed++;
}
assert(walking>0);
console.error('visitors',people.size,'overlaps',stopped,'/',walking,'at doors',closed,'/',tested);
if (process.argv[3]) {
  const gardens = process.argv[5] ? bedChanges(process.argv[5],doorsOf(cast),walks) : [];
  checkStreet([13,14],process.argv[3],process.argv[4],gardens);
}
if (process.argv[2]) assert.deepEqual(visits,JSON.parse(readFileSync(process.argv[2],'utf8')));
console.log(JSON.stringify(visits));
