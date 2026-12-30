import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { addPartsFar } from '../city/bridges';
import { geometryOf } from '../city/CityStream';
import { storeys } from '../city/floors';
import { decodeSheet, KIND, PART } from '../city/format';
import type { Mesh2 } from '../city/ground';
import { Solids, type Buffers } from '../city/mesh';
import { nishiScreens } from '../city/nishiJctScreens';
import { Layer } from '../city/paving';
import { rims } from '../city/rims';
import { withStations } from '../city/stations';
import type { StructureOut } from '../city/structures';

const pack = 'public/city/shinjuku/';
const survey: number[][] = JSON.parse(readFileSync('tools/city/nishi-screen-sections.json', 'utf8'));
const areas: [number, number, number[]][] = [[-4,3,[8,12,13]],[-4,4,[0,1,4]],[-5,3,[11,15]],[-5,4,[3]]];

// Clip the projection of each lid and post head against the actual
// underside triangles. The difference between two planes is linear,
// so look at all corners of the overlap, including cuts along an edge.
// The paint clipper drops slivers under two square centimetres.
function clearance(upper: Mesh2, bodies: Buffers[]) {
  const mesh = { ...upper, raise: () => 0 };
  const layer = new Layer(mesh, () => [0,1,0]);
  let gap = Infinity, count = 0;
  for (const body of bodies) {
    const p = body.attributes.position.array;
    const tri = body.index;
    for (let i=0; i<tri.length; i+=3) {
      const a = tri[i]*3, b = tri[i+1]*3, c = tri[i+2]*3;
      const ax = p[a], ay = p[a+1], az = p[a+2];
      const bx = p[b]-ax, by = p[b+1]-ay, bz = p[b+2]-az;
      const cx = p[c]-ax, cy = p[c+1]-ay, cz = p[c+2]-az;
      const area = bx*cz - bz*cx;
      if (area >= -1e-7) continue;
      const { pos } = layer.drape([ax,az,p[b],p[b+2],p[c],p[c+2]].map(x => x*100), -130);
      for (let j=0; j<pos.length; j+=3) {
        const dx = pos[j]-ax, dz = pos[j+2]-az;
        const y = ay + (by*(dx*cz-dz*cx) + cy*(dz*bx-dx*bz))/area;
        gap = Math.min(gap,pos[j+1]-y);
        count++;
      }
    }
  }
  return { count, gap };
}

describe.runIf(existsSync(pack+'-4_3.bin'))('西新宿JCT stacked noise screens', () => {
  it.each([false,true])('keeps the surveyed profiles clear of the upper roadway, distant = %s', far => {
    let runs = 0, faces = 0, checks = 0, gap = Infinity;
    const errors: number[] = [];
    for (const [i,j,tiles] of areas) {
      const sh = withStations(decodeSheet(gunzipSync(readFileSync(pack+i+'_'+j+'.bin'))));
      for (const k of tiles) {
        const corner: [number,number] = [512*i+128*(k%4),512*j+128*Math.floor(k/4)];
        const tile = sh.tiles[k]!;
        const floors = storeys(tile,corner,0,far ? { fine: 14, coarse: 30, flat: true } : undefined);
        const upper = floors.find(s => s.floor.id === 8);
        for (const s of floors) {
          const out: StructureOut = { corner, solids: new Solids(), low: new Solids(), stops: [] };
          for (const r of rims(s.m, t => t !== KIND.air && t !== KIND.void, t => t === KIND.air)) {
            const to = r.x.length-2;
            if (nishiScreens(out,s.floor,r,0,to,far)) runs++;
            expect(nishiScreens({ ...out, corner: [0,0] },s.floor,r,0,to,far)).toBe(false);
          }
          expect(out.stops).toEqual([]);
          if (!out.solids.count) continue;
          if (s.floor.id === 7 && i === -4 && j === 3 && k === 12) {
            const part = tile.parts[59];
            expect(part.t).toBe(PART.screen);
            expect(part.pts.slice(-3,-1)).toEqual([3360,8145]);
            addPartsFar(out.solids,[part]);
          }
          const body = out.solids.buffers(), posts = out.low.buffers();
          faces += (body.index.length + posts.index.length)/3;
          if (upper && s.floor.id === 7) {
            const below = clearance(upper.m,[body,posts]);
            checks += below.count;
            gap = Math.min(gap,below.gap);
          }

          const obj = new Mesh(geometryOf(body,new Vector3()), new MeshBasicMaterial());
          try {
            for (const [id,x,z,dx,dz,offset,,,,,height] of survey) {
              if (id !== s.floor.id) continue;
              // Restore the model rim and aim at the centre of the cap.
              const a = x-corner[0]+dz*(offset+.125), b = z-corner[1]-dx*(offset+.125);
              if (Math.min(a,b)<0 || Math.max(a,b)>=128) continue;
              const y = s.h.at(a*100,b*100)/100;
              const hit = new Raycaster(new Vector3(a,y+5,b),new Vector3(0,-1,0),0,5).intersectObject(obj)[0];
              expect(hit, 'missing cap at '+[x,z]).toBeDefined();
              const delta = hit.point.y-y-height;
              errors.push(Math.abs(delta));
              // Both faces of the acoustic panel above the concrete foot.
              for (const side of [-1,1]) {
                const start = new Vector3(a-dz*.42*side,y+1.85,b+dx*.42*side);
                const direction = new Vector3(dz*side,0,-dx*side).normalize();
                const ray = new Raycaster(start,direction,0,.64);
                const edge = ray.intersectObject(obj)[0];
                expect(edge?.distance,'side at '+[x,z]).toBeCloseTo(.36,1);
              }
            }
          } finally {
            obj.geometry.dispose();
            obj.material.dispose();
          }
        }
      }
    }
    expect(runs).toBe(25);
    expect(faces).toBeLessThan(far ? 1800 : 32500);
    expect(errors).toHaveLength(64);
    expect(errors.filter(x => x<.2).length).toBeGreaterThanOrEqual(59);
    expect(Math.max(...errors)).toBeLessThan(.52);
    expect(checks).toBeGreaterThan(100);
    expect(gap).toBeGreaterThan(.08);
  });
});
