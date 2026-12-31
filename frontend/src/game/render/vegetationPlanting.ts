import * as THREE from 'three';
import type { TerrainData } from '../track/terrain';
import type { Track } from '../track/Track';
import { SHOULDER } from '../track/roadGeometry';
import { roadBeyond } from '../track/roadEnds';
import { BAY, type Landform } from '../track/landforms';
import type { CourseStyle } from '../track/courses';
import { clamp, noise2, rng, smoothstep } from '../util/math';
import { plantModel, WOOD_ASIDE, type ForestSpecies, type PlantLook, type Planted } from './vegetation';
import { soilPocket } from './vegetationPlantingBank';

/**
 * Which plant stands where: the species of a course's forests by altitude, slope and distance to the road, in
 * stands as a forester (or the lack of one) leaves them.
 */

export interface SpeciesDef {
  look: PlantLook;
  /** size relative to the model as built: a stand's range */
  scale: [number, number];
  /** the trunk below the crown (m, at scale 1): a tree seen from afar only stands that deep in the ground, since at
   *  that size its trunk is thinner than a pixel and the crown would hang in the air over a ridge */
  bare: number;
  /** trees and bushes: how tall a grown one stands (m, at scale 1), for the views it must not close */
  tall?: number;
}

// At the two crossfades, turn the common pine towards each variant's crown.
// Fit the twig meshes and baked views. 140° for v2 put a bough in the lake
// view at Kirifuri s 456 on medium. At 110° it clears the sight line even in rain.
const PINE_YAW = [0, 85 * Math.PI / 180, 110 * Math.PI / 180] as const;

/** every species the game has a model for (tools/blender/nature/<id>.py) */
export const SPECIES: Record<string, SpeciesDef> = {
  // 杉: the planted forest of the lower and middle slopes
  sugi: { look: { tint: [1, 1, 1], translucency: 0.7, bark: { layer: 'barkCedar', low: [0.105, 0.075, 0.056], high: [0.13, 0.082, 0.056], moss: 0.55 } }, scale: [0.72, 1.15], bare: 5, tall: 19.5 },
  // 檜: planted too, on the drier slopes
  hinoki: { look: { tint: [1, 1, 1], translucency: 0.8, bark: { layer: 'barkCedar', low: [0.135, 0.1, 0.078], moss: 0.45, metres: 1.8 } }, scale: [0.75, 1.1], bare: 4.5, tall: 17.8 },
  // ブナ: the natural forest higher up, and the edges
  buna: { look: { tint: [1, 1, 1], translucency: 1.3, outline: true, bark: { layer: 'barkBeech', low: [0.2, 0.19, 0.165], moss: 0.55 } }, scale: [0.7, 1.15], bare: 4, tall: 19 },
  // 赤松: ridges and rocky, dry places
  akamatsu: {
    look: { tint: [1, 1, 1], translucency: 0.7, sharedYaw: PINE_YAW, bark: { layer: 'barkPine', low: [0.115, 0.09, 0.074], high: [0.235, 0.125, 0.076], moss: 0.3 } },
    scale: [0.75, 1.15], bare: 6.5, tall: 18,
  },
  // Fichte (Norway spruce): the autobahn's forests
  fichte: { look: { tint: [1, 1, 1], translucency: 0.6, bark: { layer: 'barkPine', low: [0.1, 0.082, 0.07], high: [0.135, 0.1, 0.08], round: 2, metres: 0.75, moss: 0.4 } }, scale: [0.75, 1.2], bare: 2, tall: 21 },
  // Birke: the edges of those forests and the copses in the fields
  birke: { look: { tint: [0.78, 0.84, 0.74], translucency: 1.1 }, scale: [0.7, 1.1], bare: 4, tall: 19 },
  // 雑木: coppiced hornbeam, oak and maple, leaning out of the bank over the road (`plantOverhang`)
  zoki: { look: { tint: [1, 1, 1], translucency: 1.35, outline: true, bark: { layer: 'barkBeech', low: [0.145, 0.132, 0.108], moss: 0.7, metres: 0.7 } }, scale: [0.78, 1.14], bare: 3.5, tall: 13 },
  // 藪: the bushes of the roadside
  // (its leaves are green three to one over red, an emerald nothing else in a picture had: two to one is a shrub's)
  yabu: { look: { tint: [0.8, 0.84, 0.8], hue: [1.12, 0.8, 0.9], translucency: 0.8, wind: 0.5 }, scale: [0.55, 1.25], bare: 0, tall: 2.7 },
  // 笹: bamboo grass, as thickets among the bushes and as undergrowth
  // (its leaves are pale: in a low sun a thicket shone out of the darker forest)
  sasa: { look: { tint: [0.6, 0.66, 0.62], translucency: 0.8, wind: 0.6, alike: true }, scale: [0.75, 1.4], bare: 0, tall: 1.3 },
  // 葛: the creepers that close over a cutting (beside a motorway bramble), lying along the slope
  kuzu: { look: { tint: [0.72, 0.72, 0.84], translucency: 0.85, wind: 0.35, drape: 1, alike: true }, scale: [0.62, 0.95], bare: 0, tall: 0.6 },
  // 岩: boulders and stones
  iwa: { look: { kind: 'rock', moss: 1 }, scale: [0.3, 1.25], bare: 0 },
  // 草: grass tufts
  kusa: { look: { tint: [0.96, 1, 0.87], translucency: 1.08, wind: 0.7 }, scale: [0.66, 1.16], bare: 0 },
  // ススキ: the tall grass along the rails
  susuki: { look: { tint: [0.79, 0.82, 0.74], translucency: 0.68, wind: 1 }, scale: [0.55, 1.0], bare: 0, tall: 1.85 },
  // シダ: ferns
  shida: { look: { hue: [1.16, 0.93, 1], translucency: 0.88, wind: 0.5 }, scale: [0.7, 1.3], bare: 0 },
};

/** the trees of a course, by its style (a species without a model is left out) */
export const TREE_SETS: Record<CourseStyle, string[]> = {
  touge: ['sugi', 'hinoki', 'buna', 'akamatsu'],
  autobahn: ['fichte', 'buna', 'birke'],
  // the desert floor and a dry lake: nothing grows where the course runs
  airbase: [],
  // (a town's trees are streamed with it: `city/`)
  city: [],
};

/** bushes and rocks beside the road (`buildClutter`), by the course's style */
export const COVER_SETS: Record<CourseStyle, string[]> = { touge: ['yabu', 'sasa', 'iwa'], autobahn: ['yabu'], airbase: [], city: [] };
/** what grows on the ground near the road (ススキ is East Asian: not on a German verge, 12-03) */
export const UNDER_SETS: Record<CourseStyle, string[]> = { touge: ['kusa', 'susuki', 'shida', 'sasa'], autobahn: ['kusa'], airbase: [], city: [] };

/** what grows on the banks besides (quality ultra, `CoverOptions.banks` / `hedges`): after `COVER_SETS`' own in the list */
export const SCRUB_SETS: Record<CourseStyle, string[]> = { touge: ['kuzu'], autobahn: ['kuzu'], airbase: [], city: [] };

/** the trees that lean out over the road (quality high and up, `plantOverhang`) */
export const OVERHANG_SETS: Record<CourseStyle, string[]> = { touge: ['zoki'], autobahn: [], airbase: [], city: [] };

/** how much of the scrub of its banks a course of this style gets: the hedges of a motorway only where there is all of it */
export const scrubOn = (style: CourseStyle, { scrub = 0 }: { scrub?: number }) => (style === 'touge' || scrub === 1 ? scrub : 0);

/** the model files a course of this style needs (`undergrowth`: the quality has any; `scrub`: and overgrown banks; `overhang`: and what leans over the road) */
export function vegetationFiles(style: CourseStyle, undergrowth = true, scrub = false, overhang = scrub) {
  return [...new Set([...TREE_SETS[style], ...COVER_SETS[style], ...(undergrowth ? UNDER_SETS[style] : []), ...(scrub ? SCRUB_SETS[style] : []), ...(overhang ? OVERHANG_SETS[style] : [])])];
}

/** the species of `ids` whose model is loaded */
export function loadedSpecies(ids: string[]): { ids: string[]; species: ForestSpecies[] } {
  const there = ids.filter((id) => plantModel(id));
  return { ids: there, species: there.map((id) => ({ model: plantModel(id)!, look: SPECIES[id].look })) };
}

/** 0..1 how much (x, z) lies inside one of the landform's towns. */
export function cityWeight(lf: Landform, x: number, z: number) {
  let w = 0;
  for (const c of lf.cities) {
    // Most points miss even the enclosing rectangle. Bound its rotation
    // by |cos a| <= 1 and |sin a| <= |a|, with room for the 5% fringe.
    const dx = x - c.x, dz = z - c.z, turn = Math.abs(c.angle);
    if (Math.abs(dz) > 1.06 * (c.rz + turn * c.rx) || Math.abs(dx) > 1.06 * (c.rx + turn * c.rz)) continue;
    const ca = Math.cos(c.angle), sa = Math.sin(c.angle);
    const ax = dx * ca + dz * sa, az = -dx * sa + dz * ca;
    const d = Math.sqrt((ax / c.rx) ** 2 + (az / c.rz) ** 2);
    w = Math.max(w, smoothstep(1.05, 0.8, d));
  }
  return w;
}

/**
 * 0..1 how much of a town stands at (x, z): `cityWeight` where the land can be built on. A town's outline is an
 * ellipse and takes no notice of the mountain it lies against (kirifuri's hot-spring town reaches up the caldera's
 * wall): on steep ground there are no houses (the lights keep off it by the same measure) but forest.
 */
export function townWeight(terrain: TerrainData, x: number, z: number) {
  const w = cityWeight(terrain.landform, x, z);
  if (w <= 0) return 0;
  const steep = (Math.abs(terrain.heightAt(x + 8, z) - terrain.heightAt(x - 8, z)) + Math.abs(terrain.heightAt(x, z + 8) - terrain.heightAt(x, z - 8))) / 16;
  return w * smoothstep(0.62, 0.42, steep);
}

// ------------------------------------------------------------------------------------------------ the views

/** how far apart the road is sampled for its views (m), and how far from it a tree can stand in one */
const VIEW_STEP = 12, VIEW_REACH = 260;
/** the directions around a point of the road that are looked into */
const VIEW_SECTORS = 16;
/** the eye over the road (m) */
const VIEW_EYE = 1.5;
/** how steeply a view looks down, at least and at most (a tree's top stays under that line) */
const VIEW_DROP = [0.035, 0.09];
/** a bend tighter than this radius (m) has no view to its inside: the land there lies between its own two legs */
const VIEW_BEND = 55;
/** the least a tree is given (m; scrub of that height): where less is free under a view only the thickets stand (`plantCover`) */
const LOW = 2.5;
/** what is this low (m) closes no view wherever it stands: it is under the eye of whoever looks over it */
export const UNDER_EYE = 1.0;

