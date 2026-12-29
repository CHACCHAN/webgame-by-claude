import * as THREE from 'three';
import { Fn, If, abs, clamp, dot, exp, float, floor, fract, ivec2, max, mix, normalWorld, positionWorld, renderGroup, sin, smoothstep, step, textureLoad, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { BOUNCE_MOST } from './lampFacts';
import type { LightAtlas } from './lightAtlas';
import { townShare } from './townLight';
import { X } from '../x';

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
 * On a course nothing of it is read (`cityLight.on` 0: one test a pixel). At quality ultra the streets round the player have
 * a finer light (`townLight.ts`): `townShare` says how much of it, and what is said here goes with the rest.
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
  /** how much of its light the sky gives the streets (less by night beside the finer light: `City.ts` TRUER) */
  dim: 1,
  /** the light a wall in the key light sends back (irradiance; by night none), and the way it comes from: away from the key */
  bounce: new THREE.Vector3(),
  from: new THREE.Vector2(1, 0),
};

const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
let shared: { on: N; frame: N; glow: N; sky: N; dim: N; bounce: N; from: N } | null = null;
const u = () =>
  (shared ??= {
    on: value(() => cityLight.on), frame: (uniform(cityLight.frame) as N).setGroup(renderGroup), glow: value(() => cityLight.glow), sky: value(() => cityLight.sky), dim: value(() => cityLight.dim),
    bounce: (uniform(cityLight.bounce) as N).setGroup(renderGroup), from: (uniform(cityLight.from) as N).setGroup(renderGroup),
  });

let frontsLevel: N = null;
const fronts = (): N => (frontsLevel ??= value(() => FRONTS.level));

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

/** the ground's height as the streets' light has it (m over the sea) */
export const groundHeight = (P: N): N => wrapped(atlasOf!, P.xz, SHADE_CELL, SHADE_CELLS, SHADE_X).x.mul(255 * GROUND_STEP);

/** the light of shops and signs on a surface (irradiance), and the share of the sky it sees; `finer`: how much of that `townLight.ts` knows better */
const streetLight = Fn(([P, normal, finer]: N[]) => {
  // (the normal is made here, before the `If`: first made inside, the rest of the shader reads 0 where it is not taken;
  // `tools/shader-branches.cjs` finds such reads)
  const out: N = vec4(0, 0, 0, 1).toVar(), n: N = normal.toVar(), left: N = float(1).sub(finer).toVar();
  const { on, glow, sky, dim, bounce, from } = u();
  If(on.greaterThan(0.5).and(left.greaterThan(0.002)), () => {
    const share: N = inside(P).mul(left).toVar();
    If(share.greaterThan(0), () => {
      const at: N = before(P, n).toVar(), a: N = wrapped(atlasOf!, at, GLOW_CELL, GLOW_SIZE, 0).toVar(), b: N = wrapped(atlasOf!, at, SHADE_CELL, SHADE_CELLS, SHADE_X).toVar();
      const over: N = P.y.sub(b.x.mul(255 * GROUND_STEP)).toVar(), high: N = max(over, 0).toVar();
      // (signs hang up to three storeys high; a wall gets as much of their light as the ground, a ceiling little)
      const turned: N = clamp(n.y.mul(0.8).add(1), 0.25, 1);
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
      out.w.assign(mix(float(1), mix(a.w, 1, open).mul(dim), sky.mul(share)));
    });
  });
  return out;
}) as unknown as (P: N, n: N, finer: N) => N;

/**
 * The lit fronts beside a street as they are seen from `P` along `D` (world, unit): for what mirrors them and has no
 * picture of them (the reflection probe is there at quality ultra only, round the player). What a front throws on the
 * pavement before it is known, and it is about half as bright itself again: the ray is followed over the ground to
 * three distances, and where it comes by over a lit pavement there is a front, a little beyond.
 *  - `level`: how bright a front is beside the light on the pavement before it (irradiance).
 */
