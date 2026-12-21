import { describe, expect, it } from 'vitest';
import { Texture } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { bindCurrentTextures, compileHeldScene } from './threeFixes';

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

describe('a WebGPU course compile behind the loading screen', () => {
  function gate() {
    let finish!: () => void, fail!: (reason: unknown) => void;
    const job = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
    return { finish, fail, job };
  }

  function scene() {
    const driver: ReturnType<typeof gate>[] = [];
    const objects: object[] = [];
    class Backend {
      isWebGPUBackend = true;
      createRenderPipeline(_o: object, waits?: Promise<unknown>[] | null) {
        if (!waits) return;
        const p = gate();
        driver.push(p);
        waits.push(p.job);
      }
    }
    const backend = new Backend();
    const nodes = {
      getForRenderCacheKey: (o: { key: string }) => o.key,
      getForRenderAsync(o: object) {
        objects.push(o);
        return Promise.resolve();
      },
    };
    const renderer = { backend, _nodes: nodes } as unknown as WebGPURenderer;
    const submit = () => {
      const jobs: Promise<unknown>[] = [];
      backend.createRenderPipeline({}, jobs);
      return jobs;
    };
    return { renderer, backend, nodes, submit, driver, objects };
  }

  it('bounds deferred work, preserves synchronous calls and waits for the last job', async () => {
    const { renderer, backend, nodes, submit, driver } = scene();
    const get = nodes.getForRenderAsync;
    let finished = false;
    const result = compileHeldScene(renderer, async () => {
      backend.createRenderPipeline({}, null);
      expect(driver).toHaveLength(0);
      for (let i = 0; i < 16; i++) expect(submit()).toHaveLength(0);
      const ordinary = submit();
      expect(ordinary).toEqual([driver[16].job]);
      driver[16].finish();
      await Promise.all(ordinary);
      driver[1].finish();
      await Promise.resolve();
      expect(submit()).toHaveLength(0);
    }).then(() => { finished = true; });
    await new Promise(r => setTimeout(r, 0));
    expect(driver).toHaveLength(18);
    expect(finished).toBe(false);
    for (const p of driver) p.finish();
    await result;
    expect(nodes.getForRenderAsync).toBe(get);
    expect(Object.hasOwn(backend, 'createRenderPipeline')).toBe(false);
    expect(submit()).toHaveLength(1);
    driver.at(-1)!.finish();
  });

  it('waits only on the same shader, still registering every render object', async () => {
    const { renderer, nodes, objects } = scene();
    const a = { key: 'body' }, b = { key: 'body' }, c = { key: 'glass' };
    await compileHeldScene(renderer, async () => {
      const tasks = [a, b, c].map(o => nodes.getForRenderAsync(o));
      expect(objects).toEqual([a, c]);
      await Promise.all(tasks);
    });
    expect(objects).toHaveLength(3);
    expect(objects[2]).toBe(b);
  });

  it('propagates a rejected driver job only after the others settle', async () => {
    const { renderer, submit, driver } = scene();
    let failed = false;
    const result = compileHeldScene(renderer, async () => {
      submit();
      submit();
      driver[0].fail(Error('pipeline'));
    }).catch((e: Error) => { failed = true; return e.message; });
    await new Promise(r => setTimeout(r, 0));
    expect(failed).toBe(false);
    driver[1].finish();
    expect(await result).toBe('pipeline');
  });

  it('leaves WebGL and synchronous creation alone', async () => {
    const { renderer, backend, nodes, submit, driver } = scene();
    const create = backend.createRenderPipeline, get = nodes.getForRenderAsync;
    backend.isWebGPUBackend = false;
    await compileHeldScene(renderer, async () => {
      expect(backend.createRenderPipeline).toBe(create);
      expect(nodes.getForRenderAsync).toBe(get);
      expect(submit()).toHaveLength(1);
      driver[0].finish();
    });
  });
});
