import * as THREE from 'three';
import { NodeMaterial, QuadMesh, type Renderer } from 'three/webgpu';
import { Fn, cos, float, screenCoordinate, sin, sqrt, vec3 as vec3Of, vec4 as vec4Of } from 'three/tsl';
import { skyRadiance } from './sky';
import { skyOnThings } from './skyPhoto';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const vec3 = vec3Of as (...v: N[]) => N, vec4 = vec4Of as (...v: N[]) => N;

let quad: QuadMesh | null = null, target: THREE.RenderTarget | null = null;

/**
 * The sky as it is shown now, in numbers: `wide` ways round (from +x by +z) × `high` even steps of the height, from the
 * horizon up, rgb, as much of it as lights things (`skyOnThings`). For the town's light (`city/transport.ts`): what a lane sees of the sky between its roofs is what the
 * dome draws there.
 */
export async function skyTable(renderer: Renderer, wide: number, high: number): Promise<Float32Array> {
  if (!quad) {
    const mat = new NodeMaterial(), at: N = screenCoordinate, round: N = at.x.div(wide).mul(2 * Math.PI), up: N = at.y.div(high), flat: N = sqrt(float(1).sub(up.mul(up)) as N);
    mat.name = 'town-sky';
    mat.fragmentNode = (Fn(() => vec4(skyRadiance(vec3(cos(round).mul(flat), up, sin(round).mul(flat)).toVar(), 'mirror') as N, 1)) as unknown as () => N)() as never;
    quad = new QuadMesh(mat);
    target = new THREE.RenderTarget(wide, high, { type: THREE.HalfFloatType, depthBuffer: false });
  }
  // (as `Environment.buildEnvMap`: the scene pass' outputs may be set while shaders are compiled)
  const outputs = renderer.getMRT(), before = renderer.getRenderTarget();
  renderer.setMRT(null), renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(before), renderer.setMRT(outputs);
  const half = (await renderer.readRenderTargetPixelsAsync(target!, 0, 0, wide, high)) as unknown as Uint16Array, out = new Float32Array(wide * high * 3), row = half.length / high, share = skyOnThings.toArray();
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) for (let c = 0; c < 3; c++) out[3 * (j * wide + i) + c] = share[c] * Math.max(0, THREE.DataUtils.fromHalfFloat(half[j * row + 4 * i + c]));
  return out;
}