export const FRONTS = { level: 2 };
const LOOKS = [3.5, 7.5, 13] as const;
/** … its brightness, and where the ray meets it: x, z and m over the pavement */
const frontOn = (P: N, D: N): { light: N; x: N; z: N; high: N } => {
  const { glow } = u(), flat: N = max(D.xz.length(), 0.02).toVar(), way: N = D.xz.div(flat).toVar(), rise: N = D.y.div(flat).toVar();
  const over: N = P.y.sub(wrapped(atlasOf!, P.xz, SHADE_CELL, SHADE_CELLS, SHADE_X).x.mul(255 * GROUND_STEP)).toVar();
  const light: N = vec3(0).toVar(), all: N = float(1e-6).toVar(), far: N = float(0).toVar();
  // (weighed by how bright it is there, so that nothing jumps from one distance to the next)
  for (const d of LOOKS) {
    const a: N = wrapped(atlasOf!, P.xz.add(way.mul(d)), GLOW_CELL, GLOW_SIZE, 0).toVar(), c: N = a.xyz.mul(a.xyz).toVar(), w: N = max(c.x, max(c.y, c.z)).pow(2).toVar();
    light.addAssign(c.mul(w)), far.addAssign(w.mul(d)), all.addAssign(w);
  }
  far.assign(far.div(all).add(1.5));
  const at: N = P.xz.add(way.mul(far)).toVar();
  // (who drives under a street sees nothing of its shops)
  const seen: N = inside(P).mul(smoothstep(-4, -2, over));
  return { light: light.div(all).mul(glow.mul(fronts()).mul(GLOW_MOST).mul(seen)), x: at.x, z: at.y, high: over.add(rise.mul(far)) };
};
const dice = (n: N): N => fract(sin(n).mul(4375.85));
/** 1 between `a` and `b`, its edges `w` wide */
const band = (v: N, a: number, b: number, w: number): N => smoothstep(a - w, a + w, v).mul(smoothstep(b + w, b - w, v));

/**
 * … in paint and glass: a mirror shows shapes, not a glow. So the light is given to what a front has: windows up to the
 * head of the door, the sign over them, pillars between one shop and the next, some lit rooms further up. Which ones is
 * thrown by the place, so the lights run along a car's flank as it drives by them.
 */
export const cityFronts = Fn(([P, D]: N[]) => {
  const out: N = vec3(0).toVar(), from: N = P.toVar(), way: N = D.toVar();
  If(u().on.greaterThan(0.5), () => {
    const { light, x, z, high } = frontOn(from, way), h: N = high.toVar();
    // (along a street of any direction but one; a shop is some five metres wide)
    const along: N = x.div(4.7).add(z.div(5.3)).toVar(), shop: N = floor(along).toVar(), across: N = fract(along).toVar();
    const wide: N = band(across, 0.09, 0.91, 0.03), says: N = dice(shop).toVar();
    const storey: N = h.sub(4).div(3.3).toVar(), room: N = dice(floor(along.mul(2)).add(floor(storey).mul(17.3)));
    const window: N = band(h, 0.45, 2.55, 0.12).mul(says.mul(0.9).add(0.55)), sign: N = band(h, 2.85, 3.7, 0.08).mul(fract(says.mul(7.7)).mul(1.1).add(0.7));
    const rooms: N = band(fract(storey), 0.25, 0.78, 0.05).mul(band(fract(along.mul(2)), 0.12, 0.88, 0.04)).mul(step(0.58, room)).mul(step(0, storey)).mul(exp(max(h, 0).div(-22))).mul(0.6);
    out.assign(light.mul(max(window, sign).mul(wide).add(rooms).add(band(h, -0.2, 4, 0.5).mul(0.12))));
  });
  return out;
}) as unknown as (P: N, D: N) => N;
/** m */
const GLOW_AHEAD = 8;
/**
 * … and in what is too rough for that (dry asphalt at a flat angle): their glow alone. A street's ground is a third of the
 * picture, so it is one look `GLOW_AHEAD` m up the ray, not three (16 texels read there cost 0.8 ms at 1080p, 12-25).
 */
