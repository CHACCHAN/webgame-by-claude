import * as THREE from 'three';
import { Fn, exp, float, max, min, mix, renderGroup, smoothstep, step, uniform, vec2 } from 'three/tsl';
import type { Material } from 'three';
import { wetness } from './weather';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const deg = (d: number) => Math.tan((d * Math.PI) / 180);

/**
 * A vehicle's headlights as a light distribution: where their light goes, as a share of the brightest direction.
 *
 * It was a round torch cone, as bright 12° up as on the road (owner's and five critics' pictures, 12-15: "a round
 * halo around the nose, nothing lit ahead"). A real driving beam (main beam: what an unlit pass is driven on) is
 *  - a hot spot on the axis, wider than it is high: it is what reaches 100 m;
 *  - a flood under and beside it, twice as wide again, that lights the road before the car and the verges, and
 *    fades towards the bumper (a lamp throws the less the steeper down: the road at 3 m would be burnt out);
 *  - little above the axis (a few degrees: signs and walls, not the crowns), and a trace of stray light everywhere.
 * Directions are tangents in the lamps' own frame (`x` across, `y` up from the axis, which the vehicle aims just
 * under the horizontal: `CarVisual`), so the pattern pitches and rolls with the body.
 *
 * Dipped (`dip` 0…1, `BeamLight.dip`: a vehicle dips while another is in its beam, `Game.updateBeams`; nobody
 * follows on main beam, and a car 7 m ahead in the hot spot was a white slab with a halo over a quarter of the
 * picture, the reviews of 12-16; alone on the road it stays on main beam): the same pattern lowered by `dipDrop`
 * and cut above `dipCut` to `dipAbove` of itself, at `dipLevel` of the main beam's level (`CarVisual`). The cut is
 * a passing beam's (the owner's choice of 12-17, "路肩が上がる切れのかたちで"):
 *  - level on the side of the oncoming traffic (UN R112 §6.2.1–6.2.2.1: a straight horizontal part, aimed 1 % =
 *    0.57° under the horizontal; FMVSS 108 S10.18.9.1.1: a US lamp's cut-off on the left at 0.4° down). Here its
 *    middle lies 0.4° over the axis, 0.53° under the horizontal from a car's lamps;
 *  - from an elbow on the lamps' axis (R112 §6.2.2.2: within ±0.5° of V-V) it rises towards the kerb at 15°
 *    (`kinkSlope`; UN R31 §8.2.1: the kerb side's cut-off under the line rising 15° from HV, or under 45° up to
 *    0.57° above the horizontal and level from there), to `kinkTop` over the level part: about 1° above the
 *    horizontal from a car's lamps, 5.6° to the side, under the glare zone III of R112 (its kerb-side edge 1.5°–2°
 *    up from 1.5° out, as read from its table of corners) and the US lower beam's limits there (0.5U 1R–3R at most
 *    2 700 cd, 1.5U at most 1 400 cd, against a hot spot of 15 000 and more). So the verge, its delineators and
 *    the signs on the kerb side are lit further ahead than the oncoming lane, whose drivers' eyes (R112's B50L:
 *    0.57° up, 3.43° to their side, at most 350 cd) stay over the cut;
 *  - its hot spot lies a little towards the kerb (`dipAside`; R112's 75R, 50R are minima at 1.15°–1.72° to the
 *    kerb side, 50L, 75L maxima at 3.43° to the other).
 * Which side the kerb is follows the course's country, not the vehicle (`CourseInfo.keeps` → `kerb`, set by
 * `Game.showWorld`; +x is the vehicle's left: Japan's passes drive on the left, the autobahn and Edwards on the
 * right), and how much of it a vehicle's lamps have is its kind's (`KindTraits.kink`, per light: `BeamLight.kink`):
 * a car's, a tank's and the cockroach's; not a motorcycle's (a choice, not the rule: R113's symmetrical passing
 * beam is made for two-wheelers, but they may also carry asymmetrical ones, R72's HS1 lamps or R112's under R53; a
 * kink leans into the oncoming lane as the bike does), a train's (railway lamps dim, they have no traffic side) or a
 * fighter's taxi lamp (no road traffic rule: it dips level, as before). The glow in the haze
 * (`volumetricLights.ts`), the lit particles (`fx/particleLight.ts`) and a wet road's images of the lamps
 * (`wetRoad.ts`) take the same function. The sign of `across` counts now (the main beam is symmetric in it, the
 * dipped cut is not): every caller makes the vehicle's left as up × forward in the lamps' frame (`BeamLightNode`'s
 * `beamAxis`, the haze's cones, the lit particles, a wet road's `cross(up, axis)`); a new caller must too, or its
 * cut rises on the oncoming side. `tools/beam-twin.cjs` checks this node against `mainBeam` on the GPU.
 *
 * The numbers are uniforms, so that a probe can change them on a running game (`game.beam`; `meet` is read when a
 * vehicle is built; `kink` 0 is v3.5.0's level cut, for a pair).
 */
