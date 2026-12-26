import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, If, Loop, cameraPosition, dot, exp, float, length, log2, max, min, mix, normalize, positionWorld, reflect, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SKY, skyRadiance } from './sky';
import { throughAir } from './atmosphere';
import { traceLandscape } from './landscape';
import { hotelFaces, reflectedLamps, reflectHotels } from './townReflection';
import type { FieldLamp } from './lampField';
import type { Float, Vec2, Vec3 } from './tslNoise';
import { weatherTexture } from './weatherTextures';
import { probeLight, probeOn, waterProbing } from './reflectionProbe';
import { grain } from './grain';

/** At normal incidence air/water reflects just over 2% of the light. */
export const WATER_F0 = ((1.333 - 1) / (1.333 + 1)) ** 2;
const SHORE = [9, 22, 44, 78, 124, 190, 272, 362, 461, 572, 695, 832, 985, 1150, 1340, 1610, 2000];
/** readings of the far shore's image, up and down */
const TAPS = 5;
const COARSE = [12, 52, 125, 255, 420, 635, 900, 1200, 1550];

/** One opaque plane. The two legs of the reflected ray each carry atmospheric attenuation. The sky,
 * sun and moon are read from the same uniforms as the dome. The water itself adds no light at night. */
export function waterSurface(detail: number, openSea: boolean, lakeside = false, lakefront: readonly FieldLamp[] = []) {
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
    const f = float(1).sub(cosine).pow(5).mul(1 - WATER_F0).add(WATER_F0);
    const width = far.mul(ruffled.mul(0.02).add(detail >= 3 ? 0.024 : 0.033)).add(0.009).add(SKY.overcast.mul(0.04)).toVar();
    // At grazing angles a tilted wave can send the ray into another wave. Only the upward
    // ray sees the sky. Even there it sees it just down to the actual skyline across the water.
    const image = normalize(vec3(ray.x, max(ray.y, 0.002), ray.z)).toVar();
    const hills = detail ? traceLandscape(p, image, width, land as unknown as Vec3, detail === 1 ? COARSE : SHORE, lakeside) : { colour: vec4(0), distance: float(1e4) };
    const light = skyRadiance(image, 'mirror');
    const off = float(1).sub(dot(image, SKY.keyDir)).max(0);
    const variance = width.mul(width).add(SKY.discR.mul(SKY.discR));
    const glint = SKY.disc.mul(exp(off.negate().div(variance))).mul(SKY.discR.mul(SKY.discR).div(variance));
    // The far shore as it stands in the pictures taken round the car (`reflectionProbe.ts`): sunlit slopes, their shade, the woods. From the survey alone
    // it was one tone, and the lake under a sunlit hillside a flat grey sheet. Drawn out up and down, as waves do it, not sideways.
    let shoreImage = hills.colour.rgb as unknown as Vec3;
    if (detail >= 3 && waterProbing()) {
      shoreImage = vec3(hills.colour.rgb).toVar() as unknown as Vec3;
      If((probeOn as Float).mul(hills.colour.a).greaterThan(0.01), () => {
        const seen = vec3(0).toVar(), reach = min(hills.distance, 2600).toVar(), level = max(log2(width.mul(0.55 / 0.0031)), 0).toVar(), turn = (grain() as Float).toVar();
        Loop({ start: 0, end: TAPS, type: 'int', condition: '<', name: 'streak' } as never, (({ streak }: { streak: Node<'int'> }) => {
          const up = float(streak).add(turn).div(TAPS).mul(2).sub(1).mul(width).mul(1.5);
          const way = normalize(vec3(image.x, max(image.y.add(up), 0.002), image.z)).toVar();
          seen.addAssign(probeLight(p, way, reach, level) as Vec3);
        }) as never);
        shoreImage.assign(mix(hills.colour.rgb, seen.div(TAPS).mul(hills.colour.a), probeOn as Float));
      });
    }
    const farBank = light.add(glint).mul(hills.colour.a.oneMinus()).add(shoreImage);
    const bank = faces ? reflectHotels(faces, p, image, width, land as unknown as Vec3, hills.distance, farBank) : farBank;
    const lit = detail && lakefront.length ? bank.add(reflectedLamps(lakefront, p, image, width, hills.distance).mul(lamps)) : bank;
    const reflected = mix(land, lit, smoothstep(-0.026, 0.006, ray.y));
    const surface = mix(scatter, reflected, f);
    if (openSea) {
      const transmit = throughAir(dist, p.y.add(cameraPosition.y).mul(0.5));
      return vec4(mix(skyRadiance(v.negate(), 'sea'), surface, transmit), 1);
    }
    return vec4(surface, 1);
  })();
  return { material, scatter, land, lamps };
}
