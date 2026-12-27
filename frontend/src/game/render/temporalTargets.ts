import * as THREE from 'three';
import { BlendMode, type NodeBuilder } from 'three/webgpu';
import { Fn, cameraProjectionMatrix, float, fwidth, luminance, modelViewMatrix, modelWorldMatrix, mrt, normalViewGeometry, output, positionLocal, positionPrevious, positionViewDirection, property, renderGroup, select, smoothstep, step, uniform, varying, vec2, vec3, vec4, velocity } from 'three/tsl';
import { PROMISED, gpuRoom } from './gpuRoom';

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
/** the size of the picture being drawn (px) */
export const pictureSize: N = (uniform(new THREE.Vector2(1920, 1080)) as N).setGroup(renderGroup);
/**
 * What a surface that shows a mirror image leaves for its motion vector (`mirrorMotion.ts`): how much further back than the surface
 * its image was a frame ago (clip space), and the image's light. Nothing is written where nothing mirrors.
 */
export const mirrored: N = property('vec3', 'mirrored');
/** from this share of a pixel's light on it is the image that is followed, not the surface */
export const FOLLOW = { share: (uniform(0.45) as N).setGroup(renderGroup) };
/** how much further back (clip space) than the pixel's surface (`seen`, in the view) a place at rest `times` as far along the view ray was a frame ago */
export const imageAway = (seen: N, times: N): N => {
  const projection: N = velocity.projectionMatrix === null ? cameraProjectionMatrix : lens((velocity as N).projectionMatrix);
  const at = (k: N): N => {
    const clip: N = projection.mul(cameraWay.mul(vec4(seen.mul(k), 1))).toVar();
    return clip.xy.div(clip.w.max(1e-3));
  };
  return at(times).sub(at(float(1)));
};
const update = (velocity as N).update as (this: N, frame: { camera: THREE.Camera; renderId: number }) => void;
let picture = -1;
(velocity as N).update = function (this: N, frame: { camera: THREE.Camera; renderId: number; renderer?: THREE.WebGLRenderer }) {
  update.call(this, frame);
  if (frame.renderId === picture) return;
  picture = frame.renderId;
  const target = frame.renderer?.getRenderTarget();
  if (target) pictureSize.value.set(target.width, target.height);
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

/** in the third channel over this: no normal there (an octahedron's coordinates stay within −1 … 1) */
export const TUCKED = 2;
/** added to the third channel where the vector is that of a mirror image or of a room behind a pane, not the surface's (`imaged`) */
const IMAGE = 8;
/** whether what the velocity target holds is an image's motion; whether the surface that shows it stands still in the world; whether it is a wet ground; the texel without those marks */
export const imaged = (m: N): N => m.z.greaterThan(IMAGE - 2);
export const imagedAtRest = (m: N): N => m.z.greaterThan(IMAGE * 2 - 2);
export const imagedOnGround = (m: N): N => m.z.greaterThan(IMAGE * 3 - 2);
export const plainMark = (m: N): N => vec4(m.xy, m.z.sub(select(imagedOnGround(m), IMAGE * 3, select(imagedAtRest(m), IMAGE * 2, select(imaged(m), IMAGE, 0)))), m.w);

/**
 * The motion vector a material leaves in the velocity target, with the weight it is blended in by: a surface that
 * writes depth leaves its own; smoke, lamps, rain and beams (see-through, no depth) leave the surface behind them
 * as it is, since the upscaler follows the depth buffer's surface.
 * Behind the vector, in the two channels it leaves free, the way the surface faces in the view (its vertices' normal, unfolded
 * from an octahedron), for the passes that light a surface by what stands round it (`nearLight.ts`). A pane that writes depth is
 * blended by the last channel and leaves none; neither do lines and points, nor a machine that has no room for one value more
 * from the vertices.
 */
const surfaceVelocity = Fn((builder: NodeBuilder) => {
  const m = builder.material;
  let v = velocity as N, mark: N = float(0);
  // (the surface's own share of the light: by day a panel's colour, by night little. Between the two a bit of both: with a border between them
  // the pixels along it went one way or the other by their noise)
  if (m?.userData.mirrors) {
    const image: N = smoothstep(0.7, 1.3, mirrored.z.div(luminance(output.rgb).mul(FOLLOW.share).max(1e-5))).toVar();
    // (not in the last two pixels before a body turns out of sight: its outline goes with the body, or it is a dotted line while driving)
    if (m.userData.mirrors === true && builder.geometry?.hasAttribute('normal')) {
      const facing: N = (normalViewGeometry as N).dot(positionViewDirection).toVar();
      image.mulAssign(smoothstep(1, 3, facing.abs().div(fwidth(facing).max(1e-5))));
    }
    v = v.sub(mirrored.xy.mul(image));
    mark = step(0.5, image).mul(m.userData.mirrors === 'ground' ? IMAGE * 3 : m.userData.mirrors === 'at rest' ? IMAGE * 2 : IMAGE);
  }
  if (m && m.transparent) return m.depthWrite ? vec4(v, mark.add(TUCKED * 2), 1) as N : (vec4(0) as N);
  if (gpuRoom.varyings <= PROMISED.varyings || !builder.geometry?.hasAttribute('normal')) return vec4(v, mark.add(TUCKED * 2), 1) as N;
  const n: N = vec3(normalViewGeometry as N).toVar(), e: N = n.xy.div(n.x.abs().add(n.y.abs()).add(n.z.abs()).max(1e-5)).toVar();
  const folded: N = e.yx.abs().oneMinus().mul(vec2(select(e.x.greaterThanEqual(0), 1, -1), select(e.y.greaterThanEqual(0), 1, -1)));
  return vec4(v, (select(n.z.greaterThanEqual(0), e, folded) as N).add(vec2(mark, 0)));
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
  const reactive = scenePass.getTexture('reactive');
  reactive.format = THREE.RedFormat;
  reactive.type = THREE.UnsignedByteType;
}
