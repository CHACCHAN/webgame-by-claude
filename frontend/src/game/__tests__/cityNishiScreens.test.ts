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

// The original LAS windows stay fixed. The top of the fork and the
// descent now run through those windows. Probe the new cap centres
// and their actual tangent, including the turn by the lamp. Verify
// the plan distance to the measured crest as well as its elevation.
const refitted = [
  [-1991.78, 1963.95, -1991.803, 1963.795, 0.99661, -0.08233],
  [-1983.51, 1964.2, -1983.513, 1963.895, 0.99199, 0.12632],
  [-1996.33, 1912.82, -1996.185, 1912.737, -0.43736, -0.89929],
  [-2002.57, 1902.83, -2002.472, 1902.762, -0.6035, -0.79736],
  [-2007.44, 1896.69, -2007.563, 1896.791, -0.69826, -0.71585],
  [-1965.23, 1958.88, -1965.345, 1958.971, -0.77452, -0.63255],
  [-1976.25, 1954.15, -1976.262, 1954.061, -0.96577, -0.25939],
  [-1988.11, 1952.46, -1987.904, 1952.461, -0.9271, -0.37483],
  [-1993.21, 1941.81, -1993.269, 1941.803, 0.24831, -0.96868],
  [-1992.01, 1927.84, -1992.081, 1927.845, -0.06854, -0.99765],
  [-2092.29, 1796.85, -2092.407, 1796.941, -0.60836, -0.79366],
];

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
    let shifted = 0, runs = 0, faces = 0, checks = 0, gap = Infinity;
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
            for (const [id,x,z,tx,tz,offset,,,,crest,height] of survey) {
              if (id !== s.floor.id) continue;
              const moved = id === 8 && refitted.find(row => row[0] === x && row[1] === z);
              const [cx,cz,dx,dz] = moved ? moved.slice(2) : [x+tz*(offset+.125),z-tx*(offset+.125),tx,tz];
              const a = cx-corner[0], b = cz-corner[1];
              if (Math.min(a,b)<0 || Math.max(a,b)>=128) continue;
              if (moved) {
                expect(Math.hypot(cx-x+tz*crest,cz-z-tx*crest)).toBeLessThan(.33);
                shifted++;
              }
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
    expect(shifted).toBe(refitted.length);
    expect(runs).toBe(25);
    expect(faces).toBeLessThan(far ? 1800 : 32500);
    expect(errors).toHaveLength(64);
    expect(errors.filter(x => x<.2).length).toBeGreaterThanOrEqual(59);
    expect(Math.max(...errors)).toBeLessThan(.52);
    expect(checks).toBeGreaterThan(100);
    expect(gap).toBeGreaterThan(.08);
  });
});
