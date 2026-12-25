import * as THREE from 'three';
import { EDWARDS_FIELD as field, EDWARDS_ROUTE as route, edwardsFrame } from '../track/courseDesign';
import { edwardsShore } from '../track/landforms';
import { noise2, rng, smoothstep } from '../util/math';

const TAU = Math.PI * 2;
const frame = edwardsFrame();
type Facilities = { fuelA: number; fuelB: number; arffA: number; arffB: number };
type Plant = { a: number; b: number; radius: number; height: number; kind: 'joshua' | 'sage' | 'creosote' | 'bush' | 'brush' | 'weed' };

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

/**
 * Quality ultra: the desert is not empty. From the runway's clear area on (305 m) creosote and saltbush stand a few
 * metres apart, thinner towards the lake; between the taxiway and them the ground is scraped, and only what the summer
 * dried stands on it: tufts under 30 cm, thickest along the asphalt's edge, where the rain runs off.
 * `near`: the shrubs within some 100 m of the way to the runway, to be drawn whole and with their shadows (at dawn six
 * times as long as they are high). `low`: the weeds, and the brush beyond, of six triangles: from the runway it is what
 * makes the horizon rough.
 */
export function desertGrowth(sites: Facilities) {
  const random = rng(2311), near: Plant[] = [], low: Plant[] = [];
  const { length } = field.runway, { apron, taxiway } = field;
  const way = route.startA - route.rampLen - route.turn;
  /** more where the ground holds water, and none in some places */
  const share = (a: number, b: number) => 0.12 + 1.35 * smoothstep(0.36, 0.66, 0.5 + noise2(a / 47 + 3, b / 34 - 8) * 0.65 + noise2(a / 13, b / 13 + 40) * 0.35);
  function sow(count: number, a0: number, a1: number, b0: number, b1: number, whole: boolean) {
    for (let i = 0; i < count; i++) {
      const a = a0 + random() * (a1 - a0), b = b0 + random() ** 1.35 * (b1 - b0), size = 0.38 + 0.75 * random() ** 1.4, kind = whole ? 'bush' : 'brush';
      if (random() > share(a, b) * smoothstep(length - 120, length - 1500, a)) continue;
      // (beyond the flight line's own strip of ground: nothing is built there but behind the ramp)
      const within = Math.min(Math.abs(b), 565 - size - 0.01);
      if (!canGrow(a, Math.sign(b) * within, size, false, sites) || (b > 565 && a > apron.a0 - 260 && a < apron.a1 + 260)) continue;
      const height = size * (0.66 + random() * 0.45);
      (whole ? near : low).push({ a, b, radius: size, height, kind });
    }
  }
  sow(1300, -150, way + 60, 305, 336, true);
  sow(3400, -150, way + 60, 437, 492, true);
  sow(5200, -150, way + 60, 492, 860, false);
  sow(5000, way + 60, 4080, 305, 900, false);
  sow(11500, -240, length - 160, -305, -800, false);
  // the taxiway's edges, metres from its centre line: the pavement ends at 11.5
  for (let i = 0; i < 11500; i++) {
    const a = 60 + random() * (way - 80), side = random() < 0.5 ? -1 : 1;
    const out = i % 4 ? 11.7 + 46 * random() ** 1.9 : 11.55 + 0.5 * random();
    const b = taxiway + side * out;
    if (random() > share(a + 900, b) * (i % 4 ? 0.8 : 0.62)) continue;
    const size = (0.11 + 0.22 * random() ** 1.7) * (i % 4 ? 1 : 0.8);
    low.push({ a, b, radius: size, height: size * (0.7 + 0.45 * random()), kind: 'weed' });
  }
  return { near, low };
}

