import * as THREE from 'three';
import { standIn, whileProbing } from './reflectionProbe';
import { SKY } from './sky';
import { REFLECTION_LAYER } from './viewLayers';

/**
 * What of a course the reflection probe sees (`reflectionProbe.ts`; quality ultra): everything opaque and still that is
 * a draw call or two, the rails and walls at their far level, the land through a coarse stand-in of its own. The
 * forest brings its stand-ins itself (`vegetation.ts`: the impostors of the trees round the car).
 */

/**
 * Not in the reflections, by name (with all that is under it): the forest's levels and the undergrowth (picked for the
 * picture's view, and heavy), the street lamps (`fixedProps.ts`: picked per view; their light is in the coats already),
 * what is thinner than a texel (lenses, nets, fences, posts, wires, the power line: a flank looked the same without it)
 * or a dot far away (wind turbines), the rails' near level (22 000 triangles a stretch). The land is left out here for
 * its stand-ins.
 */
const LEAVE_OUT = /^(trees|overhang|clutter|street-lights|reflectors|delineators.*|fence.*|anti-glare|emergency-phones|curve-mirrors|turbines|beacons|service-wires|transformers|pass-power|windsock|operations-flag|airbase-flora|roadside-(reflector|tape|net|steel-\d+)|town-handrail)$/;

/** the group of the stand-ins (also what the garage's camera never takes for an obstacle: `Game`'s `NOT_OCCLUDING`) */
export const REFLECTED = 'reflected';

/** cells of the land's grid taken together, per axis, and into how many parts per axis it is cut (each a draw call, culled by itself) */
const NEAR_STEP = 4, FAR_STEP = 3, NEAR_PARTS = 4, FAR_PARTS = 3;
/** the near grid keeps its own cells up to this far from the road's graded edge (m; `surf.x` of `gridGeometry` knows 32 m) */
const WHOLE = 10;

/** the sky the faces show: no disc (the sun's and the moon's highlight is `coatGlint.ts`'s) and no stars */
const sky = { disc: 0, stars: 0 };
whileProbing((on) => {
  if (on) {
    sky.disc = SKY.discR.value;
    sky.stars = SKY.stars.value;
    SKY.discR.value = -1;
    SKY.stars.value = 0;
  } else {
    SKY.discR.value = sky.disc;
    SKY.stars.value = sky.stars;
  }
});

interface Grid {
  nx: number;
  nz: number;
}

/**
 * Puts a built course into the reflections: `scenery` and `environment` as they are drawn, `land` its two grids. What
 * looks after its own place there says so (`userData.mirrorsItself`: the free mode's town, whose tiles come and go,
 * `city/CityStream.ts`).
 */
export function reflectScenery(scenery: THREE.Object3D, environment: THREE.Object3D, land: { near: Grid; far: Grid }) {
  const group = new THREE.Group();
  group.name = REFLECTED;
  const walk = (o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (o.name === 'terrain-near' || o.name === 'terrain-far') {
      if (!m.isMesh) o.children.forEach(walk);
      else if (o.name === 'terrain-near') for (const part of coarseLand(m, land.near, NEAR_STEP, NEAR_PARTS)) group.add(standIn(part));
      else for (const part of coarseLand(m, land.far, FAR_STEP, FAR_PARTS)) group.add(standIn(part));
      return;
    }
    if (o.userData.mirrorsItself || LEAVE_OUT.test(o.name)) return;
    if (m.isMesh && solid(m)) {
      // (the far level is hidden in the picture where the near one is shown: the faces take it everywhere)
      if (o.name.startsWith('roadside-steel-far-')) group.add(standIn(twin(m, m.geometry)));
      else o.layers.enable(REFLECTION_LAYER);
    }
    o.children.forEach(walk);
  };
  walk(scenery);
  environment.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.layers.enable(REFLECTION_LAYER);
  });
  scenery.add(group);
  return group;
}

/** other vehicles stand in the shown one's paint up to this far from it (m) */
const VEHICLES = 45;
const mirrored = new Set<THREE.Object3D>();

/**
 * Per frame: the vehicles on the road near the shown one are in its reflections as they are drawn (their parts, not
 * their light cones and shadow hulls); the shown one itself never is.
 */
export function reflectVehicles(shown: THREE.Object3D | null, others: readonly { readonly root: THREE.Object3D }[]) {
  for (const root of mirrored) if (root === shown || !others.some((v) => v.root === root)) mirrorVehicle(root, false);
  if (!shown) return;
  for (const { root } of others) {
    if (root === shown) continue;
    // (a little further out than in, so that one at that distance does not come and go)
    const near = root.position.distanceTo(shown.position) < VEHICLES * (mirrored.has(root) ? 1.1 : 1);
    if (near !== mirrored.has(root)) mirrorVehicle(root, near);
  }
}

