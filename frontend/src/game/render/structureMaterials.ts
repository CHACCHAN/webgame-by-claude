import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, abs, attribute, cameraProjectionMatrix, clamp, float, floor, fract, fwidth, max, min, mix, modelViewMatrix, normalMap, normalWorldGeometry, positionLocal, positionPrevious, positionWorld,
  screenSize, smoothstep, step, texture, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { BLOCK_METRES, BLOCK_TILE, blockAt, blockTile } from './blockWall';
import { naturePhotos, photoConcrete } from './naturePhotos';
import { retroreflective } from './retroreflect';
import { layerTexture, type LayerName } from './surfaceTextures';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';
import { wetness } from './weather';

/**
 * What the things built along the road are made of (render/roadside.ts, the rock shed, the bridge, the autobahn's
 * walls). All of them read `uv` in metres (u along the road, v up the face from its foot), so a texture has its true
 * size on every part.
 *
 *  - concrete: cast in place (kerbs, gutters, copings, the slope frames), cast against formwork (rock shed, bridge:
 *    panel joints and tie holes), sprayed on a cut slope (吹付), or the wall of sloped blocks (間知ブロック). Rain
 *    water runs down a face in streaks, the foot of a wall is green, everything darkens when wet. (At quality ultra
 *    the passes' walls, copings and gutters are `weatheredConcrete.ts`.)
 *  - metal: one material for every steel part; a vertex says what it is (`tint` = colour and height, `pbr` = metalness,
 *    roughness), so a whole stretch of roadside steel is one draw call.
 *  - lens: the delineators' lenses throw a vehicle's headlights back to it (`retroreflect.ts`), drawn at least a
 *    pixel or two wide.
 *  - net: the rockfall fence's wire mesh, cut out of a sheet by a mask (no blending).
 */
export type ConcreteKind = 'cast' | 'formed' | 'shotcrete' | 'block';

const LAYER: Record<ConcreteKind, { c: LayerName; n: LayerName; tile: number | readonly [number, number]; tint: [number, number, number]; rough: number; bump: number }> = {
  cast: { c: 'concrete_c', n: 'concrete_n', tile: 2.4, tint: [0.4, 0.4, 0.39], rough: 0.86, bump: 0.7 },
  formed: { c: 'concrete_c', n: 'concrete_n', tile: 2.4, tint: [0.36, 0.36, 0.35], rough: 0.82, bump: 0.6 },
  shotcrete: { c: 'shotcrete_c', n: 'shotcrete_n', tile: 3, tint: [0.52, 0.51, 0.5], rough: 0.95, bump: 1.4 },
  block: { c: 'blockwall_c', n: 'blockwall_n', tile: BLOCK_METRES, tint: [0.57, 0.575, 0.54], rough: 0.9, bump: 1.2 },
};

/** the mean colour (linear) of the photographed concretes: what weathered concrete has out of doors */
const PHOTO_TONE: Record<ConcreteKind, [number, number, number]> = { cast: [0.21, 0.196, 0.168], formed: [0.195, 0.182, 0.156], shotcrete: [0.148, 0.136, 0.115], block: [0, 0, 0] };

