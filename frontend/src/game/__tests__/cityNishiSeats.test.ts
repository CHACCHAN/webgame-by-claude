import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { SCREEN_FOOT, line } from '../city/bridges';
import { storeys } from '../city/floors';
import { decodeSheet, KIND } from '../city/format';
import { seatNishiScreens } from '../city/nishiJctSeats';
import { rims, type Rim } from '../city/rims';
import { withStations } from '../city/stations';

const read = (key: string) => decodeSheet(gunzipSync(readFileSync(`public/city/shinjuku/${key}.bin`)));
const sites = [
  ['west', '-5_4', 3, [[43,7],[44,7]]],
  ['east', '-4_3', 9, [[32,9],[33,10],[34,10]]],
  ['bend', '-4_3', 15, [[34,9],[35,10],[36,10]]],
] as const;

// Match the foot of the panel to the wall's centreline in plan. The
// concrete and its screen are tessellated independently, also at LOD.
function heightAt(edges: Rim[], x: number, z: number) {
  let distance = Infinity, level = NaN;
  for (const r of edges) for (let k = 1; k < r.x.length; k++) {
    const dx = r.x[k]-r.x[k-1], dz = r.z[k]-r.z[k-1];
    const u = x-r.x[k-1], v = z-r.z[k-1];
    const t = Math.max(0,Math.min(1,(u*dx + v*dz)/(dx*dx + dz*dz)));
    const d = Math.hypot(u-t*dx,v-t*dz);
    if (d < distance) {
      distance = d;
      level = r.y[k-1] + t * (r.y[k]-r.y[k-1]);
    }
  }
  if (!(distance < .02)) throw Error('No parapet at ' + [x,z]);
  return level;
}

describe.runIf(existsSync('public/city/shinjuku/-4_3.bin'))('西新宿JCT, fixed acoustic panels', () => {
  it('leaves the glass and caps in place and ignores a changed panel', () => {
    for (const [site,key,j,parts] of sites) {
      const old = read(key).tiles[j]!, tile = withStations(read(key)).tiles[j]!;
      for (const [i] of parts) {
        const a = old.parts[i], b = tile.parts[i];
        expect(b.p[0]).toBeGreaterThan(a.p[0]);
        expect(b.p[1]).toEqual(a.p[1]);
        const top = ({ pts,p }: typeof a) => pts.map((v,k) => k%3 === 2 ? v + 10*p[0] : v);
        expect(top(b)).toEqual(top(a));
        a.pts[2]++;
      }
      const before = structuredClone(old.parts), after = structuredClone(tile.parts);
      seatNishiScreens(old,site);
      seatNishiScreens(tile,site);
      expect(old.parts).toEqual(before);
      expect(tile.parts).toEqual(after);
    }
  });

  it('keeps the panel feet inside the parapets sampled every 10 cm, near and far', () => {
    let samples = 0;
    for (const [,key,j,parts] of sites) {
      const { i, j: row, tiles } = withStations(read(key));
      for (const far of [undefined,{ fine: 14, coarse: 30, flat: true }]) {
        const decks = storeys(tiles[j]!,[512*i + j%4*128,512*row + (j>>2)*128],0,far);
        for (const [id,deck] of parts) {
          const m = decks.find(d => d.floor.id === deck)!.m;
          const edges = rims(m,k => k === KIND.road,k => k !== KIND.road);
          const { x,z,y } = line(tiles[j]!.parts[id].pts);
          let low = Infinity, high = -Infinity;
          for (let j = 1; j < x.length; j++) {
            const n = Math.ceil(Math.hypot(x[j]-x[j-1],z[j]-z[j-1])/.1);
            for (let k = 0; k <= n; k++) {
              const at = (a: number[]) => a[j-1]+k/n*(a[j]-a[j-1]);
              const h = at(y)+SCREEN_FOOT-heightAt(edges,at(x),at(z));
              low = Math.min(low,h);
              high = Math.max(high,h);
              samples++;
            }
          }
          const label = [key,j,id,!!far].join('/');
          expect(low,label).toBeGreaterThan(0);
          expect(high,label).toBeLessThan(SCREEN_FOOT);
        }
      }
    }
    expect(samples).toBeGreaterThan(8000);
  });
});
