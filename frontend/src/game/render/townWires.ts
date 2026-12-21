import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, clamp, cross, max, mix, modelViewMatrix, screenSize, sign, varying, vec2, vec3, vec4 } from 'three/tsl';
import { KIRIFURI_TOWN as town } from '../track/kirifuriTown';
import { placeProp, prop } from './props';
import { SKY } from './sky';
import { SIDEWALK } from './townStreets';
import type { Float, Vec2, Vec4 } from './tslNoise';

/**
 * The outer edge of the footway. The run takes a slight turn by the junction. Orient each
 * crossarm on the bisector. Local +Z along the street to the west, +X to the houses.
 * Leave the hotel frontage, pedestrian crossing, gates and dipped kerbs open.
 */
const POSTS = [
  [-149.2, 1007.35], [-119.4, 1007.35], [-93.4, 1007.35], [-63.8, 1007.35],
  [-33.5, 1006.25], [2.6, 1001.65],
];
export const townPoles = POSTS.map(([x, z], i) => {
  const west = POSTS[Math.max(0, i - 1)], east = POSTS[Math.min(i + 1, POSTS.length - 1)];
  const yaw = Math.atan2(west[0] - east[0], west[1] - east[1]);
  const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, town.level + SIDEWALK, z);
  return { frame, transformer: i === 0 || i === 2 || i === 4 };
});

/** In metres in the two Blender models, measured to each individual seat. The last two
 * supports carry the three service conductors, and the messenger and cable respectively. */
const RUNS = [
  [-1.133, 10.63, 0.18, 258, 0.013], [0, 11.18, 0, 258, 0.013], [1.133, 10.63, 0.18, 258, 0.013],
  [0.426, 7.181, 0.164, 196, 0.013], [0.454, 7.181, 0.164, 196, 0.013], [0.44, 7.205, 0.164, 196, 0.013],
  [-0.454, 5.806, 0.148, 158, 0.0075], [-0.454, 5.774, 0.148, 158, 0.024],
];
const attachment = (i: number, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(townPoles[i].frame);

/** Height on a hanging span. The difference of two coshes is evaluated as a product of
 * sinhes, keeping the small sag on a short drop even between unequal attachment heights. */
export function catenary(start: THREE.Vector3, end: THREE.Vector3, a: number) {
  const half = Math.hypot(end.x - start.x, end.z - start.z) / (2 * a);
  const tilt = half > 1e-6 ? Math.asinh((end.y - start.y) / (2 * a * Math.sinh(half))) : 0;
  const n = Math.max(4, Math.ceil(a * half)); // no chord longer than 2 m in plan
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const p = start.clone().lerp(end, t);
    if (i > 0 && i < n && half > 1e-6)
      p.y = start.y + 2 * a * Math.sinh(t * half) * Math.sinh((t - 1) * half + tilt);
    return p;
  });
}

export function townCables() {
  const cables: { points: THREE.Vector3[]; radius: number }[] = [];
  const last = townPoles.length - 1;
  for (const [x, y, z, a, radius] of RUNS) {
    const at = (i: number) => attachment(i, x, y, z);
    for (let i = 0; i < last; i++) cables.push({ points: catenary(at(i), at(i + 1), a), radius });
    // Cable route down the east post to the underground feed. On the west post the three
    // upper wires terminate at the transformer and the bundled services run back to the houses.
    if (y > 10) cables.push({ radius, points: [at(last), attachment(last, x, y + 0.07, -0.2),
      attachment(last, x * 0.8, 10.2, -0.42), attachment(last, x * 0.12, 9.65, -0.36), attachment(last, 0.04, 9.3, -0.27)] });
  }
  cables.push({ radius: 0.064, points: [attachment(last, 0.04, 9.42, -0.27), attachment(last, 0.04, -0.2, -0.27)] });
  cables.push({ radius: 0.03, points: [attachment(last, -0.454, 5.774, 0.148), attachment(last, -0.29, 5.42, 0.04),
    attachment(last, -0.25, 5.15, 0), attachment(last, -0.25, -0.2, 0)] });

  // Attach just below the soffit, on the solid return beside the second-storey window.
  const drops = [[0, 4.04], [2, -0.4], [1, -0.4], [2, 4.04], [3, -0.4], [4, 4.04]];
  town.houses.forEach(({ x, y, z, yaw }, i) => {
    const [post, u] = drops[i];
    const p = new THREE.Vector3(u, 5.21, 3.637).applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
    cables.push({ points: catenary(attachment(post, 0.454, 7.181, 0.164), p, 64), radius: 0.017 });
  });
  return cables;
}

/** One mesh, no per-frame tessellation. Grow each ribbon by half a pixel on either side
 * and integrate coverage across a pixel. This works in the internal render resolution,
 * including under FSR. A distant wire dims smoothly instead of blinking on and off. */
export function wireMesh() {
  const xyz: number[] = [], paths: number[] = [], index: number[] = [];
  const tangent = new THREE.Vector3();
  for (const { points, radius } of townCables()) {
    for (let i = 0; i < points.length; i++) {
      tangent.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
      const j = xyz.length / 3;
      for (const r of [-radius, radius]) {
        xyz.push(points[i].x, points[i].y, points[i].z);
        paths.push(tangent.x, tangent.y, tangent.z, r);
      }
      if (i) index.push(j - 2, j, j + 1, j + 1, j - 1, j - 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('wire', new THREE.Float32BufferAttribute(paths, 4));
  g.setIndex(index);

  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const at = attribute('position', 'vec3');
  const path = attribute('wire', 'vec4');
  const side = cross(cameraPosition.sub(at), path.xyz);
  const depth = (modelViewMatrix.mul(vec4(at, 1)) as unknown as Vec4).z.negate().max(0.1);
  const proj = (cameraProjectionMatrix as unknown as Float[][])[1][1];
  const pixel = depth.mul(2).div((screenSize as unknown as Vec2).y.max(1)).div(proj);
  const radius = path.w.abs();
  const extent = sign(path.w).mul(radius.add(pixel.mul(0.5)));
  m.positionNode = at.add(side.mul(extent.div(max(side.length(), 0.0001))));
  const profile = varying(vec2(extent, radius).div(pixel));
  const r = profile.y, d = profile.x.abs();
  m.opacityNode = clamp(r.sub(d).add(0.5), 0, 1).sub(clamp(r.negate().sub(d).add(0.5), 0, 1));
  m.colorNode = vec4(mix(vec3(0.0005, 0.0007, 0.001), vec3(0.016, 0.018, 0.02), SKY.isSun), 1);
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'service-wires';
  return mesh;
}

export function townPower(shadows: boolean) {
  const group = new THREE.Group();
  group.name = 'village-power';
  // A missing file must never leave a length of wire suspended in empty space.
  const plain = prop('utilityPole'), transformer = prop('utilityPoleTransformer');
  if (!plain && !transformer) return group;
  for (const fitted of [false, true]) {
    const slots = townPoles.filter((p) => p.transformer === fitted).map((p) => p.frame);
    const model = fitted ? transformer ?? plain! : plain ?? transformer!;
    group.add(placeProp(model, slots, { name: fitted ? 'transformers' : 'utility-poles', castShadow: shadows }).group);
  }
  group.add(wireMesh());
  return group;
}