export function concreteMaterial(kind: ConcreteKind, opts: { doubleSide?: boolean; brightness?: number; uvScale?: number } = {}): MeshStandardNodeMaterial {
  const L = LAYER[kind];
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1, side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide });
  // the pool under a street lamp falls on walls, kerbs and decks as on the road (`render/lampField.ts`)
  mat.userData.lampBeam = 1;
  mat.name = `concrete-${kind}`;
  // (`uvScale`: for geometry whose uv is not in metres, the metres one unit of it stands for)
  const at = (opts.uvScale ? uv().mul(opts.uvScale) : uv()) as unknown as Vec2;
  const wet = wetness as unknown as Float;
  const macro = layerTexture('macro');
  // (a wall of blocks: each place takes one of the picture's 48 by its number, with a tone of its own, or the same stones come back
  // every two metres. The derivatives are the wall's, or the seam between two blocks would take the coarsest mip)
  const own = kind === 'block' ? (texture(macro, blockAt(at).id.mul(vec2(0.1549, 0.3717)).add(0.013)).level(float(0)) as unknown as Vec4) : null;
  const metres = typeof L.tile === 'number' ? float(L.tile) : vec2(...L.tile);
  const tile = (own ? blockTile(at, floor(fract(own.xy.mul(37)).mul(vec2(BLOCK_TILE.across, BLOCK_TILE.courses))) as unknown as Vec2) : at.div(metres)) as Vec2;
  const read = (name: LayerName): Vec4 => {
    const t = texture(layerTexture(name), tile) as unknown as Vec4 & { grad(x: unknown, y: unknown): Vec4 };
    return own ? t.grad(at.dFdx().div(metres), at.dFdy().div(metres)) : t;
  };
  // (quality ultra: from a photograph of such concrete, laid without a repeat, brought to the same tone)
  const photo = naturePhotos() && kind !== 'block' ? photoConcrete(at, kind === 'shotcrete' ? 'sprayed' : 'cast', L.bump) : null;
  const c = photo ? (vec4(photo.colour, photo.height) as unknown as Vec4) : read(L.c);
  let col = (photo ? photo.colour.div(photo.mean).mul(vec3(...PHOTO_TONE[kind])) : c.rgb.mul(vec3(...L.tint))) as unknown as Vec3;
  let rough: Float = float(L.rough);
  // slow change along the wall: pours of different days, patches that stay damp
  const slow = texture(macro, at.div(vec2(37, 19))) as unknown as Vec4;
  col = col.mul(slow.r.mul(0.36).add(0.8)) as unknown as Vec3;
  // water runs down the face: dark streaks, drawn out along v
  const run = texture(macro, vec2(at.x.div(2.3), at.y.div(31))) as unknown as Vec4;
  const streak = smoothstep(0.52, 0.8, run.g.mul(0.7).add(slow.b.mul(0.3))) as Float;
  col = col.mul(mix(float(1), float(0.62), streak.mul(kind === 'cast' ? 0.5 : 1))) as unknown as Vec3;

  // (its tone only while a block is wider than a pixel or two: past that a far wall was a flicker of single stones; the tones' mean is 0.98)
  if (own) col = col.mul(mix(fract(own.b.mul(23)).mul(0.36).add(0.8), float(1), smoothstep(0.18, 0.5, (fwidth(at) as unknown as Vec2).length()))) as unknown as Vec3;
  if (kind === 'formed') {
    // formwork: a panel joint every 1.8 m × 0.9 m, a tie hole at the panels' quarter points
    const g = at.div(vec2(1.8, 0.9)) as Vec2;
    const f = fract(g) as Vec2;
    const edge = min(min(f.x, float(1).sub(f.x)).mul(1.8), min(f.y, float(1).sub(f.y)).mul(0.9)) as Float;
    const joint = smoothstep(0.012, 0.004, edge) as Float;
    const hole = vec2(abs(fract(g.x.mul(2)).sub(0.5)).mul(0.9), abs(f.y.sub(0.5)).mul(0.9)).length() as Float;
    const tie = smoothstep(0.022, 0.014, hole) as Float;
    col = col.mul(float(1).sub(max(joint.mul(0.45), tie.mul(0.75)))) as unknown as Vec3;
    // each panel a shade of its own
    const panel = texture(macro, g.floor().add(0.5).div(64)) as unknown as Vec4;
    col = col.mul(panel.a.mul(0.22).add(0.89)) as unknown as Vec3;
  }
  if (kind === 'shotcrete' || kind === 'block' || kind === 'formed') {
    // the foot of a wall: splashed dirt, then moss where it stays wet
    const foot = smoothstep(1.1, 0.0, at.y.add(run.r.sub(0.5).mul(0.9))) as Float;
    const moss = foot.mul(smoothstep(0.4, 0.7, slow.g)).mul(kind === 'formed' ? 0.45 : 0.8) as Float;
    col = mix(col, col.mul(vec3(0.5, 0.48, 0.42)), foot.mul(0.6)) as unknown as Vec3;
    col = mix(col, vec3(0.035, 0.06, 0.022).mul(c.a.mul(0.8).add(0.5)), moss) as unknown as Vec3;
    rough = mix(rough, float(0.97), moss) as Float;
  }
  if (opts.brightness !== undefined && opts.brightness !== 1) col = col.mul(opts.brightness) as unknown as Vec3;
  // Pores in the scan hold water. A ledge collects a smoother film than the wall underneath it.
  const up = clamp(normalWorldGeometry.y, 0, 1) as Float;
  const damp = streak.mul(0.46).add(float(1).sub(c.a).mul(0.55)).add(up.mul(0.36)).clamp(0, 1) as Float;
  col = col.mul(float(1).sub(wet.mul(damp.mul(0.27).add(0.27)))) as unknown as Vec3;
  rough = rough.mul(float(1).sub(wet.mul(damp.mul(0.31).add(0.31)))) as Float;
  mat.colorNode = vec4(col, 1);
  mat.roughnessNode = clamp(rough, 0.05, 1);
  mat.normalNode = photo ? normalMap(photo.normal) : normalMap(read(L.n), vec2(L.bump, L.bump));
  return mat;
}

