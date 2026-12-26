import { reflectBarriers, showBarriers, type BarrierSurvey } from './barrierReflection';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, TempNode, type NodeBuilder } from 'three/webgpu';
import { Fn, If, Loop, cameraViewMatrix, cameraWorldMatrix, clearcoat, context, clearcoatNormalView, clearcoatRoughness, cos, dot, exp, float, getDistanceAttenuation, log2, materialOpacity, max, min, mix, normalView, normalize, pmremTexture, positionView, positionViewDirection, positionWorld, pow, renderGroup, roughness, select, sin, smoothstep, specularColor, specularColorBlended, specularF90, uniform, vec3, vec4, vertexColor } from 'three/tsl';
import { renderTable } from './renderTable';
import { LAND, groundLight, type Preset } from './Environment';
import { cityFronts, cityGlow, cityOpen } from './cityLight';
import { LAMP_DECAY, LAMP_LIGHT_DROP, LAMP_REACH, type FieldLamp, type LampField } from './lampField';
import { LAMP_GLINT, lampPool } from './lampFieldNode';
import { wetness } from './weather';
import { reflectLandscape } from './landscape';
import { coatLobe } from './coatLobe';
import { grain } from './grain';
import { drops, rainOnCoat } from './rainBeads';
import { skyRadiance } from './sky';
import { plainValue } from './ownRefresh';
import { flakeShare, paintNodes } from './paintFlakes';
import { roadFilm } from './roadFilm';
import { softboxes } from './softbox';
import { probeDiffuse, probeLevel, probeLight, probeLobe, probeMirror, probeNight, probeReach, probeShare, probeTrace, probing } from './reflectionProbe';
import { carWay, footprint, noImage, imageShift, nextWays } from './mirrorMotion';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What a car's glossy surfaces mirror, worked out per pixel, in the world's own coordinates.
 *
 * The game's one reflection environment (`Environment.buildEnvMap`: the sky over level ground, blurred into
 * a PMREM) knows nothing near the car. At quality ultra a cube of pictures taken round the shown car does
 * (`reflectionProbe.ts`): there every material of a vehicle takes its mirror image and its diffuse light from it (`onCarsGround`,
 * `SurroundingsNode.probed`), as far as the vehicle is near the cube's middle (`Shared.share`). On the other
 * qualities, and for the vehicles further off, what is mirrored is worked out:
 *  - the street lamps near the camera (`lampsAround`, as far as `NEAR_REACH`: the lamp field's own cells end at
 *    42 m, and it is the lamps far ahead that a roof and a rear window show from behind, at a flat angle and so at
 *    their brightest) are drawn into every clear coat as what a lamp is in a car's body: a streak along the vehicle's
 *    length, as wide across as the coat and the lamp's face allow, with a glow round it (`lampStreaks`). It slides
 *    over bonnet, roof and glass as the car drives under the lamps. A point light's highlight in a coat this smooth
 *    is one pixel that flickers (the lamp field gives these materials none, `lampFieldNode.ts`). Paint and glass also
 *    see the surrounding ridges, crowns and roofs (`landscape.ts`).
 *  - glass mirrors the surroundings as a car on a road has them: the sky as the dome draws it (gradient, the glow
 *    round sun or moon, the town's glow, the cloud cover), sharp; the road under the car, a plane through the car's
 *    wheels (`onCarsGround`), lit by the sky, the sun or moon and the street lamps around the place the mirror ray
 *    comes down on; far off, the land in the haze. (The environment map's ring of warm lights lay on the panes as
 *    orange smears.)
 * The diffuse light of the surroundings still comes from the game's environment map.
 *
 * It is the `envNode` of the materials made here, one node for all of them (and its two children, `SurroundingsNode`):
 * what differs per car comes from the mesh through a per-object uniform, so every car's paint is one shader.
 */

/** the luminous face of a street lamp, as a radius (m) */
const LAMP_FACE = 0.3;
// The first two taps catch the roof of a rock shed. The last ones reach the ridgeline behind it.
const REFLECTION_TAPS = [5, 9, 16, 27, 47, 84, 160, 350, 795];
/** lamps the mirror images know, and how far from the camera the furthest of them can be (m) */
const NEAR = 8, NEAR_REACH = 180;
/** asphalt: what it gives back of the light on it (albedo / π), dry and wet */
const ROAD_DRY = 0.1 / Math.PI, ROAD_WET = 0.055 / Math.PI;

/** the land's light as the mirror image needs it (`showSurroundings`; the sky is `render/sky.ts`'s, the dome's own) */
const sky: { [k in 'ground' | 'land']: N } = {
  /** light on level ground from the sky and the sun or moon (irradiance) */
  ground: uniform(new THREE.Color(0, 0, 0)),
  /** far land in the haze, as it looks */
  land: uniform(new THREE.Color(0, 0, 0)),
};

const _c = new THREE.Color();
/** 1 by night: an edge then mirrors nothing brighter than the picture has it (`RIM`) */
const rimNight: N = (uniform(0) as N).setGroup(renderGroup);

/**
 * The time of day's light on the land for the mirror images (`Game.applyTimeOfDay`, with the course's own sun or moon
 * in the preset).
 */
export function showSurroundings(p: Preset) {
  groundLight(p, sky.ground.value);
  probeNight(p.night);
  rimNight.value = p.night;
  sky.land.value.copy(sky.ground.value).multiplyScalar(LAND * 0.8).add(_c.set(p.fog).multiplyScalar(0.2));
}

/** the vehicle a mesh belongs to, and that vehicle's ground (not in `userData`: a clone would copy it as JSON) */
const roots = new WeakMap<THREE.Object3D, THREE.Object3D>();
const planes = new WeakMap<THREE.Object3D, THREE.Vector4>();

/**
 * Tells every mesh under a vehicle's root (a node with its origin on the ground under the wheels and its +Y the
 * vehicle's up) which road it stands on: the mirror images lay the ground through that point. Call again after
 * adding parts.
 */
export function onCarsGround<T extends THREE.Object3D>(root: T): T {
  const node = probing() ? surroundings() : null;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    roots.set(m, root);
    if (!node) return;
    // trim, chrome, rims, discs, tyres, lenses, the cabin: with a probe they stand in the same surroundings as the
    // paint (three.js' twin of a plain material takes the property over with the others)
    for (const mat of ([] as THREE.Material[]).concat(m.material) as (THREE.MeshStandardMaterial & { envNode?: unknown })[]) {
      if (mat.isMeshStandardMaterial || (mat as unknown as MeshPhysicalNodeMaterial).isMeshStandardNodeMaterial) mat.envNode ??= node;
    }
  });
  return root;
}

