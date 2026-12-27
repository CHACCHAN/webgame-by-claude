import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Break, Fn, If, Loop, cameraPosition, clamp, dot, exp, float, length, max, mix, normalize, positionWorld, smoothstep, texture, uniform, vec3, vec4 } from 'three/tsl';
import { BILLOW_DEPTH, BILLOW_METRES, BILLOW_SLOPE } from './cloudBillows';
import { gathering, grain } from './grain';
import { SKY } from './sky';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';
import { weatherTexture } from './weatherTextures';

/** live for a pair: how high the heads stand (1 = `BILLOW_DEPTH`), the sun's light on them, the sky's in their shade */
export const CLOUD_SEA = { depth: uniform(1), sun: uniform(1), shade: uniform(1) };

/**
 * The sea of clouds in the valleys at dawn, seen from the road above it (quality high and up; below, and until 12-26 on
 * every quality, the flat sheet in `Environment.ts`).
 *
 * One level plane at the height of the highest heads. Where the eye's ray goes in there it is followed down to the clouds'
 * surface (`cloudBillows.ts`), so the heads hide what lies behind them, and from there towards the sun, so they throw shade on
 * each other: warm where the sun reaches, the sky's blue where not. Nothing stands out over the plane: what the mountains
 * hide or are hidden by is the depth of the plane alone.
 *
 * Along the land the layer thins out: the heads get lower towards it (`clear`), and what is left lies against the slope as
 * a torn edge of mist.
 */
export function cloudSeaMaterial(heights: THREE.DataTexture, box: THREE.Vector3, layer: number, detail: number) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
  // a wide soft layer: nothing in it for the upscaler to keep from the current frame (RenderHost `surfaceReactive`)
  material.userData.reactive = 0;
  // Keep the height map visible to the course cache and to disposeWorld.
  material.map = heights;
  const billows = weatherTexture('billows');
  const at = uniform(box), level = uniform(layer);
  const steps = detail >= 3 ? 22 : 12, shadowSteps = detail >= 3 ? 6 : 4;
  material.colorNode = Fn(() => {
    const p0 = positionWorld as unknown as Vec3;
    const view = p0.sub(cameraPosition).toVar(), far = length(view).max(1).toVar(), d = view.div(far).toVar();
    const landAt = (p: Vec3) => (texture(heights, p.xz.sub(at.xy).div(at.z)) as unknown as { level(k: number): Vec4 }).level(0).r as Float;
    const drift = SKY.cloudOrigin.mul(BILLOW_METRES).add(vec3(SKY.time.mul(2.4), SKY.time.mul(1.1), 0).xy);
    const lod = far.div(6500).max(1).log2();
    const read = (p: Vec3, more = 0) => (texture(billows, p.xz.add(drift).div(BILLOW_METRES)) as unknown as { level(k: Float): Vec4 }).level(lod.add(more) as Float);
    // How far below the plane the surface may go here: hardly at all beside the land.
    const clear = smoothstep(4, 130, level.sub(landAt(p0))).toVar();
    const deep = clear.mul(0.86).add(0.14).mul(BILLOW_DEPTH).mul(CLOUD_SEA.depth).toVar();
    /** metres of `p` over the surface */
    const over = (p: Vec3) => p.y.sub(level).add(read(p).r.oneMinus().mul(deep)) as Float;

    // ---- down to the surface: each step as long as the way down allows, were the next head as steep as heads are
    const down = d.y.negate().max(0.004), flat = d.xz.length();
    const pace = down.add(flat.mul(0.85)).reciprocal().toVar();
    const p = p0.toVar() as unknown as Vec3 & { assign(v: unknown): void; addAssign(v: unknown): void };
    const gone = float(0).toVar(), gap = over(p).toVar();
    // (begun a little sooner or later from pixel to pixel only where the frames are gathered: in a picture that is not, every crest had teeth like a comb)
    gone.assign(gap.mul(pace).mul(mix(0.75, grain().mul(0.5).add(0.5), gathering)));
    p.assign(p0.add(d.mul(gone)));
    Loop(steps, () => {
      gap.assign(over(p));
      If(gap.lessThan(0.6), () => {
        Break();
      });
      gone.addAssign(gap.mul(pace));
      p.assign(p0.add(d.mul(gone)));
    });

    // ---- its light
    const here = read(p).toVar();
    // (within a kilometre or two the same heads once more, a fifth as large: a tile's texel is eight metres)
    const close = smoothstep(3200, 700, far);
    const finer = (texture(billows, p.zx.add(drift).div(BILLOW_METRES / 6.3)) as unknown as { level(k: Float): Vec4 }).level(lod.add(0.5) as Float).toVar();
    const tilt = here.gb.sub(128 / 255).mul((255 / 127) * BILLOW_SLOPE).add(finer.bg.sub(128 / 255).mul((255 / 127) * BILLOW_SLOPE * 0.42).mul(close)).mul(deep.div(BILLOW_DEPTH)) as unknown as Vec2;
    const n = normalize(vec3(tilt.x.negate(), 1, tilt.y.negate())).toVar();
    const sun = SKY.keyDir as unknown as Vec3;
    const hidden = float(0).toVar(), way = float(9).toVar();
    Loop(shadowSteps, () => {
      const q = p.add(sun.mul(way)) as unknown as Vec3;
      hidden.assign(max(hidden, over(q).negate().sub(2).div(way.mul(0.07).add(5))));
      way.mulAssign(2.05);
    });
    const lit = hidden.clamp(0, 1).oneMinus().toVar();
    // (light goes on inside a head for some metres: its shaded side begins softly)
    const facing = clamp(dot(n, sun).add(0.2).div(1.1), 0, 1);
    // against the sun a head's thin rim lets the light through
    const towards = dot(d, sun).clamp(0, 1).pow(6), rim = clamp(float(1).sub(dot(n, d.negate())), 0, 1).pow(3);
    const open = here.a.mul(mix(float(1), finer.a, close.mul(0.6))).toVar();
    const warm = vec3(1, 0.86, 0.68).mul(CLOUD_SEA.sun), cool = vec3(0.235, 0.29, 0.4).mul(CLOUD_SEA.shade);
    const light = warm.mul(lit.mul(facing.mul(0.98).add(0.05)).add(towards.mul(rim).mul(lit.mul(0.7).add(0.3)).mul(0.55)))
      .add(cool.mul(open.mul(0.62).add(0.38)).mul(n.y.mul(0.35).add(0.65)));

    // ---- where it ends: against the land in rags, before the eye, and in the haze
    const rags = smoothstep(-6, 34, p.y.sub(landAt(p)).add(here.r.sub(0.5).mul(26)).add(finer.r.sub(0.5).mul(16)));
    const density = rags.mul(smoothstep(28, 190, far)).mul(exp(far.div(9000).pow(4).negate()));
    return vec4(light, density);
  })();
  return material;
}
