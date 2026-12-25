import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, attribute, exp, float, fract, fwidth, length, materialColor, materialEmissive, max, min, mix, modelScale, positionLocal, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { sameSurroundings } from './carSurface';
import { diodes, redGlow } from './lampGlass';
import { retroreflective } from './retroreflect';
import { plainValue } from './ownRefresh';

/**
 * Lens functions survive consolidation into the trim atlas. nextkit.py stores the swatch
 * rectangles in Blender UVs in glTF extras. Resolve them once on the template in vehicle metres,
 * after merging (the original nodes carry a quantisation scale). No per-fragment atlas search,
 * extra lamp mesh, shadow or texture. A missing swatch stays part of the ordinary trim.
 */
interface Atlas {
  where: Record<string, ['rect', number, number, number, number] | ['cell', number, number]>;
  cell: number;
}

// W holds a plate on plate geometry. On the SU7's trim it is the place across its reversing strips.
const REVERSE = 0, REFLEX = 1, STOP = 2, PLATE = 3, APERTURE = 3;
const LIGHTS = new Set(['lens_reflex', 'lens_clear', 'lamp_clear', 'reflector', 'rear_red', 'reverse', 'lens_red']);

// The cars whose `lens_clear` is the reversing lamp (one line per car).
const CLEAR_REVERSES = new Set([
  's15',
  'r34',
  'supra',
  'hayate',
]);
// The cars whose `lens_red` above 0.8 m is the high stop lamp.
const RED_STOPS = new Set([
  'r34',
  'supra',
]);

function classify(name: string, id: string, p: THREE.Vector3) {
  if (p.z > -1) return -1;
  switch (name) {
    case 'lens_reflex': return REFLEX;
    case 'reflector':
      // The SU7 also uses this red swatch for the model badge on the boot.
      return id !== 'su7' || p.y < 0.52 ? REFLEX : -1;
    case 'rear_red': return p.y > 0.7 ? STOP : REFLEX;
    case 'lens_red': return RED_STOPS.has(id) && p.y > 0.8 ? STOP : -1;
    case 'lamp_clear': return id === 'raijin' ? STOP : -1;
    case 'reverse': return REVERSE;
    case 'lens_clear': return CLEAR_REVERSES.has(id) ? REVERSE : -1;
  }
  return -1;
}

/** The two white raijin bulbs share the rear lens atlas with red and amber bulbs.
 * Locate their midpoint on each lens through its triangles, even after mesh merging. */
function combinedSockets(mesh: THREE.Mesh, boxes: THREE.Box3[]) {
  const { index, attributes: { uv, position } } = mesh.geometry;
  const centre = new THREE.Vector3((0.225 - 0.0125) / 0.545, (0.15 - 0.0635) / 0.265, 0);
  const triangle = new THREE.Triangle(), w = new THREE.Vector3(), p = new THREE.Vector3();
  const corners = [triangle.a, triangle.b, triangle.c], ids = [0, 0, 0];
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    for (let j = 0; j < 3; j++) {
      const n = ids[j] = index ? index.getX(i + j) : i + j;
      corners[j].set(uv.getX(n), uv.getY(n), 0);
    }
    if (!triangle.getBarycoord(centre, w) || Math.min(w.x, w.y, w.z) < -1e-5) continue;
    p.set(0, 0, 0);
    for (let j = 0; j < 3; j++) p.addScaledVector(corners[j].fromBufferAttribute(position, ids[j]), w.getComponent(j));
    p.applyMatrix4(mesh.matrixWorld);
    if (p.z < -1) boxes[Number(p.x > 0)].expandByPoint(p);
  }
}

/** Plain numbers in glTF scene user data survive the template's Object3D.clone(). */
export function reverseSockets(root: THREE.Object3D): THREE.Vector3[] {
  const positions = root.userData.reverseSockets as number[][] | undefined;
  return positions?.map((p) => new THREE.Vector3().fromArray(p)) ?? [];
}