const bark = new THREE.Color('#725843'), skirt = new THREE.Color('#947144');
const olive = new THREE.Color('#586536'), yucca = new THREE.Color('#74874b');
const sage = new THREE.Color('#868c6e'), creosote = new THREE.Color('#777739');
const straw = new THREE.Color('#d6c08e'), dead = new THREE.Color('#9a8868'), greasewood = new THREE.Color('#6d7040');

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

  // What grows out of one root and is seen from both sides: the light falls on it as on the round of the whole plant.
  const shoots: number[] = [];
  const leafOf = () => (random() < 0.6 ? greasewood : random() < 0.62 ? sage : dead);

  // A shrub as it stands: sprays from the root in every direction, ragged at the top, open at the foot.
  function bush(p: Plant, yaw: number) {
    const leaf = leafOf(), tone = 0.72 + random() * 0.42, n = 13;
    for (let i = 0; i < n; i++) {
      const theta = yaw + i * 2.39996 + random() * 0.5, rise = 0.1 + 1.38 * ((i + 0.5) / n) ** 0.8;
      const c = Math.cos(theta), s = Math.sin(theta), long = 0.74 + 0.26 * random();
      const out = Math.cos(rise) * p.radius * long, up = Math.sin(rise) * p.height * (0.72 + 0.28 * random()), w = p.radius * (0.15 + 0.1 * random());
      const first = point(c * out * 0.08, -0.03, s * out * 0.08, bark, 0.3);
      point(c * out * 0.62 - s * w, up * 0.66, s * out * 0.62 + c * w, leaf, tone * (0.5 + 0.2 * random()));
      point(c * out * 0.62 + s * w, up * 0.66, s * out * 0.62 - c * w, leaf, tone * (0.62 + 0.2 * random()));
      point(c * out, up, s * out, leaf, tone * (0.92 + 0.3 * random()));
      indices.push(first, first + 1, first + 2, first + 2, first + 1, first, first + 1, first + 3, first + 2, first + 2, first + 3, first + 1);
      shoots.push(first, 4, c * Math.cos(rise), 0.35 + Math.sin(rise), s * Math.cos(rise));
    }
  }

  // The same from far away: a ragged heap that stands on the ground.
  function brush(p: Plant, yaw: number) {
    const leaf = leafOf(), tone = 0.62 + random() * 0.4, first = pos.length / 3, n = 5;
    for (let i = 0; i < n; i++) {
      const theta = yaw + (i + random() * 0.5) * TAU / n, r = p.radius * (0.62 + 0.38 * random()), high = p.height * (random() < 0.45 ? 0.5 + 0.3 * random() : -0.05);
      point(Math.cos(theta) * r, high, Math.sin(theta) * r, leaf, tone * (high > 0 ? 0.9 : 0.45));
    }
    point((random() - 0.5) * p.radius * 0.7, p.height, (random() - 0.5) * p.radius * 0.7, leaf, tone * 1.1);
    for (let i = 0; i < n; i++) indices.push(first + i, first + n, first + (i + 1) % n);
  }

  // Dry stalks from one root. They take the light as the ground does: both faces, the normal upwards.
  function weed(p: Plant, yaw: number) {
    const colour = random() < 0.66 ? straw : random() < 0.55 ? dead : sage, tone = 0.7 + 0.5 * random();
    for (let i = 0; i < 9; i++) {
      const theta = yaw + i * 2.39996 + random() * 0.6, out = p.radius * (0.15 + 0.85 * Math.sqrt((i + random()) / 9)), w = p.radius * 0.085 + 0.004;
      const c = Math.cos(theta), s = Math.sin(theta), first = pos.length / 3;
      point(-s * w, -0.02, c * w, colour, tone * 0.55);
      point(s * w, -0.02, -c * w, colour, tone * 0.55);
      point(c * out, p.height * (1.08 - 0.5 * (out / p.radius) * random()), s * out, colour, tone * (0.85 + 0.3 * random()));
      indices.push(first, first + 1, first + 2, first + 2, first + 1, first);
      shoots.push(first, 3, c * 0.45, 0.8, s * 0.45);
    }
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
    else if (p.kind === 'bush') bush(p, yaw);
    else if (p.kind === 'brush') brush(p, yaw);
    else if (p.kind === 'weed') weed(p, yaw);
    else shrub(p, yaw);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Uint8BufferAttribute(colors, 4, true));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < shoots.length; i += 5) {
    const long = Math.hypot(shoots[i + 2], shoots[i + 3], shoots[i + 4]);
    for (let j = 0; j < shoots[i + 1]; j++) normal.setXYZ(shoots[i] + j, shoots[i + 2] / long, shoots[i + 3] / long, shoots[i + 4] / long);
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = material.name = 'airbase-flora';
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  return mesh;
}
