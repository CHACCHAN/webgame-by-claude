import { describe, expect, it } from 'vitest';
import { Texture } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { bindCurrentTextures } from './threeFixes';

// Exercise three's installed clone, initial upload and shared-group paths. These
// internal classes have no type declarations. Only the GPU backend is a stub.
const internal = (path: string) => import(/* @vite-ignore */ `three/src/renderers/common/${path}.js`);

describe('reusing shaders after a vehicle is evicted', () => {
  it('uploads the current texture and sampler once, leaving a live group alone', async () => {
    const [{ default: Bindings }, { default: NodeSampler }, { NodeSampledTexture }] = await Promise.all([
      internal('Bindings'), internal('nodes/NodeSampler'), internal('nodes/NodeSampledTexture'),
    ]);
    const released = new Texture();
    const current = new Texture();
    const next = new Texture();
    const node = { value: released };
    const cached = [new NodeSampler('paint', node, {}), new NodeSampledTexture('paint', node, {})];
    const group = () => ({ bindings: cached.map(b => b.clone()) });
    const uploads: Texture[] = [];
    const textures = {
      updateTexture: (texture: Texture) => uploads.push(texture),
      updateSampler: (sampler: { texture: Texture }) => uploads.push(sampler.texture),
    };
    const manager = new Bindings({ createBindings() {} }, {}, textures, {}, {}, {});
    bindCurrentTextures({ _bindings: manager } as unknown as WebGPURenderer);

    node.value = current;
    const first = group();
    manager._createBindings([first]);
    expect(uploads).toEqual([current, current]);
    node.value = next;
    const second = group();
    manager._createBindings([first, second]);
    expect(uploads).toEqual([current, current, next, next]);
    for (const binding of first.bindings) expect(binding.texture).toBe(current);
    for (const binding of second.bindings) expect(binding.texture).toBe(next);
  });
});
