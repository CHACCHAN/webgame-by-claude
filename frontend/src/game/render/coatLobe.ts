import { dot, float } from 'three/tsl';
import type { Float, Vec3 } from './tslNoise';

/**
 * A vehicle's clear coat has a preferred axis on its sides and roof. On
 * an end panel the length axis projects to zero. Keep the projection
 * unnormalised so that the lobe smoothly becomes circular there.
 *
 * Water beads bend the mirror direction. They must not rotate the
 * underlying panel's grain. Project the panel axis into the perturbed
 * tangent plane only after establishing it on the dry surface.
 */
export function coatLobe(axis: Vec3, panel: Vec3, normal: Vec3, along: Float, wide: Float, glow: Float) {
  const grain = axis.sub(panel.mul(dot(panel, axis))).toVar();
  const t = grain.sub(normal.mul(dot(normal, grain))).toVar();
  const t2 = dot(t, t).toVar(), wide2 = wide.mul(wide).toVar();

  return (half: Vec3, across: Float) => {
    // GGX with squared widths b² and a² = b² + delta |t|². Evaluate
    // the inverse ellipse without a division by |t|. The broad glow
    // lobe uses the same ellipse with both widths scaled by wide.
    const b2 = across.mul(across).toVar();
    const delta = along.mul(across.mul(2).add(along)).toVar();
    const a2 = b2.add(delta.mul(t2)).toVar();
    const ht = dot(half, t).toVar(), hn = dot(half, normal).toVar();
    const hn2 = hn.mul(hn).toVar();
    const radial = hn2.oneMinus().sub(ht.mul(ht).mul(delta).div(a2)).max(0).div(b2).toVar();
    const q = radial.add(hn2).toVar(), halo = radial.div(wide2).add(hn2).toVar();
    return float(1).sub(glow).div(q.mul(q)).add(glow.div(halo.mul(halo).mul(wide2)))
      .div(a2.sqrt().mul(across).mul(Math.PI));
  };
}
