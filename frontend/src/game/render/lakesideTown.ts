import * as THREE from 'three';
import { mergedBounds } from './sceneryBounds';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, attribute, float, fract, fwidth, length, materialColor, max, mix, positionWorld, smoothstep, step, texture, uniform, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { f1Point, KIRIFURI_F1 as F1, KIRIFURI_TOWN as TOWN, type TownPoint } from '../track/kirifuriTown';
import type { Float, Vec4 } from './tslNoise';
import type { Lamp } from './TrackScenery';
import { prop, type PropModel } from './props';
import { PAVING, promenadePosts, SIDEWALK } from './townStreets';

/** Daylight, weather and the live controls change numbers on a single shader. Alpha in the
 * emission map is room data, not transparency. Values 8 and 16..255 survive WebP decoding,
 * including the extremely thin strokes on the two hotel name boards. See town_kit.py. */
const share = uniform(0.45), lamps = uniform(1);
export const town = {
  get share() { return share.value; },
  set share(v: number) { share.value = THREE.MathUtils.clamp(v, 0, 1); },
  get lamps() { return lamps.value; },
  set lamps(v: number) { lamps.value = Math.max(0, v); },
};

export function roomGlow(cell: Vec4, shift: Float, far: Float) {
  // Keep the lobby, stairs, bulbs and signs lit even at zero occupancy. Different address
  // shifts give buildings sharing a texture different sets of occupied rooms.
  const number = fract(cell.a.add(shift));
  const always = step(cell.a, float(12 / 255));
  const occupied = step(share, number).oneMinus();
  return cell.rgb.mul(max(always, mix(occupied, share, far))).mul(lamps).mul(2.6);
}

interface Site { x: number; y: number; z: number; yaw: number }

/** These dimensions are in the GLB's frame at grade, independent of the roof furniture, the
 * projecting awnings and the foundation that also enter the bounding box. See town_{hotel,house_a}.py. */
const HOTEL = { w: 46.35, d: 15, h: 24.5 };
const HOUSE = { w: 9.1, d: 7.28, h: 6.9 };
const PAINT = [0xfff7ed, 0xbcc6bd, 0xe9dcce, 0xa6b4c3, 0xbca89b, 0xe1dfd8];

function windows(source: THREE.MeshStandardMaterial) {
  const m = new MeshStandardNodeMaterial();
  // WebGPU has no scalar unorm8 vertex format. Pack the address with the siding tint.
  const address = attribute('address', 'vec4');
  m.colorNode = materialColor.mul(vec4(address.rgb, 1));
  m.side = source.side;
  m.map = source.map;
  m.normalMap = source.normalMap;
  m.normalScale.copy(source.normalScale);
  m.roughnessMap = source.roughnessMap;
  m.metalnessMap = source.metalnessMap;
  m.aoMap = source.aoMap;
  m.metalness = source.metalness;
  m.roughness = source.roughness;
  m.color.copy(source.color);
  m.emissiveMap = source.emissiveMap;
  if (m.map) m.map.anisotropy = 4;
  if (m.emissiveMap) {
    const t = m.emissiveMap;
    t.anisotropy = 4;
    m.emissiveNode = Fn(() => {
      const cell = texture(t).toVar();
      return roomGlow(cell, address.w, smoothstep(0.9, 3.2, length(fwidth(positionWorld))));
    })();
  }
  m.userData.lampBeam = 1;
  return m;
}

/** Once per course. Keep one draw per atlas, with the correct sign and drive for each hotel.
 * The alternative to the two copies was to send both overlapping signs through every shadow pass. */
function block(name: string, model: PropModel | null, sites: readonly Site[], hotel: boolean, shadows: boolean, covers: number[]) {
  const { w, d, h } = hotel ? HOTEL : HOUSE;
  const pieces: THREE.BufferGeometry[] = [];
  for (const [i, site] of sites.entries()) {
    const frame = new THREE.Matrix4().makeRotationY(site.yaw).setPosition(site.x, site.y, site.z);
    const color = new THREE.Color(hotel ? (i === 0 ? 0xffffff : 0xe8f0f2) : PAINT[i % PAINT.length]);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = new THREE.Vector3(u * w / 2, h, v * d / 2).applyMatrix4(frame);
      covers.push(p.x, p.z);
    }
    covers.push(site.y + h);
    const shapes = model?.pieces.filter((a) => a.sign === undefined || a.sign === i).map((a) => a.geometry.clone())
      ?? [new THREE.BoxGeometry(w, h + 0.5, d).translate(0, (h - 0.5) / 2, 0)];
    for (const g of shapes) {
      g.applyMatrix4(frame);
      const count = g.getAttribute('position').count;
      const paint = new THREE.BufferAttribute(new Uint8Array(count * 4), 4, true);
      for (let j = 0; j < count; j++) paint.setXYZW(j, color.r, color.g, color.b, ((i * 97) % 255) / 255);
      g.setAttribute('address', paint);
      pieces.push(g);
    }
  }
  const mat = windows(model?.pieces[0].material ?? new THREE.MeshStandardMaterial({ color: 0xad9f8a, roughness: 0.85 }));
  const mesh = new THREE.Mesh(mergeGeometries(pieces)!, mat);
  mergedBounds(mesh, pieces);
  mesh.name = name;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  return mesh;
}

export function lakesideTown(shadows: boolean, covers: number[], lights: Lamp[], sodium: THREE.Color, led: THREE.Color) {
  const group = new THREE.Group();
  group.name = 'town';
  group.add(block('town-hotel', prop('townHotel'), [TOWN.hotel, F1.hotel], true, shadows, covers));
  group.add(block('town-house', prop('townHouse'), TOWN.houses, false, shadows, covers));
  const pole = ([x, z]: TownPoint, [u, v]: TownPoint, { level, access }: typeof F1 | typeof TOWN, color: THREE.Color, lakefront = false, rise = SIDEWALK) =>
    lights.push({ position: new THREE.Vector3(x, level + rise, z), aim: new THREE.Vector3(u, level + rise, v), color: color.clone(), s: access.s, lakefront });
  for (const x of [-143, -116, -82, -50]) pole([x, 1006.45], [x, 1003], TOWN, sodium);
  pole([-31.5, 1026], [-36, 1027], TOWN, led);
  for (const [x, z] of promenadePosts) pole([x, z], [x, z - 4], TOWN, sodium, true, PAVING);
  for (const x of [-26, 26]) pole(f1Point(x, 7.5), f1Point(x, 14), F1, led, true);
  return group;
}
