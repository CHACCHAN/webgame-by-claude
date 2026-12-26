import { Vector3 } from 'three/webgpu';
import { Fn, If, clamp, float, materialClearcoatRoughness, materialColor, materialMetalness, materialRoughness, mix, modelScale, mx_noise_float, normalWorldGeometry, positionLocal, positionView, renderGroup, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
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
  /**
   * What has come down on the bonnet, the roof and the boot since the last wash: its share of the paint, what single grains add
   * close by, what the film adds to the coat's roughness. A bonnet without it is a mirror: every window of the houses
   * ahead stands in it as in water.
   */
  settled: 0.012,
  grains: 0.05,
  haze: 0.022,
};
const level: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => dust.cover);
const matt: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => dust.rough);
const fallen: N = (uniform(new Vector3()) as N).setGroup(renderGroup).onRenderUpdate((_: unknown, self: N) => self.value.set(dust.settled, dust.grains, dust.haze));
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

/** x: the share of the colour, y: the roughness that the dust on level panels adds */
const settled: N = Fn(() => {
  const out: N = vec2(0).toVar(), up: N = smoothstep(0.35, 0.85, (normalWorldGeometry as N).y).mul((wetness as N).mul(1.6).oneMinus().max(0)).toVar(), far: N = (positionView as N).length().toVar();
  If(up.greaterThan(0.01), () => {
    const p: N = positionLocal.mul(modelScale).toVar();
    // (blown thin in lanes along the car, more behind what stands proud)
    const lies: N = clamp(mx_noise_float(p.mul(vec3(6.5, 5, 2.4))).mul(0.8).add(mx_noise_float(p.mul(vec3(23, 19, 11))).mul(0.4)).add(0.55), 0.1, 1.3).mul(up).toVar();
    out.assign(vec2(lies.mul(fallen.x), lies.mul(fallen.z)));
    // the single grains, a millimetre or two, as far as the picture can show them
    If(far.lessThan(3.2), () => {
      const specks: N = smoothstep(0.42, 0.7, mx_noise_float(p.mul(vec3(330, 90, 330)))).mul(smoothstep(3.2, 1.4, far));
      out.x.addAssign(specks.mul(lies).mul(fallen.y));
    });
  });
  return out;
})().toVar();

/** the paint's colour and its coat's roughness (`rough`: what the coat has already) with the film on them */
export function roadFilm(height: N, rough: N = materialClearcoatRoughness) {
  const lies = film(height);
  return {
    colour: mix(materialColor as N, vec3(...DUST), lies.mul(level).add(settled.x)),
    rough: (rough as N).add(lies.mul(matt)).add(settled.y),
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

/**
 * A train's roof (quality ultra). Nobody washes it: iron dust from the brakes and the rails and soot from the contact strips lie on it
 * in brown-grey clouds, the rain draws them out across the car towards the gutters. The camera behind a train looks down on nothing else,
 * and there the models had one even light grey.
 */
const SOOT = [0.082, 0.073, 0.063] as const;
const sooty: N = Fn(() => {
  const p: N = positionLocal.mul(modelScale).toVar(), up: N = (normalWorldGeometry as N).y;
  const clouds: N = mx_noise_float(p.mul(vec3(1.1, 0.8, 0.42))), runs: N = mx_noise_float(p.mul(vec3(1.4, 1.6, 4.2))), fine: N = mx_noise_float(p.mul(vec3(11, 11, 13)));
  return clamp(clouds.mul(0.42).add(runs.mul(0.13)).add(fine.mul(0.07)).add(0.62), 0.25, 0.92).mul(mix(0.6, 1, smoothstep(0.1, 0.8, up)));
})().toVar();
export const trainRoof = {
  colour: mix(materialColor as N, vec3(...SOOT), sooty) as N,
  rough: mix(materialRoughness as N, 0.88, sooty) as N,
  metal: (materialMetalness as N).mul(sooty.oneMinus()) as N,
  /** an express that goes through the washer every other day: only its back, where the brushes do not press, keeps some */
  washed: mix(materialColor as N, vec3(...SOOT), sooty.mul(smoothstep(0.45, 0.95, (normalWorldGeometry as N).y)).mul(0.3)) as N,
};
