import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, clamp, float, floor, fract, fwidth, max, min, mix, normalMap, normalWorldGeometry, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { grain } from './grain';
import { footprint, litter, numbers } from './litter';
import { layerOf, naturePhotos, photo, photoConcrete, rockOf } from './naturePhotos';
import { HEIGHT_FLOOR, layerTexture } from './surfaceTextures';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';
import { wetness } from './weather';

/**
 * The passes' walls at quality ultra: concrete that has stood in the rain for thirty years. (`concreteMaterial` in
 * `structureMaterials.ts` is the same walls on the other qualities.) What a wall by a mountain road shows, and what
 * this draws:
 *
 *  - every block of a wall of sloped blocks (間知ブロック) is a stone of its own: the texture holds 32, and each place
 *    takes one of them, a tone and a small tilt by its number, so that the low sun and a headlight pick out single
 *    blocks and nothing comes back every two metres;
 *  - water: it runs over the coping and leaves a black crust in tongues of all lengths, thin runs below them, white
 *    lime where it comes out of a joint, a stain under every weep hole (水抜き: one in 3 m²);
 *  - moss in the open joints and where a face stays damp, soil and moss along the foot and on every ledge;
 *  - an expansion joint every 10 m, and the stretch between two of them poured on another day;
 *  - no two places alike: the runs' picture is moved down by the golden ratio at each repeat (`run`: until 12-26 the same white
 *    runs came back every 0.86 m), damp lies in some dozens of metres and leaves others dry.
 *
 * `uv` is in metres (u along the road, v up the face from 0.35 m under the road's edge). The vertices also say, in
 * `wear`: how far below the wall's top they are (m, along the face), and for the cast parts which one it is (`CAST`).
 * No texture of its own: the wall's two and the slow noises, and where the photographed surfaces are there (`naturePhotos.ts`) the
 * mortar's, the cast concrete's and the blocks' grain from those.
 */
export type WeatheredKind = 'block' | 'shotcrete' | 'cast';

/** what a cast part is (`wear.y`): the channel beside the road and its lip; a wall's coping; the frame on a sprayed wall; a poured wall */
export const CAST = { channel: 0, coping: 1, frame: 2, wall: 3 } as const;
/**
 * What a sprayed face is (`wear.y`, whole part): the fields of a frame (the rest over 0.9: the share of them that is planted), mortar
 * on the lumps of the rock, bare rock behind a net (the rest: a number of the stretch's own). See `slopeWorks.ts`.
 */
export const FACE = { frame: 0, mortar: 1, rock: 2 } as const;

/** live for a pair: how much of the weather lies on the walls (1), and how much a block differs from the next (1) */
export const WALLS = { weather: uniform(1), own: uniform(1) };

/** `blockWall` in tools/surface-textures.cjs: metres of its tile, blocks across it */
const TILE = 2, BLOCKS = 4;
/** the sprayed wall's frame (`roadside.ts`): v of the lowest beam, from beam to beam, half a beam; an upright every 2 m */
const BEAM = 1.7226, STOREY = 2.088, HALF = 0.17;

const line = (from: number, to: number, x: Float): Float => smoothstep(from, to, x) as Float;
/** 1 up to `from`, 0 from `to` on */
const until = (from: Float | number, to: Float | number, x: Float): Float => float(1).sub(smoothstep(from as Float, to as Float, x)) as Float;

/** the wall's height over the road here (m), and how many beams its frame has (`wall` in `roadside.ts`) */
const tall = (at: Vec2, below: Float) => at.y.add(below).div(1.044).sub(0.35);
const beams = (height: ReturnType<typeof tall>) => clamp(floor(height.sub(1.8).div(2)).add(1), 0, 3);