/** a point of the road and which directions around it look out: bit k = the azimuth (k + 0.5) / 16 of a turn, from +X towards +Z */
export interface ViewPoint {
  x: number;
  y: number;
  z: number;
  open: number;
  /** per direction: how steeply the view looks down (0: closed), and how far away what is seen begins (m) */
  drop: Float32Array;
  reach: Float32Array;
}

/**
 * Where the road looks out. A course is known for what is seen from it (the sea and the town below, the lake, the
 * sea of clouds under the ridge): a direction is open where an eye over the road sees one of them below it, over
 * all the land in between. That
 * is the valley side, and straight ahead where the road runs down towards the view (one direction is enough: the
 * lake at the end of a straight); the mountain side, the inside of a hairpin and the stretches that face nothing
 * stay closed, and the forest stands over the road there.
 */
export function roadViews(track: Track, terrain: TerrainData): ViewPoint[] {
  const lf = terrain.landform;
  const f = terrain.far;
  const fx1 = f.x0 + (f.nx - 1) * f.cell, fz1 = f.z0 + (f.nz - 1) * f.cell;
  // (close enough together that a lake a few hundred metres across is not stepped over)
  const REACH = [40, 65, 90, 125, 160, 210, 260, 330, 400, 500, 600, 750, 900, 1100, 1300, 1550, 1800, 2100, 2400];
  /** [how steeply the eye looks down on the nearest thing it sees, how far away that is] or null */
  const sees = (x: number, y: number, z: number, dx: number, dz: number, town: number): [number, number] | null => {
    const eye = y + VIEW_EYE;
    // how steeply a line from the eye may look down and still clear the land so far
    let block = Infinity;
    let last = Infinity, far = 0;
    for (const d of REACH) {
      const px = x + dx * d, pz = z + dz * d;
      // (a town in this direction, nearer than this sample: its middle is looked at)
      if (town && town < d) {
        const h = terrain.heightAt(x + dx * town, z + dz * town);
        const down = (eye - h) / town;
        return h < eye - 8 && down > 0.012 && down < block ? [down, town] : null;
      }
      if (px <= f.x0 || px >= fx1 || pz <= f.z0 || pz >= fz1) break;
      const h = terrain.heightAt(px, pz);
      const water = lf.waterLevel !== null && h <= lf.waterLevel + 0.5;
      // (the sea of clouds under a ridge: its top is what is seen)
      const clouds = !water && lf.cloudLevel !== null && h < lf.cloudLevel - 5 && lf.cloudLevel < eye - 20;
      last = water ? lf.waterLevel! : h;
      far = d;
      const down = (eye - (clouds ? lf.cloudLevel! : last)) / d;
      if (down > 0.012 && down < block && (water || clouds || (last < eye - 8 && cityWeight(lf, px, pz) > 0.2))) return [down, d];
      block = Math.min(block, (eye - last - 0.3) / d);
      // The horizon and any later sighting require block > 0.012. It can only fall.
      if (block <= 0.012) return null;
    }
    // the land ends low, at the shore: the sea beyond it goes on to the horizon, over everything that lies under the eye
    if (!town && lf.waterLevel !== null && last < lf.waterLevel + 15 && block > 0.012) return [block, far];
    return null;
  };
  const pts: ViewPoint[] = [];
  const p = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3();
  for (let s = 0; s <= track.length; s += VIEW_STEP) {
    track.pointAt(s, 0, p);
    let open = 0;
    const drop = new Float32Array(VIEW_SECTORS), reach = new Float32Array(VIEW_SECTORS);
    // the inside of a tight bend: towards the middle of the chord between the road before and after
    track.pointAt(Math.max(0, s - 12), 0, pa);
    track.pointAt(Math.min(track.length, s + 12), 0, pb);
    const ix = (pa.x + pb.x) / 2 - p.x, iz = (pa.z + pb.z) / 2 - p.z;
    const half = Math.hypot(pb.x - pa.x, pb.z - pa.z) / 2;
    const inside = Math.hypot(ix, iz) > (half * half) / (2 * VIEW_BEND) ? Math.atan2(iz, ix) : null;
    const look = (k: number, seen: [number, number] | null) => {
      if (!seen || (open >> k) & 1) return;
      if (inside !== null) {
        const off = ((k + 0.5) / VIEW_SECTORS) * Math.PI * 2 - inside;
        if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 1.25) return;
      }
      open |= 1 << k;
      // (under the steepest line that sees it, with room to spare: what is seen is wider than its near edge)
      drop[k] = clamp(seen[0] * 0.6, VIEW_DROP[0], VIEW_DROP[1]);
      reach[k] = seen[1];
    };
    for (let k = 0; k < VIEW_SECTORS; k++) {
      const a = ((k + 0.5) / VIEW_SECTORS) * Math.PI * 2;
      look(k, sees(p.x, p.y, p.z, Math.cos(a), Math.sin(a), 0));
    }
    // the towns, each looked at by itself (the rays above pass a small or far one by): the directions it fills
    for (const c of lf.cities) {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < 60 || d > 7000) continue;
      const seen = sees(p.x, p.y, p.z, (c.x - p.x) / d, (c.z - p.z) / d, d);
      if (!seen) continue;
      const a = Math.atan2(c.z - p.z, c.x - p.x), w = Math.atan(Math.min(c.rx, c.rz) / d);
      for (let k = 0; k < VIEW_SECTORS; k++) {
        const off = ((k + 0.5) / VIEW_SECTORS) * Math.PI * 2 - a;
        if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < w + Math.PI / VIEW_SECTORS) look(k, seen);
      }
    }
    pts.push({ x: p.x, y: p.y, z: p.z, open, drop, reach });
  }
  return pts;
}

/**
 * How high a tree's top may reach at a spot (the height above the sea; Infinity: as high as it grows): under the
 * line of sight of every point of the road that looks out past it. What stands beyond the thing seen (the forest on
 * the lake's far shore) is the view's backdrop, not in its way.
 */
export function viewLimiter(track: Track, terrain: TerrainData, points = roadViews(track, terrain)): (x: number, z: number) => number {
  // Sort once by the lowest limit each viewpoint could impose, at the
  // far end of one of its rays. Use the stored Float32 slopes and reaches
  // here too (both zero for a closed sector).
  const open = points.filter(v => v.open).map(v => {
    const eye = v.y + VIEW_EYE;
    const far = Math.min(VIEW_REACH, Math.max(...v.reach));
    const fall = v.drop.reduce((m, slope, k) => Math.max(m, slope * Math.min(VIEW_REACH, v.reach[k])), 0);
    return { ...v, eye, far, steepest: Math.max(...v.drop), lowest: eye - 0.2 - fall };
  }).sort((a, b) => a.lowest - b.lowest);
  type View = (typeof open)[number];
  const at = (x: number, z: number, views: View[]) => {
    let limit = Infinity;
    let h = NaN;
    for (const v of views) {
      if (v.lowest > limit) break;
      const ex = x - v.x, ez = z - v.z;
      const out2 = ex * ex + ez * ez;
      // Skip the angle if even the steepest ray cannot lower the limit
      // here. Pad the squared distance for rounding, keep hypot for the
      // actual cutoff and height.
      if (out2 < 15.9 || out2 > v.far ** 2 + 1) continue;
      if (h !== h) h = terrain.heightAt(x, z);
      const eye = v.eye;
      if (h > eye || eye - 0.2 - v.steepest * Math.sqrt(out2 + 1) > limit) continue;
      const k = Math.floor((Math.atan2(ez, ex) / (Math.PI * 2) + 1) * VIEW_SECTORS) % VIEW_SECTORS;
      if (!((v.open >> k) & 1)) continue;
      const out = Math.hypot(ex, ez);
      if (out < 4 || out > VIEW_REACH || out > v.reach[k] || h > eye - 0.012 * out) continue;
      limit = Math.min(limit, eye - 0.2 - v.drop[k] * out);
    }
    return limit;
  };
  // Cache 8×8 samples at a time. The block spans 28 m between the outer
  // samples. Round its half-diagonal up, so all of them are strictly inside.
  const CELL = 4, COUNT = 8, WIDTH = COUNT * CELL;
  const radius = Math.ceil((WIDTH - CELL) / Math.SQRT2);
  const oneSector = radius / Math.sin(2 * Math.PI / VIEW_SECTORS);
  type Page = { views: View[]; limits: Float64Array };
  const pages = new Map<number, Page | null>();
  const page = (x: number, z: number): Page | null => {
    const mx = (x + 0.5) * WIDTH - CELL / 2, mz = (z + 0.5) * WIDTH - CELL / 2;
    const views: View[] = [];
    for (const v of open) {
      const dx = mx - v.x, dz = mz - v.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > v.far + radius) continue;
      // Beyond oneSector the block extends less than a sector either way.
      // A neighbour can only reach it across the shared edge. For a
      // fraction f of a sector A, sin(f*A) >= f*sin(A).
      if (d >= oneSector) {
        const angle = (Math.atan2(dz, dx) / (Math.PI * 2) + 1) * VIEW_SECTORS;
        const k = Math.floor(angle) % VIEW_SECTORS, f = angle - Math.floor(angle);
        if (d > v.reach[k] + radius &&
            (d * f > oneSector || d > v.reach[(k + VIEW_SECTORS - 1) % VIEW_SECTORS] + radius) &&
            (d * (1 - f) > oneSector || d > v.reach[(k + 1) % VIEW_SECTORS] + radius)) continue;
      }
      views.push(v);
    }
    return views.length ? { views, limits: new Float64Array(COUNT * COUNT).fill(NaN) } : null;
  };
  return (x, z) => {
    const cx = Math.round(x / CELL), cz = Math.round(z / CELL);
    const px = Math.floor(cx / COUNT), pz = Math.floor(cz / COUNT);
    const k = px * 65536 + pz;
    let block = pages.get(k);
    if (block === undefined) pages.set(k, (block = page(px, pz)));
    if (!block) return Infinity;
    const i = (cx - px * COUNT) + COUNT * (cz - pz * COUNT);
    const v = block.limits[i];
    return Number.isNaN(v) ? (block.limits[i] = at(cx * CELL, cz * CELL, block.views)) : v;
  };
}

/** a tree this tall (m) and taller is drawn with the levels of detail at their full distances (`Planted.small`) */
const GROWN = 13;
/** a tree further than this from the road (m) never comes within the mesh levels' reach: an impostor only */
const FAR = 330;
/** m beyond the near grid to which steep hillsides are filled up */
const FILL = 1200;
/** Only nearby trees use the live shadow map. On open slopes farther stands shade the ground in the bake. */
const SHADE = 60;