/** what a steel part is: colour (linear), metalness, roughness */
export const METAL = {
  // the guardrail's white paint over galvanised steel
  galvanised: [0.61, 0.63, 0.61, 0.12, 0.44],
  bare: [0.41, 0.44, 0.45, 0.78, 0.41],
  grating: [0.1, 0.105, 0.11, 0.72, 0.55],
  post_white: [0.74, 0.74, 0.7, 0, 0.5],
  // the posts and spacers of a rockfall fence: the dark brown baked on where the view matters (the maker's 景観対策仕様), gone matt, or
  // hot-dip zinc as it comes (標準仕様), dull after some winters. (Neither rusts in patches as bare steel does: `metalMaterial`)
  brown: [0.064, 0.047, 0.037, 0.3, 0.62],
  zinc: [0.33, 0.345, 0.345, 0.34, 0.56],
  pit: [0.003, 0.003, 0.003, 0, 1],
  blue: [0.02, 0.09, 0.3, 0, 0.5],
  // the handrail along the lake (`townStreets.ts`): dark square posts, matt, so that rails thinner than a pixel do not flicker
  rope: [0.15, 0.155, 0.15, 0.5, 0.65],
} satisfies Record<string, [number, number, number, number, number]>;
export type Metal = keyof typeof METAL;

/**
 * Added to a guardrail's `uv.y`, which is then where in its length of 4 m a vertex lies (m, in the traffic's direction; other parts: their
 * height). `back`: a length laid against the course's direction, on the right of the road; `end` on top of it: the module with the end plate.
 */
export const SPAN = { on: 10, back: 20, end: 20 };
/** a guardrail's roughness where a car has scraped along it, over that of its paint (`METAL.galvanised`): how `metalMaterial` is told */
export const SCUFFED = 0.3;

