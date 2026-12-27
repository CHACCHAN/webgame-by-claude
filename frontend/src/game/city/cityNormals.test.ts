import * as THREE from 'three';
import { lights } from 'three/tsl';
import { WebGPURenderer, WGSLNodeBuilder } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { cityLightFrom } from '../render/cityLight';
import { LightAtlas } from '../render/lightAtlas';
import { makeProbe } from '../render/reflectionProbe';
import { facadeMaterial } from './facade';
import { groundMaterial } from './surfaces';

vi.mock('./glyphs', () => ({ roadGlyphs: () => new THREE.Texture() }));

// Chromium 153's Tint fails to lower consecutive swizzles of a writable vector.
// Exercise the material builders even when the machine running the tests has no GPU.
it.each([0, 3])('reads the normal from the packed city surface directly at detail %i', (detail) => {
  makeProbe(new THREE.Group());
  cityLightFrom(new LightAtlas());
  const renderer = new WebGPURenderer({ canvas: { width: 1, height: 1 } as HTMLCanvasElement });
  renderer.hasFeature = () => false;
  const geometry = new THREE.PlaneGeometry();
  for (const attr of ['wall', 'face', 'grid', 'tile', 'area', 'at']) {
    const size = attr === 'at' ? 2 : 4;
    geometry.setAttribute(attr, new THREE.BufferAttribute(new Float32Array(4 * size), size));
  }
  for (const material of [groundMaterial(detail, false), facadeMaterial({ near: true, rooms: new THREE.Texture(), detail })]) {
    const builder = new WGSLNodeBuilder(new THREE.Mesh(geometry, material), renderer) as WGSLNodeBuilder & {
      context: { material: THREE.Material }; build(): void; fragmentShader: string;
    };
    Object.assign(builder, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightsNode: lights([new THREE.DirectionalLight()]), getUniformBufferLimit: () => 65536 });
    builder.context.material = material;
    builder.build();
    expect(builder.fragmentShader).toContain(material.name === 'city-ground' ? 'cityGround' : 'cityWall');
    expect.soft(builder.fragmentShader.match(/\b(?:cityWall|cityGround)\s*\[\s*\d+u?\s*\]\.xy\.[xy]\b/g), material.name).toBeNull();
  }
}, 30000);
