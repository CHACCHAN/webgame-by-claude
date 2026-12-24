import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { MeshStandardNodeMaterial, WebGPURenderer, WGSLNodeBuilder } from 'three/webgpu';
import { float, lights, mat4, positionLocal } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { Backfires } from '../fx/Backfire';
import { jetPlume } from './jetPlume';
import { saloonLight } from './trainInterior';

// Machines that only have WebGPU's compatibility level (three.js asks for it: older phones, graphics cards under
// Direct3D 11) refuse a whole pipeline for a flat value that does not say it may come from either end of the triangle.
// One line on the console, and the thing is not drawn: too few for the change to WebGL 2.
describe('flat values from the vertices', () => {
  it('are written so that the compatibility level takes them', () => {
    const windows = new MeshStandardNodeMaterial();
    windows.emissiveNode = saloonLight(positionLocal, mat4() as never, new THREE.Texture(), float(1));
    for (const mesh of [new Backfires().mesh, jetPlume(new THREE.Vector3(), 0.4, {} as never), new THREE.Mesh(new THREE.BoxGeometry(), windows)]) {
      const renderer = new WebGPURenderer({ canvas: { addEventListener() {}, style: {} } as never });
      renderer.hasFeature = () => false;
      const builder = new WGSLNodeBuilder(mesh, renderer) as WGSLNodeBuilder & { context: { material: THREE.Material }; build(): void; vertexShader: string; fragmentShader: string };
      Object.assign(builder, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightsNode: lights([]) });
      builder.context.material = mesh.material as THREE.Material;
      builder.build();
      for (const code of [builder.vertexShader, builder.fragmentShader]) {
        const flat = code.match(/@interpolate\(\s*flat[^)]*\)/g) ?? [];
        expect(flat.length).toBeGreaterThan(0);
        expect(flat.filter((f) => !f.includes('either'))).toEqual([]);
      }
    }
  });

  it('say so wherever the game asks for one', () => {
    const src = join(__dirname, '..'), asked: string[] = [];
    for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
      if (!f.endsWith('.ts') || f.endsWith('.test.ts')) continue;
      for (const [call] of readFileSync(join(src, f), 'utf8').matchAll(/setInterpolation\([^)]*\)/g)) if (!/'either'/.test(call)) asked.push(`${f}: ${call}`);
    }
    expect(asked).toEqual([]);
  });
});
