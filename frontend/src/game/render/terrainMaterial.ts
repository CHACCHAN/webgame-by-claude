import { MeshStandardNodeMaterial, Vector2 } from 'three/webgpu';
import {
  abs, attribute, bumpMap, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, fract, fwidth, max, mix, normalWorldGeometry, normalize, positionView,
  positionWorld, pow, sign, smoothstep, step, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { distantAir, shadedBefore } from './farAir';
import { gathering } from './grain';
import { SoilMaterial } from './dielectric';
import { HEIGHT_FLOOR, layerTexture, type LayerName } from './surfaceTextures';
import { dice, layerOf, naturePhotos, photoOnLand, type NatureLayer } from './naturePhotos';
import { SKY } from './sky';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';
import { BANK_SEAMS } from './vegetationPlantingBank';
import { wetness } from './weather';

/**
 * The ground's material: it knows what the ground is. Rock on steep faces (textured from the sides, so nothing
 * stretches), the forest's floor under the trees, moss and grass on gentle open ground, gravel and dirt along the
 * road, sand at the water, each a photo layer (colour + height + normals) blended by slope, the shape of the land,
 * the distance to the road and slow noise, with the layers' own heights deciding who shows through at a border.
 * In rain everything darkens and shines, and hollows hold water.
 *
 * What it reads per vertex (`surf`, four bytes, `gridGeometry`): x = metres beyond the road's graded edge
 * ((x · 34) − 2), y = how convex the land is there (0.5 = flat), z = town, w = forest (trees grow here).
 * The far grid's variant draws the same land from far away: the layers at a coarse scale, bumps from the noise,
 * no normal maps.
 */
export interface GroundLook {
  /** the gentle ground's layer: mossy forest ground, or a meadow's grass (fields, the land above the tree line) */
  grass: 'moss' | 'grass';
  /** the lake's or the sea's surface: sand and wet stones just above it, dark bed below */
  waterLevel: number | null;
  /** overall brightness of the colours (default 1) */
  brightness?: number;
  /** surf.w follows the planted crowns, and the gaps in the grass on the verge */
  planted?: boolean;
  /** Tenrou's exposed banks above the tree line */
  ridge?: boolean;
  /** The stands across the lake / valleys. The fine grid carries their actual crown footprints. */
  woodland?: boolean;
  /** Autobahn's arable land and hay meadows (autobahnFields.ts) */
  fields?: boolean;
}

/** how much of the material a quality level pays for: 1 = medium, 2 = high, 3 = ultra */
export type GroundDetail = 1 | 2 | 3;

/** Background cover at a forested site where individual crowns no longer fit on the grid. */
export const DISTANT_COVER = 0.72;

// what the layers' photos are multiplied with (linear): they come as bright as the day they were taken on,
// the game's ground is seen by lamps and the moon
const TINT = {
  rock: [0.88, 0.86, 0.84] as const,
  floor: [0.3, 0.35, 0.42] as const,
  moss: [0.16, 0.21, 0.25] as const,
  grass: [0.42, 0.44, 0.5] as const,
  gravel: [0.62, 0.62, 0.64] as const,
};

const c4 = (name: LayerName, at: Vec2) => texture(layerTexture(name), at) as unknown as Vec4;
/** a normal map's x and y, −1..1 */
const n2 = (name: LayerName, at: Vec2) => (texture(layerTexture(name), at) as unknown as Vec4).xy.mul(2).sub(1) as Vec2;
/** the height a colour texture carries in its alpha, 0..1 */
const heightOf = (c: Vec4) => c.a.sub(HEIGHT_FLOOR).div(1 - HEIGHT_FLOOR) as Float;
/** One of the photographed grounds per pixel: its number in the array, how wide it is and what it is multiplied with. */
interface Kind {
  index: Float;
  metres: Float;
  tint: Vec3;
  mean: Vec3;
  /** 0 … 1: how much of the picture's own hues is left out (a hillside seen from the air: only its light and dark) */
  grey: Float;
}
/** `to`: the mean colour (linear) it has here: the pictures come as warm as the day they were taken on */
const kind = (name: NatureLayer, ...to: [number, number, number]): Kind => {
  const l = layerOf(name);
  return { index: float(l.index), metres: float(l.metres), tint: vec3(to[0] / l.mean[0], to[1] / l.mean[1], to[2] / l.mean[2]), mean: vec3(...l.mean), grey: float(0) };
};
const either = (when: Float, a: Kind, b: Kind): Kind => {
  // (`mix` with 0 or 1, not `select`: what a branch computes first is not there after it)
  return { index: mix(b.index, a.index, when) as Float, metres: mix(b.metres, a.metres, when) as Float, tint: mix(b.tint, a.tint, when) as unknown as Vec3, mean: mix(b.mean, a.mean, when) as unknown as Vec3, grey: mix(b.grey, a.grey, when) as Float };
};
/** a wood from above: what came by itself, or in stands of some hundred metres what was planted */
const woodOf = (m1: Vec4, m2: Vec4): Kind =>
  either(step(0.5, m1.b.mul(0.6).add(m2.g.mul(0.4))) as Float, kind('farCedar', 0.024, 0.037, 0.016), kind('farCanopy', 0.036, 0.052, 0.018));
const light = (c: Vec3) => c.dot(vec3(0.3, 0.59, 0.11)) as Float;
/** what a picture shows, in the colour its kind has here */
const dressed = (colour: Vec3, k: Kind): Vec3 => {
  const own = colour.mul(k.tint).toVar() as unknown as Vec3, to = k.mean.mul(k.tint).toVar() as unknown as Vec3;
  return mix(own, to.mul(light(own).div(light(to))), k.grey) as unknown as Vec3;
};

/** how much of a layer of weight `w` shows over a base: the higher surface wins around w = 0.5 */
const over = (w: Float, base: Float, top: Float) => clamp(w.sub(0.5).mul(4.4).add(top.sub(base).mul(1.2)).add(0.5), 0, 1) as Float;

/** Filter in working widths per pixel, before wrapping the coordinate. The
 * individual drills, tramlines, cut strips and whole passes disappear in
 * that order. Only the cultivated ground gets a pair of tramlines. */
function cropTint(far: boolean, beyond: Float, m1: Vec4, m2: Vec4, patch: Float) {
  const f = attribute('field', 'vec4') as unknown as Vec4;
  const tint = vec3(f.x.mul(2), f.y, f.x.mul(0.51).add(0.35));
  if (far) return tint;
  const swath = f.w.mul(16);
  const pixel = fwidth(swath);
  const row = fract(swath.mul(32)).sub(0.5).abs();
  const furrows = row.sub(0.25).mul(0.83).mul(float(1).sub(smoothstep(0.003, 0.013, pixel)));
  const centre = fract(swath).sub(0.5).abs();
  const wheels = float(1).sub(smoothstep(0.007, pixel.mul(0.45).add(0.024), centre.sub(0.048).abs()));
  const tracks = wheels.mul(0.31).mul(float(1).sub(smoothstep(0.013, 0.13, pixel)));
  const pass = centre.sub(0.25).mul(0.2).mul(float(1).sub(smoothstep(0.08, 0.4, pixel)));
  // From a driver's low viewpoint the individual rows disappear very
  // soon. Keep the turn of the crop on alternate passes and the bands
  // left by the cutter (a quarter of the 18–24 m spraying width).
  const cut = fract(swath.mul(4)).sub(0.5).abs().sub(0.25).mul(float(1).sub(smoothstep(0.025, 0.12, pixel)));
  const turn = fract(swath.mul(0.5)).sub(0.5).abs().sub(0.25).mul(float(1).sub(smoothstep(0.23, 0.83, pixel)));
  // Stop short of the triangles which interpolate across a field boundary.
  const strength = f.z.mul(2).sub(1);
  const growth = mix(clamp(strength.mul(1.68).sub(0.57), 0, 1), smoothstep(0.34, 0.67, strength), SKY.isSun);
  // Mown hay shows the turn of the cutter without the drills or wheel tracks.
  const hay = smoothstep(0.34, 0.67, strength.negate());
  // The pale, ripe grain shows more of each pass than the leafy crops.
  const straw = clamp(f.x.mul(2).sub(0.5), 0, 1);
  const bands = cut.mul(straw.mul(0.64).add(0.32)).add(turn.mul(0.71)).add(pass);
  const crop = furrows.sub(tracks).add(pass).add(bands.mul(SKY.isSun)).mul(growth);
  const mowing = cut.mul(0.98).add(turn.mul(0.43)).mul(hay).mul(SKY.isSun);

  // Rough grass dries unevenly on the banks and field margins. Keep
  // most of that variation off the more uniform, worked ground.
  const dry = smoothstep(0.18, 0.82, m1.b.mul(0.27).add(patch.mul(0.73)));
  const wild = float(1).sub(max(hay, growth).mul(0.8)).mul(SKY.isSun);
  const turf = vec3(1.09, 0.54, 0.41).mul(dry.sub(0.5).mul(wild)).add(1);
  const field = tint.mul(turf).mul(crop.add(mowing).add(1));

  // A grass access strip along the headland. Its two pale ruts bend with
  // the edge of the motorway and peter out at woods and cleared sites.
  // Use metres from the actual outer verge on either carriageway, well
  // inside the unclamped part of surf.x. The two ruts merge at distance.
  const lane = beyond.sub(19.5).add(m2.g.sub(0.5).mul(4)).add(m1.b.sub(0.5).mul(1.6)).abs();
  const footprint = fwidth(beyond);
  const edge = float(1).sub(smoothstep(1.85, 3.9, lane));
  const rut = float(1).sub(smoothstep(0.15, footprint.mul(0.45).add(0.45), lane.sub(0.9).abs()));
  const wear = mix(rut, float(0.34), smoothstep(0.27, 1.3, footprint));
  const path = mix(vec3(0.25, 0.39, 0.25), vec3(1.04, 0.69, 1.19), wear);
  const open = smoothstep(0.14, 0.43, strength).mul(float(1).sub(smoothstep(1.6, 5, footprint)));
  return mix(field, path, edge.mul(open).mul(SKY.isSun));
}

/**
 * The shape of an open hillside between the size of its stones and that of the grid's cells (quality ultra), live for a
 * pair (1, 0 = without). The photographs of grass and rock are a flat colour from 30 m on, and a slope over a wall was
 * a painted sheet. What is seen of a real one at 30–300 m: what grows on it stands in clumps, each with its own dark
 * side, and above the tree line (`look.ridge`) rain has cut it into rills that run straight down, 1–14 m apart. The low
 * sun and the moon draw both. Below the tree line no rain runs free over a bank: there the rills were a smeared curtain.
 */
export const HILLSIDE = uniform(1);
/** how much of the turf's tufts is seen on a steep face above the tree line (quality ultra; live for a pair, 0 = without), and how far it hangs over the bare rock (m) */
export const TURF = uniform(1);
const TURF_HANGS = 0.1;

/**
 * The wood that covers the land where single trees no longer do (quality ultra; live for a pair, 0 = without). From a few
 * hundred metres on a photograph of a wooded mountain shows no ground: crown stands beside crown, each with its lit
 * head and the dark between them. Ours had trees a few pixels wide on a smooth, darkened slope, and read as smudges. So
 * the land itself wears a forest seen from above, made of the game's own trees (tools/blender/nature/canopy.py), and
 * the trees that are drawn stand up out of it.
 */
export const DISTANT_WOOD = uniform(1);
/**
 * … how it stands out: x = from how many mips finer than the picture asks for it is read (the anti-aliasing gathers them), y = by what power over the
 * first a crown is lighter than the wood's mean and the gap beside it darker. On photographs of shaded hillsides the fine contrast is three to five
 * times what the wood's own picture has once the air lies on it: ours was a cloth with soft brown dabs (live for a pair, 0, 0 = as it was).
 */
export const WOOD_RELIEF = uniform(new Vector2(1, 0.9));
/** `c` with its light and dark drawn further apart, around the mean of its kind */
const standOut = (c: Vec3, k: Kind): Vec3 =>
  c.mul(pow(light(c).div(light(k.mean.mul(k.tint) as unknown as Vec3)).clamp(0.08, 2.6), WOOD_RELIEF.y)) as unknown as Vec3;

export function groundMaterial(look: GroundLook, detail: GroundDetail, far = false): MeshStandardNodeMaterial {
  const planted = look.planted && !far;
  // (quality ultra: the far land is the same soil under the same crowns, or a pale strip shows where the fine grid ends)
  const farSoil = far && detail >= 3 && !look.fields && !!look.planted && !!naturePhotos();
  const mat = planted || farSoil || (look.fields && !far) ? new SoilMaterial() : new MeshStandardNodeMaterial();
  mat.metalness = 0;
  mat.roughness = 1;
  mat.name = far ? 'ground-far' : 'ground';
  const P = positionWorld as unknown as Vec3;
  const N = normalize(normalWorldGeometry) as unknown as Vec3;
  const surf = attribute('surf', 'vec4') as unknown as Vec4;
  const macro = layerTexture('macro');
  // slow noises: patches of tens of metres, and whole hillsides
  const m1 = texture(macro, P.xz.div(211)) as unknown as Vec4;
  const m2 = texture(macro, P.xz.div(1730).add(0.37)) as unknown as Vec4;
  const slope = float(1).sub(N.y) as Float;
  const beyond = surf.x.mul(34).sub(2) as Float;
  const convex = surf.y.sub(0.5).mul(2) as Float;
  const urban = surf.z as Float, forest = (far && look.woodland ? surf.w.mul(DISTANT_COVER) : surf.w) as Float;
  const dist = P.sub(cameraPosition).length() as Float;
  const wet = wetness as unknown as Float;

  // ---- who is where
  // the road's cutting: bare for a while after the digger left
  const cut = smoothstep(24, 5, beyond).mul(smoothstep(0.1, 0.28, slope)) as Float;
  // On Tenrou, grass hangs on in sheltered patches down the long bare banks. Break up the
  // straight line of the cut using both scales already sampled for the ground.
  const shelter = look.ridge && !far ? smoothstep(0.22, 0.76, m1.g.mul(0.72).add(m2.a.mul(0.28))) as Float : null;
  let exposure = slope.add(m1.r.sub(0.5).mul(0.2)).add(convex.mul(0.06)).add(cut.mul(0.15));
  if (shelter) exposure = exposure.add(float(0.42).sub(shelter).mul(0.36).mul(smoothstep(0.03, 0.28, slope)));
  let rockW = smoothstep(0.25, 0.43, exposure) as Float;
  if (!far && !look.fields) {
    // A step in the land within one cell of the grid (the cut behind a course's start): its corners have the normals of the
    // gentle land above and below, but the face is a wall, and the layers seen from above would run down it in stripes.
    // The triangle's own slope, taken in view space (in world space a pixel's step drowns in the coordinates' rounding).
    const face = normalize(cross(dFdx(positionView), dFdy(positionView)));
    rockW = max(rockW, smoothstep(0.5, 0.7, float(1).sub(dot(face, cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz).abs()))) as Float;
  }
  const floorW = smoothstep(0.38, 0.62, forest.mul(0.82).add(m1.g.sub(0.5).mul(0.7)).add(m2.b.sub(0.5).mul(0.4)).add(cut.mul(0.2))) as Float;
  // Roadside roots reach into the gravel in swathes. Dry patches keep their stony edge.
  const regrowth = planted ? float(1).sub(smoothstep(0.03, 0.42, forest)) : float(0);
  const gravelW = max(smoothstep(2.6, 0.2, beyond.add(m1.b.sub(0.5).mul(2.4)).add(regrowth.mul(1.15))), urban.mul(0.92)) as Float;

  // ---- the layers
  const k = far ? 13 : 1;
  // Displace both grass scales and the patches together. World XZ keeps
  // the same turf where the exit bank and the survey grid meet.
  const drift = look.fields && !far ? m1.ba.sub(0.5).mul(SKY.isSun) : null;
  const grassUV = P.xz.div(2.7 * k) as Vec2;
  const grassAt = drift ? grassUV.add(drift.mul(1.5)) as Vec2 : grassUV;
  const floorAt = P.xz.div(3.3 * k) as Vec2, gravelAt = P.xz.div(2.1) as Vec2;
  const grassName = look.grass === 'grass' ? 'grass' : 'moss';
  let grassC: Vec4, floorC: Vec4;
  // ---- the photographed grounds (quality ultra, `naturePhotos.ts`): what lies on top of the soil, and the stones and rock
  // that come through it, one picture each per pixel
  const wild = !far && detail >= 3 && !!naturePhotos();
  let cover: ReturnType<typeof photoOnLand> | null = null, stone: ReturnType<typeof photoOnLand> | null = null;
  let coverKind: Kind | null = null, stoneKind: Kind | null = null, held: Float | null = null;
  let hangs: { shade: Float; tufts: Float } | null = null;
  // (`DISTANT_WOOD`: 1 where this pixel shows the crowns of a wood instead of the ground under them)
  let crown: Float | null = null, crowns_: { colour: Vec3; normal: Vec3 } | null = null;
  const bend = wild ? mix(float(1.15), float(0.3), smoothstep(44, 200, dist)) as Float : float(1);
  if (wild) {
    // (what lies where is drawn by noise: in plan on the land, on a face from the side it looks to. In plan, even moved on with the height, it
    // ran down some faces of every cutting in strips as straight as planks, green beside brown. Between two sides the two noises are blended:
    // chosen by chance per pixel, that corner of a cutting was a cloth of dots)
    const steep = step(0.2, slope).toVar() as Float, side = smoothstep(0.3, 0.7, N.x.mul(N.x).div(N.x.mul(N.x).add(N.z.mul(N.z)).add(1e-4))) as Float;
    const planX = mix(P.xz, vec2(P.z.add(191), P.y.mul(1.15)), steep).toVar(), planZ = mix(P.xz, vec2(P.x, P.y.mul(1.15)), steep).toVar();
    const masses = (turn: number, metres: number, up = 0) => {
      const read = (from: typeof planX) => {
        const plan = up ? from.add(vec2(0, steep.mul(up))) : from;
        return texture(macro, plan.add(plan.yx.mul(vec2(turn, -turn))).div(metres));
      };
      return mix(read(planZ), read(planX), side) as unknown as Vec4;
    };
    const zone = masses(0.31, 37).toVar() as Vec4, near = masses(-0.47, 6.1).toVar() as Vec4;
    const loose = dice(3).sub(0.5).mul(0.1).toVar(), speck = near.g.sub(0.5).mul(0.55).add(near.b.sub(0.5).mul(0.35)).add(loose).toVar() as Float;
    const over_ = (v: Float, from: number) => step(from, v.add(speck)) as Float;
    // under the trees: needles and twigs of the cedars, elsewhere broad leaves, moss where it stays damp
    const wood = look.fields ? null : either(over_(zone.r as Float, 0.6), kind('mossFloor', 0.082, 0.076, 0.036), either(over_(zone.b as Float, 0.53), kind('leaves', 0.08, 0.064, 0.044), kind('needles', 0.105, 0.072, 0.046)));
    // in the open: turf, with the bare brown soil and its first green on what is too steep for it
    // (grass and creepers hold on up to some 50°; bare are patches, and the cut while it is new)
    // (on a face half of what stood there has slid down, and grass and moss hold on where it lies: a photograph of turf beside one of rock, with
    // a ragged edge. Rock dyed green in soft clouds was a painting of a cutting)
    if (!look.fields) {
      const face = step(0.24, slope), sward = (zone.b as Float).mul(0.7).add((near.r as Float).mul(0.3)).add(near.g.sub(0.5).mul(0.55)).add(near.b.sub(0.5).mul(0.35)).sub(0.57).toVar() as Float;
      if (look.ridge) {
        // Turf on a bare face is no carpet with an outline: along its edge it breaks up into tufts, each hanging over what is below it, with its
        // light on top and the dark under it. What grows a finger's breadth higher says where: there is its shade on the rock, and in the turf the
        // underside of a tuft. (Weaker than the patches themselves: as strong as they, it was a soldier's jacket; litter under trees has no tufts)
        const open = TURF.mul(float(1).sub(floorW)).toVar();
        const lies = (n: Vec4) => n.r.sub(0.5).add(n.g.sub(0.5)).mul(0.25).mul(open) as Float;
        const here = sward.add(lies(masses(0.63, 2.6))).toVar() as Float, over = sward.add(lies(masses(0.63, 2.6, TURF_HANGS))).toVar() as Float, seen = face.mul(smoothstep(170, 60, dist)).mul(open);
        held = step(0, here.add(loose.mul(0.4))).mul(face).toVar() as Float;
        hangs = { shade: smoothstep(0, 0.045, over).mul(held.oneMinus()).mul(seen).toVar() as Float, tufts: clamp(here.sub(over).mul(11), -1, 1).mul(held).mul(seen).toVar() as Float };
      } else held = step(0, sward.add(loose)).mul(face).toVar() as Float;
    }
    const bare = over_(slope.mul(1.2).add(zone.g.mul(0.42)).add(cut.mul(0.08)) as Float, 0.68).mul(held ? float(1).sub(held) : 1) as Float;
    const turf = look.grass === 'grass' ? kind('grass', 0.072, 0.078, 0.027) : either(over_(zone.a as Float, 0.52), kind('grass', 0.068, 0.071, 0.033), kind('twigs', 0.085, 0.084, 0.04));
    const field = look.fields ? kind('grass', 0.1268, 0.1614, 0.0346) : either(bare, kind('bank', 0.082, 0.067, 0.041), turf);
    coverKind = wood ? either(step(dice(4), floorW), wood, field) : field;
    // From some way off neither a leaf nor a stone is seen any more, but the clumps, hollows and outcrops they lie in: there
    // the ground takes its light and dark from a photograph of a hillside from the air, in its own colour.
    // (each from where a pixel is as wide as its texel: turf has 1.5 cm, crags 8, and from 16 m on those lay on a cutting as a smear)
    const wide = (near: Kind, name: NatureLayer, to: [number, number, number], k: number, [from, whole]: [number, number]): Kind => {
      const away = smoothstep(from, whole, dist) as Float;
      const f = kind(name, ...to), l = layerOf(name);
      // (the colour of what lies there × the far picture's light and dark; grey: its own hue would be another ground's)
      return either(step(dice(k), away), { ...f, grey: float(0.8), tint: near.tint.mul(near.mean).div(vec3(...l.mean)) as unknown as Vec3 }, near);
    };
    if (!look.fields) coverKind = wide(coverKind, 'farTurf', [0.08, 0.08, 0.04], 6, [16, 62]);
    if (!look.fields) {
      crown = step(dice(8), smoothstep(120, 280, dist).mul(smoothstep(0.4, 0.62, forest)).mul(smoothstep(0.7, 0.57, slope)).mul(urban.oneMinus()).mul(DISTANT_WOOD)).toVar() as Float;
      coverKind = either(crown, woodOf(m1, m2), coverKind);
    }
    cover = photoOnLand(P, N, coverKind.index, coverKind.metres, { bend: crown ? mix(bend, float(1), crown) as Float : bend, k: 1, steep: 0.92, finer: crown?.mul(WOOD_RELIEF.x).mul(gathering) as unknown as Float | undefined });
    // stones: crushed ones by the road, what came down at the foot of a slope, and the rock itself
    const cliff = step(gravelW.add(0.02), rockW.add(loose)) as Float;
    let crag = look.fields ? null : look.ridge ? either(over_(zone.r as Float, 0.55), kind('strata', 0.088, 0.082, 0.071), kind('crag', 0.15, 0.13, 0.105)) : either(over_(zone.r as Float, 0.5), kind('rockMossy', 0.12, 0.122, 0.088), kind('rock', 0.125, 0.117, 0.098));
    // (a yard is crushed stone: no slab of the hillside comes through there)
    const grit = either(over_(zone.g.sub(urban) as Float, 0.56), kind('stony', 0.11, 0.098, 0.077), kind('gravel', 0.118, 0.106, 0.088));
    // (rock is broken alike at every size: from some way off the same photograph laid seven times as wide has the joints and ledges of a whole
    // face, where the one of two metres had only its mean colour left, and the one from the air texels as wide as a hand)
    const face = crag ? smoothstep(20, 58, dist).mul(cliff).toVar() as Float : float(0), whole = step(dice(9), face).toVar() as Float;
    if (crag) crag = { ...crag, metres: crag.metres.mul(whole.mul(6).add(1)) as Float };
    stoneKind = !crag ? grit : wide(either(cliff, crag, grit), look.ridge ? 'farCrags' : 'farRocks', [0.1, 0.1, 0.08], 7, [130, 300]);
    stone = photoOnLand(P, N, stoneKind.index, stoneKind.metres, { bend: mix(bend, float(1.2), whole) as Float, k: 2, turn: 0.12, cells: 1.1 });
    grassC = floorC = vec4(cover.colour, cover.height.mul(1 - HEIGHT_FLOOR).add(HEIGHT_FLOOR)) as unknown as Vec4;
  } else {
    grassC = c4(`${grassName}_c`, grassAt), floorC = c4('floor_c', floorAt);
  }
  if (!wild && !far && detail >= 3) {
    // from a distance the same photo every three metres shows as a pattern: a second, wider copy takes over
    const wide = smoothstep(18, 70, dist).mul(0.75);
    const at = planted ? m1.ra.sub(0.5).mul(0.68) : vec2(0);
    grassC = mix(grassC, c4(`${grassName}_c`, grassAt.div(5.3).add(drift ? drift.mul(0.4) : at).add(0.31)), wide) as unknown as Vec4;
    floorC = mix(floorC, c4('floor_c', floorAt.div(4.7).add(at).add(0.57)), wide) as unknown as Vec4;
  }
  const grassH = heightOf(grassC), floorH = heightOf(floorC);
  const tFloor = over(floorW, grassH, floorH);
  // A few metres between tufts, varying along the slope as well as across it.
  const patch = drift ? texture(macro,
    P.xz.add(P.zx.mul(vec2(0.32, -0.32))).div(vec2(12, 7)).add(drift),
  ).g as Float : float(0);
  const grassTint = look.fields ? cropTint(far, beyond, m1, m2, patch) : vec3(...TINT[grassName]);
  const stoneCol = stone ? (dressed(stone.colour, stoneKind!).toVar() as unknown as Vec3) : null;
  let col = (wild ? dressed(cover!.colour, coverKind!).mul(look.fields ? grassTint : 1) : mix(grassC.rgb.mul(grassTint), floorC.rgb.mul(vec3(...TINT.floor)), tFloor)) as unknown as Vec3;
  let height = mix(grassH, floorH, tFloor) as Float;
  let rough = mix(float(0.84), float(0.93), tFloor) as Float;
  // how much rain darkens a surface: soil drinks it, stone only shines
  let soak = mix(float(0.62), float(0.5), tFloor) as Float;

  let tGravel: Float | null = null;
  if (!far) {
    const gravelC = wild ? (vec4(stoneCol!, stone!.height.mul(1 - HEIGHT_FLOOR).add(HEIGHT_FLOOR)) as unknown as Vec4) : c4('gravel_c', gravelAt);
    tGravel = over(gravelW, height, heightOf(gravelC));
    col = mix(col, wild ? gravelC.rgb : gravelC.rgb.mul(vec3(...TINT.gravel)), tGravel) as unknown as Vec3;
    height = mix(height, heightOf(gravelC), tGravel) as Float;
    rough = mix(rough, float(0.88), tGravel) as Float;
    soak = mix(soak, float(0.6), tGravel) as Float;
  } else col = mix(col, vec3(0.045, 0.045, 0.047), urban.mul(0.9)) as unknown as Vec3;

  // rock from its two sides (the top view would smear down a cliff)
  const fracture = planted ? texture(macro,
    vec2(P.x.mul(0.76).add(P.z.mul(0.65)), P.y.sub(P.x.mul(0.074)).add(P.z.mul(0.32))).div(vec2(49, 19)).add(m1.rb.mul(0.16)),
  ) as unknown as Vec4 : null;
  let rockC: Vec4;
  let rockSides: { atX: Vec2; atZ: Vec2; wx: Float; wz: Float; sx: Float; sz: Float } | null = null;
  if (far && detail >= 3 && !look.fields && naturePhotos()) {
    // (seen from above the rock runs down the crater's walls in streaks: here too it is a hillside from the air, laid from
    // the side the face looks to, in the colour and at the height the layer has)
    const wall = kind(look.ridge ? 'farCrags' : 'farRocks', 0.084, 0.079, 0.065);
    crown = step(dice(8), smoothstep(0.3, 0.5, forest).mul(smoothstep(0.72, 0.59, slope)).mul(urban.oneMinus()).mul(DISTANT_WOOD)).toVar() as Float;
    const what = either(crown, woodOf(m1, m2), { ...wall, metres: wall.metres.mul(1.7) as Float });
    const seen = photoOnLand(P, N, what.index, what.metres, { k: 2, turn: 0.12, cells: 1.1, finer: crown.mul(WOOD_RELIEF.x).mul(gathering) as unknown as Float });
    crowns_ = { colour: standOut(dressed(seen.colour, what), what).mul(seen.open.mul(0.8).add(0.2)).toVar() as unknown as Vec3, normal: seen.normal };
    rockC = vec4(dressed(seen.colour, { ...wall, grey: float(0.8) }), seen.height.mul(0.36).add(0.6)) as unknown as Vec4;
  } else if (far) rockC = c4('rock_c', P.xz.div(47));
  // Rolling farmland has no sheer cliffs. A top projection saves a second
  // rock sample and both cliff normal samples on the motorway.
  else if (look.fields) rockC = wild ? grassC : c4('rock_c', P.xz.div(4.3));
  else if (wild) {
    rockC = vec4(stoneCol!, stone!.height.mul(1 - HEIGHT_FLOOR).add(HEIGHT_FLOOR)) as unknown as Vec4;
    rockSides = { atX: P.zy, atZ: P.xy, wx: N.x.mul(N.x) as Float, wz: N.z.mul(N.z) as Float, sx: sign(N.x) as Float, sz: sign(N.z) as Float };
  }
  else {
    const sx = sign(N.x) as Float, sz = sign(N.z) as Float;
    const seams = m1.gb.sub(0.5).mul(1.32).add(m2.ra.sub(0.5).mul(1.67)).mul(smoothstep(18, 100, dist));
    const atX = vec2(P.z.mul(sx.negate()), P.y).div(4.3).add(seams) as Vec2;
    const atZ = vec2(P.x.mul(sz), P.y).div(4.3).add(seams.yx) as Vec2;
    const wx = N.x.mul(N.x) as Float, wz = N.z.mul(N.z) as Float;
    rockC = c4('rock_c', atX).mul(wx).add(c4('rock_c', atZ).mul(wz)).div(wx.add(wz).add(1e-4)) as unknown as Vec4;
    // Each 4.3 m scan contains a pale lip with a deep pocket. Let the slope's
    // folds take over both the albedo and the relief before the repetitions line up.
    // (sooner at ultra, where the hillside has a shape of its own: the pockets were a grid of dark dashes over a slope)
    const distant = planted && detail >= 3 && look.ridge ? smoothstep(24, 96, dist).mul(1.1) : smoothstep(52, 215, dist);
    const weathered = (fracture ? fracture.g.mul(0.72).add(m1.a.mul(0.28)) : m1.a).sub(0.5);
    // Mean linear RGB and height of rock_c in both surface packs.
    const face = vec4(vec3(0.084, 0.079, 0.065).mul(weathered.mul(0.82).add(1)), weathered.mul(0.36).add(0.765));
    rockC = mix(rockC, face, distant.mul(0.86)) as unknown as Vec4;
    rockSides = { atX, atZ, wx, wz, sx, sz };
  }
  // moss creeps over rock that is not too steep; the cutting's rock is fresh and bare
  const mossy = smoothstep(0.55, 0.3, slope).mul(smoothstep(0.35, 0.7, m1.a)).mul(float(1).sub(cut)).mul(wild ? 0 : 0.6) as Float;
  // (far away the pale rock of a whole mountainside read as snow under the moon)
  let rockCol = (wild ? rockC.rgb : mix(rockC.rgb.mul(vec3(...TINT.rock)).mul(far ? 0.72 : 1), rockC.rgb.mul(vec3(0.5, 0.74, 0.34)), mossy)) as unknown as Vec3;
  const rockH = heightOf(rockC).mul(0.7).add(0.3) as Float;
  // A steep wall has very little variation in XZ. Let the beds run across its
  // height, broken by folds, damp streaks and ledges. Fade the narrow
  // cracks before they alias.
  let ledge = float(0) as Float, bankLight = float(0) as Float, soil = float(0) as Float;
  if (fracture) {
    const face = smoothstep(0.15, 0.46, slope);
    // Root the scrub and the darker turf in the same broken seams. The
    // large folds follow the height of the face, even above a vertical cut.
    bankLight = SKY.isSun.mul(smoothstep(0.085, 0.28, slope)).mul(smoothstep(1, 5, beyond)).mul(float(1).sub(urban));
    const [a, b] = BANK_SEAMS.map((axis) => fract(dot(P, vec3(...axis))).sub(0.5).abs());
    const local = float(1).sub(smoothstep(29, 123, dist));
    const seam = mix(m1.a.sub(0.5).mul(0.38).add(fracture.r.sub(0.5).mul(0.51)), a.add(b).sub(0.5), local);
    const cracks = rockH.sub(0.72).mul(0.91).add(m1.g.sub(0.5).mul(0.56)).sub(convex.mul(0.16));
    soil = smoothstep(-0.12, 0.22, seam.add(cracks));
    const fold = fracture.b.mul(1.03).add(P.y.mul(0.135)).add(P.z.mul(0.019)).sub(P.x.mul(0.025)).add(m1.r.mul(1.6)).add(m1.a.mul(0.7));
    const band = fract(fold.add(rockH.mul(0.36)).add(seam.add(cracks).mul(bankLight).mul(0.7))).sub(0.5).abs();
    const joint = smoothstep(0.29, 0.49, band).mul(float(1).sub(smoothstep(36, 126, dist))).mul(smoothstep(0.25, 0.59, fracture.a));
    const streak = smoothstep(0.29, 0.73, m1.b.mul(0.66).add(m2.g.mul(0.34)).add(rockH.sub(0.5).mul(0.6)));
    ledge = joint.mul(face).mul(streak.mul(0.7).add(0.3)) as Float;
    const stone = mix(vec3(0.47, 0.52, 0.57), vec3(1.09, 1.02, 0.87), streak);
    const growth = smoothstep(0.57, 0.85, m1.g.add(rockH.sub(0.5).mul(0.65))).mul(float(1).sub(smoothstep(0.45, 0.87, slope)));
    // (a photographed rock has its own streaks and moss)
    const tint = wild ? vec3(1) : mix(stone, vec3(0.32, 0.49, 0.24), growth);
    rockCol = rockCol.mul(mix(vec3(1), tint, face)).mul(float(1).sub(ledge.mul(0.48))) as unknown as Vec3;
  }
  // (only macro is read here: the ground takes all sixteen textures a fragment shader may have)
  let relief: Float | null = null, rubble: Float | null = null;
  if (planted && detail >= 3 && rockSides) {
    const bend = m1.gb.sub(0.5).mul(vec2(0.3, 0.12));
    const clump = texture(macro, P.xz.add(P.zx.mul(vec2(0.21, -0.21))).div(15.7)) as unknown as Vec4;
    const open = float(1).sub(smoothstep(0.45, 0.95, forest).mul(0.75)).mul(smoothstep(1.5, 5, beyond)).mul(float(1).sub(urban));
    const at = (tile: number, by: number) => texture(macro, P.xz.mul(vec2(1, 1.07)).div(tile).add(bend.mul(by))) as unknown as Vec4;
    let tuft: Float, tone: Float;
    if (look.ridge) {
      const { wx, wz } = rockSides;
      const side = wz.div(wx.add(wz).add(1e-4)) as Float;
      const run = (u: number, v: number, by: number) => {
        const at = (across: Float) => texture(macro, vec2(across.div(u), P.y.div(v)).add(bend.mul(by))) as unknown as Vec4;
        return mix(at(P.z), at(P.x), side) as unknown as Vec4;
      };
      // sharp in the bottoms, round on the ribs: gullies some ten metres apart, and in their sides rills a metre or two apart
      const gully = run(61, 260, 1), rill = run(13.3, 47, 3.7);
      const cut = (n: Float) => abs(n.sub(0.5).mul(2.8)).min(1).pow(0.72) as unknown as Float;
      const steep = smoothstep(0.06, 0.24, slope).mul(smoothstep(3, 11, beyond)).mul(float(1).sub(urban));
      const ribs = cut(gully.g).mul(0.36).add(cut(gully.r).mul(0.2)).add(cut(rill.b).mul(0.44)) as Float;
      const tufts = texture(macro, P.xz.mul(vec2(1, 1.13)).div(5.3).add(gully.a.mul(0.4))) as unknown as Vec4;
      tuft = smoothstep(0.24, 0.78, clump.b.mul(0.46).add(clump.g.mul(0.2)).add(tufts.r.mul(0.34))) as Float;
      // Where the slope is too steep for soil it is the cut through the beds that one sees: hard ones stand out as
      // ledges, pale and broken by joints, soft ones lie back between them, brown and in their shade; over a good half of
      // it the soil has slid down again and grass has taken hold (`drape`). Nothing that is laid out in plan may show
      // there (it runs down the face as a smear), and what falls off lies at its foot.
      const sheer = smoothstep(0.24, 0.4, slope).mul(smoothstep(3, 8, beyond)).mul(HILLSIDE).toVar();
      // (across the face along x or z, whichever it runs with: on a face at right angles to one strike for all, the beds were
      // smears without an end. A little blurred: the bump comes from steps between pixels, and sharp noise gives it blocks)
      const lie = P.y.add(P.x.mul(0.13)).add(P.z.mul(0.11)).add(m1.g.sub(0.5).mul(5)).add(m1.b.sub(0.5).mul(2.5)).toVar();
      const bed = (u: number, v: number, by: number) => {
        const at = (across: Float) => (texture(macro, vec2(across.div(u).add(by), lie.div(v))) as unknown as { bias(k: number): unknown }).bias(1.1) as Vec4;
        return mix(at(P.z), at(P.x), side).toVar() as unknown as Vec4;
      };
      const thick = bed(43, 19, 0), thin = bed(8.7, 5.3, 0.3);
      const slid = texture(macro, vec2(P.x.add(P.z).div(41).add(P.y.div(90)), P.y.div(38).add(0.4))) as unknown as Vec4;
      const drape = (held ?? smoothstep(0.4, 0.58, slid.r.mul(0.55).add(thin.a.mul(0.25)).add(rill.r.mul(0.2)))).toVar();
      const hard = smoothstep(0.4, 0.62, thick.r.mul(0.5).add(thin.g.mul(0.5))).toVar();
      const joints = float(1).sub(cut(rill.b)).mul(hard).mul(0.55);
      // (these beds have texels as wide as a hand: from where the photographed rock shows ledges of its own they step back)
      const own = wild ? mix(0.8, 0.25, smoothstep(30, 75, dist)) : float(1), bare = sheer.mul(drape.oneMinus()).mul(own), grown = sheer.mul(drape).mul(own);
      // (the bump comes from steps between pixels: it must not have the turf's own edge in it, that got a rim of blocks two pixels wide)
      const beds = held ? sheer.mul(own).mul(0.5) : bare, skin = held ? sheer.mul(own).mul(0.5) : grown;
      const plan = float(1).sub(sheer.mul(0.92));
      relief = ribs.mul(steep).mul(0.95).add(tuft.mul(open).mul(0.42)).mul(plan)
        .add(hard.mul(0.95).add(thin.r.mul(0.5)).sub(joints.mul(0.6)).mul(beds)).add(thin.b.add(rill.g.mul(0.6)).mul(0.5).mul(skin)) as Float;
      tone = ribs.sub(0.55).mul(0.8).mul(steep).add(tuft.sub(0.5).mul(wild ? 0.35 : 0.78).mul(open)).mul(plan)
        .add(hard.sub(0.5).mul(0.3).add(thin.b.sub(0.5).mul(0.6)).sub(joints.mul(0.45)).mul(bare)).add(thin.b.sub(0.5).add(rill.g.sub(0.5)).mul(0.5).mul(grown)) as Float;
      const turf = mix(vec3(0.62, 0.62, 0.46), vec3(0.5, 0.68, 0.34), smoothstep(0.42, 0.6, thin.r.mul(0.6).add(rill.a.mul(0.4))));
      rockCol = rockCol.mul(mix(vec3(1), mix(mix(vec3(0.76, 0.75, 0.66), vec3(0.98, 1.03, 1), hard), turf, drape), sheer)) as unknown as Vec3;
      tuft = tuft.mul(plan) as Float;
      rubble = smoothstep(0.1, 0.5, convex.negate().add(clump.r.sub(0.5).mul(0.5))).mul(smoothstep(0.1, 0.24, slope)).mul(smoothstep(4, 10, beyond))
        .mul(float(1).sub(smoothstep(0.42, 0.55, slope))).mul(HILLSIDE) as Float;
    } else {
      // tufts and bare earth in patches from a hand to some steps across, with edges
      tuft = smoothstep(0.36, 0.64, clump.b.mul(0.3).add(at(5.3, 1.3).r.mul(0.36)).add(at(1.9, 2.1).g.mul(0.34))) as Float;
      // (the photographs have the shape and the dark of what grows there; a bump from steps between pixels breaks up into
      // blocks of two pixels on a slope a hundred metres off)
      relief = tuft.mul(open).mul(wild ? 0 : 0.25) as Float;
      tone = tuft.sub(0.5).mul(wild ? 0.35 : 0.8).mul(open) as Float;
    }
    if (wild) {
      // What nobody mows is no lawn: tufts a step across with the dark of their feet between them, last year's straw in swathes
      // (from where the photograph's own blades are smaller than a pixel; not on a face, where what is laid out in plan smears)
      const gentle = smoothstep(0.38, 0.24, slope).mul(smoothstep(5, 16, dist)).toVar();
      const straw = smoothstep(0.42, 0.68, at(21, 0.6).b as Float), lawn = open.mul(gentle);
      col = col.mul(mix(vec3(1), mix(vec3(0.5, 0.56, 0.52), vec3(1.2, 1.16, 1.02), tuft).mul(mix(vec3(1), vec3(1.14, 1.04, 0.9), straw)), lawn)) as unknown as Vec3;
      // Under the trees no floor is swept either: ferns and seedlings in stands, the litter between them in hollows and heaps
      const under = smoothstep(0.4, 0.8, forest).mul(gentle).mul(float(1).sub(urban)).toVar();
      const fern = smoothstep(0.46, 0.6, clump.r.mul(0.5).add(tuft.mul(0.2)).add(at(9.7, 2.6).a.mul(0.3)));
      col = mix(col.mul(mix(vec3(1), mix(vec3(0.5, 0.5, 0.5), vec3(1.14, 1.12, 1.08), tuft), under)), vec3(0.036, 0.055, 0.02).mul(tuft.mul(1.1).add(0.45)), fern.mul(under).mul(0.85)) as unknown as Vec3;
    }
    relief = relief.mul(HILLSIDE) as Float;
    // washed stones and shade in the bottoms, bleached growth on the ribs; dark between the clumps
    const seen = smoothstep(9, 40, dist).mul(HILLSIDE);
    tone = tone.mul(seen) as Float;
    rockCol = rockCol.mul(tone.add(1)).mul(mix(vec3(1), vec3(0.94, 1.03, 0.86), tuft.mul(seen).mul(0.7))) as unknown as Vec3;
    col = col.mul(tone.add(1)) as unknown as Vec3;
  }
  if (wild && look.fields) {
    // A mown bank is no lawn: a hand's to some steps' breadth of thick and thin, moss and last year's straw
    const at = (tile: number) => texture(macro, P.xz.add(P.zx.mul(vec2(0.27, -0.27))).div(tile)) as unknown as Vec4;
    const tufts = smoothstep(0.34, 0.66, at(5.9).r.mul(0.55).add(at(2.1).g.mul(0.45))) as Float, straw = smoothstep(0.5, 0.72, at(23).b as Float) as Float;
    const sown = smoothstep(0.015, 0.06, slope).mul(smoothstep(6, 22, dist));
    col = col.mul(mix(vec3(1), mix(vec3(0.68, 0.72, 0.66), vec3(1.2, 1.17, 1.05), tufts).mul(mix(vec3(1), vec3(1.22, 1.02, 0.86), straw)), sown)) as unknown as Vec3;
  }
  const tRock = (held ? over(rockW, height, rockH).mul(float(1).sub(held)) : over(rockW, height, rockH)) as Float;
  if (hangs) {
    rockCol = rockCol.mul(float(1).sub(hangs.shade.mul(0.62))) as unknown as Vec3;
    // (the light on a tuft's top is on dry tips, the dark under it on green)
    col = col.mul(mix(vec3(1), mix(vec3(0.4, 0.47, 0.44), vec3(1.34, 1.22, 1.08), hangs.tufts.mul(0.5).add(0.5)), hangs.tufts.abs())) as unknown as Vec3;
  }
  col = mix(col, rockCol, tRock) as unknown as Vec3;
  height = mix(height, rockH, tRock) as Float;
  rough = mix(rough, float(planted ? 0.92 : 0.8), tRock) as Float;
  soak = mix(soak, float(0.72), tRock) as Float;

  if (rubble && tGravel) {
    const stones = wild ? rockC : c4('gravel_c', gravelAt.div(3.7).add(0.41) as Vec2);
    const lie = clamp(rubble.mul(1.5).sub(0.4).add(heightOf(stones).sub(0.5).mul(1.3)), 0, 1);
    col = mix(col, stones.rgb.mul(vec3(0.5, 0.45, 0.38)), lie) as unknown as Vec3;
  }

  // ---- the land's own variation: lighter and darker hillsides, drier patches
  col = col.mul(m2.r.mul(0.5).add(0.74)).mul(m1.a.mul(0.24).add(0.88)) as unknown as Vec3;
  col = mix(col, col.mul(vec3(1.16, 1.02, 0.78)), m2.g.mul(float(1).sub(tRock)).mul(0.7)) as unknown as Vec3;
  if (shelter) {
    // Pale dry turf gives way to darker folds and weathered outcrops below the crest.
    const bank = smoothstep(1, 5, beyond).mul(float(1).sub(urban));
    const tint = mix(vec3(1.12, 1.04, 0.89), vec3(0.55, 0.72, 0.66), shelter);
    col = col.mul(mix(vec3(1), tint, bank)) as unknown as Vec3;
  }
  // the small shadows between stones and leaves
  col = (wild ? col.mul(mix(cover!.open, stone!.open, max(tRock, tGravel ?? 0)).mul(0.75).add(0.25)) : col.mul(height.mul(0.34).add(0.66))) as unknown as Vec3;
  if (mat instanceof SoilMaterial && look.fields) {
    // Dry crops break up the sky's reflection at grazing angles. Let the
    // wet ground take it back in rain.
    const dry = mix(0.27, patch.mul(0.19).add(0.095), SKY.isSun);
    mat.specularIntensityNode = mix(dry, 1, wet);
  } else if (mat instanceof SoilMaterial) {
    // Under crowns, cooler dark litter persists in open shade. On the bank, let the
    // green of the short growth survive the grass cards' last fade into the terrain.
    const crowns = smoothstep(0.37, 0.96, forest);
    // (where no single crown is known, at ultra a wood's floor is still a wood's floor: it lay as pale sand behind the trunks)
    const canopy = look.woodland ? crowns : crowns.mul(float(1).sub(smoothstep(20, 32, beyond).mul(wild || farSoil ? 0.2 : 1)));
    const bank = float(1).sub(smoothstep(7, 25, beyond)).mul(float(1).sub(urban)).mul(float(1).sub(tRock));
    const sward = regrowth.mul(bank);
    col = col.mul(mix(vec3(1), vec3(0.81, 1.07, 0.79), sward)).mul(mix(vec3(1), vec3(0.53, 0.62, 0.66), farSoil && look.woodland ? float(0) : canopy)) as unknown as Vec3;
    // A low sun catches a few blade tips. A continuous highlight across the gaps reads as pale sand.
    const verge = max(canopy, smoothstep(0, 1.4, beyond).mul(bank));
    // An opening in the tree line still has a mat of grass between
    // shrubs. This part of the slope sees the sun at grazing incidence.
    const grass = tFloor.oneMinus().mul(tRock.oneMinus()).mul((tGravel ?? gravelW).oneMinus());
    const above = look.waterLevel === null ? float(1) : smoothstep(0.5, 2.4, P.y.sub(look.waterLevel));
    // (at ultra by the moon too: an open slope against it was white between black bushes, as if it had snowed)
    const low = wild || farSoil ? float(1) : SKY.isSun;
    const cover = max(verge, low.mul(grass).mul(above).mul(urban.oneMinus()));
    const blade = mix(0.24, 0.065, grass.mul(low));
    const gloss = mix(1, blade, cover.mul(float(1).sub(wet)));
    const turf = wild ? mix(vec3(0.98, 0.98, 0.96), vec3(0.62, 0.72, 0.56), soil) : mix(vec3(0.86, 0.93, 1.08), vec3(0.34, 0.62, 0.39), soil);
    col = col.mul(mix(vec3(1), turf, bankLight)) as unknown as Vec3;
    mat.specularIntensityNode = mix(gloss, mix(0.14, 0.035, soil), bankLight);
  }
  if (look.woodland) {
    // Indirect light reaching the litter between trees. The coarse mesh has no
    // individual crowns or specular mask, so include their average shade here.
    const stand = smoothstep(24, 32, beyond).mul(forest);
    col = col.mul(mix(vec3(1), far ? vec3(0.29, 0.42, 0.36) : vec3(0.63, 0.78, 0.68), stand)) as unknown as Vec3;
  }
  if (crown) {
    // (in place of all that was worked out for the ground, its shade under the trees with it: here one looks at the trees)
    const wood = crowns_?.colour ?? (standOut(dressed(cover!.colour, coverKind!), coverKind!).mul(cover!.open.mul(0.8).add(0.2)) as unknown as Vec3);
    col = mix(col, wood.mul(m2.r.mul(0.5).add(0.74)).mul(m1.a.mul(0.24).add(0.88)), crown) as unknown as Vec3;
    rough = mix(rough, 0.92, crown) as Float;
    if (mat instanceof SoilMaterial) mat.specularIntensityNode = mix((mat.specularIntensityNode as unknown as Float | null) ?? float(1), 0.3, crown);
  }
  if (look.waterLevel !== null) {
    const y = P.y.sub(look.waterLevel) as Float;
    // The wash line follows the height of the stones. Near the water
    // the crevices stay wet longer than their exposed tops. Resolve that
    // sheen up close and fold the fine relief into roughness at a distance.
    const wash = y.add(height.sub(0.5).mul(0.62)).add(m1.g.sub(0.5).mul(0.84));
    const damp = smoothstep(0.96, 0.16, wash);
    // (from across the lake the bank is wet stone and roots under the leaves, not a pale line drawn round the water)
    const stone = vec3(0.2, 0.19, 0.165).mul(far && detail >= 3 ? 0.42 : 1).mul(height.mul(0.68).add(0.51)).mul(damp.mul(-0.4).add(1));
    col = mix(col, stone, smoothstep(2.4, 0.5, wash).mul(0.75)) as unknown as Vec3;
    col = mix(col, vec3(0.02, 0.035, 0.04), smoothstep(-0.3, -3.5, y)) as unknown as Vec3;
    if (!far) {
      const glint = damp.mul(smoothstep(132, 30, dist)).mul(smoothstep(0.65, 0.25, height));
      rough = mix(rough, float(0.54), glint) as Float;
    }
  }
  if (look.brightness !== undefined && look.brightness !== 1) col = col.mul(look.brightness) as unknown as Vec3;

  // ---- rain: darker, glossier, and water standing in flat hollows
  const pool = wet.mul(smoothstep(0.02, 0.4, convex.negate())).mul(smoothstep(0.16, 0.04, slope)).mul(smoothstep(0.45, 0.75, m1.r)).mul(smoothstep(0.55, 0.2, height)) as Float;
  col = col.mul(mix(float(1), soak, wet)) as unknown as Vec3;
  rough = mix(mix(rough, rough.mul(0.74), wet), float(0.08), pool) as Float;

  mat.colorNode = vec4(col, 1);
  mat.roughnessNode = rough;

  // ---- the surface's small shape
  let nW: Vec3;
  if (far) {
    // the far land has no normal maps: the hillside noise as bumps, so slopes ten kilometres off are not smooth cones
    mat.normalNode = bumpMap((texture(macro, P.xz.div(160)) as unknown as Vec4).r.mul(0.6).add((texture(macro, P.xz.div(37)) as unknown as Vec4).g.mul(0.4)) as never, float(26));
    if (crown && crowns_) mat.normalNode = normalize(mix(mat.normalNode as unknown as Vec3, cameraViewMatrix.mul(vec4(crowns_.normal, 0)).xyz, crown));
    nW = N;
  } else {
    // (the grid's cells are metres wide: far away a normal map's detail is smaller than a pixel and only flickers)
    const strength = mix(float(1), float(planted ? 0.16 : 0.35), planted ? smoothstep(44, 166, dist) : smoothstep(40, 160, dist)).mul(float(1).sub(pool)) as Float;
    let flat = (wild ? vec2(0) : mix(n2(`${grassName}_n`, grassAt), n2('floor_n', floorAt), tFloor)) as unknown as Vec2;
    if (!wild && detail >= 2 && tGravel) flat = mix(flat, n2('gravel_n', gravelAt), tGravel) as unknown as Vec2;
    // seen from above: the texture's u runs along +X, its v along +Z
    const nTop = normalize(vec3(N.x.add(flat.x.mul(strength)), N.y, N.z.add(flat.y.mul(strength)))) as unknown as Vec3;
    if (wild) {
      const onTop = max(tRock, tGravel ?? 0).mul(crown ? crown.oneMinus() : 1);
      nW = normalize(mix(mix(N, cover!.normal, float(1).sub(pool)), stone!.normal.add(vec3(0, planted ? ledge.mul(0.19) : 0, 0)), onTop)) as unknown as Vec3;
      // (a scan measures one blade's gloss, and the ground is thousands of them in every direction: at the scan's own number
      // a meadow under a low moon shone like snow)
      rough = mix(rough, mix(cover!.rough.mul(0.16).add(0.82), stone!.rough.mul(0.5).add(0.48), onTop), float(1).sub(wet)) as Float;
      mat.roughnessNode = rough;
    } else if (detail >= 2 && rockSides) {
      const { atX, atZ, wx, wz, sx, sz } = rockSides;
      const rx = n2('rock_n', atX).mul(strength.mul(1.25)) as Vec2, rz = n2('rock_n', atZ).mul(strength.mul(1.25)) as Vec2;
      // a side view's u runs along the wall (mirrored with the side it faces), its v upwards
      const nX = vec3(N.x, N.y.add(rx.y), N.z.sub(rx.x.mul(sx))) as unknown as Vec3;
      const nZ = vec3(N.x.add(rz.x.mul(sz)), N.y.add(rz.y), N.z) as unknown as Vec3;
      const sides = nX.mul(wx).add(nZ.mul(wz)).add(N.mul(1e-3));
      const nRock = normalize(planted ? sides.add(vec3(0, ledge.mul(0.19), 0)) : sides) as unknown as Vec3;
      nW = normalize(mix(nTop, nRock, tRock)) as unknown as Vec3;
    } else nW = nTop;
    const nV = cameraViewMatrix.mul(vec4(nW, 0)).xyz.normalize() as unknown as Vec3;
    // (the bump of `relief`, metres, from its steps between pixels: in view space, where they are not lost in the
    // coordinates' rounding)
    if (relief && !(wild && !look.ridge)) {
      const x = dFdx(positionView) as unknown as Vec3, y = dFdy(positionView) as unknown as Vec3;
      const r1 = cross(y, nV), r2 = cross(nV, x), det = dot(x, r1);
      const lift = r1.mul(dFdx(relief)).add(r2.mul(dFdy(relief))).mul(sign(det));
      mat.normalNode = normalize(nV.mul(abs(det)).sub(lift));
    } else mat.normalNode = nV;
  }
  if (far) distantAir(mat);
  else shadedBefore(mat);
  return mat;
}