export const BEAM = {
  /** how far ahead of the lamps the hot spot's middle meets a level road (m): 0.9° under the horizontal from a car's lamps, 4.7° from a train's roof */
  meet: 40,
  /** the hot spot: where it has fallen to 1/e, across and up / down (tangents): 13 % at ±10° × ±4° */
  hotAcross: deg(7),
  hotHigh: deg(2.8),
  /**
   * the flood: its share of the hot spot, where it has fallen to 1/e across. (Until 12-26 0.25 and 21°, ending with the
   * light's cone at 41°: beside the car nothing was lit, and on an unlit road the lamps' light began 10 m ahead, a patch with
   * edges on a black road. On photographs taken at the wheel the road is lit from the bumper on, brightest 5 to 8 m ahead,
   * the verges on both sides with it, and nowhere does one see where the light ends.)
   */
  flood: 0.36,
  floodAcross: deg(32),
  /** the flood ends between these two above the axis: posts, the grass, the lowest branches */
  floodTop: [deg(-0.5), deg(11.5)] as [number, number],
  /** and fades downwards, to 1/e every this much (the road at 5 m is 7° down from a car's lamps) */
  floodDown: deg(13),
  /**
   * m: how near its light still grows (as `BeamLight.near` for the hot spot, whose two beams run into one 10 m and more
   * ahead): a flood 60° wide is one light from a few metres on.
   */
  floodNear: 7,
  /** stray light in every direction of the cone */
  stray: 0.015,
  /** dipped: the pattern is lowered by this (tangent; the hot spot then meets a level road 19 m ahead of a car) */
  dipDrop: deg(1),
  /** dipped: the cut-off, between these two above the axis (a car's axis lies 0.9° under the horizontal: the cut is level to 0.3° under it) */
  dipCut: [deg(0.1), deg(0.7)] as [number, number],
  /** dipped: what is left above the cut-off (signs are still read in it), and the dipped lamps' level against the main beam's */
  dipAbove: 0.04,
  dipLevel: 0.5,
  /**
   * dipped: the side the kerb is on, which the course's country gives (`CourseInfo.keeps`, set by `Game.showWorld`):
   * +1 = traffic keeps left, the kerb and the cut-off's rise on the vehicle's left (+x); −1 = keeps right
   */
  kerb: 1 as number,
  /** dipped: how much of the kerb side's rise and the hot spot's shift there is (1; 0 = the level cut of v3.5.0, for a probe's pair) */
  kink: 1,
  /** dipped: the kerb side's cut-off rises from the elbow by this much per unit across (tan 15°: the passing beam's 15° line) */
  kinkSlope: Math.tan((15 * Math.PI) / 180),
  /** dipped: and ends this far over the level part (tangent: 1° above the horizontal from a car's lamps, 5.6° out to the side) */
  kinkTop: deg(1.5),
  /** dipped: the hot spot lies this far towards the kerb (tangent) */
  dipAside: deg(1.5),
  /** what a rough ground throws back towards the lamps: a share of each material's own `userData.beamBack` (`beamBackNode`) */
  back: 1,
  /** how much of that is left on a wet ground: the film of water fills the grain (a wet road at night is dark in one's own lamps) */
  backWet: 0.7,
  /** the painted lines' own share (glass beads in the paint: `GROUND_BACK`'s header), and what is left of it under a film of water */
  line: 1,
  lineWet: 0.6,
  /**
   * An airfield's paint (`airbasePavement.ts`): runway numbers, bars and edge lines a metre and more across, white
   * of 0.75. With the concrete's share (0.7) a threshold bar in the hot spot burnt out. Its own, like the lines'.
   */
  paint: 0.3,
  /**
   * What gets out of the lamps past the pattern (a share of the hot spot): the glass, the housing and the lit road before
   * the car send some light everywhere ahead, far beyond the cone. A real pair gives some 100–300 cd at 60° to the side,
   * a five-hundredth of its hot spot: next to a street lamp nothing, on an unlit pass the trunks and the bank beside one.
   * (Five times that here, as the pictures of such roads are exposed for the verge and not for the hot spot, which burns out.)
   */
  spill: 0.024,
  /**
   * Foliage in a vehicle's lamps against the same leaves in every other light. A card's colour is a crown's by the sky's
   * light: half of it is the shade the leaves throw on each other. A lamp beside the eye lights just the leaves one sees,
   * without their shade, and a verge in the headlights is lighter than the road.
   */
  leaf: 5,
};

