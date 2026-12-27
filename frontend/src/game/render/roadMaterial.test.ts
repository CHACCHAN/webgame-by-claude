import * as THREE from 'three';
import { GLSLNodeBuilder, MathNode, TextureNode, WGSLNodeBuilder, WebGPURenderer, type Node } from 'three/webgpu';
import { lights } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { BeamLight, registerRigLights } from './coatGlint';
import { beamBackOf } from './beamPattern';
import { roadMaterial, type RoadLook } from './roadMaterial';
import { layerTexture } from './surfaceTextures';
import { desertMaterial, type LakeMarks } from './airbaseGround';
import { pavementMaterial, type PaveMarks } from './airbasePavement';

// Use three's real shader generators in Node. No context, adapter or renderer init.
function build(look: RoadLook, gl: boolean, detail: 0 | 1 | 2 | 3 = 3) {
  const geometry = new THREE.PlaneGeometry(6, 12);
  if (look.localPaving) {
    geometry.setAttribute('paving', new THREE.Uint8BufferAttribute([
      0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 255, 0, 255, 255, 255, 0,
    ], 4, true));
  } else geometry.setAttribute('road', new THREE.Float32BufferAttribute([-3, 4, 3, 4, -3, 4, 3, 4], 2));
  return surfaceShader(geometry, roadMaterial(look, detail), gl);
}

function surfaceShader<M extends THREE.Material>(geometry: THREE.BufferGeometry, material: M, gl: boolean) {
  const renderer = new WebGPURenderer({ forceWebGL: gl, canvas: { width: 1, height: 1 } as HTMLCanvasElement });
  renderer.hasFeature = () => false;
  // The motorway reads the atlas's green channel again for retroreflection in headlights.
  registerRigLights(renderer);
  const Builder = gl ? GLSLNodeBuilder : WGSLNodeBuilder;
  // The builder's generated source and nodes are missing from @types/three.
  const builder = new Builder(new THREE.Mesh(geometry, material), renderer) as InstanceType<typeof Builder> & {
    build(): void;
    context: { material: THREE.Material };
    nodes: Set<Node>;
    uniforms: { fragment: { name: string; node: { value?: unknown } }[] };
    fragmentShader: string;
  };
  Object.assign(builder, { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), lightsNode: lights([new THREE.DirectionalLight(), new BeamLight()]) });
  builder.context.material = material;
  builder.build();
  const reads = [...builder.fragmentShader.matchAll(/\b(?:textureSample|texture)\(\s*(\w+),/g)]
    .map(([, name]) => builder.uniforms.fragment.find(u => u.name === name)?.node.value);
  const samples = Array.from(builder.nodes).filter((n): n is TextureNode => n instanceof TextureNode);
  return { reads, samples, material, nodes: builder.nodes, shader: builder.fragmentShader };
}

describe('Edwards ground shaders', () => {
  const pavement: PaveMarks = {
    runwayLength: 4572, hold: 730, lane: 20, leadOff: 62, turn: 30, spots: { every: 35, depth: 92 }, start: 90,
  };
  const lake: LakeMarks = {
    runways: [{ x: 10, z: 45, dx: 1, dz: 0, from: 0, to: 2922, half: 45 }],
    rose: { x: 1, z: 2, radius: 50, north: 12 },
    finish: { x: 10, z: 45, dx: 0, dz: 1, half: 45 },
  };
  // Tint cannot lower line.xyz.y on the local vec4 holding the jet axis and length.
  it.each([0, 1, 2, 3] as const)('reads the jet axis height from the packed line at detail %i', (detail) => {
    const geometry = new THREE.PlaneGeometry(6, 12);
    for (const attribute of ['pv', 'surf']) geometry.setAttribute(attribute, new THREE.Float32BufferAttribute(new Float32Array(16), 4));
    const fine = detail === 3;
    for (const mat of [
      pavementMaterial(pavement, new THREE.Texture(), !!detail, fine),
      desertMaterial(lake, false, !!detail, fine),
    ]) {
      const { shader } = surfaceShader(geometry, mat, false);
      expect.soft(shader.match(/\.xyz\.y\b/g), mat.name).toBeNull();
    }
  });
});

describe('asphalt sampling', () => {
  it.each([0, 1, 2, 3] as const)('avoids nested WGSL swizzles on both kinds of road at detail %i', (detail) => {
    const atlas = new THREE.Texture();
    const motorway: RoadLook = { markings: { atlas, scale: [1, 1 / 64] }, lanes: [-3.5, 0, 3.5] };
    for (const look of [{ markings: 'touge' } as const, motorway]) {
      const { shader, reads } = build(look, false, detail);
      expect.soft(shader.match(/\.[xyzw]{2,4}\.[xyzw]{1,4}\b/g)).toBeNull();
      if (look === motorway) expect(reads.filter(t => t === atlas)).toHaveLength(1);
    }
  });
  for (const gl of [false, true]) {
    it(`uses the packed scan without another water layer on low in ${gl ? 'GLSL' : 'WGSL'}`, () => {
      const { reads, material } = build({ markings: 'touge', roofs: [[2250, 2350]] }, gl, 0);
      for (const name of ['asphalt_c', 'asphalt_n'] as const) {
        expect(reads.filter(t => t === layerTexture(name))).toHaveLength(1);
      }
      expect(reads).not.toContain(layerTexture('asphalt_rough'));
      expect(material.clearcoatNode).toBeFalsy();
      expect(material.outputNode).toBeTruthy();
      expect(beamBackOf(material)).toBeTruthy();
    });
    it(`shares a single continuous scan between the stone colour, roughness and normal in ${gl ? 'GLSL' : 'WGSL'}`, () => {
      const scans = [layerTexture('asphalt_albedo'), layerTexture('asphalt_rough'), layerTexture('asphalt_normal')];
      const main: RoadLook = { markings: 'touge', townFrom: 2300, roofs: [[2250, 2350]], across: [30, 3440] };
      const village: RoadLook = { markings: 'touge', localPaving: true };
      for (const look of [main, village]) {
        const { reads, samples, material, nodes } = build(look, gl);
        for (const scan of scans) expect(reads.filter(t => t === scan)).toHaveLength(1);
        for (const map of [layerTexture('macro'), layerTexture('cracks')]) expect(reads.filter(t => t === map)).toHaveLength(2);
        const stone = samples.filter(n => scans.includes(n.value));
        expect(stone).toHaveLength(3);
        expect(stone.every(n => n.uvNode === stone[0].uvNode && !n.levelNode && !n.gradNode)).toBe(true);
        // The normal needs the derivative of the same offsets. Cutting the scan
        // into cells with floor/fract at the sampler would break implicit mips.
        const math: MathNode[] = [];
        stone[0].uvNode!.traverse(n => { if (n instanceof MathNode) math.push(n); });
        expect(math.some(n => n.method === 'floor' || n.method === 'fract')).toBe(false);
        const phase = math.find(n => n.method === 'sin')?.aNode;
        expect(phase).toBeDefined();
        expect([...nodes].some(n => n instanceof MathNode && n.method === 'cos' && n.aNode === phase)).toBe(true);
        expect(material.clearcoatNormalNode).toBeTruthy();
        expect(beamBackOf(material)).toBeTruthy();
      }
    });
  }
});
