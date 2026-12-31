// What the town's ground is made of, from photographs (`textures/floors`, `tools/surfaces/floors.json`): used where
// there is room for them, `surfaces.ts` has the plain way. A place is two surfaces and how much of the second there is; each
// kind of ground and each mark only says which, how they lie and what has happened to them. They are read once, after all of
// that, whatever it was: the number of pictures read does not grow with the number of kinds.
// Where the kerb, the houses and the lanes are, the tiles say (`nearness.ts`): tracks of the wheels, the oil between them,
// dirt along the gutter, moss at a wall's foot, one street's asphalt older than the next one's.
import * as THREE from 'three';
import {
  Fn, If, abs, atan, attribute, cameraPosition, clamp, cos, dFdx, dFdy, exp, float, floor, fract, int, mat4, max, min, mix, normalWorldGeometry, positionWorld,
  select, sign, sin, smoothstep, step, texture, time, uint, vec2, vec3, vec4,
} from 'three/tsl';
import { GROUND_BACK } from '../render/beamPattern';
import { renderTable } from '../render/renderTable';
import { HEIGHT_FLOOR, layerTexture } from '../render/surfaceTextures';
import type { SurfaceArray } from '../render/surfaceArray';
import { byNight } from '../render/vegetation';
import { wetness } from '../render/weather';
import { GLYPH, KIND } from './format';
import { roadGlyphs } from './glyphs';
import { SEAM_LEVEL, WAY_LEVEL, YARD_LEVEL } from './mounds';
import { NEAR_WINDOW } from './NearnessMap';
import { REACH } from './nearness';
import { GLYPH_CELLS, LANE_ARROW, LANE_BLUE, LANE_RED, MARK, RESIN } from './paving';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** upright faces (`ground.ts`): a kerb's; a wall's beside a street, over water, beside a railway */
export const KERB_FACE = 16, WALL_FACE = 18, BANK_FACE = 19;
/**
 * how steep a yard may stand, as the height of its normal: from 23° on it is a bank with plants, from 41° one of stone. (Nobody paves
 * what is steeper than some 14° either: laid from photographs it is grass and bare soil from there on; from 12.5° on where the land is a
 * mound, from 18° before a door, `mounds.ts`. What rises more gently is a ramp up to the house: with grass from 5° on it was a heap of
 * earth in the middle of a forecourt.)
 */
export const BANK = { from: 0.92, stone: 0.755, grass: 0.9703, mound: 0.9763, door: 0.951 };

/** 0 … 1 from a cell of a grid (whole numbers, either sign); a `Fn`: its steps need a stack wherever it is used */
const cellHash = Fn(([c, salt]: N[]) => {
  const h: N = uint(c.x.toInt()).mul(uint(0x9e3779b1)).bitXor(uint(c.y.toInt()).add(salt).mul(uint(0x85ebca6b))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(0x2c1b3c6d)));
  h.assign(h.bitXor(h.shiftRight(uint(12))).mul(uint(0x297a2d39)));
  h.assign(h.bitXor(h.shiftRight(uint(15))));
  return float(h.shiftRight(uint(8))).div(16777216);
}) as unknown as (c: N, salt: N) => N;
export const cellRnd = (c: N, salt = 0): N => cellHash(c, uint(salt));

/** the surfaces it is made of, in the order of the array's layers */
export const FLOORS = ['worn', 'closed', 'fresh', 'tired', 'paver', 'pebble', 'granite', 'cast', 'floated', 'soil', 'gravel', 'lawn', 'creeper', 'covers', 'masks'] as const;

/**
 * How blocks are laid: their size (m, along the kerb and across), half their joint (m), the surface, two colours (what the
 * surface's own is multiplied by), how many are of the second, how much one differs from the next. Eight pavements (two and
 * two for each number the plain way knows), eight forecourts.
 */
type Laid = { size: [number, number]; gap: number; of: (typeof FLOORS)[number]; a: [number, number, number]; b: [number, number, number]; share: number; spread: number };
const LAID: Laid[] = [
  { size: [0.3, 0.3], gap: 0.0025, of: 'paver', a: [0.98, 0.98, 0.98], b: [0.82, 0.82, 0.83], share: 0.2, spread: 0.16 },
  { size: [0.3, 0.3], gap: 0.0025, of: 'pebble', a: [0.92, 0.9, 0.88], b: [0.86, 0.7, 0.6], share: 0.33, spread: 0.14 },
  { size: [0.2, 0.1], gap: 0.0022, of: 'paver', a: [1.02, 0.78, 0.7], b: [0.92, 0.91, 0.9], share: 0.42, spread: 0.24 },
  { size: [0.2, 0.1], gap: 0.0022, of: 'paver', a: [0.86, 0.86, 0.87], b: [0.5, 0.51, 0.53], share: 0.3, spread: 0.2 },
  { size: [0.6, 0.3], gap: 0.003, of: 'granite', a: [0.86, 0.85, 0.83], b: [0.7, 0.69, 0.69], share: 0.25, spread: 0.12 },
  { size: [0.45, 0.45], gap: 0.003, of: 'pebble', a: [0.98, 0.97, 0.94], b: [0.8, 0.79, 0.78], share: 0.15, spread: 0.12 },
  { size: [60, 60], gap: 0, of: 'closed', a: [0.84, 0.84, 0.85], b: [0.84, 0.84, 0.85], share: 0, spread: 0 },
  { size: [60, 60], gap: 0, of: 'closed', a: [1.35, 1.12, 0.98], b: [1.35, 1.12, 0.98], share: 0, spread: 0 },
  // forecourts: granite, pale tiles, dark slabs, bricks
  { size: [0.6, 0.3], gap: 0.002, of: 'granite', a: [1.02, 1, 0.97], b: [0.88, 0.87, 0.86], share: 0.2, spread: 0.09 },
  { size: [0.6, 0.6], gap: 0.002, of: 'granite', a: [0.74, 0.73, 0.73], b: [0.66, 0.65, 0.65], share: 0.3, spread: 0.08 },
  { size: [0.4, 0.4], gap: 0.002, of: 'floated', a: [1.3, 1.17, 0.99], b: [1.18, 1.05, 0.88], share: 0.3, spread: 0.1 },
  { size: [0.3, 0.3], gap: 0.0025, of: 'paver', a: [1.18, 1.12, 1], b: [1.05, 0.96, 0.84], share: 0.4, spread: 0.12 },
  { size: [0.6, 0.6], gap: 0.002, of: 'granite', a: [0.42, 0.425, 0.44], b: [0.36, 0.365, 0.38], share: 0.3, spread: 0.1 },
  { size: [0.9, 0.45], gap: 0.002, of: 'floated', a: [0.56, 0.56, 0.57], b: [0.48, 0.48, 0.49], share: 0.3, spread: 0.1 },
  { size: [0.2, 0.1], gap: 0.003, of: 'paver', a: [1.02, 0.6, 0.44], b: [0.74, 0.45, 0.35], share: 0.4, spread: 0.26 },
  { size: [0.1, 0.1], gap: 0.003, of: 'granite', a: [0.72, 0.7, 0.67], b: [0.55, 0.53, 0.52], share: 0.35, spread: 0.3 },
];

// (made once for the page: three.js never lets go of what is shared this way)
const rows = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
const LAYER_ROWS = rows(FLOORS.length), LAID_ROWS = rows(3 * LAID.length);
const table = (of: THREE.Vector4[], name: string): N => renderTable(of, name);
const layers = table(LAYER_ROWS, 'cityFloorLayers'), laid = table(LAID_ROWS, 'cityFloorLaid');

/** what `length` long and `half` × 2 wide lines, `every` metres, cover of a pixel `w` wide whose middle lies `off` from the nearest */
const lines = (off: N, half: number | N, w: N, every: N | number): N => {
  const h: N = float(half as N), one: N = clamp(min(off.add(w.mul(0.5)), h).sub(max(off.sub(w.mul(0.5)), h.negate())), 0, w).div(w);
  return mix(one, clamp(h.mul(2).div(every), 0, 1), smoothstep(0.3, 1, w.div(every)));
};
/** how far x lies from the nearest whole multiple of `every` */
const off = (x: N, every: N | number): N => {
  const f: N = fract((x as N).div(every));
  return min(f, float(1).sub(f)).mul(every);
};
/**
 * How much of a pixel `w` wide lies on a crossing's stripes (`MARK.zebra`: 45 cm of paint, 45 cm of road), `u` metres from its
 * middle; `gap`: 1 with a gap in the middle. All the stripes at once and exactly, however many a pixel holds: drawn one by one they
 * were thinner than a pixel's height from 15 m on, and swam.
 */
export const zebraCover = (u: N, gap: N, w: N): N => {
  const g: N = u.div(0.9).add(gap.mul(0.5)).add(0.5).toVar(), h: N = max(w, 0.004).div(0.9).toVar();
  const upTo = (x: N): N => floor(x).mul(0.5).add(clamp(fract(x).sub(0.25), 0, 0.5));
  return clamp(upTo(g.add(h.mul(0.5))).sub(upTo(g.sub(h.mul(0.5)))).div(h), 0, 1);
};
/** a metre on, a metre off along v, whose pixel is pv wide */
const dashes = (v: N, pv: N): N => clamp(off(v, 2).sub(0.5).div(pv).add(0.5), 0, 1);
/** how much an edge that is worn round over `wide` metres leans, `a` metres from it: spread over the pixel (`w`) where that is wider, or it is a string of beads */
const wornEdge = (a: N, wide: number, w: N): N => {
  const over: N = max(float(wide), w.mul(1.6));
  return smoothstep(over, 0, a).mul(float(wide).div(over));
};