/** Sheltered pockets, broken up at the scale of a few crowns. Scrub follows
 * the same tongues of growth as the saplings at the forest's edge. */
function shelter(x: number, z: number) {
  return noise2(x / 37 + 2, z / 26 - 4) + 0.55 * noise2(x / 11 - 5, z / 13 + 9);
}

/** The wind farm's clearings on Tenrou. Leave room for the foundations, kiosk and gravel bank. */
export function turbineClearings(terrain: TerrainData) {
  return (terrain.landform.features.turbines ?? [])
    .filter(([x, z]) => !(terrain.roadDistAt(x, z) < 45))
    .map(([x, z]) => ({ x, z, r: 13 }));
}

export interface TreeOptions {
  /** nearest a trunk stands to the centreline (m; default the mountain road's 10.5) */
  clearance?: number;
  /** rejects a spot */
  keep?: (x: number, z: number) => boolean;
  /** places more trees through `add` after the scattered ones (`scale` 1 ≈ a grown tree) */
  extra?: (add: (x: number, z: number, scale: number) => void) => void;
  /** the road's views (`viewLimiter`): no tree stands between an open stretch and what is seen from it */
  views?: (x: number, z: number) => number;
  /** trees on a bank beside the road lean out to its light, the broadleaves most (quality ultra) */
  leaning?: boolean;
}

/**
 * The trees of a course. Density falls with the distance from the road (the car is the camera): close ranks in the
 * first 85 m, thinner behind, and beyond the near terrain the far mountains' forest as fewer, bigger trees.
 */
