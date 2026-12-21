import { dot, float, floor, fract, hash, mix, sin, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';

export type Float = Node<'float'>;
export type Vec2 = Node<'vec2'>;
export type Vec3 = Node<'vec3'>;
export type Vec4 = Node<'vec4'>;

/** 0..1 hash of a 2D cell */
export const hash2 = (p: Vec2): Float => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

/** 0..1 hash of a 3D cell */
export const hash3 = (p: Vec3): Float => {
  const q = fract(p.mul(0.3183099).add(0.1)).mul(17);
  return fract(q.x.mul(q.y).mul(q.z).mul(q.x.add(q.y).add(q.z)));
};

/** smooth value noise, 0..1 */
export const vnoise = (p: Vec2): Float => {
  const i = floor(p).toVar();
  const f0 = fract(p).toVar();
  const f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar();
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), f.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), f.x), f.y);
};

/**
 * Value noise for small-scale marks far from the origin. A sine of large floating point
 * cell coordinates loses the low bits and forms a regular grid on a long runway. Keep
 * neighbouring cell addresses consecutive, including across zero and negative cells.
 */
export function groundNoise(p: Vec2): Float {
  const cell = floor(p).toVar();
  const f = fract(p).toVar();
  const w = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  const seed = cell.x.toInt().toUint().add(cell.y.toInt().toUint().mul(65536)).toVar();
  const lo = mix(hash(seed), hash(seed.add(1)), w.x);
  const hi = mix(hash(seed.add(65536)), hash(seed.add(65537)), w.x);
  return mix(lo, hi, w.y);
}

/** fractal sum of `octaves` value noises (each `lacunarity` times finer and half as strong) */
export function fbm(p: Vec2, octaves: number, lacunarity: number): Float {
  let sum: Float = float(0);
  let q = p;
  let a = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum = sum.add(vnoise(q).mul(a));
    q = q.mul(lacunarity);
    a *= 0.5;
  }
  return sum;
}