/**
 * A material made anew from one of a vehicle's (the optics of its lamps and plates, the four wheels drawn as one) mirrors what
 * that one would: three.js' `copy` leaves the surroundings out. (Until 12-26 every car's rims, tyres, plates, black trim and cabin
 * stood under the open sky while its paint stood in the street: white as plastic at dawn, blue under the moon.)
 */
export function sameSurroundings<T extends THREE.Material>(material: T, source: THREE.Material): T {
  const { envNode, aoNode } = source as { envNode?: unknown; aoNode?: unknown }, to = material as { envNode?: unknown; aoNode?: unknown };
  if (envNode) to.envNode = envNode;
  // (below ultra: the sky the houses leave it, `CarModel.ts`)
  if (aoNode && !to.aoNode) to.aoNode = aoNode;
  return material;
}

/** A mesh that stands for a part of a vehicle, made after `onCarsGround`: it belongs to that vehicle. */
export function standsFor(mesh: THREE.Mesh, part: THREE.Mesh) {
  const root = roots.get(part);
  if (root) roots.set(mesh, root);
  sameSurroundings(mesh.material as THREE.Material, part.material as THREE.Material);
}

const NO_CAR = new THREE.Vector4(0, 1, 0, 1e4);
const _n = new THREE.Vector3(), _o = new THREE.Vector3();
/**
 * The road under the vehicle the mesh belongs to, as a plane (normal, offset): the vehicle's own up through the
 * point its wheels stand on (`onCarsGround`). A mesh nobody spoke for has its ground far below, which mirrors as
 * land in the haze.
 */
const groundPlane: N = plainValue(uniform(new THREE.Vector4(0, 1, 0, 1e4)) as N).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => {
  const root = object ? roots.get(object) : undefined;
  if (!root) return NO_CAR;
  const e = root.matrixWorld.elements;
  _n.set(e[4], e[5], e[6]).normalize();
  _o.set(e[12], e[13], e[14]);
  let plane = planes.get(root);
  if (!plane) planes.set(root, (plane = new THREE.Vector4()));
  return plane.set(_n.x, _n.y, _n.z, -_n.dot(_o));
});

const NO_AXIS = new THREE.Vector3(0, 0, 1);
const axes = new WeakMap<THREE.Object3D, THREE.Vector3>();
/** the vehicle's length (+Z of its root, world), along which its panels curve least (`onCarsGround`) */
const lengthAxis: N = plainValue(uniform(new THREE.Vector3(0, 0, 1)) as N).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => {
  const root = object ? roots.get(object) : undefined;
  if (!root) return NO_AXIS;
  const e = root.matrixWorld.elements;
  let axis = axes.get(root);
  if (!axis) axes.set(root, (axis = new THREE.Vector3()));
  return axis.set(e[8], e[9], e[10]).normalize();
});

/**
 * How a street lamp's highlight in a clear coat is drawn (`SurroundingsNode.lampStreaks`), as uniforms so that a probe
 * can try values on a running game: `along` / `across` the GGX widths (α) along the vehicle's length and across it
 * (at least; the coat's own and the lamp's size come on top), `glow` the share of a second lobe `wide` times as wide,
 * `gain` over the lamp's own light, `cap` where the highlight stops growing (softly: cap · (1 − e^(−x / cap))), for
 * a lamp within `reach` metres; a lamp further off stops at cap · (reach / d)², as its light falls (12-16).
 * Set by eye on the same frames from the chase camera at night and on a wet car under a lamp (11-18). A streak
 * spreads the lamp's image over far more of the panel than a mirror would, so at a gain of 1 it is a faint line;
 * but where the lobe's middle meets a lamp (a roof's edge at a flat angle, a flat roof at 160 km/h) it is many times
 * the picture's white, and the bloom then sets the roof on fire. The first proposal (gain 8, cap 15) read as the
 * sliding line of night footage at 80 km/h and blazed orange in rain and at 160; the owner chose weaker. Gain 2 with
 * the cap at 2 keeps a thin warm line on pillar and roof edge and never more than a mild bloom: a race's picture is
 * realism first.
 */