export function plantTrees(terrain: TerrainData, density: number, style: CourseStyle, ids: string[], opts: TreeOptions = {}): Planted[] {
  const out: Planted[] = [];
  if (!ids.length) return out;
  const r = rng(2024);
  const lf = terrain.landform;
  const g = terrain.near;
  const x1 = g.x0 + (g.nx - 1) * g.cell, z1 = g.z0 + (g.nz - 1) * g.cell;
  // the course's range of heights, for "higher up"
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < g.heights.length; i += 97) {
    lo = Math.min(lo, g.heights[i]);
    hi = Math.max(hi, g.heights[i]);
  }
  const has = (id: string) => ids.includes(id);
  const of = (id: string) => Math.max(0, ids.indexOf(id));
  const clearance = opts.clearance ?? 10.5;
  const limit = opts.views ?? null;
  const sites = style === 'touge' ? turbineClearings(terrain) : [];
  const ridge = sites.length > 0;
  const lakeside = style === 'touge' && !!lf.flats?.length;
  const hills = ridge || lakeside;

  /** the species for a spot: [id, size factor] (`young`: growth kept low, under a view or at the tree line) */
  const pick = (x: number, z: number, y: number, slope: number, d: number, young: boolean): [string, number] => {
    // a stand is not of one kind to the last tree: others have seeded themselves in
    if (r() < 0.1) return [ids[Math.floor(r() * ids.length)], 1];
    const stand = noise2(x / 210 + 7.3, z / 210 - 2.1);
    const dry = noise2(x / 95 + 31, z / 95 - 17);
    const edge = d < clearance + 7;
    if (style === 'autobahn') {
      // spruce plantations with beech between them; birches where the light gets in
      if (young && has('birke') && has('buna')) return [r() < 0.56 ? 'birke' : 'buna', 0.83];
      if (has('birke') && (edge ? r() < 0.5 : dry > 0.5 && r() < 0.6)) return ['birke', edge ? 0.75 : 1];
      if (has('buna') && (stand < -0.12 ? r() < 0.75 : r() < 0.12)) return ['buna', edge ? 0.7 : 1];
      return [has('fichte') ? 'fichte' : ids[0], edge ? 0.8 : 1];
    }
    const alt = clamp((y - lo) / Math.max(hi - lo, 1), 0, 1);
    // what stays low is what came by itself: broadleaves and pines, few of the planted conifers
    if (young && r() < 0.6) return [has('buna') && r() < 0.55 ? 'buna' : has('akamatsu') ? 'akamatsu' : ids[0], 1];
    // rock faces: pines hold on where nothing else does
    if (slope > 1.25 && has('akamatsu') && (d > 70 ? r() < 0.24 : slope > 1.7 || r() < 0.5)) return ['akamatsu', 0.65 + r() * 0.3];
    // (on a steep hillside behind it the broadleaves close the canopy: round heads one over the other, few pines among them)
    if (slope > 0.75 && d > 70 && has('buna') && r() < 0.62) return ['buna', (0.8 + r() * 0.3) * (1 - 0.45 * smoothstep(1.2, 2, slope))];
    // the mantle along the road: young broadleaves under the planted trees' edge
    if (edge && has('buna') && r() < 0.45) return ['buna', 0.5 + r() * 0.25];
    // red pines hold the dry, steep and rocky places
    if (has('akamatsu') && (slope > 0.62 || dry > 0.52) && r() < (d > 70 ? 0.4 : 0.7)) return ['akamatsu', 1];
    // higher up the planted forest gives way to the natural beech forest
    if (has('buna') && alt + stand * 0.18 > 0.66 && r() < 0.75) return ['buna', 1];
    if (stand > 0.02) return [has('buna') && r() < 0.07 ? 'buna' : 'sugi', 1];
    if (stand < -0.2 && has('hinoki')) return [has('buna') && r() < 0.1 ? 'buna' : 'hinoki', 1];
    const k = r();
    return [k < 0.5 || !has('hinoki') ? 'sugi' : k < 0.78 ? 'hinoki' : has('buna') ? 'buna' : 'sugi', 1];
  };

  const add = (x: number, z: number, size: number, d: number, second = false) => {
    if (lf.flats?.some((site) => site.distance(x, z, 3) <= 3)) return;
    if (opts.keep && !opts.keep(x, z)) return;
    const initial = size;
    // The motorway's 8 m cells can put the bilinear surface well above a
    // triangle at the lip of a cutting. Seat the trees on the drawn surface.
    const y = hills || style === 'autobahn' ? rootingPoint(x >= g.x0 && x <= x1 && z >= g.z0 && z <= z1 ? g : terrain.far, x, z).y : terrain.heightAt(x, z);
    if (lf.waterLevel !== null && y < lf.waterLevel + 3) return;
    // The exposed ridge loses its tall trees first. In sheltered folds groups
    // of low, spreading pines and beech survive higher up the slope.
    const above = y - (lf.treeLine + noise2(x / 90, z / 90) * 40 + (r() - 0.5) * 24);
    if (above > 0 && (!ridge || above > 48 || d < 17)) return;
    let edge = 0;
    if (ridge && above > -18) {
      const pocket = shelter(x, z);
      if (above > 0 && above > 12 + 70 * pocket) return;
      edge = smoothstep(-18, 36, above - 9 * pocket);
      size *= 1 - 0.53 * edge;
    }
    const high = clamp((above + 70) / 70, 0, 1);
    if (r() < high ** 2 * 0.45) return;
    // A low fringe of regrowth between the caldera forest and the water.
    // Avoid a line of full-height trunks tracing a single contour of the lake.
    const relief = lf.relief(x, z);
    const shore = relief < 0.25;
    if (shore) {
      if (!lakeside || d < 16) return;
      const pocket = shelter(x, z);
      const town = lf.flats?.some((site) => site.distance(x, z, 135) < 135);
      if (pocket < (town ? -0.36 : 0.16 - relief * 1.5)) return;
      edge = clamp((town ? 0.47 : 0.85) - pocket * 0.65 - relief, 0, 1);
      size *= 1 - 0.8 * edge;
    }
    if (townWeight(terrain, x, z) > 0.2) return;
    const dx = terrain.heightAt(x + 3, z) - terrain.heightAt(x - 3, z);
    const dz = terrain.heightAt(x, z + 3) - terrain.heightAt(x, z - 3);
    const slope = Math.hypot(dx, dz) / 6;
    // On broken rock, growth retreats to seams. Short, broad crowns close over
    // the foot of a scarp, with only scattered groups on the exposed face.
    if (hills && slope > 0.8) {
      const pocket = shelter(x, z);
      const rock = smoothstep(0.8, 2.65, slope - 0.65 * pocket);
      if (slope > 1.25 && (d < 22 || slope > 2.58 + pocket || (d < 45 && pocket < 0))) return;
      edge = Math.max(edge, rock);
      size *= 1 - 0.58 * rock;
    } else if (slope > 1.25 && (d < 45 || r() > smoothstep(2.9, 1.8, slope))) return;
    // how high a tree may stand here (m): under the line of sight of the road's views
    const room = limit && d < VIEW_REACH + 40 ? limit(x, z) - y : Infinity;
    if (room < LOW) return;
    // Feather clearings across the sampling bands. The remaining crowns
    // spread out and grade into scrub.
    if (hills && d > 35 && d < 310) {
      const gap = noise2(x / 140, z / 140);
      if (gap < 0) {
        const exposure = smoothstep(35, 65, d) * smoothstep(310, 215, d)
          * smoothstep(-0.1, -0.54, gap + 0.28 * shelter(x, z));
        if (r() < exposure * exposure * 0.72) return;
        edge = Math.max(edge, exposure);
        size *= 1 - 0.46 * exposure;
      }
    }
    const [id, k] = pick(x, z, y, slope, d, shore || room < 15 || high > 0.45 || edge > 0.34);
    const def = SPECIES[id];
    const tall = def.tall ?? 18;
    // a stand is of one age: its trees are of a height, give or take
    const age = 0.5 + 0.5 * noise2(x / 300 - 11, z / 300 + 50);
    // Pockets of regrowth within a stand. Keep the variation on the slope even where adjacent
    // trees share the one middle-distance mesh, and leave the tree line and the view limit in charge.
    const stand = noise2(x / 32 + 1.7, z / 32 - 8.5);
    let scale = (def.scale[0] + (def.scale[1] - def.scale[0]) * clamp(age * 0.65 + r() * 0.46 + stand * 0.52, 0, 1)) * k * size;
    // … but not to the last tree (a rank of equal trees on a ridge is a comb against the sky): young ones stand
    // among the grown, a few stand over them. (Not far away: a small tree there is a hole in the canopy.)
    const u = r();
    if (d < 260 && u < 0.24) scale *= 0.45 + r() * 0.35;
    else if (u > 0.92) scale *= 1.12;
    // wind-shorn and crooked near the tree line
    scale *= 1 - 0.62 * high ** 1.3;
    let small = false;
    if (room < scale * tall) {
      // a tree that stays under the line: of every height the room allows from a good half of it up (all of them
      // grown up to the line, they stood there as a clipped hedge)
      scale = (room * (room < 5 ? 0.75 + 0.25 * r() : 0.6 + 0.4 * r())) / tall;
      small = true;
    }
    // (small trees leave the ground between them open: one more beside it)
    if (small && !second && scale * tall < 10 && r() < 0.75) {
      const px = x + (r() - 0.5) * 5.5, pz = z + (r() - 0.5) * 5.5;
      const away = hills || style === 'autobahn' ? roadDist(px, pz) : d;
      if (away >= clearance) add(px, pz, hills ? initial : size, away, true);
    }
    // Wind stunts entire groups on the exposed ridge. Vary the crown line over tens of
    // metres, keeping the old silhouette near the road and the view limit everywhere.
    const grove = hills && d > 45
      ? smoothstep(45, 210, d) * clamp(noise2(x / 124 - 3, z / 68 + 5) * 1.8 + stand * 0.6, -1, 1)
      : 0;
    // Across the lake, the crowns of mature stands meet over the lower growth.
    // Keep each tree's proportions and apply the driver's sight line last.
    const mature = lakeside ? smoothstep(52, 220, d) : 0;
    if (grove) scale = Math.min(scale * (1 + 0.36 * grove) * (1 + mature * (0.24 + 0.22 * stand + 0.21 * grove)), room / tall);
    // Where the cut meets the forest, groups of young trees with low
    // branches interrupt the row of bare trunks seen from across the lake.
    if (hills && d < 70) {
      const lip = smoothstep(70, 26, d) * smoothstep(0.36, 1.12, slope) * clamp(0.56 - stand, 0, 1);
      scale *= 1 - 0.36 * lip;
      edge = Math.max(edge, lip);
    }
    if (hills && scale * tall < 1.9) return;
    // The view grid is sampled every 4 m. At the near edge of an
    // opening the trunk can be in a closed square while its crown
    // crosses into an open one. Keep the neighbouring view clear
    // without changing the random stream or the rest of the stand.
    if (limit && style === 'touge' && d < 40 && room === Infinity) {
      const radius = Math.min(4, tall * scale * 0.35);
      const clearanceAtEdge = Math.min(limit(x - radius, z), limit(x + radius, z),
        limit(x, z - radius), limit(x, z + radius)) - y;
      if (clearanceAtEdge >= LOW) scale = Math.min(scale, clearanceAtEdge / tall);
    }
    // When the trunk is subpixel, bring the lower branches down to meet the bank.
    const sink = hills ? Math.max(edge, smoothstep(38, 215, d / Math.min(1, scale))) : d >= 260 ? 1 : 0;
    const depth = 0.25 + slope * 0.35 * scale + def.bare * 0.8 * scale * sink;
    // On a cut the bilinear height can miss the actual triangle by more
    // than a sapling's entire root. Cover the downhill edge of the flare
    // (about 40 cm from the axis), without lifting any screened tree.
    let foot = y - depth;
    if (!hills && style === 'touge' && d < SHADE) {
      const ground = rootingPoint(g, x, z);
      foot = Math.min(foot, ground.y - Math.min(0.25, 0.4 * scale * ground.steep));
    }
    const visible = scale * tall - (hills ? depth : 0);
    const live = d < SHADE && (!hills || d < 28 || visible > 5.5);
    const length = Math.hypot(dx / 6, dz / 6, 1);
    const variant = Math.floor(r() * 8);
    let yaw = r() * Math.PI * 2;
    const girth = (0.77 + r() * 0.49 - stand * 0.16 - grove * 0.22 + edge * 0.53) * (1 + 0.12 * mature);
    // The shared pine reaches 6.4 m from its axis, further on +X than on −X.
    // If turning it could put branches over a bend (up to 13.2 m wide),
    // face +X away from the road. Sample paired saplings at their own feet.
    const turn = id === 'akamatsu' ? PINE_YAW[variant % PINE_YAW.length] : 0;
    if (turn && (second ? roadDist(x, z) : d) < 6.6 + SHOULDER + 6.4 * scale * girth) {
      const awayX = roadDist(x + 2, z) - roadDist(x - 2, z);
      const awayZ = roadDist(x, z + 2) - roadDist(x, z - 2);
      yaw = (Math.atan2(-awayZ, awayX) - turn + 2 * Math.PI) % (2 * Math.PI);
    }
    out.push({
      species: of(id),
      variant,
      x,
      // sunk a little: the root flare stands in the ground on a slope too
      y: foot,
      z,
      yaw, scale, girth,
      tint: clamp(0.5 + noise2(x / 60, z / 60) * 0.7 + stand * 0.36 - grove * 0.46 + (r() - 0.5) * 0.56, 0, 1),
      // (the hillside's normal: a forest on the side away from the sun is in the mountain's shade)
      nx: -dx / 6 / length,
      nz: -dz / 6 / length,
      lean: Math.max(hills ? smoothstep(14, 35, d) * (0.08 + 0.48 * u + 0.44 * edge) : 0,
        // (never so far that its crown comes over the lane, nor in a view it was kept out of)
        opts.leaning && d < 60 && d > 11 + 0.12 * tall * scale && room === Infinity
          ? smoothstep(60, 24, d) * (id === 'sugi' || id === 'hinoki' ? 0.22 * u : 0.35 + 0.65 * u) : 0),
      seed: r(),
      // (a young tree is as small in the picture as a grown one further away: `Planted.small`)
      small: clamp(GROWN / Math.max(visible, 1), 1, 3.1),
      far: d > FAR,
      // Beyond the roadside keep a broken canopy on the ground, without adding
      // any meshes or instances to the live shadow pass.
      casts: live || (hills && d < 240 && u > 0.8 && u < 0.92 ? 'baked' : false),
      order: Math.min(d, 1e5),
    });
  };
  /** (beyond the road's reach the terrain has no distance: far away) */
  const roadDist = (x: number, z: number) => {
    const d = terrain.roadDistAt(x, z);
    return d < 1e6 ? d : 1e6;
  };

  /** a jittered grid of `cell` metres over a rectangle */
  const scatter = (xa: number, za: number, xb: number, zb: number, cell: number, at: (x: number, z: number) => void) => {
    for (let z = za; z < zb; z += cell) for (let x = xa; x < xb; x += cell) at(x + r() * cell, z + r() * cell);
  };
  // (the motorway's land is four times the passes': the same number of trees, further apart)
  const k = (style === 'autobahn' ? 1.3 : 1) / Math.sqrt(Math.max(density, 0.05));
  // the ranks along the road
  scatter(g.x0, g.z0, x1, z1, 5.3 * k, (x, z) => {
    const d = roadDist(x, z);
    // (the forest's edge is no line drawn along the road: it stands back in places)
    if (d >= 85 || d < clearance || d < clearance + 7 * Math.max(0, noise2(x / 31 + 9, z / 31 - 4))) return;
    // (clearings; the road's edge stays wooded for the tunnel of trees)
    if (!hills && d > 40 && noise2(x / 140, z / 140) < -0.32 + (r() - 0.5) * 0.16) return;
    // (and gaps a few trees wide: a windthrow, a rock)
    if (noise2(x / 34 - 20, z / 34 + 13) < -0.42 && r() < 0.85) return;
    add(x, z, 1, d);
  });
  // behind them
  scatter(g.x0, g.z0, x1, z1, 7 * k, (x, z) => {
    const d = roadDist(x, z);
    if (d < 85 || d >= 260) return;
    if (!hills && noise2(x / 140, z / 140) < -0.3 + (r() - 0.5) * 0.16) return;
    add(x, z, 1.1, d);
  });
  // the rest of the near terrain: seen from afar only, as fewer and bigger trees
  scatter(g.x0, g.z0, x1, z1, 8.5 * k, (x, z) => {
    const d = roadDist(x, z);
    if (d < 260) return;
    // (seen from afar a clearing's edge is ragged: cut along the planting grid it was a staircase; and clearings are
    // few there: across a lake they are bare patches in what should read as a forested mountain)
    if (noise2(x / 220, z / 220) < -0.6 + (r() - 0.5) * 0.24) return;
    add(x, z, 1.25, d);
  });
  // the far mountains, as far as the terrain goes
  const f = terrain.far;
  const reach = 2200;
  // Spend the extra instances on the visible edge of the forest. On the far
  // grid increase the spacing and the crowns' widths in the same proportion.
  const spacing = hills ? 23 : 22;
  scatter(Math.max(g.x0 - reach, f.x0 + f.cell), Math.max(g.z0 - reach, f.z0 + f.cell), Math.min(x1 + reach, f.x0 + (f.nx - 2) * f.cell), Math.min(z1 + reach, f.z0 + (f.nz - 2) * f.cell), spacing * k, (x, z) => {
    if (x > g.x0 && x < x1 && z > g.z0 && z < z1) return;
    if (noise2(x / 300, z / 300) < -0.62 + (r() - 0.5) * 0.24) return;
    add(x, z, 1.8 * (spacing / 22), 1e6);
  });
  opts.extra?.((x, z, scale) => add(x, z, scale, roadDist(x, z)));
  // A steep hillside has as many trees to the metre of its own ground as a gentle one, not to the metre of the map: seen across a valley one looks at it
  // straight on, and sown by the map its crowns stood apart like the spots of a leopard. (Last, so that no other tree moves.)
  if (style === 'touge' && !ridge) {
    const fill = (grid: typeof g, cell: number, from: number, to: number, size: number) => scatter(grid === g ? g.x0 : Math.max(g.x0 - FILL, f.x0 + f.cell), grid === g ? g.z0 : Math.max(g.z0 - FILL, f.z0 + f.cell), grid === g ? x1 : Math.min(x1 + FILL, f.x0 + (f.nx - 2) * f.cell), grid === g ? z1 : Math.min(z1 + FILL, f.z0 + (f.nz - 2) * f.cell), cell, (x, z) => {
      const inside = x > g.x0 && x < x1 && z > g.z0 && z < z1;
      if (inside !== (grid === g)) return;
      const d = inside ? roadDist(x, z) : 1e6;
      if (d < from || d >= to) return;
      const sx = (terrain.heightAt(x + 4, z) - terrain.heightAt(x - 4, z)) / 8, sz = (terrain.heightAt(x, z + 4) - terrain.heightAt(x, z - 4)) / 8, steep = Math.hypot(sx, sz);
      if (steep < 0.7 || steep > 2.6) return;
      // (what grows low on the steepest stands closer)
      for (let more = Math.min(1.6, Math.hypot(steep, 1) - 1) * (lakeside ? 1.15 + 1.5 * smoothstep(0.9, 1.7, steep) : 1.15) - r(); more > 0; more--) {
        const px = x + (r() - 0.5) * cell * 0.8, pz = z + (r() - 0.5) * cell * 0.8;
        add(px, pz, size, inside ? roadDist(px, pz) : 1e6);
      }
    });
    fill(g, 7 * k, 70, 260, 1.05), fill(g, 8.5 * k, 260, 2e6, 1.2);
    fill(f, spacing * k * 0.8, 0, 2e6, 1.7 * (spacing / 22));
  }
  // (the pine near a bend is turned so that no bough lies over the road: it keeps that)
  unalike(out.filter((p) => ids[p.species] !== 'akamatsu'));
  // Clear after planting so opening a site cannot move the rest of the forest.
  return ridge ? out.filter((p) => !sites.some((s) => (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < s.r ** 2)) : out;
}

