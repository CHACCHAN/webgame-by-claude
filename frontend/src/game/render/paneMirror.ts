import { Fn, If, max, vec4 } from 'three/tsl';
import { grain } from './grain';
import { probeLight, probeNear, probeTrace } from './reflectionProbe';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** a pane up to `NEAR` metres from the shown car mirrors the pictures taken from there, from `FAR` on nothing of them */
const NEAR = 24, FAR = 44;
/** the cube's level for a pane that is flat but not polished as a mirror is (half a degree) */
const FLAT = 0.6;

/**
 * What a flat pane of a house near the shown car mirrors, from the pictures taken round it for its own mirror images
 * (`reflectionProbe.ts`, quality ultra): the signs, houses, trees, people and cars across the street, where they are.
 * [light, how much of the ray it answers for] from `P` along `D` (both of the world); the rest is up to whoever asks (the
 * sky, houses thrown by dice). The ray is walked to the thing itself, so an image slides over the panes as it does in a
 * street. The shown car is not in it. Where a ray ends behind something the pictures could not look behind, half of it
 * is what stands beside that thing's outline, which goes better with a street than a hole.
 */
export const paneImage = Fn(([P, D]: N[]) => {
  const out: N = vec4(0).toVar();
  const near: N = (probeNear(P, NEAR, FAR) as N).toVar();
  If(near.greaterThan(0.01), () => {
    const found: N = (probeTrace(P, D, grain()) as N).toVar();
    out.assign(vec4(probeLight(P, D, found.x, max(found.y, FLAT)), near.mul(found.z.mul(-0.5).add(1))));
  });
  return out;
}) as unknown as (P: N, D: N) => N;
