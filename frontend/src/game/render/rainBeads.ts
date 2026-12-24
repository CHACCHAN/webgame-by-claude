import { Fn, If, abs, cameraViewMatrix, dot, float, materialClearcoat, materialClearcoatNormal, materialClearcoatRoughness, max, mix, modelScale, modelWorldMatrix, normalLocal, normalize, positionLocal, texture, vec3, vec4 } from 'three/tsl';
import type { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { weatherTexture } from './weatherTextures';
import { wetness } from './weather';

// The period in metres on the panel, independent of whether the mesh has a UV.
const PERIOD = 0.24;

function buildFilm() {
  const beads = weatherTexture('beads');
  // Projection in the mesh's own frame. Many panels have no UVs, and quantised GLBs carry the scale
  // that undoes the quantisation on the node. Moving or rotating a vehicle must not move its drops.
  const normal = Fn(() => {
    const n = materialClearcoatNormal.toVar();
    const modified = vec3(n).toVar();
    If(wetness.greaterThan(0), () => {
      const p = positionLocal.mul(modelScale).div(PERIOD).toVar();
      const weight = abs(normalLocal).pow(6);
      const w = weight.div(max(dot(weight, vec3(1)), 0.001)).toVar();
      const x = texture(beads, p.zy).rg.sub(128 / 255).mul(w.x);
      const y = texture(beads, p.xz).rg.sub(128 / 255).mul(w.y);
      const z = texture(beads, p.xy).rg.sub(128 / 255).mul(w.z);
      const slope = vec3(y.x.add(z.x), x.y.add(z.y), x.x.add(y.y));
      // (not `modelViewMatrix`: that is one variable of the whole shader, worked out where it is first asked for. Asked
      // for in here it stayed zero in dry weather, and with it the motion vector of all paint, glass and trim was
      // NaN: no anti-aliasing over time on any car, 12-24)
      const change = cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(slope.div(modelScale.max(1e-6)), 0))).xyz;
      modified.assign(normalize(n.add(change.sub(n.mul(dot(n, change))).mul(wetness.mul(0.46)))));
    });
    return modified;
  })();
  return {
    normal,
    coat: mix(materialClearcoat, float(1), wetness.mul(0.62)),
    // A wet matte finish gains a broad reflection. A polished surface still has small ripples.
    rough: mix(materialClearcoatRoughness, materialClearcoatRoughness.mul(0.22).add(0.07), wetness),
  };
}

let film: ReturnType<typeof buildFilm> | undefined;
export function rainOnCoat(m: MeshPhysicalNodeMaterial) {
  film ??= buildFilm();
  m.clearcoatNormalNode = film.normal;
  m.clearcoatNode = film.coat;
  m.clearcoatRoughnessNode = film.rough;
}