export const lampStreak = { along: 0.4, across: 0.02, glow: 0.35, wide: 4, gain: 2, cap: 2, reach: 25 };
/**
 * … and where the frames are gathered over time and the remodelled bodies carry their curvature both ways (quality ultra): the lamp as the
 * small thing it is, a point on a flat panel and a thin line along a shoulder or a crease, as a photograph by night has it. In a car seen
 * from eight metres it is a few pixels wide: it may be many times the picture's white without setting the roof on fire.
 */
const POINTS = { along: 0.05, across: 0.012, glow: 0.012, wide: 4, gain: 14, cap: 9, reach: 25 };

// ---- the lamps near the camera: where each fixture hangs + how much of it counts (it comes in from nothing at the
// edge of the list), and its colour
const nearAt = Array.from({ length: NEAR }, () => new THREE.Vector4(0, 1e4, 0, 0));
const nearTint = Array.from({ length: NEAR }, () => new THREE.Vector4(0, 0, 0, 0));
const picked: { d: number; lamp: FieldLamp }[] = [];
let field: LampField | null = null;

/** The street lamps the mirror images show (`LightRig`: the game has one lamp field for the page's life). */
export function mirrorLamps(lamps: LampField) {
  field = lamps;
}

export function barriersAround(survey: BarrierSurvey | undefined, focus: THREE.Vector3) {
  if (field) showBarriers(survey, focus, sky.ground.value, field);
}

/**
 * Per frame: the lamps nearest `eye` (the camera), for the mirror images of every car in the picture. The list
 * ends where its furthest lamp would be the next one out, and a lamp counts for nothing there: none pops in or out.
 */
export function lampsAround(eye: THREE.Vector3) {
  nextWays();
  const lamps = field?.shown ?? [];
  picked.length = 0;
  let edge = NEAR_REACH * NEAR_REACH;
  for (const lamp of lamps) {
    const d = lamp.position.distanceToSquared(eye);
    if (d >= edge) continue;
    // (kept sorted: the nearest NEAR and the one after them, whose distance is the list's edge)
    let k = picked.length;
    while (k > 0 && picked[k - 1].d > d) k--;
    picked.splice(k, 0, { d, lamp });
    if (picked.length > NEAR) {
      picked.length = NEAR + 1;
      edge = picked[NEAR].d;
    }
  }
  const reach = Math.sqrt(edge);
  for (let k = 0; k < NEAR; k++) {
    const p = k < picked.length ? picked[k] : null;
    if (!p) {
      nearAt[k].set(0, 1e4, 0, 0);
      nearTint[k].set(0, 0, 0, 0);
      continue;
    }
    const { position: at, color } = p.lamp;
    nearAt[k].set(at.x, at.y, at.z, 1 - THREE.MathUtils.smoothstep(Math.sqrt(p.d), reach * 0.7, reach));
    nearTint[k].set(color.r, color.g, color.b, 0);
  }
}

/** what the three kinds of request share: the uniforms and the environment map's node */
class Shared {
  /** a lamp's light to all sides (colour × candela) and the strength of the pool under it, as the lamp field has them now */
  readonly lampLight: N;
  readonly beam: N;
  readonly at: N = renderTable(nearAt);
  readonly tint: N = renderTable(nearTint);
  readonly pmrem = new WeakMap<THREE.Texture, N>();
  /** how much of the probe's cube the vehicle mirrors (0 … 1, per object); null: the game has none (below quality ultra) */
  readonly share: N = probing() ? probeShare((o) => roots.get(o)) : null;
  /** how the vehicle went since the last picture (`mirrorMotion.ts`) */
  readonly way: N = probing() ? carWay((o) => roots.get(o)) : null;
  readonly streak: { along: N; across: N; glow: N; wide: N; gain: N; cap: N; reach: N };

  constructor(lamps: LampField) {
    if (this.share) Object.assign(lampStreak, POINTS);
    const u = (k: keyof typeof lampStreak): N => (uniform(lampStreak[k]) as N).setGroup(renderGroup).onRenderUpdate(() => lampStreak[k]);
    this.streak = { along: u('along'), across: u('across'), glow: u('glow'), wide: u('wide'), gain: u('gain'), cap: u('cap'), reach: u('reach') };
    const light = new THREE.Color();
    this.lampLight = (uniform(light) as N).setGroup(renderGroup).onRenderUpdate(() => light.copy(lamps.color).multiplyScalar(lamps.intensity));
    this.beam = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => lamps.beam);
  }
}

/**
 * three.js asks a material's environment three times, each in its own context: for the light on the surface
 * (`getTextureLevel` 1), for the mirror image in the paint or pane (the roughness) and for the one in the coat (the
 * coat's roughness). A node is set up once per material and what it set up is inherited by the isolated builds
 * after it, so one node answering all three by its context answered the coat with whatever it had given the light
 * on the surface (the coat's lamps never showed, 11-18). So the material's `envNode` is this node, the diffuse
 * light; it hands the two mirror images to two nodes of their own as three.js puts them into their contexts
 * (`context`). Each is one node for every material: a node is part of the shader's key by its id.
 */
type Kind = 'light' | 'base' | 'coat';

class SurroundingsNode extends TempNode {
  static get type() {
    return 'CarSurroundingsNode';
  }

  private readonly kids: { base: SurroundingsNode; coat: SurroundingsNode } | null;

  constructor(
    private readonly s: Shared,
    private readonly kind: Kind = 'light',
  ) {
    super('vec3');
    this.kids = kind === 'light' ? { base: new SurroundingsNode(s, 'base'), coat: new SurroundingsNode(s, 'coat') } : null;
  }

