import * as THREE from 'three';
import type { GLTF, GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { sharedVehicleTextures } from './sharedTextures';

describe('images that several models carry', () => {
  it('checks the actual WebP bytes and recovers if the garage evicts a donor during loading', async () => {
    const reader = (byte: number) => {
      const plugin = sharedVehicleTextures({
        json: {
          textures: [{ sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } }],
          images: [{ name: 'side', bufferView: 0 }],
          samplers: [{ wrapS: 33071 }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
        },
        associations: new Map(),
        textureLoader: { loadAsync: async () => new THREE.Texture() },
        getDependency: async () => new Uint8Array([byte]).buffer,
        loadTextureImage: async () => new THREE.Texture(),
      } as unknown as GLTFParser, /^side$/);
      return { texture: plugin.loadTexture!(0)!, finish: plugin.afterRoot! };
    };
    const first = reader(1);
    const source = await first.texture;
    expect(await reader(2).texture).not.toBe(source);
    const next = reader(1);
    const copy = await next.texture;
    expect(copy).toBe(source);
    copy.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ map: copy, emissiveMap: copy });
    const scene = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    source.dispose();
    await next.finish({ scene } as GLTF);
    expect(material.map).not.toBe(source);
    expect(material.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(material.emissiveMap).toBe(material.map);
    // The parser which requested the image first can also be the last one to finish.
    const other = new THREE.MeshStandardMaterial({ map: source });
    const otherScene = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), other));
    await first.finish({ scene: otherScene } as GLTF);
    expect(other.map).toBe(material.map);
    material.map!.dispose();
  });
});
