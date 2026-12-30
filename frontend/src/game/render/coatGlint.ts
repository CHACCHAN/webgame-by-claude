import * as THREE from 'three';
import { DirectionalLightNode, PhongLightingModel, PhysicalLightingModel, PointLightNode, SpotLightNode, type NodeBuilder, type Renderer } from 'three/webgpu';
import { BRDF_GGX, BRDF_Lambert, If, clearcoatNormalView, clearcoatRoughness, diffuseColor, diffuseContribution, float, lightPosition, lightTargetDirection, luminance, max, min, mix, normalView, positionView, positionViewDirection, positionWorld, normalWorld, normalWorldGeometry, renderGroup, smoothstep, uniform, vec3 } from 'three/tsl';
import { beamBackNode, beamBackOf, beamDetail, beamPartsNode, floodNear, leafGain, spillNode } from './beamPattern';
import { retroCap, retroFactor, retroOf, type RetroKind } from './retroreflect';
import { beamShade, takesVehicleShade } from './vehicleShade';
import type { FarShade } from './farShade';
import { bakedShade } from './keyShadow';
import { isFilm } from './wetRoad';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * How a light of the rig shows in a car's clear coat and glass (the materials with `userData.lampImage`,
 * `carSurface.ts`, and the town's traffic, `userData.lampGlint`).
 *
 * three.js' lights are points without a size, and a coat is as smooth as the renderer lets a surface be: the
 * highlight was a pixel or two of enormous brightness, which the bloom made into a white ball on the rear window
 * (the moon's, as bright as the sun's: the moonlight here is a film's, the moon in the sky is not) and which was
 * there in one frame and gone in the next on a curved panel. A real source has a size, and its highlight is as
 * wide as the source is seen from the panel and so much fainter. So for these materials the coat's highlight is
 * drawn here: as wide as the roughness `size` makes it, and `gain` of it (the moon: next to nothing). The paint under
 * the coat, and every other material, get the light as three.js gives it.
 * `most` bounds it, in shares of the light's own colour: whoever drives towards a low sun has the car's roof between
 * the eye and its image all the way, and that image came out some hundred times as bright as the sun's disc is drawn
 * in the sky: the bloom hung a white ball over the car. An image is no brighter than what it mirrors
 * (`Game.applyTimeOfDay`: the disc's light over the key's).
 */
export interface CoatGlint {
  size: number;
  gain: number;
  most: number;
  /** of the light's sheen in the layer under a car's coat, its flakes' (unset: all). The moon's: the game's moon lights the land as a film's
   * does, and a blue bonnet towards it was the brightest thing before the driver, forty times its road */
  flakes?: number;
}
/** no bound: a lamp's image, which its distance and `gain` keep in its place */
export const FREE_GLINT = 1e5;

/** the sun or moon */
export class KeyLight extends THREE.DirectionalLight {
  /** Low skips live shadow maps. Reuse the lamp atlas for hills, trees and roofs. */
  baked: FarShade | null = null;
  coat: CoatGlint = { size: 0.08, gain: 1, most: FREE_GLINT };
}

/**
 * A car's headlights, or the light from above in the garage: a spot light whose cone can carry a headlamp's
 * distribution (`beamPattern.ts`). These are plain numbers read at every render, never another node: the three
 * lights are part of the fixed set the shaders are built for (`LightRig`).
 */
export class BeamLight extends THREE.SpotLight {
  coat: CoatGlint = { size: 0.12, gain: 0.6, most: FREE_GLINT };
  /** how much of the cone is a vehicle's main beam: 0 = the plain cone (the garage's light), 1 = the beam */
  pattern = 0;
  /** how far the beam is dipped: 0 = main beam … 1 = dipped (`beamPattern.ts`; the level is the vehicle's: its intensity) */
  dip = 0;
  /** how much of the kerb side's rise the dipped cut-off has: the vehicle's kind's (`KindTraits.kink`; the side is the course's, `BEAM.kerb`) */
  kink = 0;
  /** the vehicle's up (world, unit): the pattern pitches and rolls with the body, not with the world */
  readonly bodyUp = new THREE.Vector3(0, 1, 0);
  /**
   * How far out (m) the light falls off as from one point: nearer, a pair of lamps is two beams side by side that
   * have not yet run into one (their hot spots meet where the lamps' distance apart is the hot spot's width), and
   * the light on a thing is 1 / (d² + `near`²) of the pair's candela. 0 = a point (three.js' own fall-off).
   */
  near = 0;
  /**
   * The vehicle whose lamps these are, as slots of the vehicles' shade (`vehicleShade.ts`: the first and how many):
   * a ground in this light is shaded by every other vehicle that stands between it and the lamps, never by this
   * one. Only a spot without a shadow map does that (the map has the vehicles already).
   */
  readonly own = new THREE.Vector2(-1, 0);
  /**
   * Who sees what retroreflectors send back of this light (`retroreflect.ts`): 0 = the camera, 1 = the vehicle's
   * driver, whose eye is `eye` (world). The chase camera stands for the driver of the vehicle it follows: from where
   * it hangs, 3–5° off the lamps, a delineator returns next to nothing, to the driver it is the brightest thing on
   * the road.
   */
  fromEye = 0;
  readonly eye = new THREE.Vector3();
}

interface Direct {
  lightDirection: N;
  lightColor: N;
}
interface Model {
  clearcoat?: boolean;
  clearcoatSpecularDirect: N;
}

const uniforms = new WeakMap<object, { size: N; gain: N; most: N; flakes: N }>();

/**
 * the light without its highlight in the coat (`plain`: three.js' own set-up, which leaves its direction and colour in `seen`), then ours.
 * `film`: on a wet ground's film (`wetRoad.ts`) the highlight as three.js draws it, times what this gives (read after `plain`); without it the light's highlight there is three.js' own.
 */
function softGlint(builder: NodeBuilder, light: { coat: CoatGlint }, plain: () => void, seen: () => Direct | null, film?: () => N, unshaded?: () => N | null) {
  const model = (builder.context as unknown as { lightingModel: Model }).lightingModel;
  if (film && isFilm(builder.material, model)) {
    model.clearcoat = false;
    plain();
    model.clearcoat = true;
    const direct = seen();
    if (!direct) return;
    const { lightDirection, lightColor } = direct;
    const facing: N = (clearcoatNormalView as N).dot(lightDirection).clamp();
    const lobe: N = (BRDF_GGX as N)({ lightDirection, f0: vec3(0.04), f90: float(1), roughness: clearcoatRoughness, normalView: clearcoatNormalView });
    model.clearcoatSpecularDirect.addAssign(lightColor.mul(facing).mul(lobe).mul(film()));
    return;
  }
  const { lampImage, lampGlint } = builder.material.userData as { lampImage?: boolean; lampGlint?: number };
  if ((lampImage !== true && !lampGlint) || model.clearcoat !== true) return plain();
  let u = uniforms.get(light);
  if (!u) {
    const value = (key: keyof CoatGlint) => uniform(0).setGroup(renderGroup).onRenderUpdate(() => light.coat[key] ?? 1);
    uniforms.set(light, (u = { size: value('size'), gain: value('gain'), most: value('most'), flakes: value('flakes') }));
  }
  const { size, gain, most, flakes } = u;
  const paint = (builder.material as { type: string }).type === 'CarPaintMaterial', sheen: N = (builder.context as unknown as { reflectedLight: { directSpecular: N } }).reflectedLight.directSpecular;
  const before: N = paint ? sheen.toVar() : null;
  // (the lighting model reads the flag while the light's nodes are made: off for this light only)
  model.clearcoat = false;
  plain();
  model.clearcoat = true;
  if (paint) sheen.assign(mix(before, sheen, flakes));
  const direct = seen();
  if (!direct) return;
  const { lightDirection, lightColor } = direct;
  const facing: N = (clearcoatNormalView as N).dot(lightDirection).clamp();
  const lobe: N = (BRDF_GGX as N)({ lightDirection, f0: vec3(0.04), f90: float(1), roughness: max(clearcoatRoughness, size), normalView: clearcoatNormalView });
  // (an image of the sun is there or it is covered: where the soft edge of a shade leaves a tenth of its light, a tenth of its disc is seen, a point beside the
  // panel's shade, and no grey veil of forty times white)
  const whole: N | null = unshaded?.() ?? null;
  const source: N = whole ? whole.mul(smoothstep(0.3, 0.8, luminance(lightColor).div(max(luminance(whole), 1e-4)))) : lightColor;
  model.clearcoatSpecularDirect.addAssign(source.mul(min(lobe.mul(facing), most)).mul(gain));
}

interface Kept {
  /** the share of the light that the shadow holds back here (set by the key's node, 0 where it does not shine) */
  share: N;
  light: () => N;
  full: () => N;
}
const kept = new WeakMap<object, Kept>();
/**
 * What the sun's or moon's shadow keeps from a surface (its matt light), and how much of that light an open place there gets:
 * for the lamps, which come after it (`LightRig`: the key is the first of the set). Under a lamp nobody sees the moon's
 * shadow: the light in it is a hundredth of the lamp's, where the game's moon has a tenth and more of it.
 * One number goes through the lamps' loop, the rest is worked out behind it: what is carried through that loop costs every pixel.
 */
export const keptByShadow = (model: object) => kept.get(model) ?? null;

/**
 * A light's work only where it falls (`where`), for every material: a spot that is off, the ground behind the lamps, a wall that turns
 * its back. The whole lighting model stood in the shader once for each of the rig's lights and was gone through for every pixel, lit or not
 * (12-30: 1.5 to 3 ms of the town's scene pass at 1080p by night). `work` runs when three.js builds the branch, after the lights' own
 * set-up: it finds the lights' node again there.
 */
function whereLit(builder: NodeBuilder, where: N, work: () => void) {
  const b = builder as unknown as { lightsNode: unknown }, { lightsNode } = b;
  If(where, () => {
    const before = b.lightsNode;
    b.lightsNode = lightsNode;
    work();
    b.lightsNode = before;
  });
}
/** what a lighting model of our own reads for every light, of its material's nodes (`madeBefore`) */
export interface LightReads {
  readonly reads?: readonly unknown[];
}
/**
 * What all lights read, and the sums they add to, are made before the first of them (the key), outside every branch: three.js sets a
 * value where it is first asked for. Inside a branch that is not taken it stays 0 for all that comes after, and a sum begun in one
 * branch is begun anew in the next, without what the lights before it gave (`tools/shader-branches.cjs` finds the first, not the second).
 * What a lighting model of our own needs besides, it names (`reads`).
 */
function madeBefore(builder: NodeBuilder, model: Model) {
  const { reflectedLight: sums, irradiance } = builder.context as unknown as { reflectedLight: Record<'directDiffuse' | 'directSpecular', N>; irradiance: N }, { material } = builder;
  const { clearcoat, sheen, sheenSpecularDirect, reads } = model as Model & { sheen?: boolean; sheenSpecularDirect: N } & LightReads;
  for (const sum of [sums.directDiffuse, sums.directSpecular, irradiance, ...(clearcoat ? [model.clearcoatSpecularDirect] : []), ...(sheen ? [sheenSpecularDirect] : [])]) sum.addAssign(0);
  const { thicknessColorNode, thicknessDistortionNode, thicknessAmbientNode, thicknessAttenuationNode, thicknessPowerNode, thicknessScaleNode } = material as unknown as Record<string, N>;
  const all: N = vec3(0).toVar();
  for (const n of [
    normalView, normalWorld, normalWorldGeometry, positionViewDirection, positionWorld, positionView, clearcoat && clearcoatNormalView, beamBackOf(material), retroOf(material)?.share,
    ...(thicknessColorNode ? [thicknessColorNode, thicknessDistortionNode, thicknessAmbientNode, thicknessAttenuationNode, thicknessPowerNode, thicknessScaleNode] : []), ...(reads ?? []),
  ]) if (n) all.assign(vec3(n as N));
}
/** whether a surface turned away from a light gets nothing of it: three.js' own models without a coat (leaves, skin and hair let some through) */
export const oneSided = (model: object) => {
  const { direct, clearcoat, sheen } = model as unknown as { direct: unknown; clearcoat?: boolean; sheen?: boolean };
  return !clearcoat && !sheen && (direct === PhysicalLightingModel.prototype.direct || direct === PhongLightingModel.prototype.direct);
};

class KeyLightNode extends DirectionalLightNode {
  static get type() {
    return 'KeyLightNode';
  }
  private seen: Direct | null = null;
  override setupDirect(builder: NodeBuilder) {
    const direct = (super.setupDirect as (b: NodeBuilder) => Direct)(builder);
    const shade = (this.light as unknown as KeyLight).baked;
    if (shade) direct.lightColor = direct.lightColor.mul(bakedShade(shade).y);
    return (this.seen = direct) as never;
  }
  override setup(builder: NodeBuilder) {
    const light = this.light as unknown as KeyLight, self = this as unknown as { baseColorNode: N | null; colorNode: N }, model = (builder.context as unknown as { lightingModel: Model }).lightingModel;
    madeBefore(builder, model);
    const open: N = self.baseColorNode ?? self.colorNode, facing = (): N => (normalView as N).dot(lightTargetDirection(light)), bright = (c: N): N => max(max(c.x, c.y), c.z);
    // (what a shadow keeps from here: `keptByShadow`)
    const share: N | null = light.castShadow && builder.object!.receiveShadow && builder.renderer.shadowMap.enabled && model instanceof PhysicalLightingModel ? float(0).toVar() : null;
    if (share) {
      share.assign(0);
      const full = () => bright(open).mul(facing().clamp());
      kept.set(model, { share, full, light: () => open.mul(share).mul(facing().clamp()).mul((BRDF_Lambert as N)({ diffuseColor: diffuseContribution })) });
    }
    const shines: N = bright(open).greaterThan(0);
    whereLit(builder, oneSided(model) ? shines.and(facing().greaterThan(0)) : shines, () => {
      softGlint(builder, light, () => super.setup(builder), () => this.seen, undefined, () => self.baseColorNode);
      if (share) share.assign(bright(self.colorNode).div(bright(open)).oneMinus().clamp());
    });
    return undefined as never;
  }
}

const _fwd = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** the lamps' frame in view space: `across` (the vehicle's left) or `up`, both square to the light's axis */
function beamAxis(light: BeamLight, which: 'across' | 'up') {
  return (uniform(new THREE.Vector3()) as N).setGroup(renderGroup).onRenderUpdate(({ camera }: { camera: THREE.Camera }, self: { value: THREE.Vector3 }) => {
    _fwd.setFromMatrixPosition(light.target.matrixWorld).sub(_a.setFromMatrixPosition(light.matrixWorld)).normalize();
    // (+X is the vehicle's left: up × forward)
    _a.crossVectors(light.bodyUp, _fwd);
    if (_a.lengthSq() < 1e-8) _a.set(1, 0, 0);
    _a.normalize();
    if (which === 'up') _a.copy(_b.crossVectors(_fwd, _a));
    self.value.copy(_a).transformDirection(camera.matrixWorldInverse);
  });
}
/** where a retroreflector's return is seen from, in view space: the driver's eye, or the camera (the origin) */
function beamEye(light: BeamLight) {
  return (uniform(new THREE.Vector3()) as N).setGroup(renderGroup).onRenderUpdate(({ camera }: { camera: THREE.Camera }, self: { value: THREE.Vector3 }) => {
    if (light.fromEye > 0) self.value.copy(light.eye).applyMatrix4(camera.matrixWorldInverse);
    else self.value.set(0, 0, 0);
  });
}
const beams = new WeakMap<object, { pattern: N; dip: N; kink: N; near: N; across: N; up: N; own: N; eye: N }>();

