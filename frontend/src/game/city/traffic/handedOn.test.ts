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
import { RECORD, ROOM } from './record';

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

it('draws a distant cab roof without an empty glass draw or shifting the next car’s panes', async () => {
  await MeshoptDecoder.ready;
  const fleet = readFleet(new Uint8Array(gunzipSync(readFileSync(new URL('../../../../public/models/traffic/fleet.bin', import.meta.url)))), MeshoptDecoder);
  const view = new FleetView({ fleet, atlas: { width: 8, height: 8 } as never }, Array.from({ length: 64 }, () => new THREE.Vector4()), true);
  const kind = (name: string) => fleet.head.kinds.findIndex((k) => k.id === name);
  const record = (id: number) => new Float32Array(ROOM).fill(id);
  type Batch = THREE.Mesh & { _multiDrawCount: number; _multiDrawCounts: Int32Array; _multiDrawStarts: Int32Array };
  const [solid, panes] = view.group.children as Batch[];
  const drawn = (mesh: Batch) => Array.from({ length: mesh._multiDrawCount }, (_, i) => {
    expect(mesh._multiDrawCounts[i]).toBeGreaterThan(0);
    return [mesh.geometry.getAttribute(RECORD[0]).getX(i), mesh._multiDrawStarts[i] / 4, mesh._multiDrawCounts[i]];
  });
  try {
    view.begin();
    view.lamp(kind('taxi'), record(11));
    view.add(kind('suv'), 1, record(22));
    view.lamp(kind('cab'), record(33));
    view.add(kind('bus'), 0, record(44));
    view.commit();
    const suv = fleet.ranges[kind('suv')][1], bus = fleet.ranges[kind('bus')][0];
    expect(drawn(panes)).toEqual([[22, suv.first + suv.count - suv.panes, suv.panes], [44, bus.first + bus.count - bus.panes, bus.panes]]);
    const taxi = fleet.ranges[kind('taxi')][2], cab = fleet.ranges[kind('cab')][2];
    expect(drawn(solid).sort(([a], [b]) => a - b)).toEqual([
      [11, taxi.first, taxi.count], [22, suv.first, suv.count - suv.panes],
      [33, cab.first, cab.count], [44, bus.first, bus.count - bus.panes],
    ]);
    view.begin();
    view.lamp(kind('cab'), record(55));
    view.commit();
    expect(panes.visible).toBe(false);
    expect(drawn(solid).map(([id]) => id)).toEqual([55]);
    view.begin();
    view.commit();
    expect(solid.visible || panes.visible).toBe(false);
  } finally {
    view.dispose();
  }
});
