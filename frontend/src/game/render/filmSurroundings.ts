import type * as THREE from 'three';
import { TempNode, type NodeBuilder } from 'three/webgpu';
import { Fn, If, clearcoat, clearcoatNormalView, clearcoatRoughness, context, dot, float, max, min, mix, pmremTexture, positionView, positionViewDirection, positionWorld, renderGroup, select, uniform, vec3 } from 'three/tsl';
import { grain } from './grain';
import { flatShift, noImage } from './mirrorMotion';
import { inFace, probeLevel, probeLight, probeLobe, probeOn, probeTrace, reachAgain } from './reflectionProbe';
import { pastShown } from './vehicleShade';
import { wetness } from './weather';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the water on a wet ground mirrors with a reflection probe (quality ultra on WebGPU: `waterProbing`; `wetRoad.ts`
 * `waterFilm` puts it into the ground's `envNode`): the walls, trees, houses, signs and lit windows of the cube taken
 * round the shown car instead of a sky over level ground. The car is on that ground and the viewer near it, so what the
 * water ahead shows at a flat angle is what the cube shows a little higher up in the same direction; the ray is followed
 * to the thing itself (`probeTrace`). The lobe is drawn out towards the viewer by the film's roughness as on a real road.
 *
 * What the cube does not hold: the shown car (its body keeps the cube's light off the water here, `pastShown`, and
 * `roadReflection.ts` lays its image there from the picture itself, as that of thin things the cube leaves out), and
 * the street lamps' heads (`wetRoad.ts` `filmImages`).
 *
 * The ground itself (its diffuse light, the asphalt's own reflection) keeps the environment map. three.js asks one
 * node in three contexts; the coat's question goes to a node of its own, as in `carSurface.ts` `SurroundingsNode`.
 */
class FilmSurroundingsNode extends TempNode {
  static get type() {
    return 'FilmSurroundingsNode';
  }

  private readonly film: FilmSurroundingsNode | null;

  constructor(ground = true) {
    super('vec3');
    this.film = ground ? new FilmSurroundingsNode(false) : null;
  }

  context(value: { getTextureLevel?: () => N }): N {
    return context(this.film && value?.getTextureLevel?.() === clearcoatRoughness ? this.film : this, value as never);
  }

  private environment(builder: NodeBuilder): N {
    const env = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment ?? null;
    if (!env) return vec3(0);
    let node = maps.get(env);
    if (!node) maps.set(env, (node = pmremTexture(env)));
    return node;
  }

  override setup(builder: NodeBuilder): N {
    const ctx = builder.context as unknown as { getUV?: (n: unknown, b: NodeBuilder) => N; getTextureLevel?: (n: unknown) => N };
    const environment = this.environment(builder);
    if (this.film || !ctx.getUV) return environment;
    const uv: N = ctx.getUV(this, builder);
    return Fn(() => {
      const light: N = vec3(0).toVar(), at: N = (positionView as N).toVar();
      noImage();
      // (nothing of it on a dry road, nor where no water stands)
      If((wetness as N).greaterThan(0).and((clearcoat as N).greaterThan(0)), () => {
        light.assign(environment);
        If(probeOn.greaterThan(0), () => {
          const D: N = uv.toVar(), P: N = (positionWorld as N).toVar(), rough: N = (clearcoatRoughness as N).mul(WIDER).toVar();
          const V: N = (positionViewDirection as N).toVar(), M: N = (clearcoatNormalView as N).toVar();
          // (in the cube's own faces the wet road is an image within an image: one blurred reading, as far off as a street is wide)
          If(inFace.greaterThan(0.5), () => {
            light.assign(mix(light, probeLight(P, D, float(ACROSS), probeLevel(rough).add(1)), probeOn));
          }).Else(() => {
            const spin: N = (grain() as N).toVar(), found: N = probeTrace(P, D, spin).toVar();
            const reach: N = select(found.z.greaterThan(0), found.x, reachAgain(P, D, found.x, max(probeLevel(rough).sub(1), found.y))).toVar();
            // (the shown car's own body stands before it: dark, and its picture is laid there by `roadReflection.ts`)
            const past: N = pastShown(P, D, min(reach, 60), rough.mul(rough).mul(0.7)).toVar();
            light.assign(mix(light, probeLobe(P, V, M, rough, reach, TAPS, found.y, spin, found.z).mul(past), probeOn));
            // (gathered along the images where they are more than the road's own light)
            const flat: N = float(1).sub(max(dot(M, V), 0)).pow(5).mul(0.96).add(0.04);
            flatShift(at, reach, light.mul(flat).mul(clearcoat));
          });
        });
      });
      return light;
    })();
  }
}

/**
 * How much rougher than for the lamps' streaks (`WET_ROAD.thin`, `.pool`) the water between two stones is for what is wide. What breaks the images up is the stones'
 * own slope, which the film follows (`WET_ROAD.glitter`), and what draws them out into columns is that and this together: at 1.25 on a
 * flatter film no window could be told from the next, and the whole road was milk glass; at 1 on a flat one a building's corner stood in it as if cut with a ruler.
 * Live: `game.filmWider.value`.
 */
export const WIDER: N = (uniform(0.75) as N).setGroup(renderGroup);
const TAPS = 8;
/** m: how far off the fronts beside a street stand */
const ACROSS = 14;
const maps = new WeakMap<THREE.Texture, N>();
let node: FilmSurroundingsNode | null = null;
/** the one node of all wet grounds (a node is part of a shader's key) */
export const filmSurroundings = (): N => (node ??= new FilmSurroundingsNode());
