import * as THREE from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { abs, attribute, clamp, cos, dFdx, dFdy, dot, exp, float, floor, fract, fwidth, mat2, max, min, mix, normalMap, sign, sin, smoothstep, step, texture, time, transpose, uv, vec2, vec3, vec4 } from 'three/tsl';
import { STEP } from '../track/roadGeometry';
import { layerTexture } from './surfaceTextures';
import { hash2, type Float, type Vec2, type Vec3, type Vec4 } from './tslNoise';
import { wetness } from './weather';
import { WHITE_GLOSS } from './dielectric';
import { GROUND_BACK, beamBackPerPixel, groundBack, lineBack } from './beamPattern';
import { LITTER, litter } from './litter';
import { dice, layerOf, naturePhotos, photo, type Photo } from './naturePhotos';
import { contactShade } from './vehicleShade';
import { waterFilm } from './wetRoad';

/**
 * The road's surface in one material (one draw call): scanned asphalt, and on it what years of traffic and road
 * works leave. Sections laid at different times with tar joints between them, cut-out repair patches, cracks (some
 * sealed with tar), wheel tracks polished by tyres with the oil line between them, grit creeping in from the edge,
 * manhole covers; the lines painted on top, worn where they are old and fresh where they were redone (the old line
 * still showing beside the new). In rain the asphalt darkens under a film of water (`wetRoad.ts`: the material's
 * clear coat), thin over the stones and flat where it stands in the wheel tracks and hollows, with the rings of the
 * drops in it; the asphalt under it keeps its grain. Nothing here touches the geometry or the grip.
 *
 * Geometry: `uv` (u across, v = metres along) and `road` = (metres from the centreline, + = right; half width of
 * the asphalt up to the barriers; on the mountain road how sharply it bends to the right, 1/m), from track/roadGeometry.ts.
 */
export interface RoadLook {
  /**
   * 'touge': the mountain road's lines (white edge lines, orange centre line) are painted here. Or the autobahn's
   * marking atlas, sampled at `uv` × `atlasScale` (asphalt and lines come from it; wear and rain go on top).
   */
  markings: 'touge' | { atlas: THREE.Texture; scale: [number, number] };
  /** centres of the lanes (m from the centreline), for the wheel tracks: default one lane each way */
  lanes?: number[];
  /** Town paving uses the packed paint, kerb, exposure and runoff from townStreets. */
  localPaving?: boolean;
  /** brightness of the asphalt (default 1) */
  brightness?: number;
  /** stretches under a roof (m along: a rock shed's, `roadside.ts` `roofSpans`): dry in rain but for their mouths */
  roofs?: [number, number][];
  /** Underground services only where the road reaches a settlement (m from the origin). */
  townFrom?: number;
  /** Paved entries through the verge. A private forecourt still has the road's edge line. */
  entries?: { s: number; side: number; street?: boolean }[];
  /** above the trees: grit and soil lie along the edge, hardly a leaf */
  bare?: boolean;
  /** lines painted right across it (m along): the start and the finish */
  across?: number[];
  /** the hillside drains onto it here and there: `road` has a fourth number (`seeps.ts`), looked at only over the photographed asphalt */
  seeps?: boolean;
}

/** how far (m) into a roofed stretch the rain still wets the road (blown in at its mouths) */
const ROOF_MOUTH = 8;

/** the steepest a drop's crest stands on standing water (its slope at the crest's flank, as a tangent) */
export const RING_SLOPE = 0.13;

/** Keep one continuous set of metre coordinates for the three scans. The turn takes the
 * repeat off both road axes. Two gentle crosswise offsets break up the diagonal repeats
 * too. Their slopes are below 0.31, so the map cannot fold, and ordinary sampling keeps
 * the derivatives for anisotropy, mips and the upscaler's bias even across tile edges. */
function asphaltScan(at: Vec2) {
  const c = Math.sqrt(3) / 2, turn = mat2(c, 0.5, -0.5, c);
  const rate = vec2(1.18, 1.4), amplitude = 0.22;
  const phase = at.yx.mul(rate);
  const tile = turn.mul(at.add(sin(phase).mul(amplitude))).div(2.7);
  // Slopes transform by the transpose of the coordinate Jacobian. Return to the
  // road's tangent frame before adding raindrop rings, which have their own centres.
  const slope = (xy: Vec2) => {
    const n = transpose(turn).mul(xy);
    return n.add(n.mul(cos(phase)).mul(rate).mul(amplitude).yx);
  };
  return { tile, slope };
}

