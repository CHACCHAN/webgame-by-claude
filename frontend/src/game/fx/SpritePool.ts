import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { instancedBufferAttribute } from 'three/tsl';
import type { Float, Vec3 } from '../render/tslNoise';

/**
 * World size of a particle per unit of `size`. The particles used to be GL points of `size × 0.55 × viewport height
 * / distance` pixels; at the camera's 60° field of view that is this many metres across.
 */
const SIZE_TO_WORLD = 0.55 / (2 * Math.tan(Math.PI / 6)) * 2;

/**
 * Marks `count` values of `a` from `start` on as changed: they go up with the next frame that draws it, and only they
 * (`updateRanges`, on both backends; three.js clears them after the upload). A range that meets the last one runs
 * it on, so a loop over the particles in order makes one range per run of changed ones. A buffer that is drawn as
 * `DynamicDrawUsage` goes up whole at every drawing, changed or not: the tyre smoke, the exhaust and the skid marks
 * sent 226 kB a frame that way (12-16), most of it unchanged.
 */
export function markChanged(a: THREE.BufferAttribute, start: number, count: number) {
  const r = a.updateRanges;
  const last = r[r.length - 1];
  if (last && start >= last.start && start <= last.start + last.count) last.count = Math.max(last.count, start + count - last.start);
  else if (r.length < 24) a.addUpdateRange(start, count);
  else {
    // (scattered: one range over them all)
    let lo = start, hi = start + count;
    for (const x of r) {
      lo = Math.min(lo, x.start);
      hi = Math.max(hi, x.start + x.count);
    }
    a.clearUpdateRanges();
    a.addUpdateRange(lo, hi - lo);
  }
  a.needsUpdate = true;
}

/**
 * A pool of camera-facing particles drawn in one call (instanced quads: WebGPU has no sized points). The arrays hold
 * each particle's position (world), size and alpha; after a particle's values change, `mark(i)` sends them with the
 * next frame (`commit()`: all of them). The caller gives the material its colour and opacity from `nodes`.
 */
export interface SpritePool {
  readonly object: THREE.Sprite;
  readonly material: SpriteNodeMaterial;
  readonly pos: Float32Array;
  readonly size: Float32Array;
  readonly alpha: Float32Array;
  readonly nodes: { pos: Vec3; size: Float; alpha: Float };
  /** the three arrays as the GPU gets them (what `mark` sends: `fx/marked.test.ts` checks every writer) */
  readonly attributes: readonly THREE.InstancedBufferAttribute[];
  mark(i: number): void;
  commit(): void;
}

export function makeSpritePool(n: number, opts: { additive?: boolean; fog?: boolean } = {}): SpritePool {
  const pos = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
  // (static: uploaded when marked, and only what is marked)
  const attrs = [new THREE.InstancedBufferAttribute(pos, 3), new THREE.InstancedBufferAttribute(size, 1), new THREE.InstancedBufferAttribute(alpha, 1)];
  const nodes = {
    pos: instancedBufferAttribute(attrs[0], 'vec3') as unknown as Vec3,
    size: instancedBufferAttribute(attrs[1], 'float') as unknown as Float,
    alpha: instancedBufferAttribute(attrs[2], 'float') as unknown as Float,
  };
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: opts.fog ?? true });
  if (opts.additive) material.blending = THREE.AdditiveBlending;
  material.positionNode = nodes.pos;
  // A dead particle can be metres across and right in front of the camera. Drop its area in the vertex stage.
  material.scaleNode = nodes.alpha.greaterThan(0).select(nodes.size.mul(SIZE_TO_WORLD), 0);
  const object = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
  object.count = n;
  object.frustumCulled = false;
  return {
    object, material, pos, size, alpha, nodes,
    attributes: attrs,
    mark(i) {
      for (const a of attrs) markChanged(a, i * a.itemSize, a.itemSize);
    },
    commit() {
      for (const a of attrs) markChanged(a, 0, a.count * a.itemSize);
    },
  };
}