export function metalMaterial(layout: 'road' | 'motorway' = 'road'): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  mat.userData.lampBeam = 1;
  mat.name = 'roadside-metal';
  const tint = attribute('tint', 'vec4') as unknown as Vec4;
  const pbr = attribute('pbr', 'vec2') as unknown as Vec2;
  const at = uv() as unknown as Vec2;
  const wet = wetness as unknown as Float;
  const macro = layerTexture('macro');
  // Carry both layers across the road's 4 m sections. The motorway is
  // eastbound, so even its instanced bays have a continuous length axis.
  // In the passes use the existing road distance through every hairpin.
  // Take different rows of the noise as the rail turns across the land.
  const bay = layout === 'motorway';
  const site = positionWorld.xz as Vec2;
  // METAL.galvanised alone has this metalness. Allow for unorm16.
  const rail = bay ? float(1) : float(1).sub(smoothstep(0.001, 0.01, pbr.x.sub(METAL.galvanised[3]).abs()));
  // The distant strip has fewer folds, but stores the same true
  // height as the raised face in the fourth tint channel.
  const strip = bay ? vec2(site.x, tint.a) : vec2(at.x, mix(at.y, tint.a, rail));
  const a = site.dot(vec2(0.056, -0.043)).mul(rail);
  const b = site.dot(vec2(0.091, 0.117)).mul(rail);
  // A rail is hung in lengths of 4 m, each with a life of its own (`first`: where the length begins, `SPAN`), and what marks it runs
  // along it: grit, sleeves, the odd car. (Until 12-26 the fine noise stood upright and came back every 0.29 m: on the
  // folds of every length the same row of dark S's.)
  const bolted = step(SPAN.on, at.y), last = step(SPAN.on + SPAN.end, at.y), code = at.y.sub(last.mul(SPAN.end)), turned = step(SPAN.back, code);
  const span = code.sub(SPAN.on).sub(turned.mul(SPAN.back - SPAN.on)).toVar();
  // (one beam ends 0.165 beyond the post in the middle of a length, the next goes on: `first` = the road's metre at a beam's middle)
  const next = step(2.166, span).mul(float(1).sub(last)).mul(4);
  const first = mix(floor(at.x.div(4)).mul(4), at.x.sub(span.sub(next).mul(float(1).sub(turned.mul(2)))), bolted), own = fract(vec2(first.mul(0.1545085), first.mul(0.0931).add(0.37)));
  const long = bay ? float(0) : rail;
  const n = texture(macro, strip.div(vec2(4.7, 1.6)).add(vec2(b.mul(0.33), a)).add(own.yx.mul(long))) as unknown as Vec4;
  const fine = texture(macro, mix(strip.div(vec2(0.29, 1.1)).add(vec2(a.mul(0.8), b)), vec2(at.x.div(5.3).add(own.x), tint.a.div(0.74).add(own.y)), long)) as unknown as Vec4;
  const spray = float(1).sub(smoothstep(0.05, 0.85, tint.a)) as Float;
  const grime = smoothstep(0.4, 0.92, n.g.mul(0.5).add(fine.b.mul(0.35)).add(spray.mul(0.27))) as Float;
  // Flecks of dull zinc show through the white paint before the
  // coating is eaten through. The motorway has exposed steel already.
  const wear = n.a.mul(0.58).add(fine.a.mul(0.42));
  // (what scrapes along a rail leaves its mark along it. With the fine noise, which hangs down like rain, the bare places were
  // dark hooks across the beam, the same row of them on every length)
  const scrape = bay ? null : (texture(macro, strip.div(vec2(1.43, 0.23)).add(vec2(b.mul(1.3), a.mul(1.7)))) as unknown as Vec4);
  // (half the lengths have been painted again; where a car went along it the paint is off in long streaks)
  const scuffed = clamp(pbr.y.sub(METAL.galvanised[4]).div(SCUFFED), 0, 1).mul(bolted);
  const flake = scrape ? smoothstep(0.76, 0.9, scrape.a.mul(0.6).add(n.a.mul(0.4)).sub(step(0.5, own.y).mul(0.2)).add(scuffed.mul(0.34))).mul(rail) : float(0);
  let rusty = smoothstep(0.73, 0.91, wear.sub(rail.mul(0.068))).mul(bay ? smoothstep(0.03, 0.12, pbr.x) : smoothstep(0.36, 0.5, pbr.x)) as Float;
  let stained: Float = float(0);
  if (!bay) {
    // A painted rail rusts where it is bolted, all in the middle of a length: there one beam ends over the next and the post holds both.
    // On some of them the rain draws the stain down over the paint. A post rusts at its foot, and on some lengths the paint has come off
    // the beam's lower edge, where the wet hangs and the snow and the grass rub: there it is brown for metres. Elsewhere a few small
    // scabs. (Until 12-25 the slow noise alone said where: brown patches with sharp edges, which the folds of the beam bent into
    // chevrons, anywhere along the rail.)
    const from = abs(span.sub(2)).toVar();
    const luck = fract(first.mul(0.6180340).add(step(2, span).mul(0.37)));
    const near = float(1).sub(smoothstep(0.012, luck.mul(0.07).add(0.05), abs(from.sub(0.1)).add(fine.r.sub(0.5).mul(0.06))));
    const under = float(1).sub(smoothstep(0.6, 0.66, tint.a));
    const run = near.mul(under).mul(bolted).mul(smoothstep(0.38, 0.8, luck));
    const foot = float(1).sub(smoothstep(0.02, 0.13, tint.a.add(fine.b.sub(0.5).mul(0.1)))).mul(bolted);
    // (chips of a few centimetres, many on one beam and none on the next: what stones and a mower's blade have knocked off)
    const chip = texture(macro, vec2(at.x.div(0.47).add(own.y), tint.a.div(0.19))) as unknown as Vec4;
    const scab = smoothstep(0.83, 0.87, chip.a.mul(0.5).add(chip.r.mul(0.15)).add(fine.a.mul(0.12)).add(n.b.mul(0.23)).add(scuffed.mul(0.05)).sub(own.y.sub(0.35).mul(0.09)));
    // (m over the beam's lower edge, 0.425 over the road; the post does not have it: it is nearer than 0.06 to the middle)
    const hem = tint.a.sub(0.425), beam = step(-0.005, hem).mul(smoothstep(0.06, 0.07, from)).mul(bolted);
    const eaten = smoothstep(0.5, 0.95, own.x).mul(0.05).add(0.004);
    const edge = beam.mul(float(1).sub(smoothstep(0.55, 1, hem.div(eaten.mul(n.b.mul(1.5).add(fine.a.mul(0.9))).add(0.001)))));
    // the raw end of the upper sheet with the dark of the gap behind it, never thinner than the picture can show
    const wide = max(fwidth(span), 0.005);
    const lap = beam.mul(float(1).sub(smoothstep(0, wide, abs(span.sub(mix(2.166, 1.838, last)))))).mul(float(0.005).div(wide));
    stained = clamp(run.mul(0.75).add(foot.mul(0.6)), 0, 1).mul(rail) as Float;
    rusty = mix(rusty, max(max(scab.mul(0.8), run.mul(smoothstep(0.55, 0.9, fine.g)).mul(0.7)), max(edge.mul(0.92), lap.mul(0.85))), rail) as Float;
  }
  const paint = tint.rgb.mul(n.r.mul(0.29).add(0.84)).mul(float(1).sub(grime.mul(vec3(0.31, 0.35, 0.4)))).mul(mix(vec3(1), vec3(0.62, 0.42, 0.27), stained));
  const exposed = mix(paint, vec3(0.43, 0.45, 0.45).mul(fine.b.mul(0.36).add(0.79)), flake);
  const col = mix(exposed, vec3(0.13, 0.065, 0.035), rusty) as unknown as Vec3;
  const water = wet.mul(fine.g.mul(0.25).add(0.64).add(clamp(normalWorldGeometry.y, 0, 1).mul(0.11))) as Float;
  mat.colorNode = vec4(col.mul(float(1).sub(water.mul(grime.mul(0.18).add(0.07)))), 1);
  mat.metalnessNode = mix(pbr.x, 0.54, flake).mul(float(1).sub(rusty));
  const dry = pbr.y.add(grime.mul(0.15)).add(rusty.mul(0.28)).add(fine.r.sub(0.5).mul(0.12)) as Float;
  mat.roughnessNode = clamp(dry.mul(float(1).sub(water.mul(0.54))), 0.24, 1);
  mat.normalNode = normalMap(vec3(fine.rg, 1), vec2(0.042, 0.024));
  return mat;
}

