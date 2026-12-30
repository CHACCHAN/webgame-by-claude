import { expect, it } from 'vitest';
import { citySheet } from '../../../tools/city/plant-survey';
import { KIND, LEVEL, RUN, TREE } from '../city/format';
import { Walls } from '../city/houses';
import { straightened } from '../city/kerbLines';
import { Solids, STUFF, Wires } from '../city/mesh';
import { addNarukoBed, narukoBed } from '../city/narukoBed';
import { Closed } from '../city/people/closed';
import { STREET_TREES, THING } from '../city/planting';
import { addRun, type StreetOut } from '../city/street';

const corner = [-2048, 384] as const;
const tile = citySheet('-4_0').tiles[12]!;
const r = tile.runs[6];
const length = Math.hypot(4.61, 1.74), u = 4.61 / length, v = 1.74 / length;
const point = (s: number, d = 0) => [103.45 + u*s - v*d, 68.94 + v*s + u*d] as const;
const height = (x: number, z: number) => 26.8 + (x-103.45)*.014 + (z-68.94)*.019;
const street = (planted = true): StreetOut => ({
  low: new Solids(), tall: new Solids(), wires: new Wires(), faces: new Walls(),
  boards: { guides: [], plates: [] }, lamps: [], posts: [], planted,
});
const kerbs = straightened(tile.borders).filter(b => (b.left === KIND.road && b.right === KIND.pavement) ||
  (b.right === KIND.road && b.left === KIND.pavement));
function setback(x: number, z: number) {
  let gap = Infinity;
  for (const { pts } of kerbs) for (let i = 0; i + 3 < pts.length; i += 2) {
    const dx = x - pts[i]/100, dz = z - pts[i+1]/100;
    const a = (pts[i+2]-pts[i])/100, b = (pts[i+3]-pts[i+1])/100;
    const t = Math.max(0, Math.min(1,(dx*a+dz*b)/(a*a+b*b || 1)));
    gap = Math.min(gap, Math.hypot(dx-a*t, dz-b*t));
  }
  return gap;
}

it('recognises only the surveyed stretch and keeps the street plan intact', () => {
  expect(tile.runs.filter(q => narukoBed(q,corner))).toEqual([r]);
  expect(narukoBed(r, [-2048,256])).toBe(false);
  for (const q of [{ t: RUN.hedge }, { p: 1 }, { level: LEVEL.deck }, { pts: r.pts.slice(2) }])
    expect(narukoBed({ ...r, ...q },corner)).toBe(false);
  expect(narukoBed({ ...r, pts: r.pts.map((x,i) => i === 5 ? x + 1 : x) },corner)).toBe(false);
});

it('retains the three western bays and replaces eight collision posts in place', () => {
  const old = street(), out = street(), fallback = street(false), things: number[] = [];
  addRun(old,r,height,904);
  addNarukoBed(out,height,904,[]);
  addNarukoBed(fallback,height,904,things);
  expect(things).toEqual([]);
  expect(out.posts).toHaveLength(14*4);
  expect(out.posts).toEqual(fallback.posts);
  expect(Float32Array.from(out.posts.slice(0,24))).toEqual(Float32Array.from(old.posts.slice(0,24)));
  // Closed should fence the centre continuously for walkers giving way to vehicles.
  const data = { stops: new Float32Array(), posts: Float32Array.from(out.posts) };
  const slab = { x: 0, z: 0, data }, closed = new Closed(() => slab, height);
  for (let i = 0; i <= 80; i++) expect(closed.at(...point(.25 + (length - .5)*i/80))).toBe(true);
  for (let i = 6; i < 14; i++) {
    const [x,z,radius,h] = out.posts.slice(4*i,4*i+4);
    expect(setback(x,z)-radius).toBeGreaterThan(.2);
    expect(h).toBe(.52);
  }
});

it('seats eight shrubs in soil and keeps every crown between the kerb and guide strip', () => {
  const out = street(), things: number[] = [];
  addNarukoBed(out,height,904,things);
  expect(things).toHaveLength(8*THING);
  for (const [i,H] of [.55,.65,.61,.59,.56,.64,.66,.62].entries()) {
    const [,x,y,z,,p,scale,girth] = things.slice(i*THING,(i+1)*THING);
    const [px,pz] = out.posts.slice(24+4*i);
    expect([x,z]).toEqual([px,pz]);
    expect(p >> 3).toBe(TREE.shrub);
    expect(y - height(x,z)).toBeCloseTo(.04,5);
    expect(y - height(x,z) + STREET_TREES[TREE.shrub].tall*scale).toBeCloseTo(H,5);
    // The largest radius of a vertex among all levels and forms is 67.8 cm.
    const radius = .68 * scale * girth, gap = setback(x,z);
    expect(gap-radius).toBeGreaterThan(.15);
    expect(gap+radius).toBeLessThan(1.35-.12);
  }
});

it('keeps the edging above the grade and gives the recessed soil an upward face', () => {
  const out = street();
  addNarukoBed(out,height,904,[]);
  const { look, normal, position } = out.low.buffers().attributes;
  let soil = 0, rim = 0;
  for (let i = 0; i < position.array.length/3; i++) {
    const what = look.array[4*i+3];
    if (what !== STUFF.block && what !== STUFF.stone) continue;
    const [x,y,z] = position.array.subarray(3*i,3*i+3);
    const h = y-height(x,z);
    expect(setback(x,z)).toBeGreaterThan(.17);
    expect(setback(x,z)).toBeLessThan(1.24);
    if (what === STUFF.block) {
      expect(normal.array[i*4+1]).toBeGreaterThan(120);
      expect(h).toBeGreaterThan(.02);
      expect(h).toBeLessThan(.06);
      soil++;
    } else {
      expect(h).toBeGreaterThan(.07);
      expect(h).toBeLessThan(.13);
      rim++;
    }
  }
  expect(soil).toBe(32);
  expect(rim).toBeGreaterThan(100);
});
