import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, float, fwidth, length, max, mix, modelWorldMatrix, modelViewMatrix, positionView, screenSize, sign, sin, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import { SKY } from './sky';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';

/**
 * Overhead wires. Most of a wire is thinner than a pixel, and drawn as a solid bar it breaks up into dashes that crawl
 * along it. So it is a ribbon turned to the eye, half a pixel wider than the wire on either side, and every pixel takes
 * the share of it that the wire covers: far off a wire grows faint instead of blinking on and off. It works at the
 * resolution the scene is drawn at, under an upscaler too.
 *
 * Attribute `wire`, two points for every place along it: the line's direction, and ± its radius in units of `unit` (m).
 * `near`, `far` (m from the eye): it comes up between the first two (a wire just before the lens is a black bar across
 * the picture) and is gone between the last two (where the mesh it is in stops being drawn). `twist`: a thick one is what
 * it is, three cables wound round each other: light and dark by turns along it, a little thicker and thinner, as long as a turn is wider than a few pixels.
 * `steel`: not black against the sky but a zinc-coated rope before a slope (colour, metalness, roughness): lit like any steel, round across. The mesh then
 * has the attributes `normal` and `tone` (`Cable`).
 */
export function wireMaterial({ unit = 1, near, far, twist = false, steel }: { unit?: number; near?: readonly [number, number]; far?: readonly [number, number]; twist?: boolean; steel?: readonly [r: number, g: number, b: number, metalness: number, roughness: number] } = {}) {
  const look = { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true } as const;
  const m = steel ? new MeshStandardNodeMaterial({ ...look, metalness: steel[3], roughness: steel[4] }) : new MeshBasicNodeMaterial(look);
  const at = attribute('position', 'vec3') as unknown as Vec3, path = attribute('wire', 'vec4') as unknown as Vec4;
  // (meshes that carry wires are put somewhere, never turned)
  const place = (modelWorldMatrix.mul(vec4(at, 1)) as unknown as Vec4).xyz;
  const side = cross(cameraPosition.sub(place), path.xyz);
  const depth = (modelViewMatrix.mul(vec4(at, 1)) as unknown as Vec4).z.negate().max(0.1);
  const proj = (cameraProjectionMatrix as unknown as Float[][])[1][1];
  const pixel = depth.mul(2).div((screenSize as unknown as Vec2).y.max(1)).div(proj);
  const radius = path.w.abs().mul(unit);
  const extent = sign(path.w).mul(radius.add(pixel.mul(0.5)));
  m.positionNode = at.add(side.mul(extent.div(max(side.length(), 0.0001))));
  let r: Float, d: Float, wound: Float | null = null;
  if (twist) {
    // (along it: the way east or south, whichever it goes more of; both ends of a piece choose the same)
    const along = mix(place.z, place.x, step(path.z.abs(), path.x.abs())), profile = varying(vec4(vec2(extent, radius).div(pixel), along.mul(2 * Math.PI / 0.24), smoothstep(0.0125, 0.0165, radius)) as unknown as Vec4);
    const turn = profile.z.add(profile.x.div(profile.y.max(0.01)).mul(1.1)), shown = profile.w.mul(smoothstep(0.3, 1, fwidth(profile.z)).oneMinus());
    wound = sin(turn).mul(shown);
    (r = profile.y.mul(sin(profile.z.add(0.9)).mul(shown).mul(0.04).add(1))), (d = profile.x.abs());
  } else {
    const profile = varying(vec2(extent, radius).div(pixel));
    (r = profile.y), (d = profile.x.abs());
  }
  let share = clamp(r.sub(d).add(0.5), 0, 1).sub(clamp(r.negate().sub(d).add(0.5), 0, 1));
  const away = length(positionView);
  if (near) share = share.mul(smoothstep(near[0], near[1], away));
  if (far) share = share.mul(smoothstep(far[0], far[1], away).oneMinus());
  m.opacityNode = share;
  if (steel) {
    // The round of the rope: square to its line, from edge to edge of the ribbon, so that one thinner than a pixel still takes the light of all of it.
    const inView = (v: Vec3) => (cameraViewMatrix.mul(vec4(v, 0)) as unknown as Vec4).xyz, over = side.div(max(side.length(), 0.0001)) as Vec3;
    const up = varying(vec4(inView(over), extent.div(radius.add(pixel.mul(0.5))))) as unknown as Vec4, front = varying(inView(cross(path.xyz, over) as unknown as Vec3)) as unknown as Vec3;
    const x = clamp(up.w, -0.97, 0.97);
    m.normalNode = up.xyz.mul(x).add(front.mul(float(1).sub(x.mul(x)).sqrt())).normalize() as unknown as typeof m.normalNode;
    m.colorNode = vec4(vec3(steel[0], steel[1], steel[2]).mul(attribute('tone', 'float') as unknown as Float), 1);
    m.userData.lampBeam = 1;
    return m;
  }
  const black = mix(vec3(0.0005, 0.0007, 0.001), vec3(0.016, 0.018, 0.02), SKY.isSun);
  m.colorNode = vec4(wound ? black.mul(wound.mul(0.28).add(1)) : black, 1);
  return m;
}

/** `facing`: for one that takes light and shade (`wireMaterial`'s `steel`), the way the face looks that it lies on: the shadow's filter compares with that;
 * `tone`: how much of the steel's colour the weather has left it */
export interface Cable { points: THREE.Vector3[]; radius: number; facing?: THREE.Vector3; tone?: number }

/** One mesh, no per-frame tessellation: ribbons (`wireMaterial`). */
export function cableMesh(cables: readonly Cable[], material: THREE.Material = wireMaterial()) {
  const xyz: number[] = [], paths: number[] = [], normals: number[] = [], tones: number[] = [], index: number[] = [];
  const tangent = new THREE.Vector3();
  for (const { points, radius, facing, tone = 1 } of cables) {
    for (let i = 0; i < points.length; i++) {
      tangent.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
      const j = xyz.length / 3;
      for (const r of [-radius, radius]) {
        xyz.push(points[i].x, points[i].y, points[i].z);
        paths.push(tangent.x, tangent.y, tangent.z, r);
        if (facing) normals.push(facing.x, facing.y, facing.z), tones.push(tone);
      }
      if (i) index.push(j - 2, j, j + 1, j + 1, j - 1, j - 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('wire', new THREE.Float32BufferAttribute(paths, 4));
  if (normals.length === xyz.length) {
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('tone', new THREE.Float32BufferAttribute(tones, 1));
  }
  g.setIndex(index);
  return new THREE.Mesh(g, material);
}