/**
 * [albedo, roughness], [slope x, slope z (upright: along, up), standing water, how far water covers it], [share of light thrown back, painted,
 * stones' tops, metal], [how dark by day, 0, 0, 0]
 */
export function streetFloor(set: SurfaceArray, nearMap: THREE.Texture, planted: boolean): N {
  const macro = layerTexture('macro'), glyphs = roadGlyphs();
  // (its last number: what its stones are set off by, below)
  FLOORS.forEach((name, i) => {
    const l = set.layers[set.at(name)], [r, g, b] = l.mean;
    LAYER_ROWS[i].set(1 / l.metres, l.rough, 1 / (0.2126 * r + 0.7152 * g + 0.0722 * b), i < 4 ? 0.4 : 0);
  });
  LAID.forEach((l, i) => (LAID_ROWS[3 * i].set(...l.size, l.gap, set.at(l.of)), LAID_ROWS[3 * i + 1].set(...l.a, l.share), LAID_ROWS[3 * i + 2].set(...l.b, l.spread)));
  const of = (name: (typeof FLOORS)[number]): N => float(set.at(name));
  const read = (t: THREE.Texture, layer: N, uv: N, gx: N, gy: N): N => (texture(t, uv) as N).depth(int(layer.add(0.5))).grad(gx, gy);

  return Fn(() => {
    const area: N = attribute('area', 'vec4'), at: N = (attribute('at', 'vec2') as N).toVar();
    const kind: N = floor(area.x.mul(255).add(0.5)).toVar(), mark: N = floor(area.y.mul(255).add(0.5)).toVar(), shade: N = (area.z as N).toVar(), dark: N = (area.w as N).toVar();
    const p: N = positionWorld.xz.toVar(), ddx: N = dFdx(p).toVar(), ddy: N = dFdy(p).toVar(), uvx: N = dFdx(at).toVar(), uvy: N = dFdy(at).toVar();
    const px: N = max(ddx.length(), ddy.length()).max(1e-4).toVar(), up: N = (normalWorldGeometry as N).toVar();
    const turned = (v: N, f: N): N => vec2(v.x.mul(f.x).add(v.y.mul(f.y)), v.y.mul(f.x).sub(v.x.mul(f.y)));
    const wide = (size: number, turn = 0): N => {
      const f = vec2(Math.cos(turn) / size, Math.sin(turn) / size);
      return (texture(macro, turned(p, f)) as N).grad(turned(ddx, f), turned(ddy, f));
    };
    const slow: N = wide(61).toVar(), mid: N = wide(13, 0.6).toVar();
    // what is near: metres on the carriageway (+) or off it, to a house, to the middle of a lane; the street's age
    // A deck does not inherit the wheel paths or age of the street below it.
    const deck: N = select(mark.equal(MARK.glyph), step(0.5, shade), step(0.9, shade).mul(step(mark, 0.5)));
    const road: N = kind.equal(KIND.road).toVar(), known: N = step(dark, 0.002).mul(float(1).sub(deck)).mul(smoothstep(330, 250, cameraPosition.xz.sub(p).length())).toVar();
    const M: N = (texture(nearMap, p.div(NEAR_WINDOW)) as N).level(0).toVar();
    const kerb: N = mix(select(road, float(3), float(-3)), M.r.sub(128 / 255).mul(2 * REACH.edge), known).toVar(), wall: N = mix(float(REACH.house), M.g.mul(REACH.house), known).toVar();
    const lane: N = mix(float(2), M.b.mul(REACH.lane), known).toVar(), age: N = mix(float(0.5), M.a, known).toVar();
    // what has happened here: cracks, spots, stains, wear (every value as often as any other); leaves
    // (on an upright face by the face's own metres: by the place they would run down it in streaks)
    const stands: N = step(up.y, 0.5).toVar(), mf = vec2(Math.cos(1.1) / 4, Math.sin(1.1) / 4), mu: N = turned(mix(p, at, stands), mf).add(vec2(slow.r, slow.b).mul(0.35)).toVar();
    const mgx: N = turned(mix(ddx, uvx, stands), mf).toVar(), mgy: N = turned(mix(ddy, uvy, stands), mf).toVar(), sheet: N = of('masks');
    const hap: N = read(set.colour, sheet, mu, mgx, mgy).toVar(), hap2: N = read(set.surface, sheet, mu, mgx, mgy).toVar();
    const wear: N = clamp(hap.a.sub(HEIGHT_FLOOR).div(1 - HEIGHT_FLOOR), 0, 1).toVar();

    // ---- what it is made of: two surfaces, how much of the second; where on them (m) and which way they lie
    const la: N = of('cast').toVar(), lb: N = of('cast').toVar(), lk: N = float(0).toVar(), tintA: N = vec3(1, 1, 1).toVar(), tintB: N = vec3(1, 1, 1).toVar();
    const fa: N = vec2(Math.cos(0.52), Math.sin(0.52)).toVar(), fb: N = vec2(Math.cos(1.9), Math.sin(1.9)).toVar(), shiftA: N = vec2(0, 0).toVar(), shiftB: N = vec2(0, 0).toVar();
    // (1: laid by the piece's own coordinates `at`, not by the place)
    const own: N = float(0).toVar(), ownB: N = float(0).toVar();
    const bump: N = float(1).toVar(), bumpB: N = float(1).toVar(), smooth: N = float(0).toVar(), lean: N = vec2(0, 0).toVar();
    // what has happened to it
    const dirt: N = float(0).toVar(), split: N = float(0).toVar(), stains: N = float(0.3).toVar(), gum: N = float(0).toVar(), specks: N = float(0).toVar(), leaves: N = float(0).toVar(), moss: N = float(0).toVar(), joint: N = float(0).toVar(), shadow: N = float(1).toVar();
    const basin: N = float(0).toVar(), cover: N = float(1).toVar(), back: N = float(GROUND_BACK.asphalt).toVar(), metal: N = float(0).toVar(), rain: N = float(0.55).toVar();
    /** the wheels' tracks and the oil between them */
    const track: N = float(0).toVar();
    // (a joint that was sealed: a band of tar that shines a little)
    const tar: N = float(0).toVar();

    If(road.or(kind.equal(KIND.void)).or(kind.equal(KIND.tarred)), () => {
      const lot: N = select(kind.equal(KIND.tarred), float(1), float(0)).toVar(), job: N = step(abs(mark.sub(MARK.job)), 0.5).toVar();
      // a stretch laid in one go says itself how old it is, and which way the street runs: what the traffic draws on it are
      // long streaks, and clouds only where it goes every way
      age.assign(mix(age, shade, job));
      const g = vec2(1 / 2.7, 1 / 58), run: N = (texture(macro, at.mul(g).add(vec2(age.mul(13), age.mul(7)))) as N).grad(uvx.mul(g), uvy.mul(g)).toVar();
      run.assign(mix(vec4(mid.r, mid.g, slow.b, slow.a), run, job));
      const old: N = clamp(age.mul(0.8).add(slow.g.sub(0.5).mul(mix(float(0.7), float(0.35), job))).add(run.r.sub(0.5).mul(0.35)).add(lot.mul(0.08)).add(0.1), 0, 1).toVar(), young: N = step(age, 0.13).mul(float(1).sub(lot)).toVar();
      la.assign(select(young.greaterThan(0.5), of('fresh'), select(age.lessThan(0.6).and(lot.lessThan(0.5)), of('worn'), of('closed')))), lb.assign(of('tired'));
      lk.assign(smoothstep(0.62, 0.95, old.add(mid.b.sub(0.5).mul(0.5))).mul(0.9));
      tintA.assign(vec3(1, 1, 1).mul(mix(mix(float(0.66), float(1.26), old), float(1.12), young)).mul(slow.r.mul(0.2).add(run.g.mul(0.26)).add(0.77))), tintB.assign(tintA);
      const w: N = lane.sub(0.76).div(0.27), here: N = float(1).sub(lot).mul(run.a.mul(0.7).add(0.5)).toVar();
      // (where streets of one size cross, every wheel has gone another way: a mean of the tracks, no lines)
      const through: N = mix(float(1), select(road, M.g, float(1)), known).toVar();
      track.assign(mix(float(0.24), exp(w.mul(w).negate()), through).mul(here));
      const oil: N = exp(lane.div(0.24).pow(2).negate()).mul(here).mul(through).mul(smoothstep(0.25, 0.75, run.b.mul(0.6).add(mid.g.mul(0.4)))).toVar();
      tintA.mulAssign(track.mul(0.17).sub(oil.mul(0.32)).add(1)), tintB.mulAssign(track.mul(0.17).sub(oil.mul(0.32)).add(1));
      smooth.assign(track.mul(0.02).add(oil.mul(0.08))), bump.assign(float(1.5).sub(track.mul(0.55))), bumpB.assign(bump);
      // (the net of cracks of an old street: where the wheels go, a few metres at a time)
      split.assign(smoothstep(0.7, 1, old.add(mid.a.sub(0.5).mul(0.5)).sub(lot.mul(0.12))).mul(mix(float(1), track.mul(1.1).add(0.16), max(job, float(1).sub(lot).mul(0.7)))));
      // what the wheels do not sweep gathers along the gutter
      const side: N = smoothstep(1.1, 0, kerb).mul(float(1).sub(lot)).toVar();
      dirt.assign(side.mul(0.35).mul(wear.mul(0.7).add(0.5)).add(lot.mul(smoothstep(0.9, 0, wall)).mul(0.5)));
      leaves.assign(side.mul(smoothstep(0.5, 0.75, mid.g)).mul(0.7).add(lot.mul(smoothstep(1.6, 0, wall)).mul(0.6))), moss.assign(lot.mul(smoothstep(0.45, 0, wall)).mul(0.8));
      specks.assign(0.16), stains.assign(lot.mul(smoothstep(0.5, 0.75, mid.r)).mul(0.4).add(0.2));
      // the seam between two lanes' asphalt, along the kerb and three metres from it; it opens and closes
      const seam: N = lines(abs(kerb.sub(2.86).add(wear.sub(0.5).mul(0.02))), 0.006, px.max(0.004), 40).mul(smoothstep(0.42, 0.6, slow.b.mul(0.6).add(mid.g.mul(0.4)))).mul(float(1).sub(lot));
      joint.assign(seam.mul(0.75).mul(known));
      // where an old stretch has cracked across, and where somebody has poured tar into the crack
      const every = 10.7, nth: N = floor(at.y.div(every).add(age.mul(5))).toVar(), sort: N = cellRnd(vec2(nth, floor(age.mul(255)).add(step(0, at.x).mul(300))), 51).toVar();
      const bends: N = (texture(macro, vec2(at.x.div(21).add(sort.mul(7)), sort.mul(3))) as N).level(3).toVar();
      const crossed: N = abs(fract(at.y.div(every).add(age.mul(5))).sub(sort.mul(0.5).add(0.25)).mul(every).add(bends.b.sub(0.5).mul(1.5)).add(wear.sub(0.5).mul(0.035))).toVar();
      const poured: N = step(0.55, fract(sort.mul(37))).toVar(), there: N = job.mul(step(sort, age.mul(1.15).sub(0.36))).mul(smoothstep(0.24, 0.34, run.b.add(poured.mul(0.3)))).toVar();
      const over: N = lines(crossed, mix(float(0.003), wear.mul(0.012).add(0.022), poured), px, 40).mul(there).toVar();
      joint.assign(max(joint, over.mul(mix(float(0.75), float(0.92), poured)))), tar.assign(over.mul(poured));
      basin.assign(slow.g.mul(0.5).add(mid.r.mul(0.38)).add(track.mul(0.14)).add(side.mul(0.05)).add(smoothstep(0.5, 0.2, kerb.add(mid.b.sub(0.5).mul(0.5))).mul(float(1).sub(lot)).mul(0.3)));
      rain.assign(0.31);
    }).ElseIf(kind.equal(KIND.pavement).or(kind.equal(KIND.island)).or(kind.equal(KIND.tiled)), () => {
      const court: N = kind.equal(KIND.tiled).toVar(), n: N = int(floor(at.y.mul(8)).add(select(court, float(8), float(0))).add(0.5)).mul(3).toVar();
      const how: N = laid.element(n).toVar(), one: N = laid.element(n.add(1)).toVar(), two: N = laid.element(n.add(2)).toVar();
      fa.assign(vec2(cos(at.x), sin(at.x))), la.assign(how.w), lb.assign(how.w);
      const q: N = turned(p, fa).toVar(), qx: N = turned(ddx, fa).toVar(), qy: N = turned(ddy, fa).toVar(), foot: N = max(abs(qx).add(abs(qy)), vec2(1e-3, 1e-3)).toVar();
      const row: N = floor(q.y.div(how.y)), x: N = q.x.add(row.mul(0.5).mul(how.x)).toVar(), cell: N = vec2(floor(x.div(how.x)), row).toVar();
      const blocks: N = step(how.x, 30).toVar(), clear: N = smoothstep(0.7, 0.25, max(foot.x.div(how.x), foot.y.div(how.y))).toVar();
      const dice: N = cellRnd(cell, 5).toVar(), tone: N = cellRnd(cell, 6).toVar(), fate: N = cellRnd(cell, 7).toVar();
      const second: N = mix(one.w, step(dice, one.w), clear).toVar();
      const each: N = mix(float(1), tone.sub(0.5).mul(two.w).mul(2).add(1), clear);
      tintA.assign(mix(one.xyz, two.xyz, second).mul(each).mul(slow.r.mul(0.2).add(0.9)));
      // (every block is cut from another place of the picture)
      shiftA.assign(floor(vec2(dice, tone).mul(16)).mul(0.37).mul(blocks));
      const jx: N = lines(off(x, how.x), 0.0025, foot.x, how.x), jy: N = lines(off(q.y, how.y), 0.0025, foot.y, how.y);
      // (a few have sunk, or were taken out and put back: they lean, their joints are wide)
      const loose: N = step(0.965, fate).mul(clear).mul(blocks).toVar();
      joint.assign(max(jx, jy).mul(blocks).mul(loose.mul(0.5).add(0.62)));
      const tip: N = vec2(cellRnd(cell, 8).sub(0.5), cellRnd(cell, 9).sub(0.5)).mul(mix(float(0.018), float(0.07), loose)).mul(blocks).mul(clear).toVar();
      // (their edges are worn round: the last millimetres fall towards the joint)
      const fx: N = fract(x.div(how.x)), fy: N = fract(q.y.div(how.y)), round = (f: N, size: N, foot: N): N => sign(f.sub(0.5)).mul(smoothstep(0.009, 0.002, min(f, float(1).sub(f)).mul(size))).mul(smoothstep(0.012, 0.004, foot));
      tip.addAssign(vec2(round(fx, how.x, foot.x), round(fy, how.y, foot.y)).mul(0.55).mul(blocks));
      lean.assign(vec2(tip.x.mul(fa.x).sub(tip.y.mul(fa.y)), tip.x.mul(fa.y).add(tip.y.mul(fa.x))));
      split.assign(blocks.mul(step(fate, 0.03)).mul(clear).mul(0.9).add(float(1).sub(blocks).mul(smoothstep(0.55, 0.85, slow.b.mul(0.5).add(mid.a.mul(0.5))))));
      // along the kerb a row of plain blocks laid the other way; dirt at the houses' feet
      const edge: N = kerb.negate().sub(0.18).toVar(), course: N = smoothstep(0, 0.02, edge).mul(smoothstep(0.125, 0.105, edge)).mul(float(1).sub(select(court, float(1), float(0)))).mul(known).mul(smoothstep(0.2, 0.05, px)).toVar();
      lb.assign(of('cast')), lk.assign(course), tintB.assign(vec3(0.78, 0.78, 0.77).mul(slow.r.mul(0.2).add(0.9)));
      joint.assign(max(joint.mul(float(1).sub(course)), lines(abs(edge.sub(0.115)), 0.004, px, 10).mul(known).mul(0.7).mul(select(court, float(0), float(1)))));
      const foul: N = smoothstep(0.55, 0, wall).toVar();
      dirt.assign(foul.mul(wear.mul(0.5).add(0.25)).add(smoothstep(0.5, 0.8, mid.b.mul(0.6).add(slow.a.mul(0.4))).mul(0.16)));
      moss.assign(foul.mul(smoothstep(0.5, 0.75, mid.g)).mul(0.34)), stains.assign(select(court, float(0.22), float(0.42))), gum.assign(select(court, float(0.35), float(0.8)).mul(smoothstep(0.3, 0.7, slow.a.mul(0.5).add(mid.r.mul(0.5))))), specks.assign(0.5);
      leaves.assign(smoothstep(0.7, 0.1, min(wall, abs(edge))).mul(smoothstep(0.45, 0.7, mid.g.mul(0.6).add(slow.g.mul(0.4)))));
      bump.assign(0.8), basin.assign(slow.g.mul(0.45).add(mid.r.mul(0.35)).add(loose.mul(0.1))), back.assign(0.5), rain.assign(0.43);
    }).ElseIf(kind.equal(KIND.green).or(kind.equal(KIND.wood)), () => {
      // (where a wood ends and a lawn begins the one passes into the other in patches: half and half on the survey's line, and none a few metres off)
      const seam: N = shade.div(SEAM_LEVEL).clamp(0, 1).mul(step(shade, 0.8)).toVar(), mine: N = select(kind.equal(KIND.wood), float(1), float(0)).toVar();
      const other: N = smoothstep(0.045, -0.045, mid.a.mul(0.6).add(wear.mul(0.4)).sub(seam.mul(0.5))).mul(smoothstep(0, 0.1, seam)).toVar();
      const wood: N = mix(mine, float(1).sub(mine), other).toVar(), some: N = mid.r.mul(0.55).add(slow.b.mul(0.3)).add(wear.mul(0.15)).toVar();
      // (a lawn is mown and green, trodden through in a few places; under trees lie soil, creepers and last year's leaves)
      la.assign(select(slow.g.add(wood.mul(0.25)).greaterThan(0.55).and(wood.greaterThan(0.5)), of('creeper'), of('lawn'))), lb.assign(of('soil'));
      lk.assign(mix(smoothstep(0.64, 0.8, some).mul(0.75), smoothstep(0.42, 0.7, some.add(0.12)), wood));
      const fresh: N = mix(vec3(1.12, 1.5, 0.76), vec3(0.8, 1.2, 0.62), smoothstep(0.3, 0.7, mid.g.mul(0.55).add(slow.a.mul(0.45))));
      tintA.assign(byNight(mix(fresh.mul(wear.mul(0.16).add(0.92)), vec3(1, 1, 1).mul(mid.g.mul(0.5).add(0.75)), wood))), tintB.assign(vec3(0.72, 0.7, 0.68));
      bump.assign(mix(float(1.1), float(1.6), wood)), bumpB.assign(1.2), stains.assign(0), leaves.assign(mix(smoothstep(0.7, 0.9, slow.a).mul(0.32), smoothstep(0.35, 0.65, slow.a).mul(0.8).add(0.2), wood));
      lean.assign(mid.rb.sub(0.5).mul(0.16)), cover.assign(0), back.assign(GROUND_BACK.verge), rain.assign(0.6);
    }).ElseIf(kind.equal(KIND.gravel).or(kind.equal(KIND.ballast)).or(kind.equal(KIND.dirt)).or(kind.equal(KIND.site)).or(kind.equal(KIND.earth)), () => {
      const bed: N = select(kind.equal(KIND.ballast), float(1), float(0)), yard: N = select(kind.equal(KIND.earth), float(1), float(0));
      la.assign(of('gravel')), lb.assign(select(kind.equal(KIND.earth).and(slow.r.greaterThan(0.5)), of('creeper'), of('soil')));
      lk.assign(select(kind.equal(KIND.ballast).or(kind.equal(KIND.gravel)), float(0.1), smoothstep(0.3, 0.62, mid.a.mul(0.7).add(wear.mul(0.3))).mul(0.95)));
      tintA.assign(mix(vec3(0.8, 0.79, 0.77), vec3(0.72, 0.55, 0.44), bed).mul(slow.g.mul(0.3).add(0.85))), tintB.assign(vec3(1, 1, 1));
      bump.assign(1.05), bumpB.assign(0.9), stains.assign(0.2), moss.assign(yard.mul(smoothstep(0.55, 0.75, mid.r.mul(0.6).add(slow.b.mul(0.4)))).mul(0.7)), leaves.assign(yard.mul(smoothstep(0.4, 0.7, mid.g)));
      cover.assign(0.35), rain.assign(0.6);
    }).ElseIf(kind.equal(KIND.water), () => {
      tintA.assign(vec3(0, 0, 0)), bump.assign(0), stains.assign(0), smooth.assign(1), rain.assign(1);
      // (a moat's skin: long low waves and the wind's small ones over them, each drifting its own way; one sees them as far as a pixel can hold them)
      // (the small ones are two that never fall in step: one alone repeats every hand's breadth and prints a grid)
      const waves = (size: number, turn: number, by: number): N => {
        const f = vec2(Math.cos(turn) / size, Math.sin(turn) / size), q: N = turned(p, f);
        return (texture(macro, vec2(q.x.mul(2.2).add((time as N).mul(by)), q.y)) as N).grad(turned(ddx, f).mul(vec2(2.2, 1)), turned(ddy, f).mul(vec2(2.2, 1))).rg.sub(0.5);
      };
      lean.assign(waves(9, 0.4, 0.05).mul(0.07).add(waves(2.6, 1.5, -0.11).mul(0.1)).add(waves(0.9, 2.3, 0.21).mul(0.1)).add(waves(0.53, 0.7, 0.23).mul(0.09)).add(waves(0.37, 1.35, -0.31).mul(0.08)).mul(smoothstep(0.2, 0.75, slow.a).mul(0.7).add(0.45))), cover.assign(0), back.assign(0);
    }).ElseIf(kind.equal(KERB_FACE), () => {
      // ---- a step's face: `at` = metres along the kerb, and down from its edge
      own.assign(1), la.assign(select(age.lessThan(0.4), of('granite'), of('cast')));
      const stone: N = floor(at.x.div(0.6)).toVar(), foot: N = max(abs(uvx.x).add(abs(uvy.x)), 1e-3);
      tintA.assign(vec3(0.88, 0.88, 0.87).mul(cellRnd(vec2(stone, 3), 21).mul(0.3).add(0.8)).mul(slow.r.mul(0.2).add(0.9)));
      // (black where tyres have rubbed along it)
      const rub = vec2(1 / 7.3, 1 / 1.1), black: N = (texture(macro, at.mul(rub)) as N).grad(uvx.mul(rub), uvy.mul(rub)).toVar();
      tintA.mulAssign(float(1).sub(smoothstep(0.52, 0.72, black.g).mul(smoothstep(0.42, 0.62, black.b.mul(0.3).add(mid.a.mul(0.7)))).mul(smoothstep(0, 0.03, at.y)).mul(0.6)));
      joint.assign(lines(off(at.x, 0.6), 0.004, foot, 0.6).mul(0.8));
      // (worn smooth where it is round: rough there, a yard's low kerb looks torn)
      lean.assign(vec2(0, wornEdge(at.y, 0.03, max(abs(uvx.y).add(abs(uvy.y)), 1e-4)).mul(1.1))), bump.assign(smoothstep(0.02, 0.08, at.y).mul(0.75).add(0.2));
      dirt.assign(smoothstep(0.05, 0.16, at.y).mul(wear.mul(0.5).add(0.3)).add(smoothstep(0.55, 0.8, mid.g.mul(0.5).add(slow.a.mul(0.5))).mul(0.3))), stains.assign(0.4), back.assign(0.5);
    }).ElseIf(kind.greaterThan(WALL_FACE - 0.5), () => {
      // ---- retaining walls, river walls: `at` = metres along and over the foot
      own.assign(1);
      const u: N = at.x.toVar(), v: N = at.y.toVar(), w: N = px.mul(0.7).toVar(), near: N = smoothstep(0.07, 0.02, px).toVar();
      const big: N = vec2(1 / 7, 1 / 11), over: N = (texture(macro, at.mul(big)) as N).grad(uvx.mul(big), uvy.mul(big)).toVar();
      // (one wall is one kind of wall: by the place, some 60 m)
      const pick: N = cellRnd(floor(p.add(vec2(p.y, p.x).mul(0.2)).div(60)), 11).toVar(), bank: N = step(abs(kind.sub(BANK_FACE)), 0.5).toVar();
      // blocks laid on their corners (間知石), or cast concrete with the marks of its forms, a joint every 9 m
      const s: N = vec2(u.add(v), v.sub(u)).div(0.44).toVar(), stone: N = floor(s).toVar(), e: N = min(min(fract(s.x), float(1).sub(fract(s.x))), min(fract(s.y), float(1).sub(fract(s.y)))).mul(0.31).toVar();
      const seam: N = smoothstep(float(0.014).add(w), 0.008, e).mul(near), tone: N = cellRnd(stone, 3);
      const blocks: N = vec3(1.05, 1.03, 0.98).mul(tone.mul(0.4).add(0.78)).mul(smoothstep(0, 0.09, e).mul(0.3).add(0.7)).mul(float(1).sub(seam.mul(0.55)));
      const form: N = min(off(u, 1.8), off(v, 0.9)), tie: N = vec2(fract(u.div(0.6)).sub(0.5).mul(0.6), fract(v.div(0.45)).sub(0.5).mul(0.45)).length(), gap: N = off(u, 9);
      const cast: N = vec3(1.3, 1.29, 1.27).mul(float(1).sub(smoothstep(float(0.006).add(w), 0.003, form).mul(near).mul(0.3))).mul(float(1).sub(smoothstep(0.02, 0.013, tie).mul(smoothstep(0.03, 0.01, px)).mul(0.5))).mul(float(1).sub(smoothstep(float(0.012).add(w), 0.008, gap).mul(near).mul(0.6)));
      tintA.assign(mix(cast, blocks, step(pick, 0.45).mul(float(1).sub(bank))));
      // weep holes with what has run out of them, rain's streaks from above, damp at the foot
      const hole: N = vec2(fract(u.div(2)).sub(0.5).mul(2), fract(v.div(1.5)).sub(0.4).mul(1.5)).toVar(), run: N = smoothstep(0.09, 0.02, abs(hole.x)).mul(smoothstep(0.9, 0, hole.y.negate())).mul(step(hole.y, 0));
      tintA.mulAssign(float(1).sub(run.mul(0.35)).mul(float(1).sub(smoothstep(0.036, 0.028, hole.length()).mul(0.9))));
      const thin: N = vec2(1 / 2.3, 1 / 26), streak: N = (texture(macro, at.mul(thin)) as N).grad(uvx.mul(thin), uvy.mul(thin)).g;
      tintA.mulAssign(float(1).sub(smoothstep(0.45, 0.8, streak).mul(0.45)).mul(over.r.mul(0.35).add(0.8)));
      tintA.assign(mix(tintA, tintA.mul(vec3(0.62, 0.72, 0.5)), smoothstep(1.4, 0.1, v).mul(mix(float(0.45), float(0.9), bank))));
      stains.assign(0.3), cover.assign(0), back.assign(0.5);
    }).Else(() => {
      // ---- concrete round a building: floated by hand, cut into bays of some three metres, stained by tyres and rain
      fa.assign(vec2(cos(at.x), sin(at.x)));
      const q: N = turned(p, fa).toVar(), foot: N = max(abs(turned(ddx, fa)).add(abs(turned(ddy, fa))), vec2(1e-3, 1e-3)).toVar(), cell: N = floor(q.div(vec2(3.1, 2.7))).toVar(), bay: N = cellRnd(cell, 3).toVar();
      la.assign(of('floated')), lb.assign(of('cast')), lk.assign(smoothstep(0.38, 0.62, mid.b.mul(0.5).add(slow.a.mul(0.3)).add(bay.mul(0.2)))), fb.assign(fa);
      tintA.assign(vec3(0.72, 0.715, 0.7).mul(bay.mul(0.24).add(0.88)).mul(slow.r.mul(0.3).add(0.84))), tintB.assign(tintA.mul(0.9));
      // (trowelled smooth: under a low sun more relief than this looks like crumpled foil)
      shiftA.assign(vec2(bay.mul(3), bay.mul(7))), shiftB.assign(shiftA), bump.assign(0.5), bumpB.assign(0.6);
      joint.assign(max(lines(off(q.x, 3.1), 0.004, foot.x, 3.1), lines(off(q.y, 2.7), 0.004, foot.y, 2.7)).mul(0.7));
      const foul: N = smoothstep(0.9, 0, wall).toVar();
      split.assign(smoothstep(0.6, 0.85, mid.a.mul(0.5).add(bay.mul(0.5)))), stains.assign(0.55), dirt.assign(foul.mul(wear.mul(0.6).add(0.25)).add(0.05)), moss.assign(foul.mul(smoothstep(0.45, 0.72, mid.g)).mul(0.5));
      leaves.assign(smoothstep(1.2, 0.1, wall).mul(smoothstep(0.45, 0.7, slow.g)).mul(0.7)), gum.assign(0.3);
      basin.assign(slow.g.mul(0.4).add(mid.b.mul(0.35))), back.assign(0.5), rain.assign(0.41);
    });

    // ---- a yard that stands too steep to be one: a bank, for which the survey's outlines have no edge. It is planted,
    // and from some 40° on faced with stone
    const told: N = clamp(shade.sub(YARD_LEVEL).div(YARD_LEVEL), -1, 1).mul(step(shade, 0.9)).toVar(), grass: N = max(told, 0).mul(BANK.mound - BANK.grass).add(min(told, 0).mul(BANK.grass - BANK.door)).add(BANK.grass).toVar();
    If(up.y.lessThan(grass.add(0.01)).and(mark.lessThan(0.5)).and(abs(shade.sub(WAY_LEVEL)).greaterThan(0.02)).and(kind.equal(KIND.lot).or(kind.equal(KIND.tarred)).or(kind.equal(KIND.tiled)).or(kind.greaterThan(KIND.wood + 0.5).and(kind.lessThan(KIND.ballast + 0.5))).or(kind.equal(KIND.site)).or(kind.equal(KIND.earth)).or(kind.equal(KIND.void))), () => {
      const bush: N = wide(2.3, 0.4).toVar(), clump: N = smoothstep(0.26, 0.66, bush.r.mul(0.5).add(wide(7.1, 1.9).g.mul(0.5))).toVar();
      const over: N = grass.sub(up.y).add(bush.g.mul(0.6).add(mid.b.mul(0.4)).sub(0.5).mul(0.014).add(wear.sub(0.5).mul(0.006)).mul(float(1).sub(max(told, 0).mul(0.55)))).toVar();
      const on: N = smoothstep(0, px.mul(0.03).add(0.0008), over).toVar(), under: N = smoothstep(-0.005, 0, over).mul(float(1).sub(on));
      // blocks laid on their corners along the bank: by the nearest of four ways it can run
      const steps: N = floor(atan(up.z, up.x).div(Math.PI / 4).add(0.5)).mul(Math.PI / 4).toVar(), u: N = p.x.mul(sin(steps).negate()).add(p.y.mul(cos(steps))).toVar(), v: N = positionWorld.y.div(0.72).toVar();
      const q: N = vec2(u.add(v), v.sub(u)).div(0.44).toVar(), e: N = min(min(fract(q.x), float(1).sub(fract(q.x))), min(fract(q.y), float(1).sub(fract(q.y)))).mul(0.31).toVar();
      const seam: N = smoothstep(float(0.016).add(px.mul(0.7)), 0.008, e).mul(smoothstep(0.07, 0.02, px));
      const faced: N = step(BANK.grass - BANK.stone, over).toVar(), wild: N = smoothstep(BANK.grass - BANK.from - 0.02, BANK.grass - BANK.from + 0.02, over).toVar();
      shadow.assign(float(1).sub(under.mul(0.45)));
      // (only where the bank is: beside it the yard keeps its own second surface)
      const banked: N = on.greaterThan(0.004);
      lb.assign(select(banked.not(), lb, select(faced.greaterThan(0.5), of('cast'), select(clump.mul(0.7).add(wear.mul(0.3)).add(wild.mul(0.3)).lessThan(0.34), of('soil'), select(wild.greaterThan(0.5), of('creeper'), of('lawn')))))), lk.assign(select(banked, on, lk));
      tintB.assign(select(banked, mix(byNight(vec3(1.05, 1.1, 0.95).mul(clump.mul(0.75).add(0.5)).mul(mix(vec3(0.9, 0.95, 0.8), vec3(1.15, 1, 0.9), slow.g))), vec3(1, 0.98, 0.92).mul(cellRnd(floor(q), 3).mul(0.4).add(0.72)).mul(float(1).sub(seam.mul(0.6))), faced), tintB));
      moss.assign(mix(moss, faced.mul(smoothstep(0.45, 0.7, mid.b)).mul(0.7), on)), bumpB.assign(select(banked, mix(wild.mul(0.8).add(1.6), float(1), faced), bumpB));
      lean.assign(mix(lean, bush.rg.sub(0.5).mul(mix(wild.mul(0.6).add(0.3), float(0.1), faced)), on)), leaves.assign(mix(leaves, float(1).sub(faced).mul(0.7), on));
      for (const v of [joint, split, stains, dirt, gum, basin, cover]) v.mulAssign(float(1).sub(on));
      back.assign(mix(back, mix(float(GROUND_BACK.verge), float(0.5), faced), on));
    });

    // ---- what is laid or painted on it. Its own coordinates run across and along it (m); `across`: which way the first runs
    // (`thin`: how much of the paint the wheels have taken; where it goes first the grain under it decides, further down)
    const paintIt: N = float(0).toVar(), paint: N = vec3(0, 0, 0).toVar(), paintRough: N = float(0.66).toVar(), thin: N = float(0).toVar(), beads: N = float(1).toVar();
    // (one sheet of paper for the covers: where on it, its slope, and how much of the place it is)
    const iron: N = float(0).toVar(), turnOf: N = vec2(1, 0).toVar(), ironAt: N = vec2(0, 0).toVar(), ironBy: N = float(1).toVar();
    If(mark.greaterThan(0.5).and(mark.lessThan(MARK.job - 0.5)), () => {
      const u: N = at.x.toVar(), v: N = at.y.toVar(), pu: N = max(abs(uvx.x).add(abs(uvy.x)), 1e-4).toVar(), pv: N = max(abs(uvx.y).add(abs(uvy.y)), 1e-4).toVar();
      const det: N = ddx.x.mul(ddy.y).sub(ddx.y.mul(ddy.x)).toVar(), sure: N = select(abs(det).lessThan(1e-9), float(1e-9), det);
      const across: N = vec2(uvx.x.mul(ddy.y).sub(uvy.x.mul(ddx.y)), uvy.x.mul(ddx.x).sub(uvx.x.mul(ddy.x))).div(sure).add(vec2(1e-5, 0)).normalize().toVar();
      turnOf.assign(across);
      const worn: N = slow.a.mul(0.34).add(age.mul(0.2)).sub(0.1).add(split.mul(0.08)).toVar();
      const white: N = vec3(0.6, 0.6, 0.585), amber: N = vec3(0.56, 0.31, 0.035);
      /** concrete cast in pieces 60 cm long */
      const piece = (shadeOf: number, salt: number) => {
        const stone: N = floor(v.div(0.6)).toVar();
        own.assign(1), fa.assign(across), lk.assign(0), shiftA.assign(vec2(cellRnd(vec2(stone, salt), 22).mul(5), 0)), bump.assign(0.9), smooth.assign(0), split.assign(0), lean.assign(vec2(0, 0)), track.assign(0);
        tintA.assign(vec3(1, 1, 0.985).mul(shadeOf).mul(cellRnd(vec2(stone, salt), 21).mul(0.34).add(0.83)).mul(slow.r.mul(0.24).add(0.88)));
        joint.assign(lines(off(v, 0.6), 0.004, pv, 0.6).mul(0.85));
        stains.assign(0.4), gum.assign(0.2), moss.assign(0), back.assign(0.5), rain.assign(0.43);
      };
      /** paint laid on it: `c` of the place, `rub`: how much more the wheels take of it */
      const painted = (c: N, colour: N, rub: number) => {
        // (rubber lies on it in streaks along the way of the wheels)
        const streak: N = (texture(macro, vec2(lane.mul(1.3), p.x.add(p.y).mul(0.012))) as N).level(2).r;
        thin.assign(clamp(worn.add(track.mul(rub).mul(slow.a.mul(0.9).add(0.3))), 0.03, 0.8));
        paintIt.assign(c.mul(float(1).sub(hap.r.mul(split).mul(0.8))));
        paint.assign(colour.mul(float(1).sub(slow.b.mul(0.22)).sub(track.mul(streak.mul(0.45).add(0.05))).sub(hap.b.mul(0.2))));
      };
      const rough: N = wear.sub(0.5).mul(0.007).toVar();
      const edged = (half: N): N => clamp(half.sub(abs(u).add(rough)).div(pu).add(0.5), 0, 1);
      const marks = If(mark.equal(MARK.white).or(mark.equal(MARK.yellow)).or(mark.equal(MARK.stripe)), () => {
        painted(edged(shade.mul(0.5)), select(mark.equal(MARK.yellow), amber, white), 0.34);
      }).ElseIf(mark.equal(MARK.zebra), () => {
        painted(zebraCover(u.add(rough), step(0.5, shade), pu), white, 0.34);
      }).ElseIf(mark.equal(MARK.band), () => {
        // a row of kerb blocks laid flat where one paving ends
        const a: N = abs(u).toVar();
        piece(0.74, 11), la.assign(select(age.lessThan(0.45), of('granite'), of('cast')));
        joint.assign(max(joint, lines(abs(a.sub(0.052)), 0.004, pu, 10).mul(0.85)));
        dirt.assign(smoothstep(0.045, 0.06, a).mul(0.35).add(wear.mul(0.12)));
      }).ElseIf(mark.equal(MARK.glyph), () => {
        const id: N = floor(fract(shade.mul(2)).mul(GLYPH_CELLS).add(0.5)), g: N = vec2(fract(id.div(8)).mul(8).add(clamp(u, 0.01, 0.99)), floor(id.div(8)).add(clamp(v, 0.01, 0.99))).div(vec2(8, 4));
        // (speed limits are yellow, the rest is white)
        painted(smoothstep(0.35, 0.65, (texture(glyphs, g) as N).grad(uvx.div(vec2(8, 4)), uvy.div(vec2(8, 4))).r), select(id.greaterThan(GLYPH.limit20 - 0.5).and(id.lessThan(GLYPH.limit60 + 0.5)), amber, white), 0.2);
      }).ElseIf(mark.equal(MARK.colour), () => {
        // anti-skid resin with fine stones in it; a blue arrowhead, its two edges at 1 : 1.6
        const d: N = v.add(abs(u).mul(1.6)).toVar(), pd: N = pv.add(pu.mul(1.6)), arrow: N = step((LANE_ARROW + LANE_RED) / 2, shade).toVar();
        const head: N = clamp(float(0.75).sub(d).div(pd).add(0.5), 0, 1).mul(clamp(d.add(0.15).div(pd).add(0.5), 0, 1)).mul(clamp(float(0.375).sub(abs(u)).div(pu).add(0.5), 0, 1));
        const resin = select(shade.lessThan((LANE_BLUE + LANE_RED) / 2), vec3(...RESIN.blue), vec3(...RESIN.red));
        painted(mix(float(1), head, arrow), mix(resin, vec3(0.035, 0.13, 0.33), arrow), 0.3);
        paintRough.assign(0.82), beads.assign(0.12), thin.assign(thin.mul(mix(float(0.8), float(1), arrow)));
      }).ElseIf(mark.equal(MARK.kerb), () => {
        // the kerb's top: its edge worn round, grey from tyres, dirt in the joint behind it
        const a: N = abs(u).toVar();
        piece(0.96, 3), la.assign(select(age.lessThan(0.4), of('granite'), of('cast')));
        lean.assign(across.mul(select(u.greaterThan(0), float(-1), float(1))).mul(wornEdge(a, 0.035, pu)).mul(0.9));
        joint.assign(max(joint, lines(abs(a.sub(0.176)), 0.004, pu, 10).mul(0.9)));
        dirt.assign(smoothstep(0.13, 0.18, a).mul(0.45).mul(wear).add(smoothstep(0.07, 0.01, a).mul(smoothstep(0.5, 0.72, mid.g.mul(0.5).add(slow.g.mul(0.5)))).mul(0.5)));
        leaves.assign(0.15), basin.assign(0);
        // (yellow: a metre on, a metre off where nobody may park; it goes first from the edge)
        If(shade.greaterThan(0.4), () => {
          painted(max(step(0.6, shade), dashes(v, pv)).mul(clamp(float(0.142).sub(a).add(wear.sub(0.5).mul(0.012)).div(pu).add(0.5), 0, 1)), amber, 0);
          thin.assign(clamp(thin.add(0.14).add(smoothstep(0.045, 0, a).mul(0.3)), 0.03, 0.85)), beads.assign(0.1);
        });
      }).ElseIf(mark.equal(MARK.gutter), () => {
        // the gutter's pieces: they fall towards the kerb, dirt and leaves lie along it, the asphalt laps over their outer edge
        const a: N = abs(u).toVar(), end: N = smoothstep(0.04, 0, a);
        const grateAt: N = fract(v.add(shade.mul(17)).div(20)).mul(20).sub(0.3).toVar(), frame: N = max(abs(grateAt).sub(0.25), abs(a.sub(0.215)).sub(0.165)).toVar(), seen: N = smoothstep(0.03, 0.009, pv).toVar();
        const drain: N = smoothstep(pv, pv.negate(), frame).toVar(), slot: N = smoothstep(0.24, 0.3, off(grateAt, 0.05).div(0.05)).mul(step(abs(a.sub(0.215)), 0.13)).mul(step(abs(grateAt), 0.215)).toVar();
        piece(0.88, 5), la.assign(of('cast'));
        joint.assign(max(joint, end.mul(0.7)));
        lean.assign(across.mul(select(u.greaterThan(0), float(-1), float(1))).mul(0.06));
        // (the last centimetres are asphalt again)
        lb.assign(select(age.lessThan(0.6), of('worn'), of('closed'))), lk.assign(clamp(a.sub(0.428).add(wear.sub(0.5).mul(0.014)).add(mid.r.sub(0.5).mul(0.03)).div(pu.max(0.004)).add(0.5), 0, 1)), tintB.assign(vec3(0.92, 0.92, 0.93));
        joint.assign(max(joint, lines(abs(a.sub(0.428).add(wear.sub(0.5).mul(0.014)).add(mid.r.sub(0.5).mul(0.03))), 0.005, pu, 10).mul(0.6)));
        dirt.assign(smoothstep(0.24, 0.02, a).mul(wear.mul(0.55).add(0.25)).add(smoothstep(0.35, 0.8, slow.g.mul(0.6).add(mid.g.mul(0.4))).mul(0.34)));
        leaves.assign(smoothstep(0.3, 0.08, a).mul(smoothstep(0.35, 0.6, mid.g.mul(0.6).add(slow.a.mul(0.4)))));
        basin.assign(basin.mul(0.35).add(smoothstep(0.02, -0.06, a.sub(mid.b.mul(0.34)).sub(slow.g.mul(0.2)).add(0.02)).mul(0.62)));
        iron.assign(drain.mul(0.999));
        ironBy.assign(mix(mix(float(1.5), float(0.12), slot), float(0.72), float(1).sub(seen)).mul(smoothstep(0.004, 0.012, abs(frame)).mul(0.5).add(0.5)));
        ironAt.assign(vec2(0.03, 0.03));
      }).ElseIf(mark.equal(MARK.guide).or(mark.equal(MARK.warn)), () => {
        // tactile paving: four bars, or five by five knobs, on a block of 30 cm
        const f: N = vec2(fract(u.div(0.3).add(0.5)), fract(v.div(0.3))).toVar(), seen: N = smoothstep(0.03, 0.008, max(pu, pv)).toVar(), cell: N = vec2(floor(u.div(0.3).add(0.5)), floor(v.div(0.3))).toVar();
        const bx: N = abs(fract(f.x.mul(4)).sub(0.5)).mul(-1).add(0.5), bars: N = smoothstep(0.2, 0.32, bx).mul(smoothstep(0.03, 0.06, min(f.y, float(1).sub(f.y))));
        const kx: N = vec2(fract(f.x.mul(5)).sub(0.5), fract(f.y.mul(5)).sub(0.5)), knob: N = smoothstep(0.36, 0.26, kx.length());
        const high: N = mix(float(0.45), select(mark.equal(MARK.warn), knob, bars), seen).toVar(), tone: N = cellRnd(cell, 31).toVar();
        piece(1, 7), la.assign(of('paver')), shiftA.assign(vec2(tone.mul(7), tone.mul(3)));
        const old: N = smoothstep(0.3, 0.75, slow.a.mul(0.6).add(tone.mul(0.4))).toVar();
        tintA.assign(mix(vec3(2.1, 1.5, 0.42), vec3(1.55, 1.3, 0.74), old).mul(tone.mul(0.3).add(0.85)).mul(high.mul(0.32).add(0.76)));
        joint.assign(max(lines(off(u.add(0.15), 0.3), 0.003, pu, 0.3), lines(off(v, 0.3), 0.003, pv, 0.3)).mul(0.8));
        dirt.assign(float(1).sub(high).mul(wear).mul(0.42).add(old.mul(0.1))), stains.assign(0.35), gum.assign(0.5), basin.assign(0), bump.assign(0.6);
      }).ElseIf(mark.equal(MARK.cover), () => {
        // an iron cover in its frame, bedded in a ring of newer asphalt; the small ones are valves. `shade`: which of the pictures
        const big: N = step(0.5, shade).toVar(), R: N = mix(float(0.19), float(0.31), big).toVar(), r: N = vec2(u, v).length().toVar(), pick: N = floor(fract(shade.mul(2)).mul(4)).toVar();
        const ring: N = r.sub(R.mul(1.42)).add(wear.sub(0.5).mul(0.05)).add(mid.r.sub(0.5).mul(0.06)).toVar(), sheetAt: N = vec2(fract(pick.mul(0.5)).mul(2), floor(pick.mul(0.5)));
        lk.assign(smoothstep(0.012, -0.012, ring)), lb.assign(of('fresh')), tintB.assign(vec3(1.25, 1.25, 1.25)), bumpB.assign(0.8);
        joint.assign(max(joint.mul(float(1).sub(lk)), lines(abs(ring), 0.006, px, 10).mul(0.75))), split.mulAssign(float(1).sub(lk)), dirt.mulAssign(float(1).sub(lk));
        iron.assign(clamp(R.sub(r).div(pu).add(0.5), 0, 1));
        // (the picture's cell is 0.66 m for an iron 0.62 m wide)
        ironAt.assign(sheetAt.add(vec2(u, v).div(R).mul(0.31 / 0.66).add(0.5)).mul(0.5));
        basin.assign(mix(basin, float(0), iron)), back.assign(mix(back, float(0.1), iron));
        // (a hydrant's cover has a yellow ring round it, or what is left of one)
        If(big.lessThan(0.5).and(pick.greaterThan(2.5)), () => painted(clamp(float(0.05).sub(abs(r.sub(0.262))).div(pu).add(0.5), 0, 1), amber, 0.2));
      }).ElseIf(mark.equal(MARK.patch), () => {
        // a cut that has been closed: asphalt of another day, dark while it is new; its edge is where the saw and the roller went
        const id: N = floor(shade.mul(255).add(0.5)).toVar(), broad: N = id.sub(floor(id.div(16)).mul(16)).toVar(), tone: N = floor(id.div(16)).div(15).toVar();
        const half: N = select(broad.greaterThan(14.5), float(1.65), broad.mul(0.05).add(0.25)), e: N = abs(u).sub(half.sub(0.05)).add(wear.sub(0.5).mul(0.007)).add(mid.r.sub(0.5).mul(0.05)).toVar();
        lb.assign(select(tone.lessThan(0.45), of('fresh'), select(tone.lessThan(0.75), of('worn'), of('closed')))), lk.assign(clamp(e.negate().div(pu).add(0.5), 0, 1));
        shiftB.assign(vec2(tone.mul(3.7), tone.mul(1.9)));
        const by: N = select(tone.lessThan(0.45), tone.mul(1.3).add(1.05), tone.mul(0.62).add(0.42)).toVar();
        tintB.assign(vec3(1, 1, 1.01).mul(by).mul(slow.r.mul(0.2).add(0.9)).mul(track.mul(0.12).add(1)));
        const sealed: N = step(0.6, fract(tone.mul(7.3)));
        joint.assign(max(joint.mul(float(1).sub(lk)), lines(abs(e), 0.004, pu, 10).mul(0.5).add(lines(abs(e.sub(0.006)), 0.012, pu, 10).mul(sealed).mul(0.5))));
        split.mulAssign(float(1).sub(lk.mul(smoothstep(0.9, 0.4, tone)))), basin.mulAssign(0.85);
      }).ElseIf(mark.equal(MARK.tar), () => {
        const band: N = edged(shade.mul(0.5).add(mid.r.sub(0.5).mul(0.01)));
        joint.assign(max(joint, band.mul(mix(float(0.55), float(0.85), step(0.025, shade))))), tar.assign(max(tar, band.mul(step(0.05, shade))));
      }).ElseIf(mark.equal(MARK.joint), () => {
        // the joint between two decks: two steel combs whose teeth reach into each other, set in bands of concrete
        const seen: N = smoothstep(0.05, 0.015, max(pu, pv)).toVar(), teeth: N = abs(fract(v.div(0.11)).sub(0.5)).mul(4).sub(1).mul(0.055);
        const steel: N = smoothstep(pu, pu.negate(), abs(u).sub(0.15)).toVar(), gap: N = smoothstep(float(0.012).add(pu), 0.006, abs(u.sub(teeth))).mul(seen).add(float(0.22).mul(float(1).sub(seen))).mul(steel).toVar();
        piece(1, 9);
        joint.assign(smoothstep(float(0.012).add(pu), 0.004, min(abs(abs(u).sub(0.15)), abs(abs(u).sub(0.385)))).mul(smoothstep(0.06, 0.02, pu)).mul(0.6));
        iron.assign(steel), ironAt.assign(vec2(0.03, 0.03)), ironBy.assign(float(2.1).mul(float(1).sub(gap.mul(0.9)))), basin.mulAssign(float(1).sub(steel));
      }).ElseIf(mark.equal(MARK.track), () => {
        // sleepers of concrete every 60 cm, brown from the rails that lie on them; in a road only the rails and the
        // grooves beside them for the wheels' flanges
        const half: N = mix(float(0.566), float(0.7185), step(0.2, fract(shade.mul(2)))), bed: N = step(0.45, shade).toVar(), a: N = abs(u).toVar(), side: N = abs(a.sub(half)).toVar();
        const rail: N = smoothstep(pu, pu.negate(), side.sub(0.0325)).toVar(), groove: N = smoothstep(pu, pu.negate(), abs(a.sub(half.sub(0.066))).sub(0.032)).mul(float(1).sub(bed)).toVar();
        const row: N = mix(smoothstep(pv, pv.negate(), off(v.add(0.3), 0.6).sub(0.12)), float(0.4), smoothstep(0.12, 0.35, pv));
        const sleeper: N = row.mul(smoothstep(pu, pu.negate(), a.sub(half.add(0.45)))).mul(bed).toVar(), foot: N = smoothstep(0.34, 0.06, side).toVar();
        lb.assign(of('cast')), lk.assign(max(lk.mul(float(1).sub(sleeper)), sleeper));
        tintA.assign(mix(tintA, tintA.mul(vec3(0.72, 0.52, 0.4)), foot.mul(bed).mul(0.6))), tintB.assign(mix(tintB, mix(vec3(1.15, 1.14, 1.1), vec3(0.7, 0.47, 0.34), foot.mul(0.75)), step(0.5, sleeper)));
        shadow.assign(float(1).sub(groove.mul(0.9))), paintIt.assign(0), smooth.assign(0);
        iron.assign(rail), ironAt.assign(vec2(0.03, 0.03)), ironBy.assign(3), basin.mulAssign(float(1).sub(max(rail, bed.mul(0.6))));
      });
      if (planted) marks.ElseIf(mark.equal(MARK.pit), () => {
        // a planting strip or a tree's pit: trodden soil, moss where nobody steps; or an iron grate over it: bars with
        // bridges between them, a frame, a round opening for the stem
        const edge: N = min(float(0.5).sub(abs(u)), float(0.65).sub(abs(v))), r: N = vec2(u, v).length().sub(0.27);
        const line = (x: N, every: number, half: number, px: N): N => smoothstep(float(half).add(px), float(half).sub(px), abs(fract(x.div(every)).sub(0.5)).mul(every));
        const solid: N = mix(float(0.7), max(max(line(u, 0.045, 0.014, pu.mul(0.6)), line(v, 0.216, 0.012, pv.mul(0.6))), max(step(edge, 0.04), step(r, 0.04))), smoothstep(0.03, 0.01, max(pu, pv)));
        const grate: N = step(0.5, shade).mul(smoothstep(pu.negate(), pu, r)).toVar();
        la.assign(of('soil')), lb.assign(of('creeper')), own.assign(0), lk.assign(smoothstep(0.5, 0.72, mid.g.mul(0.5).add(slow.a.mul(0.35)).add(wear.mul(0.15))).mul(float(1).sub(step(0.5, shade)))), tintA.assign(vec3(0.75, 0.72, 0.7)), tintB.assign(byNight(vec3(1, 1, 1)));
        bump.assign(float(1.4).mul(float(1).sub(grate))), joint.assign(0), split.assign(0), stains.assign(0), gum.assign(0), dirt.assign(0), lean.assign(mid.rb.sub(0.5).mul(0.2)), leaves.assign(float(0.9).mul(float(1).sub(grate))), moss.assign(0), shadow.assign(float(1).sub(grate.mul(0.75)));
        iron.assign(grate.mul(solid)), ironAt.assign(vec2(0.03, 0.03)), ironBy.assign(0.8);
        basin.mulAssign(0.4), cover.assign(0.35), back.assign(GROUND_BACK.verge);
      });
    });

    // (the same yellow on the kerb's face, down to where the gutter's dirt and the tyres have taken it)
    If(kind.equal(KERB_FACE).and(abs(shade.sub(0.6)).lessThan(0.2)), () => {
      paintIt.assign(max(step(0.6, shade), dashes(at.x, max(abs(uvx.x).add(abs(uvy.x)), 1e-4)))), paint.assign(vec3(0.56, 0.31, 0.035).mul(float(1).sub(slow.b.mul(0.22))));
      thin.assign(clamp(slow.a.mul(0.34).add(age.mul(0.2)).add(0.05).add(smoothstep(0.05, 0.15, at.y).mul(0.5)), 0.03, 0.9)), beads.assign(0.1);
    });

    // ---- the pictures
    const place = (f: N, by: N, shift: N): [N, N, N] => [mix(turned(p, f), at, by).add(shift).toVar(), mix(turned(ddx, f), uvx, by).toVar(), mix(turned(ddy, f), uvy, by).toVar()];
    const [qa, qax, qay] = place(fa, own, shiftA), rowA: N = (layers.element(int(la.add(0.5))) as N).toVar(), sa: N = rowA.x;
    const A: N = read(set.colour, la, qa.mul(sa), qax.mul(sa), qay.mul(sa)).toVar(), As: N = read(set.surface, la, qa.mul(sa), qax.mul(sa), qay.mul(sa)).toVar();
    // (which way the picture's own directions lie on the ground: by the frame, or by how `at` runs)
    const world = (n: N, f: N): N => vec2(n.x.mul(f.x).sub(n.y.mul(f.y)), n.x.mul(f.y).add(n.y.mul(f.x)));
    const upright: N = stands, nA: N = As.xy.mul(2).sub(1).toVar();
    // (asphalt was photographed under a flat light: by day and under a lamp its bare stones stand paler and the binder between them darker
    // than that, and a stone's worn face is smooth: it glints)
    // (dry, that is: in the rain binder and stones are one dark ground under the water, and what glints is the water)
    const vivid = (c: N, row: N): N => clamp((c.dot(vec3(0.2126, 0.7152, 0.0722)) as N).mul(row.z), 0.12, 3).pow(row.w.mul((wetness as N).mul(-1.15).add(1)));
    const col: N = A.rgb.mul(vivid(A.rgb, rowA)).mul(tintA).toVar(), rough: N = As.z.sub(smooth).toVar(), pores: N = As.w.toVar(), high: N = A.a.toVar();
    const slope: N = mix(world(nA, fa), nA, upright).mul(bump).toVar();
    If(lk.greaterThan(0.004), () => {
      const [qb, qbx, qby] = place(fb, ownB, shiftB), rowB: N = (layers.element(int(lb.add(0.5))) as N).toVar(), sb: N = rowB.x;
      const B: N = read(set.colour, lb, qb.mul(sb), qbx.mul(sb), qby.mul(sb)).toVar(), Bs: N = read(set.surface, lb, qb.mul(sb), qbx.mul(sb), qby.mul(sb)).toVar();
      // (where the two meet, what stands higher shows first)
      const k: N = clamp(lk.add(B.a.sub(high).mul(lk).mul(float(1).sub(lk)).mul(3)), 0, 1).toVar();
      col.assign(mix(col, B.rgb.mul(vivid(B.rgb, rowB)).mul(tintB), k)), rough.assign(mix(rough, Bs.z.sub(smooth), k)), pores.assign(mix(pores, Bs.w, k)), high.assign(mix(high, B.a, k));
      slope.assign(mix(slope, world(Bs.xy.mul(2).sub(1), fb).mul(bumpB), k));
    });

    // ---- what has happened to it
    const close: N = smoothstep(0.028, 0.007, px).toVar(), tall: N = clamp(high.sub(HEIGHT_FLOOR).div(1 - HEIGHT_FLOOR), 0, 1).toVar();
    col.mulAssign(mix(float(1), pores, 0.55)), col.mulAssign(shadow);
    rough.subAssign(smoothstep(0.72, 0.95, tall).mul(select(road, float(0.26), float(0))));
    // (wheels polish the stones' tops, not the binder between them: a track glints stone by stone, and shines evenly only from where the stones run together)
    rough.subAssign(track.mul(mix(smoothstep(0.42, 0.85, tall), float(0.35), smoothstep(0.004, 0.02, px))).mul(0.2));
    const crack: N = hap.r.mul(split).mul(mix(float(1), float(0.45), smoothstep(0.03, 0.16, px))).toVar();
    col.mulAssign(float(1).sub(crack.mul(0.7))), slope.addAssign(world(hap2.xy.mul(2).sub(1), vec2(Math.cos(1.1), Math.sin(1.1))).mul(max(split, gum).mul(close).mul(0.4)).mul(float(1).sub(upright)));
    col.mulAssign(float(1).sub(hap.b.mul(stains).mul(0.55))), rough.subAssign(hap.b.mul(stains).mul(0.1));
    const spot: N = clamp(hap.g.sub(0.5).mul(2), -1, 1).toVar();
    col.assign(mix(col, vec3(0.05, 0.048, 0.046), clamp(spot.negate(), 0, 1).mul(gum).mul(0.7))), col.assign(mix(col, vec3(0.31, 0.3, 0.28), clamp(spot, 0, 1).mul(specks).mul(0.6)));
    const film: N = clamp(dirt.mul(1.35).sub(tall.mul(0.3)), 0, 1).toVar();
    col.assign(mix(col, vec3(0.066, 0.057, 0.046).mul(tall.mul(0.5).add(0.75)), film)), rough.assign(mix(rough, 0.95, film));
    const green: N = smoothstep(0.15, 0.6, moss.mul(1.2).sub(tall.mul(0.45)).add(wear.sub(0.5).mul(0.5))).mul(step(0.01, moss)).toVar();
    col.assign(mix(col, vec3(0.05, 0.057, 0.022).mul(wear.mul(0.7).add(0.65)), green.mul(0.85))), rough.assign(mix(rough, 0.97, green));
    col.assign(mix(col, vec3(0.02, 0.0185, 0.017), joint)), rough.assign(mix(rough, mix(float(0.92), float(0.5), tar), joint));
    // (paint wears off the tops of the stones first, and where the road is worn; from afar one sees how much of it is left)
    const under: N = tall.mul(0.74).add(wear.mul(0.17)).add(hap2.b.mul(0.09)).sub(0.5).mul(1.5).add(0.5), soft: N = mix(float(0.2), float(0.45), smoothstep(0.004, 0.02, px));
    paintIt.mulAssign(smoothstep(soft.negate(), soft, float(1).sub(thin).sub(under))), col.assign(mix(col, paint.mul(mix(float(1), pores, 0.4)), paintIt)), slope.mulAssign(float(1).sub(paintIt.mul(0.45))), rough.assign(mix(rough, paintRough, paintIt));
    // iron: the covers' own pictures (a plain place of them for bars and rails)
    If(iron.greaterThan(0.002), () => {
      const gx: N = vec2(0, 0).toVar(), gy: N = vec2(0, 0).toVar(), R: N = mix(float(0.19), float(0.31), step(0.5, shade)), is: N = mark.equal(MARK.cover);
      gx.assign(select(is, uvx.div(R).mul(0.155 / 0.66), vec2(0, 0))), gy.assign(select(is, uvy.div(R).mul(0.155 / 0.66), vec2(0, 0)));
      const c: N = read(set.colour, of('covers'), ironAt, gx, gy).toVar(), s: N = read(set.surface, of('covers'), ironAt, gx, gy).toVar();
      const metalCol: N = select(is, mix(vec3(0.07, 0.066, 0.061), c.rgb, 0.6).mul(1.2), vec3(0.085, 0.08, 0.074).mul(ironBy).mul(wear.mul(0.4).add(0.8)));
      col.assign(mix(col, metalCol.mul(mix(float(1), s.w, 0.45)), iron)), rough.assign(mix(rough, select(is, s.z, float(0.5)), iron)), metal.assign(iron.mul(0.7));
      slope.assign(mix(slope, select(is, world(s.xy.mul(2).sub(1).mul(1.2), turnOf), vec2(0, 0)), iron)), basin.mulAssign(float(1).sub(iron)), tall.assign(mix(tall, float(1), iron));
    });
    // leaves lie on top of all of it
    const leaf: N = smoothstep(0.18, 0.4, hap2.w).mul(clamp(leaves, 0, 1)).mul(step(wear.sub(0.5).mul(0.2).add(0.35), clamp(leaves, 0, 1).add(0.2))).toVar();
    col.assign(mix(col, mix(vec3(0.15, 0.085, 0.03), vec3(0.3, 0.2, 0.035), cellRnd(floor(p.mul(5)), 41)).mul(hap2.w.mul(0.7).add(0.5)), leaf)), rough.assign(mix(rough, 0.75, leaf)), metal.mulAssign(float(1).sub(leaf));
    const water: N = step(abs(kind.sub(KIND.water)), 0.5);
    col.addAssign(vec3(0.012, 0.02, 0.016).mul(water)), rough.assign(mix(rough, 0.05, water)), slope.addAssign(lean);

    // ---- rain. (a tunnel's road says how little of the daylight gets to it: `build.ts` `joined`; the rain does not get far either; under
    // the eaves a strip along the houses stays dry)
    const dry: N = max(smoothstep(0, 0.6, dark), smoothstep(0.75, 0.3, wall.add(mid.r.sub(0.5).mul(0.5)).add(wear.sub(0.5).mul(0.2))).mul(select(road, float(0), float(0.92)))).toVar();
    const wet: N = (wetness as N).mul(float(1).sub(dry)).toVar(), puddle: N = smoothstep(0.56, 0.66, basin.add(float(0.5).sub(tall).mul(0.05))).mul(wet).mul(cover).toVar();
    cover.mulAssign(float(1).sub(dry));
    col.mulAssign(mix(float(1), mix(rain, float(0.68), paintIt), wet));
    return mat4(vec4(col, clamp(rough, 0.04, 1)), vec4(slope, puddle, cover), vec4(back, paintIt.mul(beads), clamp(tall.sub(0.35).mul(1.6), 0, 1).mul(float(1).sub(paintIt)), metal), vec4(dark, 0, 0, 0));
  })().toVar('cityGround') as N;
}
