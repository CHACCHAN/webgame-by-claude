import type { WebGPURenderer } from 'three/webgpu';
import { isRenderTable } from './renderTable';

/** three.js' `NodeUniformBuffer`: what a built shader binds a uniform array as */
interface Binding {
  isNodeUniformBuffer?: boolean;
  nodeUniform?: object;
  groupNode: { version: number };
  buffer: Float32Array;
  byteLength: number;
  updateRanges: unknown[];
  addUpdateRange(start: number, count: number): void;
  clearUpdateRanges(): void;
}
/** what a backend keeps of a binding: the buffer on the card (WebGPU, WebGL 2) */
interface Kept {
  buffer?: object;
  bufferGPU?: object;
}
interface Backend {
  isWebGPUBackend?: boolean;
  get(b: Binding): Kept;
  delete(b: Binding): void;
  createUniformBuffer(b: Binding): void;
  updateBinding(b: Binding): void;
  destroyUniformBuffer(b: Binding): void;
}
interface One {
  kept: Kept;
  bytes: number;
  /** the group's version it was looked at for, and what lies on the card */
  version: number;
  sent: Float32Array | null;
}

/** numbers alike between two changed places that are sent along rather than begun anew after (each is a call) */
const BRIDGE = 128;

/** which stretches of `now` are not what they were in `was` ([start, count], in numbers); `was` is brought up to date */
export function changed(now: Float32Array, was: Float32Array): [number, number][] {
  const out: [number, number][] = [];
  let from = -1, last = -1;
  for (let i = 0; i < now.length; i++) {
    if (now[i] === was[i]) continue;
    was[i] = now[i];
    if (from >= 0 && i - last > BRIDGE) out.push([from, last + 1 - from]), (from = i);
    else if (from < 0) from = i;
    last = i;
  }
  if (from >= 0) out.push([from, last + 1 - from]);
  return out;
}

/**
 * One buffer on the card for each table all shaders share (`renderTable`), and only what has changed in it is sent. three.js 0.186 makes
 * a buffer for every shader's bind group that names the array, and sends each of them whole for every picture: with the tables of one
 * kind in one array of 16 kB that was 34 times a frame in the town and 44 on a mountain road, 540 and 700 kB, a third of a
 * millisecond of the page's time and as much again of the browser's (12-30).
 *
 * The buffer stays for the renderer's life, as the table does for the page's. On a three.js update: the three methods of the backends this
 * takes over, `NodeManager.updateGroup` (a group's `version` goes up once per picture, after the arrays were written) and the names under
 * which the backends keep a buffer (`Kept`).
 */
export function oneBufferPerTable(renderer: WebGPURenderer) {
  const backend = (renderer as unknown as { backend: Backend }).backend;
  if ([backend.get, backend.delete, backend.createUniformBuffer, backend.updateBinding, backend.destroyUniformBuffer].some((f) => typeof f !== 'function')) return;
  const { createUniformBuffer: create, updateBinding: send, destroyUniformBuffer: destroy } = backend;
  const ones = new WeakMap<object, One>();
  const tableOf = (b: Binding) => (b.isNodeUniformBuffer && b.nodeUniform && isRenderTable(b.nodeUniform) ? b.nodeUniform : null);
  /** the table's buffer, if `b` is bound to it */
  const oneOf = (b: Binding): One | undefined => {
    const table = tableOf(b), one = table ? ones.get(table) : undefined;
    if (!one) return undefined;
    const { buffer, bufferGPU } = backend.get(b);
    return buffer === one.kept.buffer && bufferGPU === one.kept.bufferGPU ? one : undefined;
  };

  backend.createUniformBuffer = function (b) {
    const table = tableOf(b), one = table && ones.get(table);
    if (one && one.bytes === b.byteLength) {
      Object.assign(this.get(b), one.kept);
      return;
    }
    create.call(this, b);
    if (!table || one) return;
    const { buffer, bufferGPU } = this.get(b), kept: Kept = buffer ? { buffer } : bufferGPU ? { bufferGPU } : {};
    // (a backend that keeps it under another name: all as three.js has it)
    if (buffer || bufferGPU) ones.set(table, { kept, bytes: b.byteLength, version: NaN, sent: null });
  };

  backend.updateBinding = function (b) {
    const one = oneOf(b);
    if (!one) return send.call(this, b);
    const { version } = b.groupNode;
    if (one.version === version) return;
    one.version = version;
    const now = b.buffer;
    if (!one.sent || one.sent.length !== now.length) {
      one.sent = now.slice();
      return send.call(this, b);
    }
    const parts = changed(now, one.sent);
    if (!parts.length) return;
    // (WebGL 2 gets a new buffer with every whole one that is sent; written in part it could have to wait for the picture before)
    if (this.isWebGPUBackend) for (const [start, count] of parts) b.addUpdateRange(start, count);
    send.call(this, b);
    b.clearUpdateRanges();
  };

  backend.destroyUniformBuffer = function (b) {
    if (oneOf(b)) this.delete(b);
    else destroy.call(this, b);
  };
}