/**
 * The pattern in numbers (what the shader works out): `x`, `y` = tangents across (+ = the vehicle's left) and up from
 * the axis; `dip` 0 = the main beam … 1 = dipped (the lamps' level is not in it: `BEAM.dipLevel`); `kink`: how much of
 * the kerb side's rise these lamps have (`KindTraits.kink`: 0 = a level cut, 1 = a passing beam's).
 */
export function mainBeam(x: number, y: number, b = BEAM, dip = 0, kink = 0): number {
  // which way the kerb lies, times how much of its rise there is (0: a level cut)
  const kerb = b.kerb * b.kink * kink;
  const xs = x - kerb * b.dipAside * dip;
  const low = y + b.dipDrop * dip;
  const hot = Math.exp(-((xs / b.hotAcross) ** 2) - (low / b.hotHigh) ** 2);
  const top = 1 - THREE.MathUtils.smoothstep(low, b.floodTop[0], b.floodTop[1]);
  const flood = b.flood * Math.exp(-((xs / b.floodAcross) ** 2) + Math.min(low, 0) / b.floodDown) * top;
  const rise = Math.min(Math.max(kerb * x, 0) * b.kinkSlope, Math.abs(kerb) * b.kinkTop);
  const cut = 1 - (1 - b.dipAbove) * THREE.MathUtils.smoothstep(y - rise, b.dipCut[0], b.dipCut[1]) * dip;
  return (hot + flood) * cut + b.stray;
}

const shape = new THREE.Vector4(), skirt = new THREE.Vector4(), dipped = new THREE.Vector4(), kinked = new THREE.Vector4();
const uShape: N = uniform(shape).setGroup(renderGroup).onRenderUpdate(() => shape.set(1 / BEAM.hotAcross, 1 / BEAM.hotHigh, 1 / BEAM.floodAcross, 1 / BEAM.floodDown));
const uSkirt: N = uniform(skirt).setGroup(renderGroup).onRenderUpdate(() => skirt.set(BEAM.flood, BEAM.floodTop[0], BEAM.floodTop[1], BEAM.stray));
const uDip: N = uniform(dipped).setGroup(renderGroup).onRenderUpdate(() => dipped.set(BEAM.dipDrop, BEAM.dipCut[0], BEAM.dipCut[1], 1 - BEAM.dipAbove));
/** the kerb's side (× `kink`), the rise's slope and top, the hot spot's shift: ONE uniform for every light, whatever the course */
const uKink: N = uniform(kinked).setGroup(renderGroup).onRenderUpdate(() => kinked.set(BEAM.kerb * BEAM.kink, BEAM.kinkSlope, BEAM.kinkTop, BEAM.dipAside));

