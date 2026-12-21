import * as THREE from 'three';
import { GLSLNodeBuilder, WGSLNodeBuilder, WebGPURenderer } from 'three/webgpu';
import { lights } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { BAY, PLATEAU } from '../track/landforms';
import type { HeightGrid, TerrainData } from '../track/terrain';
import { gridGeometry } from './TrackScenery';
import { lowGround } from './lowGround';

const grid: HeightGrid = {
  x0: -4, z0: 0, cell: 4, nx: 3, nz: 2, heights: new Float32Array([24, 25, 27, 23, 23, 25]),
  roadDist: new Float32Array(6).fill(12), edgeDist: new Float32Array([-2, 1, 6, -2, 1, 6]),
};
const terrain: TerrainData = {
  near: grid, far: grid, heightAt: () => 0, roadDistAt: () => Infinity, landform: BAY,
};

describe('low ground', () => {
  it('keeps the cut geometry and packs gravel by the graded edge, independently of road width', () => {
    const plain = gridGeometry(grid, terrain, true);
    const low = gridGeometry(grid, terrain, true, 'low');
    expect(low.index!.array).toEqual(plain.index!.array);
    for (const key of ['position', 'normal']) expect(low.attributes[key].array).toEqual(plain.attributes[key].array);
    expect(Object.keys(low.attributes).sort()).toEqual(['color', 'normal', 'position']);
    const { color } = low.attributes;
    expect(color.normalized).toBe(true);
    expect(color.array.byteLength).toBe(4 * grid.heights.length);
    expect(color.getW(0)).toBe(1);
    expect(color.getW(2)).toBe(0);
    // On the motorway the verge ribbons carry the gravel, not the whole formation.
    expect(gridGeometry(grid, { ...terrain, landform: PLATEAU }, true, 'low').attributes.color.getW(0)).toBe(0);
    expect(gridGeometry(grid, terrain, false, 'low').attributes.color.getW(0)).toBe(0);
  });

  it('shares one mipped tile within the course and only its pixels across courses', () => {
    const { near, far } = lowGround();
    const other = lowGround(true).near;
    expect(near.map).toBe(far.map);
    expect(near.map).not.toBe(other.map);
    const first = near.map as THREE.DataTexture, second = other.map as THREE.DataTexture;
    expect(first.image.data).toBe(second.image.data);
    expect(first.image.data?.byteLength).toBe(128 * 128 * 4);
    expect(near.map!.generateMipmaps).toBe(true);
    expect(near.normalMap).toBeNull();
  });

  for (const gl of [false, true]) it(`samples the cut with two projected gradients in ${gl ? 'GLSL' : 'WGSL'}`, () => {
    const renderer = new WebGPURenderer({ forceWebGL: gl, canvas: { width: 1, height: 1 } as HTMLCanvasElement });
    renderer.hasFeature = () => false;
    const geo = gridGeometry(grid, terrain, true, 'low');
    const Builder = gl ? GLSLNodeBuilder : WGSLNodeBuilder;
    const { near, far } = lowGround();
    for (const material of [near, far, lowGround(true).near]) {
      const b = new Builder(new THREE.Mesh(geo, material), renderer) as InstanceType<typeof Builder> & {
        context: { material: THREE.Material };
        uniforms: { fragment: { name: string; node: { value?: unknown } }[] };
        build(): void;
        fragmentShader: string;
      };
      Object.assign(b, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightsNode: lights([new THREE.DirectionalLight()]) });
      b.context.material = material;
      b.build();
      const reads = [...b.fragmentShader.matchAll(/\b(texture(?:Sample)?(?:Grad)?)\(\s*(\w+),/g)]
        .filter(([, , name]) => b.uniforms.fragment.find(u => u.name === name)?.node.value === material.map);
      expect(reads).toHaveLength(material === near ? 2 : 1);
      expect(reads.every(([, fn]) => fn.endsWith('Grad') === (material === near))).toBe(true);
    }
  });
});
