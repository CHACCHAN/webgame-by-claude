import * as THREE from 'three';
import { Fn, If, abs, clamp, dot, exp, float, floor, ivec2, max, mix, normalWorld, positionWorld, renderGroup, smoothstep, textureLoad, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { BOUNCE_MOST } from './lampFacts';
import type { LightAtlas } from './lightAtlas';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The light in the streets of the free mode's town, for every lit material: what shops and signs throw on the
 * pavement, on the houses opposite and on whatever drives by; how much of the sky a place sees between the houses;
 * and the sun's and the moon's shade beyond the shadow map. Worked out per tile by the city's workers
 * (`city/light.ts`), kept in the rows of the light texture (`LightAtlas`) that a course uses for its baked shade,
 * addressed round and round: a place always has the same texel, whatever stands there now (`city/CityLight.ts`).
 *  - (0 … 511)²: every 2 m, light on level ground (√ of a share of `GLOW_MOST`) and the share of the sky;
 *  - (512 … 767, 0 … 255): every 4 m, the ground's height (¼ m), the height of the houses round it (m), how high over
 *    the ground the key light is hidden (m), and the light that lit walls throw there (√ of a share of `BOUNCE_MOST`).
 * On a course nothing of it is read (`cityLight.on` 0: one test a pixel).
 */
export const GLOW_SIZE = 512, SHADE_CELLS = 256, SHADE_X = 512;
/** m */
export const GLOW_CELL = 2, SHADE_CELL = 4, GROUND_STEP = 0.25;
/** light on level ground that a full texel stands for */
export const GLOW_MOST = 6;

/** live numbers (a probe can change them): `on`, where the window of tiles lies, how strong each part is */
export const cityLight = {
  on: 0,
  /** x, z of the window's middle, how far from it the light is whole, and where it ends (m) */
  frame: new THREE.Vector4(0, 0, 330, 356),
  glow: 1,
  sky: 1,
  /** the light a wall in the key light sends back (irradiance; by night none), and the way it comes from: away from the key */
  bounce: new THREE.Vector3(),
  from: new THREE.Vector2(1, 0),
};

const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
let shared: { on: N; frame: N; glow: N; sky: N; bounce: N; from: N } | null = null;
const u = () =>
  (shared ??= {
    on: value(() => cityLight.on), frame: (uniform(cityLight.frame) as N).setGroup(renderGroup), glow: value(() => cityLight.glow), sky: value(() => cityLight.sky),
    bounce: (uniform(cityLight.bounce) as N).setGroup(renderGroup), from: (uniform(cityLight.from) as N).setGroup(renderGroup),
  });

/** four texels of a wrapped part, blended by hand */
const wrapped = (atlas: LightAtlas, at: N, cell: number, size: number, x: number): N => {
  const g: N = at.div(cell).sub(0.5).toVar(), i: N = floor(g).toVar(), f: N = g.sub(i).toVar();
  const read = (a: number, b: number): N => textureLoad(atlas.texture, (ivec2(i.add(vec2(a, b)) as N) as N).bitAnd(ivec2(size - 1)).add(ivec2(x, 0)) as N);
  return mix(mix(read(0, 0), read(1, 0), f.x), mix(read(0, 1), read(1, 1), f.x), f.y);
};

/** 1 inside the window of tiles that is kept, 0 outside */
const inside = (P: N): N => {
  const { frame } = u(), d: N = abs(P.xz.sub(frame.xy));
  return smoothstep(frame.w, frame.z, max(d.x, d.y));
};
/** a wall's light is what falls before it, not under it */
const before = (P: N, n: N): N => P.xz.add(n.xz.mul(float(1).sub(abs(n.y))).mul(2.3));

/** the light of shops and signs on a surface (irradiance), and the share of the sky it sees */
const streetLight = Fn(([P, normal]: N[]) => {
  // (the normal is made here, before the `If`: first made inside, the rest of the shader reads 0 where it is not taken;
  // `tools/shader-branches.cjs` finds such reads)
  const out: N = vec4(0, 0, 0, 1).toVar(), n: N = normal.toVar();
  const { on, glow, sky, bounce, from } = u();
  If(on.greaterThan(0.5), () => {
    const share: N = inside(P).toVar();
    If(share.greaterThan(0), () => {
      const at: N = before(P, n).toVar(), a: N = wrapped(atlasOf!, at, GLOW_CELL, GLOW_SIZE, 0).toVar(), b: N = wrapped(atlasOf!, at, SHADE_CELL, SHADE_CELLS, SHADE_X).toVar();
      const over: N = P.y.sub(b.x.mul(255 * GROUND_STEP)).toVar(), high: N = max(over, 0).toVar();
      // (signs hang up to three storeys high; a wall gets more of their light than the ground, a ceiling little)
      const turned: N = mix(float(1.9), float(1), abs(n.y)).mul(clamp(n.y.mul(0.8).add(1), 0.25, 1));
      // (… and the top of a roof or a deck over them hardly any)
      const topped: N = float(1).sub(smoothstep(2.8, 3.8, over).mul(smoothstep(0.35, 0.75, n.y)).mul(0.85));
      // (nothing of it gets down into a tunnel)
      const down: N = smoothstep(-4, -2, over);
      out.xyz.assign(a.xyz.mul(a.xyz).mul(GLOW_MOST).mul(glow).mul(turned).mul(topped).mul(exp(max(high.sub(4.5), 0).div(-7))).mul(share).mul(down));
      const open: N = smoothstep(0, 1, clamp(high.div(max(b.y.mul(255), 3)), 0, 1)).toVar();
      // (what lit walls send: from the side, so an upright face turned to them gets about twice what the ground gets,
      // one turned away hardly any)
      const met: N = clamp(dot(n.xz, from).mul(0.8).add(0.2), 0, 1).mul(float(1).sub(abs(n.y))).mul(1.9).add(max(n.y, 0)).add(max(n.y.negate(), 0).mul(0.15));
      out.xyz.addAssign(bounce.mul(b.w.mul(b.w).mul(BOUNCE_MOST)).mul(met).mul(mix(float(1), float(0.35), open)).mul(share).mul(down));
      out.w.assign(mix(float(1), mix(a.w, 1, open), sky.mul(share)));
    });
  });
  return out;
}) as unknown as (P: N, n: N) => N;

let atlasOf: LightAtlas | null = null;
/** the texture all of this is read from (`LightRig`: one for the page's life) */
export function cityLightFrom(atlas: LightAtlas) {
  atlasOf = atlas;
}

/** what the lamp field adds to a material's irradiance (`LampFieldNode`) */
export const cityGlow = (): N => streetLight(positionWorld, normalWorld).xyz;
/** a city material's `aoNode`: the sky between the houses */
export const citySky = (): N => max(streetLight(positionWorld, normalWorld).w, 0.02);
/** both for level ground at a point: the light, the share of the sky */
export const streetLightAt = (P: N): N => streetLight(P, vec3(0, 1, 0));
/** 1 under the open sky, 0 in a tunnel: for what has the sky from the game's environment map whatever stands round it (the vehicles) */
export const cityOpen = Fn(([P]: N[]) => {
  const out: N = float(1).toVar();
  If(u().on.greaterThan(0.5), () => {
    const b: N = wrapped(atlasOf!, P.xz, SHADE_CELL, SHADE_CELLS, SHADE_X).toVar();
    out.assign(mix(float(1), smoothstep(-4, -2, P.y.sub(b.x.mul(255 * GROUND_STEP))), inside(P)));
  });
  return out;
}) as unknown as (P: N) => N;
/** … and that of a vehicle in the traffic, which may be in a tunnel */
export const trafficSky = (): N => citySky().mul(cityOpen(positionWorld).mul(0.8).add(0.2));
/** the same for level ground at a point (a tree's crown, per vertex: `vegetation.ts`) */
export const citySkyAt = (P: N): N => max(streetLight(P, vec3(0, 1, 0)).w, 0.02);

/** 1 where the key light reaches a point past the houses, 0 in their shade (beyond the shadow map: `keyShadowNode`) */
export const cityShade = Fn(([P]: N[]) => {
  const out: N = float(1).toVar();
  If(u().on.greaterThan(0.5), () => {
    const b: N = wrapped(atlasOf!, P.xz, SHADE_CELL, SHADE_CELLS, SHADE_X).toVar(), high: N = P.y.sub(b.x.mul(255 * GROUND_STEP));
    out.assign(mix(float(1), smoothstep(-0.5, 2.5, high.sub(b.z.mul(255))), inside(P)));
  });
  return out;
}) as unknown as (P: N) => N;
