import { float, mix, smoothstep, texture, vec2 } from 'three/tsl';
import { weatherTexture } from './weatherTextures';
import type { Float, Vec2 } from './tslNoise';

export const cloudMap = () => weatherTexture('clouds');

/** The density changes through the layer looking into the light. Two samples upwind in light space
 * separate the warm, exposed edges from the dark bases. Fine ridges erode the outside of each cloud.
 * The two planes move in different winds. A rotation also hides the tile axes. */
export function cloudLayer(p: Vec2, towards: Vec2, time: Float) {
  const map = cloudMap();
  const fine = texture(map, vec2(p.y.mul(4.71).add(p.x.mul(1.53)), p.x.mul(-4.71).add(p.y.mul(1.53)))
    .add(vec2(time.mul(-0.0006), time.mul(0.00037)))).toVar();
  const uv = p.add(fine.ba.sub(0.5).mul(0.066)).toVar();
  const field = texture(map, uv).toVar();
  const rough = texture(map, uv.mul(13.1).add(field.ba.mul(0.32))).toVar();
  const base = field.r.mul(0.78).add(field.g.mul(0.22));
  const density = base.add(fine.g.sub(0.5).mul(0.35)).add(rough.r.sub(0.5).mul(0.17)).toVar();
  const rim = texture(map, uv.add(towards.mul(0.018))).r;
  const body = texture(map, uv.add(towards.mul(0.064))).r;
  const face = field.r.sub(rim).mul(2.4).add(density.sub(body).mul(1.2)).add(0.52).clamp(0, 1);
  const top = smoothstep(0.47, 0.74, density);
  // Diffuse skylight remains in the shade. The thin fringe also transmits direct sunlight.
  const exposed = mix(float(1), face, top.mul(0.72).add(0.28)).toVar();
  const veil = field.b.mul(0.65).add(fine.r.mul(0.27)).add(rough.g.mul(0.08));
  return { density, exposed, top, veil };
}
