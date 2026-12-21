import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, cameraProjectionMatrix, dot, float, materialEmissive, min, mix, modelViewMatrix,
  normalGeometry, normalLocal, output, positionGeometry, positionLocal, positionPrevious, screenSize, step, varying, vec3, vec4,
} from 'three/tsl';
import { SKY } from './sky';
import { BEAM_LAYER, PICTURE_LAYER, SHADOW_LAYER } from './viewLayers';
import type { PropModel } from './props';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';

/**
 * Rigid props with yaw and translation only. One instance list for the scene and one per shadow
 * camera. The renderer can project all of them before drawing the scene, so they must not reuse
 * a mutable instance buffer. Only the small list differs. The parts, maps and shaders are shared.
 */
export interface FixedPlacement {
  matrix: THREE.Matrix4;
  light: THREE.Color;
}

const STRIDE = 8;

function pack(source: THREE.BufferGeometry, placements: readonly FixedPlacement[]) {
  // Own this course's geometry so evicting it never disposes the buffers of the same prop
  // still in use in another loaded course. The three passes have the same lifetime.
  const base = source.clone();
  if (!base.boundingSphere) base.computeBoundingSphere();
  const data = new Float32Array(placements.length * STRIDE);
  const bounds = placements.map(({ matrix, light }, i) => {
    const e = matrix.elements, j = i * STRIDE;
    data[j] = e[12];
    data[j + 1] = e[13];
    data[j + 2] = e[14];
    data[j + 3] = e[0]; // cos
    data[j + 4] = e[8]; // sin
    light.toArray(data, j + 5);
    return base.boundingSphere!.clone().applyMatrix4(matrix);
  });
  return { base, data, bounds };
}

type Batch = ReturnType<typeof pack>;

class FixedInstances extends THREE.Mesh<THREE.InstancedBufferGeometry, MeshStandardNodeMaterial> {
  private readonly indices: Int32Array;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly test = new THREE.Sphere();