class BeamLightNode extends SpotLightNode {
  static get type() {
    return 'BeamLightNode';
  }
  private seen: Direct | null = null;
  /** the cosine a ground gets besides its own (`beamBackNode`), for the material being built; null = none */
  private back: N | null = null;
  /** what a retroreflector sends back towards the eye (`retroreflect.ts`): its kind, and the light it is worked out from (unshadowed, × gain × lobe × entrance); null = none */
  private retro: { kind: RetroKind; light: N } | null = null;
  /** the lamps' light past their pattern (`BEAM.spill`), × the surface's cosine */
  private spill: N | null = null;
  /**
   * three.js' spot light (cone × fall-off with the distance), and inside the cone the headlamps' distribution
   * (`mainBeamNode`) by as much as the light says (`BeamLight.pattern`, `dip`, `kink`): per light only uniforms. A rough
   * ground (`beamBackOf`: `userData.beamBack` or a share per pixel, set before the shader is built) gets what its
   * grain throws back towards the lamps as matt light (`setup`).
   */
  override setupDirect(builder: NodeBuilder) {
    const light = this.light as unknown as BeamLight;
    const self = this as unknown as { colorNode: N; cutoffDistanceNode: N; decayExponentNode: N; getLightVector(b: NodeBuilder): N; getSpotAttenuation(b: NodeBuilder, c: N): N };
    let u = beams.get(light);
    if (!u) {
      const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
      const own: N = (uniform(new THREE.Vector2()) as N).setGroup(renderGroup).onRenderUpdate((_: unknown, self: { value: THREE.Vector2 }) => self.value.copy(light.own));
      beams.set(light, (u = { pattern: value(() => light.pattern), dip: value(() => light.dip), kink: value(() => light.kink), near: value(() => light.near), across: beamAxis(light, 'across'), up: beamAxis(light, 'up'), own, eye: beamEye(light) }));
    }
    const toLight: N = self.getLightVector(builder);
    const lightDirection: N = toLight.normalize();
    // (the axis as three.js has it: from the target back to the light, as `lightDirection` runs)
    const axis: N = lightTargetDirection(light);
    const along: N = lightDirection.dot(axis);
    const cone: N = self.getSpotAttenuation(builder, along);
    const parts: N = beamPartsNode(lightDirection.dot(u.across).negate(), lightDirection.dot(u.up).negate(), along, u.dip, u.kink);
    // three.js' fall-off and cut-off (`getDistanceAttenuation`), with the lamps' own size in it: the pair's hot spots are two
    // beams side by side until far ahead, its flood is one light from close by
    const d: N = toLight.length();
    const out: N = d.pow(self.decayExponentNode), fall: N = out.add(u.near.mul(u.near)).max(0.01).reciprocal(), wide: N = out.add(min(u.near, floodNear).pow2()).max(0.01).reciprocal();
    const beam: N = mix(fall, parts.x.mul(fall).add(parts.y.mul(wide)), u.pattern);
    const window: N = self.cutoffDistanceNode.greaterThan(0).select(d.div(self.cutoffDistanceNode.max(1e-3)).pow4().oneMinus().clamp().pow2(), float(1));
    const reach: N = cone.mul(beam).mul(window);
    let lightColor: N = self.colorNode.mul(reach);
    if (beamDetail.sides) {
      const foliage = (builder.material.userData as { foliage?: boolean }).foliage === true;
      if (foliage) lightColor = lightColor.mul(mix(float(1), leafGain, u.pattern));
      // (what gets out past the pattern, on every side ahead: no shadow, it comes from the whole nose of the car)
      const bare: N = (self as unknown as { baseColorNode: N | null }).baseColorNode ?? self.colorNode;
      const lit: N = (normalView as N).dot(lightDirection).mul(foliage ? 0.5 : 0.85).add(foliage ? 0.5 : 0.15).clamp();
      // (the verge and the first trees; beyond a field's edge it is less than the night's own light: a hillside that faces the
      // car stood there like snow, so open ground and stone take it only from near by)
      this.spill = bare.mul(wide).mul(foliage ? smoothstep(78, 20, d) : smoothstep(44, 10, d)).mul(spillNode(along)).mul(u.pattern).mul(foliage ? lit.mul(leafGain) : lit);
    }
    // a ground in the light of another vehicle's lamps: the vehicles between them throw their shadow (`vehicleShade.ts`)
    if (!light.castShadow && takesVehicleShade(builder.material)) lightColor = lightColor.mul(beamShade(positionWorld, lightPosition(light), u.own, cone.mul(window)));
    const share = beamBackOf(builder.material);
    this.back = share ? beamBackNode((normalView as N).dot(lightDirection), (positionViewDirection as N).dot(lightDirection), share.mul(u.pattern)) : null;
    // sheeting and lenses send it back to the lamps (a vehicle's: not the garage's plain cone)
    const retro = retroOf(builder.material);
    this.retro = null;
    if (retro) {
      const toEye: N = (u.eye as N).sub(positionView).normalize();
      const factor: N = retroFactor(retro.kind, lightDirection, toEye, normalView).mul(u.pattern);
      // The light without its shadow: whatever stands between the lamps and a reflector stands between it and the
      // eye beside them too, and a lens a few millimetres proud of its housing lies in that housing's shadow at the
      // map's resolution.
      const open: N = (self as unknown as { baseColorNode: N | null }).baseColorNode ?? self.colorNode;
      this.retro = { kind: retro.kind, light: open.mul(reach).mul(retro.share ? factor.mul(retro.share) : factor) };
    }
    return (this.seen = { lightColor, lightDirection }) as never;
  }
  override setup(builder: NodeBuilder) {
    const light = this.light as unknown as BeamLight, { material } = builder, model = (builder.context as unknown as { lightingModel: Model }).lightingModel;
    const self = this as unknown as { baseColorNode: N | null; colorNode: N; cutoffDistanceNode: N; coneCosNode: N; getLightVector(b: NodeBuilder): N };
    const open: N = self.baseColorNode ?? self.colorNode, to: N = self.getLightVector(builder), far: N = to.length();
    let where: N = max(max(open.x, open.y), open.z).greaterThan(0).and(self.cutoffDistanceNode.lessThanEqual(0).or(far.lessThan(self.cutoffDistanceNode)));
    // (past the pattern there is light all round ahead at quality ultra: `BEAM.spill`)
    if (!beamDetail.sides) where = where.and(to.dot(lightTargetDirection(light)).greaterThan(self.coneCosNode.mul(far)));
    // (a rough ground sends some back a few degrees past its own horizon: `beamBackNode`; the light all round reaches further, to
    // N·L = -0.15 / 0.85, on every ground)
    if (oneSided(model) && !retroOf(material) && !(beamDetail.sides && material.userData.foliage)) where = where.and((normalView as N).dot(to).greaterThan(beamDetail.sides ? far.mul(-0.18) : beamBackOf(material) ? far.mul(-0.09) : 0));
    whereLit(builder, where, () => this.shine(builder));
    return undefined as never;
  }
  private shine(builder: NodeBuilder) {
    this.back = null;
    this.retro = null;
    this.spill = null;
    // (in a wet road's film a vehicle's lamps are images of their own, `wetRoad.ts`: only the garage's plain cone keeps its highlight there)
    const light = this.light as unknown as BeamLight;
    softGlint(builder, light, () => super.setup(builder), () => this.seen, () => float(1).sub(beams.get(light)!.pattern));
    // the grain's return: matt light on top of what the surface's own cosine gave (the gloss lobe is not raised)
    const context = builder.context as unknown as { lightingModel: unknown; reflectedLight: { directDiffuse: N } };
    const physical = context.lightingModel instanceof PhysicalLightingModel, spill = this.spill as N | null;
    if (spill && (physical || context.lightingModel instanceof PhongLightingModel)) context.reflectedLight.directDiffuse.addAssign(spill.mul((BRDF_Lambert as N)({ diffuseColor: physical ? diffuseContribution : (diffuseColor as N).rgb })));
    if (!this.seen || !physical) return undefined as never;
    const matt: N = this.seen.lightColor.mul((BRDF_Lambert as N)({ diffuseColor: diffuseContribution }));
    if (this.back) context.reflectedLight.directDiffuse.addAssign(matt.mul(this.back));
    // a retroreflector's return: the light it is worked out from held under its cap, so that the black on a sign stays black
    // (set by `setupDirect` inside `super.setup`: not null whatever the narrowing says)
    const retro = this.retro as { kind: RetroKind; light: N } | null;
    if (retro) context.reflectedLight.directDiffuse.addAssign(retroCap(retro.kind, retro.light).mul((BRDF_Lambert as N)({ diffuseColor: diffuseContribution })));
    return undefined as never;
  }
}

