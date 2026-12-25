import * as THREE from 'three';
import { BlendMode, type Node, type NodeBuilder } from 'three/webgpu';
import { Fn, cameraProjectionMatrix, luminance, modelViewMatrix, modelWorldMatrix, mrt, output, positionLocal, positionPrevious, renderGroup, uniform, varying, vec3, vec4, velocity } from 'three/tsl';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * three.js' motion vector worked out per vertex as far as it goes: its own multiplies three pairs of matrices in
 * every fragment. (And by a matrix of the shader's own that is made where it is first asked for: a material that
 * asked for it inside a branch had it zero outside, `rainBeads.ts`.) The node keeps its matrices and their updates.
 * The projection is one value for the whole picture (`renderGroup`): three.js puts it into every object's own block,
 * and each of them was sent anew whenever the lens moved, that is at every change of speed.
 */
const lenses = new WeakMap<THREE.Matrix4, N>();
const lens = (m: THREE.Matrix4): N => {
  let node = lenses.get(m);
  if (!node) lenses.set(m, (node = (uniform(m) as N).setGroup(renderGroup)));
  return node;
};
/**
 * What stands still is told by the camera alone: a point of this frame's view, brought into the last one's by the camera's
 * way between the two (`cameraWay`, worked out on the page: small numbers). three.js goes through the world both times, and
 * 32 bits hold a place two kilometres from the land's middle to a tenth of a millimetre: a parked car seen from a metre off
 * went a tenth of a pixel, another way in every row, for as long as it stood there, and the sun's glint on it was combed
 * into stripes. What an object did by itself is added: the difference of its two matrices, nothing at all for one at rest.
 */
const cameraWay: N = (uniform(new THREE.Matrix4()) as N).setGroup(renderGroup);
const update = (velocity as N).update as (this: N, frame: { camera: THREE.Camera; renderId: number }) => void;
let picture = -1;
(velocity as N).update = function (this: N, frame: { camera: THREE.Camera; renderId: number }) {
  update.call(this, frame);
  if (frame.renderId === picture) return;
  picture = frame.renderId;
  cameraWay.value.multiplyMatrices(this.previousCameraViewMatrix.value, frame.camera.matrixWorld);
};
(velocity as N).setup = function (this: N) {
  const projection: N = this.projectionMatrix === null ? cameraProjectionMatrix : lens(this.projectionMatrix);
  const at: N = vec4(positionLocal, 1), seen: N = (modelViewMatrix as N).mul(at), was: N = this.previousModelWorldMatrix;
  const went: N = was.sub(modelWorldMatrix).mul(at).add(was.mul(vec4((positionPrevious as N).sub(positionLocal), 0)));
  const now: N = varying(projection.mul(seen).xyw);
  const before: N = varying(this.previousProjectionMatrix.mul(cameraWay.mul(seen).add(this.previousCameraViewMatrix.mul(vec4(went.xyz, 0)))).xyw);
  return now.xy.div(now.z).sub(before.xy.div(before.z));
};

/**
 * The motion vector a material leaves in the velocity target, with the weight it is blended in by: a surface that
 * writes depth leaves its own; smoke, lamps, rain and beams (see-through, no depth) leave the surface behind them
 * as it is, since the upscaler follows the depth buffer's surface.
 */
const surfaceVelocity = Fn((builder: NodeBuilder) => {
  const m = builder.material;
  return m && m.transparent && !m.depthWrite ? vec4(0) : vec4(velocity as unknown as Node<'vec2'>, 0, 1);
});

/**
 * Both targets are blended as the material's picture is: an opaque surface is written, not blended, a see-through one weighs by the alpha it
 * leaves here (0 for the motion vector of whatever writes no depth: each of three.js' blendings then keeps what is
 * there).
 */
const AS_THE_MATERIAL = new BlendMode(THREE.MaterialBlending);

/**
 * How much of a pixel is something the motion vectors do not describe: rain, smoke, sparks, lamps and beams are
 * drawn over the surface whose motion the pixel carries, and the upscaler, following that surface, would average
 * them away (a rain streak is somewhere else every frame) or drag them along it. Each such fragment leaves its
 * share here (its opacity; for an additive one its light, a streak in the night being all of the pixel long before
 * it is white), and the upscaler takes that much more of the current frame there. `userData.reactive` on a material
 * scales it (0 for wide soft layers like the cloud sea, which gain nothing and would lose the anti-aliasing of
 * every silhouette in front of them).
 */
const surfaceReactive = Fn((builder: NodeBuilder) => {
  const m = builder.material;
  if (!m || !m.transparent || m.depthWrite) return vec4(0);
  const scale = typeof m.userData.reactive === 'number' ? m.userData.reactive : 1;
  if (scale <= 0) return vec4(0);
  const share = (m.blending === THREE.AdditiveBlending ? luminance(output.rgb).mul(output.a).mul(ADDITIVE_REACTIVE) : output.a).mul(scale).saturate();
  // (premultiplied blending adds the colour whole)
  return m.premultipliedAlpha ? vec4(vec3(share), share) : vec4(1, 1, 1, share);
});
/** an additive fragment's light (linear) × this = its share of the pixel */
const ADDITIVE_REACTIVE = 6;

/** Temporal reconstruction uses these three attachments together. All materials drawing to this
 * pass must preserve the MRT outputs, including overlays and multiply-blended transparent layers. */
export function temporalTargets() {
  const outputs: Record<string, N> = { output, velocity: surfaceVelocity(), reactive: surfaceReactive() };
  const targets = mrt(outputs);
  // (three.js gives an output as many channels as its texture has; the blending needs the alpha all the same)
  (targets as N).setup = function (this: N, builder: N) {
    const textures = builder.renderer.getRenderTarget().textures as THREE.Texture[];
    this.members = textures.map((t, i) => (outputs[t.name] ?? (i ? vec4(0) : output)).convert('vec4'));
  };
  targets.setBlendMode('velocity', AS_THE_MATERIAL);
  targets.setBlendMode('reactive', AS_THE_MATERIAL);
  return targets;
}

/** … in textures of the size they need (three.js gives each output one like the picture's, four half floats) */
export function temporalFormats(scenePass: { getTexture(name: string): THREE.Texture }) {
  scenePass.getTexture('velocity').format = THREE.RGFormat;
  const reactive = scenePass.getTexture('reactive');
  reactive.format = THREE.RedFormat;
  reactive.type = THREE.UnsignedByteType;
}