  constructor(private readonly batch: Batch, mat: MeshStandardNodeMaterial, layer: number) {
    const geo = new THREE.InstancedBufferGeometry();
    super(geo, mat);
    this.layers.set(layer);
    this.castShadow = layer !== PICTURE_LAYER;
    this.receiveShadow = !this.castShadow;
    const { base, data, bounds } = batch;
    geo.index = base.index;
    for (const [name, a] of Object.entries(base.attributes)) geo.setAttribute(name, a);
    this.indices = Int32Array.from(bounds, (_, i) => i);
    this.buffer = new THREE.InstancedInterleavedBuffer(data.slice(), STRIDE);
    geo.setAttribute('fixedAt', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    geo.setAttribute('fixedLight', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    geo.instanceCount = bounds.length;
    geo.boundingSphere = new THREE.Sphere();
    for (const sphere of bounds) geo.boundingSphere.union(sphere);
  }

  override intersectsFrustum(frustum: THREE.Frustum | THREE.FrustumArray) {
    const { bounds, data } = this.batch;
    let count = 0, changed = false;
    for (let i = 0; i < bounds.length; i++) {
      if (!frustum.intersectsSphere(this.test.copy(bounds[i]).applyMatrix4(this.matrixWorld))) continue;
      // Identical prefix after the last visible lamp disappears needs no buffer write.
      if (this.indices[count] !== i) {
        for (let j = 0; j < STRIDE; j++) this.buffer.array[count * STRIDE + j] = data[i * STRIDE + j];
        this.indices[count] = i;
        changed = true;
      }
      count++;
    }
    this.geometry.instanceCount = count;
    if (changed) this.buffer.needsUpdate = true;
    return count > 0;
  }
}

const origin = attribute('fixedAt', 'vec4') as unknown as Vec4;
const light = attribute('fixedLight', 'vec4') as unknown as Vec4;
const turn = (p: Vec3) => vec3(p.x.mul(origin.w).add(p.z.mul(light.x)), p.y, p.z.mul(origin.w).sub(p.x.mul(light.x)));

// street_light.py: at 300 m the tapered tube can miss every sample, leaving
// just the luminaire. Aim for one scene pixel (with a margin for the 16 sides).
const view = modelViewMatrix.mul(vec4(origin.xyz, 1)) as unknown as Vec4;
const depth = view.z.negate().max(0);
const invRange = dot(view.xz, view.xz).max(0.01).inverseSqrt();
const projY = (cameraProjectionMatrix as unknown as Float[][])[1][1];
const halfPixel = depth.div((screenSize as unknown as Vec2).y.max(1).mul(projY));
// A vertical cylinder projects wider off-axis. The horizontal arm needs the full
// height. Cap both in metres so even in the far distance they can fade away.
const { x, y, z } = positionGeometry;
const bend = y.sub(6.26).clamp(0, 1);
const target = halfPixel.mul(1.035).mul(mix(depth.mul(invRange), 1, bend)).min(mix(0.6, 0.5, bend));
const radius = float(0.096).sub(y.mul(0.0065)); // 95 mm at the plate to 55 mm at the bend

// Looking along the arm from behind, the widened elbow would eclipse the glass.
// Stop at 6.9 m in that view, releasing the limit as the arm turns side-on.
const arm = modelViewMatrix.mul(vec4(origin.w.negate(), 0, light.x, 0)) as unknown as Vec4;
const away = dot(view.xyz, arm.xyz).mul(invRange);
const room = float(6.9).sub(y).add(away.oneMinus().max(0).mul(8));
const extra = target.sub(radius).min(room).min(x.add(1.9).mul(1.8)).max(0).mul(step(0.4, y));

// Move the straps with the shaft and follow the smooth elbow. At the 5° end,
// extend the 50 mm sleeve towards its seat by half the growth. The taper above
// stops this short of the housing at x = −1.916. Neither housing nor bowl moves.
const radial = vec3(x, 0, z).div(radius);
const tube = mix(radial, normalGeometry, step(6.2, y));
const slope = Math.tan(5 * Math.PI / 180);
const offset = y.sub(7.505).add(x.add(1.92).mul(slope));
const sleeve = vec3(-0.5, offset.div(0.05).add(0.5 * slope), 0);
const direction = mix(sleeve, tube, x.add(1.65).mul(3).clamp(0, 1));

const at = (p: Vec3) => Fn(() => {
  normalLocal.assign(turn(normalLocal));
  const point = turn(p).add(origin.xyz);
  // This slot might have held a distant post last frame. Use the same width for both frames.
  positionPrevious.assign(point);
  return point;
})();
const picture = at(positionLocal.add(direction.mul(extra)));
const shadow = at(positionLocal); // The key and headlights still cast the unmodified tube.

// At coarse mips the bowl in street_light's shared atlas bleeds onto the post.
// Keep its tint on the glass. Pack the fraction added to the steel in the spare lane.
const tint = varying(vec4(light.yzw.mul(step(x, -2)), extra.div(radius.add(extra))));
const glow = materialEmissive.mul(tint.rgb);
// No background sample or blending pass. Fade highlights by the extra area and
// soften a dark silhouette part way towards this weather's distant haze.
const haze = mix(min(output.rgb, SKY.ground), SKY.ground, 0.55);
const steel = vec4(mix(output.rgb, haze, tint.a), output.a);

/** Both lamp colours share one material. Tint only the emissive glass, leaving the steel neutral. */
export function streetLights(model: PropModel, placements: readonly FixedPlacement[], night: THREE.MeshStandardMaterial[]) {
  const group = new THREE.Group();
  group.name = 'street-lights';
  if (!placements.length) return group;
  for (const piece of model.pieces) {
    const mat = new MeshStandardNodeMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(mat, piece.material);
    mat.positionNode = picture;
    mat.castShadowPositionNode = shadow;
    mat.outputNode = steel;
    if (mat.emissiveMap) {
      mat.emissive.setRGB(1, 1, 1);
      mat.emissiveIntensity = 6;
      mat.emissiveNode = glow;
      night.push(mat as unknown as THREE.MeshStandardMaterial);
    }
    const batch = pack(piece.geometry, placements);
    for (const layer of [PICTURE_LAYER, SHADOW_LAYER, BEAM_LAYER]) group.add(new FixedInstances(batch, mat, layer));
  }
  return group;
}