/** 水抜き: a pipe of 65 mm every 2 m, every 1.5 m up, and what has run out of it. `where`: whether there are any here */
function weepHoles(at: Vec2, below: Float, run: Vec4, pixel: Float, where: Float = float(1)) {
  const cell = vec2(floor(at.x.div(2)), floor(at.y.sub(0.25).div(1.5)));
  const middle = vec2(cell.x.mul(2).add(1), cell.y.mul(1.5).add(1));
  const from = at.sub(middle), r = from.length() as Float;
  const luck = numbers(cell.add(vec2(907, 57)) as Vec2);
  const there = step(0.4, below.add(from.y)).mul(step(0, cell.y)).mul(where);
  const edge = max(pixel.mul(0.6), 0.003) as Float;
  const rim = until(float(0.04).sub(edge) as Float, float(0.04).add(edge) as Float, r).mul(there) as Float;
  const mouth = until(float(0.032).sub(edge) as Float, float(0.032).add(edge) as Float, r).mul(there) as Float;
  // (one in three is wet the year round and has a long trail, some never ran)
  const long = luck.x.pow(2).mul(1.5).add(0.12);
  const trail = until(0.015, 0.085, abs(from.x.add(run.r.sub(0.5).mul(0.05))).sub(from.y.negate().mul(0.03)) as Float)
    .mul(until(float(0.1), long as Float, from.y.negate() as Float)).mul(step(from.y, 0)).mul(there) as Float;
  return { rim, mouth, trail, luck };
}

