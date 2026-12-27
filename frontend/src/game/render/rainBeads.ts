import { Fn, If, abs, cameraViewMatrix, cameraWorldMatrix, clamp, dot, float, materialClearcoat, materialClearcoatNormal, materialClearcoatRoughness, max, mix, modelScale, modelWorldMatrix, normalLocal, normalize, positionLocal, smoothstep, texture, vec3, vec4 } from 'three/tsl';
import type { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { panelPixel } from './paintFlakes';
import { wiped } from './wipers';
import { weatherTexture } from './weatherTextures';
import { wetness } from './weather';

// The period in metres on the panel, independent of whether the mesh has a UV.
const PERIOD = 0.115;
/** how much of what lies on a level panel stays on an upright one: there a drop runs as soon as it is large */
const UPRIGHT = 0.5;
/** slope 0 in the picture's first two channels */
const HALF: N = vec3(128 / 255, 128 / 255, 0);

/** what the rain falls on: `fine` with the probe's image in it, `pane` the same with a wipers' field; else `plain` */
export type Rained = 'plain' | 'fine' | 'pane';
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * `fine`, `pane` (the vehicles mirror what is round them: `carSurface.ts`): a bead of a millimetre or three is bent into the coat's normal only as
 * far as a pixel is smaller than it. From further away a pixel holds several and the clear paint between them. The mean of their slopes
 * is no slope of anything: it tore the street's image into rags, as if the paint were frozen. There the paint keeps its image, and what the
 * beads take of it (`drops`: how much of the pixel they cover) shows everything round the car at once, a haze that is grained, not even.
 */
function buildFilm(kind: Rained) {
  const fine = kind !== 'plain';
  const beads = weatherTexture('beads');
  // Projection in the mesh's own frame. Many panels have no UVs, and quantised GLBs carry the scale
  // that undoes the quantisation on the node. Moving or rotating a vehicle must not move its drops.
  const wet: N = Fn(() => {
    const n = materialClearcoatNormal.toVar();
    const modified: N = vec4(n, 0).toVar(), single: N = fine ? smoothstep(0.0028, 0.0009, panelPixel()).toVar() : float(1);
    If(wetness.greaterThan(0), () => {
      const p = positionLocal.mul(modelScale).div(PERIOD).toVar();
      const weight = abs(normalLocal).pow(6);
      const w = weight.div(max(dot(weight, vec3(1)), 0.001)).toVar();
      const at = (uv: N, share: N): N => (texture(beads, uv).rgb as N).sub(HALF).mul(share).toVar();
      const x = at(p.zy, w.x), y = at(p.xz, w.y), z = at(p.xy, w.z);
      // (what fell since the last stroke stays)
      const left: N = (kind === 'pane' ? wiped().mul(-0.9).add(1) : float(1)).toVar();
      if (fine) left.mulAssign(mix(float(UPRIGHT), 1, w.y));
      const slope = vec3(y.x.add(z.x), x.y.add(z.y), x.x.add(y.y));
      // (not `modelViewMatrix`: that is one variable of the whole shader, worked out where it is first asked for. Asked
      // for in here it stayed zero in dry weather, and with it the motion vector of all paint, glass and trim was
      // NaN: no anti-aliasing over time on any car, 12-24)
      const change = cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(slope.div(modelScale.max(1e-6)), 0))).xyz;
      // (a bead is a cap: its mean height over the place it covers is half its height)
      const bent: N = normalize(n.add(change.sub(n.mul(dot(n, change))).mul(wetness.mul(0.46).mul(single).mul(left))));
      modified.assign(vec4(bent, clamp(x.z.add(y.z).add(z.z).mul(2), 0, 1).mul(wetness).mul(left)));
    });
    return modified;
  })().toVar();
  return {
    normal: wet.xyz,
    drops: wet.w,
    coat: mix(materialClearcoat, float(1), wetness.mul(0.62)),
    // A wet matte finish gains a broad reflection. A polished surface still has small ripples.
    rough: mix(materialClearcoatRoughness, materialClearcoatRoughness.mul(0.22).add(fine ? 0.05 : 0.07), wetness),
  };
}

const films = new Map<Rained, ReturnType<typeof buildFilm>>();
const film = (kind: Rained) => {
  if (!films.has(kind)) films.set(kind, buildFilm(kind));
  return films.get(kind)!;
};

/** the way the panel faces (world), and how much of the pixel is under drops (ask before any `If`; not for `plain`) */
export const drops = (kind: Rained): N => vec4(film(kind).normal.transformDirection(cameraWorldMatrix), film(kind).drops);

export function rainOnCoat(m: MeshPhysicalNodeMaterial, kind: Rained = 'plain') {
  const { normal, coat, rough } = film(kind);
  m.clearcoatNormalNode = normal;
  m.clearcoatNode = coat;
  m.clearcoatRoughnessNode = rough;
}