/** Reflecting tape (sign sheeting: `retroreflect.ts`) stuck on steel, one colour a vertex; the road's film of dirt is thickest low down. */
export function tapeMaterial(): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0 });
  mat.name = 'reflecting-tape';
  mat.userData.lampBeam = 1;
  // (8 mm before the beam: beyond 100 m the two would fight)
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -4;
  mat.colorNode = vec4(attribute('tint', 'vec3') as unknown as Vec3, 1);
  return retroreflective(mat, 'sheet');
}

/** the smallest a lens is drawn (pixels of the picture as drawn, across and up): `lensMaterial` */
export const LENS_PX = 2;

/**
 * The lenses of delineators (cube-corner reflectors): they send a vehicle's headlights back to it
 * (`retroreflect.ts`), so they are bright to the driver whose lamps meet them and dark from anywhere else. Until
 * 12-16 they glowed when the camera looked at them, whatever lamps there were.
 *
 * A lens is 6–10 cm across: beyond some 50 m it is smaller than a pixel, and a point of light that small is drawn in
 * one frame and missed in the next (a chain of delineators twinkled at speed). So each lens is drawn at least
 * `LENS_PX` across and up, grown about its own middle, and its colour is divided by what it grew: a pixel gets the
 * light the lens would have given it, steadily (the bloom does the rest, as a camera's lens does). The pixels are
 * those of the target the scene is drawn into (`screenSize`): fewer than the screen's under the upscaler, at quality
 * low (a phone's 480 lines) and when the dynamic resolution steps down (counted on a 1080-line screen, a lens was
 * under one drawn pixel there and twinkled again).
 *
 * The geometry says per vertex: `tint` (the lens' colour), `lensAt` (its middle, in the mesh's frame, whose y is
 * up) and `lensSize` (its width and height, m). One material, one mesh a course.
 */
