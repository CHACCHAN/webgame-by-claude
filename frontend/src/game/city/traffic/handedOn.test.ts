import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { lights } from 'three/tsl';
import { WebGPURenderer, WGSLNodeBuilder } from 'three/webgpu';
import { expect, it } from 'vitest';
import { cityLightFrom } from '../../render/cityLight';
import { LightAtlas } from '../../render/lightAtlas';
import { makeProbe } from '../../render/reflectionProbe';
import { temporalTargets } from '../../render/temporalTargets';
import { readFleet } from './fleetFile';
import { FleetView } from './fleetView';

/**
 * WebGPU promises a fragment shader sixteen things from the vertices; with a seventeenth nothing is drawn on a machine that has no more, and the
 * cards we look with have twenty-eight. (12-26: a varying made anew at every set-up of a node stood nineteen times in here, most of them read by nobody.)
 * The game's own lights and the side a face is seen from are not in this count: hence fourteen.
 */
it('the vehicles near by hand no more on to their pixels than every WebGPU machine takes', async () => {
  await MeshoptDecoder.ready;
  makeProbe(new THREE.Group());
  cityLightFrom(new LightAtlas());
  const fleet = readFleet(new Uint8Array(gunzipSync(readFileSync(new URL('../../../../public/models/traffic/fleet.bin', import.meta.url)))), MeshoptDecoder);
  const view = new FleetView({ fleet, atlas: { width: 8, height: 8 } as never }, Array.from({ length: 64 }, () => new THREE.Vector4()), true);
  // (only the shaders' text is made: no card is asked)
  const renderer = new WebGPURenderer({ canvas: { width: 1, height: 1 } as HTMLCanvasElement }), target = new THREE.RenderTarget(8, 8, { count: 3 });
  target.textures.forEach((t, i) => (t.name = ['output', 'velocity', 'reactive'][i]));
  renderer.hasFeature = () => false;
  renderer.setMRT(temporalTargets() as never);
  renderer.getRenderTarget = () => target as never;
  const handed = (view.group.children as THREE.Mesh[]).map((mesh) => {
    const b = new WGSLNodeBuilder(mesh, renderer) as WGSLNodeBuilder & { context: { material: THREE.Material }; build(): void; fragmentShader: string };
    Object.assign(b, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightsNode: lights([new THREE.DirectionalLight()]), getUniformBufferLimit: () => 65536 });
    b.context.material = mesh.material as THREE.Material;
    b.build();
    const main = /fn main\(([\s\S]*?)\)\s*->/.exec(b.fragmentShader)![1], n = main.match(/@location\(|@builtin\(\s*front_facing/g)!.length;
    // (the images in paint and panes are gathered along their own motion: without that this counts another shader)
    expect((mesh.material as THREE.Material).userData.mirrors, mesh.name).toBe(true);
    return `${mesh.name}: ${n <= 14 ? 'at most 14' : n}`;
  });
  expect(handed).toEqual(['traffic-near-town-fleet: at most 14', 'traffic-near-town-panes: at most 14']);
});