/**
 * a small light that is there on few courses (the vending machine's): worked out within its reach, while it is on. It stands before the
 * machines for what comes out of their cases, so they themselves take little of it or none: `nearShare` of a material
 */
export class NearLight extends THREE.PointLight {}

/** what share of the near light a material takes (before its shader is built; part of its key) */
export function nearShare<M extends THREE.Material>(material: M, share: number): M {
  const key = material.customProgramCacheKey.bind(material);
  material.userData.nearShare = share;
  material.customProgramCacheKey = () => `${key()}|near:${share}`;
  return material;
}
const shareOf = (b: NodeBuilder) => (b.material?.userData.nearShare as number | undefined) ?? 1;

class NearLightNode extends PointLightNode {
  static get type() {
    return 'NearLightNode';
  }
  override setupDirect(builder: NodeBuilder) {
    const light = super.setupDirect(builder) as unknown as { lightColor: N }, share = shareOf(builder);
    return (share === 1 ? light : { ...light, lightColor: light.lightColor.mul(share) }) as never;
  }
  override setup(builder: NodeBuilder) {
    if (!shareOf(builder)) return undefined as never;
    const { colorNode: c, cutoffDistanceNode: most } = this as unknown as { colorNode: N; cutoffDistanceNode: N }, to: N = (this as unknown as { getLightVector(b: NodeBuilder): N }).getLightVector(builder);
    whereLit(builder, max(max(c.x, c.y), c.z).greaterThan(0).and(to.dot(to).lessThan(most.mul(most))), () => super.setup(builder));
    return undefined as never;
  }
}

/** Tells the renderer what draws the rig's lights (once per renderer, before anything is compiled). */
export function registerRigLights(renderer: Renderer) {
  const library = renderer.library as unknown as { getLightNodeClass(c: unknown): unknown; addLight(n: unknown, c: unknown): void };
  if (!library.getLightNodeClass(KeyLight)) library.addLight(KeyLightNode, KeyLight);
  if (!library.getLightNodeClass(BeamLight)) library.addLight(BeamLightNode, BeamLight);
  if (!library.getLightNodeClass(NearLight)) library.addLight(NearLightNode, NearLight);
}