/**
 * The same in a shader: one function for every light that is a vehicle's (`BeamLightNode`, the haze's cones, the lit
 * particles, a wet road's images). `across`, `up`, `along`: the direction from the lamps in their frame (`across` =
 * the vehicle's left), not normalised (only the ratios count); `dip`: 0 = the main beam … 1 = dipped; `kink`: the
 * lamps' share of the kerb side's rise (`KindTraits.kink`).
 */
export const mainBeamNode: (across: N, up: N, along: N, dip: N, kink: N) => N = (...at) => {
  const p: N = beamPartsNode(...at);
  return p.x.add(p.y);
};
/** its two parts, which grow differently towards the lamps (`BEAM.floodNear`): the hot spot, and the flood with the stray light */
export const beamPartsNode: (across: N, up: N, along: N, dip: N, kink: N) => N = Fn(([across, up, along, dip, kink]: N[]) => {
  // (behind the lamps there is no tangent: the cone has ended long before)
  const inv: N = float(1).div(along.max(0.05));
  const x: N = across.mul(inv), y: N = up.mul(inv);
  const kerb: N = uKink.x.mul(kink);
  const xs: N = x.sub(kerb.mul(uKink.w).mul(dip));
  const low: N = y.add(uDip.x.mul(dip));
  const hx: N = xs.mul(uShape.x), hy: N = low.mul(uShape.y), fx: N = xs.mul(uShape.z);
  const hot: N = exp(hx.mul(hx).add(hy.mul(hy)).negate());
  const top: N = smoothstep(uSkirt.y, uSkirt.z, low).oneMinus();
  const flood: N = exp(min(low, 0).mul(uShape.w).sub(fx.mul(fx))).mul(top).mul(uSkirt.x);
  const rise: N = min(max(kerb.mul(x), 0).mul(uKink.y), kerb.abs().mul(uKink.z));
  const cut: N = smoothstep(uDip.y, uDip.z, y.sub(rise)).mul(uDip.w).mul(dip).oneMinus();
  return vec2(hot.mul(cut), flood.mul(cut).add(uSkirt.w));
}) as N;
export const floodNear: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => BEAM.floodNear);

/**
 * A light's dip and kink as one number, where a light's row has one slot for both (the haze's cones, a wet road's
 * images): `kink` is a kind's, 0 or 1 (`KindTraits.kink`), `dip` 0…1. `dipKinkNode` takes them apart in the shader.
 */
export const packDip = (dip: number, kink: number) => dip + (kink > 0.5 ? 2 : 0);
export const dipKinkNode = (packed: N): { dip: N; kink: N } => {
  const kink: N = step(1.5, packed);
  return { dip: packed.sub(kink.mul(2)), kink };
};

/**
 * `userData.beamBack` of the grounds (see `beamBackNode`): the share of square-on light a surface returns towards
 * lamps that skim it, R_L · π / albedo. Set by the picture inside what is measured: dry asphalt has R_L ≈ 10–30
 * mcd/m²/lx at an albedo of 0.12–0.18 (figures from memory, not looked up), which is 0.2–0.7; grass, litter and
 * gravel stand up more than a rolled road; the playa's clay is smoother. The painted lines are `BEAM.line`: glass
 * beads in the paint, R_L 150–300 mcd/m²/lx new at an albedo of 0.75, a third of it left in rain on lines made
 * for rain.
 * (Walls and rails beside the road were tried with a share of their own, 12-16: at 0.2 a wall 12 m ahead rose by
 * 0.3 of 255 and at 1 by 3. They are dark beside a vehicle because the flood has a twentieth of the hot spot
 * there, not because the light skims them.)
 */
export const GROUND_BACK = { asphalt: 0.7, verge: 0.85, desert: 0.5 };

const back = new THREE.Vector4();
const uBack: N = uniform(back).setGroup(renderGroup).onRenderUpdate(() => back.set(BEAM.back, BEAM.backWet, BEAM.line, BEAM.lineWet));
const uPaint: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => BEAM.paint);