function mirrorVehicle(root: THREE.Object3D, on: boolean) {
  if (on) mirrored.add(root);
  else mirrored.delete(root);
  root.traverse((o) => {
    if (!on) o.layers.disable(REFLECTION_LAYER);
    else if ((o as THREE.Mesh).isMesh && o.layers.isEnabled(0) && solid(o as THREE.Mesh)) o.layers.enable(REFLECTION_LAYER);
  });
}

/** not added light without a surface (beams, halos) */
const solid = (m: THREE.Mesh) => ([] as THREE.Material[]).concat(m.material).some((x) => !x.transparent || x.depthWrite);

/** another mesh drawn as `m` is */
function twin(m: THREE.Mesh, geometry: THREE.BufferGeometry) {
  const mesh = new THREE.Mesh(geometry, m.material);
  mesh.name = m.name;
  mesh.receiveShadow = m.receiveShadow;
  mesh.renderOrder = m.renderOrder;
  return mesh;
}

/**
 * The land for the reflections: the grid's own vertices with `step` × `step` cells drawn as one, except where the road
 * is cut into it or near (there every triangle as it is), in `parts` × `parts` pieces. Reads the index in any order
 * (`groundCull.ts` sorts it for the picture's view) and leaves it alone.
 */
export function coarseLand(mesh: THREE.Mesh, { nx, nz }: Grid, step: number, parts: number): THREE.Mesh[] {
  const geo = mesh.geometry, index = geo.index!.array, surf = geo.attributes.surf?.array, position = geo.attributes.position.array;
  const cols = Math.ceil((nx - 1) / step), rows = Math.ceil((nz - 1) / step), triangles = index.length / 3;
  /** each triangle's block, or its first vertex' part, negative, where it is no cell's half */
  const block = new Int32Array(triangles), whole = new Uint32Array(cols * rows);
  const grid = nx * nz, across = Math.max(1, Math.ceil(cols / parts)), down = Math.max(1, Math.ceil(rows / parts));
  const x0 = position[0], z0 = position[2], cell = position[3] - x0;
  const partAt = (i: number, j: number) => Math.min(parts - 1, Math.floor(j / down)) * parts + Math.min(parts - 1, Math.floor(i / across));
  for (let t = 0; t < triangles; t++) {
    const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2];
    if (a < grid && b < grid && c < grid) {
      const ai = a % nx, bi = b % nx, ci = c % nx, i = Math.min(ai, bi, ci), j = Math.floor(Math.min(a, b, c) / nx);
      if (Math.max(ai, bi, ci) - i <= 1 && Math.floor(Math.max(a, b, c) / nx) - j <= 1) {
        block[t] = Math.floor(j / step) * cols + Math.floor(i / step);
        whole[block[t]]++;
        continue;
      }
    }
    const i = Math.max(0, Math.min(cols - 1, Math.floor((position[a * 3] - x0) / cell / step))), j = Math.max(0, Math.min(rows - 1, Math.floor((position[a * 3 + 2] - z0) / cell / step)));
    block[t] = -1 - partAt(i, j);
  }
  const keep = Math.min(254, ((WHOLE + 2) / 34) * 255);
  const lists: number[][] = Array.from({ length: parts * parts }, () => []);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i, right = (i + 1) * step, below = (j + 1) * step;
      if (whole[k] !== 2 * step * step || right > nx - 1 || below > nz - 1) continue;
      const a = j * step * nx + i * step, b = a + step, c = a + step * nx, d = c + step;
      if (surf && (surf[a * 4] < keep || surf[b * 4] < keep || surf[c * 4] < keep || surf[d * 4] < keep)) continue;
      whole[k] = 0;
      lists[partAt(i, j)].push(a, c, b, c, d, b);
    }
  }
  for (let t = 0; t < triangles; t++) {
    const k = block[t];
    if (k >= 0 && !whole[k]) continue;
    lists[k < 0 ? -1 - k : partAt(k % cols, Math.floor(k / cols))].push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
  }
  return lists.filter((list) => list.length).map((list) => {
    const part = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geo.attributes)) part.setAttribute(name, attribute);
    part.setIndex(new THREE.BufferAttribute(Uint32Array.from(list), 1));
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const i of list) box.expandByPoint(v.set(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]));
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return twin(mesh, part);
  });
}
