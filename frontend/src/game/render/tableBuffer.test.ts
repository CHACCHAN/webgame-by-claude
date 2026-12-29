import { Vector4 } from 'three';
import { uniformArray } from 'three/tsl';
import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { renderTable } from './renderTable';
import { changed, oneBufferPerTable } from './tableBuffer';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** a backend that keeps what it was sent, as three.js' WebGPU one does it */
function card(webgpu = true) {
  const data = new Map<object, N>(), log: [object, number, number][] = [], name = webgpu ? 'buffer' : 'bufferGPU';
  const backend = {
    isWebGPUBackend: webgpu,
    get: (b: object) => data.get(b) ?? (data.set(b, {}), data.get(b)),
    delete: (b: object) => data.delete(b),
    createUniformBuffer(b: N) {
      this.get(b)[name] ??= { holds: new Float32Array(b.byteLength / 4), freed: false };
    },
    updateBinding(b: N) {
      const to = this.get(b)[name];
      for (const { start, count } of b.updateRanges.length ? b.updateRanges : [{ start: 0, count: b.buffer.length }]) to.holds.set(b.buffer.subarray(start, start + count), start), log.push([to, start, count]);
    },
    destroyUniformBuffer(b: N) {
      this.get(b)[name].freed = true;
      this.delete(b);
    },
  };
  oneBufferPerTable({ backend } as unknown as WebGPURenderer);
  return { backend, log, of: (b: object) => data.get(b)?.[name] };
}
const group = { version: 0 };
/** what a shader binds the array `node` as */
const bound = (node: N): N => ({
  isNodeUniformBuffer: true, nodeUniform: node, groupNode: group, updateRanges: [] as unknown[],
  get buffer() { return node.value; },
  get byteLength() { return node.value.byteLength; },
  addUpdateRange(start: number, count: number) { this.updateRanges.push({ start, count }); },
  clearUpdateRanges() { this.updateRanges.length = 0; },
});
/** three.js fills an array's numbers when a shader is built, and before each picture */
const fill = (node: N) => ((node.value ??= new Float32Array(node.array.length * 4)), node.array.forEach((v: Vector4, i: number) => v.toArray(node.value, i * 4)), group.version++);

describe('one buffer for a table all shaders share', () => {
  for (const webgpu of [true, false]) it(`is made once, sent once a picture and only when something in it changed (${webgpu ? 'WebGPU' : 'WebGL 2'})`, () => {
    const mine = [new Vector4(1, 2, 3, 4), new Vector4(5, 6, 7, 8)], node: N = (renderTable(mine).element(0) as N).node, { backend, log, of } = card(webgpu);
    fill(node);
    const a = bound(node), b = bound(node);
    backend.createUniformBuffer(a), backend.createUniformBuffer(b);
    expect(of(b)).toBe(of(a));
    const draw = () => (backend.updateBinding(a), backend.updateBinding(b));
    draw();
    expect(log.length).toBe(1);
    expect([...of(a).holds]).toEqual([...node.value]);
    fill(node), draw();
    expect(log.length).toBe(1);
    mine[1].y = 60;
    fill(node), draw();
    expect(log.length).toBe(2);
    expect([...of(b).holds]).toEqual([...node.value]);
    if (webgpu) expect(log[1][2]).toBe(1);
    expect(a.updateRanges.length + b.updateRanges.length).toBe(0);
    // (a shader that goes takes nothing from the others; one that comes finds the table as it is, and three.js may have given the array new memory)
    backend.destroyUniformBuffer(a);
    expect(of(b).freed).toBe(false);
    const c = bound(node);
    node.value = node.value.slice();
    backend.createUniformBuffer(c);
    mine[0].x = 9;
    fill(node), backend.updateBinding(c);
    expect(of(c)).toBe(of(b));
    expect([...of(b).holds]).toEqual([...node.value]);
  });

  it('leaves every other array to three.js', () => {
    const node: N = uniformArray([new Vector4(1, 0, 0, 0)], 'vec4'), { backend, log, of } = card();
    fill(node);
    const a = bound(node), b = bound(node);
    backend.createUniformBuffer(a), backend.createUniformBuffer(b);
    expect(of(b)).not.toBe(of(a));
    backend.updateBinding(a), backend.updateBinding(a);
    expect(log.length).toBe(2);
    const buffer = of(a);
    backend.destroyUniformBuffer(a);
    expect(buffer.freed).toBe(true);
  });

  it('sends what lies close together as one', () => {
    const was = new Float32Array(1000), now = was.slice();
    expect(changed(now, was)).toEqual([]);
    now[3] = now[90] = now[600] = 1;
    expect(changed(now, was)).toEqual([[3, 88], [600, 1]]);
    expect(changed(now, was)).toEqual([]);
  });
});
