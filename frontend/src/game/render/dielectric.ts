import { MeshPhysicalNodeMaterial, MeshSSSNodeMaterial, type PhysicalLightingModel } from 'three/webgpu';
import { specularColorBlended, specularF90, vec3 } from 'three/tsl';
import type { Vec3 } from './tslNoise';

// PhysicalLightingModel.direct in three r186 passes F90 = 1 to BRDF_GGX.
// Even at zero specularIntensity, dry blades shine in a low sun like water.
// Our soil and leaves are uncoated dielectrics with IOR 1.5, white specular
// colour and metalness 0. Evaluate the full lobe (F0 = ((1.5-1)/(1.5+1))²)
// and scale the direct reflection once, after all the lights. The diffuse
// term and indirect light already use the weighted specularColor / F90.
// Recheck with tools/light-checks.cjs when upgrading three.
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
  override setupLightingModel() { return weightDirectReflection(super.setupLightingModel()); }
}

export class LeafMaterial extends MeshSSSNodeMaterial {
  static override get type() { return 'LeafMaterial'; }
  override setupLightingModel() { return weightDirectReflection(super.setupLightingModel()); }
}