/** shapes a tree species is modelled in */
const SHAPES = 3;
/**
 * Beside the road no tree stands next to its twin. The dice gave a bend the same beech three times over, side by side: a tree near the road takes the
 * shape its nearest fellows have least, and where one of its own shape stands within `NEAR` metres all the same it is turned another way. (No dice: it
 * moves nothing.)
 */
export function unalike(trees: (Pick<Planted, 'species' | 'variant' | 'x' | 'z' | 'yaw' | 'seed'> & { order?: number })[], reach = 48, NEAR = 26) {
  const cells = new Map<number, typeof trees>(), cell = (x: number, z: number) => Math.floor(x / NEAR) * 8192 + Math.floor(z / NEAR);
  for (const t of trees) {
    if ((t.order ?? 1e9) > reach) continue;
    const near = new Array<number>(SHAPES).fill(0), twin: { d: number; yaw: number }[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get(cell(t.x + i * NEAR, t.z + j * NEAR)) ?? []) {
      const d = Math.hypot(o.x - t.x, o.z - t.z), k = o.variant % SHAPES;
      if (o.species !== t.species || d > NEAR) continue;
      near[k] += 1 / (d + 2);
      if (!twin[k] || d < twin[k].d) twin[k] = { d, yaw: o.yaw };
    }
    const own = t.variant % SHAPES;
    let best = own;
    for (let k = 0; k < SHAPES; k++) if (near[k] < near[best] - 1e-6) best = k;
    t.variant = best;
    // (a third to two thirds of a turn away from its twin)
    if (twin[best]) t.yaw = (twin[best].yaw + Math.PI * (0.62 + 0.76 * t.seed)) % (2 * Math.PI);
    const at = cell(t.x, t.z), list = cells.get(at);
    if (list) list.push(t);
    else cells.set(at, [t]);
  }
}

export interface OverhangOptions {
  species: ForestSpecies;
  /** the road's views (`viewLimiter`), where no stem stands, and what they are looked at from (`roadViews`) */
  views: (x: number, z: number) => number;
  sights: ViewPoint[];
  /** does a stem at this foot (radius r) keep clear of the walls? */
  clear: (p: { x: number; y: number; z: number }, r: number) => boolean;
  /** what stands beside the road already: lamps, mirrors, signs, poles, lay-bys */
  keepOut: { x: number; z: number; r: number }[];
  /** the power line's (`PassPower.corridor`) */
  corridor?: (x: number, z: number) => boolean;
}

/** how high the leaves stay over the road at least (m): a railway car, the tallest that drives here, is 4.1 m high */
const OVER_LANE = 4.4;

/**
 * The trees that close over the road (quality ultra). On every photograph of a wooded pass thin stems lean out of the
 * bank and their crowns meet over the lanes; the forest's own trees stand 10.5 m from the centre line and more, and
 * the road was a cutting between two hedges under an open sky. One row of coppice along the closed stretches, dense
 * where the woods are (over a hundred metres and more), here and there a single stool elsewhere, with random numbers
 * of its own: no other plant moves. The model leans to its +Z side, which is turned to the road.
 */
export function plantOverhang(track: Track, terrain: TerrainData, opts: OverhangOptions): Planted[] {
  const out: Planted[] = [];
  const r = rng(4107), lf = terrain.landform, g = terrain.near, p = new THREE.Vector3();
  const { model } = opts.species, def = SPECIES[model.id];
  // how low each shape's leaves hang by how far they reach out to the front: bins of a metre from the stool
  const REACH = 9;
  const lowest = model.variants.map((v) => {
    const low = new Float32Array(REACH).fill(1e3), pos = v.lods[0]?.getAttribute('position'), veg = v.lods[0]?.getAttribute('veg');
    if (pos) for (let i = 0; i < pos.count; i++) {
      const z = Math.floor(pos.getZ(i));
      if (z >= 0 && z < REACH && (!veg || veg.getZ(i) > WOOD_ASIDE)) low[z] = Math.min(low[z], pos.getY(i));
    }
    return low;
  });
  const open = opts.sights.filter((v) => v.open);
  /** a crown whose lowest leaves are at `low`: does whoever looks out there still see the horizon under it? */
  const framed = (x: number, z: number, low: number) => open.every((v) => {
    const vx = x - v.x, vz = z - v.z, d = Math.hypot(vx, vz);
    if (d < 6 || d > 170 || low > v.y + VIEW_EYE + 0.02 * d) return true;
    const turn = (Math.atan2(vz, vx) / (2 * Math.PI) + 1) * VIEW_SECTORS, wide = (4 / d) * (VIEW_SECTORS / (2 * Math.PI));
    for (let q = Math.floor(turn - wide); q <= Math.floor(turn + wide); q++) {
      const k = (q + VIEW_SECTORS) % VIEW_SECTORS;
      if ((v.open >> k) & 1 && d < v.reach[k]) return false;
    }
    return true;
  });
  for (const side of [1, -1]) {
    let last = -1;
    let s = track.startS + 50 + r() * 6;
    while (s < track.finishS - 25) {
      const wood = noise2(s / 150 + 3.1, 8.7) + 0.45 * noise2(s / 70 - 6, side * 5.3);
      const dense = smoothstep(-0.4, 0, wood);
      const at = s;
      s += (30 - 24.5 * dense) * (0.65 + 0.7 * r());
      const i = clamp(Math.round(at), 0, track.count - 1);
      const u = r(), turn = (r() - 0.5) * 0.9, variant = Math.floor(r() * 4), age = r(), girth = 0.88 + r() * 0.28, tint = r(), seed = r(), more = r();
      if (track.zone[i] === 'bridge' || track.zone[i] === 'rockshed') continue;
      const edge = track.width[i] / 2 + SHOULDER;
      const stand = noise2(at / 23, side * 9.1);
      const scale = (def.scale[0] + (def.scale[1] - def.scale[0]) * clamp(0.5 + stand * 0.4 + (age - 0.5) * 0.8, 0, 1));
      track.pointAt(i, 0, p);
      const cx = p.x, cy = p.y, cz = p.z;
      for (let away = 2 + 2.6 * u; away < 8.5; away += 0.9) {
        track.pointAt(at, side * (edge + away), p);
        const x = p.x, z = p.z;
        // (a hairpin's other leg: its road is as near)
        if (terrain.roadDistAt(x, z) < edge + away - 0.7) break;
        const foot = rootingPoint(g, x, z);
        const above = foot.y - cy;
        if (above < -3.5) break;
        if (above > 11) break;
        if (foot.steep > 1.7 || (lf.waterLevel !== null && foot.y < lf.waterLevel + 1.5)) continue;
        if (foot.y > lf.treeLine - 25 || townWeight(terrain, x, z) > 0.1 || lf.flats?.some((q) => q.distance(x, z, 4) <= 4)) break;
        if (opts.keepOut.some((k) => (x - k.x) ** 2 + (z - k.z) ** 2 < (k.r + 1.2) ** 2) || opts.corridor?.(x, z)) continue;
        if (!opts.clear({ x, y: foot.y + 0.3, z }, 0.55)) continue;
        // no view is closed: none passes over its foot, and under the crown over the road one still looks out
        const long = Math.hypot(cx - x, cz - z), dx = (cx - x) / long, dz = (cz - z) / long;
        // (behind the face of a wall the stem would lean out through it: free for as far up as a wall reaches)
        if ([1.2, 2.1, 3, 3.9, 4.8, 5.7].some((h) => !opts.clear({ x: x + dx * h * 0.24, y: foot.y + h, z: z + dz * h * 0.24 }, 0.6))) continue;
        if (opts.views(x, z) !== Infinity || !framed(x + dx * 4, z + dz * 4, cy + OVER_LANE)) break;
        // the leaves stay over whoever drives under them: grown taller, another shape, or no tree here
        const passes = (v: number, k: number) => lowest[v % lowest.length].every((low, q) => (q + 1) * k < away - 0.4 || above + (low - 0.4) * k > OVER_LANE);
        // (never twice the same shape side by side: their stems bend alike)
        const shapes = [0, 1, 2, 3].map((q) => (variant + q) % 4).sort((a, b) => +(a === last) - +(b === last));
        let fit: number | undefined, size = scale;
        for (; size < 1.36 && fit === undefined; size += 0.08) fit = shapes.find((v) => passes(v, size));
        if (fit === undefined) continue;
        size = Math.max(scale, size - 0.08);
        out.push({
          species: 0, variant: (last = fit), x, y: foot.y - 0.42 * size - 0.12 * foot.steep, z,
          yaw: Math.atan2(dx, dz) + turn, scale: size, girth,
          tint: clamp(0.5 + noise2(x / 60, z / 60) * 0.6 + (tint - 0.5) * 0.7, 0, 1), nx: foot.nx, nz: foot.nz, seed,
          small: clamp(GROWN / (def.tall! * size), 1, 3.1), casts: true, order: edge + away,
        });
        break;
      }
      // (where the wood is thick a second stool stands close by the first)
      if (dense > 0.8 && more < 0.3) s = at + 2.2 + 1.4 * u;
    }
  }
  return out;
}

export interface CoverOptions {
  /** the autobahn's: where along / beside the road (+ = right) anything may go */
  accept?: (s: number, lateral: number) => boolean;
  rocks?: boolean;
  /** undergrowth per metre of road, relative (0: none) */
  undergrowth: number;
  style: CourseStyle;
  /** the road's views (`viewLimiter`): a bush on the valley side's verge stays under the eye */
  views?: (x: number, z: number) => number;
  /** thickets where no tree may stand (under a view, above the tree line), so far from the road (m; default 130, 0: none) */
  thickets?: number;
  /** a motorway's banks grown over in belts (quality ultra) */
  hedges?: boolean;
  /** with `hedges`: where along a motorway a wood comes up to it */
  wood?: (s: number) => boolean;
  /** low scrub on the cuttings and the open banks (quality high in part, ultra whole): the crowns that cover the ground (`canopyCover`) */
  banks?: Uint8Array;
  /** with `banks`: how much of it (1 = all; less: only on open slopes and along the crests, in fewer stands of fewer plants, each a little wider) */
  share?: number;
}

/** Moist swathes and dry breaks along the verge. The ground and its grass share this field. */
export function vergeGrowth(x: number, z: number) {
  return smoothstep(-0.34, 0.28, noise2(x / 13 + 5.6, z / 13 - 3.2) + 0.48 * noise2(x / 5.3 - 12, z / 5.3 + 4.6));
}

