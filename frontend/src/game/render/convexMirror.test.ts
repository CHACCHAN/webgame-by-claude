import * as THREE from 'three';
import { GLSLNodeBuilder, WebGPURenderer, WGSLNodeBuilder } from 'three/webgpu';
import { lights } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { BarrierSurvey } from './barrierReflection';
import { bendAtlas, mirrorMaterial } from './convexMirror';
import { curveMirrorSpots } from './TrackScenery';

const track = new Track(COURSES['oboro-downhill'].design);
const spots = curveMirrorSpots(track);
const flat = { heightAt: () => -10000 };
const empty = { trees: [], lamps: [], barriers: new BarrierSurvey() };

describe('convex mirror landscape', () => {
  it('stops reflected rays on a flat lane at the geometric range even just beside the mirror', () => {
    // The eye is just inside the verge, 3.14 m above a straight road. With a fixed
    // height, range in the horizontal plane is height / tan(angle below the horizon).
    const lane = {
      length: 400, headingAt: () => 0, widthAt: () => 10,
      pointAt: (s: number, lateral = 0) => new THREE.Vector3(-lateral, 0, s),
    };
    const spot = { s: 160, lateral: 6.2, yaw: 0, position: new THREE.Vector3(-6.2, 0, 159.8) };
    const { data, width, height } = bendAtlas(lane, flat, [spot], empty);
    for (const x of [width / 4, width / 2]) {
      for (const j of [46, 52, 61, 68, 74]) {
        const sine = (j + 0.5) * 1.4 / height - 0.5;
        const range = 3.14 * Math.sqrt(1 - sine * sine) / sine;
        const a = data[(j * width + x) * 4 + 3];
        expect(a).toBe(Math.round(255 * (1 - range / 96)));
      }
    }
  });

  it('follows the shoulder even without hills and occludes the interior of the lane', () => {
    const { data, frames, width, height } = bendAtlas(track, flat, spots, empty);
    expect(frames).toHaveLength(spots.length);
    const rows = height / spots.length;
    for (const [tile, frame] of frames.entries()) {
      expect(frame.w).toBe(tile);
      expect(frame.z).toBe(Math.sign(spots[tile].lateral));
      // Beyond the apex, the returning leg can cross this bearing again.
      // The closer lane must stay clear of details between its two shoulders.
      const base = tile * rows * width + Math.floor(width / 4);
      const alpha = Array.from({ length: rows }, (_, i) => data[(base + i * width) * 4 + 3]);
      expect(alpha.slice(Math.floor(rows * 0.51), Math.floor(rows * 0.60)).some(a => a > 0)).toBe(true);
      expect(Math.max(...alpha.slice(Math.floor(rows * 0.60), Math.floor(rows * 0.90)))).toBeGreaterThan(215);
    }
  });

  it('keeps real trees local and never filters across mirror bands', () => {
    const p = track.pointAt(spots[0].s);
    const trees = [{ x: p.x, z: p.z, top: p.y + 5, r: 1 }];
    const atlas = bendAtlas(track, flat, spots, { ...empty, trees });
    const size = atlas.data.length / spots.length;
    expect(atlas.data.subarray(0, size).some((v, i) => i % 4 === 1 && v > 0)).toBe(true);
    expect(atlas.data.subarray(size).some((v, i) => i % 4 === 1 && v > 0)).toBe(false);
    atlas.data.fill(255, 0, size);
    atlas.data.fill(0, size);
    const source = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), roughnessMap: new THREE.Texture() });
    const mat = mirrorMaterial(source, atlas);
    expect(mat.map).toBe(source.map);
    expect(mat.roughnessMap).toBe(source.roughnessMap);
    expect(source).not.toHaveProperty('bendMap');
    expect(mat.bendMap.generateMipmaps).toBe(false);
    expect(mat.bendMap.mipmaps).toHaveLength(4);
    for (const mip of mat.bendMap.mipmaps as { data: Uint8Array }[]) {
      expect(mip.data.every((v, i) => v === (i < mip.data.length / spots.length ? 255 : 0))).toBe(true);
    }
  });

  for (const gl of [false, true]) {
    it(`reads the static atlas just once in ${gl ? 'GLSL' : 'WGSL'}`, () => {
      const material = mirrorMaterial(new THREE.MeshStandardMaterial(), bendAtlas(track, flat, spots, empty));
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, spots.length);
      // Node generation only. No renderer initialisation or adapter.
      const renderer = new WebGPURenderer({ forceWebGL: gl, canvas: { width: 1, height: 1 } as HTMLCanvasElement });
      renderer.hasFeature = () => false;
      const Builder = gl ? GLSLNodeBuilder : WGSLNodeBuilder;
      const builder = new Builder(mesh, renderer) as InstanceType<typeof Builder> & {
        context: { material: THREE.Material };
        build(): void;
        uniforms: { fragment: { name: string; node: { value?: unknown } }[] };
        fragmentShader: string;
      };
      Object.assign(builder, {
        scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(),
        lightsNode: lights([new THREE.DirectionalLight()]), getUniformBufferLimit: () => 65536,
      });
      builder.context.material = material;
      builder.build();
      const reads = [...builder.fragmentShader.matchAll(/\b(?:textureSample(?:Level)?|texture(?:Lod)?)\(\s*(\w+),/g)]
        .map(([, name]) => builder.uniforms.fragment.find(u => u.name === name)?.node.value);
      expect(reads.filter(t => t === material.bendMap)).toHaveLength(1);
    });
  }
});
