import { Fn, If, clamp, float, materialClearcoatRoughness, materialColor, mix, modelScale, mx_noise_float, positionLocal, renderGroup, smoothstep, uniform, vec3 } from 'three/tsl';
import { wetness } from './weather';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the road leaves on a car (quality ultra): a thin film of dust on the sills, the lower doors and the corners of the bumpers,
 * thickest a hand over the ground, gone at the height of the wheels' hubs and a little over, in clouds and not in an even
 * band. It takes the last of the mirror from the paint down there (a sill as clean as the bonnet is a car in a studio) and a little
 * of its colour. Water takes it away again.
 */
export const dust = {
  /** the most of the paint it covers, and what it adds to the coat's roughness there */
  cover: 0.15,
  rough: 0.17,
  /** from here it thins out, and here it ends (m over the ground) */
  from: 0.2,
  until: 0.66,
};
const level: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => dust.cover);
const matt: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => dust.rough);
/** old asphalt and soil, dry (linear) */
const DUST = [0.23, 0.2, 0.165] as const;

/** 0 … 1: how much of the film lies here; `height` over the ground (m) */
const film = (height: N): N =>
  Fn(() => {
    const out: N = float(0).toVar(), h: N = float(height).toVar();
    If(h.lessThan(dust.until), () => {
      const p: N = positionLocal.mul(modelScale).toVar();
      // (drawn out along the car: it is thrown and blown backwards)
      const clouds: N = mx_noise_float(p.mul(vec3(9, 11, 3.2))).add(mx_noise_float(p.mul(vec3(31, 37, 12))).mul(0.5));
      out.assign(smoothstep(dust.from, dust.until, h.add(clouds.mul(0.14))).oneMinus().mul(clamp(clouds.mul(0.55).add(0.72), 0, 1)).mul(wetness.mul(0.85).oneMinus()));
    });
    return out;
  })() as N;

/** the paint's colour and its coat's roughness (`rough`: what the coat has already) with the film on them */
export function roadFilm(height: N, rough: N = materialClearcoatRoughness) {
  const lies = film(height);
  return {
    colour: mix(materialColor as N, vec3(...DUST), lies.mul(level)),
    rough: (rough as N).add(lies.mul(matt)),
  };
}

/**
 * Black plastic, painted frames and leathers as they are after some thousand kilometres. The models' black is what comes from the
 * factory, half a per cent of the light: by night an engine, a grille or a rider's back was a hole in the picture without one
 * edge in it. A breath of dust everywhere lifts that to one and a half (black leather and mouldings in photographs: 1 to 3 %), and
 * leaves what is lighter alone.
 */
const WORN = 0.055;
export const wornBlack: N = mix(materialColor as N, vec3(...DUST), (wetness as N).mul(0.6).oneMinus().mul(WORN));
