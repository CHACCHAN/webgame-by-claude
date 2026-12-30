import { describe, expect, it } from 'vitest';
import { BoxGeometry, Color, InstancedMesh, Matrix3, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Texture, Vector4, type Material } from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, StorageBufferAttribute, WebGPURenderer, WGSLNodeBuilder } from 'three/webgpu';
import { float, instanceIndex, int, lights, renderGroup, storage, uniformArray, varying } from 'three/tsl';
import { compileHeldScene, countBuffers, forgetShaders, keepShaders, prepareBindings, withoutMetal } from './threeFixes';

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
    prepareBindings({ _bindings: manager } as unknown as WebGPURenderer);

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

describe('shaders nobody draws with any more', () => {
  it('keeps them, but for those of materials that were made for a world and went with it', async () => {
    const { default: NodeManager } = await internal('nodes/NodeManager');
    const nodes = new NodeManager({}, {});
    const renderer = { _nodes: nodes } as unknown as WebGPURenderer;
    keepShaders(renderer);
    const light = new MeshBasicMaterial();
    const draw = (key: number, material: MeshBasicMaterial, inShadowMap = false) => {
      const drawn = { isRenderObject: true, initialCacheKey: key, object: new Mesh(undefined, material), material: inShadowMap ? light : material };
      const state = nodes.nodeBuilderCache.get(key) ?? { usedTimes: 0 };
      state.usedTimes++;
      nodes.nodeBuilderCache.set(key, state);
      nodes.get(drawn).nodeBuilderState = state;
      return drawn;
    };
    const [car, street, wall] = [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial()];
    // (a street's shaders are kept while the town goes on: what is dropped and streamed in again finds them)
    for (const gone of [draw(1, car), draw(2, street), draw(3, street, true)]) nodes.delete(gone);
    expect([...nodes.nodeBuilderCache.keys()]).toEqual([1, 2, 3]);
    const again = draw(2, street), shared = draw(4, wall), other = draw(4, car);
    nodes.delete(again);
    nodes.delete(shared);
    forgetShaders(renderer, [street, wall]);
    expect([...nodes.nodeBuilderCache.keys()]).toEqual([1, 4]);
    nodes.delete(other);
    expect([...nodes.nodeBuilderCache.keys()]).toEqual([1, 4]);
  });
});

