import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { Upscaler } from '@pmndrs/upscaler';
import { qualityProfile } from '../../store/settings';
import { RenderHost, type RenderOptions } from './RenderHost';

const low: RenderOptions = { ...qualityProfile('low', 1), upscale: false, renderScale: 1, sharpness: 0 };
const spatial = { ...low, upscale: true, renderScale: 2 / 3 };
const high = { ...low, ...qualityProfile('high', 1) };

function makeHost(compileAsync = () => Promise.resolve()) {
  vi.stubGlobal('Image', class {}); // SMAA's inline area/search images
  const renderer = {
    backend: {}, shadowMap: {}, compileAsync, setRenderTarget() {}, setMRT() {}, setAnimationLoop() {}, dispose() {},
  };
  const host = Reflect.construct(RenderHost, [renderer, {}, low]) as RenderHost;
  Object.assign(host, { resize() {} });
  host['buildPipeline']();
  return host;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('releases every r186 pass target once, including the implicit FSR input and intermediate RTTs', () => {
  const dispose = vi.spyOn(THREE.RenderTarget.prototype, 'dispose');
  const host = makeHost();
  const initial = host['scenePass'].renderTarget;
  host.configure(low);
  expect(dispose).not.toHaveBeenCalled();
  host.configure(spatial);
  expect(dispose).toHaveBeenCalledOnce();
  expect(dispose.mock.instances[0] === initial).toBe(true);
  host.configure(high);
  expect(dispose).toHaveBeenCalledTimes(1 + 4);
  host.configure(low);
  // scene, AO x3, volume x3, motion x2, bloom x11, SMAA input + 3
  expect(dispose).toHaveBeenCalledTimes(1 + 4 + 24);
  host.configure({ ...low, renderScale: 0.5 }); // inactive
  expect(dispose).toHaveBeenCalledTimes(1 + 4 + 24);
  host.dispose();
  // the last scene target, and the light meter's four (tiles, blocks, this exposure and the last), kept for the renderer's life
  expect(dispose).toHaveBeenCalledTimes(1 + 4 + 24 + 1 + 4);
  expect(new Set(dispose.mock.instances).size).toBe(1 + 4 + 24 + 1 + 4);
});

it.each([false, true])('finishes the current compile before replacing its target (reject = %s)', async (fail) => {
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  const host = makeHost(async () => {
    await gate;
    if (fail) throw Error('test failure');
  });
  const original = host['scenePass'].renderTarget;
  const disposed = vi.fn();
  original.addEventListener('dispose', disposed);
  const compiling = host.precompile();
  await Promise.resolve();
  host.configure(high);
  host.configure(spatial);
  expect(host['scenePass'].renderTarget === original).toBe(true);
  expect(disposed).not.toHaveBeenCalled();
  finish();
  if (fail) await expect(compiling).rejects.toThrow('test failure');
  else await compiling;
  expect(disposed).toHaveBeenCalledOnce();
  expect(host['options']).toBe(spatial);
  host.dispose();
});

it('keeps the target while another compile lane is still using it after a rejection', async () => {
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  let lane = 0;
  const host = makeHost(() => ++lane === 1 ? Promise.reject(Error('first lane')) : gate);
  Object.assign(host, { lanes: () => [new THREE.Group(), new THREE.Group()] });
  const disposed = vi.fn();
  host['scenePass'].renderTarget.addEventListener('dispose', disposed);
  const result = host.precompile(true).catch((e: Error) => e.message);
  await Promise.resolve();
  host.configure(spatial);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(lane).toBe(2);
  expect(disposed).not.toHaveBeenCalled();
  finish();
  expect(await result).toBe('first lane');
  expect(disposed).toHaveBeenCalledOnce();
  host.dispose();
});

it('drains held WebGPU jobs after a lane throws, before replacing a target', async () => {
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  const create = vi.fn((_o: object, jobs: Promise<void>[]) => { jobs.push(gate); });
  const backend = { isWebGPUBackend: true, createRenderPipeline: create };
  const host = makeHost(async () => {
    const waits: Promise<void>[] = [];
    backend.createRenderPipeline({}, waits);
    await Promise.all(waits);
    throw Error('bad lane');
  });
  Object.assign(host.renderer, { backend, _nodes: { getForRenderCacheKey: () => 0, getForRenderAsync: async () => {} } });
  Object.assign(host, { lanes: () => [new THREE.Group()] });
  const disposed = vi.fn();
  host['scenePass'].renderTarget.addEventListener('dispose', disposed);
  const result = host.precompile(true).catch((e: Error) => e.message);
  await Promise.resolve();
  host.configure(high);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(create).toHaveBeenCalledOnce();
  // The lane has already failed and restored its hooks. The GPU still owns the target.
  expect(backend.createRenderPipeline).toBe(create);
  expect(disposed).not.toHaveBeenCalled();
  finish();
  expect(await result).toBe('bad lane');
  expect(disposed).toHaveBeenCalledOnce();
  host.dispose();
});

it('detaches before shutdown and skips the next queued compile', async () => {
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  const compile = vi.fn(() => gate);
  const host = makeHost(compile);
  const disposed = vi.fn();
  host['scenePass'].renderTarget.addEventListener('dispose', disposed);
  const first = host.precompile();
  const queued = host.precompile();
  await Promise.resolve();
  host.dispose();
  expect(disposed).not.toHaveBeenCalled();
  finish();
  await Promise.all([first, queued]);
  expect(compile).toHaveBeenCalledOnce();
  expect(disposed).toHaveBeenCalledOnce();
});

it('gives the scene the same outputs whichever way its frames are gathered, or three.js builds every shader again', () => {
  vi.stubGlobal('Image', class {});
  vi.spyOn(Upscaler, 'isSupported').mockReturnValue(true);
  const ultra: RenderOptions = { ...low, ...qualityProfile('ultra', 1) };
  const renderer = { backend: { isWebGPUBackend: true, device: {} }, shadowMap: {}, setRenderTarget() {}, setMRT() {}, setAnimationLoop() {}, dispose() {} };
  const host = Reflect.construct(RenderHost, [renderer, {}, ultra]) as RenderHost;
  Object.assign(host, { resize() {}, width: 1280, height: 720 });
  host['buildPipeline']();
  expect(host['plan'].mode).toBe('taa');
  const outputs = host['scenePass'].getMRT();
  expect(outputs).toBeTruthy();
  // (the upscaler switched on, and a window as large as a 2560 × 1440 screen)
  host.configure({ ...ultra, upscale: true, renderScale: 0.5 });
  expect(host['plan'].mode).toBe('upscale');
  expect(host['scenePass'].getMRT() === outputs).toBe(true);
  host.configure(ultra);
  expect(host['scenePass'].getMRT() === outputs).toBe(true);
  Object.assign(host, { width: 2560, height: 1440 });
  host['buildPipeline']();
  expect(host['plan'].mode).toBe('upscale');
  expect(host['scenePass'].getMRT() === outputs).toBe(true);
  host.dispose();
});

/** a host whose frame loop is run by hand, over the part of a renderer that a frame changes */
function looped(options: RenderOptions, dpr: number) {
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('devicePixelRatio', dpr);
  let loop!: (ms: number) => void, target: unknown = null, mrt: unknown = null;
  const renderer = {
    backend: {}, shadowMap: {}, xr: { enabled: false }, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1, outputColorSpace: THREE.SRGBColorSpace, _callDepth: -1, autoClear: true, autoClearColor: true,
    setAnimationLoop: (f: typeof loop) => { loop = f; }, setPixelRatio: vi.fn(), setSize() {}, dispose() {}, render() {},
    getRenderTarget: () => target, setRenderTarget: (t: unknown) => { target = t; }, getMRT: () => mrt, setMRT: (m: unknown) => { mrt = m; },
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, getRenderObjectFunction: () => null, setRenderObjectFunction() {}, getPixelRatio: () => 1,
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor() {}, getScissorTest: () => false, setScissorTest() {}, getDrawingBufferSize: (v: THREE.Vector2) => v.set(1280, 720),
  };
  const canvas = { parentElement: { clientWidth: 1280, clientHeight: 720 } };
  const host = Reflect.construct(RenderHost, [renderer, canvas, options]) as RenderHost;
  host['resize']();
  return { host, renderer, frame: () => loop(16), state: () => [renderer.toneMapping, renderer.outputColorSpace, target, mrt, renderer._callDepth, renderer.autoClearColor, host.scene.overrideMaterial] };
}

it('goes with the screen: a CSS pixel that has become another number of its pixels', () => {
  const rule = () => qualityProfile('ultra', 1);
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  const ultra = { ...low, ...rule(), taa: false };
  const { host, renderer, frame } = looped(ultra, 1);
  host.start(() => {}, rule);
  frame();
  expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
  // (the window dragged to a screen at 200 %; what else was asked for stays)
  host.configure({ ...ultra, focus: false });
  vi.stubGlobal('window', { devicePixelRatio: 2 });
  vi.stubGlobal('devicePixelRatio', 2);
  frame();
  expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(2);
  expect(host['options'].focus).toBe(false);
  const calls = renderer.setPixelRatio.mock.calls.length;
  frame();
  expect(renderer.setPixelRatio).toHaveBeenCalledTimes(calls);
  host.dispose();
});

it('goes on after a frame that threw: the renderer is as it was before it', () => {
  const { host, renderer, frame, state } = looped(low, 1);
  host.start(() => {});
  const before = state();
  // (as three.js leaves off: its pipeline has turned the tone mapping off, the scene pass is on its way)
  const render = vi.spyOn(renderer, 'render').mockImplementationOnce(() => {
    renderer._callDepth++;
    renderer.setRenderTarget(host['scenePass'].renderTarget);
    renderer.setMRT({});
    renderer.autoClearColor = false;
    host.scene.overrideMaterial = new THREE.MeshBasicMaterial();
    throw Error('createBuffer failed');
  });
  expect(frame).toThrow('createBuffer failed');
  expect(render).toHaveBeenCalledOnce();
  expect(state()).toEqual(before);
  host.dispose();
});
