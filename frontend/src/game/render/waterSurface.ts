import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, cameraPosition, dot, exp, float, length, max, mix, normalize, positionWorld, reflect, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SKY, farShare, skyRadiance } from './sky';
import { airAt, throughAir } from './atmosphere';
import type { FarShade } from './farShade';
import { bakedShade } from './keyShadow';
import { traceLandscape } from './landscape';
import { hotelFaces, reflectedLamps, reflectHotels } from './townReflection';
import type { FieldLamp } from './lampField';
import type { Float, Vec2, Vec3 } from './tslNoise';
import { weatherTexture } from './weatherTextures';

/** At normal incidence air/water reflects just over 2% of the light. */
export const WATER_F0 = ((1.333 - 1) / (1.333 + 1)) ** 2;
const SHORE = [9, 22, 44, 78, 124, 190, 272, 362, 461, 572, 695, 832, 985, 1150, 1340, 1610, 2000];
const COARSE = [12, 52, 125, 255, 420, 635, 900, 1200, 1550];

/** One opaque plane. The two legs of the reflected ray each carry atmospheric attenuation. The sky,
 * sun and moon are read from the same uniforms as the dome. The water itself adds no light at night. */
export function waterSurface(detail: number, openSea: boolean, lakeside = false, lakefront: readonly FieldLamp[] = [], shade: FarShade | null = null) {
  const material = new MeshBasicNodeMaterial();
  const t = weatherTexture('waves');
  const scatter = uniform(new THREE.Color());
  const land = uniform(new THREE.Color());
  const lamps = uniform(0);
  material.name = 'water';
  material.fog = !openSea; // the bay uses the directional horizon below
  const faces = detail && lakeside ? hotelFaces() : null;
  if (faces) Object.assign(material, { lakeFaces: faces });
  material.map = t; // counted by gpuBytes / disposed with the last world that uses it
  material.colorNode = Fn(() => {
    const p = positionWorld;
    const eye = cameraPosition.sub(p);
    const dist = length(eye).toVar();
    const v = normalize(eye).toVar();
    const clock = SKY.time;
    const long = texture(t, p.xz.mul(1 / 62).add(vec2(clock.mul(0.011), clock.mul(0.007)))).rg;
    const short = texture(t, vec2(p.z, p.x.negate()).mul(1 / 29).add(vec2(clock.mul(0.008), clock.mul(-0.012)))).ba;
    // The capillary waves disappear into the lobe as pixels begin to cover many of them.
    const far = smoothstep(60, 520, dist);
    const chop = mix(openSea ? 0.135 : 0.075, 0.16, SKY.overcast);
    let slope = long.sub(0.5).add(short.sub(0.5).mul(mix(0.75, 0.08, far))) as unknown as Vec2, ruffled = float(0) as unknown as Float;
    if (detail >= 3) {
      // Close by, the ripples a hand long that break the edge of an image up into glitter: without them the hills' image ended
      // in round blots. And a lake is never evenly rough: the wind goes over it in streaks, smooth water lies between them.
      const fine = texture(t, vec2(p.z.mul(0.96).add(p.x.mul(0.28)), p.x.mul(0.96).sub(p.z.mul(0.28))).mul(1 / 7.3).add(vec2(clock.mul(0.043), clock.mul(-0.031)))).rg;
      const wind = texture(t, vec2(p.x.mul(1 / 610), p.z.mul(1 / 230)).add(vec2(clock.mul(0.0013), clock.mul(0.0021)))).b;
      ruffled = smoothstep(0.38, 0.64, wind).toVar() as unknown as Float;
      slope = slope.mul(ruffled.mul(0.75).add(0.55)).add(fine.sub(0.5).mul(float(1).sub(smoothstep(24, 150, dist))).mul(ruffled.mul(0.7).add(0.35))) as unknown as Vec2;
    }
    slope = slope.mul(chop) as unknown as Vec2;
    const n = normalize(vec3(slope.x, 1, slope.y)).toVar();
    const ray = reflect(v.negate(), n).toVar();
    const cosine = dot(n, v).clamp(0, 1);
    // What is seen of rough water at a flat angle are the near sides of its waves: they look up at the hill or at the sky over
    // it, and more steeply, so they mirror less. That, and not a blur, tells the wind's streaks from the smooth water. (Near by
    // too: against a low sun the water below the road was one white sheet, like snow.)
    const lean = detail >= 3 && !openSea ? mix(0.55, 1, far).mul(ruffled.mul(0.17).add(0.016)).add(SKY.overcast.mul(0.03)).toVar() : float(0);
    const f = float(1).sub(cosine.add(lean.mul(0.8)).min(1)).pow(5).mul(1 - WATER_F0).add(WATER_F0);
    const width = far.mul(ruffled.mul(0.02).add(detail >= 3 ? 0.024 : 0.033)).add(0.009).add(SKY.overcast.mul(0.04)).toVar();
    // At grazing angles a tilted wave can send the ray into another wave. Only the upward
    // ray sees the sky. Even there it sees it just down to the actual skyline across the water.
    const image = normalize(vec3(ray.x, max(ray.y, 0.002).add(lean), ray.z)).toVar();
    const hills = detail ? traceLandscape(p, image, width, land as unknown as Vec3, detail === 1 ? COARSE : SHORE, lakeside,
      detail >= 3 && lakeside && shade ? { at: (q) => bakedShade(shade, q).x as Float, from: SKY.keyDir as unknown as Vec3, overcast: SKY.overcast as unknown as Float } : null) : { colour: vec4(0), distance: float(1e4) };
    const light = skyRadiance(image, 'mirror');
    const off = float(1).sub(dot(image, SKY.keyDir)).max(0);
    const variance = width.mul(width).add(SKY.discR.mul(SKY.discR));
    const glint = SKY.disc.mul(exp(off.negate().div(variance))).mul(SKY.discR.mul(SKY.discR).div(variance));
    const farBank = light.add(glint).mul(hills.colour.a.oneMinus()).add(hills.colour.rgb);
    const bank = faces ? reflectHotels(faces, p, image, width, land as unknown as Vec3, hills.distance, farBank) : farBank;
    const lit = detail && lakefront.length ? bank.add(reflectedLamps(lakefront, p, image, width, hills.distance).mul(lamps)) : bank;
    const reflected = mix(land, lit, smoothstep(-0.026, 0.006, ray.y));
    const surface = mix(scatter, reflected, f);
    if (openSea) {
      const transmit = throughAir(dist, p.y.add(cameraPosition.y).mul(0.5));
      const ahead = v.negate().toVar(), air = mix(airAt(ahead, dist), skyRadiance(ahead, 'sea'), max(farShare(dist), SKY.overcast.oneMinus()));
      return vec4(mix(air, surface, transmit), 1);
    }
    return vec4(surface, 1);
  })();
  return { material, scatter, land, lamps };
}
