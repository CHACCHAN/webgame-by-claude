import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, cameraPosition, length, mix, output, positionWorld, smoothstep, varying, vec4 } from 'three/tsl';
import { airLight, throughAir } from './atmosphere';
import { skyRadiance } from './sky';

/**
 * Looking across the valley, a distant ridge has the same haze in front
 * of it as the horizon behind. The sea and the dome already agree on
 * that light, including the towns' glow. Integrate it on the coarse far
 * grid only. One interpolant carries both scattered and surviving light.
 */
const haze = varying(Fn(() => {
  const ray = positionWorld.sub(cameraPosition).toVar();
  const distance = length(ray).max(0.01).toVar();
  const dir = ray.div(distance).toVar();
  const t = throughAir(distance, cameraPosition.y.add(ray.y.mul(0.5))).toVar();
  const light = mix(airLight(dir), skyRadiance(dir, 'sea'), smoothstep(1350, 6150, distance));
  return vec4(light.mul(t.oneMinus()), t);
})());

export function distantAir(mat: MeshStandardNodeMaterial) {
  mat.fog = false;
  mat.outputNode = vec4(output.rgb.mul(haze.w).add(haze.rgb), output.a);
}