  /** (three.js: `envNode.context(createRadianceContext(roughness | clearcoatRoughness, …))`) */
  context(value: { getTextureLevel?: () => N }): N {
    const level = this.kids ? value?.getTextureLevel?.() : null;
    const node = level === clearcoatRoughness ? this.kids!.coat : level === roughness ? this.kids!.base : this;
    return context(node, value as never);
  }

  /** the game's environment map: the diffuse light, and whatever asks in a way this node does not know */
  private blurred(builder: NodeBuilder): N {
    const env = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment ?? null;
    if (!env) return vec3(0);
    let node = this.s.pmrem.get(env);
    if (!node) this.s.pmrem.set(env, (node = pmremTexture(env)));
    // (it is the open sky: little of that is left in a tunnel)
    return node.mul(cityOpen(positionWorld).mul(0.8).add(0.2));
  }

  override setup(builder: NodeBuilder): N {
    const ctx = builder.context as unknown as { getUV?: (n: unknown, b: NodeBuilder) => N; getTextureLevel?: (n: unknown) => N };
    if (!ctx.getUV || !ctx.getTextureLevel) return this.blurred(builder);
    const { share } = this.s;
    const coat = this.kind === 'coat', diffuse = this.kind === 'light';
    const level: N = coat ? clearcoatRoughness : roughness;
    const glass = builder.material.userData.carGlass === true;
    if (diffuse || (!glass && !coat)) {
      const environment = this.blurred(builder);
      if (!share) return environment;
      const uv: N = ctx.getUV(this, builder);
      return Fn(() => {
        const dir: N = uv.toVar(), light: N = vec3(environment).toVar();
        const V: N = (positionViewDirection as N).toVar(), M: N = (normalView as N).toVar(), P: N = (positionWorld as N).toVar();
        If(share.greaterThan(0), () => {
          // What lights a panel is counted once: the shops' and signs' share that every material gets from the lamps' node
          // (`cityGlow`) is in the cube already. And the plain cube, not the one whose signs are lifted for the mirror images:
          // lit by those a white car stood brighter than the shop windows it was lit by.
          light.assign(mix(light, diffuse ? max((probeDiffuse(dir) as N).sub(cityGlow().div(Math.PI)), 0) : this.probed(P, dir, level, V, M, builder.material instanceof PaintMaterial), share));
        });
        return light;
      })();
    }
    const uv: N = ctx.getUV(this, builder);
    const environment = glass ? null : this.blurred(builder);
    // Keep the PMREM for the colour layer and the lower hemisphere of the coat. In particular a
    // bright horizon cannot light the underside of the doors. The pane has its own lit road below.
    const workedOut = (dir: N): N => {
      const source: N = glass ? this.mirrored(dir, level) : environment;
      const hills = reflectLandscape(positionWorld, dir, level.mul(level).mul(2).add(0.012), sky.ground.mul(LAND), REFLECTION_TAPS);
      const amount = smoothstep(-0.035, 0.055, dir.y);
      const image: N = source.mul(hills.a.mul(amount).oneMinus()).add(hills.rgb.mul(amount));
      // (the shops and signs of the free mode's town; on a course nothing)
      return reflectBarriers(positionWorld, dir, level, image).add(cityFronts(positionWorld, dir));
    };
    return Fn(() => {
      const dir: N = uv.toVar();
      let image: N;
      if (share) {
        const P: N = (positionWorld as N).toVar();
        image = vec3(0).toVar();
        const streaks: N = coat ? this.lampStreaks(level).toVar() : null, sharp: N = probeMirror(dir, level).toVar();
        const beads: N = drops(glass ? 'pane' : 'fine').toVar();
        /** how much of it the coat sends back (Schlick) */
        const flat: N = float(1).sub(max(dot(glass ? normalView : clearcoatNormalView, positionViewDirection), 0)).pow(5).mul(0.96).add(0.04).toVar();
        const foot = footprint(dir);
        noImage();
        If(share.lessThan(1), () => {
          image.assign(workedOut(dir));
        });
        If(share.greaterThan(0), () => {
          // (walked through the pictures as through a depth buffer: followed in three steps, whatever stood before something far away, a rock shed's posts,
          // a balcony, a sign on its pole, was torn into steps and doubled, 12-26)
          const found: N = probeTrace(P, dir, null, true).toVar();
          if (coat) {
            // (orange peel, `steel.peel`: four looks round the mirror direction)
            const across: N = normalize(dir.cross(vec3(0.31, 0.95, 0.07))).toVar(), up: N = across.cross(dir).toVar(), spin: N = grain().toVar(), seen: N = vec3(0).toVar();
            const width: N = max(max(sharp, found.y), log2(max(peel, 1e-5)).add(8.8)).toVar();
            Loop({ start: 0, end: 4, name: 'dimple', type: 'int', condition: '<' } as never, ({ dimple }: Record<string, N>) => {
              const turn: N = float(dimple).add(spin).mul(Math.PI / 2).toVar(), out: N = float(dimple).mul(2).mod(4).add(spin).add(float(dimple).div(2).floor()).div(4).sqrt().mul(peel);
              seen.addAssign(probeLight(P, normalize(dir.add(across.mul(cos(turn).mul(out))).add(up.mul(sin(turn).mul(out)))), found.x, width, true));
            });
            image.assign(mix(image, seen.div(4), share));
          } else image.assign(mix(image, probeLight(P, dir, found.x, max(sharp, found.y), true), share));
          // (a drop is a small round mirror: nearly all that is round the car, on every one; steep at its rim, so it sends back more than the coat)
          If(beads.w.greaterThan(0), () => {
            image.assign(mix(image, probeLight(P, normalize(dir.add(beads.xyz)), float(30), float(6.5), true).mul(DROP), beads.w));
          });
          // A body's edge mirrors whole what a panel seen square on mirrors by a twenty-fifth: of a sign that was ten times as bright as white,
          // and a pixel the edge only touches was as white as the edge itself, a line of steps round the whole car.
          // By night what shines is brighter in these pictures than in the one on the screen (`LIFT`), for the panels that send back little of it. An edge
          // sends all of it, and may be no brighter than the thing it mirrors: it was a dotted white hair round every car.
          const sent: N = max(image.r, max(image.g, image.b)).mul(flat).mul(mix(RIM, RIM_NIGHT, smoothstep(0.06, 0.4, flat).mul(rimNight)));
          image.divAssign(sent.mul(sent).add(1).sqrt());
          imageShift(this.s.way, P, dir, found.x, foot, streaks ? image.add(streaks).mul(flat) : image.mul(flat));
        });
        return coat ? image.add(streaks).add(this.hung(P, dir, level, glass)) : image;
      }
      image = workedOut(dir);
      return coat ? image.add(this.lampStreaks(level)).add(this.hung(positionWorld, dir, level, glass)) : image;
    })();
  }