/**
 * Litter and shade under each crown, including the forest seen from across a valley.
 * A small byte grid written straight into surf.w. This can take every distant tree
 * without adding objects to either the live shadow map or the two directional bakes.
 */
export function canopyCover(g: TerrainData['near']) {
  const { nx, nz, cell, x0, z0 } = g;
  const cover = new Uint8Array(nx * nz);
  function add(px: number, pz: number, radius: number) {
    const x = (px - x0) / cell, z = (pz - z0) / cell;
    const r = radius * 1.65 / cell + 0.85;
    for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(nz - 1, z + r); j++) {
      for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(nx - 1, x + r); i++) {
        const d2 = ((i - x) ** 2 + (j - z) ** 2) / (r * r);
        if (d2 >= 1) continue;
        const k = j * nx + i;
        cover[k] += (255 - cover[k]) * smoothstep(1, 0.08, d2);
      }
    }
  }
  return { cover, add };
}

/**
 * The actual triangle under a root. The terrain's bilinear height can be several blade lengths
 * off the two triangles of a 4 m cell. PlaneGeometry splits it from (0,1) to (1,0).
 */
export function rootingPoint(g: TerrainData['near'], x: number, z: number) {
  const u = clamp((x - g.x0) / g.cell, 0, g.nx - 1), v = clamp((z - g.z0) / g.cell, 0, g.nz - 1);
  const i = Math.min(Math.floor(u), g.nx - 2), j = Math.min(Math.floor(v), g.nz - 2), a = j * g.nx + i;
  const fx = u - i, fz = v - j, h = g.heights;
  const b = h[a + 1], c = h[a + g.nx];
  const lower = fx + fz <= 1;
  const corner = lower ? h[a] : h[a + g.nx + 1];
  const dx = lower ? b - corner : corner - c, dz = lower ? c - corner : corner - b;
  const y = b + (fx - 1) * dx + fz * dz;
  const slope2 = dx * dx + dz * dz, len = Math.sqrt(slope2 + g.cell * g.cell);
  return { x, y, z, steep: Math.sqrt(slope2) / g.cell, nx: -dx / len, nz: -dz / len };
}

/**
 * Bushes and rocks along the road, and the undergrowth near it (grass at the edge, tall grass by the rails, ferns and
 * bamboo grass further in), placed in the road's own coordinates: `cover` and `under` index into `coverIds` / `underIds`.
 */
