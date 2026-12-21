import * as THREE from 'three/webgpu';
import { Fn, float, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { BarrierSurvey, reflectBarriers, showBarriers } from '../src/game/render/barrierReflection';
import { stripeCover } from '../src/game/render/airbasePavement';
import { insideGlass, mirrorLamps } from '../src/game/render/carSurface';
import { coatLobe } from '../src/game/render/coatLobe';
import { LampField, LAMP_LIGHT_DROP } from '../src/game/render/lampField';
import { buildLampDepth } from '../src/game/render/lampDepth';
import { lampOcclusion } from '../src/game/render/lampDepthNode';
import { LightAtlas } from '../src/game/render/lightAtlas';
import { temporalTargets } from '../src/game/render/temporalTargets';
import { groundNoise } from '../src/game/render/tslNoise';
import { reflectedVehicle, shadeBodies, type ShadeBody } from '../src/game/render/vehicleShade';

async function run(forceWebGL: boolean) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
  renderer.setSize(1, 1);
  await renderer.init();
  const target = new THREE.RenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: true });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.z = 2;
  const scene = new THREE.Scene();
  const field = new LampField(new LightAtlas(true));
  field.intensity = 0;
  mirrorLamps(field);
  const output = new THREE.Color(0.7, 0.55, 0.41);
  scene.background = output;
  const sky = new THREE.Color(0.83, 0.95, 1.43);
  const expected = (albedo: number) => sky.clone().multiplyScalar(0.63 * albedo / Math.PI).toArray();
  const out: { label: string; expected: number[]; actual: number[]; error: number }[] = [];
  async function check(label: string, ref: number[], surface = target) {
    renderer.setRenderTarget(surface);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const px = await renderer.readRenderTargetPixelsAsync(surface, 0, 0, 1, 1) as Float32Array;
    const error = Math.max(...ref.map((v, i) => Math.abs(v - px[i]) / Math.max(1, v)));
    out.push({ label, expected: ref, actual: Array.from(px.slice(0, 3)), error });
  }

  const origin = uniform(new THREE.Vector3());
  const dir = uniform(new THREE.Vector3(0, 0, -1));
  const behind = uniform(new THREE.Vector3(...output.toArray()));
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = Fn(() => vec4(reflectBarriers(origin, dir, uniform(0.04), behind), 1))();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  scene.add(plane);
  const barriers = new BarrierSurvey();
  const xyz = (x: number, z: number) => new THREE.Vector3(x, 4 + z * 0.1, z);
  barriers.deck(xyz(-3, -3), xyz(3, -3), xyz(3, 3), xyz(-3, 3));
  // A taller wall behind an open beam. The beam rises to the right.
  barriers.run(-3, 3, 0.22, (x) => new THREE.Vector4(x, -1, -6, 2.9));
  barriers.run(-3, 3, 0.61, (x) => new THREE.Vector4(x, x * 0.1 - 0.15, -4, 0.3));
  showBarriers(barriers, new THREE.Vector3(), sky, field);
  for (const [x, y, a] of [[0, 0, 0.61], [0, -0.33, 0.22], [0, 0.5, 0.22], [2, 0.2, 0.61], [-2, 0.2, 0.22], [5, 0, 0]]) {
    origin.value.set(x, y, 0);
    await check('beam and wall at ' + [x, y], a ? expected(a) : output.toArray());
  }
  origin.value.set(0, 0, 0);
  dir.value.set(0, 1, 0);
  await check('inside shelter', expected(0.055));
  dir.value.set(1, 0, 0);
  await check('parallel to wall', output.toArray());
  dir.value.set(0, 1, 0);
  showBarriers(undefined, origin.value, sky, field);
  await check('changing to a course without barriers', output.toArray());
  // Integrate the marked share of the pixel explicitly. The edge at zero
  // joins two repeating intervals and the far pixels can span several bars.
  const at = uniform(0), width = uniform(1);
  const marks = new THREE.MeshBasicNodeMaterial();
  marks.colorNode = vec4(vec3(
    stripeCover(at, width, 60.96, 0.6),
    stripeCover(at, width, 5.2, 0.5),
    stripeCover(at, width, 3.3, 1.8 / 3.3),
  ), 1);
  plane.material = marks;
  for (const [x, w] of [[0, 0.18], [0.18, 0.05], [-3.14, 0.7], [36.576, 1], [60.96, 14], [157.25, 25], [3500, 40]]) {
    at.value = x;
    width.value = w;
    const stripe = (period: number, length: number) => {
      let metres = 0;
      for (let i = Math.floor((x - w / 2) / period); i <= (x + w / 2) / period; i++) {
        const start = i * period;
        metres += Math.max(0, Math.min(start + length, x + w / 2) - Math.max(start, x - w / 2));
      }
      return metres / w;
    };
    await check('stripe at ' + [x, w], [stripe(60.96, 36.576), stripe(5.2, 2.6), stripe(3.3, 1.8)]);
  }
  marks.dispose();
  // Check the same integer-seeded grit used at both ends of the 10 km airfield.
  // An accidental conversion to float in a cell address can collapse adjacent samples.
  const grain = new THREE.MeshBasicNodeMaterial();
  const cell = vec2(at, width);
  grain.colorNode = vec4(vec3(groundNoise(cell), groundNoise(cell.add(vec2(1, 0))), groundNoise(cell.add(vec2(0, 1)))), 1);
  plane.material = grain;
  const sample = (x: number, z: number) => {
    const state = (Math.imul(x + z * 65536, 747796405) + 2891336453) >>> 0;
    const word = Math.imul((state >>> ((state >>> 28) + 4)) ^ state, 277803737);
    return (((word >>> 22) ^ word) >>> 0) / (2 ** 32);
  };
  for (const [x, z] of [[0, 0], [-1, -1], [32900, -71515], [-4012, 520013]]) {
    at.value = x;
    width.value = z;
    await check('pavement grain at ' + [x, z], [sample(x, z), sample(x + 1, z), sample(x, z + 1)]);
  }
  grain.dispose();

  // Compare the shader's inverse ellipse with GGX in an explicit tangent
  // frame. The car's axis points along +Z. Test a roof, both ends, a
  // gently curved panel, and water beads tilting the clear coat.
  const coat = new THREE.MeshBasicNodeMaterial();
  const base = uniform(new THREE.Vector3()), micro = uniform(new THREE.Vector3()), half = uniform(new THREE.Vector3());
  const axis = new THREE.Vector3(0, 0, 1), ab = 0.048, along = 0.4, glow = 0.35, wide = 4;
  coat.colorNode = Fn(() => {
    const lobe = coatLobe(vec3(0, 0, 1), base, micro, float(along), float(wide), float(glow));
    return vec4(vec3(lobe(half, float(ab))), 1);
  })();
  plane.material = coat;
  for (const tilt of [0, 0.0155, 0.46, Math.PI / 2, Math.PI]) for (const drop of [0, 0.01, -0.04]) {
    const n = base.value.set(0, Math.sin(tilt), Math.cos(tilt));
    const m = micro.value.copy(n).setX(drop).normalize();
    const h = half.value.copy(n).add(new THREE.Vector3(0.16, 0.1, 0.08)).normalize();
    const t = axis.clone().projectOnPlane(n).projectOnPlane(m);
    const at = Math.sqrt(ab ** 2 + ((ab + along) ** 2 - ab ** 2) * t.lengthSq());
    if (t.lengthSq() < 1e-14) t.set(0, 1, 0).projectOnPlane(m);
    t.normalize();
    const b = new THREE.Vector3().crossVectors(m, t);
    const ggx = (w: number) => {
      const q = (h.dot(t) / (w * at)) ** 2 + (h.dot(b) / (w * ab)) ** 2 + h.dot(m) ** 2;
      return 1 / (Math.PI * w * w * at * ab * q * q);
    };
    await check('wet coat ' + [tilt, drop], [(1 - glow) * ggx(1) + glow * ggx(wide)]);
  }
  coat.dispose();

  // One vertical blocker, asymmetric in X and Z. Check a different tile
  // row, column and channel, using both the CPU raster and the real shader.
  const shade = new THREE.MeshBasicNodeMaterial();
  const ray = uniform(new THREE.Vector3());
  const lampId = uniform(1);
  shade.colorNode = Fn(() => vec4(vec3(lampOcclusion(field, ray, ray.length(), lampId)), 1))();
  plane.material = shade;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(5, 9), new THREE.MeshBasicMaterial());
  wall.name = 'town-house';
  wall.position.set(-2, 3, 3);
  const town = new THREE.Group().add(wall);
  town.updateMatrixWorld(true);
  const probes = Array.from({ length: 40 }, (_, i) => ({
    position: new THREE.Vector3(i === 39 ? 0 : 45 + i, 6 + LAMP_LIGHT_DROP, 0),
    color: sky,
  }));
  field.show(probes, buildLampDepth(probes, town));
  lampId.value = 40;
  for (const [x, y, z, hit] of [[4, 6, -6, 1], [0, 5, -6, 1], [4, 5, 6, 0], [1, 2, -1, 0], [-4, 5, -6, 0], [4, -1, -6, 0]]) {
    ray.value.set(x, y, z);
    await check('fixed lamp to ' + [x, y, z], [hit, hit, hit]);
  }
  ray.value.set(4, 6, -6);
  for (const id of [1, 8, 36, 39]) {
    lampId.value = id;
    await check('neighbouring depth ' + id, [0, 0, 0]);
  }
  field.show([]);
  wall.geometry.dispose();
  wall.material.dispose();
  shade.dispose();

  // A convex mirror uses a segment ending at the reflecting road's first
  // obstruction. The central ray can land exactly parallel to a car's axes.
  const convex = new THREE.MeshBasicNodeMaterial();
  convex.colorNode = Fn(() => {
    const car = reflectedVehicle(origin, dir, uniform(0.002), vec3(1), vec3(0));
    return vec4(car.rgb.mul(car.a), 1);
  })();
  plane.material = convex;
  const root = new THREE.Object3D();
  root.position.z = 10;
  const tintRGB = [0.03, 0.07, 0.4];
  const testCar: ShadeBody = {
    root, shadeSlot: -1, shadeSlots: 0,
    shade: [{ node: root, half: new THREE.Vector3(1, 0.5, 2), center: new THREE.Vector3() }],
    mirrorAppearance(paint, lights, k) {
      paint.set(tintRGB[0], tintRGB[1], tintRGB[2], 1);
      for (const sign of [-1, 1]) {
        lights[k++].set(root.position.x + sign * 0.68, 0, root.position.z - 2, 1.2);
      }
      for (const sign of [-1, 1]) {
        lights[k++].set(root.position.x + sign * 0.68, 0, root.position.z + 2, 4);
      }
    },
  };
  const paint = tintRGB.map(v => v * 0.44 + 0.037);
  const lens = (level: number, c: number[]) => paint.map((v, i) =>
    v + c[i] * level * 0.034 / (0.12 ** 2 * 2.6 + 0.034));
  const tail = lens(1.2, [1, 0.035, 0.008]);
  const eye = new THREE.Vector3();
  shadeBodies(eye, [testCar], Infinity, true);
  origin.value.set(0, 0, 0);
  dir.value.set(0, 0, 20);
  await check('convex glass sees the paint between lamps', paint);
  origin.value.x = 0.68;
  await check('convex glass sees the far car tail', tail);
  dir.value.z = 5;
  await check('far car behind a wall', [0, 0, 0]);
  origin.value.z = 20;
  dir.value.z = -20;
  await check('convex glass sees the approaching headlamp', lens(4, [1, 0.86, 0.69]));
  root.position.x = -4;
  shadeBodies(eye, [testCar], Infinity, true);
  await check('car pulled sideways in the mirror', [0, 0, 0]);
  origin.value.set(-4.68, 0, 0);
  dir.value.z = 20;
  await check('lamp follows the moved car', tail);
  const unlit = { ...testCar, mirrorAppearance: undefined };
  shadeBodies(eye, [unlit], Infinity, true);
  await check('the next unlit car has no old lamp', [0.0722, 0.0722, 0.0722]);
  shadeBodies(eye, []);
  await check('empty course after switch', [0, 0, 0]);
  convex.dispose();
  scene.remove(plane);
  plane.geometry.dispose();
  material.dispose();

  const outer = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.62 });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateY(Math.PI), outer);
  insideGlass(pane, outer);
  scene.add(pane);
  const tint = [0.88, 1, 0.97];
  const transmitted = output.toArray().map((v, i) => v * tint[i] * (1 - outer.opacity) * 0.96);
  await check('sky behind the far window', transmitted);
  if (!forceWebGL) {
    // Inside glass is an extra multiply draw. A custom fragmentNode silently lost two
    // MRT attachments and failed WebGPU validation only when temporal upscaling was enabled.
    const temporal = new THREE.RenderTarget(1, 1, { type: THREE.FloatType, count: 3, depthBuffer: true });
    temporal.textures.forEach((t, i) => {
      t.name = ['output', 'velocity', 'reactive'][i];
      if (i > 0) t.type = THREE.HalfFloatType; // 16 + 8 + 8 bytes, the WebGPU default limit
    });
    renderer.setMRT(temporalTargets());
    await check('far window with velocity and reactive targets', transmitted, temporal);
    renderer.setMRT(null);
    temporal.dispose();
  }
  const seat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: sky }));
  seat.position.z = 1;
  scene.add(seat);
  await check('an opaque seat in front of the pane', sky.toArray());
  seat.geometry.dispose();
  seat.material.dispose();
  pane.geometry.dispose();
  outer.dispose();
  (pane.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.dispose();
  const backend = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  target.dispose();
  field.atlas.texture.dispose();
  renderer.dispose();
  return { backend, out };
}

Object.assign(window, { run });