  /**
   * the strips of light over a vehicle that is shown (`softbox.ts`); fainter in a pane, and never more than a light grey where one looks
   * along it: whole, one of them made a side window a white sheet
   */
  private hung(P: N, D: N, rough: N, glass: boolean): N {
    const strips: N = softboxes(P, D, lengthAxis, dot(groundPlane.xyz, P).add(groundPlane.w), (rough as N).mul(rough).mul(2));
    if (!glass) return strips;
    const faint: N = strips.mul(0.3).toVar(), flat: N = float(1).sub(max(dot(normalView, positionViewDirection), 0)).pow(5).mul(0.96).add(0.04);
    return faint.div(max(faint.r, max(faint.g, faint.b)).mul(flat).mul(PANE).add(1));
  }

  /** how far from `P` along `D` (world) the probe's pictures show something (m) */
  private reach(P: N, D: N): N {
    const height: N = max(dot(groundPlane.xyz, P).add(groundPlane.w), 0.02), dip: N = dot(groundPlane.xyz, D).negate();
    return probeReach(P, D, select(dip.greaterThan(0.004), min(height.div(max(dip, 0.004)), 400), 400), true);
  }

  /**
   * the probe's surroundings in the layer under the coat, in bare metal, plastic or rubber: the lobe as it is, or, where it is wide, one
   * blurred picture, always the pictures as they are drawn. (`paint`: by those whose signs are as bright as signs are, a blue bumper across the
   * street from a shop stood pale lavender; at night a photograph's paint is deep, and brighter only where such light falls on it: `FLAKE_GLOW`.) Bare metal (a body's too: the stainless
   * was a white slab) shows the street as one sees it, and what is rough gathers its light as the diffuse light does: by the brighter pictures
   * rims were white and tyres grey.
   */
  private probed(P: N, D: N, rough: N, V: N, M: N, paint: boolean): N {
    const light: N = vec3(0).toVar(), far: N = this.reach(P, D).toVar(), lobe = () => void light.assign(probeLobe(P, V, M, rough, far, 8));
    if (paint) {
      If(flakeShare.lessThan(0), () => {
        light.assign(this.brushed(P, V, M, far));
      }).Else(lobe);
      light.mulAssign(max(light.r, max(light.g, light.b)).mul(2).clamp(0, 1).mul(FLAKE_GLOW).mul(flakeShare.greaterThan(0).select(1, 0)).add(1));
      return light;
    }
    If(rough.lessThan(0.62), () => {
      lobe();
      light.mulAssign(max(light.r, max(light.g, light.b)).mul(2).clamp(0, 1).mul(METAL_GLOW).add(1));
    }).Else(() => {
      light.assign(probeLight(P, D, float(30), probeLevel(rough, false)));
    });
    return light;
  }

  /**
   * Bare steel as it comes from the mill: brushed along the sheet, which lies level in every flank and across the nose. Every scratch is a
   * thin rod: along the grain it mirrors nearly as a mirror does, across it over half the room, so what stands beside the car is drawn
   * out into upright bands of light and dark (photographs: a lit shop front is a glowing column in a door, the street a row of soft
   * stripes). Eight normals fanned across the grain; the pixel's grain fills in between them.
   */
  private brushed(P: N, V: N, M: N, far: N): N {
    const view = (v: N): N => (cameraViewMatrix as N).mul(vec4(v, 0)).xyz;
    const long: N = view(lengthAxis).toVar(), up: N = view(groundPlane.xyz).toVar(), n: N = M.toVar(), eye: N = V.toVar(), at: N = P.toVar(), reach: N = float(far).toVar();
    // (a panel that faces along the car, the nose or the tailgate, has its grain from side to side)
    const along: N = mix(long, up.cross(long), smoothstep(0.55, 0.75, dot(long, n).abs())).toVar();
    const across: N = normalize(along.cross(n)).toVar();
    const sum: N = vec4(0).toVar(), step: N = grain().toVar();
    Loop({ start: 0, end: BRISTLES, name: 'bristle', type: 'int', condition: '<' } as never, ({ bristle }: Record<string, N>) => {
      const x: N = float(bristle).add(step).mul(2 / BRISTLES).sub(1).toVar();
      const H: N = normalize(n.add(across.mul(x.mul(x.abs().mul(0.75).add(0.25)).mul(fan)))).toVar();
      const L: N = H.mul(max(dot(eye, H), 0.02).mul(2)).sub(eye).toVar();
      const w: N = max(dot(n, L), 0).mul(exp(x.mul(x).mul(-1.6))).toVar();
      sum.addAssign(vec4(probeLight(at, (cameraWorldMatrix as N).mul(vec4(L, 0)).xyz.normalize(), reach, probeLevel(float(0.2), false)), 1).mul(w));
    });
    return sum.rgb.div(max(sum.a, 1e-3));
  }

