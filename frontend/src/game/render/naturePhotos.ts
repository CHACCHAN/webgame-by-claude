import { cameraWorldMatrix, cos, cross, dFdx, dFdy, exp2, float, floor, fract, mix, normalize, positionView, sign, sin, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import type { CourseInfo } from '../track/courses';
import { RIDGE } from '../track/landforms';
import { gpuRoom } from './gpuRoom';
import { grain } from './grain';
import { numbers } from './litter';
import type { GameRenderer } from './RenderHost';
import { sceneTextureBias } from './sceneUpscale';
import { SurfaceArray } from './surfaceArray';
import { HEIGHT_FLOOR } from './surfaceTextures';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';

/**
 * The photographed grounds of the mountain roads and the motorway (quality ultra): asphalts, a wood's floor, banks, stones
 * and rock in one array (`surfaceArray.ts`; recipe tools/surfaces/nature.json, CC0, docs/ASSETS.md), laid without a
 * repeat one could see. Three things make a photograph of two metres cover a mountain:
 *  - **It is laid in patches.** The plane is cut into hexagonal cells a little smaller than the picture; every cell shows the
 *    picture from another place and turned another way, and between two cells the higher surface wins. Each pixel takes ONE
 *    of the three cells round it, by chance near a border (`grain`: the anti-aliasing over time averages it), so a surface
 *    costs one read of its colour and one of its shape, as much as laid plainly.
 *  - **Which picture** is a number per pixel too: needles, leaves, moss, twigs … change from patch to patch at no cost.
 *  - The slow stains are divided out of the pictures (`flat` in the recipe); the land's own come from `macro`.
 */
export type NatureLayer =
  | 'asphalt' | 'asphaltNew' | 'asphaltOld' | 'needles' | 'leaves' | 'mossFloor' | 'twigs' | 'bank' | 'stony' | 'gravel' | 'grass'
  | 'rockMossy' | 'rock' | 'strata' | 'crag' | 'farTurf' | 'farRocks' | 'farCrags' | 'farCanopy' | 'farCedar' | 'barkPine' | 'barkCedar' | 'barkBeech' | 'cast' | 'sprayed' | 'slab';

/** what a course lays out of them: an airfield wants three, the roads through the land all the others */
const FIELD: readonly NatureLayer[] = ['asphalt', 'asphaltOld', 'slab'];
const LAND: readonly NatureLayer[] = [
  'asphalt', 'asphaltNew', 'asphaltOld', 'needles', 'leaves', 'mossFloor', 'twigs', 'bank', 'stony', 'gravel', 'grass', 'rockMossy', 'rock', 'strata',
  'crag', 'farTurf', 'farRocks', 'farCrags', 'farCanopy', 'farCedar', 'barkPine', 'barkCedar', 'barkBeech', 'cast', 'sprayed',
];
export const NATURE_LAYERS = { field: FIELD, land: LAND } as const;
type Kit = keyof typeof NATURE_LAYERS;

/** … of which one course shows these (`terrainMaterial.ts`): farmland has no cliffs and no wood of its own, only a ridge has bare crags. The others come with the course that wants them. */
const NOT_ON: Record<'fields' | 'ridge' | 'hills', readonly NatureLayer[]> = {
  fields: ['mossFloor', 'twigs', 'bank', 'rockMossy', 'rock', 'strata', 'crag', 'farTurf', 'farRocks', 'farCrags', 'farCanopy', 'farCedar', 'barkCedar', 'sprayed'],
  ridge: ['farRocks'],
  hills: ['strata', 'crag', 'farCrags'],
};
export function natureLayersOf(course: Pick<CourseInfo, 'style' | 'landform'>): readonly NatureLayer[] {
  if (course.style === 'airbase') return FIELD;
  const without = NOT_ON[course.style === 'autobahn' ? 'fields' : course.landform === RIDGE ? 'ridge' : 'hills'];
  return LAND.filter((l) => !without.includes(l));
}

let photos: SurfaceArray | null = null, turn = 0;
const kits = new Map<Kit, SurfaceArray>(), coming = new Map<Kit, Promise<void>>();

const kitOf = (course: Pick<CourseInfo, 'style'>): Kit | null => (course.style === 'airbase' ? 'field' : course.style === 'touge' || course.style === 'autobahn' ? 'land' : null);

/**
 * Those of a course, before its materials are made (`naturePhotos()` is then this course's). Each picture is fetched once a session;
 * without them (another quality, a card without the room, a failed load) the ground keeps its old layers.
 */
export function loadNaturePhotos(renderer: GameRenderer, course: CourseInfo, detail: number): Promise<void> | null {
  photos = null;
  const mine = ++turn;
  const kit = detail >= 3 && gpuRoom.textures > 16 ? kitOf(course) : null;
  if (!kit) return null;
  const here = kits.get(kit), wanted = natureLayersOf(course);
  if (here && wanted.every((l) => here.has(l))) {
    photos = here;
    return null;
  }
  // (one after the other: what another course has asked for is on its way into the same array)
  const load = (coming.get(kit) ?? Promise.resolve())
    .then(async () => {
      const there = kits.get(kit);
      if (there) return there.more(wanted);
      const made = await SurfaceArray.load(renderer, 'nature', 1024, NATURE_LAYERS[kit], undefined, wanted);
      made.upload();
      kits.set(kit, made);
    })
    .catch((e: unknown) => console.warn('the photographed grounds did not come:', e))
    .finally(() => coming.get(kit) === load && coming.delete(kit));
  coming.set(kit, load);
  return load.then(() => {
    // (another course may have been asked for meanwhile)
    const a = kits.get(kit);
    if (mine === turn) photos = a && wanted.every((l) => a.has(l)) ? a : null;
  });
}

export const naturePhotos = () => photos;

type Sampled = { depth(layer: unknown): { grad(x: Vec2, y: Vec2): Vec4 } };

export interface Photo {
  colour: Vec3;
  /** 0 … 1 */
  height: Float;
  /** the normal's x and y along `at`'s axes */
  slope: Vec2;
  rough: Float;
  /** how open its pores are to the sky */
  open: Float;
}

/** one of the array's pictures as TSL sees it: its number and how wide it is */
export function layerOf(name: NatureLayer): { index: number; metres: number; mean: [number, number, number]; rough: number } {
  const a = photos!, index = a.at(name), l = a.layers[index];
  if (!a.has(name)) console.warn(`${name} is shown but not among the pictures of this course (natureLayersOf)`);
  return { index, metres: l.metres, mean: l.mean, rough: l.rough };
}
/** … a rock where this course has its picture; elsewhere the one its own cliffs are of (`other`), brought to the first one's colour by `tint` */
export function rockOf(name: NatureLayer, other: NatureLayer): { index: number; metres: number; tint: [number, number, number] } {
  const a = photos!, wanted = a.layers[a.at(name)].mean, here = layerOf(a.has(name) ? name : other);
  return { index: here.index, metres: here.metres, tint: [0, 1, 2].map((k) => wanted[k] / here.mean[k]) as [number, number, number] };
}

/**
 * The picture `layer` (its number; may differ from pixel to pixel) laid over the metres `at`, `metres` wide.
 * `turn`: how far the patches are turned, as a share of a whole turn (1: any way; rock with beds stays nearly upright);
 * `cells`: patches a picture's width; `along`, `down`: what `at` changes by from pixel to pixel, where it jumps; `finer`: from
 * how many mips finer than the picture asks for it is read (what stands far off, where the frames are gathered over time).
 */
export function photo(at: Vec2, layer: Float, metres: Float, { turn = 1, cells = 1.35, along = dFdx(at) as Vec2, down = dFdy(at) as Vec2, finer }: { turn?: number; cells?: number; along?: Vec2; down?: Vec2; finer?: Float } = {}): Photo {
  const a = photos!;
  const tile = at.div(metres).toVar();
  // the three corners of the triangle the place lies in, and how near it is to each
  const p = tile.mul(cells);
  const skew = vec2(p.x.sub(p.y.mul(0.57735)), p.y.mul(1.1547)).toVar();
  const base = floor(skew).toVar(), f = fract(skew).toVar();
  const upper = step(1, f.x.add(f.y)).toVar();
  const lower = float(1).sub(upper);
  const w0 = mix(float(1).sub(f.x).sub(f.y), f.x.add(f.y).sub(1), upper), w1 = mix(f.x, float(1).sub(f.x), upper), w2 = mix(f.y, float(1).sub(f.y), upper);
  const sharp = (w: Float) => w.mul(w).mul(w).mul(w).mul(w).mul(w) as Float;
  const s0 = sharp(w0 as Float).toVar(), s1 = sharp(w1 as Float).toVar(), s2 = sharp(w2 as Float);
  const dice = grain().mul(s0.add(s1).add(s2)).toVar();
  const first = step(dice, s0).toVar(), second = float(1).sub(first).mul(step(dice, s0.add(s1))).toVar(), third = float(1).sub(first).sub(second);
  const corner = base.add(vec2(upper, upper).mul(first)).add(vec2(lower, upper).mul(1).mul(second)).add(vec2(upper, lower).mul(third));
  const n = numbers(corner.add(17.3) as Vec2).toVar();
  const angle = n.z.sub(turn < 1 ? 0.5 : 0).mul(6.28319 * turn).toVar();
  const c = cos(angle).toVar(), s = sin(angle).toVar();
  const go = (v: Vec2) => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c))) as Vec2;
  const back = (v: Vec2) => vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s))) as Vec2;
  const place = go(tile as Vec2).add(n.xy).toVar();
  const fine = exp2(finer ? sceneTextureBias.sub(finer) : sceneTextureBias).div(metres).toVar();
  const dx = go(along.mul(fine) as Vec2).toVar(), dy = go(down.mul(fine) as Vec2).toVar();
  const read = (t: typeof a.colour) => (texture(t, place) as unknown as Sampled).depth(layer.add(0.5).floor().toInt()).grad(dx as Vec2, dy as Vec2).toVar() as unknown as Vec4;
  const colour = read(a.colour), shape = read(a.surface);
  return {
    colour: colour.rgb as unknown as Vec3,
    height: colour.a.sub(HEIGHT_FLOOR).div(1 - HEIGHT_FLOOR) as Float,
    slope: back(shape.xy.mul(2).sub(1) as Vec2),
    rough: shape.z as unknown as Float,
    open: shape.w as unknown as Float,
  };
}

