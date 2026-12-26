import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, cameraPosition, length, mix, output, positionWorld, smoothstep, varying, vec2, vec4 } from 'three/tsl';
import { airLight, throughAir } from './atmosphere';
import { SKY, skyRadiance } from './sky';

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
  // (Through rain nothing is left of the land at 1 km: what one sees there is the lit air alone, a town's glow in it. With the clear
  // air's reach the land under the glow stayed a dark blue sheet with a ruler's edge against an orange sky.)
  const reach = mix(vec2(1350, 6150), vec2(150, 1700), SKY.overcast).toVar();
  const light = mix(airLight(dir), skyRadiance(dir, 'sea'), smoothstep(reach.x, reach.y, distance));
  return vec4(light.mul(t.oneMinus()), t);
})());
const own = hazeOf(1);

/** `further`: the end of the grid stands for land further away than it is: the air of so many times the way lies before it */
export function distantAir(mat: MeshStandardNodeMaterial, further = 1) {
  const haze = further === 1 ? own : hazeOf(further);
  mat.fog = false;
  mat.outputNode = vec4(output.rgb.mul(haze.w).add(haze.rgb), output.a);
}