  /**
   * The street lamps near the camera in a clear coat, as highlights stretched along the vehicle's length.
   *
   * A car's body is curved across far more than along (sides, roof, bonnet are nearly extruded shapes), so a small
   * lamp shows in it as a streak along the length, not as a dot: night footage has them sliding over bonnet, roof and
   * glass. The model's normals carry the curvature across; the curvature along is not in them, so it is put into the
   * lobe instead: an anisotropic GGX, `lampStreak.along` wide along the length and as narrow across as the coat and
   * the lamp's size allow (the lamp's face widens it as a sphere light does, by its radius over twice its distance),
   * and a second, wider lobe for the glow round the lamp. A lamp's light reaches the panel by the inverse square; the
   * coat's Fresnel and weight are put on by three.js, as on any reflection of the surroundings (a paint without a
   * clear coat, `FINISH` in CarModel.ts, shows none).
   *
   * Each lamp's streak stops growing at its own ceiling, `cap` within `reach` and falling with the square of the
   * distance beyond. (The ceiling was one for the sum of all lamps: a lamp 100 m ahead, seen in a bonnet at a flat
   * angle, came up against it as a near one did and stood as a sharp line down the bonnet, 12-16.)
   */
  private lampStreaks(rough: N): N {
    const { glow, wide, cap, reach } = this.s.streak;
    // (`POINTS` is wide enough for a pixel of a car eight metres off. On a bonnet before the driver's own eye the same angle was forty pixels: the lamps
    // ahead lay on it as four burnt bars, where a photograph has small drawn-out lights, 12-26)
    const near: N = this.s.share ? positionView.length().div(8).clamp(0.12, 1).toVar() : float(1);
    const along: N = this.s.streak.along.mul(near), across: N = this.s.streak.across.mul(near), gain: N = this.s.streak.gain.mul(near);
    const N: N = clearcoatNormalView;
    const V: N = positionViewDirection;
    const NdotV: N = max(dot(N, V), 0.05).toVar();
    const F: N = (cameraViewMatrix as N).mul(vec4(lengthAxis, 0)).xyz;
    const lobe = coatLobe(F, normalView, N, along, wide, glow);
    const coat: N = rough.mul(rough);
    const col: N = vec3(0).toVar();
    // (the brightest single lamp's streak, per channel)
    const top: N = vec3(0).toVar();
    for (let k = 0; k < NEAR; k++) {
      const lamp: N = this.s.at.element(k);
      const to: N = (cameraViewMatrix as N).mul(vec4(lamp.xyz, 1)).xyz.sub(positionView).toVar();
      const d2: N = dot(to, to).toVar();
      const d: N = d2.sqrt();
      const L: N = to.div(d);
      const H: N = normalize(L.add(V)).toVar();
      // across: the coat, the lamp's face as seen from here; along: the body's own lack of curvature
      const ab: N = max(coat, across).add(float(LAMP_FACE).div(d.mul(2))).toVar();
      const D = lobe(H, ab);
      // (a lamp below the panel's horizon gives nothing)
      const facing: N = smoothstep(0, 0.08, dot(N, L));
      const light: N = this.s.lampLight.mul(this.s.tint.element(k).rgb).mul(lamp.w.div(d2));
      const x: N = light.mul(min(D.mul(facing).div(NdotV.mul(4)), 1e4)).mul(gain);
      // (up to this lamp's ceiling softly: c · (1 − e^(−x / c)))
      const c: N = cap.mul(min(reach.mul(reach).div(d2), 1)).max(1e-6);
      const y: N = exp(x.div(c).negate()).oneMinus().mul(c).toVar();
      col.addAssign(y);
      top.assign(max(top, y));
    }
    // Where streaks cross, the brightest stays as it is and the others fill what is left up to `cap`, softly
    // (head · (1 − e^(−rest / head))): the sum never passes `cap`, one lamp's streak is never changed, and two
    // near ones that meet show no flat top (a hard `min(sum, cap)` per channel did, and turned an orange and a
    // white streak's hue where they met, 12-16)
    const head: N = cap.sub(top).max(1e-6);
    return top.add(exp(col.sub(top).div(head).negate()).oneMinus().mul(head));
  }