/**
 * Concrete from a photograph on a face whose `at` is in metres (v up): its colour, height and tangent normal (0 … 1, for
 * `normalMap`). Formwork and the way a mortar was sprayed stay upright.
 */
export function photoConcrete(at: Vec2, name: 'cast' | 'sprayed' | 'slab', bend = 1): { colour: Vec3; mean: Vec3; height: Float; normal: Vec3; rough: Float } {
  const l = layerOf(name), p = photo(at, float(l.index), float(l.metres), { turn: 0.03, cells: 1.15 });
  return { colour: p.colour.mul(p.open.mul(0.4).add(0.6)) as unknown as Vec3, mean: vec3(...l.mean) as unknown as Vec3, height: p.height, normal: vec3(p.slope.mul(0.5 * bend).add(0.5), 1) as unknown as Vec3, rough: p.rough };
}

/** one of the pictures over the metres `at`, with its mean colour */
export function photoOf(name: NatureLayer, at: Vec2, options: Parameters<typeof photo>[3] = {}): Photo & { mean: Vec3 } {
  const l = layerOf(name);
  return { ...photo(at, float(l.index), float(l.metres), options), mean: vec3(...l.mean) as unknown as Vec3 };
}

/** (a step from pixel to pixel in the world, from view space: in the world's own coordinates it drowns in the rounding) */
const worldStep = (v: Vec3) => cameraWorldMatrix.mul(vec4(v, 0)).xyz as unknown as Vec3;
/** `along` and `down` for a picture on level ground laid by the world's x and z */
export const levelSteps = () => ({ along: worldStep(dFdx(positionView) as unknown as Vec3).xz as unknown as Vec2, down: worldStep(dFdy(positionView) as unknown as Vec3).xz as unknown as Vec2 });