export function weatheredConcrete(kind: WeatheredKind): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  mat.userData.lampBeam = 1;
  mat.name = `weathered-${kind}`;
  const at = uv() as unknown as Vec2;
  const wear = attribute('wear', 'vec2') as unknown as Vec2;
  const wet = wetness as unknown as Float;
  const weather = WALLS.weather as unknown as Float, ownWeight = WALLS.own as unknown as Float;
  const macro = layerTexture('macro');
  const below = wear.x as Float;
  // which of the sprayed faces this is (`FACE`), and whether this field of a frame is planted
  const free = step(0.95, wear.y) as Float, rock = step(1.95, wear.y) as Float;
  let planted: Float = float(0);
  /** m of a pixel on the wall */
  const pixel = fwidth(at).length() as Float;

  // The slow noises: patches of some metres (damp corners, days of work), tongues (what runs down from the top), runs
  const slow = texture(macro, at.div(vec2(37, 19))) as unknown as Vec4;
  const tongue = texture(macro, at.div(vec2(3.3, 47)).add(vec2(0.37, at.x.mul(0.1158).add(0.11)))) as unknown as Vec4;
  const run = texture(macro, at.div(vec2(0.86, 11)).add(vec2(slow.a.mul(0.06), at.x.mul(0.4442).add(0.5)))) as unknown as Vec4;
  // … and where on the way a slope is wet at all, over fifty metres
  const place = texture(macro, vec2(at.x.div(211).add(0.13), at.y.div(90).add(0.71))) as unknown as Vec4;
  const wetland = line(0.44, 0.6, place.g.mul(0.7).add(slow.r.mul(0.3)));

  // ---- the concrete itself
  let col: Vec3, normal: Vec3, height: Float, rough: Float, bump: number, own: Vec4 | null = null;
  const dx = at.dFdx(), dy = at.dFdy();
  if (kind === 'block') {
    const g = at.mul(BLOCKS / TILE);
    const diagonal = vec2(g.x.add(g.y), g.x.sub(g.y));
    own = numbers(floor(diagonal).add(vec2(311, 4011)) as Vec2);
    // (a face from another place of the tile: whole blocks along the two diagonals, so that the joints stay in line.
    // The derivatives are the wall's own, or the seam between two blocks would take the coarsest mip)
    const deal = floor(own.xy.mul(vec2(8, 4)));
    const tile = at.div(TILE).add(vec2(deal.x.add(deal.y), deal.x.sub(deal.y)).div(2 * BLOCKS));
    const c = (texture(layerTexture('blockwall_c'), tile) as unknown as { grad(x: unknown, y: unknown): Vec4 }).grad(dx.div(TILE), dy.div(TILE));
    normal = (texture(layerTexture('blockwall_n'), tile) as unknown as { grad(x: unknown, y: unknown): Vec4 }).grad(dx.div(TILE), dy.div(TILE)).rgb as Vec3;
    height = clamp(c.a.sub(HEIGHT_FLOOR).div(1 - HEIGHT_FLOOR), 0, 1) as Float;
    // each block's own tone (some are much darker, water stands in them) and tilt; gone where a block is a pixel
    const seen = until(0.18, 0.5, pixel).mul(ownWeight) as Float;
    const tone = mix(0.76, 1.2, own.z).mul(mix(1, 0.66, step(0.9, own.w)));
    col = c.rgb.mul(vec3(0.75, 0.74, 0.72)).mul(mix(float(1), tone, seen)) as unknown as Vec3;
    normal = normal.add(vec3(own.w.sub(0.5), fract(own.w.mul(7.31)).sub(0.5), 0).mul(0.13).mul(seen)) as unknown as Vec3;
    rough = float(0.9);
    bump = 1.15;
    // (512 texels a metre end two metres before the camera: the grain of the cast stone from a photograph over it)
    if (naturePhotos()) {
      const grain = photoConcrete(at, 'cast', 0.7);
      col = col.mul(mix(vec3(1), grain.colour.div(grain.mean), 0.75)) as unknown as Vec3;
      normal = normal.add(grain.normal.sub(vec3(0.5, 0.5, 1))) as unknown as Vec3;
    }
  } else if (kind === 'shotcrete') {
    const part = wear.y as Float;
    // which field of the frame this is (none where the wall is too low to carry one): each was sprayed by itself
    const total = tall(at, below), storeys = beams(total);
    const field = vec2(floor(at.x.div(2)).mul(step(1.2, total)), min(floor(at.y.sub(BEAM).div(STOREY)).add(1), storeys)) as unknown as Vec2;
    const cell = numbers(field.add(vec2(71, 13)) as Vec2);
    planted = step(cell.x, fract(part).mul(1.12)).mul(free.oneMinus()) as Float;
    // (mortar on the bare slope went on in days' work of some metres, without an edge between)
    own = mix(cell, vec4(slow.a, run.a, slow.g, place.r), free) as unknown as Vec4;
    if (naturePhotos()) {
      // one picture a pixel, chosen by its number: mortar, the rock, or what grows in a planted field
      const mortar = layerOf('sprayed'), stone = rockOf('crag', 'rock'), beds = rockOf('strata', 'rockMossy'), turf = layerOf('grass'), earth = layerOf('bank');
      const other = step(0.5, fract(part.mul(7.3))), tuft = texture(macro, at.div(vec2(2.9, 2.3)).add(own.xy.mul(3))) as unknown as Vec4;
      // (what grows there is sown, `sowFaces` in `nearGrass.ts`; this is the soil under it and, beyond the sixty metres of the blades,
      // what they come to. Its patches have no edge: grass thins out over a pace. Sharp ones on a lawn's green were a carpet in
      // camouflage)
      const cover = tuft.g.mul(0.5).add(tongue.a.mul(0.18)).add(slow.b.mul(0.16)).add(grain().sub(0.5).mul(0.22)).sub(own.y.mul(0.13)) as Float;
      const grown = step(0.3, cover);
      const dry = line(0.3, 0.7, tuft.r.mul(0.6).add(own.w.mul(0.4)));
      const pick = (a: number, b: number, c: number, d: number, e: number) => mix(mix(float(a), mix(float(b), float(c), grown), planted), mix(float(d), float(e), other), rock) as Float;
      const seen = photo(at, pick(mortar.index, earth.index, turf.index, stone.index, beds.index), pick(mortar.metres, earth.metres, turf.metres, stone.metres * 1.5, beds.metres * 1.6), { turn: 0.03, cells: 1.15 });
      // (the rock's pictures are of a sunlit red one; what is cut beside our passes is a grey brown. A slope's grass is no lawn)
      col = seen.colour.mul(seen.open.mul(0.4).add(0.6)).mul(mix(mix(vec3(1), mix(vec3(0.5, 0.56, 0.78), mix(vec3(0.5, 0.46, 0.8), vec3(0.86, 0.6, 1.25), dry), grown), planted), mix(vec3(0.5, 0.66, 0.92).mul(vec3(...stone.tint)), vec3(0.76, 0.84, 0.98).mul(vec3(...beds.tint)), other), rock)).mul(mix(float(1), mix(float(0.78), 1.18, own.z), ownWeight)) as unknown as Vec3;
      normal = vec3(seen.slope.mul(0.5).mul(mix(float(1), 1.5, max(rock, planted))).add(0.5), 1) as unknown as Vec3;
      height = seen.height;
    } else {
    const tile = at.div(3).add(own.xy);
    const c = (texture(layerTexture('shotcrete_c'), tile) as unknown as { grad(x: unknown, y: unknown): Vec4 }).grad(dx.div(3), dy.div(3));
    normal = (texture(layerTexture('shotcrete_n'), tile) as unknown as { grad(x: unknown, y: unknown): Vec4 }).grad(dx.div(3), dy.div(3)).rgb as Vec3;
    height = clamp(c.a.sub(HEIGHT_FLOOR).div(1 - HEIGHT_FLOOR), 0, 1) as Float;
    // (the photograph is of a stained floor: mortar is grey, the brown comes with the soil)
    const grey = c.rgb.dot(vec3(0.3, 0.55, 0.15));
    col = mix(c.rgb, vec3(grey).mul(vec3(1.01, 1, 0.95)), 0.62).mul(0.56).mul(mix(float(1), mix(float(0.8), 1.16, own.z), ownWeight)) as unknown as Vec3;
    }
    rough = float(0.95);
    bump = 1.5;
  } else if (naturePhotos()) {
    const c = photoConcrete(at, 'cast', 1);
    normal = c.normal;
    height = c.height;
    col = c.colour;
    rough = float(0.9);
    bump = 1.1;
  } else {
    const c = texture(layerTexture('concrete_c'), at.div(2.4)) as unknown as Vec4;
    normal = (texture(layerTexture('concrete_n'), at.div(2.4)) as unknown as Vec4).rgb as unknown as Vec3;
    height = clamp(c.a.sub(HEIGHT_FLOOR).div(1 - HEIGHT_FLOOR), 0, 1) as Float;
    col = c.rgb.mul(vec3(0.42, 0.42, 0.405)) as unknown as Vec3;
    rough = float(0.87);
    bump = 0.8;
  }

  // ---- the weather
  // days of work: from one expansion joint to the next, and slow patches
  const bay = at.x.div(10);
  const day = fract(floor(bay).mul(0.618).add(0.3));
  col = col.mul(slow.r.mul(0.34).add(0.83)).mul(day.mul(0.14).add(0.93)) as unknown as Vec3;
  const up = clamp(normalWorldGeometry.y, 0, 1) as Float;
  let crust: Float, moss: Float, soil: Float, lime: Float = float(0), fallen: Float | null = null, leafCol: Vec3 | null = null, cushion: Float | null = null;
  const damp = line(0.42, 0.72, slow.g);
  if (kind === 'cast') {
    // (the poured wall has its own part of this: `wall`)
    const wall = step(2.5, wear.y) as Float, part = min(wear.y, 2.5).mul(wall.mul(0.42).oneMinus()) as Float;
    const ledge = line(0.55, 0.9, up);
    const channel = until(0.4, 0.6, part) as Float;
    const frame = line(1.4, 1.6, part);
    // a coping and a beam are black where water runs over their arris, and moss sits on what faces the sky; the lip
    // beside the road is kept bare by the wheels' spray and the broom, but for the line along the wall's foot
    crust = clamp(line(0.42, 0.75, tongue.r).mul(0.5).add(line(0.5, 0.8, run.g).mul(0.45)), 0, 1).mul(mix(float(1), 0.35, channel)) as Float;
    moss = ledge.mul(line(0.45, 0.62, slow.g.mul(0.55).add(run.a.mul(0.45)))).mul(mix(float(0.75), 0.4, channel)) as Float;
    soil = clamp(ledge.mul(frame).mul(0.8).add(ledge.mul(line(0.45, 0.7, run.b)).mul(0.5)), 0, 1) as Float;
    // The channel's floor (v 0.45 … 0.95 of its profile, `GUTTER` in `roadside.ts`) is never empty: mud, and the
    // leaves of a year, in drifts between the stretches the water keeps open. A few lie on its lips.
    const floorOf = line(0.42, 0.5, at.y).mul(until(0.9, 0.98, at.y)).mul(channel);
    const drift = line(0.36, 0.62, slow.b.mul(0.45).add(tongue.a.mul(0.55)));
    const heaped = texture(layerTexture('floor_c'), at.div(1.7)) as unknown as Vec4;
    const heap = floorOf.mul(drift) as Float;
    const leaves = litter(at, channel.mul(floorOf.mul(0.5).add(0.06)).mul(drift.mul(0.8).add(0.2)) as Float, footprint(at));
    fallen = max(heap, leaves.cover) as Float;
    leafCol = mix(heaped.rgb.mul(vec3(0.52, 0.47, 0.42)), leaves.colour, leaves.cover) as unknown as Vec3;
    soil = max(soil, floorOf.mul(0.7)) as Float;
    // The poured wall: panels of 1.8 by 0.9 m, each with its own skin and a line of paste round it, the plugs of their ties, and the
    // water that comes over the coping in tongues and out of the holes in long brown runs
    const panel = vec2(at.x.div(1.8), at.y.add(0.35).div(0.9)), its = numbers(floor(panel).add(vec2(17, 409)) as Vec2);
    const fromJoint = min(abs(fract(panel.x.add(0.5)).sub(0.5)).mul(1.8), abs(fract(panel.y.add(0.5)).sub(0.5)).mul(0.9)) as Float;
    const paste = until(float(0.003), float(0.008).add(pixel) as Float, fromJoint).mul(min(float(0.012).div(pixel.max(1e-4)), 1));
    const tie = vec2(abs(fract(at.x.div(0.6)).sub(0.5)).mul(0.6), abs(fract(at.y.add(0.35).div(0.45)).sub(0.5)).mul(0.45)).length();
    const plug = until(float(0.012), float(0.016).add(pixel) as Float, tie as Float).mul(min(float(0.03).div(pixel.max(1e-4)), 1).pow(2));
    const joint = abs(fract(bay.add(0.5)).sub(0.5)).mul(10) as Float;
    const felt = until(float(0.006), float(0.011).add(pixel) as Float, joint).mul(min(float(0.02).div(pixel.max(1e-4)), 1));
    col = col.mul(mix(float(1), its.z.mul(0.2).add(0.88).mul(paste.mul(0.3).oneMinus()).mul(plug.mul(0.35).oneMinus()).mul(felt.mul(0.75).oneMinus()), wall)) as unknown as Vec3;
    const holes = weepHoles(at, below, run, pixel), reach = tongue.r.pow(2).mul(3.2).add(0.08);
    const washed = max(until(reach.mul(0.3) as Float, reach as Float, below).mul(run.g.mul(0.5).add(0.5)), line(0.54, 0.76, run.r).mul(line(0.4, 0.66, tongue.b)).mul(until(0.8, 5, below)).mul(0.55).mul(wetland)) as Float;
    crust = mix(crust, max(washed, holes.trail.mul(0.75)), wall) as Float;
    const foot = until(0.35, 1.2, at.y.add(run.a.sub(0.5).mul(0.9)) as Float);
    soil = mix(soil, foot.mul(0.55), wall) as Float;
    moss = mix(moss, clamp(foot.mul(wetland).mul(line(0.42, 0.62, slow.g)).add(holes.trail.mul(wetland).mul(line(0.4, 0.7, holes.luck.w)).mul(0.6)), 0, 1), wall) as Float;
    lime = line(0.72, 0.92, run.b).mul(line(0.52, 0.66, tongue.g)).mul(line(0.52, 0.64, place.b)).mul(wall).mul(0.8) as Float;
    fallen = fallen.mul(wall.oneMinus()) as Float;
    col = mix(col, vec3(0.2, 0.2, 0.19), holes.rim.mul(wall)) as unknown as Vec3;
    col = mix(col, vec3(0.006), holes.mouth.mul(wall)) as unknown as Vec3;
  } else {
    // the crust: from the coping down, in tongues of all lengths
    const reach = tongue.r.pow(2).mul(4.6).add(0.12);
    crust = until(reach.mul(0.3) as Float, reach as Float, below).mul(run.g.mul(0.5).add(0.55)) as Float;
    // … thin runs further down, thinning out
    crust = max(crust, line(0.52, 0.74, run.r).mul(line(0.35, 0.65, tongue.b)).mul(0.6).mul(until(1, 5, below))) as Float;
    // (how high the damp climbs is another matter every few metres, and in every field of a frame)
    const climb = slow.a.sub(0.5).mul(1.7).add(tongue.g.sub(0.5).mul(1.3)).add(kind === 'shotcrete' ? own!.x.sub(0.5).mul(0.8) : 0);
    const foot = until(0.35, 1.15, at.y.add(run.a.sub(0.5).mul(0.55)).add(climb) as Float);
    soil = foot.mul(0.75) as Float;
    const hollow = until(0.16, 0.42, height);
    const wetSide = line(0.44, 0.62, slow.g.mul(0.7).add(run.a.mul(0.3)).add(foot.mul(0.16))).mul(wetland.mul(0.9).add(0.1));
    if (kind === 'block') {
      // moss grows in the open joints, and as a film on single blocks
      moss = clamp(hollow.mul(wetSide.mul(0.95)).add(wetSide.mul(line(0.45, 0.95, own!.z.oneMinus().mul(0.7).add(run.b.mul(0.5)))).mul(0.55)), 0, 1) as Float;
      // lime comes out of a joint and runs over the block under it
      const g = at.mul(BLOCKS / TILE);
      const under = min(fract(g.x.add(g.y)).oneMinus(), fract(g.x.sub(g.y))).mul(TILE / BLOCKS);
      lime = until(0.02, 0.34, under as Float).mul(line(0.6, 0.78, run.b)).mul(line(0.5, 0.68, tongue.g)) as Float;
    } else {
      const taken = line(0.3, 0.62, own!.y.mul(0.5).add(slow.b.mul(0.55)));
      moss = clamp(foot.mul(wetSide).add(hollow.mul(wetSide).mul(0.6)).mul(taken.mul(0.85).add(0.15)), 0, 1).mul(planted.oneMinus()) as Float;
      // under each beam and the coping it stays dark, on each beam soil gathers and the first moss
      const storey = at.y.sub(BEAM).div(STOREY), rise = fract(storey).mul(STOREY);
      const which = floor(storey), last = beams(tall(at, below)).sub(1);
      const framed = free.oneMinus();
      const drip = until(0, 0.75, float(STOREY - HALF).sub(rise).sub(run.g.mul(0.5)) as Float).mul(step(which.add(1), last)).mul(framed);
      const lies = until(0.02, 0.4, rise.sub(HALF).sub(run.a.mul(0.22)) as Float).mul(step(0, storey)).mul(step(which, last)).mul(framed);
      const corner = until(0.02, 0.3, abs(fract(at.x.div(2).add(0.5)).sub(0.5)).mul(2).sub(HALF) as Float);
      crust = max(crust, drip.mul(0.6)) as Float;
      soil = clamp(soil.add(lies.mul(corner.mul(0.4).add(0.6))), 0, 1) as Float;
      moss = clamp(moss.add(lies.mul(line(0.4, 0.65, slow.g.mul(0.5).add(run.r.mul(0.5)))).mul(wetland).mul(0.8)), 0, 1) as Float;
      // (lime in some fields only, those with a leak behind them)
      lime = line(0.7, 0.92, run.b).mul(line(0.55, 0.72, tongue.g)).mul(line(0.52, 0.64, place.b)).mul(planted.oneMinus()).mul(rock.oneMinus()).mul(0.85) as Float;
      // rock is dark where water stands in its clefts, not from a coping it has not got
      crust = crust.mul(mix(float(1), 0.45, max(rock, planted))) as Float;
      soil = soil.mul(mix(float(1), 0.35, max(rock, planted))) as Float;
    }
    // weep holes: each has its own trail (none in a planted field, none in the rock)
    const { rim, mouth, trail, luck } = weepHoles(at, below, run, pixel, planted.oneMinus().mul(rock.oneMinus()) as Float);
    const white = step(0.62, luck.y);
    crust = max(crust, trail.mul(mix(float(0.95), 0.2, white)).mul(luck.z.mul(0.5).add(0.5))) as Float;
    lime = max(lime, trail.mul(white).mul(0.85)) as Float;
    moss = max(moss, trail.mul(white.oneMinus()).mul(line(0.4, 0.7, luck.w)).mul(0.8)) as Float;
    col = mix(col, vec3(0.24, 0.24, 0.225), rim) as unknown as Vec3;
    col = mix(col, vec3(0.006), mouth) as unknown as Vec3;
    // the expansion joint: 20 mm of felt, straight through the blocks (a skin of mortar has none)
    const gap = abs(fract(bay.add(0.5)).sub(0.5)).mul(10) as Float;
    const felt = until(float(0.008).sub(pixel.mul(0.4)).max(0) as Float, float(0.012).add(pixel.mul(0.7)) as Float, gap).mul(min(float(0.02).div(pixel.max(1e-4)), 1));
    col = col.mul(felt.mul(0.75).mul(kind === 'block' ? 1 : 0).oneMinus()) as unknown as Vec3;
    // (from two metres moss is cushions with a rim: it takes hold in the pits and closes from there. As a soft film the runs
    // above were green stripes painted down the wall. Quality ultra, over the photographed mortar)
    if (naturePhotos()) {
      const cushions = texture(macro, at.div(vec2(1.9, 1.7)).add(vec2(0.11, slow.b.mul(0.1)))) as unknown as Vec4;
      const torn = cushions.g.mul(0.62).add(cushions.a.mul(0.2)).add(height.mul(0.42)).sub(0.07) as Float;
      moss = mix(smoothstep(torn, torn.add(0.2), moss.mul(1.05)), moss, line(0.05, 0.2, pixel)) as Float;
      // (young tips on old brown pads, not the streaks of the water that feeds it: those run a metre apart, all alike)
      cushion = cushions.b.mul(0.75).add(cushions.r.mul(0.35)).add(height.mul(0.75)).add(0.12) as Float;
    }
  }
  crust = crust.mul(weather) as Float;
  // (lime dries in crusts and drops, thick in the middle of a run and nothing at its edge)
  lime = lime.mul(weather).mul(line(0.25, 0.8, run.a.mul(0.45).add(height.mul(0.35)).add(lime.mul(0.4)))) as Float;
  moss = moss.mul(weather) as Float;
  soil = soil.mul(weather) as Float;
  // (the crust sits in the pores first: what stands out is worn pale again)
  col = col.mul(mix(vec3(1), vec3(0.3, 0.3, 0.295), crust.mul(mix(float(1), 0.62, height)))) as unknown as Vec3;
  col = mix(col, vec3(0.46, 0.45, 0.42), lime.mul(0.55)) as unknown as Vec3;
  col = mix(col, vec3(0.052, 0.042, 0.03).mul(run.a.mul(0.9).add(0.55)), soil.mul(0.72)) as unknown as Vec3;
  col = mix(col, vec3(0.045, 0.066, 0.02).mul(cushion ?? run.g.mul(1.5).add(height.mul(0.7)).add(0.2)), moss.mul(0.86)) as unknown as Vec3;
  rough = mix(rough, float(0.97), max(moss, soil)) as Float;
  if (fallen && leafCol) {
    col = mix(col, leafCol, fallen.mul(weather)) as unknown as Vec3;
    rough = mix(rough, float(0.85), fallen.mul(weather)) as Float;
  }

  // Rain: the pores hold water, a film runs where it always ran, a ledge keeps more of it
  const film = crust.mul(0.4).add(height.oneMinus().mul(0.45)).add(damp.mul(0.16)).add(up.mul(0.3)).clamp(0, 1) as Float;
  col = col.mul(float(1).sub(wet.mul(film.mul(0.27).add(0.27)))) as unknown as Vec3;
  rough = rough.mul(float(1).sub(wet.mul(film.mul(0.31).add(0.31)).mul(moss.mul(0.7).oneMinus()))) as Float;
  mat.colorNode = vec4(col, 1);
  mat.roughnessNode = clamp(rough, 0.05, 1);
  mat.normalNode = normalMap(normal, vec2(bump, bump));
  return mat;
}