  /** what is seen from the pixel in the direction `D` (world), blurred as a surface of roughness `rough` does */
  private mirrored(D: N, rough: N): N {
    const P: N = positionWorld;
    // the half width of a mirror image's blur, as an angle (GGX: the lobe of the mirror direction is twice the normals')
    const blur: N = rough.mul(rough).mul(2).toVar();

    // ---- the sky, as the dome draws it (without its disc, stars and the clouds' pattern)
    const col: N = vec3(skyRadiance(D, 'mirror')).toVar();

    // ---- the road under the car, and the land beyond it
    const n: N = groundPlane.xyz;
    const height: N = max(dot(n, P).add(groundPlane.w), 0.05);
    const dip: N = dot(n, D).negate().toVar();
    const reach: N = height.div(max(dip, 0.01)).toVar();
    const hit: N = P.add(D.mul(reach)).toVar();
    const light: N = vec3(sky.ground).toVar();
    for (let k = 0; k < NEAR; k++) {
      const lamp: N = this.s.at.element(k), tint: N = this.s.tint.element(k).rgb.mul(lamp.w).toVar();
      const up: N = lamp.xyz.sub(hit).toVar();
      const to: N = up.sub(vec3(0, LAMP_LIGHT_DROP, 0)).toVar();
      const far: N = to.length().toVar();
      const fade: N = getDistanceAttenuation({ lightDistance: far, cutoffDistance: float(LAMP_REACH), decayExponent: float(LAMP_DECAY) } as never);
      light.addAssign(lampPool(up, vec3(0, 1, 0), tint).mul(this.s.beam));
      light.addAssign(this.s.lampLight.mul(tint).mul(fade.mul(max(to.y, 0)).div(far)));
    }
    const road: N = light.mul(mix(float(ROAD_DRY), float(ROAD_WET), wetness));
    const ground: N = mix(road, sky.land, smoothstep(40, 160, reach));
    const edge: N = blur.add(0.012);
    col.assign(mix(col, ground, smoothstep(edge.negate(), edge, dip)));

    return col;
  }
}

let around: { lamps: LampField; node: SurroundingsNode } | null = null;

/** the one node all the materials share */
function surroundings(): SurroundingsNode | null {
  if (!field) return null;
  if (around?.lamps !== field) around = { lamps: field, node: new SurroundingsNode(new Shared(field)) };
  return around.node;
}

/**
 * how much of the surroundings' mean a drop sends back, against the coat's mirror image: its flanks stand at every angle, but most of what
 * they show is the dark ground and the car itself (at 2 the drops lay on a car like snow)
 */
const DROP = 0.5;
/** normals fanned across a steel sheet's grain, and how far (the tangent of the farthest; live as `game.steel`) */
const BRISTLES = 8;
export const steel = {
  fan: 0.4,
  /**
   * How far a clear coat's fine waves throw its mirror image about (radians, to either side). No car's paint is a mirror: it comes from the
   * line with orange peel, dimples of some millimetres that lean by a quarter of a degree, and is polished and washed after that. Of a
   * sign over the street a bonnet shows the place and the colours in photographs, never the lettering. (A pane is flat.)
   */
  peel: 0.008,
};
const fan: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => steel.fan);
const peel: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => steel.peel);
/** one over the most light a coat's image sends back (1: as bright as white) */
const RIM = 0.4, RIM_NIGHT = 3.5;
/** one over the most of a softbox a pane sends back */
const PANE = 5;
/** how much more a metallic paint's flakes send back of what is bright in the pictures of the surroundings */
const FLAKE_GLOW = 0.5;
/** … and by rims, discs, pipes and glossy trim: a ray-traced R34 in the same street has rims twice as bright as the plain pictures made them */
const METAL_GLOW = 0.8;

/** Gives a physical node material the car's mirror images instead of the game's environment map. */
function mirroring<T extends MeshPhysicalNodeMaterial>(mat: T, pane = false): T {
  const node = surroundings();
  if (node) {
    mat.envNode = node as never;
    rainOnCoat(mat, probing() ? (pane ? 'pane' : 'fine') : 'plain');
    mat.userData.mirrors = probing();
    // (the lights: no point highlight in this material's coat, `coatGlint.ts`; the lamps are in its mirror image)
    mat.userData.lampImage = true;
  }
  return mat;
}

/**
 * Paint under a clear coat. Light that has come through the coat falls on the colour no flatter than at 42 degrees (it is
 * bent on its way in), so the colour never turns into a mirror at a flat angle: that is the coat's own doing. three.js
 * reckons as if there were no coat: a sixth of all the light round the car, white and blurred, over every panel seen
 * from the side. It took the depth out of the colours and hid the sharp image in the coat under a haze.
 */
class PaintMaterial extends MeshPhysicalNodeMaterial {
  static override get type() {
    return 'CarPaintMaterial';
  }

  override setupVariants(builder: NodeBuilder) {
    super.setupVariants(builder);
    (specularF90 as N).mulAssign((clearcoat as N).mul(0.97).oneMinus());
  }
}

/** Paint under a clear coat (the body colour, the two-tone's second colour). */
export function paintMaterial(params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
  const mat = mirroring(new PaintMaterial(params as never));
  // (flakes a pixel wide hold still only where the frames are gathered over time)
  const fine = probing() ? paintNodes() : null;
  if (fine) {
    mat.normalNode = fine.normal;
    mat.roughnessNode = fine.roughness;
    filmed ??= roadFilm((positionWorld as N).dot(groundPlane.xyz).add(groundPlane.w), mat.clearcoatRoughnessNode);
    mat.colorNode = filmed.colour;
    mat.clearcoatRoughnessNode = filmed.rough;
  }
  return mat as unknown as THREE.MeshPhysicalMaterial;
}
let filmed: ReturnType<typeof roadFilm> | null = null;

