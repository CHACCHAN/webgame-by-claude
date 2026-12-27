import type { Node, TextureNode } from 'three/webgpu';
import { Fn, exp2, frameId, hash, luminance, max, screenCoordinate, screenSize, screenUV, sRGBTransferEOTF, sRGBTransferOETF, uniform, vec2, vec3, vec4 } from 'three/tsl';

/**
 * What the camera itself leaves on the picture, as a good modern lens and sensor do after the camera's own
 * corrections (12-16; until then 6 px of colour fringes in the corners, 2.3 stops of vignette, grain laid on the
 * mid-tones, so that a dawn sky was mottled and the blacks were left clean). All live (`game.lens`), shared by
 * every pipeline the renderer builds.
 */
export const LENS = {
  /**
   * Lateral colour: red is drawn larger and blue smaller than green by this share of the distance from the middle
   * of the frame. 0.00045 puts red and blue a pixel apart in the corners of a 1080-line frame (two at 4K: the same
   * look at every size), and nothing in the middle.
   */
  fringe: uniform(0.00045),
  /**
   * The light a corner loses, in stops, falling off with the square of the distance from the middle (a lens's own
   * cos⁴ fall-off after the camera's correction leaves a third to half a stop). Applied to the scene's light before
   * the tone mapping, as an exposure: a lamp burnt out in a corner stays white. 0.35 comes out at 0.36–0.45 stops
   * in the corners of the finished picture (the grade's contrast steepens it a little).
   */
  vignette: uniform(0.35),
  /**
   * Sensor noise, of the luminance only: the noise of a pixel is `grain` × the square root of its light
   * (display-linear), as photon noise goes: it vanishes in black, is finest in the light, and in display values it
   * is largest in the dark tones (a night exposure) and about a code value in a bright sky.
   */
  grain: uniform(0.008),
  /**
   * Dither before the picture becomes 8 bits, in code values: triangular noise of ±`dither` (1: the steps of a dark
   * sky or fog gradient are broken up, the mean is kept). The same pattern every frame (a still picture stays the
   * same picture), from an integer hash (no pattern of its own).
   */
  dither: uniform(1),
};

/**
 * The bloom (three.js' `BloomNode`, fed the scene's light): the light over `threshold` (a soft knee `smooth` wide)
 * glows, summed over five blur levels from half the output's size down to 1/32; `radius` 0 weights the levels
 * 1 … 0.2 from the finest, 1 the other way round (the weights sum to 3 either way). Shared by every pipeline, live
 * (`game.bloom`). Until 12-16 a pixel over the threshold glowed with all its light (three.js' own first step) and
 * the coarse levels weighed most (`radius` 0.6): a lit road line, a guard rail or a pole under a lamp glowed like
 * neon, and a bright dawn sky laid a veil of up to 20 code values over the dark hillside beside it. Now only the
 * excess glows (`overThreshold`) and the fine levels weigh most: the lamp heads, headlamps and the sun keep their
 * halo, what they light does not veil the dark (strength unchanged: no halo gets stronger).
 * `broad` (12-26): an excess of so much light glows with half of itself, a smaller one with less, a far greater one whole. What
 * is a little brighter than white is broad (a shop's window, a dawn's sky) and its glow adds up over all of it: by night it lay as
 * a white veil over whoever stood before the window; a lamp's lens and the sun are small and many times as bright, their halo stays.
 * `most` (12-26): no excess glows with more than about this. The sun is 40, but its highlight on a window pane is hundreds of times white.
 */
export const BLOOM = { strength: uniform(0.3), radius: uniform(0.3), threshold: uniform(0.85), smooth: uniform(0.25), broad: uniform(1.5), most: uniform(20) };

/**
 * The bloom's first step (`BloomNode.highPassFn`): of a pixel's light only what is over `threshold` glows, with a
 * soft knee `smoothWidth` wide on either side of it (quadratic, as most renderers' prefilters).
 */
export const overThreshold = Fn(({ input, threshold, smoothWidth }: { input: Node<'vec4'>; threshold: Node<'float'>; smoothWidth: Node<'float'> }) => {
  const light = luminance(input.rgb);
  const soft = light.sub(threshold).add(smoothWidth).clamp(0, smoothWidth.mul(2));
  const knee = soft.mul(soft).div(smoothWidth.mul(4).add(1e-5));
  const over = max(knee, light.sub(threshold)).toVar();
  const most = over.div(over.div(BLOOM.most).pow(2).add(1).sqrt());
  return input.mul(most.mul(over.div(over.add(BLOOM.broad).max(1e-4))).div(light.max(1e-4)));
});

/** a pixel's own number (the same every frame), for the hash */
const pixelSeed = () => screenCoordinate.x.toUint().add(screenCoordinate.y.toUint().mul(65536));

/** triangular noise in −1 … 1 from two hashes of `seed` and the one after it (σ = 1/√6) */
const triangle = (seed: Node<'uint'>) => hash(seed).add(hash(seed.add(1))).sub(1);

/**
 * `lit` (the scene's light, linear, before the tone mapping) with the corners' fall-off: in stops, `vignette` at
 * the corners, by the square of the distance from the middle measured on the frame as it is (not stretched to a
 * square: a lens is round).
 */
export function vignetted(lit: Node<'vec4'>): Node<'vec4'> {
  return Fn(() => {
    const aspect = screenSize.x.div(screenSize.y);
    const p = screenUV.sub(0.5).mul(vec2(aspect, 1));
    // (the half diagonal: 1 in the corners)
    const r2 = p.dot(p).div(aspect.mul(aspect).add(1).mul(0.25));
    return vec4(lit.rgb.mul(exp2(LENS.vignette.mul(r2).negate())), lit.a);
  })();
}

/**
 * The last thing before the canvas: `picture` (display-encoded, at the output's size) with, where asked, the lens's
 * lateral colour (`fringe`: the picture as a texture, red and blue read from it a little out and in) and the
 * sensor's grain (`grain`), then the dither for the 8-bit output (always: every quality, both backends, with or
 * without the upscaler).
 */
export function finish(picture: Node<'vec4'>, o: { fringe?: TextureNode | null; grain?: boolean }): Node<'vec4'> {
  return Fn(() => {
    let col: Node<'vec3'> = picture.rgb;
    if (o.fringe) {
      const tex = o.fringe;
      const from = screenUV.sub(0.5);
      col = vec3(tex.sample(from.mul(LENS.fringe.oneMinus()).add(0.5)).r, tex.sample(screenUV).g, tex.sample(from.mul(LENS.fringe.add(1)).add(0.5)).b);
    }
    if (o.grain) {
      // (on the light the picture stands for, as a sensor's noise is: display-linear)
      const lin = (sRGBTransferEOTF(col) as unknown as Node<'vec3'>).toVar();
      const light = luminance(lin).max(1e-6);
      // triangular noise brought to σ 1, a share of the pixel's light: σ = grain · √light, the colour kept
      const n = triangle(pixelSeed().bitXor(frameId.mul(16777619)).mul(2)).mul(2.449);
      const share = n.mul(LENS.grain).div(light.sqrt()).clamp(-0.5, 0.5);
      col = sRGBTransferOETF(lin.mul(share.add(1))) as unknown as Node<'vec3'>;
    }
    // ±1 code value, triangular; a pixel at black stays black (the noise fades out within the last code value)
    const d = triangle(pixelSeed().mul(2).add(1540483477)).mul(LENS.dither).div(255);
    const out = col.saturate().toVar();
    return vec4(out.add(out.mul(255).min(1).mul(d)), 1);
  })();
}
