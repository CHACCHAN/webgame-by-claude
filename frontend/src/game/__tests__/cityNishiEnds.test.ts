import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { line } from '../city/bridges';
import { floorAt, storeys } from '../city/floors';
import { decodeRoads, decodeSheet, encodeSheet, FLOOR, NONE, SIDE_POINTS, TILE } from '../city/format';
import { fitNishiEnds } from '../city/nishiJctEnds';
import { withStations } from '../city/stations';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { along, courseOf, lanesOf, weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku';
const read = (key: string) => gunzipSync(readFileSync(`${pack}/${key}.bin`));
const sheet = (key: string) => decodeSheet(read(key));
const sites = [
  { key: '-5_3', tile: 2, corner: [-2304,1536], decks: [7,8], edges: [1,1], joints: [27,28], lamps: [30,35],
    streets: [16612,15697], boxes: [6,9,23,24] },
  { key: '-4_4', tile: 8, corner: [-2048,2304], decks: [7,8], edges: [2,2], joints: [8,13], lamps: [15,18],
    streets: [16916,17794], boxes: [] },
  { key: '-4_3', tile: 9, corner: [-1920,1792], decks: [9,10], edges: [1,2], joints: [20,21], lamps: [],
    streets: [16614,16615,16618,17242], boxes: [0,13,14,15,16,17] },
  { key: '-4_3', tile: 15, corner: [-1664,1920], decks: [9,10], edges: [3,2], joints: [23,24], lamps: [30],
    streets: [16629,16944,17242], boxes: [2,3,14,15,20,21] },
] as const;

type Site = typeof sites[number];

function road(q: Site) {
  const tile = withStations(sheet(q.key)).tiles[q.tile]!;
  const decks = storeys(tile,[...q.corner],0).filter(f => f.floor.t === FLOOR.viaduct);
  const height = (x: number, z: number) => Math.max(...decks.map(d => floorAt(d.cells,x,z) ?? -Infinity));
  const p = tile.parts[q.joints[0]].pts, x = (p[0]+p[3])/200, z = (p[1]+p[4])/200;
  return { tile, decks, height, distance: (u: number, v: number) => Math.hypot(u-x,v-z) };
}

describe.runIf(existsSync(pack+'/roads.bin'))('西新宿JCT, the four ends of shared decks', () => {
  it('joins the two sides once without changing any other deck or a tile seam', () => {
    for (const key of new Set(sites.map(q => q.key))) {
      const src = sheet(key), live = sheet(key);
      fitNishiEnds(live);
      const first = Buffer.from(encodeSheet(live));
      fitNishiEnds(live);
      expect(first.equals(encodeSheet(live))).toBe(true);
      for (const q of sites.filter(s => s.key === key)) {
        const a = src.tiles[q.tile]!, b = live.tiles[q.tile]!;
        const [left,right] = q.decks.map((id,i) => b.floors.find(f => f.id === id)!.borders[q.edges[i]]);
        expect(left.pts).toEqual(right.pts);
        expect(left.y).toEqual(right.y);
        for (const i of q.joints) expect(b.parts[i].pts.filter((_,j) => j%3 === 2)).toEqual([left.y![0],left.y![0]]);
        for (const id of q.decks) {
          const i = b.floors.findIndex(f => f.id === id);
          const prev = a.floors[i].y, next = b.floors[i].y;
          expect(prev.some((v,k) => next[k] !== v)).toBe(true);
          expect(prev.every((v,k) => {
            const edge = k%SIDE_POINTS === 0 || k%SIDE_POINTS === SIDE_POINTS-1 ||
              k < SIDE_POINTS || k >= prev.length-SIDE_POINTS;
            return edge || v === NONE ? next[k] === v : next[k] !== NONE;
          })).toBe(true);
          b.floors[i] = a.floors[i];
        }
        const screens = q.tile === 9 ? [32,33,34] : q.tile === 15 ? [34,35,36] : [];
        for (const i of [...q.joints,...q.lamps,...screens]) b.parts[i] = a.parts[i];
      }
      expect(Buffer.from(encodeSheet(live)).equals(encodeSheet(src))).toBe(true);
    }
  });

  it('refuses a different joint or lamp arrangement on both sides of the affected joint', () => {
    for (const q of sites) {
      const s = sheet(q.key), t = s.tiles[q.tile]!;
      for (const part of [...q.joints,...q.lamps]) {
        t.parts[part].pts[0]++;
        const before = structuredClone(t);
        fitNishiEnds(s);
        expect(t).toEqual(before);
        t.parts[part].pts[0]--;
      }
    }
  });

  it('keeps the asphalt over the steel boxes, the lamp feet at the kerb and both meshes closed', () => {
    for (const q of sites) {
      const { tile, decks, distance, height } = road(q);
      const far = storeys(tile,[...q.corner],0,{ fine: 14, coarse: 30, flat: true });
      for (const d of [...decks,...far]) if (d.floor.t === FLOOR.viaduct) expect(d.g.lost).toBe(0);
      for (const i of q.lamps) {
        const [x,z,y] = tile.parts[i].pts;
        expect(Math.abs(height(x/100,z/100)-y/100)).toBeLessThan(.02);
      }
      for (const i of q.boxes) {
        const part = tile.parts[i], { x,z,y,nx,nz } = line(part.pts);
        let clearance = Infinity, points = 0;
        for (let j=1; j<x.length; j++) {
          const n = Math.ceil(Math.hypot(x[j]-x[j-1], z[j]-z[j-1])/.1);
          for (let k=0; k<=n; k++) {
            const at = (a: number[]) => a[j-1]+k/n*(a[j]-a[j-1]);
            for (let h=-10; h<=10; h++) {
              const d = h*part.p[1]/200, u = at(x)+d*at(nx), v = at(z)+d*at(nz);
              if (distance(u,v)>28) continue;
              const top = height(u,v);
              if (!Number.isFinite(top)) continue;
              clearance = Math.min(clearance,top-at(y));
              points++;
            }
          }
        }
        expect(points,[q.tile,i].join('/')).toBeGreaterThan(200);
        expect(clearance,[q.tile,i].join('/')).toBeGreaterThan(.15);
      }
    }
  });

  it('supports parallel tyres and the middle of each lane across the joint', () => {
    const roads = decodeRoads(read('roads')), web = weave(roads,{ closed: CLOSED, nights: NIGHT });
    const tracks = new Tracks(web,roads,new Marks());
    for (const q of sites) {
      const { distance, height } = road(q);
      for (const id of q.streets) {
        const s = roads.streets[id], course = courseOf(s);
        const run = web.runs.find(r => r.pieces.some(p => p.street === id));
        for (const [slot,offset] of lanesOf(s)[0].entries()) {
          // On the unserved ramps use the survey, not an invented inlet.
          const e = run ? run.first+slot : -1, length = run ? web.length[e] : course.length;
          const rows: number[][] = [];
          let tilt = 0, grade = 0, step = 0, count = 0;
          for (let k=0; k*.05<length; k++) {
            let [x,z,dx,dz] = run ? tracks.pose(e,k*.05,0,[0,0,0,1]) : along(course,k*.05);
            if (!run) x -= dz*offset, z += dx*offset;
            x -= q.corner[0];
            z -= q.corner[1];
            if (x<2 || z<2 || x>TILE-2 || z>TILE-2 || distance(x,z)>24) {
              rows.length = 0;
              continue;
            }
            const h = [-1.1,-.73,0,.73,1.1].map(d => height(x-dz*d,z+dx*d));
            if (!h.every(Number.isFinite)) throw Error('No road under '+[id,slot,k,x,z]);
            tilt = Math.max(tilt,Math.abs(h[0]-h[4])/2.2,Math.abs(h[1]-h[3])/1.46);
            for (let j=0; j<h.length; j++) {
              if (rows.length) step = Math.max(step,Math.abs(h[j]-rows.at(-1)![j]));
              if (rows.length>=20) grade = Math.max(grade,Math.abs(h[j]-rows.at(-20)![j]));
            }
            rows.push(h);
            count++;
          }
          const label = [q.key,q.tile,id,slot].join('/');
          expect(count,label).toBeGreaterThan(140);
          expect(tilt,label).toBeLessThan(.065);
          expect(step,label).toBeLessThan(.01);
          expect(grade,label).toBeLessThan(.115);
        }
      }
    }
  });
});