export function lensMaterial(): MeshStandardNodeMaterial {
  // (front faces only: a lens sends light back only towards the way it faces. Drawn on both sides, the Leitpfosten of
  // the median, which face the other carriageway, lit up as white points in the player's lamps, and the back of each
  // lens, grown to `LENS_PX`, stood past its post)
  const mat = new MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0 });
  mat.name = 'reflector-lens';
  const tint = attribute('tint', 'vec3') as unknown as Vec3;
  const at = attribute('lensAt', 'vec3') as unknown as Vec3;
  const size = attribute('lensSize', 'vec2') as unknown as Vec2;
  // what one drawn pixel spans at the lens' distance (m)
  const depth = (modelViewMatrix.mul(vec4(at, 1)) as unknown as Vec4).z.negate().max(0.1) as Float;
  const projY = (cameraProjectionMatrix as unknown as Float[][])[1][1];
  const pixel = depth.mul(2).div((screenSize as unknown as Vec2).y.max(1)).div(projY) as Float;
  const grow = max(vec2(1, 1), vec2(pixel, pixel).mul(LENS_PX).div(size)) as Vec2;
  const spread = (p: Vec3) => {
    const o = p.sub(at) as Vec3;
    return at.add(vec3(o.x.mul(grow.x), o.y.mul(grow.y), o.z.mul(grow.x))) as Vec3;
  };
  mat.positionNode = Fn(() => {
    // (the motion vectors' side: the lens a frame ago, grown as now)
    (positionPrevious as unknown as { assign(v: unknown): void }).assign(spread(positionPrevious as unknown as Vec3));
    return spread(positionLocal as unknown as Vec3);
  })();
  const thin = varying(float(1).div(grow.x.mul(grow.y))) as unknown as Float;
  mat.colorNode = vec4(tint.mul(0.5).mul(thin), 1);
  return retroreflective(mat, 'lens');
}

const _u = new THREE.Vector3(), _r = new THREE.Vector3(), _v = new THREE.Vector3();
/**
 * Flat lenses for `lensMaterial` gathered into one mesh: each faces `facing` (unit, horizontal or not), counter-
 * clockwise seen from there (the material draws front faces only: a lens is seen from `facing`'s side alone).
 */
