import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, cameraPosition, length, mix, output, positionWorld, smoothstep, varying, vec4 } from 'three/tsl';
import { airAt, throughAir } from './atmosphere';
import { skyRadiance } from './sky';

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
  const light = mix(airAt(dir, distance), skyRadiance(dir, 'sea'), smoothstep(1350, 6150, distance));
  return vec4(light.mul(t.oneMinus()), t);
})());
const own = hazeOf(1);

/** `further`: the end of the grid stands for land further away than it is: the air of so many times the way lies before it */
export function distantAir(mat: MeshStandardNodeMaterial, further = 1) {
  const haze = further === 1 ? own : hazeOf(further);
  mat.fog = false;
  mat.outputNode = vec4(output.rgb.mul(haze.w).add(haze.rgb), output.a);
}
