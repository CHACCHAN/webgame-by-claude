import * as THREE from 'three/webgpu';
import { fieldLights, papiSlope, WHITE, type AirbaseLight } from '../src/game/render/airfieldLights';
import { airProfile, setAtmosphere, transmission } from '../src/game/render/atmosphere';
import { PRESETS } from '../src/game/render/Environment';

// Centre the sample on a single lens, so its optical spread is exactly one.
// Run the actual sprite program, including the instanced inputs and flash phases.
async function run(forceWebGL: boolean) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
  const width = 127;
  renderer.setSize(width, width);
  await renderer.init();
  const target = new THREE.RenderTarget(width, width, { type: THREE.FloatType });
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const scene = new THREE.Scene();
  const red = [2, 0.1, 0.2] as const, green = [0.2, 2, 0.3] as const, black = [0, 0, 0] as const;
  const lens: AirbaseLight = { x: 0, y: 0, z: 0, size: 8, axis: [0, 1], color: red, anim: 0 };
  const out: { label: string; expected: number[]; actual: number[]; error: number }[] = [];
  const profile = airProfile(PRESETS.rain, 0);
  setAtmosphere(PRESETS.rain, 0);
  async function check(label: string, input: Partial<AirbaseLight>, angle: number, ref: AirbaseLight['color'], z = 5, time = 0) {
    const { object, uniforms } = fieldLights([{ ...lens, ...input }]);
    // Float render targets do not support additive blending on every GPU.
    object.material.blending = THREE.NoBlending;
    uniforms.uTime.value = time;
    camera.position.set(0, Math.abs(z) * Math.tan(angle * Math.PI / 180), z);
    camera.lookAt(0, 0, 0);
    scene.add(object);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const px = await renderer.readRenderTargetPixelsAsync(target, width >> 1, width >> 1, 1, 1) as Float32Array;
    const air = transmission(camera.position.length(), camera.position.y / 2, profile);
    const expected = ref.map(c => c * air);
    const error = Math.max(...expected.map((v, i) => Math.abs(v - px[i]) / Math.max(1, v)));
    out.push({ label, expected, actual: Array.from(px.slice(0, 3)), error });
    scene.remove(object);
    object.material.dispose();
  }
  await check('approach', {}, 3, red);
  await check('closed back', {}, 3, black, -5);
  await check('threshold', { reverse: green }, 0, green, -5);
  await check('end', { reverse: green }, 0, red);
  await check('all around', { axis: undefined }, 0, red, -5);
  await check('guard off', { anim: 2 }, 0, black);
  await check('guard on', { anim: 2.5 }, 0, red);
  await check('flasher on', { anim: 10 }, 0, red);
  await check('flasher off', { anim: 10 }, 0, black, 5, 0.25);
  for (let k = 0; k < 4; k++) {
    const split = papiSlope(k);
    await check('low ' + k, { split }, 2, red);
    await check('on slope ' + k, { split }, 3, k < 2 ? red : WHITE);
    await check('high ' + k, { split }, 4, WHITE);
  }
  const backend = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  target.dispose();
  renderer.dispose();
  return { backend, out };
}

Object.assign(window, { run });
