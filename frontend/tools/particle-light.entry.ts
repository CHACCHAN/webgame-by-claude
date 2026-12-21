// Render one sample through the actual particle vertex shader. Use a point hundreds of metres from
// the origin. World coordinates mistaken for lamp indices can otherwise accidentally hit a fixture.
import * as THREE from 'three/webgpu';
import { uniform, varying, vec4 } from 'three/tsl';
import { BEAM_SHAPE, LAMP_BEAM, LAMP_CANDELA, LAMP_DECAY, LAMP_LIGHT_DROP, LAMP_REACH, LampField, lampAt, lampCut } from '../src/game/render/lampField';
import { LightAtlas } from '../src/game/render/lightAtlas';
import { HEADLIGHT } from '../src/game/render/LightRig';
import { mainBeam } from '../src/game/render/beamPattern';
import { volume, volumeSpot, VOLUME_SPOTS } from '../src/game/render/volumetricLights';
import { PARTICLE_LIGHT, hgPhase, lightParticlesBy, particleLight, puffForward, rainForward, rainLight, rainPhase, updateParticleLight } from '../src/game/fx/particleLight';

const point = new THREE.Vector3(-316, 123, 913);
const fixtures = [[-2, 7, 0], [4, 6, -1], [-9, 5, 2], [1, 8, 4]].map(([x, y, z], i) => ({
  position: point.clone().add(new THREE.Vector3(x, y, z)),
  color: new THREE.Color(i % 2 ? '#aabbee' : '#ff9241'),
}));
const dimmed = fixtures.map(({ position, color }, i) => ({
  position, color: color.clone().multiplyScalar([0, 0.375, 10 / 255, 0.9][i]),
}));

function reference(field: LampField, p: THREE.Vector3, rain: boolean, tails: number) {
  const layout = field.show(field.shown);
  const sum = new THREE.Color(0);
  const phase = (cosine: number) => rain ? rainPhase(cosine) : hgPhase(cosine, PARTICLE_LIGHT.puffForward);
  field.shown.forEach(({ color: emitted }, i) => {
    // The two chromaticities are exact for these fixtures. Their peak
    // powers, including the blue in #aabbee, travel in an eight-bit lane.
    const peak = Math.max(emitted.r, emitted.g, emitted.b);
    const color = emitted.clone().multiplyScalar(peak ? Math.round(peak * 255) / (peak * 255) : 0);
    const up = lampAt(layout, i).sub(p);
    const to = up.clone();
    to.y -= LAMP_LIGHT_DROP;
    const d = to.length();
    const fade = Math.max(0, 1 - (d / LAMP_REACH) ** 4) ** 2 / Math.max(d ** LAMP_DECAY, 0.01);
    const cut = lampCut(to.y / d);
    const beam = Math.max(0, up.y) ** 2 * BEAM_SHAPE / (up.lengthSq() * (up.lengthSq() + 4));
    const pool = new THREE.Color().copy(color).multiplyScalar(beam);
    pool.setRGB(Math.min(1, pool.r), Math.min(1, pool.g), Math.min(1, pool.b))
      .multiplyScalar(field.beam * (1 - THREE.MathUtils.smoothstep(up.y, 14, 20)));
    const cosine = -to.normalize().dot(p.clone().normalize());
    sum.add(color.clone().multiplyScalar(field.intensity * fade * cut).add(pool).multiplyScalar(phase(cosine)));
  });
  // The vehicle sources here all shine towards +Z. Each headlamp is on axis.
  const z = p.clone().normalize().z;
  for (const spot of volume.spots) {
    const d = p.z - spot.position.z;
    const power = mainBeam(0, 0) * spot.intensity * (1 - (d / HEADLIGHT.distance) ** 4) ** 2 / (d * d + spot.near ** 2);
    sum.add(spot.color.clone().multiplyScalar(power * phase(z)));
  }
  // Three metres behind each tail, with TAIL_NEAR2 = 1.
  sum.add(new THREE.Color(1, 0.05, 0.03).multiplyScalar(tails * 10 / 10 * phase(z * 3 / Math.sqrt(10))));
  return sum.toArray();
}

async function run(forceWebGL: boolean) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
  renderer.setSize(1, 1);
  await renderer.init();
  const target = new THREE.RenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new THREE.Scene();
  const field = new LampField(new LightAtlas());
  lightParticlesBy(field);
  updateParticleLight();
  const p = uniform(point.clone());
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicNodeMaterial());
  scene.add(quad);
  const out = [];
  for (const rain of [true, false]) {
    const mat = new THREE.MeshBasicNodeMaterial();
    const light: THREE.Node<'vec3'> = rain ? rainLight(p, rainForward) : particleLight(p, puffForward);
    mat.colorNode = vec4(varying(light), 1);
    quad.material = mat;
    for (const [count, height, on, spots = 0, tails = 0, dim = 0] of [[0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 0, 1], [4, 0, 1],
      [1, 0, 1, 0, 0, 1], [4, 0, 1, 0, 0, 1],
      [4, 0, 0], [1, 11, 1], [2, -10, 1], [0, 0, 0, VOLUME_SPOTS, 4], [1, 0, 1, 2, 1],
      [0, 0, 0, 0, 1], [0, 0, 0, 1], [0, 0, 0]]) {
      field.intensity = on * LAMP_CANDELA;
      field.beam = on * LAMP_BEAM;
      field.show((dim ? dimmed : fixtures).slice(0, count));
      p.value.copy(point);
      p.value.y += height;
      volume.spots.length = 0;
      for (let j = 0; j < spots; j++) {
        const spot = volumeSpot();
        spot.position.copy(point);
        spot.position.z -= 8 + j;
        spot.pattern = 1;
        spot.intensity = j === 2 ? 0 : 700;
        spot.near = 3;
        spot.color.set(j % 2 ? '#ffd29c' : '#838ecb');
        volume.spots.push(spot);
      }
      updateParticleLight(Array.from({ length: tails }, () => ({
        tailLamps(pos: THREE.Vector3, back: THREE.Vector3) {
          pos.copy(point);
          pos.z -= 3;
          back.set(0, 0, 1);
          return 10;
        },
      })));
      const expected = reference(field, p.value, rain, tails);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      const px = await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1) as Float32Array;
      const error = Math.max(...expected.map((v, i) => Math.abs(v - px[i]) / Math.max(1, v)));
      out.push({ rain, count, height, on, spots, tails, dim, expected, actual: Array.from(px.slice(0, 3)), error });
    }
    mat.dispose();
  }
  const backend = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  field.atlas.texture.dispose();
  target.dispose();
  renderer.dispose();
  return { backend, out };
}

Object.assign(window, { run });