export class LensShapes {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly tint: number[] = [];
  private readonly at: number[] = [];
  private readonly size: number[] = [];
  private readonly idx: number[] = [];

  private frame(facing: THREE.Vector3) {
    // the viewer's right and up, for one who looks at the lens' face
    _u.set(0, 1, 0);
    _r.crossVectors(_v.copy(facing).negate(), _u);
    if (_r.lengthSq() < 1e-8) _r.set(1, 0, 0);
    _r.normalize();
    _u.crossVectors(_r, _v).normalize();
  }
  private vertex(p: THREE.Vector3, facing: THREE.Vector3, centre: THREE.Vector3, w: number, h: number, tint: readonly number[]) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(facing.x, facing.y, facing.z);
    this.tint.push(tint[0], tint[1], tint[2]);
    this.at.push(centre.x, centre.y, centre.z);
    this.size.push(w, h);
    return this.pos.length / 3 - 1;
  }
  /** an upright rectangle w × h (m) */
  rect(centre: THREE.Vector3, facing: THREE.Vector3, w: number, h: number, tint: readonly number[]) {
    this.frame(facing);
    const r = _r.clone(), u = _u.clone(), p = new THREE.Vector3();
    const k = this.pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.vertex(p.copy(centre).addScaledVector(r, (x * w) / 2).addScaledVector(u, (y * h) / 2), facing, centre, w, h, tint);
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  /** a disc of radius `radius` (m) */
  disc(centre: THREE.Vector3, facing: THREE.Vector3, radius: number, tint: readonly number[], sides = 12) {
    this.frame(facing);
    const r = _r.clone(), u = _u.clone(), p = new THREE.Vector3();
    const c = this.vertex(centre, facing, centre, 2 * radius, 2 * radius, tint);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      this.vertex(p.copy(centre).addScaledVector(r, Math.cos(a) * radius).addScaledVector(u, Math.sin(a) * radius), facing, centre, 2 * radius, 2 * radius, tint);
    }
    for (let k = 0; k < sides; k++) this.idx.push(c, c + 1 + k, c + 1 + ((k + 1) % sides));
  }
  /** the mesh (null when there is no lens: an empty mesh must not reach the scene) */
  mesh(material: THREE.Material, name: string) {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3));
    g.setAttribute('lensAt', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('lensSize', new THREE.Float32BufferAttribute(this.size, 2));
    g.setIndex(this.idx);
    const m = new THREE.Mesh(g, material);
    m.name = name;
    return m;
  }
}

/**
 * The wire mesh of a rockfall fence and of the net over bare rock: wire of 3.6 mm (3.2 and its zinc) in meshes of 5 cm, and as much of a pixel
 * as it covers is how much of it is laid over what stands behind. So it thins out to a veil and never ends at a post. (Until 12-30 only quality
 * ultra had it so; below, a picture with wires twelve millimetres thick was cut out: a trellis that ended thirty metres off.)
 */
export function netMaterial(): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ metalness: 0.25, roughness: 0.62, side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true });
  mat.name = 'roadside-net';
  const st = uv() as unknown as Vec2;
  mat.colorNode = vec4(0.13, 0.145, 0.14, 1);
  const HALF = 0.036, across = vec2(st.x.add(st.y), st.x.sub(st.y)).mul(14.14) as unknown as Vec2, step1 = fwidth(across) as unknown as Vec2;
  const wire = (at: Float, by: Float) => {
    const off = abs(fract(at).sub(0.5)).negate().add(0.5) as Float, wide = max(by, 1e-3) as Float;
    const line = clamp(float(HALF).sub(off).div(wide).add(0.5), 0, 1).mul(min(float(1), float(2 * HALF).div(wide))) as Float;
    return mix(line, float(2 * HALF), smoothstep(0.45, 0.9, by)) as Float;
  };
  const open = float(1).sub(wire(across.x as Float, step1.x as Float)).mul(float(1).sub(wire(across.y as Float, step1.y as Float))) as Float;
  mat.opacityNode = float(1).sub(open);
  return mat;
}