/** a ground's share as the weather leaves it: less under a film of water */
export const groundBack = (share: number): N => float(share).mul(uBack.x).mul(mix(float(1), uBack.y, wetness));
/** the painted lines' share (one node for every road) */
export const lineBack: N = uBack.x.mul(uBack.z).mul(mix(float(1), uBack.w, wetness));
/** an airfield's paint's share: a ground's, at `BEAM.paint` */
export const paintBack: N = uPaint.mul(uBack.x).mul(mix(float(1), uBack.y, wetness));

/** quality ultra: the lamps' light past their pattern, and foliage's own answer to them (set before any shader is built: `Game.load`) */
export const beamDetail = { sides: false };

const sides = new THREE.Vector2();
const uSides: N = uniform(sides).setGroup(renderGroup).onRenderUpdate(() => sides.set(BEAM.spill, BEAM.leaf));
/** the lamps' light outside their pattern, as a share of the hot spot (`along`: the cosine off their axis) */
export const spillNode = (along: N): N => smoothstep(-0.25, 0.75, along).mul(uSides.x);
/** `userData.foliage`: leaves in a vehicle's lamps (`BEAM.leaf`) */
export const leafGain: N = uSides.y;

const perPixel = new WeakMap<Material, N>();
/**
 * A material whose share differs from pixel to pixel (the road: asphalt, paint, standing water) gives a node for
 * it, made of `groundBack` / `lineBack`, before its shader is built. It is not part of the material's cache key
 * (nor is `userData`): never give two materials that would otherwise share a shader different shares.
 */
export function beamBackPerPixel(material: Material, share: N) {
  perPixel.set(material, share);
}
/** a material's share as a node (`userData.beamBack`, or its own per pixel); null = it returns nothing of its own */
export function beamBackOf(material: Material): N | null {
  const own = perPixel.get(material);
  if (own) return own;
  const share = Number((material.userData as { beamBack?: number }).beamBack ?? 0);
  return share > 0 ? groundBack(share) : null;
}

/**
 * What a rough ground gives back of a lamp's light that skims it: the cosine it is lit with besides its own.
 *
 * A road 30 m ahead is lit at 1.2° from its plane: a matt surface in the renderer's sense (Lambert) returns
 * sin 1.2° = 2 % of what a wall there returns, so the road before a car stayed black however strong the lamps
 * (or the walls and the car ahead burnt out: the lamps' strength was all there was to turn). A real road is not
 * that surface: its grain stands up, the stones' faces towards the lamps are lit nearly square, and someone who
 * looks from near the lamps sees just those faces. Road engineers measure it as the retroreflected luminance
 * coefficient R_L at the 30 m geometry, and it is why a road is seen in headlights at all.
 * So for a material that says how much (`share`: `beamBackOf`), the light's cosine `n` gets (1 − n) × the share
 * added, seen from where the lamps are (`towards`: the cosine between the directions to the eye and to the lamps;
 * from the side the lit faces turn away, from ahead one sees their backs). A surface that faces the lamps keeps
 * its light as it is; one that faces away stays dark.
 *
 * **It is matt light only** (`BeamLightNode.setup` adds it to the diffuse sum). Up to 12-16 it was a factor on the
 * light itself, so it also raised the rough gloss lobe: on a dry road that was half and more of what came back,
 * and it went with the roughness as soon as the road was wet, whatever `backWet` said (the reviews of 12-16:
 * `backWet` 0.4 and 1 hardly differed). Now a share is what it says, wet or dry.
 */
export const beamBackNode: (n: N, towards: N, share: N) => N = Fn(([n, towards, share]: N[]) => {
  const cos: N = n.clamp();
  const seen: N = towards.clamp();
  // (stones stand up from the ground: behind a crest their tips stay in the light, fewer and fewer, until it has turned five degrees
  // away. Cut off at the horizon itself, as until 12-26, every crest and every seam of a street's slope had a jagged black band behind it)
  return cos.oneMinus().mul(seen.mul(seen)).mul(share).mul(smoothstep(-0.09, 0.012, n));
}) as N;
