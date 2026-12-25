import { cameraWorldMatrix, cos, dFdx, dFdy, exp2, float, floor, fract, mix, normalize, positionView, sign, sin, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import type { CourseInfo } from '../track/courses';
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
  | 'rockMossy' | 'rock' | 'strata' | 'crag' | 'farTurf' | 'farRocks' | 'farCrags';

let photos: SurfaceArray | null = null, coming: Promise<void> | null = null;

/** the courses and qualities that show them */
const wanted = (course: CourseInfo, detail: number) => detail >= 3 && (course.style === 'touge' || course.style === 'autobahn') && gpuRoom.textures > 16;

/** Fetched once for all courses; without them (a failed load, a card without the room) the ground keeps its old layers. */
export function loadNaturePhotos(renderer: GameRenderer, course: CourseInfo, detail: number): Promise<void> | null {
  if (!wanted(course, detail) || photos) return null;
  coming ??= SurfaceArray.load(renderer, 'nature', 1024)
    .then((a) => {
      a.upload();
      photos = a;
    })
    .catch((e: unknown) => {
      coming = null;
      console.warn('the photographed grounds did not come:', e);
    });
  return coming;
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
  return { index, metres: l.metres, mean: l.mean, rough: l.rough };
}

/**
 * The picture `layer` (its number; may differ from pixel to pixel) laid over the metres `at`, `metres` wide.
 * `turn`: how far the patches are turned, as a share of a whole turn (1: any way; rock with beds stays nearly upright);
 * `cells`: patches a picture's width; `along`, `down`: what `at` changes by from pixel to pixel, where it jumps.
 */
export function photo(at: Vec2, layer: Float, metres: Float, { turn = 1, cells = 1.35, along = dFdx(at) as Vec2, down = dFdy(at) as Vec2 }: { turn?: number; cells?: number; along?: Vec2; down?: Vec2 } = {}): Photo {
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
  const fine = exp2(sceneTextureBias).div(metres).toVar();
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

/** another number 0 … 1 of the same pixel, as good as unrelated to `grain()` */
export const dice = (k: number): Float => fract(grain().mul(7.137 + k * 4.719).add(k * 0.3719)) as Float;

/**
 * The same over land of any slope: seen from above where it is gentle, from its sides where it is steep (`steep` 0 … 1 says
 * how soon), one of the three per pixel by chance where they meet, so that nothing is stretched and nothing read twice.
 * Gives the photo with the world's normal bent by it (`bend` × its slopes); `P`, `N`: the place and the land's own normal.
 */
export function photoOnLand(P: Vec3, N: Vec3, layer: Float, metres: Float, options: { turn?: number; cells?: number; steep?: number; bend?: Float; k?: number }): Photo & { normal: Vec3 } {
  const { steep = 1, bend = float(1), k = 0 } = options;
  const w = vec3(N.x.abs().mul(steep), N.y.abs(), N.z.abs().mul(steep)).pow(6).toVar();
  const d = dice(k).mul(w.x.add(w.y).add(w.z)).toVar();
  const top = step(d, w.y).toVar(), sideX = float(1).sub(top).mul(step(d, w.y.add(w.x))).toVar(), sideZ = float(1).sub(top).sub(sideX).toVar();
  const sx = sign(N.x), sz = sign(N.z);
  // (a side view's u runs along the wall, mirrored with the side it faces, its v upwards)
  const flat = (v: Vec3) => v.xz.mul(top).add(vec2(v.z.mul(sx).negate(), v.y).mul(sideX)).add(vec2(v.x.mul(sz), v.y).mul(sideZ)) as Vec2;
  // (the steps from pixel to pixel in view space: in the world's coordinates they drown in the rounding)
  const step3 = (v: Vec3) => cameraWorldMatrix.mul(vec4(v, 0)).xyz as unknown as Vec3;
  const p = photo(flat(P).toVar() as Vec2, layer, metres, { ...options, along: flat(step3(dFdx(positionView) as unknown as Vec3).toVar()), down: flat(step3(dFdy(positionView) as unknown as Vec3).toVar()) });
  const n = p.slope.mul(bend).toVar();
  const out = vec3(n.x.mul(top.add(sideZ.mul(sz))), n.y.mul(sideX.add(sideZ)), n.y.mul(top).sub(n.x.mul(sx).mul(sideX)));
  return { ...p, normal: normalize(N.add(out)) as unknown as Vec3 };
}
