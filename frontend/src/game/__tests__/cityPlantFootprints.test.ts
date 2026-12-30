import { describe, expect, it } from 'vitest';
import { MAP_CREDIT } from '../../ui/roam/mapPaint';
import { cityIndex, citySheet, surveyHash } from '../../../tools/city/plant-survey';
import { bankShrubs, parkShrubs } from '../city/bankGreen';
import { buildNear } from '../city/build';
import { KIND, PER, TILE, emptyTile, type Building, type Sheet } from '../city/format';
import { Solids } from '../city/mesh';
import { plantFootprints } from '../city/plantFootprints';
import edges from '../city/plantEdges.json';
import { THING } from '../city/planting';
import { lifeOf } from '../city/towns';
import { weeds } from '../city/weeds';

const rectangle = (x0: number, z0: number, x1: number, z1: number, build = 1) =>
  ({ build, ring: [x0,z0,x1,z0,x1,z1,x0,z1] });
const blank = () => ({
  i: 81, j: -23, y: new Int16Array(), tiles: Array.from({ length: PER * PER }, () => emptyTile()),
} satisfies Sheet);

describe('the buildings under the street planting', () => {
  it('uses centimetres, both arms of a concave outline and the gap between them', () => {
    const ring = [8051,8120,12240,8120,12240,9451,11830,9451,11830,8475,9018,8475,9018,9451,8051,9451];
    for (const p of [ring, ring.slice(6).concat(ring.slice(0,6))]) {
      const occupied = plantFootprints([{ ring:p, build:1 }]);
      expect(occupied(.88,.88)).toBe(false);
      expect(occupied(80.46,83)).toBe(false);
      expect(occupied(80.56,83)).toBe(true);
      expect(occupied(85,91)).toBe(true);
      expect(occupied(100,91)).toBe(false);
      expect(occupied(122,91)).toBe(true);
      expect(occupied(115,84.76)).toBe(false);
      expect(occupied(115,84.74)).toBe(true);
      expect(occupied(TILE,.3)).toBe(true);
    }
  });

  it('skips overhead structures and finds wings even two tiles away', () => {
    const s = blank();
    s.tiles[2].buildings.push(rectangle(-14902,1650,-4420,3090) as Building);
    s.tiles[4].buildings.push(rectangle(3030,-1180,5580,480,3) as Building);
    const occupied = plantFootprints([],s,0);
    expect(occupied(114,21)).toBe(true);
    expect(occupied(105,21)).toBe(false);
    expect(occupied(42,118)).toBe(false);
    expect(plantFootprints([],s,5)(31,1)).toBe(false);
    expect(plantFootprints([],s,0,[rectangle(4020,10506,5190,11874).ring])(42,118)).toBe(true);
  });

  it('keeps the same clumps away from the walls of a sloping yard and a park', () => {
    const house = rectangle(2154,1251,9506,1652);
    const corner = [640,1280] as const;
    for (const park of [false,true]) {
      const at = (_: number,z: number) => park ? 0 : Math.min(600,Math.max(0,z-1200))*.45;
      const grow = (houses: (typeof house)[]) => {
        const out: number[] = [];
        const n = (park ? parkShrubs : bankShrubs)({
          h: { at, p: (i,j) => at(i*200,j*200) }, corner, houses,
          y: (x,z) => at(x*100,z*100)/100,
          kindAt: (_,z) => z<1000 ? KIND.road : park ? KIND.green : KIND.lot,
        },out);
        return Array.from({length:n},(_,i) => out.slice(i*THING,(i+1)*THING));
      };
      const all = grow([]), fewer = grow([house]);
      expect(grow([{ ...house, build:3 }])).toEqual(all);
      expect(fewer.length).toBeGreaterThan(2);
      expect(fewer.length).toBeLessThan(all.length-2);
      const n = park ? 8 : 4, r = park ? .672 : .42;
      const inside = (x: number,z: number) => x>=21.54 && x<95.06 && z>=12.51 && z<16.52;
      expect(fewer).toEqual(all.filter(([,x,,z]) => {
        if (inside(x,z)) return false;
        for (let i=0;i<n;i++) {
          const a = 2*Math.PI*i/n;
          if (inside(x+r*Math.cos(a),z+r*Math.sin(a))) return false;
        }
        return true;
      }));
    }
  });

  it('distinguishes grass 4.5 cm outside a wall from grass inside the same raster cell', () => {
    const grow = (houses: ReturnType<typeof rectangle>[]) => weeds({
      houses, corner:[128,-640], posts:[], stops:[10,11.07,118,11.07,0,9], alive:0,
      kindAt: (_,z) => z<1000 ? KIND.road : KIND.lot, y: () => 3,
    },new Solids());
    const all = grow([]);
    expect(all).toBeGreaterThan(10);
    expect(grow([rectangle(800,1107,12100,2000)])).toBe(all);
    expect(grow([rectangle(800,902,12100,1107)])).toBe(0);
  });
});

describe('the extra wings cut from adjacent survey sheets', () => {
  it('requires the current packed city and preserves its credit', () => {
    expect(edges.stamp).toBe(cityIndex.stamp);
    expect(edges.sha256, 'Run bun --smol tools/city/plant-edges.ts --write after repacking').toBe(surveyHash());
    expect(edges.license).toBe('ODbL-1.0');
    expect(edges.credit).toBe(MAP_CREDIT);
    expect(edges.credit).toContain('国土地理院 標高タイルを加工して作成');
    expect(edges.credit).toContain('© OpenStreetMap contributors');
    expect(edges.credit).toContain('国土交通省 PLATEAU');
  });

  it('finds a grass-only crossing even when there are no shrub roots under that wing', () => {
    const sheet = citySheet('5_-1'), houses = sheet.tiles[0]!.buildings;
    const local = plantFootprints(houses,sheet,0,[]), full = plantFootprints(houses,sheet,0);
    const life = cityIndex.towns.map(t => lifeOf(t.name)), covered: string[] = [];
    const tile = (survey?: Parameters<typeof buildNear>[9]) => buildNear(sheet,0,i => life[i] ?? .3,
      { tops:null, key:[0,1,0], depths:false, finer:false },undefined,true,false,false,{ roads:null },survey)!;
    const before = tile((kind,x,z) => {
      if (!local(x,z) && full(x,z)) covered.push(kind);
    });
    expect(covered.length).toBeGreaterThan(0);
    expect(new Set(covered)).toEqual(new Set(['grass']));
    const after = tile();
    expect(after.little.index.length).toBeLessThan(before.little.index.length);
    expect(after.things).toEqual(before.things);
  });

  it('keeps the exact north edge of the department store across the sheet boundary', () => {
    const station = citySheet('-2_1'), store = citySheet('-2_2').tiles[0]!.buildings[5];
    const transferred = store.ring.map((v,n) => v + (n & 1 ? TILE * 100 : 0));
    const list = (edges.tiles as Record<string,number[][]>)['-2_1/12'];
    expect(list).toContainEqual(transferred);
    const blocks = station.tiles[12]!.buildings;
    const local = plantFootprints(blocks,station,12,[]), full = plantFootprints(blocks,station,12);
    expect(local(32,122)).toBe(false);
    expect(full(32,122)).toBe(true);
    expect(full(16,110)).toBe(false);
  });
});
