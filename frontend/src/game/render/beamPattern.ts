import * as THREE from 'three';
import { Fn, exp, float, min, mix, renderGroup, smoothstep, uniform } from 'three/tsl';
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
 * picture, the reviews of 12-16): the same pattern lowered by `dipDrop` and cut above `dipCut` to `dipAbove` of
 * itself, at `dipLevel` of the main beam's level (`CarVisual`). The cut is a level line: the kerb side's kink (by
 * the sign of `x`, +x = the vehicle's left) and whether a vehicle alone on the road drives dipped are the owner's
 * (`docs/QUALITY_PLAN.md` §6). The glow in the haze (`volumetricLights.ts`) is cut by the same function.
 *
 * The numbers are uniforms, so that a probe can change them on a running game (`game.beam`; `meet` is read when a
 * vehicle is built).
 */
export const BEAM = {
  /** how far ahead of the lamps the hot spot's middle meets a level road (m): 0.9° under the horizontal from a car's lamps, 4.7° from a train's roof */
  meet: 40,
  /** the hot spot: where it has fallen to 1/e, across and up / down (tangents): 13 % at ±10° × ±4° */
  hotAcross: deg(7),
  hotHigh: deg(2.8),
  /** the flood: its share of the hot spot, where it has fallen to 1/e across (at ±20° 40 % of its middle, its last at ±30°) */
  flood: 0.25,
  floodAcross: deg(21),
  /** the flood ends between these two above the axis */
  floodTop: [deg(0.5), deg(8)] as [number, number],
  /** and fades downwards, to 1/e every this much (the road at 5 m is 7° down from a car's lamps) */
  floodDown: deg(7),
  /** stray light in every direction of the cone */
  stray: 0.015,
  /** dipped: the pattern is lowered by this (tangent; the hot spot then meets a level road 19 m ahead of a car) */
  dipDrop: deg(1),
  /** dipped: the cut-off, between these two above the axis (a car's axis lies 0.9° under the horizontal: the cut is level to 0.3° under it) */
  dipCut: [deg(0.1), deg(0.7)] as [number, number],
  /** dipped: what is left above the cut-off (signs are still read in it), and the dipped lamps' level against the main beam's */
  dipAbove: 0.04,
  dipLevel: 0.5,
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
};

/**
 * The pattern in numbers (what the shader works out): `x`, `y` = tangents across and up from the axis; `dip` 0 = the
 * main beam … 1 = dipped (the lamps' level is not in it: `BEAM.dipLevel`).
 */
export function mainBeam(x: number, y: number, b = BEAM, dip = 0): number {
  const low = y + b.dipDrop * dip;
  const hot = Math.exp(-((x / b.hotAcross) ** 2) - (low / b.hotHigh) ** 2);
  const top = 1 - THREE.MathUtils.smoothstep(low, b.floodTop[0], b.floodTop[1]);
  const flood = b.flood * Math.exp(-((x / b.floodAcross) ** 2) + Math.min(low, 0) / b.floodDown) * top;
  const cut = 1 - (1 - b.dipAbove) * THREE.MathUtils.smoothstep(y, b.dipCut[0], b.dipCut[1]) * dip;
  return (hot + flood) * cut + b.stray;
}

const shape = new THREE.Vector4(), skirt = new THREE.Vector4(), dipped = new THREE.Vector4();
const uShape: N = uniform(shape).setGroup(renderGroup).onRenderUpdate(() => shape.set(1 / BEAM.hotAcross, 1 / BEAM.hotHigh, 1 / BEAM.floodAcross, 1 / BEAM.floodDown));
const uSkirt: N = uniform(skirt).setGroup(renderGroup).onRenderUpdate(() => skirt.set(BEAM.flood, BEAM.floodTop[0], BEAM.floodTop[1], BEAM.stray));
const uDip: N = uniform(dipped).setGroup(renderGroup).onRenderUpdate(() => dipped.set(BEAM.dipDrop, BEAM.dipCut[0], BEAM.dipCut[1], 1 - BEAM.dipAbove));

/**
 * The same in a shader: one function for every light that is a vehicle's (`BeamLightNode`, the haze's cones).
 * `across`, `up`, `along`: the direction from the lamps in their frame, not normalised (only the ratios count);
 * `dip`: 0 = the main beam … 1 = dipped.
 */
export const mainBeamNode: (across: N, up: N, along: N, dip: N) => N = Fn(([across, up, along, dip]: N[]) => {
  // (behind the lamps there is no tangent: the cone has ended long before)
  const inv: N = float(1).div(along.max(0.05));
  const x: N = across.mul(inv), y: N = up.mul(inv);
  const low: N = y.add(uDip.x.mul(dip));
  const hx: N = x.mul(uShape.x), hy: N = low.mul(uShape.y), fx: N = x.mul(uShape.z);
  const hot: N = exp(hx.mul(hx).add(hy.mul(hy)).negate());
  const top: N = smoothstep(uSkirt.y, uSkirt.z, low).oneMinus();
  const flood: N = exp(min(low, 0).mul(uShape.w).sub(fx.mul(fx))).mul(top).mul(uSkirt.x);
  const cut: N = smoothstep(uDip.y, uDip.z, y).mul(uDip.w).mul(dip).oneMinus();
  return hot.add(flood).mul(cut).add(uSkirt.w);
}) as N;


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
  // (under 0.1° nothing is added: no light on a surface edge-on)
  return cos.oneMinus().mul(seen.mul(seen)).mul(share).mul(smoothstep(0, 0.002, cos));
}) as N;
