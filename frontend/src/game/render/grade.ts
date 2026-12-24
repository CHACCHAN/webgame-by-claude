import * as THREE from 'three';
import { Fn, luminance, mix, uniform, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * The look laid over the tone-mapped picture. AgX keeps a lamp's colour up to white and rolls the highlights off
 * softly, but leaves the picture flat with lifted blacks; the grade gives the contrast back (an S-curve that keeps
 * black and white where they are), sets the saturation and tints the shadows and the highlights apart (cool
 * shadows, warm lights: the split a night of sodium lamps asks for). Set per time of day by `Environment`.
 */
export interface Grade {
  /** steepness of the S-curve around mid-grey (1 = none) */
  contrast: number;
  /** 1 = as tone-mapped */
  saturation: number;
  /** added to the shadows / the highlights (display values, small) */
  shadows: THREE.ColorRepresentation;
  highlights: THREE.ColorRepresentation;
}

const contrast = uniform(1), saturation = uniform(1);
const shadows = uniform(new THREE.Color(0, 0, 0)), highlights = uniform(new THREE.Color(0, 0, 0));

export function setGrade(g: Grade, look: Look = LOOKS[0]) {
  contrast.value = g.contrast * look.contrast;
  saturation.value = g.saturation * look.saturation;
  // (the tints are display values as written, not colours to convert)
  shadows.value.set(g.shadows).convertLinearToSRGB();
  highlights.value.set(g.highlights).convertLinearToSRGB();
  // (a black and white print has none of its own)
  if (!look.saturation) shadows.value.setScalar(0), highlights.value.setScalar(0);
  for (const [tint, by] of [[shadows.value, look.shadows], [highlights.value, look.highlights]] as const) (tint.r += by[0]), (tint.g += by[1]), (tint.b += by[2]);
}

/** A photograph's look (the photo mode): what it does to the time of day's grade. */
export interface Look {
  id: string;
  /** factors */
  contrast: number;
  saturation: number;
  /** added to the shadows and to the highlights (display values: red, green, blue) */
  shadows: readonly [number, number, number];
  highlights: readonly [number, number, number];
}
const NONE = [0, 0, 0] as const;
export const LOOKS: readonly Look[] = [
  { id: 'plain', contrast: 1, saturation: 1, shadows: NONE, highlights: NONE },
  { id: 'vivid', contrast: 1.1, saturation: 1.35, shadows: NONE, highlights: NONE },
  { id: 'faded', contrast: 0.86, saturation: 0.72, shadows: [0.05, 0.05, 0.058], highlights: [-0.02, -0.022, -0.035] },
  { id: 'warm', contrast: 1.02, saturation: 1.05, shadows: [0.012, 0.004, -0.008], highlights: [0.045, 0.012, -0.06] },
  { id: 'cool', contrast: 1.04, saturation: 0.92, shadows: [-0.012, 0.004, 0.03], highlights: [-0.05, 0, 0.035] },
  { id: 'mono', contrast: 1.18, saturation: 0, shadows: NONE, highlights: NONE },
];

/** `input` (the displayed, sRGB-encoded picture) with the grade */
export function graded(input: Node<'vec4'>): Node<'vec4'> {
  return Fn(() => {
    const c = input.rgb.saturate();
    // x^k / (x^k + (1 - x)^k): steeper through the middle, 0 and 1 stay (the bases are clamped: no NaN)
    const up = c.max(1e-5).pow(contrast), down = c.oneMinus().max(1e-5).pow(contrast);
    const curved = up.div(up.add(down));
    const y = luminance(curved);
    const coloured = mix(y, curved, saturation);
    const dark = y.oneMinus().pow2(), light = y.pow2();
    return vec4(coloured.add(shadows.mul(dark)).add(highlights.mul(light)).saturate(), input.a);
  })();
}
