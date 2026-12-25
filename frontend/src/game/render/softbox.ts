import * as THREE from 'three';
import { Fn, If, abs, dot, exp, float, max, renderGroup, smoothstep, uniform, vec3 } from 'three/tsl';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What a photographer hangs over a car: two long strips of soft light, one to each side of it. Where vehicles are shown (the
 * garage, the waiting room) the light over them (`LightRig.showroom`) is such a pair in every clear coat, on every quality: a line of
 * light along each shoulder that ends softly, the roof and the bonnet dark between. As a point it was a white spot.
 * Nothing of them stands in the scene; what they light on the ground is the spot's own cone.
 */
export const softbox = {
  /** their middle (world) and how bright they are, 0 = none; set each frame (`LightRig.beams`) */
  at: new THREE.Vector4(0, 6, 0, 0),
  /** half their length, half their width, how far to the side they hang: shares of their height over the ground */
  long: 0.62,
  wide: 0.075,
  aside: 0.3,
  level: 5,
};
const at: N = (uniform(softbox.at) as N).setGroup(renderGroup);
const WARM = [1, 0.95, 0.88] as const;

/** … seen from `P` along `D` (world); `axis`: the vehicle's length; `height`: of `P` over the ground (m); `blur`: the coat's own, a share */
export const softboxes = Fn(([P, D, axis, height, blur]: N[]) => {
  const out: N = vec3(0).toVar(), from: N = P.toVar(), way: N = D.toVar(), along: N = axis.toVar(), up: N = float(height).toVar(), soft: N = float(blur).toVar();
  If(at.w.greaterThan(0).and(way.y.greaterThan(0.03)), () => {
    const t: N = at.y.sub(from.y).div(way.y).toVar(), hung: N = max(at.y.sub(from.y).add(up), 1).toVar();
    // (in shares of the height they hang at: the waiting room's are as much larger as they are higher)
    const hit: N = from.add(way.mul(t)).sub(at.xyz).div(hung).toVar();
    const x: N = hit.x.mul(along.z).sub(hit.z.mul(along.x)), z: N = dot(hit, along), edge: N = soft.add(0.02).toVar();
    const across: N = abs(abs(x).sub(softbox.aside)).toVar();
    const strip: N = smoothstep(edge.add(softbox.wide), max(float(softbox.wide).sub(edge), 0), across).mul(smoothstep(softbox.long + 0.16, softbox.long - 0.22, abs(z)));
    // (the lamp is behind the middle of the cloth; and a faint light round it, from the cloth's frame)
    out.assign(vec3(...WARM).mul(at.w).mul(strip.mul(exp(across.div(softbox.wide).pow(2).mul(-0.5))).add(exp(across.mul(-9)).mul(0.03).mul(smoothstep(1.1, 0.4, abs(z))))).mul(step01(t)));
  });
  return out;
}) as unknown as (P: N, D: N, axis: N, height: N, blur: N) => N;
const step01 = (t: N): N => smoothstep(0, 0.2, t);