describe('node uniform uploads', () => {
  it('carries unchanged words, including padded matrices and integers, between two changes', async () => {
    const [{ default: Bindings }, { default: Group }, { NumberNodeUniform, Matrix3NodeUniform, ColorNodeUniform }] =
      await Promise.all([internal('Bindings'), internal('nodes/NodeUniformsGroup'), internal('nodes/NodeUniform')]);
    const group = new Group('render', { shared: true });
    const count = { name: 'n', type: 'int', value: -17 };
    const colour = { name: 'rgb', type: 'color', value: new Color(1, 2, 3) };
    const matrix = { name: 'basis', type: 'mat3', value: new Matrix3() };
    const mask = { name: 'mask', type: 'uint', value: 0xf1234567 };
    const scalar = { name: 'fade', type: 'float', value: 0.25 };
    const slots = [
      new NumberNodeUniform(count), new ColorNodeUniform(colour), new Matrix3NodeUniform(matrix),
      new NumberNodeUniform(mask), new NumberNodeUniform(scalar),
    ];
    for (const slot of slots) group.addUniform(slot);
    // Emulate a driver writing exactly the indicated words. The middle
    // uint would be lost if the upload copied floats numerically.
    const bytes = () => new Uint32Array(group.buffer.buffer);
    const gpu = new Uint32Array(bytes().length);
    const writes: [number, number][] = [];
    const backend = {
      createBindings() {}, createUniformBuffer() {},
      updateBinding() {
        for (const { start, count } of group.updateRanges) {
          writes.push([start, count]);
          gpu.set(bytes().subarray(start, start + count), start);
        }
      },
    };
    const manager = new Bindings(backend, { updateGroup: () => true }, {}, {}, {}, { createUniformBuffer() {} });
    prepareBindings({ _bindings: manager } as unknown as WebGPURenderer);
    const groups = [{ bindings: [group] }];
    manager._createBindings(groups);
    manager.getForRender = () => groups;
    const check = (first?: number, last = first, shared = false) => {
      writes.length = 0;
      if (shared) manager.updateSharedForRender({});
      else manager._updateBindings(groups);
      const a = slots[first ?? 0], b = slots[last ?? 0];
      expect(writes).toEqual(first === undefined ? [] : [[a.offset, b.offset + b.itemSize - a.offset]]);
      expect(gpu).toEqual(bytes());
      expect(group.updateRanges).toHaveLength(0);
    };
    check(0, 4);
    expect(gpu[slots[3].offset]).toBe(mask.value);
    check();
    colour.value.b = 0.34;
    scalar.value = 1;
    check(1, 4, true);
    count.value = -100;
    matrix.value.elements[8] = 0.078;
    check(0, 2);
    matrix.value.identity();
    check(2, 2, true);
    check();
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

describe('the shader of a mesh of instances', () => {
  it('has the same text when the mesh is made anew: its course is built again, its pipeline is not', () => {
    countBuffers();
    const renderer = new WebGPURenderer({ canvas: { width: 1, height: 1 } as HTMLCanvasElement });
    renderer.hasFeature = () => false;
    Object.assign(renderer.backend, { capabilities: { getUniformBufferLimit: () => 65536 } });
    const shaders = () => {
      const material = new MeshBasicNodeMaterial();
      // (a second list without a name, told apart from the matrices)
      material.colorNode = uniformArray<'color'>([new Color(1, 0, 0), new Color(0, 1, 0)], 'color').element(int(instanceIndex.mod(2)));
      const mesh = new InstancedMesh(new BoxGeometry(), material, 3);
      const builder = new WGSLNodeBuilder(mesh, renderer) as InstanceType<typeof WGSLNodeBuilder> & { context: { material: Material }; build(): void; vertexShader: string; fragmentShader: string };
      Object.assign(builder, { scene: new Scene(), camera: new PerspectiveCamera(), lightsNode: lights([]) });
      builder.context.material = material;
      builder.build();
      return [builder.vertexShader, builder.fragmentShader];
    };
    const [first, again] = [shaders(), shaders()];
    expect(again).toEqual(first);
    const lists = [...first.join('\n').matchAll(/var<uniform> (\w*Buffer_\w+) : /g)].map((m) => m[1]);
    expect(new Set(lists).size).toBe(2);
    expect(first[0]).toMatch(/mat4x4<f32>, 3/);
  });
  it('… nor when what it reads lies in storage buffers, as the parts on the town\'s houses do', () => {
    countBuffers();
    const renderer = new WebGPURenderer({ canvas: { width: 1, height: 1 } as HTMLCanvasElement });
    renderer.hasFeature = () => false;
    Object.assign(renderer.backend, { capabilities: { getUniformBufferLimit: () => 65536 } });
    const shaders = () => {
      const material = new MeshBasicNodeMaterial(), list = (n: number) => storage(new StorageBufferAttribute(n, 4), 'vec4', n).toReadOnly();
      material.colorNode = list(8).element(instanceIndex).add(list(4).element(int(1))).xyz;
      const builder = new WGSLNodeBuilder(new Mesh(new BoxGeometry(), material), renderer) as InstanceType<typeof WGSLNodeBuilder> & { context: { material: Material }; build(): void; vertexShader: string; fragmentShader: string };
      Object.assign(builder, { scene: new Scene(), camera: new PerspectiveCamera(), lightsNode: lights([]) });
      builder.context.material = material;
      builder.build();
      return [builder.vertexShader, builder.fragmentShader];
    };
    const [first, again] = [shaders(), shaders()];
    expect(again).toEqual(first);
    expect(new Set([...first.join('\n').matchAll(/var<storage, read> (\w+) : /g)].map((m) => m[1])).size).toBe(2);
  });
  it('and a compute pass made anew has its pipeline by what it says', () => {
    const inner = { _pipelines: { _releasePipeline() {}, _releaseProgram() {}, _getComputeCacheKey: (n: { id: number }, s: { id: number }) => `${n.id},${s.id}` } };
    keepShaders(inner as unknown as WebGPURenderer);
    const { _getComputeCacheKey: key } = inner._pipelines;
    expect(key({ id: 1 }, { id: 7 })).toBe(key({ id: 2 }, { id: 7 }));
    expect(key({ id: 1 }, { id: 7 })).not.toBe(key({ id: 1 }, { id: 8 }));
  });

  it('a table all shaders share may be read in every stage, whoever is built first', () => {
    countBuffers();
    const renderer = new WebGPURenderer({ canvas: { width: 1, height: 1 } as HTMLCanvasElement });
    renderer.hasFeature = () => false;
    Object.assign(renderer.backend, { capabilities: { getUniformBufferLimit: () => 65536 } });
    const table = uniformArray<'vec4'>([new Vector4(1, 0, 0, 1)], 'vec4').setGroup(renderGroup);
    const own = uniformArray<'vec4'>([new Vector4(1, 0, 0, 1)], 'vec4');
    const material = new MeshBasicNodeMaterial();
    // (the rain's way: its light is worked out at the corners)
    material.colorNode = varying(table.element(int(0)).add(own.element(int(0))));
    const builder = new WGSLNodeBuilder(new Mesh(new BoxGeometry(), material), renderer) as InstanceType<typeof WGSLNodeBuilder> & {
      context: { material: Material }; build(): void; getBindings(): { name: string; bindings: { nodeUniform?: object; visibility: number }[] }[];
    };
    Object.assign(builder, { scene: new Scene(), camera: new PerspectiveCamera(), lightsNode: lights([]) });
    builder.context.material = material;
    builder.build();
    const seen = (node: object) => builder.getBindings().flatMap((g) => g.bindings).filter((b) => b.nodeUniform === node).map((b) => b.visibility);
    expect(seen(table)).toEqual([7]);
    expect(seen(own)).toEqual([1]); // (its own: only where it is read)
  });
});

describe('a surface without any metal', () => {
  const shaderOf = (material: MeshStandardNodeMaterial) => {
    const renderer = new WebGPURenderer({ canvas: { width: 1, height: 1 } as HTMLCanvasElement });
    renderer.hasFeature = () => false;
    Object.assign(renderer.backend, { capabilities: { getUniformBufferLimit: () => 65536 } });
    const builder = new WGSLNodeBuilder(new Mesh(new BoxGeometry(), material), renderer) as InstanceType<typeof WGSLNodeBuilder> & { context: { material: Material }; build(): void; fragmentShader: string };
    Object.assign(builder, { scene: new Scene(), camera: new PerspectiveCamera(), lightsNode: lights([]) });
    builder.context.material = material;
    builder.build();
    return /\bMetalness = (.*);/.exec(builder.fragmentShader)?.[1];
  };
  const made = (metalness: number) => Object.assign(new MeshStandardNodeMaterial(), { metalness });

  it('says so in its shader, once it is told to, and nothing of that stays in the material', () => {
    expect(shaderOf(made(0))).toMatch(/nodeUniform/);
    withoutMetal();
    withoutMetal();
    const plain = made(0), iron = made(0.4);
    expect(shaderOf(plain)).toBe('0.0');
    expect(plain.metalnessNode).toBeNull();
    expect(shaderOf(iron)).toMatch(/nodeUniform/);
    // (a map's share of nothing is nothing, too, but a node of the material's own is whatever it says)
    const own = made(0);
    own.metalnessNode = float(0.7);
    expect(shaderOf(own)).toBe('0.7');
  });

  it('never shares a shader with one that has some (three.js\' own key)', async () => {
    const { default: RenderObject } = await internal('RenderObject');
    const key = (m: Material) => RenderObject.prototype.getMaterialCacheKey.call({ object: { receiveShadow: true }, material: m, renderer: { backend: { isWebGPUBackend: true } }, clippingContextCacheKey: '', context: { id: 0 } });
    expect(key(made(0))).toBe(key(made(0)));
    expect(key(made(0.3))).toBe(key(made(0.4)));
    expect(key(made(0))).not.toBe(key(made(0.4)));
  });
});