export const cityFrontsGlow = Fn(([P, D]: N[]) => {
  const out: N = vec3(0).toVar(), from: N = P.toVar(), way: N = D.xz.normalize().toVar(), finer: N = townShare(from).toVar();
  If(u().on.greaterThan(0.5).and(finer.lessThan(0.998)), () => {
    const a: N = wrapped(atlasOf!, from.xz.add(way.mul(GLOW_AHEAD)), GLOW_CELL, GLOW_SIZE, 0).toVar();
    // (a deck over the street and a road under it have none of this light: the ground's height from the cell it lies in)
    const cell: N = ivec2(floor(from.xz.div(SHADE_CELL)) as N), ground: N = textureLoad(atlasOf!.texture, (cell as N).bitAnd(ivec2(SHADE_CELLS - 1)).add(ivec2(SHADE_X, 0)) as N).x.mul(255 * GROUND_STEP);
    const over: N = from.y.sub(ground).toVar();
    out.assign(a.xyz.mul(a.xyz).mul(u().glow.mul(fronts()).mul(GLOW_MOST).mul(inside(from)).mul(float(1).sub(finer))).mul(smoothstep(-4, -2, over)).mul(smoothstep(6, 2.5, over)));
  });
  return out;
}) as unknown as (P: N, D: N) => N;

let atlasOf: LightAtlas | null = null;
/** the texture all of this is read from (`LightRig`: one for the page's life) */
export function cityLightFrom(atlas: LightAtlas) {
  atlasOf = atlas;
}

let here: N = null;
/** both for the surface being drawn: one node for every material, so a shader that asks for the light and for the sky reads the eight texels once */
const streetLightHere = (): N => (X('glowold') ? streetLight(positionWorld, normalWorld, townShare(positionWorld)) : (here ??= streetLight(positionWorld, normalWorld, townShare(positionWorld))));
/** what the lamp field adds to a material's irradiance (`LampFieldNode`) */
export const cityGlow = (): N => streetLightHere().xyz;
/** a city material's `aoNode`: the sky between the houses */
export const citySky = (): N => max(streetLightHere().w, 0.02);
/** both for level ground at a point: the light, the share of the sky */
export const streetLightAt = (P: N): N => streetLight(P, vec3(0, 1, 0), float(0));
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
/** what a street's fronts and pavement give back of the sky's light, beside the sky itself */
const FRONT_LIGHT = 0.22;
/**
 * For level ground at a point (a tree's crown, per vertex: `vegetation.ts`). `open`: the share of the sky seen between the houses;
 * `ao`: the same as an `aoNode` (1 where `townLight.ts` knows the light itself); `glow`: the light of the shops and signs there.
 */
export const cityCrownAt = (P: N): { open: N; ao: N; glow: N } => {
  // (no normal: leaves hang every way, and the top of a roof up there would get nothing)
  const light: N = streetLight(P, vec3(0, 0, 0), float(0)).toVar(), seen: N = max(light.w, 0.02);
  // (where a crown does not see the sky it sees fronts and pavement in the same daylight: with the sky alone the trees of a narrow
  // street stood black between houses in the shade, median 11 of 255 where photographs have 22 to 59)
  const open: N = mix(seen, float(1), FRONT_LIGHT);
  return { open, ao: mix(open, float(1), townShare(P)), glow: light.xyz };
};

/** 1 where the key light reaches a point past the houses, 0 in their shade (beyond the shadow map: `keyShadowNode`) */
export const cityShade = Fn(([P]: N[]) => {
  const out: N = float(1).toVar();
  If(u().on.greaterThan(0.5), () => {
    const b: N = wrapped(atlasOf!, P.xz, SHADE_CELL, SHADE_CELLS, SHADE_X).toVar(), high: N = P.y.sub(b.x.mul(255 * GROUND_STEP));
    out.assign(mix(float(1), smoothstep(-0.5, 2.5, high.sub(b.z.mul(255))), inside(P)));
  });
  return out;
}) as unknown as (P: N) => N;