export function roadMaterial(look: RoadLook, detail: 0 | 1 | 2 | 3): MeshPhysicalNodeMaterial {
  const mat = new MeshPhysicalNodeMaterial({ metalness: 0, roughness: 1 });
  mat.name = 'road';
  mat.specularColorNode = WHITE_GLOSS;
  const touge = look.markings === 'touge';
  const paving = look.localPaving ? attribute('paving', 'vec4') : null;
  const road = paving ?? attribute('road', look.seeps ? 'vec4' : touge ? 'vec3' : 'vec2'), st = uv() as unknown as Vec2;
  const s = st.y as Float, hw = road.y as Float;
  let lat = (paving ? st.x : road.x) as Float;
  if (touge && !paving) {
    // The sections stand two metres apart and are joined by straight pieces, which cut the corner of a bend: in a hairpin the
    // lines turned an angle at every one of them. How far a place on such a piece lies inside the curve is known.
    const on = fract(s.div(STEP)) as Float, bend = (road as unknown as Vec3).z as Float;
    lat = lat.add(on.mul(on.oneMinus()).mul(STEP * STEP / 2).mul(bend).mul(bend.mul(lat).oneMinus())).toVar() as Float;
  }
  // (the scans lie by the plain number: nothing they are read by may have a step in it)
  const at = vec2(paving ? st.x : road.x, s) as Vec2;
  /** metres inside the barrier line (negative: the skirt under the verge) */
  const inside = (paving ? float(3).sub(abs(paving.y.mul(6).sub(3))) : hw.sub(abs(lat))) as Float;
  // (under a roof the road stays dry in rain, but for the mouths: the rock shed at Oboro s 2300 was a pool full of
  // its ceiling lamps' images, 12-16)
  let rained: Float | null = paving ? paving.z : null;
  for (const [a, b] of look.roofs ?? []) {
    const under = smoothstep(a, a + ROOF_MOUTH, s).mul(smoothstep(b, b - ROOF_MOUTH, s)) as Float;
    rained = (rained ?? float(1)).mul(float(1).sub(under)) as Float;
  }
  const wet = (rained ? (wetness as unknown as Float).mul(rained) : wetness) as unknown as Float;
  let dirt: Float = float(1), stripe: Float = float(1);
  for (const entry of look.entries ?? []) {
    const d = abs(s.sub(entry.s)), sameSide = step(0, lat.mul(entry.side));
    dirt = dirt.mul(sameSide.mul(smoothstep(4, 5.5, d).sub(1)).add(1));
    if (entry.street) stripe = stripe.mul(sameSide.mul(smoothstep(4.9, 5.1, d).sub(1)).add(1));
  }

  const macro = layerTexture('macro');
  const mA = texture(macro, vec2(lat.div(23), s.div(61))) as unknown as Vec4;
  // Town traffic crosses the lots in both directions. Use a shorter oblique
  // repeat there to break up long parallel streaks, including on the hotel drive.
  const flow = paving ? vec2(lat.add(s.mul(0.47)).div(9), s.sub(lat.mul(0.47)).div(10))
    : vec2(lat.div(9), s.div(230)).add(0.5);
  const mB = texture(macro, flow) as unknown as Vec4;

  // A tile holds seven pieces of fatigue cracking across: a hand's width to 25 cm each. The offset
  // breaks the periodic join between neighbouring tiles. (Quality low keeps its simpler road: a net of
  // wide cells, joints that wander, no single cracks.)
  const low = detail === 0;
  const cracks = layerTexture(low ? 'roadmarks' : 'cracks');
  const offset = vec2(mA.g, mB.b).mul(0.19);
  const marks = texture(cracks, at.mul(low ? vec2(0.42, 0.31) : vec2(0.64, 0.57)).add(offset)) as unknown as Vec4;
  const marks2 = texture(cracks, vec2(lat.mul(0.8).add(s.mul(0.6)), s.mul(0.8).sub(lat.mul(0.6))).div(low ? 2.08 : 1.38).sub(offset)) as unknown as Vec4;

  // ---- asphalt
  // (the photographed asphalts, ultra: which one lies here is known only once the sections and patches are, below)
  const photographed = detail >= 3 && !!naturePhotos();
  const scan = touge && !photographed ? asphaltScan(at) : null;
  const tile = scan?.tile ?? at.div(2.7);
  let col: Vec3, rough: Float, atlasGreen: Float | null = null, laid: Photo | null = null, heap: Float | null = null;
  if (photographed && touge) {
    col = vec3(0.11);
    rough = float(0.86);
  } else if (touge) {
    // The large pale patches in the scan coincide with rough spots (mean roughness
    // 0.82). Use this same read to take the broad stain out of the colour, leaving
    // the individual stones. Put weathering back on the road's longer scales
    // (0.555 is the mean of the macro texture's blue channel).
    const base = texture(layerTexture(detail ? 'asphalt_albedo' : 'asphalt_c'), tile);
    // On low the scan carries the same roughness in its linear alpha channel.
    const stain = (detail ? texture(layerTexture('asphalt_rough'), tile).r : base.a).sub(0.82);
    const weathering = mix(mA.b, mB.b, 0.35).sub(0.555);
    const gain = weathering.mul(0.49).add(1).div(stain.mul(3.2).add(1).max(0.65));
    col = base.rgb.mul(0.93).mul(gain);
    // (its clouds are the colour's: in the roughness they lay on the road like brushed metal against a low sun)
    rough = stain.mul(0.32).add(0.82).add(weathering.mul(detail ? 0.03 : 0.14));
  } else {
    const m = look.markings as { atlas: THREE.Texture; scale: [number, number] };
    // Visible to gpuBytes and disposeWorld. The prefix keeps this out of r186's material cache key.
    Object.assign(mat, { _roadAtlas: m.atlas });
    const atlas = texture(m.atlas, st.mul(vec2(m.scale[0], m.scale[1]))) as unknown as Vec4;
    col = atlas.rgb as unknown as Vec3;
    atlasGreen = atlas.g;
    rough = float(0.8);
  }
  /** the asphalt as scanned: its lighter grains are the stones */
  let stones = col;
  // Oxidised binder whitens while the pores collect dirt. Vary colour, roughness and
  // microstructure together. At a distance the aggregate itself averages to grey.
  const wear = mA.r.mul(0.48).add(mB.g.mul(0.34)).add(marks.b.mul(0.18)) as Float;
  col = col.mul(wear.mul(0.38).add(0.82)) as unknown as Vec3;
  rough = rough.add(wear.sub(0.5).mul(detail ? 0.03 : 0.13)) as Float;

  // sections laid in different years, each lane by itself on the mountain road, a tar joint straight across where they
  // meet: one in every 47 m, somewhere in its first half. (Until 12-24 a noise over the lane moved the joint by up to
  // nine metres: the newer asphalt ended in long tongues.)
  // (a motorway's are milled off and laid again lane by lane, for a hundred metres and more, and the joint between the old and
  // the new runs beside the lane's line. Until 12-26 it had the mountain road's patches: dark rectangles across two lanes)
  const motorway = !low && !touge && !paving && !!look.lanes?.length;
  const years = motorway ? 173 : 47;
  let lane = (touge && !paving ? step(0, lat).mul(1.9) : float(0)) as Float;
  if (motorway) {
    const c = [...look.lanes!].sort((a, b) => a - b);
    for (let i = 0; i <= c.length; i++) {
      const wide = c.length > 1 ? c[1] - c[0] : 3.75;
      const edge = i === 0 ? c[0] - wide / 2 : c[i - 1] + wide / 2;
      lane = lane.add(step(edge + 0.13, lat).mul(1.9)) as Float;
    }
  }
  let sec: Float, newer: Float, secEdge: Float;
  if (low) {
    sec = s.div(47).add(mB.r.mul(0.4)) as Float;
    newer = step(0.6, hash2(vec2(floor(sec), 3.7))) as Float;
    secEdge = min(fract(sec), float(1).sub(fract(sec))).mul(47) as Float;
  } else {
    const meets = (k: Float) => hash2(vec2(k, lane.add(8.6))).mul(0.5).add(k).mul(years) as Float;
    const year = floor(s.div(years)) as Float, since = s.sub(meets(year)) as Float;
    sec = year.sub(step(since, 0)) as Float;
    newer = step(motorway ? 0.7 : 0.6, hash2(vec2(sec, lane.add(3.7)))) as Float;
    secEdge = min(abs(since), meets(year.add(1)).sub(s)).add(marks.b.sub(0.5).mul(0.012)) as Float;
  }
  const alongPixel = fwidth(s);
  const acrossPixel = fwidth(lat);
  // The seal is only centimetres wide. When it is subpixel, fade it out instead of
  // alternating between a black transverse line and no line from frame to frame.
  const seal = (edge: Float, footprint: Float) => {
    const w = max(footprint, 0.009);
    return smoothstep(w.add(0.016), float(0.016).sub(w), edge).mul(smoothstep(0.18, 0.025, w));
  };
  let tar = seal(secEdge, alongPixel) as Float;
  let fresh = newer.mul(0.8) as Float;
  /** a repair patch: how much of the place it is, where its own asphalt lies, how its rim leans */
  let cut: Float | null = null, cutBy: Vec2 | null = null, rim: Vec2 | null = null;
  if (!paving) {
    // repair patches: a rectangle cut out of one lane and filled, its edge sealed. (On a motorway a lane is laid anew in one
    // piece, some tens of metres of it, from joint to joint.)
    const relay = !touge && !low && !!look.lanes;
    const every = relay ? 74 : 9.1;
    let mine: Float = float(0), side = step(0, lat) as Float;
    if (relay) look.lanes!.forEach((c, k) => {
      const here = step(abs(lat.sub(c)), 1.9);
      side = mix(side, float(k + 2), here) as Float, mine = mix(mine, lat.sub(c), here) as Float;
    });
    const cell = vec2(floor(s.div(every)), side) as Vec2;
    const ph = hash2(cell) as Float, ph2 = hash2(cell.add(vec2(5.3, 1.7))) as Float;
    const along = fract(s.div(every)).mul(every) as Float;
    // (cut by hand: its edges waver by a finger's width)
    const waver = low ? float(0) : (marks.b.sub(0.5).mul(0.03).add(marks2.b.sub(0.5).mul(0.02)) as Float);
    const boxS = (relay ? min(along.sub(ph2.mul(12).add(4)), ph2.mul(30).add(24).add(ph.mul(8)).sub(along))
      : min(along.sub(ph2.mul(2).add(0.8)), ph2.mul(2).add(4.2).add(ph.mul(2)).sub(along))).add(waver) as Float;
    const boxL = (relay ? float(1.84).sub(abs(mine)) : min(abs(lat).sub(ph2.mul(0.9).add(0.25)), hw.sub(1.15).sub(ph.mul(0.8)).sub(abs(lat)))).add(waver) as Float;
    const box = min(boxS, boxL) as Float;
    const hasPatch = step(low ? 0.84 : relay ? 0.8 : 0.88, ph) as Float;
    const boxPixel = mix(acrossPixel, alongPixel, step(boxS, boxL)).max(0.004);
    const patch = hasPatch.mul(smoothstep(boxPixel.negate(), boxPixel, box)) as Float;
    // (sealed all round with a band of tar three to six centimetres wide, squeezed out here and there)
    const band = low ? null : (marks.b.mul(0.018).add(0.012) as Float), w = max(boxPixel, 0.009);
    tar = max(tar, hasPatch.mul(band ? smoothstep(w.add(band), band.sub(w), abs(box)).mul(smoothstep(0.22, 0.04, w)).mul(0.9) : seal(abs(box), boxPixel))) as Float;
    fresh = max(fresh, patch) as Float;
    if (!low) {
      cut = patch, cutBy = vec2(ph.mul(31.7), ph2.mul(17.3)) as Vec2;
      // (it lies a few millimetres off the old road: its rim catches the light on one side)
      const lean = hasPatch.mul(smoothstep(w.mul(1.5).add(0.05), 0, abs(box.sub(0.02)))).mul(smoothstep(0.05, 0.015, w)).mul(ph2.sub(0.35)).mul(0.5);
      rim = mix(vec2(0, lean.mul(sign(along.sub(relay ? 26 : 3.5)))), vec2(lean.mul(sign(relay ? mine : lat)), 0), step(boxL, boxS)) as Vec2;
    }
  }
  if (photographed) {
    // Three asphalts: the common one, its binder bleached and its stones bare; an old one with the long cracks of its age;
    // a new one, dark and closed. A section is of one of them, a patch is always newer than what it was cut into. Within a
    // section the binder has gone unevenly: by the wheels, by water from the bank, by the years (`macro`).
    const kind = layerOf;
    const plain = kind('asphalt'), young = kind('asphaltNew'), aged = kind('asphaltOld');
    const late = step(0.5, fresh).toVar() as Float;
    const tired = step(0.74, hash2(vec2(sec, lane.add(11.3)))).mul(float(1).sub(late)).toVar() as Float;
    // Along the edge lies what the wheels' wind and the rain leave there, a photograph too: a mat of needles, twigs and
    // leaves, a hand wide or a step where it drifts, its rim torn by the clumps it lies in, grit where there is no wood.
    const drift = smoothstep(0.36, 0.7, mB.a.mul(0.45).add(mA.g.mul(0.55)));
    const torn = marks.b.sub(0.5).mul(0.34).add(marks2.b.sub(0.5).mul(0.26)).add(mA.a.sub(0.5).mul(0.3)).add(dice(5).sub(0.5).mul(0.05));
    // (a town's streets are swept; a motorway's hard shoulder is blown clean but for a hand's width of grit by the grass)
    heap = !paving ? (step(inside.add(torn), touge ? drift.mul(0.62).add(look.bare ? 0.14 : 0.09) : drift.mul(0.16).add(0.02)).mul(LITTER).mul(dirt).toVar() as Float) : null;
    const soft = kind('needles'), broad = kind('leaves'), sand = kind('gravel');
    const leafy = step(0.5, mA.b.mul(0.6).add(marks2.b.mul(0.4))), grey = step(look.bare || !touge ? 0.36 : 0.62, mA.r.mul(0.7).add(marks.b.mul(0.3)));
    const pick = (f: (k: ReturnType<typeof layerOf>) => number) => {
      const road = float(f(plain)).mul(float(1).sub(late).sub(tired)).add(late.mul(f(young))).add(tired.mul(f(aged)));
      return heap ? (mix(road, mix(mix(float(f(soft)), float(f(broad)), leafy), float(f(sand)), grey), heap) as Float) : (road as Float);
    };
    const from = cut && cutBy ? { along: dFdx(at) as Vec2, down: dFdy(at) as Vec2 } : undefined;
    laid = photo((cut && cutBy ? at.add(cutBy.mul(step(0.5, cut))) : at) as Vec2, pick((k) => k.index), pick((k) => k.metres), from);
    // (photographed under a flat light: by day and under a lamp bare stones stand paler and the binder darker than that, and a
    // stone's worn face is smooth: it glints)
    const bright = (c: Vec3) => dot(c, vec3(0.2126, 0.7152, 0.0722)) as Float;
    // (dry, that is: in the rain binder and stones are one dark ground under the water, and what glints is the water)
    const stone = clamp(bright(laid.colour).div(pick((k) => 0.2126 * k.mean[0] + 0.7152 * k.mean[1] + 0.0722 * k.mean[2])), 0.12, 3).pow(wet.mul(-0.46).add(0.4)) as Float;
    laid.colour = laid.colour.mul(heap ? mix(stone, float(1), heap) : stone).toVar() as unknown as Vec3;
    laid.slope = laid.slope.mul(1.45) as Vec2;
    stones = heap ? (mix(laid.colour, vec3(0.05), heap) as unknown as Vec3) : laid.colour;
    const age = mix(mA.b, mB.b, 0.35).sub(0.555).mul(0.55).add(wear.sub(0.5).mul(0.42)).add(hash2(vec2(sec, lane.add(17.9))).sub(0.5).mul(0.2)).add(1);
    const to = (k: ReturnType<typeof layerOf>, r: number, g: number, b: number) => vec3(r / k.mean[0], g / k.mean[1], b / k.mean[2]);
    const litterTint = mix(mix(to(soft, 0.088, 0.062, 0.041), to(broad, 0.074, 0.06, 0.041), leafy), to(sand, 0.105, 0.098, 0.083), grey);
    col = laid.colour.mul(heap ? mix(vec3(age), litterTint, heap) : age).mul(laid.open.mul(0.5).add(0.5)) as unknown as Vec3;
    // (where the binder is gone the light goes into the pores)
    // (stone by stone, hardly by the metre: broad clouds of it lay on the road like brushed metal against a low sun)
    // (dry asphalt is as rough as a road gets, whatever the photograph's own mean says: at 0.67 the wheels' tracks of the common one lay
    // like bands of satin towards a lamp or a low sun)
    rough = laid.rough.sub(pick((k) => k.rough)).mul(0.7).add(0.84).add(laid.open.oneMinus().mul(0.12)).add(wear.sub(0.5).mul(0.025)) as Float;
    rough = rough.sub(smoothstep(0.72, 0.95, laid.height).mul(0.26)) as Float;
    if (heap) rough = mix(rough, 0.95, heap) as Float;
    // (a motorway's lines come from its atlas: whatever is as light as paint there. Its colour is the paint's own: thick
    // plastic that keeps the road's grain, greyed where the tyres cross it, gone from the highest stones where it is old)
    if (atlasGreen) {
      const over = laid.height.mul(0.45).add(marks2.b.mul(0.3)).add(mA.g.mul(0.25));
      // (over a lane that was laid anew they were painted anew, or not yet)
      const redone = cut && cutBy ? (cut.mul(step(0.5, fract(cutBy.x))) as Float) : float(0);
      const lines = smoothstep(0.17, 0.32, atlasGreen).mul(smoothstep(0.6, 0.72, over).mul(0.72).mul(redone.oneMinus()).oneMinus()) as Float;
      const grime = smoothstep(0.42, 0.72, mB.a.mul(0.5).add(marks.b.mul(0.28)).add(mA.r.mul(0.22))).mul(0.3).oneMinus();
      const plastic = vec3(0.62, 0.61, 0.565).mul(grime).mul(laid.colour.g.div(plain.mean[1]).mul(0.22).add(0.78));
      col = mix(col.mul(0.96), plastic, lines) as unknown as Vec3;
      rough = mix(rough, 0.68, lines) as Float;
    }
  } else {
    col = col.mul(mix(float(1), float(0.72), fresh)) as unknown as Vec3;
    rough = mix(rough, rough.mul(0.94), fresh) as Float;
  }

  // wheel tracks: polished, a shade lighter; the oil line down the middle of a lane
  const lanes = look.lanes ?? null;
  let polish: Float = float(0), oil: Float = float(0);
  const track = (centre: Float) => {
    const d = abs(lat.sub(centre).add(mB.r.sub(0.5).mul(laid ? 0.14 : 0.32))) as Float;
    const w = d.sub(0.78).div(0.30) as Float;
    polish = polish.add(exp(w.mul(w).negate())) as Float;
    oil = oil.add(exp(d.div(0.3).mul(d.div(0.3)).negate())) as Float;
  };
  if (lanes) for (const c of lanes) track(float(c));
  else if (!paving) {
    const c = hw.sub(0.75).mul(0.5) as Float;
    track(c);
    track(c.negate() as Float);
  }
  const wheels = polish;
  polish = polish.mul(mB.a.mul(0.6).add(0.55)) as Float;
  col = col.mul(polish.mul(0.12).add(1)).mul(float(1).sub(oil.mul(0.115))) as unknown as Vec3;
  // (the wheels polish the stones' tops)
  rough = rough.sub(laid ? wheels.mul(laid.height.mul(0.11).add(0.01)) : polish.mul(0.095)) as Float;

  // cracks. Under the wheels of an old section the surface has tired into a net of small pieces, for some metres here
  // and there; single cracks run across a lane where the road shrank in the cold, along the joint between the two lanes'
  // paving and beside the outer wheel track. Where a section was looked after, those are sealed with a band of tar.
  const old = float(1).sub(fresh.mul(0.95)) as Float;
  const gateA = smoothstep(0.61, 0.78, mA.b) as Float, gateB = smoothstep(0.64, 0.86, mA.a.mul(0.7).add(mB.g.mul(0.3))) as Float;
  let crack = max(marks.r.mul(gateA), marks2.r.mul(gateB)).mul(old) as Float;
  if (!low && !paving) crack = crack.mul(smoothstep(0.12, 0.5, polish)) as Float;
  if (!low && touge && !paving) {
    /** the share of a pixel (`f` m wide) that a line of half width `w` covers, `d` from its middle */
    const covers = (d: Float, w: Float, f: Float) => max(min(d.add(f.mul(0.5)), w).sub(max(d.sub(f.mul(0.5)), float(0).sub(w))), 0).div(f) as Float;
    const across = max(acrossPixel, 0.0015) as Float, along = max(alongPixel, 0.0015) as Float;
    const looked = step(0.45, hash2(vec2(sec, lane.add(6.1)))) as Float;
    const jag = marks.b.sub(0.5).mul(0.045).add(marks2.b.sub(0.5).mul(0.03)) as Float;
    const width = marks2.b.mul(0.0035).add(0.0008) as Float, band = marks.b.mul(0.022).add(0.016) as Float;
    // across: one place in 13.7 m, not always, one lane or both
    const n = floor(s.div(13.7)) as Float;
    const h = hash2(vec2(n, 8.3)) as Float, h2 = hash2(vec2(n, 2.9)) as Float;
    const off = abs(s.sub(n.add(h2.mul(0.4).add(0.3)).mul(13.7)).sub(mA.r.sub(0.5).mul(1.7)).sub(mA.g.sub(0.5).mul(0.8)).sub(jag)) as Float;
    const spans = max(smoothstep(-0.25, 0.1, lat.mul(step(0.5, fract(h.mul(7.3))).mul(2).sub(1))), step(0.82, h)).mul(step(0.45, h)) as Float;
    // along: the joint beside the centre line, and the outer track's edge
    const joint = abs(lat.sub(0.24).sub(mB.g.sub(0.5).mul(0.24)).sub(mA.a.sub(0.5).mul(0.2)).sub(jag)) as Float;
    const outer = abs(abs(lat).sub(hw.sub(0.75).mul(0.5)).sub(1.12).sub(mA.g.sub(0.5).mul(0.9)).sub(jag)) as Float;
    const runs = [
      [off, along, spans] as const,
      [joint, across, smoothstep(0.5, 0.56, mA.r)] as const,
      [outer, across, smoothstep(0.6, 0.66, mB.a)] as const,
    ];
    for (const [d, f, there] of runs) {
      crack = max(crack, covers(d, width, f).mul(there).mul(old).mul(looked.mul(-0.8).add(1))) as Float;
      tar = max(tar, covers(d, band, f).mul(there).mul(old).mul(looked).mul(0.9)) as Float;
    }
  }
  let open = crack;
  if (low) {
    const sealed = smoothstep(0.62, 0.8, mB.b) as Float;
    tar = max(tar, crack.mul(sealed)) as Float;
    open = crack.mul(float(1).sub(sealed)) as Float;
  }

  // ---- paint
  let paint: Float = float(0);
  if (touge) {
    const aa = max(acrossPixel, 0.001);
    const uneven = marks.b.sub(0.5).mul(low ? 0.016 : 0.01).add(marks2.b.sub(0.5).mul(low ? 0.012 : 0.008));
    const line = (d: Float, half: number) => smoothstep(aa.add(half), float(half).sub(aa), d.add(uneven)) as Float;
    // stretches where the lines were redone: bright and whole, the old line still showing beside the new
    const redone = step(0.62, hash2(vec2(floor(s.div(83).add(0.3)), 9.1))) as Float;
    const wearAt = mix(mix(float(0.45), float(0.75), mB.g), float(0.9), redone) as Float;
    const worn = smoothstep(wearAt, wearAt.add(0.16), mA.a.mul(0.5).add(marks2.b.mul(0.3)).add(marks.b.mul(0.2))) as Float;
    const chips = smoothstep(0.56, 0.74, marks2.b.mul(0.55).add(mA.g.mul(0.45)));
    const keep = (heap ? float(1).sub(heap.mul(0.92)) : float(1)).mul(float(1).sub(worn.mul(0.65))).mul(float(1).sub(crack.mul(0.8))).mul(chips.mul(redone.mul(0.38).sub(0.48)).add(1)) as Float;
    const white = vec3(0.8, 0.8, 0.75);
    const bright = mix(float(0.82), float(1.08), redone) as Float;
    if (paving) {
      // The lines are actual faces. Keep the same chips, subpixel fade and bead return.
      paint = paving.x.mul(line(float(0), 0.075)).mul(keep) as Float;
      col = mix(col, white.mul(bright).mul(marks2.b.mul(0.2).add(0.86)), paint) as unknown as Vec3;
    } else {
      const edge = line(abs(inside.sub(0.75)) as Float, 0.075).mul(stripe);
      const centre = line(abs(lat) as Float, 0.1);
      const ghost = line(abs(inside.sub(0.93)) as Float, 0.07).mul(stripe).mul(redone).mul(0.16).mul(marks.b) as Float;
      col = mix(col, white.mul(0.55), ghost) as unknown as Vec3;
      // (the start and the finish: 40 cm across, from edge line to edge line)
      let bar: Float = float(0);
      const alongAA = max(alongPixel, 0.001);
      for (const s0 of look.across ?? []) bar = max(bar, smoothstep(alongAA.add(0.2), float(0.2).sub(alongAA), abs(s.sub(s0)).add(uneven))) as Float;
      if (look.across?.length) bar = bar.mul(smoothstep(0.66, 0.7, inside)) as Float;
      // (the centre line is crossed in every bend: rubbed through in places, grey with rubber in others)
      const rubbed = low ? float(1) : smoothstep(0.42, 0.72, mA.r.mul(0.35).add(marks2.b.mul(0.35)).add(mB.g.mul(0.3))).mul(0.62).oneMinus();
      const amber = low ? vec3(0.82, 0.36, 0.03) : mix(vec3(0.72, 0.33, 0.045), vec3(0.4, 0.22, 0.07), smoothstep(0.35, 0.75, mB.b.mul(0.5).add(mA.g.mul(0.3)).add(marks.b.mul(0.2))));
      paint = max(max(edge, centre.mul(rubbed)), bar).mul(keep) as Float;
      col = mix(col, mix(white, amber, centre.mul(bar.oneMinus())).mul(bright).mul(marks2.b.mul(0.2).add(0.86)), paint) as unknown as Vec3;
    }
    rough = mix(rough, marks2.b.mul(0.09).add(0.62), paint) as Float;
  }

  // tar and open cracks go over everything (but what lies loose on the road)
  if (heap) {
    const bareRoad = float(1).sub(heap) as Float;
    tar = tar.mul(bareRoad) as Float;
    open = open.mul(bareRoad) as Float;
  }
  col = mix(col, vec3(0.012, 0.012, 0.013), tar.mul(0.92)) as unknown as Vec3;
  col = col.mul(float(1).sub(open.mul(low ? 0.55 : 0.62))) as unknown as Vec3;
  // The sealant is dusted with sand. A smooth black strip casts a white streak
  // across a dry lane in the rising sun, as bright as a crack filled with water.
  rough = mix(mix(rough, marks.b.mul(0.08).add(0.74), tar), float(0.97), open) as Float;

  // a manhole cover now and then: cast iron in a square of newer asphalt
  let iron: Float = float(0);
  if (!paving && touge && look.townFrom !== undefined) {
    const mc = floor(s.div(163)) as Float;
    const mh = hash2(vec2(mc, 21.3)) as Float;
    const s0 = mc.add(mh.mul(0.5).add(0.25)).mul(163) as Float;
    const l0 = hw.sub(0.75).mul(0.5).mul(step(0.5, hash2(vec2(mc, 4.9))).mul(2).sub(1)) as Float;
    const dx = lat.sub(l0) as Float, dz = s.sub(s0) as Float;
    const d = vec2(dx, dz).length() as Float;
    const sq = max(abs(dx), abs(dz)) as Float;
    const present = step(look.townFrom, s0);
    const surround = smoothstep(0.62, 0.6, sq).mul(present) as Float;
    iron = smoothstep(0.335, 0.32, d).mul(present) as Float;
    // the lid's pattern of raised squares, its rim and the frame's gap
    const studs = smoothstep(-0.2, 0.2, sin(dx.mul(52)).mul(sin(dz.mul(52)))).mul(smoothstep(0.27, 0.25, d)) as Float;
    const gap = smoothstep(0.012, 0.004, abs(d.sub(0.3))) as Float;
    col = mix(col, col.mul(0.7), surround) as unknown as Vec3;
    col = mix(col, vec3(0.012, 0.012, 0.013), smoothstep(0.03, 0.012, abs(sq.sub(0.61))).mul(present).mul(0.9)) as unknown as Vec3;
    col = mix(col, vec3(0.05, 0.047, 0.043).mul(studs.mul(0.9).add(0.55)).mul(float(1).sub(gap.mul(0.8))), iron) as unknown as Vec3;
    rough = mix(rough, studs.mul(-0.12).add(0.5), iron) as Float;
    paint = paint.mul(float(1).sub(iron)) as Float;
    mat.metalnessNode = iron.mul(0.85);
  }

  let leaf: Float = float(0);
  // grit and dirt creeping in from the edge; the skirt under the verge is all dirt
  const grit = smoothstep(0.5, -0.05, inside.add(marks.b.sub(0.5).mul(0.5)).add(mA.g.sub(0.5).mul(0.55))).mul(float(1).sub(paint.mul(0.7))).mul(dirt) as Float;
  // (over the photographed road the grit only dusts it: what lies there in a heap is a picture of its own)
  col = mix(col, vec3(0.075, 0.066, 0.052).mul(marks2.b.mul(0.9).add(0.5)), heap ? grit.mul(float(1).sub(heap)).mul(0.45) : grit) as unknown as Vec3;
  rough = mix(rough, float(0.96), grit) as Float;
  if (detail >= 3 && touge && !paving) {
    // What the wind of the wheels leaves along the edge: a brown mat of needles, bits of leaves and silt, a hand to a
    // step wide where it drifts and gone where it does not, single leaves on and beside it, and a few out on the lane.
    const drift = smoothstep(0.4, 0.68, mB.a.mul(0.5).add(mA.g.mul(0.5)));
    const ragged = inside.add(marks.b.sub(0.5).mul(0.16)).add(mA.a.sub(0.5).mul(0.24)) as Float;
    const width = drift.mul(0.5).add(0.07) as Float;
    const dry = float(1).sub(iron).mul(dirt) as Float;
    const silt = (heap ?? smoothstep(width, width.mul(0.45), ragged).mul(LITTER)).mul(dry) as Float;
    if (!heap) {
      const crumbs = marks2.b.mul(0.55).add(dot(stones, vec3(1.9))).add(0.3);
      col = mix(col, vec3(0.068, 0.047, 0.029).mul(crumbs), silt.mul(0.82)) as unknown as Vec3;
    }
    const edge = smoothstep(1.15, 0.15, ragged);
    const amount = edge.mul(drift.mul(0.8).add(0.12)).add(drift.mul(0.014).add(0.004).mul(float(1).sub(polish.mul(0.8)))) as Float;
    const leaves = litter(at, amount, max(alongPixel, acrossPixel) as Float);
    leaf = leaves.cover.mul(dry) as Float;
    col = mix(col, leaves.colour, leaf) as unknown as Vec3;
    leaf = max(leaf, silt.mul(0.75)) as Float;
    rough = mix(rough, float(0.9), leaf) as Float;
    paint = paint.mul(float(1).sub(leaf)) as Float;
  }
  if (look.seeps && laid) {
    // damp from the hillside: dark where the pores are full, a shine only in the middle where it still runs, its rim torn
    // by the grain it creeps through (in the rain all of the road is wet)
    const reach = (road as unknown as Vec4).w as Float;
    const rim = inside.sub(0.05).add(marks.b.sub(0.5).mul(0.24)).add(marks2.b.sub(0.5).mul(0.2)).add(mA.a.sub(0.5).mul(1.1)).add(mB.b.sub(0.5).mul(0.7)) as Float;
    const held = smoothstep(0.02, 0.25, reach).mul(float(1).sub(wet)).mul(LITTER).toVar() as Float;
    const damp = smoothstep(reach, reach.mul(0.72).sub(0.12), rim).mul(held) as Float, runs = smoothstep(reach.mul(0.66), reach.mul(0.3).sub(0.1), rim).mul(held) as Float;
    const full = clamp(damp.mul(0.66).add(runs.mul(0.34)), 0, 1);
    col = col.mul(mix(vec3(1), vec3(0.47, 0.46, 0.45), full)) as unknown as Vec3;
    rough = mix(rough, float(0.58), runs.mul(laid.height.mul(0.5).add(0.5)).add(damp.mul(0.22)).min(1)) as Float;
  }
  if (look.brightness !== undefined && look.brightness !== 1) col = col.mul(look.brightness) as unknown as Vec3;

  // ---- rain
  // water stands in the wheel tracks and in the road's hollows, never on the crown's fresh patches; the asphalt
  // under it darkens (the water fills its pores) and keeps its grain: the shine is the film's (`wetRoad.ts`)
  let coverage = rained;
  let basin = mA.g.mul(0.62).add(mB.r.mul(0.38));
  if (paving) {
    basin = mA.g.mul(0.43).add(mB.r.mul(0.45)).add(marks.b.mul(0.12)).sub(paving.w.mul(0.55));
    // The older, more porous patches lighten and hold a thinner water film.
    // Keep this out of the paint and use the same reads for grain and moisture.
    const damp = smoothstep(0.36, 0.71, mB.b.mul(0.65).add(mA.r.mul(0.35)));
    const fade = float(0.54).sub(damp).mul(float(1).sub(paving.x));
    col = col.mul(vec3(0.35, 0.27, 0.16).mul(fade).add(1)) as unknown as Vec3;
    rough = rough.add(fade.mul(0.068)) as Float;
    coverage = (rained ?? float(1)).mul(damp.mul(0.38).add(0.62));
  }
  const hollow = basin.add(polish.mul(low ? 0.13 : paving ? 0.17 : 0.2)).sub(fresh.mul(0.08)).sub(grit.mul(0.3)) as Float;
  const puddle = smoothstep(0.585, 0.66, hollow).mul(wet).mul(float(1).sub(iron)) as Float;
  // the stones' tops, where a thin film breaks: the lighter grains of the aggregate (as their share, also from afar)
  // (of the photographed ones the highest: told by their light, the film broke all over the pale old asphalt, and it lay in the rain as if dry)
  const tops = (laid ? smoothstep(0.62, 0.95, laid.height).mul(0.7) : clamp(dot(stones, vec3(0.2126, 0.7152, 0.0722)).sub(0.04).div(0.12), 0, 1)).mul(float(1).sub(paint)) as Float;
  col = col.mul(mix(float(1), mix(float(low ? 0.5 : 0.29), float(0.6), paint), wet)) as unknown as Vec3;
  col = mix(col, col.mul(0.85), puddle) as unknown as Vec3;

  mat.colorNode = vec4(col, 1);
  mat.roughnessNode = clamp(rough, 0.03, 1);

  // ---- what comes back towards a vehicle's own lamps (`render/beamPattern.ts`): the asphalt's grain, far more from
  // the painted lines (the beads in the paint), a third of it from standing water. (The autobahn's lines are in its atlas:
  // whatever is as light as paint there.)
  const beads = atlasGreen ? (smoothstep(0.2, 0.42, atlasGreen).mul(float(1).sub(grit)) as Float) : paint;
  beamBackPerPixel(mat, mix(groundBack(GROUND_BACK.asphalt), lineBack, beads).mul(float(1).sub(puddle.mul(0.7))));

  // ---- the surface's small shape: the aggregate, flattened by paint and tar (the water's own shape is the film's)
  const bump = float(1).sub(max(max(paint.mul(0.6), tar.mul(0.8)), heap ? leaf.sub(heap).max(0).mul(0.8) : leaf.mul(0.8))).mul(mix(float(1), float(0.7), fresh)) as Float;
  // Read xy and z from the sample itself. Tint in Chromium 153 rejects the nested WGSL swizzle .xyz.xy.
  const nt = (laid ? vec4(0, 0, 1, 1) : texture(layerTexture(detail ? 'asphalt_normal' : 'asphalt_n'), tile)) as unknown as Vec4;
  const slope = laid ? laid.slope : nt.xy.mul(2).sub(1);
  const rock = (scan ? scan.slope(slope) : slope).mul(bump).mul(laid ? float(1.17) : wear.mul(0.46).add(0.94));
  const grain = (rim ? rock.add(rim) : rock) as Vec2;
  // (as a normal map's colour again: the node below unpacks it and turns it into the road's frame)
  const asNormal = (xy: Vec2) => normalMap(vec3(xy.mul(0.5).add(0.5), nt.z));
  if (detail === 0) {
    // One lobe for both dry aggregate and its water film. In rain the
    // high spots break up the light and the lowest pockets catch it whole.
    // Keep the surface dry under the roofs, including its normal detail.
    const film = mix(float(0.34), float(0.17), puddle).add(tops.mul(0.09));
    mat.roughnessNode = mix(rough, film, wet);
    mat.normalNode = asNormal(grain.mul(mix(float(1), float(0.22).sub(puddle.mul(0.19)), wet)));
    contactShade(mat);
    return mat;
  }
  mat.normalNode = asNormal(grain);

  // ---- the film of water: thin over the stones, following them a little, flat in the puddles, where the drops ring
  let rings: Vec2 | null = null;
  if (detail >= 2) {
    // A drop on standing water: one low crest running out from where it fell, widening and dying away, in two layers
    // of cells (0.3 m and 0.47 m, offset), each drop on its own clock, size (4–9 cm out), width and strength. Its
    // slope is a few degrees: it breaks a lamp's image in the water up a little, it draws no line. (Until 12-16 a
    // drop was one sharp wave of 4 cm sloping 19°: in every lamp's image it drew a crisp ring 10–25 px across, the
    // same in every cell, like stamped letters.) The crest is filtered for the pixel (`blur`: its width at least
    // what a pixel spans, the slope lower as it widens), so it never gets thinner than two pixels: it fades into a
    // faint swell with the distance instead of flickering under the upscaler and at speed.
    const pixel = max(fwidth(lat), fwidth(s)) as Float;
    const ring = (cellSize: number, rate: number, shift: number) => {
      const g = at.div(cellSize).add(shift) as Vec2;
      const id = floor(g) as Vec2;
      const f = fract(g) as Vec2;
      const centre = vec2(hash2(id.add(1.7)), hash2(id.add(4.1))).mul(0.4).add(0.3) as Vec2;
      const off = f.sub(centre).mul(cellSize) as Vec2;
      const r = off.length() as Float;
      const t = fract(time.mul(rate).add(hash2(id).mul(7))) as Float;
      const size = hash2(id.add(9.3)) as Float;
      const front = r.sub(t.mul(size.mul(0.05).add(0.04))) as Float;
      const width = t.mul(0.012).add(0.008) as Float;
      const blur = width.mul(width).add(pixel.mul(pixel)) as Float;
      // (the slope of a smooth bump round the front, as wide as `blur` says, and as much lower)
      const slope = front.negate().mul(exp(front.mul(front).div(blur).mul(-0.5))).mul(width.mul(width)).div(blur.mul(blur.sqrt())) as Float;
      // (and nothing at the cell's edge, where the next cell's drop takes over)
      const edge = min(min(f.x, f.y), min(float(1).sub(f.x), float(1).sub(f.y))).mul(cellSize) as Float;
      const strength = float(1).sub(t).pow(2).mul(size.mul(0.5).add(0.5)).mul(smoothstep(0, 0.03, edge)) as Float;
      return off.div(r.add(1e-3)).mul(slope.mul(strength)) as Vec2;
    };
    rings = ring(0.3, 1.3, 0).add(ring(0.47, 0.9, 0.37)).mul(puddle).mul(RING_SLOPE).mul(smoothstep(0.08, 0.04, pixel)) as Vec2;
  }
  waterFilm(mat, { puddle, where: coverage, tops, bumps: grain, rings, normal: asNormal });
  return mat;
}
