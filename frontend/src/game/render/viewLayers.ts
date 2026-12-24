// Layer zero is visible to all three cameras (not to the reflection probe's). Each of the other masks describes
// exactly one set of passes so that a per-view instance list has one writer.
export const SHADOW_LAYER = 1; // sun or moon only
export const CASTER_LAYER = 2; // both shadow maps
export const BEAM_LAYER = 3; // headlight or garage shadow only
export const PICTURE_LAYER = 4; // the scene, never a shadow pass
export const REFLECTION_LAYER = 5; // the reflection probe's pictures only (`reflectionProbe.ts`)
