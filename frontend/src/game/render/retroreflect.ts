import * as THREE from 'three';
import { Fn, float, renderGroup, uniform } from 'three/tsl';
import type { Material } from 'three';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const deg = (d: number) => (d * Math.PI) / 180;

/**
 * Retroreflection: what is made to send a vehicle's headlights back to the vehicle (sign sheeting, a delineator's
 * lens) does so whatever the angle the lamps meet it at, and only back towards them.
 *
 * Up to 12-16 nothing here did: the delineators' lenses glowed when the CAMERA looked at them (so a trackside shot
 * lit every lens in view and another car's lamps none), sign faces had a fixed glow by day and night, or nothing at
 * all (the touge's bend and speed signs), and in rain between the street lamps the road could hardly be read: what
 * shows a driver a wet road at night is just these, the delineators along the rail and the sheeting in the bends.
 *
 * The return is a term of each vehicle's headlight (`coatGlint.ts` `BeamLightNode`), added to the matt light: the
 * light at the surface without its shadow (cone, pattern, distance) × the surface's own colour (the sheeting's or
 * the lens') × `gain` × a lobe of the observation angle α (between the way to the lamps and the way to the eye:
 * `1 / (1 + (α / width)²)²`, half at 0.64 × `width`, a hundredth at 3.3 × `width`) × how square the lamps meet it
 * (`entrance`). Who looks is the driver of the vehicle the race camera follows (`LightRig.driverView`: an eye
 * 0.55 m over the lamps and 2 m behind them), else the camera: from where the chase camera hangs (3–5° off the
 * lamps) a delineator returns next to nothing, and the observation angle is what makes a reflector near the car
 * dim and the far ones bright. The lobe is measured sheeting's and cube corners' shape (encapsulated / prismatic
 * sheeting: a third of the 0.2° return at 0.5°, a tenth at 1°, a hundredth at 2°; cube corners a little
 * narrower); the gains are the measured peaks against a matt surface of the same colour (sheeting some thousand
 * times, cube corners some ten thousand), × 4 because the headlights are a quarter of a real pair against the
 * street lamps (`LightRig` `HEADLIGHT`), the exposure being the lamps'. `cap` holds the light the return is worked
 * out from under a level (its brightest channel; the return is that × the surface's colour / π, linear, before
 * exposure): a sign at a few metres is a bright sign, not a white slab with a halo, red stays red, and the black on a
 * sign stays black however strong the return (capped after the colour, the chevrons of a sign 50 m ahead were gone).
 * A white sign face comes to about 0.75 at most (2.9 is white under the tone mapping, the bloom starts at 0.85), a
 * lens to about 7 where it covers its pixels: a point that glows. (The sheeting's cap was 6 first: a blue gantry
 * sign in main beam 150 m ahead was a pale sky blue, (67, 139, 193) of 255, with its white legend hardly lighter,
 * because the tone mapping greys whatever is that bright; at 3 the blue is the sign's own, (34, 100, 158), and the
 * legend stands out white: autobahn 0.3 by night, 12-16.)
 *
 * A material says what it is with `retroreflective(material, kind, share?)` (before its shader is built; the kind
 * and the share node, by its id, go into the shader's key: two materials with shares of their own never share a
 * shader, give them one share node where they should). Only the vehicles' lamps (`BeamLight`, `pattern` 1) are returned: a street lamp's
 * return goes back up to the lamp head, the garage's light from above to the ceiling. Live for a probe:
 * `game.retro`.
 */
export const RETRO = {
  /** sign sheeting: the return in the brightest direction as a multiple of a matt surface of the same colour lit square on, the lobe's `width`, the `cap` */
  sheet: { gain: 6000, width: deg(0.7), cap: 3 },
  /** a delineator's lens (cube corners): a narrower, stronger lobe; a point far ahead, so it may glow */
  lens: { gain: 30000, width: deg(0.6), cap: 100 },
  /** × every gain: 1 while the vehicles' lamps are lit, `RETRO_DAY` while they are running lights (`Game.applyTimeOfDay`) */
  level: 1,
};