export function identifyOptics(id: string, root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  const lenses = [new THREE.Box3(), new THREE.Box3()];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const { name, userData } = mesh.material;
    if (name === 'taillight' && id === 'raijin' && mesh.geometry.hasAttribute('uv')) combinedSockets(mesh, lenses);
    if (name !== 'plate' && (name !== 'trim' || !userData.swatches)) return;
    const { position, uv: coords } = mesh.geometry.attributes;
    if (!coords) return;
    const atlas: Atlas = name === 'plate' ? { where: {}, cell: 0 } : JSON.parse(userData.swatches);
    const boxes = Object.entries(atlas.where).filter(([key]) => LIGHTS.has(key)).map(([key, b]) => {
      const half = b[0] === 'cell' ? atlas.cell / 2 : 0;
      return { key, x: b[1] - half, y: b[2] - half, w: b[0] === 'rect' ? b[3] - b[1] : atlas.cell, h: b[0] === 'rect' ? b[4] - b[2] : atlas.cell };
    });
    if (!boxes.length && name !== 'plate') return;
    let bits: Uint8Array | null = null;
    for (let j = 0; j < position.count; j++) {
      point.fromBufferAttribute(position, j).applyMatrix4(mesh.matrixWorld);
      if (point.z > -1) continue;
      let code = name === 'plate' ? PLATE : -1;
      const u = coords.getX(j), v = 1 - coords.getY(j);
      for (const b of boxes) {
        const du = u - b.x, dv = v - b.y;
        if (du < -0.0001 || du > b.w + 0.0001 || dv < -0.0001 || dv > b.h + 0.0001) continue;
        code = classify(b.key, id, point);
        break;
      }
      if (id === 'su7' && code === REVERSE) {
        // the strips' two edges (su7_tail.py) are ±1 of the coordinate across them
        const above = point.y > 0.8492 - 0.009 * (Math.abs(point.x) - 0.514);
        bits ??= new Uint8Array(position.count * 4);
        bits[j * 4 + APERTURE] = 128 + (above ? 32 : -32);
      }
      if (code < 0) continue;
      if (code === REVERSE) lenses[Number(point.x > 0)].expandByPoint(point);
      bits ??= new Uint8Array(position.count * 4);
      bits[j * 4 + code] = 255;
    }
    if (bits) mesh.geometry.setAttribute('optics', new THREE.BufferAttribute(bits, 4, true));
  });
  const sockets = lenses.filter((box) => !box.isEmpty()).map((box) => box.getCenter(new THREE.Vector3()));
  // A single central reversing light can have geometry on both sides of x = 0.
  if (sockets.length === 2 && sockets[0].distanceTo(sockets[1]) < 0.12) sockets[0].lerp(sockets.pop()!, 0.5);
  root.userData.reverseSockets = sockets.map((p) => p.toArray());
}

// One shader graph per kind of surface. The three switches belong to the instance being drawn.
export const TAIL_LEVEL = { day: 0.9, night: 3.4, brake: 9 };
const dark = new THREE.Vector3();
const switches = plainValue(uniform(dark)).onObjectUpdate(({ object }) => (object?.userData.rearLights as THREE.Vector3 | undefined) ?? dark);
const functions = attribute('optics', 'vec4');
const redReturn = functions.g.mul(0.38);
/** The stop lamp behind the rear window: a row of diodes 11 mm apart in a red channel; from afar one even bar. */
const highStop = Fn(() => {
  const x = positionLocal.x.mul(modelScale.x).div(0.011), wide = fwidth(x);
  // (a square is a product: `pow` of a negative number is not a number)
  const off = fract(x).sub(0.5).div(0.2), diode = exp(off.mul(off).negate()).div(0.354);
  const light = mix(diode.mul(0.75).add(0.25), 1, smoothstep(0.3, 0.8, wide));
  return diodes(light).mul(switches.y);
})();
const lensLight = Fn(() => {
  const clear = materialColor.rgb.mul(0.87).add(0.13);
  // The fourth channel is unused on trim with real plates. Reserve 0
  // for full-width bulbs. One half-width of an aperture is 32 codes.
  const y = functions.w;
  const px = fwidth(y).max(1e-5);
  const delta = y.sub(128 / 255).abs();
  // Intersection of the pixel footprint with the strip, in units of the footprint.
  const coverage = min(px.mul(0.5).add(32 / 255).sub(delta), 64 / 255).div(px).saturate();
  const strip = mix(vec3(0.44, 0.5, 0.56), clear, functions.r).mul(coverage);
  const white = mix(clear.mul(functions.r), strip, smoothstep(0, 0.01, y)).mul(vec3(7.5, 7, 5.8)).mul(switches.x);
  const stop = highStop.mul(functions.b);
  return white.add(stop);
})();
const plateLight = Fn(() => {
  // A pair of warm lamps under the lip above the rear plate. The lower edge remains in shade.
  const across = uv().x.sub(0.5).abs().sub(0.28).mul(4);
  const down = uv().y.mul(1.3);
  const falloff = float(0.25).div(across.mul(across).add(down.mul(down)).add(0.52));
  return materialColor.rgb.mul(vec3(0.9, 0.79, 0.65)).mul(falloff).mul(functions.w).mul(switches.z);
})();

