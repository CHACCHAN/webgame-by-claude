import * as THREE from 'three';
import { BlendMode, type Node, type NodeBuilder } from 'three/webgpu';
import { Fn, luminance, mrt, output, vec4, velocity } from 'three/tsl';

/**
 * The motion vector a material leaves in the velocity target, with the weight it is blended in by: a surface that
 * writes depth leaves its own; smoke, lamps, rain and beams (see-through, no depth) leave the surface behind them
 * as it is, since the upscaler follows the depth buffer's surface.
 */
const surfaceVelocity = Fn((builder: NodeBuilder) => {
  const m = builder.material;
  return m && m.transparent && !m.depthWrite ? vec4(0) : vec4(velocity as unknown as Node<'vec2'>, 0, 1);
});

/** the velocity target's blending: by the weight `surfaceVelocity` gives (the picture's own blending is the material's) */
const VELOCITY_BLEND = new BlendMode(THREE.NormalBlending);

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
  const share = m.blending === THREE.AdditiveBlending ? luminance(output.rgb).mul(output.a).mul(ADDITIVE_REACTIVE) : output.a;
  return vec4(1, 1, 1, share.mul(scale).saturate());
});
/** an additive fragment's light (linear) × this = its share of the pixel */
const ADDITIVE_REACTIVE = 6;

/** Temporal reconstruction uses these three attachments together. All materials drawing to this
 * pass must preserve the MRT outputs, including overlays and multiply-blended transparent layers. */
export function temporalTargets() {
  const targets = mrt({ output, velocity: surfaceVelocity(), reactive: surfaceReactive() });
  targets.setBlendMode('velocity', VELOCITY_BLEND);
  targets.setBlendMode('reactive', VELOCITY_BLEND);
  return targets;
}