/**
 * The return by day. The game's day is a few hundred times dimmer against its lamps than a real one (the sun 9° up
 * gives 5–10 klx; a running light puts a tenth of a lux on a sign 100 m ahead), and the lamps' daytime level
 * (`setHeadlights` 0.6 × `DAY_BEAM` 0.2) takes back only an eighth of that: at the full return the cap that holds the night's return was reached by day too, a
 * blue gantry sign 100 m ahead went from dark blue to light blue and every delineator was a point with a halo. A
 * real reflector in running lights by day is a few per cent of its daylit face. Measured at dawn against the return
 * switched off, on the same frame (8×8 blocks, luma of 255): the gantry sign (autobahn 0.3) 112 at the full return,
 * 19 at 1e-2, 7 at 3e-3, 3 at 1e-3; kirifuri's delineators at 26–40 m (0.5) 38, 7, 3, under 2.
 */
export const RETRO_DAY = 1e-3;

/** `RETRO.level` for a time of day's `lampsOn` (`Game.applyTimeOfDay`): full while the vehicles' lamps are lit, else `RETRO_DAY` */
export const retroLevel = (lampsOn: number) => (lampsOn > 0.5 ? 1 : RETRO_DAY);

export type RetroKind = 'sheet' | 'lens';

interface Retro {
  kind: RetroKind;
  share: N | null;
}
const registry = new WeakMap<Material, Retro>();

/**
 * Marks a material as retroreflective (`kind`), all over or by `share` (0…1 per pixel: a sign atlas with sheeting
 * in some places only). Call it before the material's shader is built, on the material that is drawn (after
 * `cutout()`).
 */
export function retroreflective<M extends Material>(material: M, kind: RetroKind, share: N | null = null): M {
  registry.set(material, { kind, share });
  material.userData.retro = kind;
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|retro:${kind}${share ? `:own${share.id}` : ''}`;
  return material;
}

/** what a material returns of a vehicle's lamps (`retroreflective`), or undefined */
export function retroOf(material: Material): Retro | undefined {
  return registry.get(material);
}

const values = { sheet: new THREE.Vector3(), lens: new THREE.Vector3() };
const kindNode = (kind: RetroKind): N =>
  (uniform(values[kind]) as N).setGroup(renderGroup).onRenderUpdate(() => {
    const k = RETRO[kind];
    values[kind].set(k.gain * RETRO.level, 1 / Math.max(k.width, 1e-5), k.cap);
  });
/** per kind: gain, 1 / width, cap */
const uKind = { sheet: kindNode('sheet'), lens: kindNode('lens') };

/**
 * The share of a matt surface's light that comes back towards the eye, besides its own: `toLight` and `toEye` unit
 * directions from the surface, `normal` its normal (all in one space).
 */
export function retroFactor(kind: RetroKind, toLight: N, toEye: N, normal: N): N {
  const k = uKind[kind];
  // (the chord between the two directions is the angle between them where it matters, and keeps its precision)
  const a: N = toLight.sub(toEye).length().mul(k.y);
  const spread: N = a.mul(a).add(1);
  const lobe: N = float(1).div(spread.mul(spread));
  // Sheeting keeps two thirds of its return 30° off square and a third at 45°, a delineator's lens three quarters
  // and a half (it is set square to the road, and met at an angle only in a bend); edge-on, and from behind, nothing.
  const square: N = normal.dot(toLight).clamp();
  const entrance: N = kind === 'lens' ? square.mul(square) : square.mul(square).mul(square);
  return lobe.mul(entrance).mul(k.x);
}

/** the light a return is worked out from (linear rgb), its brightest channel held under the kind's `cap` */
export function retroCap(kind: RetroKind, rgb: N): N {
  return capped(rgb, uKind[kind].z);
}
const capped: (rgb: N, cap: N) => N = Fn(([rgb, cap]: N[]) => {
  const top: N = rgb.x.max(rgb.y).max(rgb.z);
  return rgb.mul(cap.div(top.max(cap)));
}) as N;
