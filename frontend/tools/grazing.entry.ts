import * as THREE from 'three/webgpu';
import { uniform, vec3 } from 'three/tsl';
import { LeafMaterial, SoilMaterial } from '../src/game/render/dielectric';

// Look at the exact mirror of one light. With no diffuse, scattering or sky
// the measured radiance must scale with the requested specular weight at
// every angle. The reference is three's full-strength dielectric.
async function run(forceWebGL: boolean) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
  renderer.setSize(1, 1);
  await renderer.init();
  const target = new THREE.RenderTarget(1, 1, { type: THREE.FloatType });
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight(0xffffff, 4);
  const stock = new THREE.MeshPhysicalNodeMaterial();
  const soil = new SoilMaterial();
  const leaf = new LeafMaterial();
  leaf.thicknessColorNode = vec3(0);
  const weight = uniform(1);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), stock);
  scene.add(plane, light, light.target);
  for (const m of [stock, soil, leaf]) {
    m.color.set(0);
    m.metalness = 0;
    m.roughness = 0.78;
    m.specularIntensityNode = weight;
  }
  const out: { label: string; expected: number; actual: number; error: number }[] = [];
  async function read(m: THREE.MeshPhysicalNodeMaterial, strength: number) {
    plane.material = m;
    weight.value = strength;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const px = await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1) as Float32Array;
    return px[0];
  }
  for (const angle of [0, 56, 82, 86]) {
    const theta = angle * Math.PI / 180;
    const x = Math.sin(theta), z = Math.cos(theta);
    camera.position.set(x, 0, z).multiplyScalar(4);
    camera.lookAt(0, 0, 0);
    light.position.set(-x, 0, z);
    const full = await read(stock, 1);
    if (!(full > 1e-3)) throw new Error('Missing reference highlight at ' + angle);
    for (const m of [soil, leaf]) {
      for (const strength of [1, 0, 0.14, 0.5]) {
        const actual = await read(m, strength);
        const expected = full * strength;
        out.push({ label: [m.type, angle, strength].join(' '), expected, actual, error: Math.abs(expected - actual) / full });
      }
    }
  }
  const backend = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  for (const m of [stock, soil, leaf]) m.dispose();
  plane.geometry.dispose();
  target.dispose();
  renderer.dispose();
  return { backend, out };
}

Object.assign(window, { run });
