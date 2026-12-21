import { Break, If, Loop, dot, exp, float, hash, int, mix, screenCoordinate, smoothstep, texture, texture3DLevel, vec2, vec3 } from 'three/tsl';
import { weatherTexture } from './weatherTextures';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';

export const cloudMap = () => weatherTexture('clouds');
export const cloudBank = () => weatherTexture('sky');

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
  return { density, exposed, top, veil, warp: fine.ba.sub(0.5).add(rough.ba.sub(0.5).mul(0.24)), billow: rough.g.sub(0.5) };
}

/**
 * Integrate the dawn bank front to back. In the volume's horizontal plane
 * +x always faces the sun. The two sun elevations in the tile cover the
 * lower passes and the caldera. A curved lower boundary limits the ray
 * length close to the horizon, where distant banks merge into the haze.
 * All channels share one fetch. No secondary march towards the light.
 */
export function sunlitBank(
  direction: Vec3, toward: Vec2, height: Float, sun: Vec3, origin: Vec2, warp: Vec2, billow: Float, detail: number,
) {
  const samples = detail === 3 ? 32 : 18;
  const inverse = direction.y.max(0).pow2().add(0.012).inverseSqrt().toVar();
  const cross = vec2(toward.y.negate(), toward.x);
  const slope = vec2(dot(direction.xz, toward), dot(direction.xz, cross)).mul(inverse).toVar();
  const start = origin.add(slope.mul(0.14)).add(warp.mul(0.021)).toVar();
  const high = smoothstep(0.155, 0.44, height);
  // Four evenly staggered rays in every 2×2 block. Give each block a
  // stable phase: the previous screen-wide gradient put diagonal lines
  // into the cloud base, especially when viewed across the dry lake.
  const coord = screenCoordinate.xy;
  const cell = coord.mul(0.5).floor();
  const q = hash(cell.x.toUint().add(cell.y.toUint().mul(65536))).toVar();
  const jitter = coord.x.mul(0.5).add(coord.y.mul(0.25)).add(q).fract().toVar();
  // The eye sees a voxel at almost every step overhead. Here a centred
  // interval is an accurate integral and does not need any noise.
  const stagger = mix(float(0.5), jitter, smoothstep(1.4, 5.0, inverse).mul(0.84)).toVar();
  const step = 0.83 / samples;
  const path = inverse.mul(-0.29 * 24 * step).toVar();
  const extinction = path.mul(billow.mul(1.3).add(1)).toVar();
  const through = float(1).toVar();
  const radiance = vec3(0).toVar();
  Loop({ start: int(0), end: int(samples), type: 'int', condition: '<' }, ({ i }) => {
    const h = float(i).add(stagger).mul(step).add(0.055).toVar();
    const p = vec3(start.add(slope.mul(h.mul(0.125))).add(warp.mul(h.mul(0.018))), h);
    const field = (texture3DLevel(cloudBank(), p, 0) as unknown as Vec4).toVar();
    const transmission = exp(field.r.mul(extinction)).toVar();
    const skylight = mix(vec3(0.115, 0.158, 0.239), vec3(0.58, 0.639, 0.78), field.a);
    const direct = mix(field.g, field.b, high);
    const light = skylight.add(sun.mul(direct.mul(1.67).add(0.12)));
    radiance.addAssign(light.mul(through.mul(transmission.oneMinus())));
    through.mulAssign(transmission);
    // The remaining bank contributes less than 0.6% of its own light.
    // Keep the small residual transmittance for the sky behind it.
    If(through.lessThan(0.006), () => { Break(); });
  });
  return { through, radiance };
}
