import type { Node } from 'three/webgpu';
import { Fn, log2, mat3, max, mix, sRGBTransferOETF, toneMappingExposure, uniform, vec3, vec4 } from 'three/tsl';

/**
 * The film: how the scene's light becomes the picture's. AgX (Troy Sobotka's, as in three.js and Blender) with two things a
 * camera does otherwise, measured on photographs of streets by night and of roads by day beside our own (12-25):
 *
 * - **the light half is opened.** AgX gives white six and a half stops over the middle grey, and mid-grey to light only 36
 *   code values a stop; a camera's picture has 45 to 50, and its lamps, signs and skies stand at 250 and more on 1 to 6 % of the
 *   frame where ours had a tenth of that: the town by night was an even grey-brown and its signs looked printed. The
 *   curve gets `open` · c⁴ · (1 − c) on top: nothing changes below a stop under the middle (the owner's night), what is
 *   bright gets there sooner, and white stays white.
 * - **colours keep to themselves longer.** AgX mixes the three channels before the curve so that what is too bright turns white
 *   softly; at full strength a tail lamp at four times white was salmon and a red sign pink. `mix` of that mixing is left (and
 *   `back` of its undoing): red goes red, orange-red, then pale.
 *
 * `open` goes with the time of day (`Environment.ts` `METERING`: over 1, by day, white is reached half a stop before the end, as a
 * camera clips it).
 * All live (`game.tone`), shared by every pipeline the renderer builds. `open` 0, `mix` 1, `back` 1 is three.js' AgX.
 */
export const TONE = { open: uniform(0.9), mix: uniform(0.5), back: uniform(0.3) };

// (column by column, as three.js has them: Rec. 709 to Rec. 2020 and back, AgX' mixing and its undoing)
const TO_WIDE = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
const FROM_WIDE = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
const INSET = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
const OUTSET = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
type N = Node<'vec3'>;
const LEAST = -12.47393, MOST = 4.026069;

/** `lit` (the scene's light, linear) under the renderer's exposure, as a displayed picture (sRGB-encoded, 0 … 1) */
export function developed(lit: Node<'vec4'>): Node<'vec4'> {
  return Fn(() => {
    const wide = (TO_WIDE.mul(lit.rgb.mul(toneMappingExposure as unknown as Node<'float'>)) as unknown as N).toVar();
    const mixed = max(mix(wide, INSET.mul(wide) as unknown as N, TONE.mix), vec3(1e-10));
    const x = log2(mixed).sub(LEAST).div(MOST - LEAST).saturate().toVar();
    const x2 = x.mul(x).toVar(), x4 = x2.mul(x2).toVar();
    // (Benjamin Wrensch's fit of AgX' curve, as three.js has it)
    const s = x4.mul(x2).mul(15.5).sub(x4.mul(x).mul(40.14)).add(x4.mul(31.96)).sub(x2.mul(x).mul(6.868)).add(x2.mul(0.4298)).add(x.mul(0.1191)).sub(0.00232).toVar();
    const c = mix(s, OUTSET.mul(s) as unknown as N, TONE.back).saturate().toVar();
    const c2 = c.mul(c).toVar();
    const opened = c.add(c2.mul(c2).mul(c.oneMinus()).mul(TONE.open)).min(1);
    return vec4(sRGBTransferOETF((FROM_WIDE.mul(opened.pow(vec3(2.2))) as unknown as N).saturate()) as unknown as N, lit.a);
  })();
}