/**
 * A car's black parts and its cabin, one mesh. The model carries how much of the open air each corner sees (its colours), which dims the
 * matt light only: the sheen three.js adds is the whole sky's, at a flat angle a third of it, and through every rear window by day the top
 * of the console and the boxes over the wheels lay there like sheets of paper. What sees little of the open air mirrors little of it.
 */
class TrimMaterial extends MeshStandardNodeMaterial {
  static override get type() {
    return 'CarTrimMaterial';
  }

  override setupVariants() {
    (super.setupVariants as () => void)();
    if (!this.vertexColors) return;
    const open: N = smoothstep(0.3, 0.85, (vertexColor() as N).g).toVar();
    for (const part of [specularColor, specularColorBlended, specularF90] as N[]) part.mulAssign(open);
  }
}

/** `src` with that sheen (its textures, colours and nodes stay its own) */
export function trimMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = new TrimMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(mat, src);
  return mat as unknown as THREE.MeshStandardMaterial;
}

/** a new material for `src`'s place, of its own class: black trim keeps its sheen's shade when it is given lamps (`rearOptics.ts`) */
export const blankLike = (src: THREE.Material): MeshStandardNodeMaterial => (src instanceof TrimMaterial ? new TrimMaterial() : new MeshStandardNodeMaterial());

/**
 * A pane of glass: it mirrors like the coat, and lets the cabin behind it through, dimmed by its tint (`opacity`),
 * less and less towards a flat angle. Drawn blended with its depth written, as the glass always was; but the
 * mirror image is added whole, not thinned by the pane's opacity as a plain see-through material's is (which left
 * an eighth of a lamp's image in the glass).
 */
class GlassMaterial extends MeshPhysicalNodeMaterial {
  static override get type() {
    return 'CarGlassMaterial';
  }

  // (three.js would multiply the lit colour by the opacity here; ours is already what the pane itself sends out)
  override setupPremultipliedAlpha(_builder: NodeBuilder, outputNode: N): N {
    return outputNode;
  }
}

let throughPane: N = null;

/**
 * A sightline across the cabin leaves through a second pane. The physical
 * material draws only the outside faces. Draw the inside first, multiplying
 * the light arriving from outdoors. Opaque seats and pillars already wrote
 * depth and reject this draw. No separate geometry, lights or capture pass.
 * A single DoubleSide draw would change the tint with triangle order.
 */
export function insideGlass(m: THREE.Mesh, outside: THREE.Material) {
  if (!field || m.material !== outside) return;
  const mat = new MeshBasicNodeMaterial();
  mat.name = 'inside-glass';
  mat.transparent = true;
  mat.depthWrite = false;
  mat.fog = false;
  mat.side = THREE.BackSide;
  mat.blending = THREE.MultiplyBlending;
  mat.premultipliedAlpha = true;
  mat.opacity = outside.opacity;
  // A stable attenuation of the visible surface. Keep its motion vector and history.
  mat.userData.reactive = 0;
  if (!throughPane) {
    // Refracted angle inside ordinary glass (n ≈ 1.5) sets the path length.
    const mu: N = dot(normalView, positionViewDirection).abs().min(1);
    const path: N = mu.mul(mu).sub(1).div(2.25).add(1).inverseSqrt();
    const tint = vec3(0.88, 1, 0.97).mul(float(1).sub(materialOpacity));
    const pass = float(1).sub(pow(mu.oneMinus(), 5)).mul(0.96);
    throughPane = vec4(pow(tint, vec3(path)).mul(pass), 1);
  }
  // NodeMaterial.fragmentNode bypasses the pass's velocity and reactive outputs.
  // outputNode replaces only the colour and keeps the MRT contract on WebGPU.
  mat.outputNode = throughPane;
  const inside = new THREE.Mesh(m.geometry, mat);
  inside.name = mat.name;
  inside.renderOrder = m.renderOrder - 1;
  m.add(inside);
}

let pane: N = null;
/**
 * What the pane mirrors does not come through it: Fresnel's share, from a twenty-fifth head-on to all of it. One node
 * for every pane (it reads the material's own opacity): a node is part of the shader's key by its id, and a node
 * per material had every car's glass built anew as it came into the scene.
 */
function paneOpacity(): N {
  if (!pane) {
    const facing: N = (normalView as N).dot(positionViewDirection).clamp();
    pane = mix(materialOpacity, float(1), pow(facing.oneMinus(), 5).mul(0.96).add(0.04));
  }
  return pane;
}

export function glassMaterial(params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
  const mat = new GlassMaterial(params as never);
  mat.transparent = true;
  mat.premultipliedAlpha = true;
  mat.opacityNode = paneOpacity();
  // (the whole mirror image of the surroundings, not only the lamps: `SurroundingsNode.setup`)
  mat.userData.carGlass = true;
  // Under the coat the pane still has the lamps' point highlights: where a curved side window met one, a white ball
  // with a halo over half the car. Its image stops growing where it does in a house's window.
  // With the probe the lamps are in the coat's image as thin lines (`lampStreaks`), and nothing is left for the face under it:
  // its highlight lay over the windscreen as a wide grey veil.
  mat.userData.lampGlint = probing() ? 0.02 : LAMP_GLINT;
  return mirroring(mat, true) as unknown as THREE.MeshPhysicalMaterial;
}