// The saloon's clear and red chambers share the tail-lens texture. In its lens frame
// (raijin_fittings.py `lens_uv`), the two inner bulbs are white, the outer two amber.
const combined = Fn(() => {
  const p = uv().mul(vec2(0.545, -0.265)).add(vec2(-0.225, 0.15));
  const near = min(length(p.sub(vec2(-0.015, 0.078))), length(p.sub(vec2(-0.01, 0.049))));
  const white = smoothstep(0.006, 0.023, near).oneMinus().mul(switches.x);
  const color = materialColor.rgb;
  const red = smoothstep(0.03, 0.13, color.r.sub(max(color.g, color.b)));
  return redGlow(materialEmissive.mul(red)).add(vec3(7.5, 7, 5.8).mul(white));
})();

// The centre of the SU7 light guide stays at the position-light level. Only
// the arcs brake (su7.py `lamps`: u runs along the guide).
const arcs = Fn(() => {
  const lobe = smoothstep(0.241, 0.258, uv().x.sub(0.5).abs());
  const level = mix(float(TAIL_LEVEL.day), TAIL_LEVEL.night, switches.z).div(TAIL_LEVEL.brake);
  return redGlow(materialEmissive.mul(mix(float(1), level, switches.y.mul(lobe.oneMinus()))), true);
})();

// The Cybertruck's lens (cybertruck.py `lamps`) has a smoked, darker band on either side
// of the central stop light. Lit, the bar is even (`lens_glow.py`). Under braking the
// two corner units (u > 0.5) and the central third light remain on.
const truckBar = Fn(() => {
  const band = smoothstep(0.101, 0.105, uv().x.sub(0.25).abs()).mul(smoothstep(0.496, 0.5, uv().x).oneMinus());
  return redGlow(materialEmissive.mul(mix(float(1), switches.y.oneMinus(), band)), true);
})();

export function wireOptics(mesh: THREE.Mesh, id: string, state: THREE.Vector3) {
  const source = mesh.material as THREE.MeshStandardMaterial;
  if (!source.isMeshStandardMaterial) return;
  const lamp = source.name === 'taillight'
    ? id === 'raijin' ? combined : id === 'su7' ? arcs : id === 'cybertruck' ? truckBar : null
    : source.name === 'lightstrip' && id === 'u9' ? highStop : null;
  if (source.name === 'plate' && !mesh.geometry.hasAttribute('optics')) retroreflective(source, 'sheet');
  if (!mesh.geometry.hasAttribute('optics') && !lamp) return;
  const mat = new MeshStandardNodeMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(mat, source);
  sameSurroundings(mat, source);
  mesh.userData.rearLights = state;
  if (lamp) mat.emissiveNode = lamp;
  else if (source.name === 'plate') {
    mat.emissiveNode = plateLight;
    retroreflective(mat, 'sheet');
  } else {
    mat.emissiveNode = lensLight;
    retroreflective(mat, 'lens', redReturn);
  }
  mesh.material = mat;
  return mat;
}
