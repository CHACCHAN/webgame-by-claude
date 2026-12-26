import type { MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, cameraPosition, length, mix, output, positionWorld, renderGroup, smoothstep, uniform, varying, vec4 } from 'three/tsl';
import { airLight, shadedAir, throughAir } from './atmosphere';
import type { FarShade } from './farShade';
import { shadeInAir } from './keyShadow';
import { skyRadiance } from './sky';
import type { Float, Vec3 } from './tslNoise';

/**
 * The land's baked shade (`farShade.ts`): it knows up to which height the sun does not reach at a place, and so which part of the way to a far hillside
 * lies in the mountain's own shadow. Lit all the way, the air before a shaded slope under the sun was a brown veil brighter than the wood behind it,
 * and the trees soft dabs in it. Live for a pair: `game.airShade.value = 0` = lit all the way.
 */
let shade: FarShade | null = null;
export const airShade = uniform(1).setGroup(renderGroup);
export function airShadeFrom(s: FarShade | null) {
  if (s === shade) return;
  shade = s;
  hazes.clear();
}
/** (from 180 m on: before that the road, its walls and rails have the lit air of the scene's fog before them, and it is thin) */
const airTowards = (dir: Vec3, ray: Vec3, d: Float): Vec3 => {
  if (!shade) return airLight(dir);
  const at = (k: number) => shadeInAir(shade!, cameraPosition.add(ray.mul(k)), 90) as Float;
  return shadedAir(dir, mix(1, at(0.15).add(at(0.4)).add(at(0.66)).add(at(0.9)).mul(0.25), airShade.mul(smoothstep(180, 520, d))) as unknown as Float);
};

/**
 * Looking across the valley, a distant ridge has the same haze in front
 * of it as the horizon behind. The sea and the dome already agree on
 * that light, including the towns' glow. Integrate it on the coarse far
 * grid only. One interpolant carries both scattered and surviving light.
 */
const hazeOf = (further: number) => varying(Fn(() => {
  const ray = positionWorld.sub(cameraPosition).toVar();
  const near = length(ray).max(0.01).toVar();
  const distance = further === 1 ? near : near.mul(smoothstep(4300, 6400, near).mul(further - 1).add(1)).toVar();
  const dir = ray.div(near).toVar();
  const t = throughAir(distance, cameraPosition.y.add(ray.y.mul(0.5))).toVar();
  // (a dry lake runs on from the near grid into this one: with the sky's own light already in its haze there, the seam stood
  // as a white line along the horizon)
  const light = mix(airTowards(dir, ray, near), skyRadiance(dir, 'sea'), further === 1 ? smoothstep(1350, 6150, distance) : smoothstep(3900, 6400, near));
  return vec4(light.mul(t.oneMinus()), t);
})());
/** one node for all materials of a kind: a shader's key is made of its nodes */
const hazes = new Map<number, ReturnType<typeof hazeOf>>();

/** `further`: the end of the grid stands for land further away than it is: the air of so many times the way lies before it */
export function distantAir(mat: MeshStandardNodeMaterial, further = 1) {
  if (!hazes.has(further)) hazes.set(further, hazeOf(further));
  behindAir(mat, hazes.get(further)!);
}

/** the near land and the far trees on it: the scene's own fog, but with the mountain's shadow in it (nothing to do where no shade is baked) */
export function shadedBefore(mat: MeshBasicNodeMaterial | MeshLambertNodeMaterial | MeshStandardNodeMaterial, place: Vec3 = positionWorld as unknown as Vec3) {
  if (!shade) return;
  behindAir(mat, varying(Fn(() => {
    const ray = place.sub(cameraPosition).toVar();
    const d = length(ray).max(0.01).toVar();
    const dir = ray.div(d).toVar();
    const t = throughAir(d, cameraPosition.y.add(ray.y.mul(0.5))).toVar();
    return vec4(airTowards(dir, ray, d).mul(t.oneMinus()), t);
  })()));
}

function behindAir(mat: MeshBasicNodeMaterial | MeshLambertNodeMaterial | MeshStandardNodeMaterial, haze: ReturnType<typeof hazeOf>) {
  mat.fog = false;
  mat.outputNode = vec4(output.rgb.mul(haze.w).add(haze.rgb), output.a);
}
