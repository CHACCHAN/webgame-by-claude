import { MeshLambertNodeMaterial, MeshPhysicalNodeMaterial, MeshSSSNodeMaterial, PhongLightingModel, type Node, type PhysicalLightingModel } from 'three/webgpu';
import { float, normalView, positionViewDirection, specularColorBlended, specularF90, vec3 } from 'three/tsl';
import type { Vec3 } from './tslNoise';

// PhysicalLightingModel.direct in three r186 passes F90 = 1 to BRDF_GGX.
// Even at zero specularIntensity, dry blades shine in a low sun like water.
// Our soil and leaves are uncoated dielectrics with IOR 1.5, white specular
// colour and metalness 0. Evaluate the full lobe (F0 = ((1.5-1)/(1.5+1))²)
// and scale the direct reflection once, after all the lights. The diffuse
// term and indirect light already use the weighted specularColor / F90.
// Recheck with tools/light-checks.cjs when upgrading three.
/** A dielectric's gloss has no colour (`specularColorNode`): one number for every light instead of three. One node for all: a shader's key names it. */
export const WHITE_GLOSS = vec3(1);

function weightDirectReflection<T extends PhysicalLightingModel>(model: T) {
  const start = model.start;
  model.start = function (builder) {
    specularColorBlended.assign(vec3(0.04));
    start.call(this, builder);
    const context = builder.context as unknown as { reflectedLight: { directSpecular: Vec3 } };
    context.reflectedLight.directSpecular.mulAssign(specularF90);
  };
  return model;
}

export class SoilMaterial extends MeshPhysicalNodeMaterial {
  static override get type() { return 'SoilMaterial'; }
  override specularColorNode: Node | null = WHITE_GLOSS;
  override setupLightingModel() { return weightDirectReflection(super.setupLightingModel()); }
}

export class LeafMaterial extends MeshSSSNodeMaterial {
  static override get type() { return 'LeafMaterial'; }
  override specularColorNode: Node | null = WHITE_GLOSS;
  override setupLightingModel() { return weightDirectReflection(super.setupLightingModel()); }
}

/** Lambert, and the light that comes through from behind: `MeshSSSNodeMaterial`'s term with the numbers `LeafMaterial` is given. */
class ThinLeafModel extends PhongLightingModel {
  /** (`coatGlint.ts` `LightReads`) */
  constructor(readonly reads: Node[]) { super(false); }
  override direct(...args: Parameters<PhongLightingModel['direct']>) {
    const [{ lightDirection, lightColor, reflectedLight }, builder] = args, { throughNode } = builder.material as unknown as ThinLeafMaterial;
    const half = (lightDirection as unknown as Vec3).add(normalView.mul(0.4)).normalize();
    const behind = positionViewDirection.dot(half.negate()).saturate().pow(3);
    (reflectedLight.directDiffuse as unknown as Vec3).addAssign((throughNode as Vec3).mul(lightColor as unknown as Vec3).mul(behind));
    super.direct(...args);
  }
}

/** Leaves on a card from further off: no shine of their own, but they glow against the light as `LeafMaterial`'s do. */
export class ThinLeafMaterial extends MeshLambertNodeMaterial {
  static override get type() { return 'ThinLeafMaterial'; }
  /** what comes through of a light straight behind */
  throughNode: Node = float(0);
  override setupLightingModel() { return new ThinLeafModel([this.throughNode]); }
}
