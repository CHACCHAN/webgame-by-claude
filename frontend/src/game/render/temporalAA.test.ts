import * as THREE from 'three';
import { lights, texture, uv, vec4 } from 'three/tsl';
import { NodeMaterial, WebGPURenderer, WGSLNodeBuilder, type TextureNode } from 'three/webgpu';
import { expect, it } from 'vitest';
import { TemporalAA } from './temporalAA';

// The blur and focus passes on ultra sample the TAA resolve as a texture in their own shaders.
it('restores RGB light from a single sample without a chained WGSL swizzle', () => {
  const renderer = new WebGPURenderer({ canvas: { width: 1, height: 1 } as HTMLCanvasElement });
  renderer.hasFeature = () => false;
  const camera = new THREE.PerspectiveCamera(), input = texture(new THREE.Texture()) as unknown as TextureNode;
  const taa = new TemporalAA(input, input, input, input, camera);
  const material = new NodeMaterial();
  material.fragmentNode = vec4(taa.light(texture(taa.picture), uv()), 1);
  const builder = new WGSLNodeBuilder(new THREE.Mesh(new THREE.PlaneGeometry(), material), renderer) as WGSLNodeBuilder & {
    context: { material: THREE.Material }; build(): void; fragmentShader: string;
  };
  Object.assign(builder, { scene: new THREE.Scene(), camera, lightsNode: lights([]) });
  builder.context.material = material;
  builder.build();
  expect(builder.fragmentShader.match(/\btextureSample\(/g)).toHaveLength(1);
  expect(builder.fragmentShader.match(/\.[xyzw]{2,4}\.[xyzw]{1,4}\b/g)).toBeNull();
  taa.dispose();
});
