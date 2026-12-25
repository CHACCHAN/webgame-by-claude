import { fract, renderGroup, screenCoordinate, uniform } from 'three/tsl';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** goes on from frame to frame while the frames are gathered over time, so that they average the grain; stands still else */
const beat: N = (uniform(0) as N).setGroup(renderGroup);

/**
 * A number 0 … 1 from pixel to pixel of the scene pass, evenly spread among neighbours (interleaved gradient noise):
 * for few samples of something wide (a soft shadow's edge, a rough mirror image) that would show as so many copies
 * of an edge if every pixel took the same ones. Only the pass' anti-aliasing over time makes it smooth: where there is
 * none (SMAA), take a fixed pattern with enough samples instead.
 */
export const grain = (cell?: N): N => {
  const p: N = (cell ? (screenCoordinate as N).xy.div(cell) : (screenCoordinate as N).xy).floor();
  return fract(fract(p.x.mul(0.06711056).add(p.y.mul(0.00583715))).mul(52.9829189).add(beat));
};

/** 1 while the frames are gathered over time (the grain moves), 0 else: what is dithered only where nobody sees the dither */
export const gathering: N = (uniform(0) as N).setGroup(renderGroup);

/** Once a frame, before the scene is drawn; `gathered`: its frames are averaged over time. */
export function nextGrain(gathered: boolean) {
  gathering.value = gathered ? 1 : 0;
  if (gathered) beat.value = (beat.value + 0.618034) % 1;
}