/** another number 0 … 1 of the same pixel, as good as unrelated to `grain()` */
export const dice = (k: number): Float => fract(grain().mul(7.137 + k * 4.719).add(k * 0.3719)) as Float;

/**
 * The same over land of any slope: seen from above where it is gentle, from its sides where it is steep (`steep` 0 … 1 says
 * how soon), one of the three per pixel by chance where they meet, so that nothing is stretched and nothing read twice.
 * Gives the photo with the world's normal bent by it (`bend` × its slopes); `P`, `N`: the place and the land's own normal.
 */
export function photoOnLand(P: Vec3, N: Vec3, layer: Float, metres: Float, options: { turn?: number; cells?: number; steep?: number; bend?: Float; k?: number; finer?: Float }): Photo & { normal: Vec3 } {
  const { steep = 1, bend = float(1), k = 0 } = options;
  // (by the triangle's own lie: where a cliff meets the gentle land above it, the corners' normals say "gentle" half way down
  // the face, and the picture laid from above ran down the ribs in streaks)
  const along = worldStep(dFdx(positionView) as unknown as Vec3).toVar(), down = worldStep(dFdy(positionView) as unknown as Vec3).toVar();
  const own = cross(along, down).toVar(), face = mix(N.abs(), own.abs().div(own.length().max(1e-12)), 0.75);
  // (a narrow seam: where two views share a wide band by chance, their mean is neither, but a smear)
  const w = vec3(face.x.mul(steep), face.y, face.z.mul(steep)).pow(14).toVar();
  const d = dice(k).mul(w.x.add(w.y).add(w.z)).toVar();
  const top = step(d, w.y).toVar(), sideX = float(1).sub(top).mul(step(d, w.y.add(w.x))).toVar(), sideZ = float(1).sub(top).sub(sideX).toVar();
  const sx = sign(N.x), sz = sign(N.z);
  // (a side view's u runs along the wall, mirrored with the side it faces, its v upwards)
  const flat = (v: Vec3) => v.xz.mul(top).add(vec2(v.z.mul(sx).negate(), v.y).mul(sideX)).add(vec2(v.x.mul(sz), v.y).mul(sideZ)) as Vec2;
  const p = photo(flat(P).toVar() as Vec2, layer, metres, { ...options, along: flat(along), down: flat(down) });
  const n = p.slope.mul(bend).toVar();
  const out = vec3(n.x.mul(top.add(sideZ.mul(sz))), n.y.mul(sideX.add(sideZ)), n.y.mul(top).sub(n.x.mul(sx).mul(sideX)));
  return { ...p, normal: normalize(N.add(out)) as unknown as Vec3 };
}
