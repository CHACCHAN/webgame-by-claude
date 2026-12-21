import * as THREE from 'three';
import { EDWARDS_FIELD as field, EDWARDS_ROUTE as route, edwardsFrame } from '../track/courseDesign';
import { edwardsShore } from '../track/landforms';
import { rng } from '../util/math';

const TAU = Math.PI * 2;
const frame = edwardsFrame();
type Facilities = { fuelA: number; fuelB: number; arffA: number; arffB: number };
type Plant = { a: number; b: number; radius: number; height: number; kind: 'joshua' | 'sage' | 'creosote' };

/** Reserve the whole crown. The ground shader starts mixing in clay up to 31 m before the shore. */
function canGrow(a: number, b: number, r: number, tree: boolean, sites: Facilities) {
  if (Math.abs(b) - r < (tree ? 400 : 305) || Math.abs(b) + r > 565) return false;
  if (a - r < -250 || a + r > field.runway.length - 140 || a + 2 * r > edwardsShore(b) - 32) return false;
  const { apron, taxiway } = field;
  if (a + r > apron.a0 - 90 && a - r < apron.a1 + 90 && b + r > apron.b0 - 80) return false;
  // Include the metre of lateral adjustment in edwardsDesign and both bends off the ramp.
  const lead = route.startA - route.rampLen - route.turn, clearance = 55 + 2;
  if (a + r > -120 && a - r < lead + clearance && Math.abs(b - taxiway) < clearance + r) return false;
  if (a + r > lead - route.turn - clearance && a - r < lead + clearance && b > taxiway) return false;
  if (a + r > -120 && a - r < 210 && b + r > -20 && b - r < taxiway + 60) return false;
  if (a + r > 88 && a - r < 154 && b + r > 415 && b - r < 474) return false;
  if (Math.hypot(a - sites.fuelA, b - sites.fuelB) < 75 + r) return false;
  if (Math.hypot(a - sites.arffA, b - sites.arffB) < 60 + r) return false;
  return !(a + r > 4100 && b + r > 140 && b - r < 550);
}

/** Irregular drifts with a mature plant and smaller neighbours. Spend more of the budget on the
 * two sides of the taxiway and the approach from the apron. Low keeps the same first drifts. */
export function scrubPlants(detail: number, sites: Facilities) {
  const random = rng(423);
  const plants: Plant[] = [];
  function plant(a: number, b: number, tree: boolean, sage: boolean, size: number) {
    // A Joshua arm reaches 1.78 m from the trunk and its rosette another 0.75 m.
    const radius = tree ? 2.6 : size;
    if (!canGrow(a, b, radius, tree, sites)) return false;
    for (const p of plants) {
      if (Math.abs(a - p.a) > radius + p.radius) continue;
      if ((a - p.a) ** 2 + (b - p.b) ** 2 < (radius + p.radius) ** 2) return false;
    }
    const height = tree ? 3.2 + random() * 3.5 : size * ((sage ? 0.71 : 0.79) + random() * 0.41);
    plants.push({ a, b, radius, height, kind: tree ? 'joshua' : sage ? 'sage' : 'creosote' });
    return true;
  }

  for (let i = 0; i < (detail ? 140 : 70); i++) {
    const zone = random();
    let a = -180 + random() * (field.runway.length - 50);
    let b = (random() < 0.5 ? -1 : 1) * (308 + random() * 253);
    if (zone < 0.26) {
      a = 30 + random() * 1850;
      b = random() < 0.38 ? 308 + random() * 13 : 442 + random() * 103;
    } else if (zone < 0.38) {
      a = route.startA - route.rampLen + 20 + random() * 690;
      b = 335 + random() * 140;
    }
    const tree = Math.abs(b) > 403 && random() < 0.47;
    const sage = random() < 0.37;
    if (!plant(a, b, tree, sage, 0.91 + random() * 0.65)) continue;
    const angle = random() * Math.PI;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const length = 9 + 25 * random(), count = 2 + Math.floor(random() * 6);
    for (let j = 0; j < count; j++) {
      const u = length * (random() - 0.45), v = (random() - 0.5) * 13;
      plant(a + dx * u - dz * v, b + dz * u + dx * v, tree && j === 0 && random() < 0.22,
        random() < 0.8 ? sage : !sage, 0.43 + random() * 0.73);
    }
  }
  return plants;
}

