import * as THREE from 'three';
import { Fn, exp, float, min, mix, renderGroup, smoothstep, uniform } from 'three/tsl';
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
 * No cut-off: a dipped beam (the owner's decision, `docs/QUALITY_PLAN.md` §6) is this pattern times a step in `y`
 * with the kerb side's kink by the sign of `x` (+x = the vehicle's left), as one more term of `mainBeam` and one
 * more level on `BeamLight.pattern`; the glow in the haze (`volumetricLights.ts`) would then be cut by that plane too.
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
  /** what a rough ground throws back towards the lamps: a share of each material's own `userData.beamBack` (`beamBackNode`) */
  back: 1,
  /** how much of that is left on a wet ground: the film of water fills the grain (a wet road at night is black in one's own lamps) */
  backWet: 0.4,
};

/** the pattern in numbers (what the shader works out): `x`, `y` = tangents across and up from the axis */
export function mainBeam(x: number, y: number, b = BEAM): number {
  const hot = Math.exp(-((x / b.hotAcross) ** 2) - (y / b.hotHigh) ** 2);
  const top = 1 - THREE.MathUtils.smoothstep(y, b.floodTop[0], b.floodTop[1]);
  const flood = b.flood * Math.exp(-((x / b.floodAcross) ** 2) + Math.min(y, 0) / b.floodDown) * top;
  return hot + flood + b.stray;
}

const shape = new THREE.Vector4(), skirt = new THREE.Vector4();
const uShape: N = uniform(shape).setGroup(renderGroup).onRenderUpdate(() => shape.set(1 / BEAM.hotAcross, 1 / BEAM.hotHigh, 1 / BEAM.floodAcross, 1 / BEAM.floodDown));
const uSkirt: N = uniform(skirt).setGroup(renderGroup).onRenderUpdate(() => skirt.set(BEAM.flood, BEAM.floodTop[0], BEAM.floodTop[1], BEAM.stray));

/**
 * The same in a shader: one function for every light that is a vehicle's (`BeamLightNode`). `across`, `up`, `along`:
 * the direction from the lamps in their frame, not normalised (only the ratios count).
 */
export const mainBeamNode: (across: N, up: N, along: N) => N = Fn(([across, up, along]: N[]) => {
  // (behind the lamps there is no tangent: the cone has ended long before)
  const inv: N = float(1).div(along.max(0.05));
  const x: N = across.mul(inv), y: N = up.mul(inv);
  const hx: N = x.mul(uShape.x), hy: N = y.mul(uShape.y), fx: N = x.mul(uShape.z);
  const hot: N = exp(hx.mul(hx).add(hy.mul(hy)).negate());
  const top: N = smoothstep(uSkirt.y, uSkirt.z, y).oneMinus();
  const flood: N = exp(min(y, 0).mul(uShape.w).sub(fx.mul(fx))).mul(top).mul(uSkirt.x);
  return hot.add(flood).add(uSkirt.w);
}) as N;


/**
 * `userData.beamBack` of the grounds (see `beamBackNode`): our estimates. Asphalt and concrete pavement after
 * R_L ≈ 10–15 mcd/m²/lx at an albedo of 0.12–0.18; grass, litter and gravel stand up more than a rolled road; the
 * playa's clay is smoother.
 */
export const GROUND_BACK = { asphalt: 0.25, verge: 0.35, desert: 0.2 };

const uBack: N = uniform(new THREE.Vector2()).setGroup(renderGroup).onRenderUpdate((_: unknown, self: { value: THREE.Vector2 }) => self.value.set(BEAM.back, BEAM.backWet));

/**
 * What a rough ground gives back of a lamp's light that skims it, as a factor on the light.
 *
 * A road 30 m ahead is lit at 1.2° from its plane: a matt surface in the renderer's sense (Lambert) returns
 * sin 1.2° = 2 % of what a wall there returns, so the road before a car stayed black however strong the lamps
 * (or the walls and the car ahead burnt out: the lamps' strength was all there was to turn). A real road is not
 * that surface: its grain stands up, the stones' faces towards the lamps are lit nearly square, and someone who
 * looks from near the lamps sees just those faces. Road engineers measure it as the retroreflected luminance
 * coefficient R_L at the 30 m geometry (dry asphalt of the order of 10–20 mcd/m² per lux: figures from memory, not
 * looked up for this; a matt surface of asphalt's colour would return under 1), and it is why a road is seen in
 * headlights at all.
 * So for a material that says how much (`userData.beamBack`: the share of square-on light it returns at a skimming
 * angle; R_L · π / albedo), the light's cosine `n` is lifted towards that share, seen from where the lamps are
 * (`towards`: the cosine between the directions to the eye and to the lamps; from the side the lit faces turn away,
 * from ahead one sees their backs). A surface that faces the lamps keeps its light as it is; one that faces away
 * stays dark. Wet, the film of water fills the grain and little comes back (`wetness`).
 *
 * The seam for what returns far more by design (the markings' glass beads, sign faces, delineators: the next step
 * of `docs/QUALITY_PLAN.md`): the same factor with a share per pixel instead of per material.
 */
export const beamBackNode: (n: N, towards: N, share: N) => N = Fn(([n, towards, share]: N[]) => {
  const cos: N = n.clamp();
  const seen: N = towards.clamp();
  const dry: N = mix(float(1), uBack.y, wetness);
  // (under 0.1° the lift ends with the cosine: no light on a surface edge-on)
  return cos.oneMinus().mul(seen.mul(seen)).mul(share).mul(uBack.x).mul(dry).div(cos.max(0.002)).add(1);
}) as N;