export function plantCover(
  track: Track,
  terrain: TerrainData,
  density: number,
  keepOut: { x: number; z: number; r: number }[],
  coverIds: string[],
  underIds: string[],
  opts: CoverOptions,
): { cover: Planted[]; under: Planted[] } {
  const cover: Planted[] = [], under: Planted[] = [];
  const lf = terrain.landform;
  const r = rng(77);
  const p = new THREE.Vector3();
  const touge = opts.style !== 'autobahn';
  const divided = !touge && track.design.formation;
  const ridge = touge && !!lf.features.turbines?.length;
  const hills = ridge || (touge && !!lf.flats?.length);

  /** the ground at a spot beside the road, or null where nothing grows */
  const spot = (s: number, lateral: number, tidyStart: boolean) => {
    const i = clamp(Math.round(s), 0, track.count - 1);
    if (track.zone[i] === 'bridge' || track.zone[i] === 'rockshed') return null;
    // keep the summit start area (garage, grid) tidy
    if (tidyStart && s < track.startS + 45 && Math.abs(lateral) < 16) return null;
    if (opts.accept && !opts.accept(s, lateral)) return null;
    track.pointAt(s, lateral, p);
    const x = p.x, z = p.z;
    if (lf.flats?.some((site) => site.distance(x, z, 0.5) <= 0.5)) return null;
    if (keepOut.some((k) => (x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r)) return null;
    const g = rootingPoint(terrain.near, x, z);
    if (Math.abs(g.y - p.y) > 14) return null;
    if (lf.waterLevel !== null && g.y < lf.waterLevel + 0.4) return null;
    return g;
  };
  type Spot = ReturnType<typeof rootingPoint>;
  const put = (list: Planted[], ids: string[], id: string, g: Spot, size: number, sink: number, casts = false, spread = 1, random = r) => {
    const species = ids.indexOf(id);
    if (species < 0) return;
    const def = SPECIES[id];
    let scale = (def.scale[0] + (def.scale[1] - def.scale[0]) * random()) * size;
    if (opts.views && def.tall) {
      // (a bush may stand a little higher in a view than a tree's top: it is at the road's edge, under the eye;
      // and what is lower than the eye is in nobody's way)
      const room = Math.max(UNDER_EYE, opts.views(g.x, g.z) + 0.1 - g.y) / def.tall;
      if (room < scale) scale = room * (0.7 + 0.3 * random());
    }
    const plant: Planted & { nx: number; nz: number } = {
      species,
      variant: Math.floor(random() * 8),
      x: g.x,
      y: g.y - sink * scale,
      z: g.z,
      nx: g.nx,
      nz: g.nz,
      yaw: random() * Math.PI * 2,
      scale,
      girth: id === 'kusa' ? 1 + random() * 0.45 : (0.85 + random() * 0.4) * spread,
      tint: clamp(0.5 + noise2(g.x / 40, g.z / 40) * 0.45 + (random() - 0.5) * 0.5, 0, 1),
      seed: random(),
      casts,
    };
    list.push(plant);
    return plant;
  };

  // bushes and rocks
  const count = Math.round((divided ? 2600 : 9000) * density * (track.length / 3300));
  for (let k = 0; k < count; k++) {
    const s = r() * track.length;
    const side = r() < 0.5 ? -1 : 1;
    const edge = track.width[clamp(Math.round(s), 0, track.count - 1)] / 2 + SHOULDER;
    const off = divided ? edge + ((side < 0 ? divided.left - 6 : 7.5) + r() * 6.5) : edge + 1.4 + r() ** 2 * 22;
    const g = spot(s, side * off, true);
    if (!g) continue;
    const rock = touge && (g.steep > 0.9 || r() < 0.18);
    // (how far from the road's edge: only the first rows' shadows are seen)
    const reach = off - track.width[clamp(Math.round(s), 0, track.count - 1)] / 2 - SHOULDER;
    if (divided) {
      // Short banks of scrub behind the wildlife fence, with gaps between
      // them. Keep the arable land clear beyond the verge.
      const patch = noise2(g.x / 44 + 3, g.z / 36 - 8);
      if (g.steep < 0.8 && patch > -0.08) {
        put(cover, coverIds, 'yabu', g, 0.49 + 0.48 * smoothstep(-0.08, 0.45, patch), 0.04 + g.steep * 0.12, reach < 8, 1.18);
      }
    } else if (rock) {
      if (opts.rocks === false) continue;
      // boulders are half buried, more so in a slope: on the cuttings they read as outcrops
      // Expose rock in bands across a cutting, with scrub in the sheltered
      // seams. Bury the isolated stones that would stand proud of a cliff.
      const face = hills ? smoothstep(0.7, 1.6, g.steep) : 0;
      const seam = face ? smoothstep(-0.35, 0.38, noise2((g.x + g.z) / 19, g.y / 7) - shelter(g.x, g.z) * 0.48) : 0;
      if (face > 0.7 && seam < 0.18) continue;
      const size = 1 + face * (seam * 1.1 - 0.8);
      const depth = 0.12 + Math.min(g.steep, 1.5) * 0.3 + face * Math.min(0.8, 0.16 * g.steep);
      const stone = put(cover, coverIds, 'iwa', g, size, depth, reach < 12);
      // Sink the small stones into the cut instead of leaving a string
      // of pebbles at the same height above a retaining wall.
      if (stone && face > 0.7) {
        const bed = soilPocket(g.x, g.y, g.z);
        if (bed > 0.71 || stone.scale < 0.48) {
          cover.pop();
          continue;
        }
        stone.y -= stone.scale * (0.13 + 0.38 * bed);
      }
      if (stone) stone.embed = (g.y - stone.y) / stone.scale;
    } else if (g.steep < 1.3) {
      const thicket = noise2(g.x / 55 + 3, g.z / 55 - 8) > 0.15;
      // (small at the road's edge: nothing reaches over the kerb)
      // (bamboo grass is the Japanese passes')
      put(cover, coverIds, thicket && r() < 0.7 && coverIds.includes('sasa') ? 'sasa' : 'yabu', g, clamp(reach / 3.5, 0.45, 1), 0.04 + g.steep * 0.12, reach < 8);
    }
  }

  // thickets where no tree may stand: under a view's line of sight and above the tree line the ground is not bare
  // (bamboo grass and low scrub, in patches; they are what makes a valley side read as overgrown from above)
  const reach = opts.thickets ?? 130;
  if (touge && reach > 0 && (opts.views || lf.treeLine < 1500)) {
    const grid = terrain.near;
    const gx1 = grid.x0 + (grid.nx - 1) * grid.cell, gz1 = grid.z0 + (grid.nz - 1) * grid.cell;
    const coast = lf === BAY;
    const cell = 3.3 / Math.sqrt(Math.max(density, 0.05));
    const proj = { index: 0, s: 0, lateral: 0, height: 0 } as ReturnType<Track['project']>;
    const thicket = (x: number, z: number, runner?: Planted) => {
      const d = terrain.roadDistAt(x, z);
      if (!(d < reach) || d < 8) return;
      const ground = rootingPoint(grid, x, z);
      const { y, steep } = ground;
      if (runner && (d < 14 || (!coast && steep < 0.86) || Math.abs(y - runner.y) > 1.5)) return;
      const above = y - (lf.treeLine + noise2(x / 90, z / 90) * 40);
      // Low, spreading scrub fills the seams between groups of trees.
      // At the verge keep the smaller, more closely spaced thickets.
      const ledge = hills && steep > 1.05 && steep < 3.2 && d > 14;
      const scrub = ledge || (ridge && above > -30 && d > 16);
      const patch = scrub ? shelter(x, z) : noise2(x / 19 + 60, z / 19 - 33) + noise2(x / 61, z / 61 + 7) * 0.6;
      if (patch < (ledge ? -0.05 : above > -30 ? 0.05 : -0.22)) return;
      const room = opts.views ? opts.views(x, z) - y : Infinity;
      // (where trees stand the forest floor is the undergrowth's)
      const fringe = lf.flats?.some((site) => site.distance(x, z, 75) < 75);
      if (room >= LOW + 2 && above < -30 && !fringe && !ledge) return;
      if (lf.waterLevel !== null && y < lf.waterLevel + 0.4) return;
      if (lf.flats?.some((site) => site.distance(x, z, 0.5) <= 0.5)) return;
      if (townWeight(terrain, x, z) > 0.2 || keepOut.some((k) => (x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r)) return;
      if (steep > 1.2 && !ledge) return;
      if (d < 26) {
        // by the road: not on its verge, its structures or the start's apron
        track.project(x, y, z, -1, proj);
        const i = clamp(Math.round(proj.s), 0, track.count - 1);
        if (ledge && y < track.pos[i * 3 + 1] + 4) return;
        if (track.zone[i] === 'bridge' || track.zone[i] === 'rockshed') return;
        if (Math.abs(proj.lateral) < track.width[i] / 2 + SHOULDER + 2.5) return;
        if (proj.s < track.startS + 45 && Math.abs(proj.lateral) < 16) return;
        if (opts.accept && !opts.accept(proj.s, proj.lateral)) return;
      }
      const low = (opts.views ? Math.max(UNDER_EYE, room + 0.1) : Infinity) < 1.5 || above > -10;
      // A runner has its own random stream. Placing a clump, or dropping
      // one on bare rock, must not move any later roadside grass.
      const pick = runner ? rng(runner.seed * 0x100000000) : r;
      const id = pick() < (low && !scrub ? 0.75 : 0.35) && coverIds.includes('sasa') ? 'sasa' : 'yabu';
      const growth = scrub ? smoothstep(-0.05, 0.45, patch) : 0;
      const size = scrub ? 0.54 + 0.56 * growth : id === 'yabu' && above > -30 ? 0.6 : 1;
      const bush = put(cover, coverIds, id, ground, runner ? size * 0.76 : size, 0.04 + steep * 0.12, false, 1 + growth * 0.5, pick);
      if (!bush || d < 14) return;
      if (coast) {
        // Open ground on the bay side. Let the bamboo form low mats
        // along the contours, separated by breaks in the grass.
        const spread = smoothstep(-0.16, 0.39, patch);
        bush.girth *= 1.05 + 0.69 * spread;
        bush.lean = 0.66;
        if (patch < -0.13 + 0.18 * bush.seed) cover.pop();
        else if (!runner && steep > 0.11 && spread > 0.66) return bush;
        return;
      }
      if (!hills || steep < 0.86) return;
      const bed = soilPocket(x, y, z) + 0.13 * patch;
      if (bed < 0.4 + 0.1 * smoothstep(1, 2.4, steep)) {
        cover.pop();
        return;
      }
      bush.lean = 0.73;
      bush.girth *= 1.2;
      if (!runner && bed > 0.64) return bush;
    };
    for (let z0 = grid.z0; z0 < gz1; z0 += cell) {
      for (let x0 = grid.x0; x0 < gx1; x0 += cell) {
        const bush = thicket(x0 + r() * cell, z0 + r() * cell);
        if (!bush) continue;
        // Spread along the contour. Check the new root against the same
        // road, graded sites, view limits and water as its parent.
        const span = coast ? (1.52 + 0.69 * bush.scale) / Math.hypot(bush.nx, bush.nz) : 0.83 + 0.91 * bush.scale;
        const step = (bush.seed < 0.5 ? 1 : -1) * span;
        thicket(bush.x + bush.nz * step, bush.z - bush.nx * step, bush);
      }
    }
  }

  // Grass spreads from runners. Scatter centres, then short, overlapping groups of shoots round
  // each one. Recheck the final positions against the road, structures, water and steep cuttings.
  const u = opts.undergrowth;
  if (u > 0 && underIds.length) {
    for (let s = 0; s < track.length; s += 1) {
      const edge = track.width[clamp(Math.round(s), 0, track.count - 1)] / 2 + SHOULDER;
      for (const side of [-1, 1]) {
        // Across a divided road only the outer few metres of the graded
        // strip are grass. From the car this bank needs fewer tufts.
        const opposite = divided && side < 0;
        const e0 = edge + (divided ? (opposite ? divided.left - 6.5 : 4.1) : 0.85);
        track.pointAt(s, side * (e0 + 2), p);
        const growth = vergeGrowth(p.x, p.z);
        // A ragged edge on the gravel, low mown grass first, then taller stands among it.
        const margin = 0.45 * (1 - growth);
        const clumps = divided ? (0.14 + growth * 0.96) * (opposite ? 0.32 : 1) : 1.9 + growth * 2.9;
        for (let k = Math.floor(clumps * u + r()); k > 0; k--) {
          const centre = s + r(), offset = margin + (5 - margin) * r();
          const spread = 0.36 + 0.49 * r();
          const size = 1 + 0.11 * growth + r() * 0.18;
          const count = 3 + Math.floor(r() * 3);
          for (let j = 0; j < count; j++) {
            const along = centre + (r() - 0.5) * spread * 2;
            const d = offset + (r() - 0.5) * spread * 1.55;
            if (d < 0 || along < 0 || along >= track.length) continue;
            const g = spot(along, side * (e0 + d), false);
            if (!g || g.steep > 1.25) continue;
            const tall = touge && d > 0.85 && g.steep < 0.6 && noise2(g.x / 17 + 40, g.z / 17) > 0.19 && r() < 0.56;
            if (tall) put(under, underIds, 'susuki', g, 1, 0.14 + g.steep * 0.08);
            else put(under, underIds, 'kusa', g, size * (0.86 + 0.14 * smoothstep(0, 1.5, d)), 0.04 + g.steep * 0.04);
          }
        }
        const at = (n: number, from: number, to: number, pow: number, pick: (g: Spot) => string | null) => {
          for (let k = Math.floor(n * u + r()); k > 0; k--) {
            const d = from + (to - from) * r() ** pow;
            const g = spot(s + r(), side * (e0 + d), false);
            if (!g || g.steep > 1.25) continue;
            const id = pick(g);
            if (id) put(under, underIds, id, g, 1, 0.065 + g.steep * 0.08);
          }
        };
        // further in: thinner, with ferns and bamboo grass where the forest begins
        if (opposite) continue;
        at(divided ? 2 : 7, 5, divided ? 10 : 17, 1.3, (g) => {
          if (!touge) return noise2(g.x / 30, g.z / 30 + 9) > 0.1 ? 'kusa' : null;
          const k = r();
          const thicket = noise2(g.x / 55 + 3, g.z / 55 - 8) > 0.15;
          return thicket && k < 0.5 ? 'sasa' : k < 0.45 ? 'kusa' : k < 0.85 ? 'shida' : 'sasa';
        });
        // the forest floor
        if (touge) at(3.5, 8, 34, 1, () => (r() < 0.65 ? 'shida' : 'sasa'));
      }
    }
  }
  if (opts.banks && touge) {
    // What has come up by itself on the cuttings and wherever else no tree stands: scrub and bamboo grass knee to chest
    // high, in clumps, closed in the hollows and along the foot, single on the steep. Without it a bank over a wall was a
    // sheet of ground texture. (Numbers of its own and last in the list: nothing else moves for it.)
    const grid = terrain.near, own = rng(4093), step = 5, crowns = opts.banks;
    const share = opts.share ?? 1, tries = Math.ceil(11 * share), wide = share < 1 ? 1.22 : 1;
    const proj = { index: 0, s: 0, lateral: 0, height: 0 } as ReturnType<Track['project']>;
    const gx1 = grid.x0 + (grid.nx - 1) * grid.cell, gz1 = grid.z0 + (grid.nz - 1) * grid.cell;
    const ends = roadBeyond(track, lf.ends).flatMap((b) => Array.from({ length: Math.ceil(b.count / 6) }, (_, k) => [b.pos[k * 18], b.pos[k * 18 + 2]]));
    for (let z0 = grid.z0; z0 < gz1 - step; z0 += step) {
      for (let x0 = grid.x0; x0 < gx1 - step; x0 += step) {
        const near = terrain.roadDistAt(x0 + step / 2, z0 + step / 2);
        if (!(near < BANK_REACH)) continue;
        // (beyond the course's ends no wall holds the cut the road goes on in: it is grown over from top to bottom)
        const wild = near < 30 && ends.some(([x, z]) => (x0 + step / 2 - x) ** 2 + (z0 + step / 2 - z) ** 2 < 900);
        for (let n = 0; n < tries; n++) {
          const x = x0 + own() * step, z = z0 + own() * step, dice = own();
          const d = terrain.roadDistAt(x, z);
          if (!(d > 6 && d < BANK_REACH)) continue;
          const q = rootingPoint(grid, x, z);
          let room = Infinity;
          // (more of it on the steep, where the ground between is seen from the side of the road straight on)
          if (q.steep > 2.3 || (n > 7 && q.steep < 0.7 && (d > 48 || ridge))) continue;
          const shade = crowns[Math.round((z - grid.z0) / grid.cell) * grid.nx + Math.round((x - grid.x0) / grid.cell)];
          // (on a steep cutting the crowns that cover a place on the map stand high over it)
          // (and beside the road the light comes in from the side: a wood's edge closes down to the ground, or its floor lies open)
          const mantle = ridge || share < 1 ? 0 : smoothstep(19, 12, d);
          // (and a hillside that rises from the road is looked at straight on under its crowns, where the light comes in from the road's open side)
          const bared = shade > 70 && !ridge && share === 1 && d < 95 && q.steep > 0.3;
          const floor = bared ? smoothstep(1.2, 4, terrain.roadDistAt(x - q.nx / q.steep * 6, z - q.nz / q.steep * 6) - d) * smoothstep(0.3, 0.46, q.steep) * smoothstep(95, 70, d) : 0;
          if (shade > 70 + 215 * Math.max(smoothstep(0.85, 1.35, q.steep), mantle, 0.87 * floor)) continue;
          // level ground is the thickets' (above), but what no tree shades and nobody mows is no lawn either: it closes too, in
          // lower and looser stands (not the grassland over the tree line). As far as the driver looks into it, it and the gentle
          // banks are fields of bamboo grass (笹原): single plants a step or two apart on smooth green were a park's lawn
          const level = q.steep < 0.28, field = ridge || share < 1 ? 0 : smoothstep(48, 34, d) * smoothstep(0.95, 0.65, q.steep);
          if (level && (ridge || share < 1 || shade > 24 + 231 * mantle)) continue;
          if (lf.waterLevel !== null && q.y < lf.waterLevel + 0.4) continue;
          // (the brow over a wall or a kerb gets the road's light and no mower: closed nearly everywhere, by what creeps)
          const brow = ridge || level ? 0 : wild ? smoothstep(22, 13, d) * smoothstep(2.3, 1.75, q.steep) : smoothstep(17, 11, d) * smoothstep(1.9, 1.3, q.steep);
          const bare = smoothstep(0.3, 0.95, q.steep);
          let grown = Math.max(stand(x, q.y, z, bare, smoothstep(1.05, 1.75, q.steep)), brow * (0.62 + 0.3 * noise2(x / 6 + 5, z / 6 - 23)));
          // (a part of it is fewer stands, not fewer plants in each: thinned one by one it was a slope of dots)
          if (share < 1) grown *= smoothstep(0.32, 0.62, grown);
          if (dice > grown * (level ? 0.62 : 0.94 - 0.16 * bare + 0.3 * brow) + 0.34 * field || grown < 0.34 * bare) continue;
          if (lf.flats?.some((site) => site.distance(x, z, 0.5) <= 0.5)) continue;
          if (townWeight(terrain, x, z) > 0.2 || keepOut.some((k) => (x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r)) continue;
          if (d < 26) {
            track.project(x, q.y, z, -1, proj);
            const i = clamp(Math.round(proj.s), 0, track.count - 1);
            if (track.zone[i] === 'bridge' || track.zone[i] === 'rockshed') continue;
            // (before the start and past the finish the road goes on round a bend, without walls: there the way to its middle counts)
            const beyond = !!lf.ends && (proj.s <= 0 || proj.s >= track.length);
            room = (beyond ? d : Math.abs(proj.lateral)) - track.width[i] / 2 - SHOULDER - 1.55;
            if (room < 0.15) continue;
            // (the start's apron is kept clear, the bank beside it is not: everybody stands before it in the garage and on the grid)
            if (q.steep < 0.5 && proj.s < track.startS + 45 && Math.abs(proj.lateral) < 16) continue;
            if (!beyond && opts.accept && !opts.accept(proj.s, proj.lateral)) continue;
          }
          // Creepers close over what is steep, bushes stand up out of them. (Bamboo grass stays at its own size, on gentler
          // ground: drawn half as large again on a cutting its leaves were half a metre long, a slope full of palms.)
          // (each in stands of its own, ten to twenty metres across: one mixture all over was a lawn)
          const kind = own(), vines = 0.12 + 0.5 * bare + 0.3 * brow + 0.62 * noise2(x / 15 + 61, z / 15 + q.y / 13 - 7), creeper = kind < vines, mat = !creeper && kind > 1 - 0.42 * (1 - 0.85 * bare) - 0.42 * field;
          if (creeper) {
            const patch = put(cover, coverIds, 'kuzu', q, (0.62 + 0.52 * grown) * (0.86 + 0.28 * own()), 0.05, false, (1.05 + 0.25 * bare) * wide, own);
            // (its runners reach the coping and hang over it by a hand, not through the wall and across the lane)
            const reach = patch ? CREEPER * patch.scale * patch.girth! : 0;
            if (patch && reach > room) patch.scale *= room / reach;
            if (patch && patch.scale < 0.22) cover.pop();
            continue;
          }
          const size = mat ? 0.5 + 0.2 * grown : (0.38 + (0.42 + 0.26 * bare) * grown * (0.7 + 0.6 * dice)) * (level ? 0.8 : 1);
          const bush = put(cover, coverIds, mat ? 'sasa' : 'yabu', q, size, 0.05 + q.steep * 0.1, false, (mat ? 1.15 : 1.3) * wide, own);
          if (bush) bush.lean = 0.7;
        }
      }
    }
  }
  if (opts.banks && touge && !ridge) crestThickets(terrain, opts.banks, (g, size, own) => {
    if (keepOut.some((k) => (g.x - k.x) ** 2 + (g.z - k.z) ** 2 < k.r * k.r)) return;
    const bush = put(cover, coverIds, 'yabu', g, size, 0.1 + g.steep * 0.1, false, 1.25, own);
    if (bush) bush.lean = 0.35;
  });
  if (opts.hedges && divided) {
    // Between the mown strip and the fields a motorway's bank is left to itself: blackthorn, hazel and young ash in belts
    // as long as a train, man high in the middle and knee high along the edge. (Numbers of its own, last in the list.)
    const own = rng(7411);
    for (let s = 0; s < track.length; s += 1.1) {
      for (const side of [1, -1]) {
        const along = s + own() * 1.1, across = own(), dice = own();
        const edge = track.width[clamp(Math.round(s), 0, track.count - 1)] / 2 + SHOULDER;
        const off = edge + (side < 0 ? divided.left - 4.2 + across * 7.5 : 8.6 + across * 7.8);
        const g = spot(along, side * off, true);
        if (!g || g.steep > 1.1) continue;
        const belt = smoothstep(-0.2, 0.34, noise2(along / 74 + side * 31, side * 9.7) + 0.4 * noise2(g.x / 13 - 50, g.z / 13 + 8));
        const middle = 1 - Math.abs(across * 2 - 1);
        if (dice > belt * (0.35 + 0.65 * smoothstep(0, 0.4, middle))) continue;
        put(cover, coverIds, 'yabu', g, 0.42 + 0.6 * belt * smoothstep(0, 0.7, middle) + 0.16 * own(), 0.06 + g.steep * 0.12, false, 1.15, own);
      }
    }
    // Behind it, on the banks and under the first rows of a wood, what no mower reaches: bramble and young beech, closed along
    // the edge where the light comes in, thinner inside. Between the trunks one saw a lawn there.
    for (let s = 0; s < track.length; s += 1) {
      const edge = track.width[clamp(Math.round(s), 0, track.count - 1)] / 2 + SHOULDER, wood = !!opts.wood?.(s);
      for (const side of [1, -1]) {
        for (let n = 0; n < (wood ? 9 : 5); n++) {
          const along = s + own(), deep = own() ** 1.4, dice = own(), size = own();
          // (across the other carriageway it begins at the mown strip itself: its bank is looked at straight on)
          const off = edge + (side < 0 ? divided.left - 3.5 : 14) + deep * 30;
          const g = spot(along, side * off, true);
          if (!g || g.steep > 1.4 || (g.steep < 0.24 && (!wood || (side < 0 && off < edge + divided.left + 1.5)))) continue;
          const patch = noise2(g.x / 9.7 - 31, g.z / 9.7 + 14) + 0.5 * noise2(g.x / 27 + 3, g.z / 27);
          const grown = smoothstep(-0.5 + 0.3 * deep, 0.05 + 0.25 * deep, patch);
          if (dice > grown * (wood ? 0.95 : 0.8)) continue;
          // (bramble along the ground, the bushes up out of it)
          if (own() < 0.55) put(cover, coverIds, 'kuzu', g, 0.6 + 0.5 * grown * size, 0.05, false, 1.1, own);
          else put(cover, coverIds, 'yabu', g, 0.2 + 0.34 * size + 0.3 * grown * smoothstep(-0.1, 0.6, patch), 0.06 + g.steep * 0.12, false, 1.45, own);
        }
      }
    }
  }
  return { cover, under };
}

/**
 * Where a wood ends against the sky as the driver sees it, light comes in from behind and its young trees and bushes close the edge: on photographs no
 * bright line shows under the crowns of a ridge. Ours, bare under its trees as a wood is inside, was a single row of stems along a crest. `crowns`: `canopyCover`.
 * (Numbers of its own: nothing else moves for it.)
 */
export function crestThickets(terrain: TerrainData, crowns: Uint8Array, plant: (g: ReturnType<typeof rootingPoint>, size: number, own: () => number) => void) {
  const grid = terrain.near, own = rng(9173), grow = rng(5521), step = 4, eye = 1.2;
  for (let z0 = grid.z0 + 12; z0 < grid.z0 + (grid.nz - 1) * grid.cell - 16; z0 += step) {
    for (let x0 = grid.x0 + 12; x0 < grid.x0 + (grid.nx - 1) * grid.cell - 16; x0 += step) {
      const d = terrain.roadDistAt(x0, z0);
      if (!(d > 16 && d < BANK_REACH) || crowns[Math.round((z0 - grid.z0) / grid.cell) * grid.nx + Math.round((x0 - grid.x0) / grid.cell)] < 40) continue;
      const gx = terrain.roadDistAt(x0 + 4, z0) - terrain.roadDistAt(x0 - 4, z0), gz = terrain.roadDistAt(x0, z0 + 4) - terrain.roadDistAt(x0, z0 - 4), l = Math.hypot(gx, gz);
      if (l < 4) continue;
      const ux = gx / l, uz = gz / l, road = terrain.heightAt(x0 - ux * d, z0 - uz * d) + eye;
      // how high over the road's horizon the ground stands here, a few steps before and behind
      const up = (t: number) => (terrain.heightAt(x0 + ux * t, z0 + uz * t) - road) / (d + t), here = up(0);
      if (here < 0.12 || up(-9) > here || up(5) > here || up(11) > here) continue;
      for (let n = 0; n < 3; n++) {
        const g = rootingPoint(grid, x0 + (own() - 0.5) * step, z0 + (own() - 0.5) * step), size = 0.8 + 0.7 * own() ** 1.5;
        if (own() < 0.85 && g.steep < 1.6) plant(g, size, grow);
      }
    }
  }
}

/**
 * How closed the scrub of a bank is at a place, 0 … 1 (`bare`: how steep it is there). On a steep face it holds on in stands with
 * earth between them, not one by one all over: a slope dotted with single bushes is a slope somebody has planted. Where it is
 * `sheer`, rock, they keep to its ledges and seams.
 */
function stand(x: number, y: number, z: number, bare: number, sheer = 0) {
  const patch = noise2(x / 11.3 + 21, z / 11.3 - 40) + 0.55 * noise2(x / 31 - 9, z / 31 + y / 23);
  const pocket = patch + 0.3 * (soilPocket(x, y, z) - 0.75) + 0.34 * bare * noise2(x / 4.3 - 17, z / 4.3 + y / 5.1);
  return smoothstep(-0.42 - 0.02 * bare + 0.42 * sheer, 0.5 - 0.66 * bare + 0.42 * sheer, pocket);
}

/**
 * What was sown one by one on a cutting (quality ultra, after the planting: nothing else moves). What lies loose on a steep face
 * has come down from it: a few stones rest in the hollows, sunk to the shoulders; one by one all over the slope they looked
 * thrown there. And a bush stands with others or not at all (`stand`).
 */
export function settleStones(cover: Planted[], stone: number, near: TerrainData['near']) {
  return cover.filter((p) => {
    const g = rootingPoint(near, p.x, p.z), face = smoothstep(0.55, 0.9, g.steep);
    if (!face) return true;
    if (p.species !== stone) return stand(p.x, g.y, p.z, smoothstep(0.3, 0.95, g.steep)) > 0.34 * face;
    if (noise2(p.x / 9.1 + 4, p.z / 9.1 + g.y / 6.7) < 0.24 * face) return false;
    p.y -= 0.24 * face * p.scale;
    if (p.embed !== undefined) p.embed += 0.24 * face;
    return true;
  });
}

/** m from the road: how far the banks are given scrub of their own (`CoverOptions.banks`) */
const BANK_REACH = 150;
/** m: how far the longest runners of a patch of creepers go from its middle, at scale 1 */
const CREEPER = 2.45;
