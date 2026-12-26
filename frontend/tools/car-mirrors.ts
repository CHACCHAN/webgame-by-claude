// What a car's paint and panes mirror: stripes of the world round it (6° across, 5° up; bright = sky, warm = ground), from behind,
// from both quarters and from the driver's seat. A small rasteriser of its own: no browser, no graphics card, a second a car.
//   npx tsx tools/car-mirrors.ts <out dir> <car id | file.glb> …
// A stripe may bend, never break, close to a ring in the middle of a pane or run in a zigzag: a tower in the street does what the stripes do.
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const CARS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/models/cars');
const [OUT, ...ids] = process.argv.slice(2);
if (!OUT || !ids.length) {
  console.error('usage: npx tsx tools/car-mirrors.ts <out dir> <car id | file.glb> …');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

await MeshoptDecoder.ready;
/** eye, what it looks at, its angle (degrees); metres from the ground between the axles */
const EYES: [THREE.Vector3Tuple, THREE.Vector3Tuple, number][] = [
  [[0.3, 2.0, -6], [0, 0.7, 0], 26],
  [[3.6, 1.5, 5.2], [0, 0.6, 0.3], 34],
  [[3.4, 1.5, -5.2], [0, 0.6, -0.3], 34],
  [[0, 1.45, 0.55], [0, 0.75, 3], 66],
];
const W = 900, H = 520;

for (const id of ids) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => {
    parser.loadTextureImage = async () => new THREE.Texture();                     // Node has no pictures
    return { name: 'no pictures' };
  });
  const file = readFileSync(id.endsWith('.glb') ? id : path.join(CARS, `${id}.glb`));
  const car = (await loader.parseAsync(new Uint8Array(file).buffer as ArrayBuffer, '')).scene;
  car.updateMatrixWorld(true);
  const picture = Buffer.alloc(W * 2 * H * 2 * 3, 18);
  EYES.forEach(([eye, at, angle], k) => draw(car, picture, eye, at, angle, (k % 2) * W, (k >> 1) * H));
  const to = path.join(OUT, `${path.basename(id, '.glb')}-mirrors.png`);
  await sharp(picture, { raw: { width: W * 2, height: H * 2, channels: 3 } }).png().toFile(to);
  console.log(to);
}

function draw(car: THREE.Object3D, picture: Buffer, eye: THREE.Vector3Tuple, target: THREE.Vector3Tuple, angle: number, left: number, top: number): void {
  const camera = new THREE.PerspectiveCamera(angle, W / H, 0.05, 60);
  camera.position.fromArray(eye);
  camera.lookAt(new THREE.Vector3().fromArray(target));
  camera.updateMatrixWorld(true);
  const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const depth = new Float32Array(W * H).fill(1e9), v = new THREE.Vector3(), q = new THREE.Vector4();
  car.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.material as THREE.Material).name;
    if (name === 'driver') return;
    const mirrors = /paint|glass|accent|gloss/.test(name), oneSided = /paint|accent/.test(name);
    const { position, normal } = o.geometry.attributes, index = o.geometry.index!.array;
    const clip = new Float32Array(position.count * 4), world = new Float32Array(position.count * 3), turned = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).toArray(world, i * 3);
      q.set(v.x, v.y, v.z, 1).applyMatrix4(view).toArray(clip, i * 4);
      v.fromBufferAttribute(normal, i).transformDirection(o.matrixWorld).toArray(turned, i * 3);
    }
    for (let f = 0; f < index.length; f += 3) {
      const t = [index[f], index[f + 1], index[f + 2]];
      if (t.some((i) => clip[i * 4 + 3] < 0.05)) continue;
      const X = t.map((i) => (clip[i * 4] / clip[i * 4 + 3] * 0.5 + 0.5) * W), Y = t.map((i) => (0.5 - clip[i * 4 + 1] / clip[i * 4 + 3] * 0.5) * H);
      const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
      if (Math.abs(area) < 1e-9 || (area > 0 && oneSided)) continue;
      const x1 = Math.min(W - 1, Math.floor(Math.max(...X) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(...Y) - 0.5));
      for (let y = Math.max(0, Math.ceil(Math.min(...Y) - 0.5)); y <= y1; y++) {
        for (let x = Math.max(0, Math.ceil(Math.min(...X) - 0.5)); x <= x1; x++) {
          const b = ((x + 0.5 - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y + 0.5 - Y[0])) / area, c = ((X[1] - X[0]) * (y + 0.5 - Y[0]) - (x + 0.5 - X[0]) * (Y[1] - Y[0])) / area;
          if (b < -1e-4 || c < -1e-4 || b + c > 1.0001) continue;
          const share = [1 - b - c, b, c].map((s, i) => s / clip[t[i] * 4 + 3]), far = 1 / (share[0] + share[1] + share[2]);
          if (far >= depth[y * W + x]) continue;
          depth[y * W + x] = far;
          const at = ((top + y) * W * 2 + left + x) * 3;
          if (!mirrors) {
            picture.fill(70, at, at + 3);
            continue;
          }
          const mix = (a: Float32Array): THREE.Vector3 => new THREE.Vector3(...[0, 1, 2].map((k) => far * t.reduce((s, i, j) => s + a[i * 3 + k] * share[j], 0)));
          const ray = mix(world).sub(v.fromArray(eye)).normalize().reflect(mix(turned).normalize());
          picture[at] = Math.floor((Math.atan2(ray.x, ray.z) * 57.2958) / 6) & 1 ? 215 : 55;
          picture[at + 1] = Math.floor((Math.asin(THREE.MathUtils.clamp(ray.y, -1, 1)) * 57.2958) / 5) & 1 ? 205 : 60;
          picture[at + 2] = ray.y > 0 ? 200 : 30;
        }
      }
    }
  });
}