const bark = new THREE.Color('#725843'), skirt = new THREE.Color('#947144');
const olive = new THREE.Color('#586536'), yucca = new THREE.Color('#74874b');
const sage = new THREE.Color('#868c6e'), creosote = new THREE.Color('#777739');

/** One opaque indexed mesh including all trunks. No per-plant objects, alpha masks or frame updates. */
export function buildAirbaseScrub(plants: readonly Plant[], ground: (x: number, z: number) => number, shadows: boolean) {
  const pos: number[] = [], colors: number[] = [], indices: number[] = [];
  const random = rng(709);
  let x = 0, y = 0, z = 0, close = false;
  function point(dx: number, dy: number, dz: number, color: THREE.Color, light: number) {
    const i = pos.length / 3;
    pos.push(x + dx, y + dy, z + dz);
    // Linear vertex colours. Four bytes keep the attribute aligned on both backends.
    const k = 255 * light;
    colors.push(Math.round(color.r * k), Math.round(color.g * k), Math.round(color.b * k), 255);
    return i;
  }

  // One broad skirt with a folded, pointed shoot on each sector.
  function fan(foot: number, hub: number, n: number) {
    for (let i = 0; i < n; i++) {
      const j = hub + 1 + 2 * i, k = hub + 1 + 2 * ((i + 1) % n), tip = j + 1;
      indices.push(foot, j, k, k, j, tip, hub, k, tip, j, hub, tip);
    }
  }

  // Silver sage stays low and dense. Creosote opens out, with its shoots above the centre.
  function shrub(p: Plant, yaw: number) {
    const compact = p.kind === 'sage';
    const leaf = compact ? sage : creosote;
    const tone = 0.71 + random() * 0.44;
    const foot = point(0, -(compact ? 0.34 : 0.25) * p.height, 0, bark, 0.16);
    const lean = p.radius * (random() - 0.5) * 0.48;
    const hub = point(lean * Math.cos(yaw), p.height * (compact ? 1 : 0.5), lean * Math.sin(yaw),
      leaf, compact ? tone : tone * 0.54);
    const n = Math.round(p.radius * (close ? 3.2 : 2.2) + 1.9);
    for (let i = 0; i < n; i++) {
      const theta = yaw + i * TAU / n;
      const outer = theta + (0.26 + random() * 0.46) * TAU / n;
      const width = p.radius * (0.56 + random() * 0.29);
      const tip = p.radius * (0.58 + random() * 0.42);
      const rise = i === 0 ? (compact ? 0.81 : 1) : 0.54 + random() * 0.45;
      point(Math.cos(theta) * width, p.height * (0.23 + random() * 0.21), Math.sin(theta) * width,
        leaf, tone * (0.22 + random() * 0.26));
      point(Math.cos(outer) * tip, p.height * rise, Math.sin(outer) * tip, leaf, tone * (0.39 + rise * 0.76 + random() * 0.46));
    }
    fan(foot, hub, n);
  }

  type Joint = [number, number, number];

  // The skirt of spent leaves hugs the limb under the spreading and upright blades.
  function rosette([bx, by, bz]: Joint, [cx, cy, cz]: Joint, radius: number) {
    const t = Math.min(1, radius * 0.63 / (cy - by));
    const foot = point(cx + (bx - cx) * t, cy + (by - cy) * t, cz + (bz - cz) * t, skirt, 0.94);
    const hub = point(cx, cy + radius * 0.33, cz, olive, 0.77);
    const yaw = random() * TAU, n = close ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const theta = yaw + i * TAU / n;
      const outer = theta + (0.42 + random() * 0.16) * TAU / n;
      const high = i % 2 === 0;
      const width = radius * (0.55 + random() * 0.14);
      const r = radius * (high ? 0.61 + random() * 0.19 : 0.84 + random() * 0.16);
      const rise = i === 0 ? 1 : high ? 0.98 - random() * 0.39 : random() * 0.57 - 0.18;
      point(cx + width * Math.cos(theta), cy - radius * (0.2 + random() * 0.08), cz + width * Math.sin(theta),
        olive, 0.54 + random() * 0.34);
      point(cx + r * Math.cos(outer), cy + radius * rise, cz + r * Math.sin(outer),
        rise < -0.1 ? skirt : yucca, 0.59 + rise * 0.5 + random() * 0.48);
    }
    fan(foot, hub, n);
  }

  const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), offset = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  // Keep the cross section of a spreading limb round as it turns up into its crown.
  function stem(root: Joint, bend: Joint, end: Joint, width: number, n: number, crown: number) {
    const yaw = random() * TAU;
    const start = pos.length / 3;
    const path = [root, bend, end];
    for (let j = 0; j < 3; j++) {
      const [cx, cy, cz] = path[j];
      const [ax, ay, az] = j === 2 ? bend : root;
      const [bx, by, bz] = j === 0 ? bend : end;
      tilt.setFromUnitVectors(up, axis.set(bx - ax, by - ay, bz - az).normalize());
      const r = width * (j === 0 ? 1 : j === 1 ? 0.8 : 0.61);
      for (let i = 0; i < n; i++) {
        const theta = yaw + i * TAU / n;
        offset.set(r * Math.cos(theta), 0, r * Math.sin(theta)).applyQuaternion(tilt);
        point(cx + offset.x, cy + offset.y, cz + offset.z, j === 2 ? skirt : bark, 0.42 + 0.2 * j + 0.33 * random());
        if (j === 2) continue;
        const a = start + j * n + i, b = start + j * n + (i + 1) % n;
        indices.push(a, a + n, b, b, a + n, b + n);
      }
    }
    rosette(bend, end, crown);
  }

  function joshua(height: number, yaw: number) {
    const crown = 0.68 + 0.15 * random(), top = height - crown;
    const dx = 0.25 * Math.cos(yaw), dz = 0.25 * Math.sin(yaw);
    const fork = top * (0.34 + random() * 0.14);
    stem([0, -0.15, 0], [dx, fork, dz], [-dx, top, -dz], 0.17 + height * 0.014, 5, crown);
    const arms = height < 4 ? 1 : height > 6 ? 3 : 2;
    for (let i = 0; i < arms; i++) {
      const angle = yaw + (i + random() * 0.27) * TAU / arms;
      const length = 1.12 + random() * 0.66;
      const ex = length * Math.cos(angle), ez = length * Math.sin(angle);
      const t = i * 0.15, u = 1 - 2 * t;
      const end = fork + (top - fork) * (0.52 + t + 0.11 * random());
      stem([dx * u, fork + (top - fork) * t, dz * u], [ex * 0.89, end - 0.64, ez * 0.89],
        [ex, end, ez], 0.17, 4, 0.58 + 0.17 * random());
    }
  }

  for (const p of plants) {
    [x, z] = frame.at(p.a, p.b);
    y = ground(x, z);
    // Only this side of the field comes close to the apron or the taxiway.
    close = p.b > 0 && p.a < field.apron.a1 + 90;
    const yaw = TAU * random();
    if (p.kind === 'joshua') joshua(p.height, yaw);
    else shrub(p, yaw);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Uint8BufferAttribute(colors, 4, true));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = material.name = 'airbase-flora';
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  return mesh;
}
